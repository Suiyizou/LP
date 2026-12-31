import * as THREE from "three";

// Two UV regions on one small atlas. No label meshes, network images or
// per-parcel textures. Shape, physical orientation and hit boxes stay unchanged.
export function parcelSurface() {
  const sheet = document.createElement("canvas");
  sheet.width = 512;
  sheet.height = 256;
  const ctx = sheet.getContext("2d")!;
  for (let side = 0; side < 2; side++) {
    ctx.save();
    ctx.translate(side * 256,0);
    const paper = ctx.createLinearGradient(0,0,0,256);
    paper.addColorStop(0,"#ffffff");
    paper.addColorStop(1,side ? "#efefef" : "#d1d1d1");
    ctx.fillStyle = paper;
    ctx.fillRect(0,0,256,256);
    ctx.strokeStyle="#727272";
    ctx.lineWidth=3;
    ctx.strokeRect(1.5,1.5,253,253);
    ctx.fillStyle="#00000016";
    for(let x=0;x<256;x+=5)ctx.fillRect(x,0,0.45,256);
    for(const x of [33,216]) {
      ctx.fillStyle="#555";
      ctx.fillRect(x,0,7,256);
      ctx.fillStyle="#bdbdbd";
      ctx.fillRect(x+1,0,2,256);
    }
    if(side){
      ctx.fillStyle="#bcbcbc"; ctx.fillRect(0,116,256,24);
      ctx.fillStyle="#767676"; ctx.fillRect(0,127,256,2);
    }else{
      ctx.fillStyle="#c1c1c1"; ctx.fillRect(115,0,26,28);
      ctx.fillStyle="#454545";
      // Neutral shipping mark. A decorative handling arrow would imply an
      // orientation rule that the actual shipment might not have.
      ctx.fillRect(54,34,35,6);
      ctx.fillRect(54,44,20,3);
      ctx.fillRect(54,51,28,3);
    }
    ctx.fillStyle="#fff"; ctx.fillRect(139,164,64,56);
    ctx.fillStyle="#404040"; ctx.fillRect(145,170,32,4); ctx.fillRect(145,178,45,2);
    for(let x=145;x<197;x+=4)ctx.fillRect(x,190,1+(x%3),19);
    ctx.restore();
  }
  const map=new THREE.CanvasTexture(sheet);
  map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

export function mapParcelFaces(box: THREE.BoxGeometry) {
  const uv=box.getAttribute("uv");
  // BoxGeometry has four independent vertices for each face (+X,-X,+Y,-Y,+Z,-Z).
  for(let i=0;i<uv.count;i++) {
    const top = i>=8 && i<16;
    uv.setX(i, (top ? 0.5 : 0) + (1+254*uv.getX(i))/512);
  }
  return box;
}
