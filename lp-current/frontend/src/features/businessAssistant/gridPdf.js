import { buildPdf } from "../../services/exportReport";

// Reuse the LP report writer. Draw one landscape page at a time to bound canvas memory.
export async function gridPdf(grid,title,check){
 await document.fonts.ready;
 const pages=[],canvas=document.createElement("canvas");
 const w=canvas.width=1800,h=canvas.height=1272;
 const ctx=canvas.getContext("2d");
 const unit=(w-112)/grid.headers.length;
 let y=0;
 const next=()=>{
   if(y)pages.push(Uint8Array.from(atob(canvas.toDataURL("image/jpeg",.92).split(",")[1]),c=>c.charCodeAt(0)));
   if(!check())throw Error("scope");
   ctx.fillStyle="white";ctx.fillRect(0,0,w,h);
   ctx.fillStyle="#17355c";ctx.font='bold 34px "Microsoft YaHei"';ctx.fillText("LP   /   "+title,56,80,w-370);
   ctx.font='22px "Microsoft YaHei"';ctx.fillText(new Date().toLocaleDateString()+"     /     "+(pages.length+1),w-280,80);
   ctx.fillStyle="#214985";ctx.fillRect(56,120,w-112,63);
   ctx.fillStyle="white";grid.headers.forEach((v,i)=>ctx.fillText(v,70+i*unit,160,unit-26));
   y=183;
 };
 next();
 for(const [idx,row] of grid.rows.entries()){
   const cells=row.map(text=>{
     const lines=[""];
     for(const ch of String(text)){
       if(ch==="\n"||ctx.measureText(lines.at(-1)+ch).width>unit-32)lines.push("");
       if(ch!=="\n")lines[lines.length-1]+=ch;
     }
     return lines;
   });
   const n=Math.max(...cells.map(x=>x.length));
   for(let offset=0;offset<n;offset+=30){
     const height=30*Math.min(30,n-offset)+28;
     if(y+height>h-58){next();await new Promise(r=>setTimeout(r,0))}
     ctx.fillStyle=idx%2?"#f0f5fb":"#fafcff";ctx.fillRect(56,y,w-112,height-1);
     ctx.fillStyle="#1e3554";
     cells.forEach((lines,i)=>lines.slice(offset,offset+30).forEach((line,k)=>ctx.fillText(line,70+i*unit,y+37+k*30)));
     y+=height;
   }
 }
 next();
 return buildPdf(pages,w,h,841.89,595.28);
}
