import {config} from './constants.js';
import {presets} from './presets.js';
import {solveWinter} from './solver.js';
export const seasons=['winter','summer','transition'];
const labels=['冬季','夏季','过渡季'];
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const vapor=t=>610.94*Math.exp(17.625*t/(t+243.04));
function interpolate(points,x){
  if(x<=points[0][0])return points[0][1];
  for(let i=1;i<points.length;i++){
    const [a,b]=points[i-1],[c,d]=points[i];
    if(x<=c)return c===a?b:b+(x-a)*(d-b)/(c-a);
  }
  return points[points.length-1][1];
}
export function archived(code){
  const [e,w,f]=code.split('-');
  if(!/^E[1-4]-W\d{2}-F[1-5]$/.test(code)||!config.windows[w])throw Error('请检查工况编号，如 E1-W01-F1');
  const [label,t,h]=presets.climates[e], [a,b,o,d,g,l,s]=config.windows[w];
  const win=Array.from({length:104},(_,i)=>'window-'+String(i+1).padStart(3,'0'));
  return {name:code,climate:{zone_label:label},geometry:{shape_mode:'irregular_mesh',geometry_file:'mesh/model-1.stl',geometry_units:'mm',length_m:105,width_m:15.5,height_m:7.6,window_width_m:a,window_height_m:b},
    window_components:{opening_angle_deg:[o],max_opening_angle_deg:60,air_supply_angle_deg:[s],deflector_angle_deg:[d],top_to_eave_distance_m:g,sunshade_down_extension_m:[l],active_patch_names:win},
    boundary_conditions:{cooling_pad_inlet_patch_names:['pad-end-01','pad-left-01'],outlet_patch_names:['outlet-01','outlet-02'],inlet_temp_C:[t],inlet_rh_pct:[h]},
    thermal_boundary:{wall_temp_C:[21.5]},fans:{internal_patch_names:Array.from({length:36},(_,i)=>'fan-'+(1+Math.floor(i/9))+'-'+(1+i%9)),active_patch_sets:[presets.layouts[f]],speed_ratio:[.55],pressure_jump_Pa:-25,single_fan_area_m2:1.2,single_fan_flow_m3h:36000,fan_wall_sides:['end_wall','left_side']},
    bird_zone:{bird_count:12000,heat_per_bird_W:8},bird_cage_layout:{column_count:5,tier_count:8},solver_controls:{iterations:300}};
}
export function network(code){
  archived(code);
  const [e,w,f]=code.split('-'),[,temp,rh]=presets.climates[e],rows=[[],[],[],[]];
  presets.layouts[f].forEach(n=>rows[n[4]-1].push(+n[6]));
  const result=solveWinter({params:config.windows[w].slice(0,6),rows,temp,rh});
  return {...result,means:result.fields.map(mean)};
}
export function expand(d,s){
  const b=d.boundary_conditions, f=d.fans, p=d.cooling_pad_model, w=b.window_inlet_patch_names, pads=b.cooling_pad_inlet_patch_names;
  const human=d.geometry.project_type==='human_building';
  const [active,inactive]=human?[['outdoor-inlet'],[]]:s==='winter'?[w,pads]:s==='summer'?[pads,w]:[[...new Set([...w,...pads])],[]];
  const list=[];
  for(const group of f.active_patch_sets)for(const ratio of f.speed_ratio)for(const key of p.water_supply_strategy){
    list.push({case_id:d.name+'_'+s+'_'+String(list.length+1).padStart(4,'0'),season:s,design:d,
      boundary_conditions:{active_inlet_patch_names:active,inactive_wall_patch_names:inactive},
      fans:{active_patch_names:group,boundary_mode:human?'室外风':s==='winter'?'固定压跃':'P–Q 曲线',speed_ratio:ratio},
      cooling_pad_model:{key,evaporative_active:!human&&s==='summer'&&p.evaporation_enabled}});
  }
  return list;
}
function cooling(c,q,t,h){
  const p=c.design.cooling_pad_model,key=c.cooling_pad_model.key;
  if(!c.cooling_pad_model.evaporative_active)return [0,0,'不供水',null,null,0];
  const [label,on,off]=({continuous:['连续供水',null,null],short_cycle:['短周期',20,180],medium_cycle:['中周期',40,720],long_cycle:['长周期',60,60],custom:['自定义',p.custom_on_time_s,p.custom_off_time_s]})[key];
  const duty=on===null?1:on/Math.max(1,on+off),rh=clamp(h,1,100);
  const wet=t*Math.atan(.151977*Math.sqrt(rh+8.313659))+Math.atan(t+rh)-Math.atan(rh-1.676331)+.00391838*rh**1.5*Math.atan(.023101*rh)-4.686035;
  const dry=Math.max(t-wet,0), area=c.design.geometry.cooling_pad_area_m2;
  const vel=q/(area*p.open_fraction[0]);
  const eff=interpolate(config.eff[p.media_type]||config.eff['7060'],vel)/100;
  const delta=clamp(eff*dry+(24-p.water_temp_C[0])*.05,0,dry)*duty;
  return [delta,1.185*vel*area*1006*delta/2.45e6,label,on,off,duty];
}
export function fieldValues(field,r,points){
  const s=r.season,i=seasons.indexOf(s);
  const raw=points.map(([x,z])=>{
    const wave=Math.sin(2*Math.PI*x)*Math.cos(Math.PI*z);
    if(field==='temperature')return (.72*x+.22*z+.08*wave)*(i===0?-1:1);
    if(field==='humidity')return (.65*x-.18*z+.06*wave)*(i===1?-1:1);
    if(field==='velocity')return .62+.65*Math.exp(-3.8*x-((z-.68)/.22)**2)+.22*Math.exp(-4.5*(1-x))*(.78+.22*Math.cos(Math.PI*z))+.08*wave;
    return -x+.08*wave;
  });
  const m=mean(raw);
  if(field==='temperature')return raw.map(v=>r.avg_temperature_C+[1.6,2.4,1.4][i]*(v-m));
  if(field==='humidity')return raw.map(v=>clamp(r.avg_rh_pct+[7,10,6][i]*(v-m),0,100));
  if(field==='velocity')return raw.map(v=>Math.max(.02,r.avg_velocity_ms*v/Math.max(m,1e-6)));
  return raw.map(v=>Math.max(2*Math.abs(r.avg_static_pressure_Pa),8)*v);
}
export function evaluate(c){
  const d=c.design,g=d.geometry,b=d.boundary_conditions,f=d.fans,th=d.thermal_boundary, birds=d.bird_zone;
  const s=c.season,i=seasons.indexOf(s),human=g.project_type==='human_building';
  const [length,width,height]=[g.length_m,g.width_m,g.height_m].map(v=>Math.max(1,v));
  const t=b.inlet_temp_C[0],h=b.inlet_rh_pct[0],count=c.fans.active_patch_names.length,ratio=c.fans.speed_ratio;
  const flow=count*f.single_fan_flow_m3h*ratio/3600,q=Math.max(.01,flow),cross=width*height;
  const u=clamp(q/cross*[.86,1,.94][i],.08,2.5),heat=birds.enabled?birds.bird_count*birds.heat_per_bird_W*birds.sensible_fraction:0;
  const rise=heat/Math.max(1.2*1005*q,1),sun=th.roof_solar_W_m2[0]/850;
  const [delta,evap,strategy,on,off,duty]=cooling(c,flow,t,h);
  const T=i===0?clamp(th.wall_temp_C[0]+.18*rise,18,25):t+rise+(i===1?.55*sun-delta:.25*sun);
  const pv=Math.min(h*vapor(t)/100,101325*.98),moist=birds.enabled?birds.bird_count*birds.moisture_per_bird_g_h/3.6e6:0;
  const w=.62198*pv/Math.max(101325-pv,1)+(moist+evap)/Math.max(1.2*q,.1);
  const rh=clamp(100*101325*w/(.62198+w)/Math.max(vapor(T),1),0,100);
  const H=i===0?clamp(rh+17,35,65):clamp(rh,20,95);
  const pressure=i===0||human?f.pressure_jump_Pa:-Math.abs(interpolate(f.pressure_curve.map(([p,q])=>[q*ratio,p*ratio*ratio]).sort((a,b)=>a[0]-b[0]),flow/Math.max(1,count)));
  const F=T*1.8+32,zone=d.bird_cage_layout;
  const r={outdoor_temp_C:t,outdoor_rh_pct:h,case_id:c.case_id,season:s,season_label:labels[i],case_name:labels[i]+' · '+(human?'人居建筑':(i===1?strategy+' · ':'')+count+'台 × '+ratio)+' · '+Number(c.case_id.slice(-4)),status:'工程预览',
    active_inlet_patches:c.boundary_conditions.active_inlet_patch_names.join(', '),inactive_wall_patches:c.boundary_conditions.inactive_wall_patch_names.join(', ')||'无',outlet_patches:b.outlet_patch_names.join(', '),fan_active_patches:c.fans.active_patch_names.join(', '),fan_boundary_mode:c.fans.boundary_mode,fan_speed_ratio:ratio,
    fan_total_flow_m3s:q,air_changes_per_hour:q*3600/(length*cross),avg_temperature_C:T,avg_rh_pct:H,avg_velocity_ms:u,avg_static_pressure_Pa:.48*pressure,cooling_pad_delta_T_K:delta,water_strategy:strategy,water_on_time_s:on,water_off_time_s:off,water_duty_cycle:duty,chicken_thi:human?null:F-(.55-.0055*H)*(F-58),
    geometry:[length,width,height,human?0:zone.column_count,human?0:zone.tier_count],regions:[]};
  const pts=[];
  for(const [a,x] of [.17,.5,.83].entries())for(const [j,z] of [.22,.5,.78].entries()){
    pts.push([x,z]);r.regions.push({case_id:c.case_id,longitudinal_zone:['前部','中部','后部'][a],height_zone:['下部','中部','上部'][j]});
  }
  for(const [field,key,low,high] of [['temperature','temperature_C','temperature_min_C','temperature_max_C'],['humidity','rh_pct','rh_min_pct','rh_max_pct'],['velocity','velocity_ms','velocity_min_ms','velocity_max_ms']]){
    const values=fieldValues(field,r,pts),m=mean(values),base=Math.max(Math.abs(m),1e-9);
    r[low]=Math.min(...values);r[high]=Math.max(...values);
    r[field+'_cv']=Math.sqrt(mean(values.map(v=>(v-m)**2)))/base;
    r[field+'_uniformity_index']=Math.max(0,1-mean(values.map(v=>Math.abs(v-m)))/base);
    values.forEach((v,j)=>r.regions[j][key]=v);
  }
  if(Object.values(r).some(x=>typeof x==='number'&&!Number.isFinite(x)))throw Error('请核对数值范围');
  return r;
}
