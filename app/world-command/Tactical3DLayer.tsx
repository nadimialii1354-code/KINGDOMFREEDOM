"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type TacticalUnitKind = "infantry" | "antiTank" | "tank" | "ship" | "carrier" | "sub" | "cargo" | "fighter";
export type TacticalUnit = {
  id: string; kind: TacticalUnitKind; x: number; y: number; heading: number; color: string;
  selected?: boolean; moving?: boolean; altitude?: number; scale?: number;
};
type ViewBox = { x: number; y: number; width: number; height: number };
type LayerProps = { units: TacticalUnit[]; viewBox: ViewBox; onReady?: (ready: boolean) => void };
const TILT = 38 * Math.PI / 180, COS_TILT = Math.cos(TILT), SIN_TILT = Math.sin(TILT);

function createRenderer() {
  const canvas = document.createElement("canvas");
  const attributes: WebGLContextAttributes = { alpha: true, antialias: true, powerPreference: "low-power" };
  let context: WebGL2RenderingContext | WebGLRenderingContext | null = null;
  try {
    context = canvas.getContext("webgl2", attributes) as WebGL2RenderingContext | null;
    if (!context) context = canvas.getContext("webgl", attributes) as WebGLRenderingContext | null;
  } catch {
    return null;
  }
  if (!context) return null;
  try {
    return new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
}

function addBox(g: THREE.Group, size: [number,number,number], p: [number,number,number], m: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
  mesh.position.set(...p); mesh.castShadow = true; g.add(mesh); return mesh;
}
function addCyl(g: THREE.Group, rt: number, rb: number, h: number, p: [number,number,number], m: THREE.Material, n=8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,n),m);
  mesh.rotation.x=Math.PI/2; mesh.position.set(...p); mesh.castShadow=true; g.add(mesh); return mesh;
}
function buildModel(kind: TacticalUnitKind, color: string) {
  const g=new THREE.Group();
  const team=new THREE.MeshStandardMaterial({color,roughness:.72,metalness:.12,flatShading:true});
  const armor=new THREE.MeshStandardMaterial({color:0x53675d,roughness:.76,metalness:.28,flatShading:true});
  const dark=new THREE.MeshStandardMaterial({color:0x17242a,roughness:.88,metalness:.12,flatShading:true});
  const steel=new THREE.MeshStandardMaterial({color:0xa9b7b2,roughness:.45,metalness:.62,flatShading:true});
  const trim=new THREE.MeshStandardMaterial({color:0xe1c77f,roughness:.62,metalness:.25,flatShading:true});
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(15,20),new THREE.MeshBasicMaterial({color:0x02080b,transparent:true,opacity:.28,depthWrite:false}));
  shadow.position.z=.25;g.add(shadow);
  const ring=new THREE.Mesh(new THREE.RingGeometry(13,15,24),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,side:THREE.DoubleSide,depthWrite:false}));
  ring.position.z=.8;g.add(ring);
  const selected=new THREE.Mesh(new THREE.RingGeometry(17,19,24),new THREE.MeshBasicMaterial({color:0xffdf91,transparent:true,opacity:.98,side:THREE.DoubleSide,depthWrite:false}));
  selected.position.z=1.2;selected.visible=false;g.add(selected);g.userData.selectedRing=selected;

  if(kind==="infantry"||kind==="antiTank"){
    const body=new THREE.Mesh(new THREE.CapsuleGeometry(4.1,10,3,6),team);body.rotation.x=Math.PI/2;body.position.set(0,-1,12);g.add(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(4.1,9,7),steel);head.position.set(0,5,22);g.add(head);
    const helmet=new THREE.Mesh(new THREE.SphereGeometry(4.5,8,5,0,Math.PI*2,0,Math.PI/2),armor);helmet.position.set(0,5,23);g.add(helmet);
    for(const side of [-1,1]){
      const leg=addCyl(g,1.8,2.1,10,[side*2.5,-1,5],dark,6);leg.rotation.z=side*.08;
      const arm=addCyl(g,1.45,1.7,10,[side*5,1,13],team,6);arm.rotation.z=side*.12;
    }
    addBox(g,[5,7,8],[-5,-3,13],armor);
    if(kind==="antiTank"){addBox(g,[3,21,3],[5,3,17],dark);addBox(g,[5,3,4],[5,13,17],trim);}
    else{addBox(g,[2.2,17,2.2],[4.5,4,13],dark);addBox(g,[5,3,2.5],[4.5,-3,13],steel);}
  }else if(kind==="tank"){
    addBox(g,[30,42,8],[0,0,5],armor);addBox(g,[34,35,3],[0,0,1.6],dark);
    for(const side of [-1,1]){
      addBox(g,[6,43,9],[side*17,0,4],dark);
      for(let i=-2;i<=2;i++)addCyl(g,3.1,3.1,2,[side*17,i*7,4],steel,8).rotation.y=Math.PI/2;
    }
    addCyl(g,9,10,5,[0,1,11],team,10);addBox(g,[4,25,4],[0,16,13],steel);addCyl(g,3,3,2,[0,-5,14],trim,8);
  }else if(kind==="ship"||kind==="carrier"||kind==="sub"||kind==="cargo"){
    const submarine=kind==="sub",carrier=kind==="carrier",length=carrier?62:submarine?48:52,width=carrier?13:submarine?8:11;
    const hull=new THREE.Mesh(new THREE.ConeGeometry(width,length,8,1),submarine?dark:armor);hull.position.set(0,0,2.8);g.add(hull);
    if(carrier){
      addBox(g,[22,57,2.5],[0,0,5],dark);addBox(g,[17,52,1.5],[0,0,6.5],team);
      addBox(g,[6,11,7],[6,9,10],steel);addBox(g,[2,38,1],[-5,-1,7.5],trim);
    }else if(submarine){
      addCyl(g,6,6,38,[0,0,4],dark,10);addBox(g,[5,9,5],[0,1,9],armor);addBox(g,[2,11,2],[0,6,10],steel);
    }else{
      addBox(g,[width*1.3,length*.66,2.5],[0,-3,5],dark);addBox(g,[width*.75,11,7],[0,-4,10],steel);addBox(g,[2,15,2],[0,5,12],trim);
      if(kind==="cargo"){for(let row=0;row<3;row++)for(let col=-1;col<=1;col++)addBox(g,[5,7,5],[col*4,8-row*8,8],row%2?team:steel);}
      else for(const y of [-14,14]){addCyl(g,3.3,3.3,3,[0,y,10],steel,8);addBox(g,[2,12,2],[0,y+5,12],steel);}
    }
  }else if(kind==="fighter"){
    const fuselage=new THREE.Mesh(new THREE.CylinderGeometry(2.2,3.1,43,8),steel);fuselage.position.set(0,0,4);g.add(fuselage);
    const nose=new THREE.Mesh(new THREE.ConeGeometry(2.4,10,8),dark);nose.position.set(0,26,4);g.add(nose);
    addBox(g,[39,8,2.3],[0,1,3.5],armor);addBox(g,[18,5,2],[0,-17,4],team);addBox(g,[2.2,9,5],[0,-17,6.5],team);
    for(const side of [-1,1]){
      const engine=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.8,10,7),dark);engine.position.set(side*4.5,-20,3);g.add(engine);
      const flame=new THREE.Mesh(new THREE.ConeGeometry(1.5,8,7),new THREE.MeshBasicMaterial({color:0x77d9ff,transparent:true,opacity:.7}));
      flame.rotation.x=Math.PI;flame.position.set(side*4.5,-29,3);g.add(flame);
    }
  }
  g.userData.kind=kind;return g;
}
function disposeGroup(g: THREE.Group){
  g.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.geometry)mesh.geometry.dispose();if(mesh.material)(Array.isArray(mesh.material)?mesh.material:[mesh.material]).forEach(m=>m.dispose());});
}

export default function Tactical3DLayer({units,viewBox,onReady}:LayerProps){
  const host=useRef<HTMLDivElement>(null),unitsRef=useRef(units),viewRef=useRef(viewBox),readyRef=useRef(onReady);
  unitsRef.current=units;viewRef.current=viewBox;readyRef.current=onReady;
  useEffect(()=>{
    const node=host.current;if(!node)return;
    const created=createRenderer();
    if(!created){readyRef.current?.(false);return;}
    const renderer=created;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    renderer.domElement.className="tactical-3d-canvas";node.appendChild(renderer.domElement);
    const scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xd7e9ef,0x23352d,1.65));
    const key=new THREE.DirectionalLight(0xfff1d2,2.3);key.position.set(-240,-320,620);scene.add(key);
    const fill=new THREE.DirectionalLight(0x8ec9df,.7);fill.position.set(300,260,280);scene.add(fill);
    const camera=new THREE.OrthographicCamera(-600,600,300,-300,.1,5000);camera.up.set(0,COS_TILT,SIN_TILT);
    const objects=new Map<string,{group:THREE.Group;kind:TacticalUnitKind;color:string}>();
    let raf=0,disposed=false,lastW=0,lastH=0;const clock=new THREE.Clock();
    const sync=(time:number)=>{
      const live=new Set<string>();
      for(const unit of unitsRef.current){
        live.add(unit.id);let item=objects.get(unit.id);
        if(!item||item.kind!==unit.kind||item.color!==unit.color){
          if(item){scene.remove(item.group);disposeGroup(item.group);}
          const group=buildModel(unit.kind,unit.color);scene.add(group);item={group,kind:unit.kind,color:unit.color};objects.set(unit.id,item);
        }
        const g=item.group;
        g.position.set(unit.x,-unit.y/COS_TILT,(unit.altitude??0)+(unit.kind==="fighter"?Math.sin(time*3.2+unit.x)*2.1:["ship","carrier","sub","cargo"].includes(unit.kind)?Math.sin(time*1.8+unit.y)*.7:0));
        g.rotation.set(0,0,unit.heading+(["ship","carrier"].includes(unit.kind)?Math.sin(time*1.3+unit.y)*.012:0));
        g.scale.setScalar(unit.scale??1);
        const ring=g.userData.selectedRing as THREE.Mesh|undefined;if(ring)ring.visible=!!unit.selected;
      }
      for(const [id,item] of objects)if(!live.has(id)){scene.remove(item.group);disposeGroup(item.group);objects.delete(id);}
    };
    const resize=()=>{
      const width=Math.max(1,node.clientWidth),height=Math.max(1,node.clientHeight);if(width===lastW&&height===lastH)return;
      lastW=width;lastH=height;renderer.setSize(width,height,false);
    };
    const draw=()=>{
      if(disposed)return;resize();
      const width=lastW,height=lastH,box=viewRef.current,aspect=box.width/box.height,frameAspect=width/height;
      let vw=width,vh=height,vx=0,vy=0;
      if(frameAspect>aspect){vh=height;vw=height*aspect;vx=(width-vw)/2;}else{vw=width;vh=width/aspect;vy=(height-vh)/2;}
      const sy=height-vy-vh;renderer.setViewport(vx,sy,vw,vh);renderer.setScissor(vx,sy,vw,vh);renderer.setScissorTest(true);
      camera.left=-box.width/2;camera.right=box.width/2;camera.top=box.height/2;camera.bottom=-box.height/2;camera.updateProjectionMatrix();
      const cx=box.x+box.width/2,cy=-(box.y+box.height/2)/COS_TILT;
      camera.position.set(cx,cy-SIN_TILT*1800,COS_TILT*1800);camera.lookAt(cx,cy,0);
      sync(clock.getElapsedTime());renderer.render(scene,camera);raf=requestAnimationFrame(draw);
    };
    const observer=new ResizeObserver(resize);observer.observe(node);readyRef.current?.(true);draw();
    return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();for(const item of objects.values()){scene.remove(item.group);disposeGroup(item.group);}objects.clear();renderer.dispose();renderer.domElement.remove();readyRef.current?.(false);};
  },[]);
  return <div ref={host} className="tactical-3d-layer" aria-hidden="true"/>;
}

export function Unit3DPreview(){
  const host=useRef<HTMLDivElement>(null);
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    const node=host.current;if(!node)return;
    const created=createRenderer();if(!created){setAvailable(false);return;}
    const renderer=created;setAvailable(true);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.domElement.className="unit-showcase-canvas";node.appendChild(renderer.domElement);
    const scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xd8e8ef,0x24362e,1.7));
    const light=new THREE.DirectionalLight(0xffe9c2,2.1);light.position.set(-100,-160,260);scene.add(light);
    const camera=new THREE.OrthographicCamera(-150,150,88,-88,.1,1000);camera.up.set(0,1,0);camera.position.set(0,-230,250);camera.lookAt(0,0,0);
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(290,140),new THREE.MeshStandardMaterial({color:0x142b32,roughness:1,metalness:0}));floor.position.z=-2;scene.add(floor);
    const models=[buildModel("infantry","#9ad8b4"),buildModel("tank","#b8c98b"),buildModel("ship","#78c8dd"),buildModel("fighter","#d4d9e8")];
    models.forEach((model,i)=>{model.position.x=[-108,-36,36,108][i];model.scale.setScalar(i===0?.95:i===1?.86:.8);scene.add(model);});
    let raf=0,disposed=false,lastW=0,lastH=0;
    const resize=()=>{
      const w=Math.max(1,node.clientWidth),h=Math.max(1,node.clientHeight);if(w===lastW&&h===lastH)return;lastW=w;lastH=h;renderer.setSize(w,h,false);
      const aspect=300/176,frame=w/h;let vw=w,vh=h,vx=0,vy=0;
      if(frame>aspect){vh=h;vw=h*aspect;vx=(w-vw)/2;}else{vw=w;vh=w/aspect;vy=(h-vh)/2;}
      const sy=h-vy-vh;renderer.setViewport(vx,sy,vw,vh);renderer.setScissor(vx,sy,vw,vh);renderer.setScissorTest(true);
    };
    const observer=new ResizeObserver(resize);observer.observe(node);
    const tick=()=>{if(disposed)return;resize();const t=performance.now()*.00022;models.forEach((m,i)=>{m.rotation.z=Math.sin(t+i*.8)*.18;m.position.z=Math.sin(t*2+i)*1.2;});renderer.render(scene,camera);raf=requestAnimationFrame(tick);};
    resize();tick();
    return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();models.forEach(m=>{scene.remove(m);disposeGroup(m);});renderer.dispose();renderer.domElement.remove();};
  },[]);
  return <div className="unit-showcase-3d" data-webgl={available?"ready":"fallback"}><div ref={host} className="unit-showcase-3d-stage" aria-hidden="true"><div className="unit-showcase-3d-fallback"><span>♟</span><span>▣</span><span>⚓</span><span>✈</span></div></div><div className="unit-showcase-3d-labels"><span>پیاده‌نظام</span><span>تانک</span><span>ناو جنگی</span><span>جنگنده</span></div></div>;
}

