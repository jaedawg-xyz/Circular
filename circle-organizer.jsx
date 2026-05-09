import { useState, useRef, useEffect, useCallback } from "react";

// ─── Matter.js loaded from CDN via script tag ─────────────────────────────
// We'll bootstrap it in useEffect

const COLORS = {
  violet:"#8B7FE8", teal:"#2AB882", amber:"#F0A832",
  rose:"#E06080",   blue:"#4A9EE8", sage:"#5AAE7A",
  slate:"#7A8AAE",  coral:"#E87A5A",
};
const COLOR_KEYS = Object.keys(COLORS);

const CH = {
  light:{ bg:"#F0EFE9", panel:"#F8F7F3", border:"#E0DDD4", text:"#1A1A18", dim:"#9A9890" },
  dark: { bg:"#0A0A10", panel:"#12121C", border:"#222232", text:"#E8E6FF", dim:"#4A4868" },
};

let _uid=1;
const uid=()=>`o${_uid++}`;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lerp=(a,b,t)=>a+(b-a)*t;
function ease(t){ return t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2; }
function easeInOutQuart(t){ return t<0.5?8*t*t*t*t:1-Math.pow(-2*t+2,4)/2; }

// ─── Convex hull (Graham scan) ─────────────────────────────────────────────
function convexHull(pts){
  if(pts.length<2)return pts;
  const s=[...pts].sort((a,b)=>a.x-b.x||a.y-b.y);
  const cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
  const lo=[],hi=[];
  for(const p of s){
    while(lo.length>=2&&cross(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();
    lo.push(p);
  }
  for(let i=s.length-1;i>=0;i--){
    const p=s[i];
    while(hi.length>=2&&cross(hi[hi.length-2],hi[hi.length-1],p)<=0)hi.pop();
    hi.push(p);
  }
  hi.pop();lo.pop();
  return lo.concat(hi);
}

// Smooth closed SVG path through hull points with padding
function hullPath(pts, pad=0){
  if(pts.length===0) return "";
  // Expand each point outward from centroid by pad
  const cx=pts.reduce((s,p)=>s+p.x,0)/pts.length;
  const cy=pts.reduce((s,p)=>s+p.y,0)/pts.length;
  const expanded=pts.map(p=>{
    const d=Math.hypot(p.x-cx,p.y-cy)||1;
    return {x:p.x+(p.x-cx)/d*pad, y:p.y+(p.y-cy)/d*pad};
  });
  if(expanded.length===1) return `M${expanded[0].x},${expanded[0].y}`;
  if(expanded.length===2){
    const a=expanded[0],b=expanded[1];
    return `M${a.x},${a.y} L${b.x},${b.y} Z`;
  }
  const n=expanded.length;
  let d=`M${expanded[0].x},${expanded[0].y}`;
  for(let i=0;i<n;i++){
    const p0=expanded[(i-1+n)%n],p1=expanded[i],p2=expanded[(i+1)%n],p3=expanded[(i+2)%n];
    const cp1x=p1.x+(p2.x-p0.x)/5,cp1y=p1.y+(p2.y-p0.y)/5;
    const cp2x=p2.x-(p3.x-p1.x)/5,cp2y=p2.y-(p3.y-p1.y)/5;
    d+=` C${cp1x},${cp1y},${cp2x},${cp2y},${p2.x},${p2.y}`;
  }
  return d+"Z";
}

// ─── RETRO JINGLE ──────────────────────────────────────────────────────────
function playJingle(){
  try{
    const ac=new(window.AudioContext||window.webkitAudioContext)();
    const m=ac.createGain();m.gain.value=0.12;m.connect(ac.destination);
    [[0,.523,.08,"square"],[.08,.659,.08,"square"],[.16,.784,.08,"square"],
     [.24,1.047,.14,"square"],[.38,.880,.06,"square"],[.50,1.319,.22,"square"],
     [.72,1.175,.28,"square"],[0,.130,.20,"sawtooth"],[.20,.165,.18,"sawtooth"],
     [.38,.196,.18,"sawtooth"],[.56,.220,.30,"sawtooth"]
    ].forEach(([t,f,d,w])=>{
      const o=ac.createOscillator(),g=ac.createGain();
      o.type=w;o.frequency.value=f*1000;
      g.gain.setValueAtTime(0,ac.currentTime+t);
      g.gain.linearRampToValueAtTime(.10,ac.currentTime+t+.01);
      g.gain.linearRampToValueAtTime(0,ac.currentTime+t+d);
      o.connect(g);g.connect(m);
      o.start(ac.currentTime+t);o.stop(ac.currentTime+t+d+.05);
    });
    setTimeout(()=>ac.close(),2600);
  }catch(e){}
}

// ─── INTRO ─────────────────────────────────────────────────────────────────
function Intro({onDone}){
  const [ph,setPh]=useState(0);
  const cv=useRef(null);
  useEffect(()=>{
    playJingle();
    const ts=[setTimeout(()=>setPh(1),60),setTimeout(()=>setPh(2),380),
              setTimeout(()=>setPh(3),1380),setTimeout(()=>onDone(),1950)];
    return()=>ts.forEach(clearTimeout);
  },[]);
  useEffect(()=>{
    if(ph<2)return;
    const el=cv.current;if(!el)return;
    const ctx=el.getContext("2d");
    const t0=performance.now();let alive=true;
    const dots=[
      {x:0,y:0,r:36,color:"#8B7FE8"},{x:-120,y:-40,r:22,color:"#2AB882"},
      {x:110,y:-50,r:18,color:"#F0A832"},{x:40,y:100,r:20,color:"#E06080"},
      {x:-100,y:80,r:16,color:"#4A9EE8"},
    ];
    const rings=[
      {x:-30,y:20,r:100,color:"#8B7FE8"},{x:160,y:60,r:70,color:"#2AB882"},
    ];
    const draw=()=>{
      if(!alive)return;
      const W=el.width,H=el.height,t=performance.now()-t0;
      ctx.clearRect(0,0,W,H);
      const s=ease(clamp((t-300)/500,0,1));
      // Bands
      rings.forEach(r=>{
        ctx.beginPath();ctx.arc(W/2+r.x,H/2+r.y,r.r*s,0,Math.PI*2);
        ctx.strokeStyle=r.color;ctx.lineWidth=2.5*s;ctx.stroke();
      });
      // Plots
      dots.forEach(d=>{
        ctx.beginPath();ctx.arc(W/2+d.x,H/2+d.y,d.r*s,0,Math.PI*2);
        ctx.fillStyle=d.color+"DD";ctx.fill();
      });
      requestAnimationFrame(draw);
    };
    draw();return()=>{alive=false;};
  },[ph]);
  return(
    <div style={{position:"fixed",inset:0,zIndex:1000,background:"#060610",
      display:"flex",alignItems:"center",justifyContent:"center",
      opacity:ph>=3?0:1,transition:ph>=3?"opacity 0.55s":"none",
      pointerEvents:ph>=3?"none":"all"}}>
      <canvas ref={cv} width={420} height={420}
        style={{position:"absolute",opacity:ph>=2?1:0,transition:"opacity 0.4s"}}/>
      <div style={{position:"relative",zIndex:2,textAlign:"center",
        opacity:ph>=1?1:0,transform:ph>=1?"translateY(0)":"translateY(14px)",
        transition:"opacity 0.35s,transform 0.35s"}}>
        <div style={{fontSize:70,fontWeight:800,letterSpacing:"-0.05em",
          fontFamily:"Georgia,serif",color:"#EEEDFE",lineHeight:1,
          textShadow:"0 0 80px #8B7FE866"}}>orbit</div>
        <div style={{fontSize:11,letterSpacing:"0.28em",textTransform:"uppercase",
          color:"#8B7FE8AA",fontFamily:"Georgia,serif",marginTop:10,
          opacity:ph>=2?1:0,transition:"opacity 0.4s 0.2s"}}>your mind, mapped</div>
      </div>
    </div>
  );
}

// ─── WARP OVERLAY ──────────────────────────────────────────────────────────
function WarpOverlay({active,dir}){
  const [op,setOp]=useState(0);
  useEffect(()=>{
    if(!active)return;
    setOp(1);const t=setTimeout(()=>setOp(0),360);return()=>clearTimeout(t);
  },[active]);
  return(
    <div style={{position:"absolute",inset:0,zIndex:50,pointerEvents:"none",
      background:dir==="in"
        ?"radial-gradient(circle,#8B7FE822 0%,#000022CC 100%)"
        :"radial-gradient(circle,#000022CC 0%,#8B7FE822 100%)",
      opacity:op,transition:"opacity 0.35s",
      backdropFilter:op>0.3?"blur(8px)":"none"}}/>
  );
}

// ─── LOCATION TREE ─────────────────────────────────────────────────────────
function LocationTree({stack,onJump,ch,onClose}){
  return(
    <div style={{position:"absolute",top:0,right:0,bottom:0,width:220,zIndex:30,
      background:ch.panel,borderLeft:`0.5px solid ${ch.border}`,
      display:"flex",flexDirection:"column",boxShadow:"-6px 0 24px rgba(0,0,0,0.18)"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",
        padding:"12px 16px",borderBottom:`0.5px solid ${ch.border}`}}>
        <span style={{fontSize:10,fontWeight:600,letterSpacing:"0.12em",
          textTransform:"uppercase",color:ch.dim,fontFamily:"Georgia,serif"}}>planes</span>
        <button onClick={onClose} style={{background:"none",border:"none",
          color:ch.dim,cursor:"pointer",fontSize:16,lineHeight:1}}>×</button>
      </div>
      <div style={{flex:1,overflowY:"auto",padding:"6px 0"}}>
        {stack.map((p,i)=>(
          <div key={p.id} onClick={()=>onJump(i)}
            style={{display:"flex",alignItems:"center",gap:8,padding:"9px 16px",
              cursor:"pointer",
              borderLeft:`2px solid ${i===stack.length-1?"#8B7FE8":"transparent"}`,
              background:i===stack.length-1?"#8B7FE811":"none"}}>
            <span style={{fontSize:12,fontFamily:"Georgia,serif",
              color:i===stack.length-1?"#8B7FE8":ch.text,
              fontWeight:i===stack.length-1?700:400}}>
              {p.label}
            </span>
            <span style={{fontSize:9,color:ch.dim,marginLeft:"auto"}}>
              {i===0?"surface":`↓${i}`}
            </span>
          </div>
        ))}
        <div style={{padding:"10px 16px",opacity:0.3}}>
          <span style={{fontSize:10,fontFamily:"Georgia,serif",
            color:ch.dim,fontStyle:"italic"}}>zoom into a cluster…</span>
        </div>
      </div>
    </div>
  );
}

// ─── NAMING MODAL ──────────────────────────────────────────────────────────
function Naming({prompt,color,onConfirm,onCancel,ch}){
  const [v,setV]=useState("");const ref=useRef(null);
  useEffect(()=>ref.current?.focus(),[]);
  const c=COLORS[color]||color||"#8B7FE8";
  return(
    <div style={{position:"fixed",inset:0,zIndex:500,
      background:"rgba(0,0,0,0.4)",backdropFilter:"blur(4px)",
      display:"flex",alignItems:"center",justifyContent:"center"}} onClick={onCancel}>
      <div style={{background:ch.panel,borderRadius:14,padding:"22px 24px",width:256,
        border:`1px solid ${c}44`,boxShadow:`0 12px 48px ${c}22`}}
        onClick={e=>e.stopPropagation()}>
        <p style={{margin:"0 0 10px",fontSize:10,color:c,fontFamily:"Georgia,serif",
          letterSpacing:"0.12em",textTransform:"uppercase"}}>{prompt}</p>
        <input ref={ref} value={v} onChange={e=>setV(e.target.value)}
          onKeyDown={e=>{if(e.key==="Enter"&&v.trim())onConfirm(v.trim());if(e.key==="Escape")onCancel();}}
          placeholder="name…"
          style={{width:"100%",fontSize:18,padding:"7px 0",border:"none",
            borderBottom:`2px solid ${c}`,fontFamily:"Georgia,serif",
            boxSizing:"border-box",background:"transparent",color:ch.text,outline:"none"}}/>
        <div style={{display:"flex",gap:8,marginTop:16,justifyContent:"flex-end"}}>
          <button onClick={onCancel} style={{fontSize:11,padding:"4px 12px",borderRadius:20,
            cursor:"pointer",border:`0.5px solid ${ch.border}`,background:"transparent",
            color:ch.dim,fontFamily:"Georgia,serif"}}>cancel</button>
          <button onClick={()=>v.trim()&&onConfirm(v.trim())}
            style={{fontSize:11,padding:"4px 14px",borderRadius:20,cursor:"pointer",
              border:`1px solid ${c}`,background:c,color:"#fff",
              fontFamily:"Georgia,serif",opacity:v.trim()?1:0.5}}>add</button>
        </div>
      </div>
    </div>
  );
}

// ─── COLOR PICKER ──────────────────────────────────────────────────────────
function ColorPicker({x,y,onPick,onCancel}){
  return(
    <div style={{position:"fixed",inset:0,zIndex:400}} onClick={onCancel}>
      <div style={{position:"absolute",
        left:clamp(x-88,8,window.innerWidth-200),
        top:clamp(y+10,8,window.innerHeight-90),
        background:"#18182A",border:"0.5px solid #2A2A42",
        borderRadius:12,padding:"10px 12px",
        display:"flex",gap:8,flexWrap:"wrap",width:176,
        boxShadow:"0 8px 40px rgba(0,0,0,0.55)"}} onClick={e=>e.stopPropagation()}>
        {COLOR_KEYS.map(k=>(
          <button key={k} onClick={()=>onPick(k)}
            style={{width:28,height:28,borderRadius:"50%",cursor:"pointer",
              background:COLORS[k],border:"none",outline:"none",
              transition:"transform 0.1s"}}
            onMouseEnter={e=>e.target.style.transform="scale(1.22)"}
            onMouseLeave={e=>e.target.style.transform="scale(1)"}/>
        ))}
      </div>
    </div>
  );
}

// ─── CAMERA ────────────────────────────────────────────────────────────────
function useCamera(W,H){
  const cam=useRef({x:0,y:0,z:1});
  const raf=useRef(null);
  const [,tick]=useState(0);
  const re=useCallback(()=>tick(n=>n+1),[]);
  const get=()=>cam.current;
  const w2s=(wx,wy)=>({sx:W/2+(wx-cam.current.x)*cam.current.z,sy:H/2+(wy-cam.current.y)*cam.current.z});
  const s2w=(sx,sy)=>({wx:cam.current.x+(sx-W/2)/cam.current.z,wy:cam.current.y+(sy-H/2)/cam.current.z});
  const scrR=r=>r*cam.current.z;
  const setNow=useCallback((x,y,z)=>{if(raf.current)cancelAnimationFrame(raf.current);cam.current={x,y,z};re();},[]);
  const animateTo=useCallback((tx,ty,tz,ms=500,ef=ease)=>{
    if(raf.current)cancelAnimationFrame(raf.current);
    const fr={...cam.current};const t0=performance.now();
    const step=now=>{
      const p=ef(Math.min((now-t0)/ms,1));
      cam.current={x:lerp(fr.x,tx,p),y:lerp(fr.y,ty,p),z:lerp(fr.z,tz,p)};re();
      if(p<1)raf.current=requestAnimationFrame(step);
    };
    raf.current=requestAnimationFrame(step);
  },[]);
  const zoomAt=useCallback((sx,sy,factor)=>{
    if(raf.current)cancelAnimationFrame(raf.current);
    const c=cam.current,nz=clamp(c.z*factor,0.04,20);
    const wx=c.x+(sx-W/2)/c.z,wy=c.y+(sy-H/2)/c.z;
    cam.current={x:wx-(sx-W/2)/nz,y:wy-(sy-H/2)/nz,z:nz};re();
  },[W,H]);
  return{get,w2s,s2w,scrR,setNow,animateTo,zoomAt};
}

// ─── PHYSICS ENGINE ────────────────────────────────────────────────────────
// Lightweight Verlet physics: each body has pos, vel, mass.
// Constraints: attraction springs, band/cluster containment, inter-body collision.

class Body {
  constructor(id,x,y,r,type,color,label,mass){
    this.id=id; this.type=type; this.color=color; this.label=label;
    this.x=x; this.y=y; this.r=r; this.mass=mass||r*r*0.012;
    this.vx=0; this.vy=0;
    this.pinned=false; // true while being dragged
    this.containerId=null; // band or cluster id this belongs to
  }
}

class Container {
  constructor(id,type,color,label){
    this.id=id; this.type=type; this.color=color; this.label=label||"";
    this.memberIds=new Set();
    // Outline points (recomputed each frame from members)
    this.hullPts=[];
    this.hullPath="";
  }
}

class PhysicsWorld {
  constructor(){
    this.bodies={};       // id→Body
    this.containers={};   // id→Container
    this.gravity=0;
    this.damping=0.88;    // velocity multiplier each step (mass gives inertia feel)
    this.dt=1;
    this.attractors=[];   // {bodyId, targetX, targetY, strength}
  }

  addBody(b){ this.bodies[b.id]=b; return b; }
  addContainer(c){ this.containers[c.id]=c; return c; }

  removeBody(id){
    const b=this.bodies[id]; if(!b)return;
    if(b.containerId&&this.containers[b.containerId]){
      this.containers[b.containerId].memberIds.delete(id);
    }
    delete this.bodies[id];
  }

  removeContainer(id){
    // eject all members
    const c=this.containers[id]; if(!c)return;
    c.memberIds.forEach(bid=>{if(this.bodies[bid])this.bodies[bid].containerId=null;});
    delete this.containers[id];
  }

  assignToContainer(bodyId, containerId){
    const b=this.bodies[bodyId]; if(!b)return;
    if(b.containerId&&this.containers[b.containerId])
      this.containers[b.containerId].memberIds.delete(bodyId);
    b.containerId=containerId;
    if(containerId&&this.containers[containerId])
      this.containers[containerId].memberIds.add(bodyId);
  }

  step(){
    const bodies=Object.values(this.bodies);
    const containers=Object.values(this.containers);

    // 1. Apply forces
    for(const b of bodies){
      if(b.pinned)continue;

      // Heavy damping — objects are dense, they resist movement strongly
      // Heavier mass = slightly more inertia, but still stops quickly
      const massFactor=clamp(b.mass/60,0.8,1.3);
      const damp=lerp(0.72,0.80,massFactor-0.8);
      b.vx*=damp;
      b.vy*=damp;

      // Only force: collision separation (prevent overlap)
      // No attraction, no cohesion, no cross-container pull
      // Objects stay exactly where placed unless colliding
      for(const other of bodies){
        if(other.id===b.id||other.type!=="plot")continue;
        const dx=b.x-other.x, dy=b.y-other.y;
        const d=Math.hypot(dx,dy)||0.01;
        const minD=b.r+other.r+4;
        if(d<minD){
          // Gentle separation only — no velocity buildup
          const overlap=(minD-d)/minD;
          const myShare=other.mass/(b.mass+other.mass);
          b.vx+=dx/d*overlap*myShare*0.8;
          b.vy+=dy/d*overlap*myShare*0.8;
        }
      }
    }

    // 2. Integrate — cap max speed so nothing flies off
    for(const b of bodies){
      if(b.pinned)continue;
      const speed=Math.hypot(b.vx,b.vy);
      if(speed>4){ b.vx=b.vx/speed*4; b.vy=b.vy/speed*4; }
      b.x+=b.vx*this.dt;
      b.y+=b.vy*this.dt;
    }

    // 3. Recompute container hulls (world coordinates)
    for(const con of containers){
      const members=[...con.memberIds].map(id=>this.bodies[id]).filter(Boolean);
      if(members.length===0){ con.hullPts=[]; con.hullPathWorld=null; continue; }

      // Inflate each plot radius by pad amount before sampling edge points.
      // This ensures the hull always sits OUTSIDE each circle, never pinching
      // at the tangent lines between adjacent circles (the "horn" artifact).
      const pad=con.type==="cluster"?26:16;
      const edgePts=[];
      const N=24; // more points = smoother outline, no jagged waist
      for(const m of members){
        const inflated=m.r+pad;
        for(let i=0;i<N;i++){
          const a=(i/N)*Math.PI*2;
          edgePts.push({x:m.x+Math.cos(a)*inflated, y:m.y+Math.sin(a)*inflated});
        }
      }
      const hull=convexHull(edgePts);
      con.hullPts=hull; // world coords, already padded
      con.hullPad=0;    // no additional render-time padding needed
      con.hullPathWorld=hull;
    }
  }

  // Check and update membership when a body is released
  updateMembership(bodyId){
    const b=this.bodies[bodyId]; if(!b||b.type!=="plot")return;
    for(const con of Object.values(this.containers)){
      const members=[...con.memberIds].map(id=>this.bodies[id]).filter(Boolean);
      if(members.length===0)continue;
      const cx=members.reduce((s,m)=>s+m.x,0)/members.length;
      const cy=members.reduce((s,m)=>s+m.y,0)/members.length;
      // Use hull test: roughly inside if within current hull bounds
      const estR=(con.type==="cluster"?180:120)+b.r;
      const d=Math.hypot(b.x-cx,b.y-cy);
      if(d<estR&&b.containerId!==con.id){
        this.assignToContainer(bodyId,con.id);return;
      }
    }
    // Not inside any container — remove from current one
    if(b.containerId) this.assignToContainer(bodyId,null);
  }
}

// ─── BUILD INITIAL WORLD ───────────────────────────────────────────────────
function buildWorld(){
  const world=new PhysicsWorld();

  // Cluster A
  const cA=new Container(uid(),"cluster","violet","Work");
  world.addContainer(cA);
  [[-80,-60,"teal","Ideas"],[-20,-30,"amber","Tasks"],[-70,30,"rose","Notes"]].forEach(([x,y,col,lbl])=>{
    const b=world.addBody(new Body(uid(),x,y,22,"plot",col,lbl,0));
    world.assignToContainer(b.id,cA.id);
  });

  // Cluster B
  const cB=new Container(uid(),"cluster","teal","Personal");
  world.addContainer(cB);
  [[220,50,"blue","Goals"],[270,100,"sage","Health"]].forEach(([x,y,col,lbl])=>{
    const b=world.addBody(new Body(uid(),x,y,20,"plot",col,lbl,0));
    world.assignToContainer(b.id,cB.id);
  });

  // A band
  const bA=new Container(uid(),"band","slate","");
  world.addContainer(bA);
  [[-200,120,"coral","Archive"],[-240,170,"slate","Old"]].forEach(([x,y,col,lbl])=>{
    const b=world.addBody(new Body(uid(),x,y,18,"plot",col,lbl,0));
    world.assignToContainer(b.id,bA.id);
  });

  // A loose plot
  world.addBody(new Body(uid(),-300,-180,24,"plot","amber","Float",0));

  // Fix masses based on radius
  Object.values(world.bodies).forEach(b=>{ b.mass=b.r*b.r*0.015; });

  return world;
}

// ─── TOOLBAR BUTTON ────────────────────────────────────────────────────────
function TBtn({label,onClick,active,color,ch}){
  return(
    <button onClick={onClick}
      style={{fontSize:11,padding:"4px 11px",borderRadius:20,cursor:"pointer",
        border:`0.5px solid ${active?color||"#8B7FE8":ch.border}`,
        background:active?`${color||"#8B7FE8"}22`:"transparent",
        color:active?color||"#8B7FE8":ch.dim,
        fontFamily:"Georgia,serif",transition:"all 0.15s",whiteSpace:"nowrap"}}>
      {label}
    </button>
  );
}

// ─── APP ───────────────────────────────────────────────────────────────────
export default function App(){
  const [dark,setDark]=useState(false);
  const ch=dark?CH.dark:CH.light;
  const [intro,setIntro]=useState(true);

  // Plane stack — each entry is a PhysicsWorld
  const [planeStack,setPlaneStack]=useState(()=>[buildWorld()]);
  const world=planeStack[planeStack.length-1];
  const worldRef=useRef(world);
  useEffect(()=>{worldRef.current=planeStack[planeStack.length-1];},[planeStack]);

  // Render state — snapshots of physics positions for React to render
  const [renderTick,setRenderTick]=useState(0);

  // Warp
  const [warp,setWarp]=useState({active:false,dir:"in"});

  // UI state
  const [addMode,setAddMode]=useState(null);
  const [addColor,setAddColor]=useState("violet");
  const [colorPicker,setColorPicker]=useState(null);
  const [naming,setNaming]=useState(null);
  const [showTree,setShowTree]=useState(false);

  const containerRef=useRef(null);
  const [dims,setDims]=useState({w:900,h:600});
  const W=dims.w,H=dims.h;

  useEffect(()=>{
    const el=containerRef.current;if(!el)return;
    const ro=new ResizeObserver(([e])=>setDims({
      w:Math.max(400,e.contentRect.width),h:Math.max(440,e.contentRect.height)}));
    ro.observe(el);return()=>ro.disconnect();
  },[]);

  const cam=useCamera(W,H);
  const {get,w2s,s2w,scrR,setNow,animateTo,zoomAt}=cam;

  // ── Physics loop ──────────────────────────────────────────────────────────
  const physRaf=useRef(null);
  const dragState=useRef(null); // {bodyId, ptx,pty}

  useEffect(()=>{
    const step=()=>{
      const w=worldRef.current;
      // Direct position tracking for pinned body — no spring, no lag
      if(dragState.current){
        const {bodyId,targetX,targetY}=dragState.current;
        const b=w.bodies[bodyId];
        if(b&&b.pinned){
          // Track velocity for release momentum (difference from last frame)
          b._lastX=b.x; b._lastY=b.y;
          b.x=targetX; b.y=targetY;
          b.vx=0; b.vy=0; // no velocity while held
        }
      }
      for(let i=0;i<3;i++) w.step();
      setRenderTick(n=>n+1);
      physRaf.current=requestAnimationFrame(step);
    };
    physRaf.current=requestAnimationFrame(step);
    return()=>cancelAnimationFrame(physRaf.current);
  },[]);

  // ── Camera/pointer ────────────────────────────────────────────────────────
  const svgRef=useRef(null);
  const ptrs=useRef({});
  const pinchD=useRef(null);
  const isPan=useRef(false);
  const panStart=useRef(null);

  const svgRefCb=useCallback(node=>{
    if(svgRef.current)svgRef.current.removeEventListener("wheel",svgRef.current._wh);
    svgRef.current=node;if(!node)return;
    const fn=e=>{
      e.preventDefault();
      const rect=node.getBoundingClientRect();
      let d=e.deltaY;if(e.deltaMode===1)d*=24;if(e.deltaMode===2)d*=200;
      zoomAt(e.clientX-rect.left,e.clientY-rect.top,Math.exp(-d*0.0012));
      // Plane exit on extreme zoom out
      if(get().z<0.10&&planeStack.length>1) triggerPlaneExit();
    };
    node._wh=fn;node.addEventListener("wheel",fn,{passive:false});
  },[zoomAt,planeStack]);

  // ── Plane transitions ─────────────────────────────────────────────────────
  function triggerPlaneEnter(container){
    setWarp({active:true,dir:"in"});
    // Create a new world for this plane
    const newWorld=new PhysicsWorld();
    [...container.memberIds].forEach(bid=>{
      const b=worldRef.current.bodies[bid];
      if(b){
        const nb=new Body(uid(),b.x*0.4,b.y*0.4,b.r*2.2,b.type,b.color,b.label,0);
        nb.mass=nb.r*nb.r*0.015;
        newWorld.addBody(nb);
      }
    });
    const planeLabel=container.label||"Unnamed";
    const entry={id:uid(),label:planeLabel,world:newWorld};
    setTimeout(()=>{
      setPlaneStack(s=>[...s,entry]);
      setNow(0,0,0.9);
      setTimeout(()=>setWarp({active:false,dir:"in"}),300);
    },420);
  }

  function triggerPlaneExit(){
    if(planeStack.length<=1)return;
    setWarp({active:true,dir:"out"});
    animateTo(0,0,0.04,300,easeInOutQuart);
    setTimeout(()=>{
      setPlaneStack(s=>s.slice(0,-1));
      setNow(0,0,0.9);
      setTimeout(()=>setWarp({active:false,dir:"out"}),300);
    },350);
  }

  function jumpToPlane(idx){
    if(idx===planeStack.length-1)return;
    setWarp({active:true,dir:"out"});
    setTimeout(()=>{
      setPlaneStack(s=>s.slice(0,idx+1));
      setNow(0,0,0.9);
      setTimeout(()=>setWarp({active:false,dir:"out"}),300);
    },260);
  }

  // ── Drag ──────────────────────────────────────────────────────────────────
  // Drag resistance: plots move freely, bands require more hold, clusters most
  const HOLD_MS={plot:0,band:180,cluster:380};
  const pointerDown=useRef(null); // {bodyId,time,sx,sy}

  function startDrag(e,bodyId){
    e.stopPropagation();
    const b=worldRef.current.bodies[bodyId];if(!b)return;
    pointerDown.current={bodyId,time:Date.now(),sx:e.clientX,sy:e.clientY,moved:false};
    svgRef.current?.setPointerCapture(e.pointerId);
  }

  function onSvgPD(e){
    ptrs.current[e.pointerId]={x:e.clientX,y:e.clientY};
    const ids=Object.keys(ptrs.current);
    if(ids.length>=2){
      const [a,b]=ids.map(id=>ptrs.current[id]);
      pinchD.current=Math.hypot(a.x-b.x,a.y-b.y);isPan.current=false;
    } else if(!pointerDown.current){
      isPan.current=true;
      const c=get();panStart.current={px:e.clientX,py:e.clientY,cx:c.x,cy:c.y};
    }
  }

  function onSvgPM(e){
    ptrs.current[e.pointerId]={x:e.clientX,y:e.clientY};
    const ids=Object.keys(ptrs.current);

    if(ids.length>=2){
      const [a,b]=ids.map(id=>ptrs.current[id]);
      const d=Math.hypot(a.x-b.x,a.y-b.y);
      if(pinchD.current){
        const rect=svgRef.current?.getBoundingClientRect();
        if(rect)zoomAt((a.x+b.x)/2-rect.left,(a.y+b.y)/2-rect.top,d/pinchD.current);
      }
      pinchD.current=d;return;
    }

    if(pointerDown.current){
      const pd=pointerDown.current;
      const dx=e.clientX-pd.sx,dy=e.clientY-pd.sy;
      const moved=Math.hypot(dx,dy)>6;
      const b=worldRef.current.bodies[pd.bodyId];
      const held=Date.now()-pd.time>=HOLD_MS[b?.type||"plot"];

      if(moved&&!held&&!pd.moved){
        // Cancelled — too fast for this object type
        pointerDown.current=null;isPan.current=true;
        const c=get();panStart.current={px:pd.sx,py:pd.sy,cx:c.x,cy:c.y};
        return;
      }

      if((moved||held)&&b){
        pd.moved=true;
        if(!b.pinned){
          b.pinned=true;
          // Kill velocity but keep a tiny fraction for feel
          b.vx*=0.1;b.vy*=0.1;
        }
        // Convert screen to world
        const rect=svgRef.current?.getBoundingClientRect();
        if(rect){
          const {wx,wy}=s2w(e.clientX-rect.left,e.clientY-rect.top);
          dragState.current={bodyId:pd.bodyId,targetX:wx,targetY:wy};
        }
      }
      return;
    }

    if(isPan.current&&panStart.current){
      const dx=e.clientX-panStart.current.px,dy=e.clientY-panStart.current.py;
      const c=get();
      setNow(panStart.current.cx-dx/c.z,panStart.current.cy-dy/c.z,c.z);
    }
  }

  function onSvgPU(e){
    delete ptrs.current[e.pointerId];
    if(Object.keys(ptrs.current).length<2)pinchD.current=null;
    if(Object.keys(ptrs.current).length===0){
      isPan.current=false;panStart.current=null;

      if(pointerDown.current){
        const {bodyId,moved}=pointerDown.current;
        if(moved){
          const b=worldRef.current.bodies[bodyId];
          if(b){
            // Give it velocity from last frame delta — scaled down for heavy feel
            b.vx=(b.x-(b._lastX||b.x))*1.1;
            b.vy=(b.y-(b._lastY||b.y))*1.1;
            b.pinned=false;
            dragState.current=null;
            worldRef.current.updateMembership(bodyId);
          }
        } else if(addMode) {
          // Handle add-mode tap
          const rect=svgRef.current?.getBoundingClientRect();
          if(rect){
            const {wx,wy}=s2w(e.clientX-rect.left,e.clientY-rect.top);
            handleAddTap(wx,wy,e.clientX,e.clientY);
          }
          setAddMode(null);
        }
        pointerDown.current=null;
      }
    }
  }

  // ── Add objects ───────────────────────────────────────────────────────────
  function handleAddTap(wx,wy,px,py){
    setColorPicker({x:px,y:py,cb:(color)=>{
      if(addMode==="plot"){
        setNaming({prompt:"Name this plot",color,cb:(label)=>{
          const b=new Body(uid(),wx,wy,22,"plot",color,label,0);
          b.mass=b.r*b.r*0.015;
          // Give it a tiny random velocity so it feels dropped
          b.vx=(Math.random()-0.5)*1.5;b.vy=(Math.random()-0.5)*1.5;
          worldRef.current.addBody(b);
          setRenderTick(n=>n+1);
        }});
      } else if(addMode==="band"){
        const c=new Container(uid(),"band",color,"");
        worldRef.current.addContainer(c);
        setRenderTick(n=>n+1);
      } else if(addMode==="cluster"){
        setNaming({prompt:"Name this cluster",color,cb:(label)=>{
          const c=new Container(uid(),"cluster",color,label);
          worldRef.current.addContainer(c);
          setRenderTick(n=>n+1);
        }});
      }
    }});
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  const {z}=get();
  const W_=world.world||world; // handle both plane entry formats
  const bodies=Object.values(worldRef.current.bodies||{});
  const containers=Object.values(worldRef.current.containers||{});

  // Build plane stack labels for location tree
  const planeLabels=planeStack.map((p,i)=>({id:p.id||`p${i}`,label:p.label||"Surface"}));

  return(
    <>
      {intro&&<Intro onDone={()=>setIntro(false)}/>}
      {colorPicker&&<ColorPicker x={colorPicker.x} y={colorPicker.y}
        onPick={c=>{const cb=colorPicker.cb;setColorPicker(null);cb(c);}}
        onCancel={()=>setColorPicker(null)}/>}
      {naming&&<Naming prompt={naming.prompt} color={naming.color} ch={ch}
        onConfirm={v=>{const cb=naming.cb;setNaming(null);cb(v);}}
        onCancel={()=>setNaming(null)}/>}

      <div style={{fontFamily:"Georgia,serif",display:"flex",flexDirection:"column",
        borderRadius:16,overflow:"hidden",userSelect:"none",
        background:ch.bg,transition:"background 0.3s",height:"100%"}}>

        {/* TOP BAR */}
        <div style={{display:"flex",alignItems:"center",gap:8,padding:"9px 16px",
          borderBottom:`0.5px solid ${ch.border}`,background:ch.panel,
          flexShrink:0,flexWrap:"wrap",transition:"all 0.3s"}}>
          <span style={{fontSize:16,fontWeight:800,letterSpacing:"-0.03em",
            fontFamily:"Georgia,serif",color:ch.text}}>orbit</span>

          {/* breadcrumb */}
          <div style={{display:"flex",alignItems:"center",gap:4,flex:1,minWidth:0}}>
            {planeStack.map((p,i)=>(
              <span key={p.id||i} style={{display:"flex",alignItems:"center",gap:4,flexShrink:0}}>
                <span onClick={()=>jumpToPlane(i)}
                  style={{fontSize:11,padding:"2px 8px",borderRadius:12,
                    cursor:i<planeStack.length-1?"pointer":"default",
                    background:i===planeStack.length-1?"#8B7FE822":"transparent",
                    color:i===planeStack.length-1?"#8B7FE8":ch.dim,
                    fontFamily:"Georgia,serif",fontWeight:i===planeStack.length-1?600:400,
                    border:i===planeStack.length-1?"0.5px solid #8B7FE844":"none"}}>
                  {p.label||"Surface"}
                </span>
                {i<planeStack.length-1&&<span style={{color:ch.dim,fontSize:10}}>›</span>}
              </span>
            ))}
          </div>

          {/* add tools */}
          <div style={{display:"flex",gap:5}}>
            <TBtn label="· plot"    ch={ch} active={addMode==="plot"}    color="#4A9EE8"
              onClick={()=>setAddMode(m=>m==="plot"?null:"plot")}/>
            <TBtn label="○ band"    ch={ch} active={addMode==="band"}    color="#2AB882"
              onClick={()=>setAddMode(m=>m==="band"?null:"band")}/>
            <TBtn label="◎ cluster" ch={ch} active={addMode==="cluster"} color="#8B7FE8"
              onClick={()=>setAddMode(m=>m==="cluster"?null:"cluster")}/>
          </div>

          <div style={{display:"flex",gap:5,alignItems:"center"}}>
            {planeStack.length>1&&(
              <TBtn label="↑ exit" ch={ch} onClick={triggerPlaneExit} color="#E06080"/>
            )}
            <TBtn label="⌖" ch={ch} onClick={()=>setNow(0,0,1)} title="Reset view"/>
            <TBtn label="☰" ch={ch} active={showTree}
              onClick={()=>setShowTree(t=>!t)}/>
            <button onClick={()=>setDark(d=>!d)}
              style={{width:30,height:28,borderRadius:20,cursor:"pointer",
                border:`0.5px solid ${ch.border}`,background:"transparent",
                fontSize:13,display:"flex",alignItems:"center",justifyContent:"center"}}>
              {dark?"☀️":"🌙"}
            </button>
          </div>
        </div>

        {addMode&&(
          <div style={{padding:"5px 16px",background:"#8B7FE811",
            borderBottom:"0.5px solid #8B7FE844",fontSize:11,color:"#8B7FE8",
            fontFamily:"Georgia,serif",flexShrink:0}}>
            Click canvas to place — Escape to cancel
          </div>
        )}

        {/* CANVAS */}
        <div ref={containerRef} style={{flex:1,position:"relative",overflow:"hidden",minHeight:440}}>
          <WarpOverlay active={warp.active} dir={warp.dir}/>

          <svg ref={svgRefCb} width={W} height={H}
            style={{display:"block",touchAction:"none",
              cursor:addMode?"crosshair":"grab",
              background:ch.bg,transition:"background 0.3s"}}
            onPointerDown={onSvgPD} onPointerMove={onSvgPM}
            onPointerUp={onSvgPU} onPointerLeave={onSvgPU}
            tabIndex={0} onKeyDown={e=>{ if(e.key==="Escape")setAddMode(null); }}>

            {/* Container outlines — hull computed in world coords, transformed to screen */}
            {containers.map(con=>{
              if(!con.hullPts||con.hullPts.length===0||con.memberIds.size===0)return null;
              const c=COLORS[con.color]||con.color;
              const isCluster=con.type==="cluster";
              // Transform hull world coords → screen coords
              const screenPts=con.hullPts.map(p=>{const {sx,sy}=w2s(p.x,p.y);return{x:sx,y:sy};});
              const pad=(con.hullPad||16)*z; // scale padding with zoom
              const path=hullPath(screenPts,pad);
              if(!path)return null;
              // Label: find topmost screen point
              const topScrPt=screenPts.reduce((m,p)=>p.y<m.y?p:m,screenPts[0]);
              return(
                <g key={con.id}>
                  <path d={path}
                    fill={`${c}${isCluster?"12":"08"}`}
                    stroke={c}
                    strokeWidth={isCluster?2.8:1.6}
                    strokeLinejoin="round"
                    opacity={0.9}/>
                  {isCluster&&con.label&&(
                    <text x={topScrPt.x} y={topScrPt.y-Math.max(10,20*z)}
                      textAnchor="middle"
                      fontSize={clamp(14*z,9,20)} fontFamily="Georgia,serif"
                      fontWeight="700" fill={c} opacity={0.85}
                      style={{pointerEvents:"none",userSelect:"none"}}>
                      {con.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Plots */}
            {bodies.filter(b=>b.type==="plot").map(b=>{
              const {sx,sy}=w2s(b.x,b.y);
              const sr=scrR(b.r);
              const c=COLORS[b.color]||b.color;
              const showLabel=sr>14;
              if(sx+sr<-60||sx-sr>W+60||sy+sr<-60||sy-sr>H+60)return null;
              return(
                <g key={b.id} style={{cursor:b.pinned?"grabbing":"grab"}}
                  onPointerDown={e=>startDrag(e,b.id)}>
                  <circle cx={sx} cy={sy} r={Math.max(2,sr)} fill={c}
                    fillOpacity={0.88} stroke={c} strokeWidth={0.5}
                    style={{filter:b.pinned?`drop-shadow(0 2px 8px ${c}88)`:""}}/>
                  {showLabel&&(
                    <text x={sx} y={sy+sr+Math.max(4,sr*0.18)} textAnchor="middle"
                      fontSize={clamp(sr*0.55,7,13)} fontFamily="Georgia,serif"
                      fill={c} opacity={0.75}
                      style={{pointerEvents:"none",userSelect:"none"}}>
                      {b.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* zoom badge */}
          <div style={{position:"absolute",bottom:14,left:14,pointerEvents:"none",
            fontSize:10,color:ch.dim,fontFamily:"Georgia,serif",
            background:ch.panel,padding:"3px 10px",borderRadius:10,
            border:`0.5px solid ${ch.border}`,letterSpacing:"0.05em"}}>
            {Math.round(z*100)}% · depth {planeStack.length-1}
          </div>

          {/* zoom buttons */}
          <div style={{position:"absolute",bottom:14,right:showTree?232:14,
            display:"flex",flexDirection:"column",gap:4,transition:"right 0.25s"}}>
            {[["＋",1.25],["－",0.80]].map(([l,f])=>(
              <button key={l}
                onClick={()=>{const c=get();animateTo(c.x,c.y,clamp(c.z*f,0.04,20),200);}}
                style={{width:34,height:34,borderRadius:8,cursor:"pointer",
                  border:`0.5px solid ${ch.border}`,background:ch.panel,
                  color:ch.dim,fontSize:16,display:"flex",alignItems:"center",
                  justifyContent:"center"}}>
                {l}
              </button>
            ))}
          </div>

          {showTree&&(
            <LocationTree
              stack={planeStack.map((p,i)=>({id:p.id||`p${i}`,label:p.label||"Surface"}))}
              onJump={jumpToPlane} ch={ch} onClose={()=>setShowTree(false)}/>
          )}
        </div>

        {/* STATUS */}
        <div style={{padding:"5px 16px",borderTop:`0.5px solid ${ch.border}`,
          background:ch.panel,display:"flex",alignItems:"center",gap:8,
          flexShrink:0,fontSize:10,color:ch.dim,fontFamily:"Georgia,serif"}}>
          <span style={{color:"#4A9EE8"}}>· plots</span>
          <span style={{color:"#2AB882"}}>○ bands</span>
          <span style={{color:"#8B7FE8"}}>◎ clusters</span>
          <span style={{marginLeft:8}}>{bodies.filter(b=>b.type==="plot").length} plots · {containers.length} containers</span>
          <span style={{marginLeft:"auto",opacity:0.5}}>{Math.round(z*100)}%</span>
        </div>
      </div>
    </>
  );
}
