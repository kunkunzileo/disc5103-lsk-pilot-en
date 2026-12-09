'use strict';
const DATA=window.LSK_DATA,NET=new SingleCut.Network(DATA.graph),SIM=new SingleCut.Session(NET,'G041'),CAM=new MapCore.Camera(DATA.plan.width,DATA.plan.height);
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg',A=DATA.plan.affine,svg=$('map'),world=$('world');
const pixel=p=>[A[0]*p[0]+A[1]*p[1]+A[2],A[3]*p[0]+A[4]*p[1]+A[5]],model=p=>{const x=p[0]-A[2],y=p[1]-A[5],d=A[0]*A[4]-A[1]*A[3];return [(x*A[4]-y*A[1])/d,(y*A[0]-x*A[3])/d];};
const fmt=n=>n==null?'—':n.toFixed(2),esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const groups={'CAMPUS-MAIN':'Campus-side vestibule','VESTIBULE-B':'Opposite vestibule','DOOR-04':'Door 4'},changes={baseline:'Baseline',same_exit_detour:'Detour to the same threshold',changed_exit:'Different exit threshold',unaffected:'Unaffected'};
let mode='room',labels=[],uiLog=[],lastSelection=null;const pointers=new Map();let gesture=null,ignoreMapCompatibilityClick=false;
// pointerup can insert an ambiguity menu beneath the finger before the browser emits click.
// Consume that gesture's compatibility click; a new intentional pointerdown clears the latch.
document.addEventListener('pointerdown',()=>{ignoreMapCompatibilityClick=false;},true);
document.addEventListener('click',e=>{if(ignoreMapCompatibilityClick&&e.detail!==0){ignoreMapCompatibilityClick=false;e.preventDefault();e.stopImmediatePropagation();}},true);
function statusName(s){return s.status==='data_insufficient'?'Insufficient baseline data':s.status==='no_known_alternative'?'No known alternative':changes[s.change];}
function el(name,attrs,parent){const n=document.createElementNS(NS,name);for(const [k,v]of Object.entries(attrs))n.setAttribute(k,v);parent.append(n);return n;}
function path(points){return points.map((p,i)=>(i?'L':'M')+pixel(p).join(',')).join(' ')+' Z';}
function line(e,parent,color,width=3,dash=''){el('polyline',{points:e.polyline_m.map(pixel).map(p=>p.join(',')).join(' '),stroke:color,'stroke-width':width,'stroke-dasharray':dash,class:'route-edge','data-edge-id':e.id},parent);}
function log(action,extra={}){uiLog.push({action,room:SIM.room,mode,view:CAM.state(),simulation_revision:SIM.revision,...extra});}
function notice(s){$('notice').textContent=s;}
function cameraChanged(){world.setAttribute('transform',`translate(${CAM.x} ${CAM.y}) scale(${CAM.s})`);$('zoom-level').textContent=Math.round(CAM.s/CAM.fitScale()*100)+'%';for(const c of $('markers').children)c.setAttribute('r',5/CAM.s);if(SIM.cut){const [x,y]=pixel(SIM.cut.effective_xy_m),d=8/CAM.s;const p=$('blocked').firstChild;if(p)p.setAttribute('d',`M${x-d},${y-d}L${x+d},${y+d}M${x-d},${y+d}L${x+d},${y-d}`);}drawLabels();}
function drawLabels(){
 $('room-labels').replaceChildren();labels=mode==='room'?MapCore.labelLayout(DATA.rooms,CAM,pixel):[];
 for(const q of labels){const g=el('g',{'data-room-label':q.room,role:'button',tabindex:0,'aria-label':'Select room '+q.room,class:'room-label'+(SIM.room===q.room?' selected':'')},$('room-labels'));
  el('line',{x1:q.anchor[0],y1:q.anchor[1],x2:q.x+q.width/2,y2:q.y+q.height/2,class:'leader'},g);
  el('circle',{cx:q.anchor[0],cy:q.anchor[1],r:2.5,fill:'#176783'},g);el('rect',{x:q.x,y:q.y,width:q.width,height:q.height,rx:3},g);
  const t=el('text',{x:q.x+q.width/2,y:q.y+q.height/2+4,'text-anchor':'middle'},g);t.textContent=q.room;
  g.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();event.stopPropagation();selectRoom(q.room,'keyboard_label');}});
 }
}
for(const r of DATA.rooms){const p=el('path',{d:r.loops_m.map(path).join(' '),class:'room-shape','data-room-shape':r.room,tabindex:0,role:'button','aria-label':'Select room '+r.room},$('room-shapes'));
 p.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();e.stopPropagation();selectRoom(r.room,'keyboard_region');}});
 p.addEventListener('focus',()=>{const s=CAM.toScreen(pixel(r.label_anchor_m));if(s[0]<10||s[1]<10||s[0]>CAM.w-10||s[1]>CAM.h-10){CAM.pan(CAM.w/2-s[0],CAM.h/2-s[1]);cameraChanged();}});
}
function setMode(next){mode=next;SIM.pending=null;$('choices').hidden=true;$('preview').replaceChildren();$('mode-room').setAttribute('aria-pressed',mode==='room');$('mode-route').setAttribute('aria-pressed',mode==='route');$('mode-help').textContent=mode==='room'?'Tap a room label or room area. Drag with one finger; pinch to zoom.':'Tap the current route or grey baseline to block a connection. Drag or pinch to move the map.';$('room-shapes').style.display=mode==='room'?'':'none';drawLabels();log('mode');}
function pickRoom(screen){const hit=MapCore.pickLabel(labels,screen);if(hit)return {room:hit.room,source:'map_label'};const p=model(CAM.toWorld(screen)),rooms=DATA.rooms.filter(r=>MapCore.contains(r.loops_m,p));if(rooms.length===1)return {room:rooms[0].room,source:'native_region'};return null;}
function selectRoom(room,source){SIM.select(room);lastSelection={room,source};notice(`${room} selected. Switch to Block route, then tap a route connection.`);log('select_room',{source});render();}
function tapped(screen){
 if(mode==='room'){const hit=pickRoom(screen);if(hit)selectRoom(hit.room,hit.source);else{notice('No registered starting room here. Selection unchanged.');log('blank_room_tap');}return;}
 const p=model(CAM.toWorld(screen)),ppm=Math.hypot(A[0],A[3])*CAM.s;
 const hit=SIM.click(p,{tolerance:8/ppm,ambiguity:2/ppm,doorRadius:4/ppm});log('route_tap',{point_m:p,hit_status:hit.status});
 notice(hit.status==='off_route'?'Tap missed the displayed route. Block unchanged.':hit.status==='ambiguous'?'Several connections are nearby. Choose one to confirm the block.':'Route recalculated on the current graph.');render();
}
function renderChoices(){
 $('choices').hidden=!SIM.pending;$('choice-list').replaceChildren();if(!SIM.pending)return;
 SIM.pending.candidates.forEach((c,i)=>{const b=document.createElement('button');b.dataset.choice=i;const edge=c.kind==='edge'?NET.edges.get(c.edge_id):null;const door=edge?[edge.u,edge.v].map(x=>NET.nodes.get(x)).find(x=>x.id.startsWith('DOOR-')):null;
  b.textContent=c.kind==='door'?`Whole ${NET.nodes.get(c.node_id).label}`:`Segment ${i+1} · ${fmt(edge.length_m)} m${door?' · at '+door.label:''}`;
  b.title=c.edge_id||c.node_id;const preview=()=>{$('preview').replaceChildren();for(const id of c.affected_edge_ids)line(NET.edges.get(id),$('preview'),'#b22e36',5);};b.onfocus=b.onpointerenter=preview;b.onblur=b.onpointerleave=()=>$('preview').replaceChildren();
  b.onclick=()=>{SIM.choose(i);log('confirm_cut',{candidate:i});notice('Connection blocked. Map view retained.');render();};$('choice-list').append(b);
 });
}
function render(){
 const s=SIM.status(),room=DATA.rooms.find(x=>x.room===SIM.room);$('room').value=SIM.room;$('selected-room').textContent=SIM.room;$('role').textContent='Modelled origin';
 $('result').innerHTML=s.current?`<div class="metric">${fmt(s.current.distance_m)} <small>m</small></div><p>${groups[s.current.exit_group]||esc(s.current.exit_group)}</p><p>${statusName(s)} · Added ${fmt(s.delta_m)} m</p><p class="small">Threshold ${s.current.exit_door_id} · Baseline ${fmt(s.baseline.distance_m)} m</p>`:`<p class="no-route">${statusName(s)}</p><p class="small">${s.baseline?'No alternative in this graph. Grey shows the baseline; this does not prove there is no route on site.':'Insufficient graph data for a baseline. No claim of actual inaccessibility.'}</p>`;
 $('cut-info').textContent=SIM.cut?`Blocked: ${SIM.cut.kind==='door'?NET.nodes.get(SIM.cut.node_id).label:'selected segment'}. Removed ${SIM.cut.affected_edge_ids.length} graph representations of the connection.`:'No active block';
 for(const id of ['baseline','route','markers','blocked','preview'])$(id).replaceChildren();
 for(const p of $('room-shapes').children)p.classList.toggle('selected',p.dataset.roomShape===SIM.room);
 if(SIM.cut&&s.baseline)for(const id of s.baseline.edge_path)line(NET.edges.get(id),$('baseline'),'#77848b',2,'6 5');
 if(s.current)for(const id of s.current.edge_path){const e=NET.edges.get(id);line(e,$('route'),'white',7);line(e,$('route'),e.model_geometry_status==='local_field_model_difference'?'#803578':e.evidence_tier==='model_inferred'?'#996023':'#176783',3.5);}
 const mark=(p,color)=>{const [x,y]=pixel(p);el('circle',{cx:x,cy:y,r:5/CAM.s,fill:'white',stroke:color,'stroke-width':2,'vector-effect':'non-scaling-stroke'},$('markers'));};
 mark(room.origin_m,'#20272b');if(s.current)mark(s.current.xy_m.at(-1),'#176783');
 if(SIM.cut){const [x,y]=pixel(SIM.cut.effective_xy_m),d=8/CAM.s;el('path',{d:`M${x-d},${y-d}L${x+d},${y+d}M${x-d},${y+d}L${x+d},${y-d}`,stroke:'#b22e36','stroke-width':3,'vector-effect':'non-scaling-stroke'},$('blocked'));}
 renderChoices();drawLabels();
 $('path-list').replaceChildren();if(s.current)s.current.edge_path.forEach((id,i)=>{const e=NET.edges.get(id),b=document.createElement('button');b.dataset.segment=id;b.textContent=`Block segment ${i+1} · ${fmt(e.length_m)} m · ${e.evidence_tier==='model_inferred'?'Model inference':'Inherited evidence'}`;b.title=id;b.onfocus=()=>{$('preview').replaceChildren();line(e,$('preview'),'#b22e36',5);};b.onblur=()=>$('preview').replaceChildren();b.onclick=()=>{SIM.applyCandidate({kind:'edge',edge_id:id,point:e.polyline_m[0].map((v,k)=>(v+e.polyline_m[1][k])/2)});notice('Selected route segment blocked.');log('keyboard_or_button_cut',{edge_id:id});render();};$('path-list').append(b);});
 const all=SIM.allRooms(),count=all.filter(q=>q.status==='no_known_alternative').length,changed=all.filter(q=>['same_exit_detour','changed_exit'].includes(q.change)).length;
 $('impact-summary').textContent=`18-room impact · ${changed} rerouted / ${count} without a known alternative`;
 $('impact-rows').innerHTML=all.map(q=>`<div class="room-result"><strong>${esc(q.room)}</strong><span>${fmt(q.current?.distance_m)} m · ${statusName(q)}<br>${q.current?esc(groups[q.current.exit_group]||q.current.exit_group):'—'}</span></div>`).join('');
}
// Pointer state machine. Multi-touch latches until every pointer leaves, so lifting one finger never taps.
function local(e){const rect=svg.getBoundingClientRect();return [e.clientX-rect.left,e.clientY-rect.top];}
svg.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();const p=local(e);if(!pointers.size)gesture={start:p,moved:false,multi:false,cancelled:false,at:performance.now()};pointers.set(e.pointerId,p);if(pointers.size>1)gesture.multi=true;svg.setPointerCapture(e.pointerId);svg.classList.add('gesturing');});
svg.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;e.preventDefault();const previous=[...pointers.values()],old=pointers.get(e.pointerId),p=local(e);pointers.set(e.pointerId,p);const now=[...pointers.values()];
 if(now.length>=2){const dist=a=>Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]),mid=a=>[(a[0][0]+a[1][0])/2,(a[0][1]+a[1][1])/2],before=mid(previous),after=mid(now);if(dist(previous)>1){CAM.zoom(dist(now)/dist(previous),before);CAM.pan(after[0]-before[0],after[1]-before[1]);}gesture.multi=true;gesture.moved=true;cameraChanged();}
 else {if(Math.hypot(p[0]-gesture.start[0],p[1]-gesture.start[1])>6)gesture.moved=true;if(gesture.moved||gesture.multi){CAM.pan(p[0]-old[0],p[1]-old[1]);cameraChanged();}}
});
function endPointer(e,cancelled){if(!pointers.has(e.pointerId))return;const p=local(e);pointers.delete(e.pointerId);if(cancelled)gesture.cancelled=true;if(!pointers.size){ignoreMapCompatibilityClick=true;const tap=!gesture.multi&&!gesture.moved&&!gesture.cancelled&&Math.hypot(p[0]-gesture.start[0],p[1]-gesture.start[1])<=6&&performance.now()-gesture.at<700;svg.classList.remove('gesturing');if(tap)tapped(p);else log(gesture.cancelled?'gesture_cancel':gesture.multi?'pinch':'pan');gesture=null;}}
svg.addEventListener('pointerup',e=>endPointer(e,false));svg.addEventListener('pointercancel',e=>endPointer(e,true));
svg.addEventListener('lostpointercapture',e=>{if(pointers.has(e.pointerId))endPointer(e,true);});
svg.addEventListener('wheel',e=>{e.preventDefault();SIM.pending=null;$('choices').hidden=true;$('preview').replaceChildren();CAM.zoom(Math.exp(-Math.max(-250,Math.min(250,e.deltaY))*.003),local(e));cameraChanged();log('wheel');},{passive:false});
svg.addEventListener('keydown',e=>{if(e.target!==svg)return;const pan={ArrowLeft:[40,0],ArrowRight:[-40,0],ArrowUp:[0,40],ArrowDown:[0,-40]};if(pan[e.key])CAM.pan(...pan[e.key]);else if(['+','='].includes(e.key))CAM.zoom(1.3,[CAM.w/2,CAM.h/2]);else if(e.key==='-')CAM.zoom(1/1.3,[CAM.w/2,CAM.h/2]);else if(e.key==='Home')CAM.fit();else return;e.preventDefault();cameraChanged();log('keyboard_view',{key:e.key});});
for(const r of DATA.rooms){const o=document.createElement('option');o.value=o.textContent=r.room;$('room').append(o);}
$('room').onchange=e=>selectRoom(e.target.value,'auxiliary_select');$('mode-room').onclick=()=>setMode('room');$('mode-route').onclick=()=>setMode('route');
$('fit').onclick=()=>{CAM.fit();cameraChanged();notice('Full map restored. Room and block unchanged.');log('fit_view');};
$('zoom-in').onclick=()=>{CAM.zoom(1.4,[CAM.w/2,CAM.h/2]);cameraChanged();log('zoom_button');};$('zoom-out').onclick=()=>{CAM.zoom(1/1.4,[CAM.w/2,CAM.h/2]);cameraChanged();log('zoom_button');};
$('reset').onclick=()=>{SIM.reset();notice('Block cleared; baseline restored. Map view retained.');log('reset_cut');render();};
$('cancel').onclick=()=>{SIM.pending=null;notice('Choice cancelled. Block unchanged.');render();};
$('export').onclick=()=>{const result={metadata:DATA.metadata,ui:uiLog,session:SIM.log,final_view:CAM.state(),final_all_rooms:SIM.allRooms()},url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='LSK-simulation-session.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('plan').setAttribute('width',DATA.plan.width);$('plan').setAttribute('height',DATA.plan.height);
new ResizeObserver(entries=>{const b=entries[0].contentRect;CAM.resize(b.width,b.height);cameraChanged();render();}).observe(svg);
window.LSK_DEBUG={network:NET,session:SIM,camera:CAM,pixel,model,rooms:DATA.rooms,get labels(){return labels;},get mode(){return mode;},get lastSelection(){return lastSelection;},get uiLog(){return uiLog;},pickRoom,render};
render();
