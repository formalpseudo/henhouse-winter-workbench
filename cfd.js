import {config} from './constants.js';
const $=s=>document.getElementById(s),text=(id,value)=>$(id).textContent=value;
const seasons={winter:'冬季',summer:'夏季',transition:'过渡季'},fields=['温度','相对湿度','风速','静压'],units=['°C','%','m/s','Pa'];
const codes=['temperature','humidity','velocity','pressure'];
const store=(key,value)=>{try{sessionStorage.setItem(key,value)}catch{}};
const stored=key=>{try{return sessionStorage.getItem(key)}catch{return null}};
const access=location.hash.slice(1).split('?')[0];
if(/^[a-f0-9]{64}$/.test(access)){store('cfdAccess',access);history.replaceState(null,'',location.pathname+location.search)}
const token=stored('cfdAccess')||access;
let aes,base='',expire=0;
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const jobID=()=>[...rand(16)].map(n=>n.toString(16).padStart(2,'0')).join('');
const enc=new TextEncoder(),dec=new TextDecoder();
const repo='formalpseudo/henhouse-winter-workbench';
async function fetchWithin(url,options={},ms=12000){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),ms);
 try{const r=await fetch(url,{...options,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:ctrl.signal});
 if(!r.ok)throw Error('连接失败');return new Uint8Array(await r.arrayBuffer())}finally{clearTimeout(timer)}
}
async function locate(){
 const sources=['https://raw.githubusercontent.com/'+repo+'/codex/cfd-address/relay.json?ts='+Math.floor(Date.now()/30000),'https://api.github.com/repos/'+repo+'/contents/relay.json?ref=codex%2Fcfd-address','./relay-initial.json?v=3'];
 const fetchURL=async i=>{
  let info=JSON.parse(dec.decode(await fetchWithin(sources[i],{},5500)));
  if(info.content)info=JSON.parse(atob(info.content));
  if(!/^https:\/\/[a-z0-9-]+(?:\.app)?\.lhr\.life$/.test(info.address))throw Error();
  return info.address;
 };
 const attempted=new Set();
 async function check(url){
  if(!/^https:\/\/[a-z0-9-]+(?:\.app)?\.lhr\.life$/.test(url)||attempted.has(url))return false;
  attempted.add(url);
  try{const reply=await send(url,{op:'ping'},8500);if(reply.ready){base=url;expire=reply.expires;store('activeHost',url);return true}}catch{}
  return false;
 }
 if(await check(stored('activeHost')))return;
 for(const i of [2,0,1]){try{if(await check(await fetchURL(i)))return}catch{}}
 throw Error('连接失败');
}
async function send(url,data,ms=30000){
 const iv=rand(12),body=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode('job')},aes,enc.encode(JSON.stringify(data))));
 const raw=await fetchWithin(url+'/v1',{method:'POST',headers:{'Content-Type':'text/plain'},body:btoa(String.fromCharCode(...iv,...body))},ms);
 const unpacked=await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12),additionalData:iv},aes,raw.slice(12));
 return JSON.parse(dec.decode(unpacked));
}
let leaving=false;
window.addEventListener('pagehide',()=>{leaving=true;clearTimeout(timer)});
window.addEventListener('pageshow',e=>{leaving=false;if(e.persisted)connect().then(()=>{if(base&&jobs.length)view()})});
async function api(data){
 if(!token)throw Error('请扫描求解二维码');
 let result;
 try{if(!base)await connect();if(!base)throw Error();result=await send(base,data)}
 catch{if(leaving)throw Error('页面已关闭');base='';await connect();if(!base)throw Error('暂时无法连接求解主机');result=await send(base,data)}
 if(result.error)throw Error(result.error);
 return result;
}
async function connect(){
 if(!token){text('connect','需要扫码');text('notice','请用求解二维码打开本页。');return}
 try{
  text('connect','连接中');text('notice','');
  aes=await crypto.subtle.importKey('raw',Uint8Array.from(token.match(/../g),s=>parseInt(s,16)),'AES-GCM',false,['encrypt','decrypt']);
  await locate();text('connect','主机在线');
 }catch{base='';text('connect','重新连接');text('notice','主机暂未连接，请点击重新连接。')}
}
$('connect').onclick=()=>connect().then(()=>view());
const params={
 temp:['入口温度 °C',-35,48],rh:['相对湿度 %',1,100],wall:['墙面温度 °C',-10,48],steps:['迭代步数',50,3000],
 flow:['单机风量 m³/h',1000,65000],speed:['转速比',.1,1.2],
 angle:['小窗开度 °',5,90],guide:['导流角 °',0,60],opening:['湿帘开启比例',.1,1],water:['水温 °C',0,40],duty:['供水占空比',0,1],media:['湿帘型号'],count:['鸡只数量',0,50000],heat:['单只发热 W',0,25]
};
const keys=Object.keys(params);
keys.forEach((k,i)=>{
 const [title,min,max]=params[k],l=document.createElement('label'),e=document.createElement(k==='media'?'select':'input');
 if(k==='media'){for(const v of [7090,7060])e.add(new Option(v,v))}
 else Object.assign(e,{type:'number',min,max,step:['count','steps'].includes(k)?'1':'any',required:true});
 e.id=k;l.textContent=title;l.append(e);$(i<4?'air':i<6?'drives':'boundary').append(l);
 e.oninput=total;
 e.oninvalid=()=>{$('advanced').open=true};
});
let season='winter',fans=new Set();
const available=[];
for(let i=1;i<=4;i++)for(let j=1;j<=9;j++){
 const k=i*10+j,b=document.createElement('button');b.type='button';b.textContent=j;
 b.setAttribute('aria-label',i+'排'+j+'列');b.id='f'+k;
 if(i===1&&(j<3||j>7)){b.disabled=true;b.textContent=''}else available.push(k);
 b.onclick=()=>{if(fans.has(k))fans.delete(k);else fans.add(k);total()};
 $('fan').append(b);
}
function total(){
 for(const n of available)$('f'+n).setAttribute('aria-pressed',fans.has(n));
 text('total',fans.size+' 台　'+(fans.size*+$('flow').value*+$('speed').value/3600).toFixed(2)+' m³/s');
}
function defaults(s){
 const i=Object.keys(seasons).indexOf(s);
 return {season:s,fans:[14,15,16,23,24,25,26,27,33,34,35,36,37,44,45,46],speed:[.55,1,.75][i],flow:36000,temp:[-5,34,22][i],rh:[55,50,60][i],wall:[21.5,30,24][i],count:12000,heat:8,angle:25,guide:30,opening:1,water:24,duty:1,media:7090,steps:300};
}
function fill(p){
 season=p.season;fans=new Set(p.fans);
 document.querySelectorAll('[data-s]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.s===season));
 for(const k of keys){
  const el=$(k);el.value=p[k];
  el.disabled= (['angle','guide'].includes(k)&&season==='summer')||(['water','duty','media'].includes(k)&&season!=='summer')||(k==='opening'&&season==='winter');
  el.parentElement.hidden=el.disabled;
 }
 total();text('warning','');
}
document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>fill(defaults(b.dataset.s)));
fill(defaults(season));
if(location.search.includes('batch'))$('batch').scrollIntoView();
if(location.search.includes('design')){
 const pick=JSON.parse(stored('foamDesign')||'null');
 if(pick?.choices?.length){
  const list=pick.choices;
  const load=i=>{
   const {original,...cfg}=list[i];
   fill({...defaults(pick.season),...cfg});
   text('warning',!cfg.fans.length?original+' 无对应网格面，请点选端墙风机。':'使用邯郸鸡舍固定网格，请核对风机与边界条件。');
  };
  if(list.length>1){
   $('variants').hidden=false;
   list.forEach((p,i)=>$('variant').add(new Option((i+1)+'　'+p.original+'　转速比 '+p.speed,i)));
   $('variant').onchange=()=>load(+$('variant').value);
   if(list.every(p=>p.fans.length)){
    $('runVariants').hidden=false;
    text('runVariants','运行'+(pick.truncated?'前':'已载入的')+list.length+'组设计参数');
    $('runVariants').onclick=()=>submit(false,list.map(({original,...cfg})=>({...defaults(cfg.season),...cfg})));
   }
   document.querySelectorAll('[data-s]').forEach(b=>b.addEventListener('click',()=>{$('variants').hidden=$('runVariants').hidden=true}));
  }
  load(0);
 }else if(pick){fill({...defaults(pick.season),...pick});text('warning',pick.warning||'')}
}
const historyKey='foamHistory.v1';
let jobs=[];try{jobs=JSON.parse(localStorage.getItem(historyKey)||'[]')}catch{}
let timer,sequence=0,current=null,cuts={},activeCut=null;
function populate(index=0){
 $('list').replaceChildren(...jobs.map((j,i)=>new Option(seasons[j.p.season]+'　'+j.p.fans.length+' 台　'+j.p.temp+' °C　'+j.time,i)));
 if(!jobs.length){$('list').add(new Option('暂无记录',''));text('progress','选择工况后开始求解。')}
 $('list').selectedIndex=index;
}
async function submit(all=false,design=null){
 if(!all&&!fans.size){text('warning','请选择风机');return}
 if(!all&&!$('model').reportValidity())return;
 const p={season,fans:[...fans].sort((a,b)=>a-b),...Object.fromEntries(keys.map(k=>[k,+$(k).value]))};
 const queue=design|| (all?Object.keys(seasons).map(s=>({...defaults(s),steps:p.steps})):[p]);
 $('runVariants').disabled=$('run').disabled=$('batch').disabled=true;text('warning','正在提交');
 try{
  for(const cfg of queue){
   const job=jobID(),reply=await api({op:'start',params:cfg,job});
   const stamp=new Date().toLocaleTimeString('zh-CN',{hour12:false});
   jobs.unshift({job,p:cfg,time:stamp,existing:reply.status==='done'});jobs=jobs.slice(0,50);
   try{localStorage.setItem(historyKey,JSON.stringify(jobs))}catch{}
   populate();
  }
  text('warning','');$('jobs').scrollIntoView({block:'start'});await view();
 }catch(e){text('warning',e.message)}
 finally{$('runVariants').disabled=$('run').disabled=$('batch').disabled=false}
}
$('model').onsubmit=e=>{e.preventDefault();submit()};
$('batch').onclick=()=>submit(true);
const selected=()=>jobs[+$('list').value];
function save(content,name,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
const fmt=(x,i)=>x.toFixed(i===2?3:2);
async function view(){
 clearTimeout(timer);const seq=++sequence;
 if(!jobs.length)return;
 const entry=selected();current=null;cuts={};activeCut=null;
 $('result').hidden=$('bar').hidden=$('plot').hidden=true;text('message','');text('progress','正在读取');
 async function poll(){
  if(seq!==sequence)return;
  try{
   const r=await api({op:'check',job:entry.job});if(seq!==sequence)return;
   if(r.status!=='done'){
    text('progress',r.status==='waiting'?'已排队':'求解中　'+r.step+' / '+entry.p.steps+' 步');
    $('bar').hidden=false;$('bar').max=entry.p.steps;$('bar').value=r.step;
    timer=setTimeout(poll,6000);return;
   }
   current=r.stats;const a=current;
   $('bar').hidden=true;$('result').hidden=false;
   text('progress',(entry.existing?'同参数已有结果　':'')+a.steps+' 步　'+(a.passed?'残差达标':'残差未收敛')+'　'+a.seconds.toFixed(1)+' CPU 秒');
   text('balance','排风量 '+a.qo.toFixed(2)+' m³/s');
   $('stats').replaceChildren(...[...a.means,a.thi,100*a.ui[2]].map((v,i)=>{
    const box=document.createElement('div'),b=document.createElement('strong');
    box.textContent=i<4?'平均'+fields[i]:i===4?'鸡群温湿指数':'风速均匀度';b.textContent=fmt(v,i)+' '+[...units,'','%'][i];box.append(b);return box;
   }));
   const d=a.inputs;
   text('input',seasons[d.season]+'　'+d.fans.length+' 台　转速比 '+d.speed+'　进风 '+a.inlet.inletT.toFixed(2)+' °C　'+d.count+' 只');
   $('quality').replaceChildren();
   for(const [k,v] of Object.entries(a.res)){const item=document.createElement('div');item.textContent=k+'　'+v.toExponential(3);$('quality').append(item)}
   $('quality').append('进风 '+a.qi.toFixed(4)+' m³/s　排风 '+a.qo.toFixed(4)+' m³/s　差值占比 '+a.imbalance.toExponential(2)+'%');
   await changeCut();
  }catch(e){if(seq!==sequence)return;text('progress',e.message);if(!current&&e.message.includes('连接'))timer=setTimeout(poll,18000)}
 }
 await poll();
}
$('refresh').onclick=view;$('list').onchange=view;
$('restore').onclick=()=>{fill(current.inputs);$('model').scrollIntoView()};
let cutOrder=0;
async function changeCut(){
 if(!current)return;
 const dir=$('dir').value,entry=selected(),seq=++cutOrder;
 const i=+$('pos').value,j=fields.indexOf($('variable').value),key=dir+'-'+i+'-'+j;
 $('plot').hidden=true;activeCut=null;$('image').disabled=true;text('message','载入截面');
 try{
  const data=cuts[key]||await api({op:'plane',job:entry.job,direction:dir,i,j});
  if(seq!==cutOrder||entry!==selected()||!current)return;
  cuts[key]=data;
  $('pos').replaceChildren(...data.positions.map((v,i)=>new Option(v+' m',i)));
  $('pos').value=String(i);text('message','');
  const samples=Uint8Array.from(atob(data.raw),c=>c.charCodeAt(0));
  const grid=Array.from({length:samples.length/data.width},(_,row)=>Array.from(samples.subarray(row*data.width,(row+1)*data.width),b=>data.lo+b*(data.hi-data.lo)/255));
  activeCut={pos:data.positions[i],grid};draw();
 }catch(e){text('message',e.message)}
}
function draw(){
 if(!current||!activeCut)return;
 const k=fields.indexOf($('variable').value),slice=activeCut,a=slice.grid,v=a.flat(),lo=Math.min(...v),hi=Math.max(...v);
 const dir=$('dir').value,palette=config.palettes[codes[k]];
 const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=690;
 const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1200,690);
 const txt=(s,x,y,align='left')=>{ctx.font='32px system-ui,sans-serif';ctx.fillStyle='#000';ctx.textAlign=align;ctx.fillText(s,x,y)};
 const H=405,W=1100,x0=50,y0=85;
 const title=seasons[current.inputs.season]+'　'+fields[k]+' ('+units[k]+')';
 txt(title,50,52);txt(({cross:'距湿帘端',plan:'离地',longitudinal:'距侧墙'})[dir]+' '+slice.pos+' m',1150,52,'right');
 const edges=[0,.25,.5,.75,1,1.25,1.5,1.75,2,2.25,2.5,2.75,3,3.25,3.5,3.736,3.836,4,4.25,4.5,4.75,5,5.25,5.5,5.75,6,6.25,6.5,6.67,6.835,7,7.25,7.5];
 a.forEach((row,i)=>row.forEach((x,j)=>{
   const dx=W/row.length;
   const h=n=>dir==='plan'?n/a.length:1-edges[32-n]/7.5;
   const span=dir==='cross'?(7.5+.1*(1-Math.abs(2*(j+.5)/row.length-1)))/7.6:1;
   ctx.fillStyle=palette[Math.max(0,Math.min(23,Math.floor(24*(x-lo)/Math.max(hi-lo,1e-9))))];
   ctx.fillRect(x0+dx*j,y0+H*(1-span+span*h(i)),dx+.6,H*span*(h(i+1)-h(i))+.6);
 }));
 txt(dir==='cross'?'左墙':'湿帘端',50,535);txt(dir==='cross'?'右墙':'风机端',1150,535,'right');
 palette.forEach((c,i)=>{ctx.fillStyle=c;ctx.fillRect(50+i*W/24,564,W/24+1,32)});
 for(let i=0;i<5;i++)txt(fmt(lo+(hi-lo)*i/4,k),50+i*W/4,646,i===0?'left':i===4?'right':'center');
 $('plot').src=canvas.toDataURL();$('plot').hidden=false;$('image').disabled=false;
 const t=$('zones');t.replaceChildren();$('zonesTitle').hidden=t.hidden=k===3;
 if(k<3){
  text('zonesTitle','九区'+fields[k]+' ('+units[k]+')');
  const head=t.createTHead().insertRow();
  for(const v of ['高度','湿帘端','中段','风机端']){const th=document.createElement('th');th.textContent=v;head.append(th)}
  const b=t.createTBody();[2,1,0].forEach(i=>{const tr=b.insertRow();tr.insertCell().textContent=['下部','中部','上部'][i];for(let j=0;j<3;j++)tr.insertCell().textContent=fmt(current.zones[i*3+j][k],k)});
 }
}
$('dir').onchange=changeCut;$('pos').onchange=$('variable').onchange=changeCut;
$('image').onclick=()=>{const a=document.createElement('a');a.href=$('plot').src;a.download=seasons[current.inputs.season]+$('variable').value+$('dir').selectedOptions[0].text+$('pos').selectedOptions[0].text+'.png';a.click()};
$('export').onclick=async()=>{
 const a=current;const rows=[['季节','步数','残差达标','排风量 m3/s','进排风差 %'],[seasons[a.inputs.season],a.steps,a.passed?'是':'否',a.qo,a.imbalance],[],['区域','温度 °C','相对湿度 %','风速 m/s','静压 Pa'],['体积平均',...a.means],...a.zones.map((z,i)=>[['下部','中部','上部'][Math.floor(i/3)]+['湿帘端','中段','风机端'][i%3],...z]),[],...Object.entries(a.inputs).map(([k,v])=>[params[k]?.[0]||k,Array.isArray(v)?v.join(' '):v])];
 const key=selected().job,dir=$('dir').value,i=+$('pos').value,j=fields.indexOf($('variable').value);
 if(activeCut){
  const label=[$('dir').selectedOptions[0].text,$('pos').selectedOptions[0].text,$('variable').value,units[j]];
  try{
   $('export').disabled=true;text('message','正在提取截面数值');
   const r=await api({op:'plane',direction:dir,i,j,job:key,full:true});
   if(key!==selected().job)return;
   rows.push([],label,...r.full);text('message','');
  }catch(e){text('message','截面下载中断，本次仅导出统计值')}finally{$('export').disabled=false}
 }
 save('\uFEFF'+rows.map(v=>v.join(',')).join('\r\n'),'通风结果.csv','text/csv;charset=utf-8');
};
$('log').onclick=async()=>{try{text('message','读取中');let r=await api({op:'log',job:selected().job,gzip:true});
 if(r.zip){const bytes=Uint8Array.from(atob(r.zip),c=>c.charCodeAt(0));
 if(!window.DecompressionStream){save(bytes,'求解日志.txt.gz','application/gzip');text('message','');return}
 r.text=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()}
 save(r.text,'求解日志.txt','text/plain');text('message','')}catch(e){text('message',e.message)}};
$('run').disabled=$('batch').disabled=false;
populate();connect().then(()=>{if(base&&jobs.length)view()});
