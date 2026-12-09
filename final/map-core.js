(function(root,factory){const x=factory();if(typeof module==='object'&&module.exports)module.exports=x;else root.MapCore=x;})(globalThis,function(){
 'use strict';
 class Camera{
  constructor(pw,ph){this.pw=pw;this.ph=ph;this.w=1;this.h=1;this.s=1;this.x=0;this.y=0;this.ready=false;}
  fitScale(){return Math.min(this.w/this.pw,this.h/this.ph)*.94;}
  fit(){this.s=this.fitScale();this.x=(this.w-this.pw*this.s)/2;this.y=(this.h-this.ph*this.s)/2;}
  resize(w,h){const center=this.ready?this.toWorld([this.w/2,this.h/2]):null;this.w=w;this.h=h;if(!this.ready){this.fit();this.ready=true;}else{this.x=w/2-center[0]*this.s;this.y=h/2-center[1]*this.s;}}
  toWorld(p){return [(p[0]-this.x)/this.s,(p[1]-this.y)/this.s];}
  toScreen(p){return [this.x+p[0]*this.s,this.y+p[1]*this.s];}
  zoom(factor,anchor){const world=this.toWorld(anchor);this.s=Math.max(this.fitScale()*.75,Math.min(this.fitScale()*40,this.s*factor));this.x=anchor[0]-world[0]*this.s;this.y=anchor[1]-world[1]*this.s;}
  pan(dx,dy){this.x+=dx;this.y+=dy;}
  state(){return {s:this.s,x:this.x,y:this.y,w:this.w,h:this.h};}
 }
 function contains(loops,p){let inside=false;for(const ring of loops){for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;}}return inside;}
 function labelLayout(rooms,camera,pixel){
  const occupied=[],out=[];const candidates=[];
  for(let dx=-210;dx<=210;dx+=14)for(let dy=-180;dy<=180;dy+=14)candidates.push([dx,dy]);candidates.sort((a,b)=>Math.hypot(...a)-Math.hypot(...b)||a[1]-b[1]||a[0]-b[0]);
  const overview=camera.ph*camera.s<camera.h*.7&&camera.pw*camera.s<=camera.w*1.01;
  if(overview){
   const visible=rooms.map(r=>({room:r.room,anchor:camera.toScreen(pixel(r.label_anchor_m)),width:r.room==='Pacific Coffee'?114:60,height:44})).filter(q=>q.anchor[0]>=0&&q.anchor[0]<=camera.w&&q.anchor[1]>=0&&q.anchor[1]<=camera.h).sort((a,b)=>a.anchor[1]-b.anchor[1]);
   const top=visible.slice(0,Math.ceil(visible.length/2)),bottom=visible.slice(Math.ceil(visible.length/2)).reverse();const bands=[];let fits=true;
   for(const [group,isTop]of [[top,true],[bottom,false]]){
    const rows=[];let row=[],used=0;for(const q of group){if(used+q.width+(row.length?4:0)>camera.w-6){rows.push(row);row=[];used=0;}row.push(q);used+=q.width+(row.length>1?4:0);}if(row.length)rows.push(row);
    const space=isTop?camera.y:camera.h-(camera.y+camera.ph*camera.s),needed=rows.length*48;
    if(needed>space-4){fits=false;break;}
    rows.forEach((arr,i)=>{arr.sort((a,b)=>a.anchor[0]-b.anchor[0]);let end=3;
     for(const q of arr){q.x=Math.max(end,Math.min(camera.w-3-q.width,q.anchor[0]-q.width/2));end=q.x+q.width+4;}
     let limit=camera.w-3;for(const q of [...arr].reverse()){q.x=Math.min(q.x,limit-q.width);limit=q.x-4;}
     const y=isTop?camera.y-needed+i*48:camera.y+camera.ph*camera.s+4+(rows.length-1-i)*48;
     for(const q of arr)bands.push({...q,y});
    });
   }if(fits)return bands;
  }
  const ordered=overview?[...rooms].sort((a,b)=>(b.room==='Pacific Coffee')-(a.room==='Pacific Coffee')||pixel(a.label_anchor_m)[0]-pixel(b.label_anchor_m)[0]):rooms;
  for(const r of ordered){const p=camera.toScreen(pixel(r.label_anchor_m));if(p[0]<0||p[1]<0||p[0]>camera.w||p[1]>camera.h)continue;const width=r.room==='Pacific Coffee'?114:60,height=44;let best=null,score=Infinity;
   for(const [dx,dy] of candidates){const box={x:Math.max(3,Math.min(camera.w-width-3,p[0]-width/2+dx)),y:Math.max(3,Math.min(camera.h-height-3,p[1]-height/2+dy)),width,height};
    if(!occupied.some(q=>box.x<q.x+q.width+3&&box.x+width+3>q.x&&box.y<q.y+q.height+3&&box.y+height+3>q.y)){
     const overlap=Math.max(0,Math.min(box.x+width,camera.x+camera.pw*camera.s)-Math.max(box.x,camera.x))*Math.max(0,Math.min(box.y+height,camera.y+camera.ph*camera.s)-Math.max(box.y,camera.y));
     const cost=Math.hypot(box.x+width/2-p[0],box.y+height/2-p[1])+(overview?180*overlap/(width*height):0);if(cost<score){score=cost;best=box;}
     if(!overview)break;
    }}
   if(best){occupied.push(best);out.push({...best,room:r.room,anchor:p});}
  }return out;
 }
 function pickLabel(labels,p){return labels.find(x=>p[0]>=x.x&&p[0]<=x.x+x.width&&p[1]>=x.y&&p[1]<=x.y+x.height)||null;}
 return {Camera,contains,labelLayout,pickLabel};
});
