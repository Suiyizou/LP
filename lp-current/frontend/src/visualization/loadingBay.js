import * as T from "three";
import {mapParcelFaces, parcelSurface} from "./parcelSurface";
import {loadingPose} from "./loadingMotion";

// Cutaway model, with a fixed world-to-screen transform for the whole run.
// One draw for the container, one for settled parcels and one for the moving piece.
export function createLoadingBay(canvas,plan,sequence) {
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:"low-power"});
  renderer.setPixelRatio(Math.min(1.5,window.devicePixelRatio||1));
  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(-1,1,1,-1,1,6000);
  const sun=new T.DirectionalLight(0xfff7e8,2.05);
  sun.position.set(450,900,500);
  scene.add(sun,new T.HemisphereLight(0xf9fdff,0xb4c4d4,1.68));
  const {lengthCm:L,widthCm:W,heightCm:H}=plan;
  const sign=plan.doorEnd==="min"?-1:1, gate=sign===1?L:0, end=L-gate;
  const navy=0x234968,steel=0x65859f, trim=0x1289b8, gold=0xffaf2f;
  const shell=[];
  function bar(x,y,z,l,w,h,col) {
    shell.push([x+l/2,z+h/2,y+w/2,l,h,w,col]);
  }
  // Floor, steel underframe, internal side ribs and rear panel.
  bar(-4,-4,-12,L+8,W+8,10,navy);
  for(let j=0;j<14;j++)bar(0,j*W/14,-2,L,W/14-.5,2,[0xd1ad82,0xdabd96,0xd2b490][j%3]);
  bar(0,-5,0,L,4,H,0xd1dfe8);
  for(let x=6;x<L-2;x+=13)bar(x,-1.7,0,5,1.7,H,0xaac0d2);
  bar(end-(sign>0?5:0),0,0,5,W,H,0xb4c9d7);
  for(let y=0;y<W-5;y+=13)bar(end-(sign>0?2:0),y,0,2,5,H,0x91adc5);
  bar(0,-6,H,L,6,5,navy);
  bar(0,W,-10,L,4,10,steel);
  for(const x of [0,L])for(const y of [-4,W]){
    bar(x-2.5,y,0,5,4,H,x===gate?trim:navy);
    for(const z of [-8,H-4])bar(x-4,y-2,z,8,8,9,navy);
  }
  const head=Math.min(H,plan.doorHeightCm??H);
  bar(gate-2,-4,head,4,W+8,4,trim);
  for(let y=0;y<W-4;y+=16)bar(gate-2,y,-.3,4,8,.5,gold);
  for(let x=12;x<L-10;x+=50)bar(x,W+.1,-9,18,4,3,0xe7edf1);
  const staging=Math.max(...sequence.map(s=>s.u.l))+29;
  // An apron at the same level as the deck grounds the approach in space.
  // It is a cutaway illustration and never feeds clearance calculations.
  const approach=sign>0?gate+4:gate-staging+4;
  bar(approach,0,-8,staging-8,W,7,0xd4e0ea);
  for(const y of [8,W-12])for(let i=4;i<staging-24;i+=25)
    bar(approach+i,y,-1,15,4,.4,0xfff5d7);
  const dummy=new T.Object3D();
  function matrix(x,y,z,l,h,w) {
    dummy.position.set(x,y,z); dummy.scale.set(l,h,w);dummy.updateMatrix();
    return dummy.matrix;
  }
  function batch(geometry,material,count) {
    const mesh=new T.InstancedMesh(geometry,material,count);
    mesh.frustumCulled=false;scene.add(mesh);return mesh;
  }
  const frame=batch(new T.BoxGeometry(),new T.MeshLambertMaterial(),shell.length);
  shell.forEach(([x,y,z,l,h,w,color],i)=>{
    frame.setMatrixAt(i,matrix(x,y,z,l,h,w));frame.setColorAt(i,new T.Color(color));
  });
  const geom=mapParcelFaces(new T.BoxGeometry());
  const material=new T.MeshLambertMaterial({map:parcelSurface()});
  const placed=batch(geom,material,sequence.length);
  const piece=new T.Mesh(geom,material.clone());
  piece.material.color.setHex(gold);
  piece.material.emissive.setHex(0x301300);
  scene.add(piece);
  sequence.forEach(({u},i)=>{
    placed.setMatrixAt(i,matrix(u.x+u.l/2,u.z+u.h/2,u.y+u.w/2,u.l,u.h,u.w));
    placed.setColorAt(i,new T.Color(u.color || "#2471a6").lerp(new T.Color(0xffffff),.065));
  });
  const contact=new T.Mesh(new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({color:0x1b3141,transparent:true,opacity:.18,depthWrite:false}));
  contact.rotation.x=-Math.PI/2;
  scene.add(contact);
  const marker=new T.LineSegments(new T.EdgesGeometry(geom),new T.LineBasicMaterial({color:0xe78a00}));
  const guide=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({color:0x006eb6,dashSize:7,gapSize:4}));
  scene.add(marker,guide);
  // Fit the complete gate approach for every unit, keeping the camera still between steps.
  const minX=sign===1?-12:-staging,maxX=sign===1?L+staging:L+12;
  let last=-1;
  function resize(side) {
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
    renderer.setSize(w,h,false);
    const center=new T.Vector3((minX+maxX)/2,H*.42,W/2);
    const view=side?new T.Vector3(0,.045,1):new T.Vector3(sign*.48,.68,1);
    camera.position.copy(center).addScaledVector(view.normalize(),2300);
    camera.lookAt(center);camera.updateMatrixWorld();
    const bounds=new T.Box3();
    for(const x of [minX,maxX])for(const y of [-15,H+9])for(const z of [-8,W+8])
      bounds.expandByPoint(new T.Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));
    const height=1.075*Math.max(bounds.max.y-bounds.min.y,(bounds.max.x-bounds.min.x)*h/w);
    const width=height*w/h, cx=(bounds.min.x+bounds.max.x)/2,cy=(bounds.min.y+bounds.max.y)/2;
    Object.assign(camera,{left:cx-width/2,right:cx+width/2,top:cy+height/2,bottom:cy-height/2});
    camera.updateProjectionMatrix();
  }
  function draw(index,t) {
    const step=sequence[index];
    if(!step)return;
    const {u}=step;
    if(index!==last){
      last=index;
      piece.scale.set(u.l,u.h,u.w);
      marker.scale.copy(piece.scale);
      marker.position.set(u.x+u.l/2,u.z+u.h/2,u.y+u.w/2);
      const points=[0,.29,.41,.86,1].map(k=>{
        const p=loadingPose(step,k);return new T.Vector3(p.x+u.l/2,p.z+u.h/2,p.y+u.w/2);
      });
      guide.geometry.dispose();guide.geometry=new T.BufferGeometry().setFromPoints(points);
      guide.computeLineDistances();
    }
    const p=loadingPose(step,t);
    piece.position.set(p.x+u.l/2,p.z+u.h/2,p.y+u.w/2);
    contact.position.set(piece.position.x,.15,piece.position.z);
    contact.scale.set(u.l+1,u.w+1,1);
    contact.material.opacity=.22/(1+p.z/90);
    contact.visible=t<1;
    placed.count=index+(t>=1?1:0);
    piece.visible=t<1;
    marker.visible=t<1;
    guide.visible=t<.86&&!step.locateOnly;
    renderer.render(scene,camera);
  }
  function dispose(){
    frame.dispose(); placed.dispose();
    for(const obj of [frame,placed,piece,marker,guide,contact]){obj.geometry.dispose();obj.material.dispose();}
    material.map.dispose(); renderer.dispose();
  }
  return {resize,draw,dispose};
}
