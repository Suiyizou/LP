import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {createForklift} from './forkliftModel.js'
import {createLoadingDock} from './loadingDock.js'

// The labels and markings are local canvas textures, independent of the renderer resolution.
function texture(w,h,paint){
 const el=document.createElement('canvas');el.width=w;el.height=h
 paint(el.getContext('2d'),w,h)
 const map=new T.CanvasTexture(el); map.colorSpace=T.SRGBColorSpace; map.anisotropy=4
 return map
}
function timber(){
 return texture(512,512,(c,w,h)=>{
  c.fillStyle='#deb482';c.fillRect(0,0,w,h)
  let seed=1189
  const rnd=()=>{seed=seed*16807%2147483647;return seed/2147483647}
  for(let k=0;k<8;k++){
   const y=k*64
   c.fillStyle=k%2?'#eac998':'#d9b17c';c.fillRect(0,y,w,62)
   for(let n=0;n<90;n++){
    c.fillStyle=rnd()>.5?'#84522921':'#fffaed35'
    c.fillRect(rnd()*512-80,y+rnd()*61,8+rnd()*210,1+rnd())
   }
   c.fillStyle='#916739';c.fillRect(0,y+62,w,2)
  }
  for(const x of [0,w-33]){
   c.fillStyle='#eaca9c';c.fillRect(x,0,32,h);c.strokeStyle='#956c46';c.strokeRect(x,0,32,h)
   for(let i=0;i<8;i++){c.fillStyle='#816039';c.fillRect(x+12,30+i*64,5,5)}
  }
  for(const y of [0,h-35]){c.fillStyle='#bf945d';c.fillRect(0,y,w,35);c.strokeStyle='#876037';c.strokeRect(0,y,w,35)}
  for(const x of [79,414]){c.fillStyle='#303c49';c.fillRect(x,0,16,h);c.fillStyle='#566470';c.fillRect(x,0,3,h)}
  c.fillStyle='#fffaf2'; c.fillRect(128,233,136,106)
  c.fillStyle='#2f3940'; c.fillRect(139,252,68,7);c.fillRect(139,269,105,4)
  for(let i=0;i<40;i++)c.fillRect(139+i*2.7,295,1+rnd(),31)
 })
}
function wire(color,opacity=1){
 const edges=new T.EdgesGeometry(new T.BoxGeometry(1,1,1))
 const w=new T.LineSegments(edges,new T.LineBasicMaterial({color,transparent:true,opacity,depthTest:false,depthWrite:false}))
 w.renderOrder=7
 return w
}
function extent(mesh,u){
 mesh.scale.set(u.l,u.h,u.w);mesh.position.set(u.x+u.l/2,u.z+u.h/2,u.y+u.w/2)
}
function label(group){
 const el=document.createElement('canvas');el.width=256;el.height=78
 const c=el.getContext('2d'),map=new T.CanvasTexture(el)
 map.colorSpace=T.SRGBColorSpace
 const s=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:false,depthWrite:false}))
 s.renderOrder=12
 group.add(s)
 let last
 return (title,x,y,z,color,size=77)=>{
  s.visible=Boolean(title)
  if(!s.visible)return
  if(last!==title+color){
   last=title+color
   c.clearRect(0,0,256,78)
   c.fillStyle=color;c.beginPath();c.roundRect(8,2,240,70,11);c.fill()
   c.fillStyle='white';c.font='bold 44px Arial';c.textAlign='center';c.fillText(title,128,53,213);map.needsUpdate=true
  }
  s.position.set(x,y,z);s.scale.set(size,size*78/256,1)
 }
}
function loads(root,motion){
 const n=motion.units.length,box=new T.BoxGeometry(1,1,1)
 const batch=(material,num)=>{
   const m=new T.InstancedMesh(box,material,num); m.count=0;m.frustumCulled=false;root.add(m);return m
 }
 const wood=batch(new T.MeshStandardMaterial({map:timber(),roughness:.88}),n)
 const base=batch(new T.MeshStandardMaterial({color:0xb28b5e,roughness:1}),n*5)
 const band=batch(new T.MeshStandardMaterial({color:0x235274,roughness:.86}),n)
 const transform=new T.Matrix4()
 const palette=[0xfff8e3,0xe1e5e4,0xeed7b9,0xddd5ce]
 function push(mesh,x,y,z,l,w,h,color){
   const i=mesh.count++
   transform.makeScale(l,h,w).setPosition(x+l/2,z+h/2,y+w/2)
   mesh.setMatrixAt(i,transform)
   if(color)mesh.setColorAt(i,new T.Color(color))
 }
 function add(u,x,y,z,active,hit){
  const {l,w,h}=u,deck=Math.min(h*.22,12)
  push(wood,x,y,z+deck,l,w,h-deck,hit?0xff7971:active?0xffefcf:palette[(Number(u.cargoNo)||1)%4])
  const bar=Math.min(w*.094,8)
  for(const start of [0,(w-bar)/2,w-bar])push(base,x,y+start,z,l,bar,deck)
  for(const dz of [0,deck*.72])push(base,x,y,z+dz,l,w,deck*.15)
  push(band,x-.12,y-.12,z+deck+(h-deck)*.08,l+.24,w+.24,Math.min(4,(h-deck)*.12))
 }
 let loaded=-1,lastHit=false
 return (k,p,hit)=>{
  if(loaded!==k||lastHit!==hit){
    for(const m of [wood,base,band])m.count=0
    for(let i=0;i<k;i++){
     const u=motion.cycles[i].unit
     add(u,u.x,u.y,u.z,false,hit&&u.index===motion.hit?.otherIndex)
    }
    loaded=k;lastHit=hit
  }
  wood.count=k;base.count=k*5;band.count=k
  add(motion.cycles[k].unit,p.loadX,p.loadY,p.loadZ,true,hit)
  for(const m of [wood,base,band]){
   m.instanceMatrix.needsUpdate=true
   if(m.instanceColor)m.instanceColor.needsUpdate=true
  }
 }
}
export function createForkliftViewer(host,plan,motion,rail,fail){
 const scene=new T.Scene(),root=new T.Group()
 const L=plan.lengthCm,W=plan.widthCm,H=plan.heightCm
 const flip=plan.doorEnd==='min',sign=flip?-1:1,world=x=>flip?L-x:x
 root.scale.x=sign;root.position.x=flip?L:0;scene.add(root)
 const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true})
 renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio||1))
 renderer.setClearColor(0xe0e8f0)
 scene.fog=new T.Fog(0xe1e9f0,2600,5100)
 const canvas=renderer.domElement
 host.appendChild(canvas)
 canvas.addEventListener('webglcontextlost',fail)
 const light=new T.HemisphereLight(0xfffcf6,0xd0dbf1,1.9),sun=new T.DirectionalLight(0xfff5e6,2.05)
 sun.position.set(320,650,390)
 scene.add(light,sun)
 const dock=createLoadingDock({...plan,settings:motion.settings},rail),truck=createForklift(motion.settings)
 root.add(dock.group,truck.group)
 const drawLoads=loads(root,motion)
 const dest=wire(0x167bda,.75),active=wire(0x1b72ac,.64)
 const footprint=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0x0b89fd,opacity:.26,transparent:true,depthWrite:false}))
 const lane=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0x438bd0,opacity:.13,transparent:true,depthWrite:false}))
 const shadow=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({transparent:true,depthWrite:false,map:texture(128,128,c=>{
 const g=c.createRadialGradient(64,64,1,64,64,63);g.addColorStop(0,'#14243888');g.addColorStop(.7,'#14243842');g.addColorStop(1,'#14243800');c.fillStyle=g;c.fillRect(0,0,128,128)
 })}))
 shadow.rotation.x=-Math.PI/2
 const contact=new T.Mesh(new T.SphereGeometry(7,16,12),new T.MeshBasicMaterial({color:0xf22e1c,transparent:true,depthWrite:false,depthTest:false}))
 const halo=new T.Mesh(new T.RingGeometry(12,15,40),new T.MeshBasicMaterial({color:0xff361e,depthTest:false,depthWrite:false,transparent:true,side:T.DoubleSide}))
 contact.renderOrder=10;halo.renderOrder=10
 const obstacle=wire(0xd9271c),actor=wire(0xf92b19)
 root.add(dest,active,footprint,lane,shadow,contact,obstacle,actor)
 scene.add(halo)
 const mark=label(scene),tag=label(scene),warning=label(scene)
 const camera=new T.OrthographicCamera(-600,600,320,-320,1,6400)
 const controls=new OrbitControls(camera,canvas)
 controls.minZoom=.46;controls.maxZoom=4;controls.maxPolarAngle=Math.PI*.495;controls.enableDamping=false
 controls.zoomSpeed=.78;controls.screenSpacePanning=true
 let mode='follow', width=1,height=1, manual=false, disposed=false, k=0,p,hit=false, guides=true, drawing=false
 const render=()=>{
   if(disposed||drawing||!p)return
   drawing=true
   const dir=camera.position.clone().sub(controls.target).normalize()
   dock.setView(Math.abs(dir.z)<.15?'both':dir.z>0?'max':'min',dir.x*sign<-.12,dir.y>.925)
   halo.quaternion.copy(camera.quaternion)
   renderer.render(scene,camera)
   drawing=false
 }
 function cameraPose(){
  if(manual||!p)return
  const u=motion.cycles[k].unit, s=motion.settings
  let target=p.x+(s.truckLengthCm-u.l)/2, v=117, z=W/2, span=840, minH=475,dir=[.51,.64,1]
  if(mode==='all'){
   const end=motion.cycles[k].phases[0].a.x+s.truckLengthCm
   target=end/2;span=end*.97+190;minH=H+W*.65+end*.245;dir=[.36,.64,1]
  } else if(mode==='side'){
   dir=[0,.065,1];span=750;minH=398;z=W/2;v=H/2
  } else if(mode==='top'){
   dir=[0,1,.0001];span=790;minH=W+85
  } else if(mode==='door'){
   dir=[1,.21,.12];span=620;minH=H+160;target=T.MathUtils.clamp(p.x,0,L);v=H*.53
  } else if(mode==='contact'&&motion.hit){
   const pt=motion.hit.point;target=pt[0];v=Math.max(72,pt[2]);z=pt[1];span=485;minH=295;dir=[.22,.44,1]
  } else {
   target=Math.max(140,target);span=Math.max(790,s.truckLengthCm+u.l+295);minH=Math.max(460,H+212)
  }
  const ratio=width/height
  const h=Math.max(minH,span/ratio)
  camera.left=-h*ratio/2;camera.right=-camera.left;camera.top=h/2;camera.bottom=-h/2;camera.updateProjectionMatrix()
  controls.target.set(world(target),v,z)
  camera.position.set(dir[0]*sign,dir[1],dir[2]).normalize().multiplyScalar(2200).add(controls.target)
  camera.lookAt(controls.target)
 }
 controls.addEventListener('start',()=>{manual=true})
 controls.addEventListener('change',render)
 function resize(){
  width=Math.max(host.clientWidth,32);height=Math.max(host.clientHeight,32)
  renderer.setSize(width,height,false)
  if(manual){camera.right=camera.top*width/height;camera.left=-camera.right;camera.updateProjectionMatrix()}
  cameraPose();render()
 }
 const obs=new ResizeObserver(resize);obs.observe(host);resize()
 const code=i=>'P'+String(i+1).padStart(3,'0')
 function update(index,pose){
   k=index;p=pose
   const cycle=motion.cycles[k],u=cycle.unit
   hit=!!cycle.hit&&p.time>=cycle.duration-1e-5
   const atRest=['release','extract','reset','center','reverse','park','done'].includes(p.phase)
   drawLoads(k,p,hit)
   truck.group.position.set(p.x,0,p.y);truck.update(p.z,p.shift,p.travel,hit)
   active.visible=guides&&!atRest;dest.visible=guides&&!atRest;lane.visible=dest.visible;footprint.visible=dest.visible
   extent(dest,u);extent(active,{...u,x:p.loadX,y:p.loadY,z:p.loadZ})
   footprint.position.set(u.x+u.l/2,u.z+.45,u.y+u.w/2)
   footprint.scale.set(u.l,.35,u.w)
   const depth=Math.max(0,p.x-u.x-u.l)
   lane.position.set(u.x+u.l+depth/2,.45,p.y);lane.scale.set(depth,.12,motion.settings.truckWidthCm)
   shadow.position.set(p.loadX+u.l/2,.2,p.loadY+u.w/2)
   shadow.scale.set(u.l*1.66,u.w*1.7,1)
   const anchor=mode==='top'?0:22
   mark(guides&&!hit&&code(u.index),world(p.loadX+u.l/2),p.loadZ+u.h+anchor,p.loadY+u.w/2,'#144d86',mode==='all'?93:69)
   tag(guides&&!hit&&mode!=='door'&&!atRest&&depth>u.l*.8&&('↓ '+String(cycle.order).padStart(2,'0')),world(u.x+u.l/2),u.z+10,u.y+u.w/2,'#1076cf',55)
   contact.visible=halo.visible=actor.visible=hit;obstacle.visible=hit&&cycle.hit.otherIndex!=null
   if(hit){
    const info=cycle.hit,[x,y,z]=info.point
    contact.position.set(x,z,y);halo.position.set(world(x),z,y)
    const assign=(mesh,[x,y,z,X,Y,Z])=>extent(mesh,{x,y,z,l:X-x,w:Y-y,h:Z-z})
    assign(actor,info.bounds)
    if(obstacle.visible)assign(obstacle,info.obstacleBounds)
    warning(info.otherIndex!=null?code(info.otherIndex)+' / '+code(u.index):code(u.index),world(x),Math.max(70,z+53),y,'#ba2719',107)
   }else warning(null)
   cameraPose();render()
 }
 return {update,view(key){manual=false;mode=key;camera.zoom=1;if(p)update(k,p)},toggle(v){guides=v;if(p)update(k,p)},
 dispose(){
   disposed=true;obs.disconnect();controls.dispose();canvas.removeEventListener('webglcontextlost',fail)
   const assets=new Set()
   scene.traverse(o=>{
    if(o.isInstancedMesh)o.dispose()
    if(o.geometry)assets.add(o.geometry)
    for(const m of [o.material].flat())if(m){assets.add(m);if(m.map)assets.add(m.map)}
   })
   assets.forEach(a=>a.dispose())
   renderer.dispose();renderer.forceContextLoss();canvas.remove()
 }}
}

