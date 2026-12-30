// Adapted from pi-roam's packing.html. All positions here are in metres.
import * as THREE from 'three';
import { placementAt } from './packingModel.js';
export function createStage(cv, C, onPick) {
const stage=cv.parentElement, CARGOS=C.groups,ITEMS=C.items;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const THREE_OK=true, CAPTURE=false;
let target,curT=0,view="orbit",cut=Infinity,locked=false;
let ortho,beacon,pointer,baseLine,orbitCam;
function redrawProjection(){
  if(!ortho)return;
  const aspect=cw/Math.max(1,ch);
  const depth=view==="above"?C.W:C.H;
  const width=Math.max(C.L*1.13,depth*aspect*1.76);
  ortho.left=-width/2;ortho.right=width/2;
  ortho.top=width/aspect*.44;ortho.bottom=-width/aspect*.56;
  ortho.updateProjectionMatrix();
}
function changeView(mode){
  view=mode;
  if(mode==="orbit"){camera=orbitCam;reset();return}
  camera=ortho;camera.zoom=1;
  camera.up.set(0,mode==="above"?0:1,mode==="above"?-1:0);
  camera.position.set(C.L/2,mode==="above"?25:C.H/2,mode==="above"?0:25);
  camera.lookAt(C.L/2,mode==="above"?0:C.H/2,0);
  redrawProjection();
}
let renderer=null,scene=null,camera=null,root=null,inst=Object.create(null),envTex=null;
const cam={yaw:-0.80,pitch:0.36,dist:20,fov:38,target:[0,0.95,0],tYaw:-0.80,tPitch:0.36,tDist:20};
const st={lastDrag:-99,drag:null};
let cw=0,ch=0,dpr=1;

function resize(){const r=stage.getBoundingClientRect();const nw=Math.max(1,Math.round(r.width)),nh=Math.max(1,Math.round(r.height));dpr=Math.min(window.devicePixelRatio||1,1.65);const changed=(nw!==cw||nh!==ch);cw=nw;ch=nh;
  if(!changed)return false;
  if(renderer){renderer.setSize(cw,ch,false);}
  if(orbitCam){orbitCam.aspect=cw/Math.max(1,ch);orbitCam.setViewOffset(cw,ch,0,Math.min(52,ch*.068),cw,ch);orbitCam.updateProjectionMatrix();}
  redrawProjection();
  return changed;}

function makeEnvironment(){
  // small procedural equirect gradient → PMREM (soft studio reflections for PBR)
  const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
  const gr=g.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#0b2148');gr.addColorStop(0.45,'#0a1a34');gr.addColorStop(0.55,'#08142a');gr.addColorStop(1,'#02060e');
  g.fillStyle=gr;g.fillRect(0,0,512,256);
  g.fillStyle='rgba(120,190,255,0.95)';g.fillRect(40,40,180,26);g.fillStyle='rgba(255,255,255,0.85)';g.fillRect(300,20,90,20);
  g.fillStyle='rgba(56,189,248,0.55)';g.fillRect(0,118,512,6);
  const tex=new THREE.CanvasTexture(c);tex.mapping=THREE.EquirectangularReflectionMapping;tex.colorSpace=THREE.SRGBColorSpace;
  const pm=new THREE.PMREMGenerator(renderer);pm.compileEquirectangularShader();
  target=pm.fromEquirectangular(tex);const env=target.texture;tex.dispose();pm.dispose();
  return env;
}

function initThree(){
  if(!THREE_OK||renderer)return;
  renderer=new THREE.WebGLRenderer({canvas:cv,antialias:true,alpha:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  ensureMath();
  scene=new THREE.Scene();
  camera=orbitCam=new THREE.PerspectiveCamera(cam.fov,1,0.1,300);
  ortho=new THREE.OrthographicCamera(-3,3,3,-3,.01,100);
  root=new THREE.Group();scene.add(root);
  envTex=makeEnvironment();scene.environment=envTex;
  // lights
  const hemi=new THREE.HemisphereLight(0xbfdfff,0x102240,0.78);scene.add(hemi);
  const key=new THREE.DirectionalLight(0xffffff,1.7);key.position.set(-5,11,7);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-10;key.shadow.camera.right=10;key.shadow.camera.top=8;key.shadow.camera.bottom=-8;key.shadow.camera.near=1;key.shadow.camera.far=40;key.shadow.bias=-0.0006;key.shadow.radius=2.2;key.shadow.normalBias=0.02;
  scene.add(key);scene.userData.key=key;
  const rim=new THREE.DirectionalLight(0x4aa8ff,1.15);rim.position.set(15,6,-9);scene.add(rim);
  const fill=new THREE.DirectionalLight(0x9ecbff,0.45);fill.position.set(4,4,12);scene.add(fill);
  // stage floor + grid
  const floorMat=new THREE.MeshStandardMaterial({color:0x060f1e,metalness:0.31,roughness:0.69,envMapIntensity:0.45});
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(70,44),floorMat);floor.rotation.x=-Math.PI/2;floor.position.set(6,0,-0.14);floor.receiveShadow=true;scene.add(floor);
  const grid=new THREE.GridHelper(64,64,0x2a86d0,0x154466);grid.material.transparent=true;grid.material.opacity=0.5;grid.position.set(6,0.002,-0.135);scene.add(grid);
  resize();
}

function buildScene(){
  if(!renderer)initThree();
  if(!renderer)return;
  // clear previous
  while(root.children.length){const o=root.children.pop();root.remove(o);if(o.geometry)o.geometry.dispose();if(o.material&&o.material.dispose&&!o.userData.shared)o.material.dispose();}
  inst=Object.create(null);
  const L=C.L,W=C.W,H=C.H, hw=W/2;
  const cx=L/2;
  scene.userData.key.target.position.set(cx,0,0);scene.userData.key.target.updateMatrixWorld();
  scene.userData.key.position.set(cx-6,11,7);

  // ---- container floor
  const floorMat=new THREE.MeshStandardMaterial({color:0x0c1d36,metalness:0.65,roughness:0.42});
  const cfloor=new THREE.Mesh(new THREE.BoxGeometry(L,0.06,W),floorMat);cfloor.position.set(cx,-0.03,0);cfloor.receiveShadow=true;root.add(cfloor);
  // ---- glass walls (two sides, front wall, roof)
  const glassMat=new THREE.MeshPhysicalMaterial({color:0x0d3158,transparent:true,opacity:0.085,roughness:0.12,metalness:0,side:THREE.DoubleSide,depthWrite:false,envMapIntensity:0.6});
  const glassMat2=new THREE.MeshPhysicalMaterial({color:0x1e5f9e,transparent:true,opacity:0.05,roughness:0.1,metalness:0,side:THREE.DoubleSide,depthWrite:false});
  const gl1=new THREE.Mesh(new THREE.BoxGeometry(L,H,0.012),glassMat);gl1.position.set(cx,H/2,hw);root.add(gl1);
  const gl2=new THREE.Mesh(new THREE.BoxGeometry(L,H,0.012),glassMat);gl2.position.set(cx,H/2,-hw);root.add(gl2);
  const gl3=new THREE.Mesh(new THREE.BoxGeometry(0.012,H,W),glassMat2);gl3.position.set(C.max?0:L,H/2,0);root.add(gl3);
  const gl4=new THREE.Mesh(new THREE.BoxGeometry(L,0.012,W),glassMat2);gl4.position.set(cx,H,0);root.add(gl4);

  // ---- neon edges
  const edgeMat=new THREE.MeshBasicMaterial({color:0x2fb4ff,toneMapped:false});
  const doorMat=new THREE.MeshBasicMaterial({color:0xaee4ff,toneMapped:false});
  const T=0.029;
  function bar(w,h,d,x,y,z,m){const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);root.add(b);return b;}
  for(const y of [0,H]){
    bar(L+T,T,T,cx,y,hw,edgeMat); bar(L+T,T,T,cx,y,-hw,edgeMat);
    bar(T,T,W+T,C.max?0:L,y,0,edgeMat); bar(T,T,W+T,C.max?L:0,y,0,doorMat);
  }
  for(const z of [hw,-hw]){ bar(T,H+T,T,C.max?L:0,H/2,z,doorMat); bar(T,H+T,T,C.max?0:L,H/2,z,edgeMat); }
  // door posts highlight
  bar(0.03,H,0.03,C.max?L:0, H/2, hw, doorMat); bar(0.03,H,0.03,C.max?L:0, H/2, -hw, doorMat);

  // Graduated deck, door sill and corner fittings use the selected box dimensions.
  const steel=new THREE.MeshStandardMaterial({color:0x6488aa,metalness:.66,roughness:.44});
  const rib=new THREE.MeshBasicMaterial({color:0x4e9acd,transparent:true,opacity:.2,depthWrite:false});
  const stripe=new THREE.MeshBasicMaterial({color:0xfabe55,toneMapped:false});
  for(let i=0;i<=Math.floor(L*10);i++){
    const x=i/10;
    if(i%5===0){
      bar(.009,.004,W,x,.003,0,rib);
      for(const s of [-1,1])bar(.006,H,.006,x,H/2,s*hw,rib);
    }
    bar(.009,.008,i%10===0?.14:.056,x,.009,hw+.023,edgeMat);
  }
  for(let i=0;i<=Math.floor(W*2);i++)bar(L,.004,.009,cx,.003,-hw+i*.5,rib);
  for(const y of [0,H])for(const side of [-hw,hw])for(const x of [0,L]){
    bar(.15,.106,.13,x,y,side,steel);
    bar(.078,.03,.135,x,y,side,x===(C.max?L:0)?stripe:edgeMat);
  }
  for(const z of [-hw,hw])bar(L,.064,.033,cx,-.035,z,steel);
  for(let n=0;n<16;n++)bar(.085,.012,W/32,C.max?L:0,.005,(n+.25)*W/16-hw,stripe);
  // ---- cargo instanced meshes (with a carton-seam texture so each box reads as a box)
  const cartonTex=(function(){
    const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');
    g.fillStyle='#ffffff';g.fillRect(0,0,256,256);
    g.strokeStyle='rgba(4,20,41,0.74)';g.lineWidth=12;g.strokeRect(0,0,256,256);
    g.strokeStyle='rgba(3,31,57,0.22)';g.lineWidth=4;g.strokeRect(12,12,232,232);
    g.fillStyle='rgba(13,31,61,.25)';
    for(const x of [53,197])g.fillRect(x,4,6,248);
    g.fillStyle='rgba(8,23,40,.6)';g.fillRect(124,6,2,244);
    g.fillStyle='rgba(10,26,48,.53)';g.fillRect(151,158,35,48);
    g.fillStyle='white';for(let i=0;i<7;i++)g.fillRect(155,162+5*i,24,i%3+1);
    g.fillStyle='rgba(255,255,255,0.22)';g.fillRect(0,116,256,24);
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;
  })();
  const unit=new THREE.BoxGeometry(1,1,1);
  CARGOS.forEach(c=>{
    const count=ITEMS.filter(it=>it.cid===c.id).length||1;
    const mat=new THREE.MeshStandardMaterial({map:cartonTex,color:new THREE.Color(c.color),roughness:0.58,metalness:0.06,envMapIntensity:0.48,emissive:new THREE.Color(c.color),emissiveIntensity:0.26});
    const im=new THREE.InstancedMesh(unit,mat,count);
    im.castShadow=true;im.receiveShadow=true;im.frustumCulled=false;
    im.userData.cid=c.id;
    im.count=0; // filled per frame
    // subtle per-instance tint variation for a less "flat" look
    const base=new THREE.Color(0xffffff);const col=new THREE.Color();
    const list=ITEMS.filter(it=>it.cid===c.id);
    for(let k=0;k<count;k++){const f=0.90+0.20*(((k*37+c.id.length*11)%17)/17);col.copy(base).multiplyScalar(f);im.setColorAt(k,col);}
    if(im.instanceColor)im.instanceColor.needsUpdate=true;
    root.add(im);
    inst[c.id]={mesh:im,items:[],map:[]};
  });
  ITEMS.forEach(it=>{inst[it.cid].items.push(it);});
  selItem=null;
  // camera framing
  reset();
  cam.yaw=cam.tYaw;cam.pitch=cam.tPitch;cam.dist=cam.tDist;cam.target=[cx+(C.max ? .4 : -.4),Math.min(1.05,C.H*0.38),0];
}

function ensureMath(){if(!_m&&typeof THREE!=='undefined'){_m=new THREE.Matrix4();_p=new THREE.Vector3();_q=new THREE.Quaternion();_s=new THREE.Vector3();}}
let _m=null,_p=null,_q=null,_s=null;

function placeCamera(t){
  if(!camera||camera!==orbitCam)return;
  const k=1-Math.exp(-(1/60)*2.2);
  cam.yaw+=(cam.tYaw-cam.yaw)*k;cam.pitch+=(cam.tPitch-cam.pitch)*k;cam.dist+=(cam.tDist-cam.dist)*k;
  const cp=Math.cos(cam.pitch),sp=Math.sin(cam.pitch);
  const tx=cam.target[0],ty=cam.target[1],tz=cam.target[2];
  camera.position.set(tx+cam.dist*Math.sin(cam.yaw)*cp, ty+cam.dist*sp, tz+cam.dist*Math.cos(cam.yaw)*cp);
  camera.lookAt(tx,ty,tz);
}

/* interaction */
const events=new AbortController();
function listen(type,fn,opts){
  cv.addEventListener(type,fn,{...opts,signal:events.signal});
}
listen('pointerdown',e=>{if(CAPTURE||locked)return;st.drag={x:e.clientX,y:e.clientY,yaw:cam.tYaw,pitch:cam.tPitch,moved:false};try{cv.setPointerCapture(e.pointerId);}catch(_){}cv.classList.add('drag');});
listen('pointermove',e=>{if(!st.drag)return;const dx=e.clientX-st.drag.x,dy=e.clientY-st.drag.y;
  if(Math.abs(dx)+Math.abs(dy)>4)st.drag.moved=true;
  if(st.drag.moved && view==='orbit'){cam.tYaw=st.drag.yaw-dx*0.006;cam.tPitch=clamp(st.drag.pitch+dy*0.004,0.05,1.15);st.lastDrag=curT;}});
listen('pointerup',e=>{if(st.drag){const d=st.drag;st.lastDrag=curT;st.drag=null;cv.classList.remove('drag');
  // Distinguish picks from drags.
  if(!d.moved&&Math.hypot((e.clientX||0)-d.x,(e.clientY||0)-d.y)<5){const it=pickAt(e.clientX,e.clientY);selItem=it;onPick(it);}}});
listen('pointercancel',()=>{st.drag=null;cv.classList.remove('drag');});
listen('wheel',e=>{if(CAPTURE||locked)return;e.preventDefault();if(view!=='orbit'){camera.zoom=clamp(camera.zoom*(e.deltaY<0?1.08:.92),.58,2.6);camera.updateProjectionMatrix();return}cam.tDist=clamp(cam.tDist*(e.deltaY<0?0.92:1.08),C.L*0.55,38);st.lastDrag=curT;},{passive:false});
listen('dblclick',()=>{if(!locked)changeView(view)});
/* =====================================================================
   Raycast against visible instances only.
   ===================================================================== */
let selItem=null, hlGroup=null, pickCard=null, _rc=null, _ndc=null;
function ensurePickObjects(){

  if(hlGroup||!scene||typeof THREE==='undefined')return;
  hlGroup=new THREE.Group();hlGroup.visible=false;
  const geo=new THREE.BoxGeometry(1,1,1);
  const fm=new THREE.MeshBasicMaterial({color:0x7dd3fc,transparent:true,opacity:0.20,depthWrite:false,toneMapped:false});
  const lm=new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.95,toneMapped:false,depthTest:false});
  hlGroup.add(new THREE.Mesh(geo,fm));
  hlGroup.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),lm));
  hlGroup.renderOrder=8;
  scene.add(hlGroup);
  const amber=new THREE.MeshBasicMaterial({color:0xffc45c,depthTest:false,depthWrite:false,transparent:true,toneMapped:false});
  beacon=new THREE.Group();
  pointer=new THREE.Mesh(new THREE.ConeGeometry(.084,.15,6),amber);
  pointer.rotation.x=Math.PI;beacon.add(pointer);
  baseLine=new THREE.Mesh(new THREE.CylinderGeometry(.007,.007,1,8),amber);
  beacon.add(baseLine);beacon.renderOrder=10;scene.add(beacon);
  _rc=new THREE.Raycaster();
  _ndc=new THREE.Vector2();
}
function pickAt(clientX,clientY){
  if(!renderer||!camera||typeof THREE==='undefined')return null;
  ensurePickObjects();
  if(!_rc)return null;
  const r=cv.getBoundingClientRect();
  if(!r.width||!r.height)return null;
  _ndc.set(((clientX-r.left)/r.width)*2-1, -((clientY-r.top)/r.height)*2+1);
  _rc.setFromCamera(_ndc,camera);
  const meshes=[];
  for(const cid in inst){const g=inst[cid];if(g.mesh.count>0){g.mesh.boundingSphere=null;meshes.push(g.mesh);}}
  if(!meshes.length)return null;
  const hits=_rc.intersectObjects(meshes,false);
  for(let i=0;i<hits.length;i++){
    const h=hits[i];const g=inst[h.object.userData.cid];
    if(!g||!g.map)continue;
    const it=g.map[h.instanceId];
    if(it)return it;
  }
  return null;
}

function reset(){
  cam.tYaw=C.max?0.72:-0.72;cam.tPitch=.38;
  cam.tDist=Math.max(10.9,C.L*1.39)*Math.max(1,1.12/Math.max(.25,camera?.aspect||1));
}
function draw(step) {
  const moved=resize();
  if(moved && view==="orbit")reset();
  placeCamera();
  const active=ITEMS[Math.floor(step)];
  ensurePickObjects();
  hlGroup.visible=false;beacon.visible=false;
  for(const g of Object.values(inst)){
    let n=0;
    for(const it of g.items){
      if(it.y>cut+1e-7||C.playable && it.order>step+1)continue;
      const {x,y,z}=placementAt(C,it,step-(it.order-1));
      _p.set(x+it.w/2,y+it.h/2,z+it.d/2);
      _s.set(it.w,it.h,it.d);
      _m.compose(_p,_q,_s);
      g.mesh.setMatrixAt(n,_m);
      g.map[n++]=it;
      if(it===(selItem || active)){
        hlGroup.position.copy(_p);
        hlGroup.scale.set(it.w+.006,it.h+.006,it.d+.006);
        hlGroup.visible=true;
        if(selItem){
          beacon.visible=true;
          const distance=C.H+.17-(y+it.h);
          beacon.position.set(_p.x,y+it.h,_p.z);
          pointer.position.y=distance+.08;
          baseLine.scale.y=distance;
          baseLine.position.y=distance/2;
        }
      }
    }
    g.mesh.count=n;g.map.length=n;
    g.mesh.instanceMatrix.needsUpdate=true; g.mesh.boundingSphere=null;
  }
  renderer.render(scene,camera);
}
function dispose(){
  events.abort();
  scene?.traverse(obj=>{
    obj.geometry?.dispose();
    obj.material?.map?.dispose();
    obj.material?.dispose();
    obj.shadow?.dispose();
    if(obj.isInstancedMesh)obj.dispose();
  });
  target?.dispose();
  renderer?.dispose();
}
try { buildScene(); } catch(e) {dispose();throw e;}
return {draw,dispose,reset:()=>changeView(view),changeView,
  select(item){selItem=item},slice(y){cut=y},lock(value){locked=value;st.drag=null},
  clear(){selItem=null;}};
}
