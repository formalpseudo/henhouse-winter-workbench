import { solveWinter } from './solver.js';
import { presets } from './presets.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(el => [el.id, el]));
const firstWindow = [0.80, 0.50, 25, 30, 0.30, 0.15];
const variables = [
  { name: '温度', unit: '°C', digits: 2 }, { name: '相对湿度', unit: '%', digits: 1 },
  { name: '风速', unit: 'm/s', digits: 3 }, { name: '静压', unit: 'Pa', digits: 2 }
];
const colors = ['#1e376a','#2778a5','#30a5a8','#79c783','#e0db62','#ef9c4c','#b74c36'];
const cell = (z,y,x) => (z * 9 + y) * 15 + x;
const centers = [7.55/4, 15.5/9, 105/15];
const directions = {
  plan: { n:4, index:0, label:'离地', left:'湿帘端', right:'风机端', cols:15, rows:9, point:(a,y,x)=>cell(a,y,x) },
  cross: { n:15, index:2, label:'距湿帘端', left:'侧墙', right:'对侧墙', cols:9, rows:4, point:(a,z,y)=>cell(3-z,y,a) },
  length: { n:9, index:1, label:'距侧墙', left:'湿帘端', right:'风机端', cols:15, rows:4, point:(a,z,x)=>cell(3-z,a,x) }
};
let answer;
let fanRows = Array.from({length:4}, () => new Set());

function numeric(parent, title, min, max, step) {
  const label = document.createElement('label');
  label.textContent = title;
  const input = document.createElement('input');
  Object.assign(input, {type:'number', required:true, min, max, step, inputMode:'decimal'});
  label.append(input);
  parent.append(label);
  return input;
}

const weather = [
  numeric(ui['weather-fields'], '室外温度 °C', -35, 20, .1),
  numeric(ui['weather-fields'], '相对湿度 %', 5, 100, .1)
];
const windowFields = [
  numeric(ui['window-fields'], '宽度 m', .3, 1.6, .01), numeric(ui['window-fields'], '高度 m', .2, .9, .01),
  numeric(ui['window-fields'], '开启角 °', 5, 60, 1), numeric(ui['window-fields'], '导流角 °', 0, 55, 1),
  numeric(ui['window-fields'], '窗顶距檐 m', .1, 1.2, .01), numeric(ui['window-fields'], '遮罩下伸 m', 0, .5, .01)
];

for (const [code,[label]] of Object.entries(presets.climates)) ui.climate.add(new Option(label, code));
for (const [code,label] of Object.entries(presets.fans)) ui.layout.add(new Option(label, code));
ui.layout.add(new Option('手动选风机', 'custom'));

for (let r=0;r<4;r++) {
  for (let c=1;c<=9;c++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = c;
    button.setAttribute('aria-label',`第 ${r+1} 排第 ${c} 台风机`);
    button.addEventListener('click', () => {
      if (fanRows[r].has(c)) fanRows[r].delete(c);
      else fanRows[r].add(c);
      ui.layout.value = 'custom';
      syncFans();
      dirty();
    });
    ui.fans.append(button);
  }
}

function updateWeather() {
  const [,temp,rh] = presets.climates[ui.climate.value];
  weather[0].value = temp;
  weather[1].value = rh;
}
function useLayout() {
  const ready = presets.layouts[ui.layout.value];
  if (ready) {
    fanRows = Array.from({length:4}, () => new Set());
    for (const name of ready) {
      const [,r,c] = name.split('-');
      fanRows[Number(r)-1].add(Number(c));
    }
  }
  syncFans();
}
function syncFans() {
  [...ui.fans.children].forEach((button,i) => button.setAttribute('aria-pressed', String(fanRows[Math.floor(i/9)].has(i%9+1))));
  ui['fan-count'].textContent = `开启 ${fanRows.reduce((total,row)=>total+row.size,0)} 台`;
}
function dirty() {
  if (answer) ui['run-status'].textContent = '参数已修改，计算后更新结果';
  ui.download.disabled = true;
}
function reset() {
  ui.climate.value = 'E1';
  ui.layout.value = 'F1';
  updateWeather();
  useLayout();
  windowFields.forEach((input,i)=>input.value=firstWindow[i]);
}
function positionOptions() {
  const d = directions[ui.orientation.value];
  ui.section.replaceChildren(...Array.from({length:d.n},(_,i)=>new Option(`${d.label} ${((i+.5)*centers[d.index]).toFixed(2)} m`,i)));
  ui.section.value = Math.floor(d.n/2);
}
function resultMetrics() {
  const mean = field => field.reduce((acc,value)=>acc+value,0)/field.length;
  const values = [
    ['总排风量', `${answer.flow.toFixed(2)} m³/s`],
    ['风机压差', `${answer.fanPressure.toFixed(2)} Pa`],
    ['小窗有效面积', `${answer.effectiveArea.toFixed(2)} m²`],
    ['舍内平均温度', `${mean(answer.fields[0]).toFixed(2)} °C`],
    ['舍内平均湿度', `${mean(answer.fields[1]).toFixed(1)}%`],
    ['舍内平均风速', `${mean(answer.fields[2]).toFixed(3)} m/s`]
  ];
  ui.metrics.replaceChildren(...values.map(([name,v])=>{
    const row=document.createElement('div'), term=document.createElement('dt'), value=document.createElement('dd');
    term.textContent=name; value.textContent=v; row.append(term,value); return row;
  }));
}
function draw() {
  if (!answer) return;
  const view = directions[ui.orientation.value], plane = Number(ui.section.value);
  const i = variables.findIndex(v=>v.name===ui.variable.value), variable = variables[i], field = answer.fields[i];
  const samples = [];
  for (let row=0;row<view.rows;row++) {
    for(let col=0;col<view.cols;col++) samples.push(field[view.point(plane,row,col)]);
  }
  const low = Math.min(...samples), high = Math.max(...samples);
  const ctx = ui.field.getContext('2d'), stepX=ui.field.width/view.cols, stepY=ui.field.height/view.rows;
  samples.forEach((value,k) => {
    const column=k%view.cols, row=Math.floor(k/view.cols);
    const scale = high===low ? .5 : (value-low)/(high-low);
    ctx.fillStyle = colors[Math.min(colors.length-1,Math.floor(scale*colors.length))];
    ctx.fillRect(column*stepX,row*stepY,stepX+1,stepY+1);
  });
  ctx.strokeStyle='rgba(255,255,255,.34)'; ctx.lineWidth=1; ctx.beginPath();
  for(let col=1;col<view.cols;col++){ctx.moveTo(col*stepX,0);ctx.lineTo(col*stepX,ui.field.height);}
  for(let row=1;row<view.rows;row++){ctx.moveTo(0,row*stepY);ctx.lineTo(ui.field.width,row*stepY);}
  ctx.stroke();
  const where=ui.section.selectedOptions[0].textContent;
  ui.caption.textContent=`${where} · ${variable.name}`;
  ui.field.setAttribute('aria-label',`${where}${variable.name}分布，范围 ${low.toFixed(variable.digits)} 至 ${high.toFixed(variable.digits)} ${variable.unit}`);
  [ui.sides.firstElementChild.textContent,ui.sides.lastElementChild.textContent]=[view.left,view.right];
  [ui.limits.firstElementChild.textContent,ui.limits.lastElementChild.textContent]=[`${low.toFixed(variable.digits)} ${variable.unit}`,`${high.toFixed(variable.digits)} ${variable.unit}`];
}
function calculate() {
  if (!ui.settings.reportValidity()) return;
  const rows=fanRows.map(r=>[...r].sort((a,b)=>a-b));
  if (!rows.some(r=>r.length)) {
    ui['run-status'].textContent='请选择至少一台风机';
    ui.download.disabled=true;
    return;
  }
  try {
    answer=solveWinter({params:windowFields.map(el=>el.valueAsNumber),rows,temp:weather[0].valueAsNumber,rh:weather[1].valueAsNumber});
    resultMetrics();
    draw();
    ui['run-status'].textContent='计算完成';
    ui.download.disabled=false;
  } catch (error) {
    console.error(error);
    ui['run-status'].textContent='本组参数求解未成功，请核对设置';
    ui.download.disabled=true;
  }
}
function csv() {
  if (!answer) return;
  const lines = ['距湿帘端_m,距侧墙_m,离地_m,温度_℃,相对湿度_%,风速_m_s,静压_Pa'];
  for(let z=0;z<4;z++) {
    for(let y=0;y<9;y++) {
      for(let x=0;x<15;x++) {
        const fields=answer.fields.map(f=>f[cell(z,y,x)].toFixed(6));
        lines.push([((x+.5)*centers[2]).toFixed(3),((y+.5)*centers[1]).toFixed(3),((z+.5)*centers[0]).toFixed(3),...fields].join(','));
      }
    }
  }
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\uFEFF',lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
  link.download='冬季通风计算.csv';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

ui.settings.addEventListener('submit',event=>{event.preventDefault(); calculate();});
ui.settings.addEventListener('input',dirty);
ui.climate.addEventListener('change',()=>{updateWeather();dirty();});
ui.layout.addEventListener('change',()=>{useLayout();dirty();});
ui.reset.addEventListener('click',()=>{reset();calculate();});
ui.orientation.addEventListener('change',()=>{positionOptions();draw();});
ui.variable.addEventListener('change',draw);
ui.section.addEventListener('change',draw);
ui.download.addEventListener('click',csv);
ui.variable.value='风速';
reset();
positionOptions();
calculate();

import {config} from './constants.js';
const code=new URLSearchParams(location.search).get('case');
if(/^E[1-4]-W\d{2}-F[1-5]$/.test(code)){
 const [e,w,f]=code.split('-');
 if(config.windows[w]){
  ui.climate.value=e;ui.layout.value=f;updateWeather();useLayout();
  windowFields.forEach((el,i)=>el.value=config.windows[w][i]);
  document.querySelector('a[href="./"]').href='./?case='+code;
  document.querySelector('a[href="results/index.html"]').href='results/index.html?case='+code;
  calculate();
 }
}
