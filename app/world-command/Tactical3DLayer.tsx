"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type TacticalUnitKind = "infantry" | "antiTank" | "tank" | "ship" | "carrier" | "sub" | "cargo" | "fighter";
export type TacticalUnit = {
  id: string; kind: TacticalUnitKind; x: number; y: number; heading: number; color: string;
  selected?: boolean; moving?: boolean; altitude?: number; scale?: number;
  health?: number; bank?: number; destroyed?: boolean;
};
export type TacticalEffectKind = "ground" | "air" | "naval";
export type TacticalEffect = { id: string; kind: TacticalEffectKind; x: number; y: number; heading: number; color: string; intensity: number; impact?: boolean };
type ViewBox = { x: number; y: number; width: number; height: number };
type LayerProps = { units: TacticalUnit[]; effects?: TacticalEffect[]; viewBox: ViewBox; onReady?: (ready: boolean) => void };
type Limb = { mesh: THREE.Mesh; base: number; phase: number };
const TILT = 38 * Math.PI / 180, COS_TILT = Math.cos(TILT), SIN_TILT = Math.sin(TILT);

function createRenderer() {
  const canvas = document.createElement("canvas");
  const attributes: WebGLContextAttributes = { alpha: true, antialias: true, powerPreference: "low-power" };
  try { if (!canvas.getContext("webgl2", attributes)) return null; } catch { return null; }
  try { return new THREE.WebGLRenderer({ canvas, ...attributes }); } catch { return null; }
}
function addBox(g: THREE.Group, size: [number,number,number], p: [number,number,number], m: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
  mesh.position.set(...p); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh;
}
function addCyl(g: THREE.Group, rt: number, rb: number, h: number, p: [number,number,number], m: THREE.Material, n=8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,n),m);
  mesh.rotation.x=Math.PI/2; mesh.position.set(...p); mesh.castShadow=true; g.add(mesh); return mesh;
}
function addPlate(g: THREE.Group, points: [number,number][], depth: number, z: number, material: THREE.Material) {
  const shape = new THREE.Shape();
  points.forEach(([x,y],i)=>i===0?shape.moveTo(x,y):shape.lineTo(x,y));
  shape.closePath();
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:true,bevelSegments:1,bevelSize:.55,bevelThickness:.45}),material);
  mesh.position.z=z; mesh.castShadow=true; mesh.receiveShadow=true; g.add(mesh); return mesh;
}
function addWake(g: THREE.Group,x:number,material:THREE.LineBasicMaterial) {
  const geometry=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x,-34,.65),new THREE.Vector3(x*1.25,-23,.65),new THREE.Vector3(x*1.5,-12,.65)]);
  const line=new THREE.Line(geometry,material);g.add(line);return line;
}
function buildModel(kind: TacticalUnitKind, color: string) {
  const g=new THREE.Group();
  const team=new THREE.MeshStandardMaterial({color,roughness:.72,metalness:.12,flatShading:true});
  const armor=new THREE.MeshStandardMaterial({color:0x53675d,roughness:.76,metalness:.28,flatShading:true});
  const dark=new THREE.MeshStandardMaterial({color:0x17242a,roughness:.88,metalness:.12,flatShading:true});
  const steel=new THREE.MeshStandardMaterial({color:0xa9b7b2,roughness:.45,metalness:.62,flatShading:true});
  const trim=new THREE.MeshStandardMaterial({color:0xe1c77f,roughness:.62,metalness:.25,flatShading:true});
  const glass=new THREE.MeshStandardMaterial({color:0x7fc5d9,roughness:.18,metalness:.38,transparent:true,opacity:.82});
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(15,20),new THREE.MeshBasicMaterial({color:0x02080b,transparent:true,opacity:.28,depthWrite:false}));
  shadow.position.z=.25;g.add(shadow);
  const ring=new THREE.Mesh(new THREE.RingGeometry(13,15,24),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,side:THREE.DoubleSide,depthWrite:false}));
  ring.position.z=.8;g.add(ring);
  const selected=new THREE.Mesh(new THREE.RingGeometry(17,19,24),new THREE.MeshBasicMaterial({color:0xffdf91,transparent:true,opacity:.98,side:THREE.DoubleSide,depthWrite:false}));
  selected.position.z=1.2;selected.visible=false;g.add(selected);g.userData.selectedRing=selected;
  g.userData.walkers=[] as Limb[];
  g.userData.flames=[] as THREE.Mesh[];
  g.userData.wakes=[] as THREE.Line[];
  g.userData.rotors=[] as THREE.Object3D[];

  if(kind==="infantry"||kind==="antiTank"){
    const body=new THREE.Mesh(new THREE.CapsuleGeometry(4.1,10,3,6),team);body.rotation.x=Math.PI/2;body.position.set(0,-1,12);g.add(body);
    const head=new THREE.Mesh(new THREE.SphereGeometry(4.1,9,7),steel);head.position.set(0,5,22);g.add(head);
    const helmet=new THREE.Mesh(new THREE.SphereGeometry(4.5,8,5,0,Math.PI*2,0,Math.PI/2),armor);helmet.position.set(0,5,23);g.add(helmet);
    for(const side of [-1,1]){
      const leg=addCyl(g,1.8,2.1,10,[side*2.5,-1,5],dark,6);
      const arm=addCyl(g,1.45,1.7,10,[side*5,1,13],team,6);
      (g.userData.walkers as Limb[]).push({mesh:leg,base:leg.rotation.x,phase:side===-1?0:Math.PI},{mesh:arm,base:arm.rotation.x,phase:side===-1?Math.PI:0});
    }
    addBox(g,[5,7,8],[-5,-3,13],armor);
    addBox(g,[5,7,7],[-5,-8,13],dark);
    if(kind==="antiTank"){
      addBox(g,[3,21,3],[5,3,17],dark);addBox(g,[5,3,4],[5,13,17],trim);
      addBox(g,[4,13,3],[8,2,17],steel);
    }else{
      addBox(g,[2.2,17,2.2],[4.5,4,13],dark);addBox(g,[5,3,2.5],[4.5,-3,13],steel);
      addBox(g,[1.2,7,1.2],[4.5,14,13],trim);
    }
  }else if(kind==="tank"){
    addBox(g,[30,42,8],[0,0,5],armor);addBox(g,[34,35,3],[0,0,1.6],dark);
    for(const side of [-1,1]){
      addBox(g,[6,43,9],[side*17,0,4],dark);
      addBox(g,[1.2,35,5],[side*20,0,4],steel);
      for(let i=-2;i<=2;i++){
        const wheel=addCyl(g,3.1,3.1,2,[side*17,i*7,4],steel,8);wheel.rotation.y=Math.PI/2;
        addCyl(g,1.1,1.1,2.3,[side*18.3,i*7,4],dark,8).rotation.y=Math.PI/2;
      }
    }
    addCyl(g,9,10,5,[0,1,11],team,10);
    addCyl(g,5.8,6.2,2,[0,1,14],dark,10);
    addBox(g,[4,25,4],[0,16,13],steel);
    addCyl(g,3,3,2,[0,-5,14],trim,8);
    addBox(g,[3,8,2],[0,-8,16],dark);
    const hatch=new THREE.Mesh(new THREE.CylinderGeometry(2.5,2.5,1.5,8),trim);hatch.position.set(0,-1,14.5);g.add(hatch);
  }else if(kind==="ship"||kind==="carrier"||kind==="sub"||kind==="cargo"){
    const submarine=kind==="sub",carrier=kind==="carrier",cargo=kind==="cargo";
    const length=carrier?64:submarine?50:cargo?54:56,width=carrier?16:submarine?9:cargo?12:13;
    addPlate(g,[[-width*.43,-length*.5],[width*.43,-length*.5],[width*.5,length*.22],[width*.43,length*.39],[0,length*.5],[-width*.43,length*.39],[-width*.5,length*.22]],3.8,1,submarine?dark:armor);
    if(submarine){
      const hull=new THREE.Mesh(new THREE.CapsuleGeometry(5.1,34,5,10),dark);hull.position.set(0,0,4.4);g.add(hull);
      addBox(g,[5,11,4],[0,2,8],armor);addBox(g,[2,8,7],[0,5,11],steel);
      addPlate(g,[[-9,-16],[-3,-16],[-3,-8],[3,-8],[3,-16],[9,-16],[7,-10],[0,-6],[-7,-10]],1.5,5,dark);
      const prop=new THREE.Group();prop.position.set(0,-24,4);g.add(prop);
      for(let i=0;i<4;i++){const blade=addBox(prop,[1.3,8,1],[0,0,0],steel);blade.rotation.z=i*Math.PI/2;}
      (g.userData.rotors as THREE.Object3D[]).push(prop);
    }else if(carrier){
      addBox(g,[23,59,2.2],[0,0,5.2],dark);addBox(g,[20,56,1.1],[0,0,6.7],team);
      addBox(g,[.75,50,.18],[0,0,7.35],trim);
      for(const side of [-1,1])addBox(g,[.38,53,.15],[side*8.8,0,7.3],steel);
      for(const y of [-20,-10,0,10,20])addBox(g,[7,.35,.16],[0,y,7.4],trim);
      addBox(g,[6,12,7],[7,9,11],steel);addBox(g,[2,8,8],[7,10,18],dark);
      addBox(g,[1.2,18,1.2],[7,8,22],trim);
      for(const y of [-15,0,15]){
        addBox(g,[9,3,1],[0,y,7.8],armor);
        addBox(g,[1.4,8,1.1],[0,y+2,8.4],steel);
      }
      for(const x of [-5,5]){
        addBox(g,[7,3,1],[x,-7,8.1],steel);
        addBox(g,[1.5,12,1],[x,-7,8.5],team);
      }
    }else{
      addBox(g,[width*1.3,length*.66,2.5],[0,-3,5],dark);
      addBox(g,[width*.75,11,7],[0,-4,10],steel);
      addBox(g,[2,15,2],[0,5,12],trim);
      if(cargo){
        for(let row=0;row<3;row++)for(let col=-1;col<=1;col++){
          addBox(g,[5,7,5],[col*4,8-row*8,8],row%2?team:steel);
          addBox(g,[5.1,.35,5.1],[col*4,8-row*8,10.6],trim);
        }
      }else{
        for(const y of [-16,15]){
          addCyl(g,3.3,3.3,3,[0,y,10],steel,8);
          addBox(g,[2,12,2],[0,y+5,12],steel);
          addBox(g,[5,2,1.5],[0,y,12.8],trim);
        }
        addBox(g,[7,8,5],[0,3,12],team);
        addBox(g,[2,13,1.5],[0,5,16],dark);
      }
    }
    const wakeMaterial=new THREE.LineBasicMaterial({color:0x9edcf0,transparent:true,opacity:0,depthWrite:false});
    (g.userData.wakes as THREE.Line[]).push(addWake(g,-5,wakeMaterial),addWake(g,5,wakeMaterial));
  }else if(kind==="fighter"){
    const fuselage=new THREE.Mesh(new THREE.CylinderGeometry(2.2,3.1,43,10),steel);fuselage.position.set(0,0,4);g.add(fuselage);
    const nose=new THREE.Mesh(new THREE.ConeGeometry(2.4,10,10),dark);nose.position.set(0,26,4);g.add(nose);
    addPlate(g,[[-3,-22],[3,-22],[5,-8],[22,7],[21,11],[4,3],[3,14],[-3,14],[-4,3],[-21,11],[-22,7],[-5,-8]],1.7,3.2,armor);
    addPlate(g,[[-3,-20],[3,-20],[5,-13],[10,-7],[9,-4],[3,-9],[-3,-9],[-9,-4],[-10,-7],[-5,-13]],1.2,3.1,team);
    addPlate(g,[[-2,-19],[2,-19],[3,-12],[2,-10],[-2,-10],[-3,-12]],2.2,5,team);
    const canopy=new THREE.Mesh(new THREE.SphereGeometry(2.6,10,7),glass);canopy.scale.set(.8,2.8,.85);canopy.position.set(0,8,6.3);g.add(canopy);
    for(const side of [-1,1]){
      addBox(g,[2,9,4],[side*4.2,-19,3],dark);
      addBox(g,[2.5,7,2],[side*12,0,2.7],steel);
      const engine=new THREE.Mesh(new THREE.CylinderGeometry(1.5,1.8,10,8),dark);engine.position.set(side*4.5,-20,3);g.add(engine);
      const flame=new THREE.Mesh(new THREE.ConeGeometry(1.5,9,8),new THREE.MeshBasicMaterial({color:0x77d9ff,transparent:true,opacity:.72,depthWrite:false}));
      flame.rotation.x=Math.PI;flame.position.set(side*4.5,-29,3);g.add(flame);(g.userData.flames as THREE.Mesh[]).push(flame);
      addBox(g,[2.2,8,1.4],[side*11,-5,1.8],trim);
      addBox(g,[2.2,8,1.4],[side*15,1,1.8],dark);
    }
    const trailMaterial=new THREE.LineBasicMaterial({color:0x8edcff,transparent:true,opacity:0,depthWrite:false});
    (g.userData.wakes as THREE.Line[]).push(addWake(g,-2.2,trailMaterial),addWake(g,2.2,trailMaterial));
  }
  const healthBack=new THREE.Mesh(new THREE.BoxGeometry(38,3,1.1),new THREE.MeshBasicMaterial({color:0x07131a,transparent:true,opacity:.92,depthWrite:false}));
  healthBack.position.set(0,0,48);healthBack.renderOrder=10;g.add(healthBack);g.userData.healthBack=healthBack;
  const healthFill=new THREE.Mesh(new THREE.BoxGeometry(34,1.6,1.2),new THREE.MeshBasicMaterial({color:0x5bd6a7,depthWrite:false}));
  healthFill.position.set(0,0,49);healthFill.renderOrder=11;g.add(healthFill);g.userData.healthFill=healthFill;
  const damageSmoke=new THREE.Mesh(new THREE.SphereGeometry(3.6,8,6),new THREE.MeshBasicMaterial({color:0x6b777c,transparent:true,opacity:0,depthWrite:false}));
  damageSmoke.position.set(4,0,55);damageSmoke.renderOrder=12;g.add(damageSmoke);g.userData.damageSmoke=damageSmoke;
  if(["fighter","carrier","ship","sub","cargo"].includes(kind)){
    const fire=new THREE.Mesh(new THREE.ConeGeometry(3.2,13,7),new THREE.MeshBasicMaterial({
      color:0xff8532,transparent:true,opacity:.84,depthWrite:false,blending:THREE.AdditiveBlending
    }));
    fire.rotation.x=Math.PI/2;fire.position.set(0,-11,10);
    fire.visible=false;g.add(fire);g.userData.fire=fire;
    damageSmoke.position.set(0,-12,21);
  }
  g.userData.kind=kind;return g;
}
type ShotVisual = { mesh: THREE.Mesh; trail: THREE.Line; phase: number };
type SmokeVisual = { mesh: THREE.Mesh; phase: number };
type EffectVisual = { group: THREE.Group; kind: TacticalEffectKind; color: string; shots: ShotVisual[]; smoke: SmokeVisual[]; flash: THREE.Mesh; ring: THREE.Mesh; teamRing: THREE.Mesh };
function buildEffect(kind: TacticalEffectKind, color: string): EffectVisual {
  const group = new THREE.Group();
  const projectileColor = kind === "air" ? 0x9cecff : kind === "naval" ? 0xb5e8ff : 0xffd48b;
  const impactColor = kind === "air" ? 0x8bdfff : kind === "naval" ? 0x8edbf3 : 0xffa04d;
  const smokeColor = kind === "naval" ? 0x91bdc8 : 0x59666b;
  const shots: ShotVisual[] = [];
  for (let i = 0; i < 3; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(kind === "air" ? 2.1 : 1.75, 7, 5), new THREE.MeshBasicMaterial({ color: projectileColor }));
    group.add(mesh);
    const trailGeometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-58, 0, 8), new THREE.Vector3(-58, 0, 8)]);
    const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({ color: projectileColor, transparent: true, opacity: .82, depthWrite: false }));
    group.add(trail);
    shots.push({ mesh, trail, phase: i * .13 });
  }
  const flash = new THREE.Mesh(new THREE.SphereGeometry(5, 9, 7), new THREE.MeshBasicMaterial({ color: impactColor, transparent: true, opacity: 0, depthWrite: false }));
  flash.visible = false; group.add(flash);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3, 5, 20), new THREE.MeshBasicMaterial({ color: impactColor, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  ring.position.z = 1; group.add(ring);
  const teamRing = new THREE.Mesh(new THREE.RingGeometry(8, 10, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
  teamRing.position.z = .7; group.add(teamRing);
  const smoke: SmokeVisual[] = [];
  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(3.2 + i * .45, 7, 5), new THREE.MeshBasicMaterial({ color: smokeColor, transparent: true, opacity: 0, depthWrite: false }));
    mesh.visible = false; group.add(mesh); smoke.push({ mesh, phase: i * .095 });
  }
  return { group, kind, color, shots, smoke, flash, ring, teamRing };
}
function effectSeed(id: string) {
  let value = 0; for (let i = 0; i < id.length; i++) value = (value * 31 + id.charCodeAt(i)) >>> 0;
  return (value % 1000) / 1000;
}
function disposeGroup(g: THREE.Group){
  g.traverse(object=>{
    const resource=object as THREE.Mesh;
    if(resource.geometry)resource.geometry.dispose();
    if(resource.material)(Array.isArray(resource.material)?resource.material:[resource.material]).forEach(m=>m.dispose());
  });
}

export default function Tactical3DLayer({units,effects=[],viewBox,onReady}:LayerProps){
  const host=useRef<HTMLDivElement>(null),unitsRef=useRef(units),effectsRef=useRef(effects),viewRef=useRef(viewBox),readyRef=useRef(onReady);
  unitsRef.current=units;effectsRef.current=effects;viewRef.current=viewBox;readyRef.current=onReady;
  useEffect(()=>{
    const node=host.current;if(!node)return;
    const created=createRenderer();
    if(!created){readyRef.current?.(false);return;}
    const renderer=created;
    const lowPower=(navigator.hardwareConcurrency||4)<=4;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,lowPower?1.15:1.5));renderer.setClearColor(0x000000,0);
    renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    renderer.domElement.className="tactical-3d-canvas";node.appendChild(renderer.domElement);
    const scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xd7e9ef,0x23352d,1.65));
    const key=new THREE.DirectionalLight(0xfff1d2,2.3);key.position.set(-240,-320,620);scene.add(key);
    const fill=new THREE.DirectionalLight(0x8ec9df,.7);fill.position.set(300,260,280);scene.add(fill);
    const camera=new THREE.OrthographicCamera(-600,600,300,-300,.1,5000);camera.up.set(0,COS_TILT,SIN_TILT);
    const objects=new Map<string,{group:THREE.Group;kind:TacticalUnitKind;color:string}>();
    const effectObjects=new Map<string,EffectVisual>();
    let raf=0,disposed=false,lastW=0,lastH=0,lastFrame=0;
    const reducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches??false;
    const frameInterval=reducedMotion?1000/24:1000/50;
    const sync=(time:number)=>{
      const live=new Set<string>();
      for(const unit of unitsRef.current){
        live.add(unit.id);let item=objects.get(unit.id);
        if(!item||item.kind!==unit.kind||item.color!==unit.color){
          if(item){scene.remove(item.group);disposeGroup(item.group);}
          const group=buildModel(unit.kind,unit.color);scene.add(group);item={group,kind:unit.kind,color:unit.color};objects.set(unit.id,item);
        }
        const g=item.group;
        const pixel=viewRef.current.width/Math.max(1,Math.min(lastW,2*lastH));
        const bob=unit.kind==="fighter"?Math.sin(time*3.2+unit.x)*2.1:["ship","carrier","sub","cargo"].includes(unit.kind)?Math.sin(time*1.8+unit.y)*.7:0;
        const health=Math.max(0,Math.min(100,unit.health??100));
        g.position.set(unit.x,-unit.y/COS_TILT,(unit.altitude??0)+pixel*((reducedMotion?0:bob)-(unit.destroyed?3:0)));
        g.rotation.set(unit.destroyed?0.48:0,reducedMotion?0:(unit.bank??0),unit.heading+(!reducedMotion&&["ship","carrier"].includes(unit.kind)?Math.sin(time*1.3+unit.y)*.012:0));
        const healthBack=g.userData.healthBack as THREE.Mesh|undefined;
        const healthFill=g.userData.healthFill as THREE.Mesh|undefined;
        if(healthBack)healthBack.visible=health<100||!!unit.destroyed;
        if(healthFill){
          healthFill.visible=health>0&&!unit.destroyed;
          healthFill.scale.x=Math.max(.001,health/100);
          healthFill.position.x=-17*(1-health/100);
          const material=healthFill.material as THREE.MeshBasicMaterial;
          material.color.set(unit.destroyed?0x6b7280:health<30?0xf87171:health<65?0xfbbf24:0x5bd6a7);
        }
        const fire=g.userData.fire as THREE.Mesh|undefined;
        if(fire){
          fire.visible=health>0&&health<35;
          if(fire.visible)fire.scale.y=reducedMotion?1:1+.23*Math.sin(time*17+unit.x)+.12*Math.sin(time*29);
        }
        const damageSmoke=g.userData.damageSmoke as THREE.Mesh|undefined;
        if(damageSmoke){
          damageSmoke.visible=!!unit.destroyed||health<35;
          const material=damageSmoke.material as THREE.MeshBasicMaterial;
          material.opacity=unit.destroyed ? .76 : health<35?Math.min(.7,(35-health)/35*.65):0;
          if(!reducedMotion)damageSmoke.scale.setScalar((unit.destroyed?1.35:.72)+Math.sin(time*4+unit.x)*.12);
        }
        g.scale.setScalar(unit.scale??1);
        const ring=g.userData.selectedRing as THREE.Mesh|undefined;
        if(ring){
          ring.visible=!!unit.selected;
          if(unit.selected&&!reducedMotion){const pulse=(Math.sin(time*4)+1)/2;ring.scale.setScalar(1+pulse*.1);(ring.material as THREE.MeshBasicMaterial).opacity=.62+pulse*.34;}
          else{ring.scale.setScalar(1);(ring.material as THREE.MeshBasicMaterial).opacity=.95;}
        }
        const walkers=g.userData.walkers as Limb[];
        walkers.forEach(part=>{part.mesh.rotation.x=part.base+(unit.moving&&!reducedMotion?Math.sin(time*8+part.phase)*.38:0);});
        const flames=g.userData.flames as THREE.Mesh[];
        flames.forEach((flame,i)=>{
          flame.visible=!!unit.moving;
          if(unit.moving&&!reducedMotion){const pulse=.78+Math.sin(time*18+i*2)*.18;flame.scale.set(1,pulse,1);}
          else flame.scale.set(1,.72,1);
        });
        const wakes=g.userData.wakes as THREE.Line[];
        wakes.forEach(wake=>{(wake.material as THREE.LineBasicMaterial).opacity=unit.moving && !reducedMotion ? 0.48 : 0.16;});
        const rotors=g.userData.rotors as THREE.Object3D[];
        rotors.forEach((rotor,i)=>{if(unit.moving&&!reducedMotion)rotor.rotation.z=time*8+i;});
      }
      for(const [id,item] of objects)if(!live.has(id)){scene.remove(item.group);disposeGroup(item.group);objects.delete(id);}
    };
    const syncEffects=(time:number)=>{
      const live=new Set<string>();
      for(const effect of effectsRef.current){
        live.add(effect.id);let visual=effectObjects.get(effect.id);
        if(!visual||visual.kind!==effect.kind||visual.color!==effect.color){
          if(visual){scene.remove(visual.group);disposeGroup(visual.group);}
          visual=buildEffect(effect.kind,effect.color);scene.add(visual.group);effectObjects.set(effect.id,visual);
        }
        const g=visual.group;
        g.position.set(effect.x,-effect.y/COS_TILT,0);
        g.rotation.z=effect.heading;
        g.scale.setScalar((.78+Math.min(3,Math.max(1,effect.intensity))*.1)*viewRef.current.width/Math.max(1,Math.min(lastW,2*lastH)));
        const cycle=reducedMotion ? 0.86 : effect.impact ? .76+.24*((time*.95+effectSeed(effect.id))%1) : (time*(effect.kind==="air" ? 0.92 : 0.72)+effectSeed(effect.id))%1;
        for(const shot of visual.shots){
          const p=(cycle+shot.phase)%1,active=!effect.impact&&!reducedMotion&&p<.76,progress=Math.min(1,p/.76);
          shot.mesh.visible=active;shot.trail.visible=active;
          if(active){
            const x=-58+progress*66,arc=Math.sin(progress*Math.PI),z=(effect.kind==="air"?28:effect.kind==="naval"?10:7)+arc*(effect.kind==="air"?17:effect.kind==="naval"?13:19);
            const y=arc*(effect.kind==="air"?4:effect.kind==="naval"?8:5);
            shot.mesh.position.set(x,y,z);
            const attr=shot.trail.geometry.getAttribute("position") as THREE.BufferAttribute;
            attr.setXYZ(0,x-16,y,z-1);attr.setXYZ(1,x,y,z-1);attr.needsUpdate=true;
            shot.trail.geometry.computeBoundingSphere();
          }
        }
        const impact=cycle>=.76?(cycle-.76)/.24:0;
        visual.flash.visible=impact>0;
        if(impact>0){
          visual.flash.position.set(3,0,effect.kind==="air"?29:effect.kind==="naval"?9:7);
          visual.flash.scale.setScalar((effect.impact?.85:.35)+impact*2.6);
          if(effect.impact)(visual.flash.material as THREE.MeshBasicMaterial).color.set(impact<.25?0xffefb0:0xff813d);
          (visual.flash.material as THREE.MeshBasicMaterial).opacity=(1-impact)*.88;
          visual.ring.scale.setScalar(.8+impact*4.2);
          (visual.ring.material as THREE.MeshBasicMaterial).opacity=(1-impact)*.9;
          visual.teamRing.scale.setScalar(1.15+impact*4.7);
          (visual.teamRing.material as THREE.MeshBasicMaterial).opacity=(1-impact)*.72;

        }else{
          (visual.flash.material as THREE.MeshBasicMaterial).opacity=0;
          (visual.ring.material as THREE.MeshBasicMaterial).opacity=0;
          (visual.teamRing.material as THREE.MeshBasicMaterial).opacity=0;
        }
        visual.smoke.forEach((puff,i)=>{
          const local=impact-puff.phase,visible=local>0&&local<.95;
          puff.mesh.visible=visible;
          const material=puff.mesh.material as THREE.MeshBasicMaterial;
          if(visible){
            puff.mesh.position.set(2+Math.sin(i*2.1)*7+local*5,Math.cos(i*1.7)*6,8+local*31+i*1.3);
            puff.mesh.scale.setScalar(.5+local*2.1+i*.09);material.opacity=(1-local/.95)*.48;
          }else material.opacity=0;
        });
      }
      for(const [id,visual] of effectObjects)if(!live.has(id)){scene.remove(visual.group);disposeGroup(visual.group);effectObjects.delete(id);}
    };
    const resize=()=>{
      const width=Math.max(1,node.clientWidth),height=Math.max(1,node.clientHeight);if(width===lastW&&height===lastH)return;
      lastW=width;lastH=height;renderer.setSize(width,height,false);
    };
    const draw=(stamp=0)=>{
      if(disposed||document.hidden)return;
      raf=requestAnimationFrame(draw);
      if(stamp-lastFrame<frameInterval)return;
      lastFrame=stamp;resize();
      const width=lastW,height=lastH,box=viewRef.current,aspect=box.width/box.height,frameAspect=width/height;
      let vw=width,vh=height,vx=0,vy=0;
      if(frameAspect>aspect){vh=height;vw=height*aspect;vx=(width-vw)/2;}else{vw=width;vh=width/aspect;vy=(height-vh)/2;}
      const sy=height-vy-vh;renderer.setViewport(vx,sy,vw,vh);renderer.setScissor(vx,sy,vw,vh);renderer.setScissorTest(true);
      camera.left=-box.width/2;camera.right=box.width/2;camera.top=box.height/2;camera.bottom=-box.height/2;camera.updateProjectionMatrix();
      const cx=box.x+box.width/2,cy=-(box.y+box.height/2)/COS_TILT;
      camera.position.set(cx,cy-SIN_TILT*1800,COS_TILT*1800);camera.lookAt(cx,cy,0);
      sync(stamp/1000);syncEffects(stamp/1000);renderer.render(scene,camera);
    };
    const visibility=()=>{if(document.hidden){cancelAnimationFrame(raf);}else{lastFrame=0;raf=requestAnimationFrame(draw);}};
    const contextLost=(event:Event)=>{event.preventDefault();cancelAnimationFrame(raf);readyRef.current?.(false);};
    const contextRestored=()=>{readyRef.current?.(true);lastFrame=0;raf=requestAnimationFrame(draw);};
    const observer=new ResizeObserver(resize);observer.observe(node);
    renderer.domElement.addEventListener("webglcontextlost",contextLost,false);
    renderer.domElement.addEventListener("webglcontextrestored",contextRestored,false);
    document.addEventListener("visibilitychange",visibility);
    readyRef.current?.(true);raf=requestAnimationFrame(draw);
    return()=>{
      disposed=true;cancelAnimationFrame(raf);observer.disconnect();document.removeEventListener("visibilitychange",visibility);
      renderer.domElement.removeEventListener("webglcontextlost",contextLost);renderer.domElement.removeEventListener("webglcontextrestored",contextRestored);
      for(const item of objects.values()){scene.remove(item.group);disposeGroup(item.group);}objects.clear();
      for(const item of effectObjects.values()){scene.remove(item.group);disposeGroup(item.group);}effectObjects.clear();
      renderer.dispose();renderer.domElement.remove();readyRef.current?.(false);
    };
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.35));renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.domElement.className="unit-showcase-canvas";node.appendChild(renderer.domElement);
    const scene=new THREE.Scene();scene.add(new THREE.HemisphereLight(0xd8e8ef,0x24362e,1.7));
    const light=new THREE.DirectionalLight(0xffe9c2,2.1);light.position.set(-100,-160,260);scene.add(light);
    const camera=new THREE.OrthographicCamera(-150,150,88,-88,.1,1000);camera.up.set(0,1,0);camera.position.set(0,-230,250);camera.lookAt(0,0,0);
    const floor=new THREE.Mesh(new THREE.PlaneGeometry(290,140),new THREE.MeshStandardMaterial({color:0x142b32,roughness:1,metalness:0}));floor.position.z=-2;scene.add(floor);
    const models=[buildModel("infantry","#9ad8b4"),buildModel("tank","#b8c98b"),buildModel("ship","#78c8dd"),buildModel("fighter","#d4d9e8")];
    models.forEach((model,i)=>{model.position.x=[-108,-36,36,108][i];model.scale.setScalar(i===0?.95:i===1?.86:.8);scene.add(model);});
    let raf=0,disposed=false,lastW=0,lastH=0,lastFrame=0;
    const resize=()=>{
      const w=Math.max(1,node.clientWidth),h=Math.max(1,node.clientHeight);if(w===lastW&&h===lastH)return;lastW=w;lastH=h;renderer.setSize(w,h,false);
      const aspect=300/176,frame=w/h;let vw=w,vh=h,vx=0,vy=0;
      if(frame>aspect){vh=h;vw=h*aspect;vx=(w-vw)/2;}else{vw=w;vh=w/aspect;vy=(h-vh)/2;}
      const sy=h-vy-vh;renderer.setViewport(vx,sy,vw,vh);renderer.setScissor(vx,sy,vw,vh);renderer.setScissorTest(true);
    };
    const observer=new ResizeObserver(resize);observer.observe(node);
    const tick=(stamp=0)=>{
      if(disposed||document.hidden)return;
      raf=requestAnimationFrame(tick);
      if(stamp-lastFrame<1000/30)return;
      lastFrame=stamp;resize();const t=stamp*.00022;
      models.forEach((m,i)=>{m.rotation.z=Math.sin(t+i*.8)*.18;m.position.z=Math.sin(t*2+i)*1.2;});
      renderer.render(scene,camera);
    };
    const visibility=()=>{if(document.hidden)cancelAnimationFrame(raf);else{lastFrame=0;raf=requestAnimationFrame(tick);}};
    document.addEventListener("visibilitychange",visibility);resize();raf=requestAnimationFrame(tick);
    return()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();document.removeEventListener("visibilitychange",visibility);models.forEach(m=>{scene.remove(m);disposeGroup(m);});floor.geometry.dispose();(floor.material as THREE.Material).dispose();renderer.dispose();renderer.domElement.remove();};
  },[]);
  return <div className="unit-showcase-3d" data-webgl={available?"ready":"fallback"}><div ref={host} className="unit-showcase-3d-stage" aria-hidden="true"><div className="unit-showcase-3d-fallback"><span>♟</span><span>▣</span><span>⚓</span><span>✈</span></div></div><div className="unit-showcase-3d-labels"><span>پیاده‌نظام</span><span>تانک</span><span>ناو جنگی</span><span>جنگنده</span></div></div>;
}
