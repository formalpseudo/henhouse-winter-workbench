import {config} from './constants.js';
import {fieldValues} from './season.js';
function canvas(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');
}
export function plot(r,field,view){
 const cross=view==='cross',plan=view==='plan',cols=cross?100:160,rows=plan?70:64;
 const [l,w,h,n,m]=r.geometry;
 const points=Array.from({length:rows*cols},(_,k)=>[k%cols/(cols-1),1-Math.floor(k/cols)/(rows-1)]);
 const values=fieldValues(field,r,points),min=Math.min(...values),max=Math.max(...values);
 const context=canvas(1200,684),W=1040,H=412,X=104,Y=98;
 const text=(s,x,y,align='left',size=30)=>{context.fillStyle='#000';context.font=size+'px system-ui,sans-serif';context.textAlign=align;context.fillText(s,x,y)};
 context.fillStyle='white';context.fillRect(0,0,1200,684);
 const [label,unit]={temperature:['温度','°C'],humidity:['相对湿度','%'],velocity:['风速','m/s'],pressure:['静压','Pa']}[field];
 text(r.season_label+'　'+label+' ('+unit+')',X,53,'left',36);
 text((plan?'水平面':cross?'横剖面':'纵剖面')+'　工程预览',X+W,53,'right');
 const palette=config.palettes[field];
 const fieldCtx=canvas(W,H),im=fieldCtx.createImageData(W,H),rgb=palette.map(c=>c.slice(1).match(/../g).map(v=>parseInt(v,16)));
 for(let j=0;j<H;j++){
   const y=j*(rows-1)/(H-1),iy=Math.min(rows-2,Math.floor(y)),b=y-iy;
   for(let k=0;k<W;k++){
     const x=k*(cols-1)/(W-1),ix=Math.min(cols-2,Math.floor(x)),a=x-ix,idx=iy*cols+ix;
     const value=(1-b)*((1-a)*values[idx]+a*values[idx+1])+b*((1-a)*values[idx+cols]+a*values[idx+cols+1]);
     const v=24*(value-min)/Math.max(max-min,1e-12);
     const color=rgb[Math.max(0,Math.min(23,Math.floor(v)))],boost=Math.abs(v-3*Math.round(v/3))<.026?.42:0;
     const off=4*(j*W+k);
     for(let d=0;d<3;d++)im.data[off+d]=color[d]*(1-boost)+255*boost;
     im.data[off+3]=255;
   }
 }
 fieldCtx.putImageData(im,0,0);
 context.save();context.translate(X,Y);context.beginPath();context.moveTo(0,H);context.lineTo(0,cross?.24*H:0);context.lineTo(W/2,0);context.lineTo(W,cross?.24*H:0);context.lineTo(W,H);context.closePath();context.lineWidth=3;context.strokeStyle='#10212a';context.stroke();context.clip();
 context.drawImage(fieldCtx.canvas,0,0);context.lineWidth=1.6;context.strokeStyle='rgba(15,30,40,.8)';
 const tiers=Math.min(m,64),lines=Math.min(n,64);
 const band=i=>lines===1?.44:.08+i*(.84-.6/lines)/(lines-1);
 if(plan){for(let j=0;j<lines;j++)context.strokeRect(.08*W,band(j)*H,.78*W,H*.6/lines)}
 else for(let j=0;j<tiers;j++){
  const z=(cross?.10:.12)+j*(cross?.536:.52)/tiers+(j>=tiers/2?.025:0),scale=cross?1:.78;
  const hh=(cross?.4:.256)/tiers;
  if(cross){for(let i=0;i<lines;i++)context.strokeRect(W*band(i),H*(1-z-hh),W*.6/lines,H*hh)}
  else context.strokeRect(.08*W,H*(1-(z+hh)/scale),.78*W,H*hh/scale);
 }
 context.restore();
 const dx=cross?w:l,dy=plan?w:cross?h:h*.78;
 for(let i=0;i<5;i++){
   text(+(i*dx/4).toFixed(2),X+i*W/4-(i===4?28:0),Y+H+37,'center',27);
   text(+(i*dy/4).toFixed(2),X-15,Y+H-i*H/4+9,'right',26);
 }
 text('m',1189,Y+H+38,'right',22);
 text('m',X-15,Y-29,'right',27);
 palette.forEach((c,i)=>{context.fillStyle=c;context.fillRect(X+i*W/24,585,W/24+1,25)});
 for(let i=0;i<5;i++)text((min+(max-min)*i/4).toFixed(field==='velocity'?3:2),X+i*W/4,652,'center',28);
 return context.canvas.toDataURL('image/png');
}
export async function geometry(file,mode,units,dims){
 if(mode!=='irregular_mesh'){
  if(dims.some(x=>x<=0))throw Error('请输入正尺寸');
  const g=canvas(740,320),tr=mode==='trapezoid';
  g.fillStyle='#fff';g.fillRect(0,0,740,320);
  g.strokeStyle='#1c574d';g.lineWidth=3;
  const front=[[70,280],[610,280],[tr?565:610,118],[tr?115:70,118]];
  for(const x of [front,front.map(([a,b])=>[a+70,b-65])]){
   g.beginPath();x.forEach(([a,b])=>g.lineTo(a,b));g.closePath();g.stroke();
  }
  front.forEach(([a,b])=>{g.beginPath();g.moveTo(a,b);g.lineTo(a+70,b-65);g.stroke()});
  return {dims,image:g.canvas.toDataURL(),kind:tr?'梯形':'长方体'};
 }
 const scale={m:1,mm:.001,cm:.01}[units];
 if(!file)return {kind:'STL 表面几何',image:'model.webp',dims:[108150,15800,9115].map(x=>x*scale)};
 if(file.size>64*1024*1024)throw Error('请选用 64 MB 以内的文件');
 const name=file.name.toLowerCase();
 if(name==='boundary'){
   const data=await file.text(),patches=[];
   for(const m of data.matchAll(/([\w.:+-]+)\s*\{([^{}]+)\}/g)){
    const type=m[2].match(/\btype\s+([^;]+);/);if(type)patches.push(m[1]+' · '+type[1]);
   }
   if(!patches.length)throw Error('未读到命名边界');
   return {kind:'OpenFOAM 边界表',patches};
 }
 if(!/\.(obj|stl)$/.test(name)){
   if(/\.(step|stp|iges|igs|cas|h5|msh)$/.test(name))return {kind:'已识别 '+name.split('.').pop().toUpperCase()+'，需转换后预览'};
   throw Error('请选择 STL、OBJ 或 boundary');
 }
 const data=await file.arrayBuffer(),dv=new DataView(data);
 const min=[Infinity,Infinity,Infinity],max=min.map(()=>-Infinity),pts=[];
 let count=0;
 const add=(a,b,c)=>{
   [a,b,c].forEach((v,k)=>{if(!Number.isFinite(v))throw Error('坐标无效');min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v)});
   if(count++<60000)pts.push([a,b,c]);
 };
 if(data.byteLength>=84&&dv.getUint32(80,true)*50+84===file.size){
   for(let j=96;j<file.size;j+=50)for(let k=j;k<j+36;k+=12)add(dv.getFloat32(k,true),dv.getFloat32(k+4,true),dv.getFloat32(k+8,true));
 }else{
   for(const a of new TextDecoder().decode(data).matchAll(/(?:^|\s)(?:vertex|v)\s+([\deE.+-]+)\s+([\deE.+-]+)\s+([\deE.+-]+)/g))add(+a[1],+a[2],+a[3]);
 }
 if(!pts.length)throw Error('未识别到顶点');
 const size=max.map((v,i)=>v-min[i]),i=size[0]>size[1]?0:1,j=1-i;
 const g=canvas(1000,400);g.fillStyle='#fff';g.fillRect(0,0,1000,400);g.fillStyle='#174e45';g.strokeStyle='#174e4560';
 pts.forEach((p,k)=>{
   const x=35+800*(p[i]-min[i])/(size[i]||1)+120*(p[j]-min[j])/(size[j]||1);
   const y=360-200*(p[2]-min[2])/(size[2]||1)-110*(p[j]-min[j])/(size[j]||1);
   if(name.endsWith('obj'))g.fillRect(x,y,4,4);
   else{if(k%3===0)g.beginPath();g.lineTo(x,y);if(k%3===2){g.closePath();g.stroke()}}
 });
 return {kind:name.endsWith('obj')?'OBJ 表面几何':'STL 表面几何',dims:[size[i],size[j],size[2]].map(v=>v*scale),image:g.canvas.toDataURL()};
}
