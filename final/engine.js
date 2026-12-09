/* Single-cut simulation engine. No stored routes. Shared by browser and Node tests. */
(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SingleCut = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const EPS = 1e-6, INSET = 1e-4;
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  function project(p,a,b) {
    const dx=b[0]-a[0],dy=b[1]-a[1],ll=dx*dx+dy*dy;
    const raw=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/ll,t=Math.max(0,Math.min(1,raw));
    const xy=[a[0]+t*dx,a[1]+t*dy]; return {xy,t,raw,distance:distance(p,xy)};
  }
  class Heap {
    constructor(){this.a=[];this.sequence=0;}
    less(a,b){return a.d<b.d || a.d===b.d && a.k<b.k;}
    push(d,n){const q={d,n,k:this.sequence++};let i=this.a.length;this.a.push(q);while(i){let p=(i-1)>>1;if(!this.less(q,this.a[p]))break;this.a[i]=this.a[p];i=p;}this.a[i]=q;}
    pop(){const top=this.a[0],last=this.a.pop();if(this.a.length){let i=0;while(2*i+1<this.a.length){let j=2*i+1;if(j+1<this.a.length&&this.less(this.a[j+1],this.a[j]))j++;if(!this.less(this.a[j],last))break;this.a[i]=this.a[j];i=j;}this.a[i]=last;}return top;}
  }
  class Network {
    constructor(graph){
      this.graph=graph;this.nodes=new Map(graph.nodes.map(n=>[n.id,n]));
      this.edges=new Map([...graph.edges].sort((a,b)=>a.id<b.id?-1:1).map(e=>[e.id,e]));
      if(this.nodes.size!==graph.nodes.length||this.edges.size!==graph.edges.length)throw Error('Duplicate IDs');
      this.origins=graph.nodes.filter(n=>n.kind==='origin');
      this.exits=graph.exit_candidates.filter(x=>x.route_eligible===true).map(x=>x.node_id).sort();
      for(const e of this.edges.values()){
        if(!this.nodes.has(e.u)||!this.nodes.has(e.v)||!(e.length_m>0)||!Number.isFinite(e.length_m)||e.polyline_m.length!==2)throw Error('Invalid edge '+e.id);
        if(distance(e.polyline_m[0],this.nodes.get(e.u).xy_m)>EPS||distance(e.polyline_m[1],this.nodes.get(e.v).xy_m)>EPS||Math.abs(distance(...e.polyline_m)-e.length_m)>EPS)throw Error('Geometry / length mismatch '+e.id);
        if(this.nodes.get(e.u).level_id!==this.nodes.get(e.v).level_id)throw Error('This floor engine does not support cross-level edges');
      }
      if(this.exits.some(x=>!this.nodes.has(x)))throw Error('Unknown qualified exit');
    }
    route(room,blocked=[]){
      const origin=this.origins.find(n=>n.label===room),excluded=new Set(blocked);
      if(!origin||!this.exits.length)return null;
      const adj=new Map();
      for(const e of this.edges.values()){
        if(excluded.has(e.id)||!(e.access_scope==='public'||e.access_scope===room))continue;
        if(!adj.has(e.u))adj.set(e.u,new Map());if(!adj.has(e.v))adj.set(e.v,new Map());
        const old=adj.get(e.u).get(e.v);
        if(!old||e.length_m<old.length_m){adj.get(e.u).set(e.v,e);adj.get(e.v).set(e.u,e);}
      }
      const seen=new Map([[origin.id,0]]),done=new Map(),prev=new Map(),heap=new Heap();heap.push(0,origin.id);
      while(heap.a.length){
        const {d,n}=heap.pop();if(done.has(n))continue;done.set(n,d);
        for(const [v,e] of adj.get(n)||[]){const nd=d+e.length_m;if(!done.has(v)&&(!seen.has(v)||nd<seen.get(v))){seen.set(v,nd);prev.set(v,{node:n,edge:e.id});heap.push(nd,v);}}
      }
      let target=null;for(const x of this.exits)if(done.has(x)&&(!target||done.get(x)<done.get(target)))target=x;
      if(!target)return null;
      const np=[target],ep=[];while(np[np.length-1]!==origin.id){const p=prev.get(np[np.length-1]);if(!p)throw Error('Broken predecessor');ep.push(p.edge);np.push(p.node);}np.reverse();ep.reverse();
      const end=this.nodes.get(target);
      return {room,origin_node:origin.id,exit_node:target,exit_door_id:end.element_id,exit_group:end.endpoint_id||target,distance_m:done.get(target),node_path:np,edge_path:ep,xy_m:np.map(x=>this.nodes.get(x).xy_m),model_inferred_edges:ep.filter(x=>this.edges.get(x).evidence_tier==='model_inferred'),field_model_difference_edges:ep.filter(x=>this.edges.get(x).model_geometry_status==='local_field_model_difference')};
    }
    edgeCut(id,p){
      const edge=this.edges.get(id);if(!edge)throw Error('Unknown edge');
      const [a,b]=edge.polyline_m,hit=project(p,a,b);if(hit.distance>EPS)throw Error('Cut point is not on selected edge');
      const len=distance(a,b),inset=Math.min(INSET,len/4),t=Math.max(inset/len,Math.min(1-inset/len,hit.t));
      // At a vertex, cut just inside the explicitly selected branch. Never close the entire junction.
      const effective=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])],level=this.nodes.get(edge.u).level_id;
      const lineDistance=q=>Math.abs((q[0]-a[0])*(b[1]-a[1])-(q[1]-a[1])*(b[0]-a[0]))/len;
      const affected=[];
      for(const e of this.edges.values()){
        if(this.nodes.get(e.u).level_id!==level)continue;
        const [c,d]=e.polyline_m;
        if(lineDistance(c)<=EPS&&lineDistance(d)<=EPS&&project(effective,c,d).distance<=EPS)affected.push(e.id);
      }
      if(!affected.includes(id))throw Error('Selected edge not blocked');
      return {kind:'edge',selected_edge_id:id,clicked_xy_m:[...p],snapped_xy_m:hit.xy,effective_xy_m:effective,endpoint_inset_m:distance(effective,hit.xy),affected_edge_ids:affected,matching_rule:'same level; collinear within 1e-6 m; contains effective cut point; scope-independent'};
    }
    doorCut(nodeId){
      const n=this.nodes.get(nodeId);if(!n||!nodeId.startsWith('DOOR-'))throw Error('Not a native threshold');
      const aliases=new Set([...this.nodes.values()].filter(x=>x.id.startsWith('DOOR-')&&x.element_id===n.element_id&&x.level_id===n.level_id).map(x=>x.id));
      const affected=[...this.edges.values()].filter(e=>aliases.has(e.u)||aliases.has(e.v)).map(e=>e.id);
      return {kind:'door',node_id:nodeId,element_id:n.element_id,clicked_xy_m:n.xy_m,snapped_xy_m:n.xy_m,effective_xy_m:n.xy_m,endpoint_inset_m:0,affected_edge_ids:affected,matching_rule:'all incident representations of the same native door threshold'};
    }
    hitTest(point,displayedEdgeIds,{tolerance=0.35,ambiguity=0.08,doorRadius=0.13}={}){
      const hits=[],nodes=new Set();
      for(const id of new Set(displayedEdgeIds)){
        const e=this.edges.get(id);if(!e)continue;nodes.add(e.u);nodes.add(e.v);
        const h=project(point,...e.polyline_m);if(h.distance<=tolerance)hits.push({kind:'edge',edge_id:id,point:h.xy,distance:h.distance});
      }
      if(!hits.length)return {status:'off_route',candidates:[]};
      const nearest=Math.min(...hits.map(x=>x.distance)),choices=hits.filter(x=>x.distance<=nearest+ambiguity);
      for(const id of nodes){const n=this.nodes.get(id),d=distance(point,n.xy_m);if(id.startsWith('DOOR-')&&d<=doorRadius&&d<=nearest+ambiguity)choices.push({kind:'door',node_id:id,point:n.xy_m,distance:d});}
      // Only identical blocking effects collapse. Parallel lines and different branches remain explicit choices.
      const unique=new Map();
      for(const c of choices){const cut=c.kind==='door'?this.doorCut(c.node_id):this.edgeCut(c.edge_id,c.point);const key=cut.affected_edge_ids.join('|');if(!unique.has(key)||c.kind==='door')unique.set(key,{...c,affected_edge_ids:cut.affected_edge_ids});}
      const candidates=[...unique.values()].sort((a,b)=>a.distance-b.distance||((a.kind==='door'?0:1)-(b.kind==='door'?0:1))||((a.edge_id||a.node_id)<(b.edge_id||b.node_id)?-1:1));
      return {status:candidates.length===1?'hit':'ambiguous',candidates};
    }
  }
  class Session {
    constructor(network,room){this.network=network;this.cut=null;this.revision=0;this.log=[];this.pending=null;this.baselines=new Map(network.origins.map(n=>[n.label,network.route(n.label)]));this.room=room||network.origins[0]?.label;this.record('start');}
    status(room=this.room){const base=this.baselines.get(room)||null,current=base?this.network.route(room,this.cut?.affected_edge_ids||[]):null;return {room,baseline:base,current,status:!base?'data_insufficient':!current?'no_known_alternative':'reachable',change:!base||!current?null:!this.cut?'baseline':current.exit_node!==base.exit_node?'changed_exit':current.edge_path.join('|')!==base.edge_path.join('|')?'same_exit_detour':'unaffected',delta_m:base&&current?current.distance_m-base.distance_m:null};}
    displayedEdges(){const s=this.status();return [...new Set([...(s.baseline?.edge_path||[]),...(s.current?.edge_path||[])])];}
    record(action,extra={}){const s=this.status();this.log.push({sequence:this.log.length+1,action,revision:this.revision,room:this.room,cut:this.cut,status:s.status,change:s.change,baseline:s.baseline,current:s.current,...extra});return s;}
    select(room){if(!this.network.origins.some(n=>n.label===room))throw Error('Unknown room');this.room=room;this.revision++;this.pending=null;return this.record('select_room');}
    click(point,options){const hit=this.network.hitTest(point,this.displayedEdges(),options);if(hit.status==='hit')return {...hit,result:this.applyCandidate(hit.candidates[0])};if(hit.status==='ambiguous')this.pending={revision:this.revision,candidates:hit.candidates};else this.pending=null;this.record('click_'+hit.status,{click_xy_m:point,candidates:hit.candidates});return hit;}
    choose(index){if(!this.pending||this.pending.revision!==this.revision)throw Error('Stale selection');const c=this.pending.candidates[index];if(!c)throw Error('Unknown choice');return this.applyCandidate(c);}
    applyCandidate(c){const shown=new Set(this.displayedEdges());if(c.kind==='edge'&&!shown.has(c.edge_id)||c.kind==='door'&&![...shown].some(id=>{const e=this.network.edges.get(id);return e.u===c.node_id||e.v===c.node_id;}))throw Error('Target not on displayed route');this.cut=c.kind==='door'?this.network.doorCut(c.node_id):this.network.edgeCut(c.edge_id,c.point);this.pending=null;this.revision++;return this.record('replace_single_cut');}
    reset(){this.cut=null;this.pending=null;this.revision++;return this.record('reset');}
    allRooms(){return this.network.origins.map(n=>this.status(n.label));}
  }
  return {Network,Session,project,distance,EPS,INSET};
});
