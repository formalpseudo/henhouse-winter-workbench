const $ = (id) => document.getElementById(id);

const state = {
  view: "design",
  season: "winter",
  rows: [],
  selectedCaseId: null,
  geometry: null,
};

const VIEW_META = {
  design: "工况设计", winter: "冬季通风", summer: "夏季通风", transition: "过渡季通风",
  temperature: "温度", humidity: "相对湿度", velocity: "风速", comfort: "舒适性", uniformity: "九区分布"
};

const COLUMN_LABELS = {
  case_id: "工况编号", case_name: "工况名称", season_label: "季节", result_level: "结果等级",
  status: "状态", active_inlet_patches: "启用入口", inactive_wall_patches: "转墙面",
  outlet_patches: "出口", fan_active_patches: "启用风机", fan_boundary_mode: "风机边界",
  fan_speed_ratio: "转速比", fan_total_flow_m3s: "总风量 m³/s", air_changes_per_hour: "换气次数 1/h",
  water_strategy: "供水工况", water_on_time_s: "开启 s", water_off_time_s: "停止 s",
  water_duty_cycle: "占空比", avg_temperature_C: "平均温度 °C", temperature_min_C: "最低温度 °C",
  temperature_max_C: "最高温度 °C", temperature_cv: "温度 CV", temperature_uniformity_index: "温度 UI",
  avg_rh_pct: "平均 RH %", rh_min_pct: "最低 RH %", rh_max_pct: "最高 RH %", humidity_cv: "湿度 CV",
  humidity_uniformity_index: "湿度 UI", avg_velocity_ms: "平均速度 m/s", velocity_min_ms: "最低速度 m/s",
  velocity_max_ms: "最高速度 m/s", velocity_cv: "速度 CV", velocity_uniformity_index: "速度 UI",
  avg_static_pressure_Pa: "平均静压 Pa", cooling_pad_delta_T_K: "湿帘温降 K", chicken_thi: "鸡群 THI",
  longitudinal_zone: "纵向区域", height_zone: "高度区域", temperature_C: "温度 °C", rh_pct: "RH %",
  velocity_ms: "速度 m/s",
};

const RESULT_COLUMNS = {
  winter: ["case_name", "status", "active_inlet_patches", "inactive_wall_patches", "fan_active_patches", "fan_boundary_mode", "fan_speed_ratio", "avg_temperature_C", "avg_rh_pct", "avg_velocity_ms", "chicken_thi", "velocity_cv", "velocity_uniformity_index"],
  summer: ["case_name", "status", "water_strategy", "water_on_time_s", "water_off_time_s", "water_duty_cycle", "active_inlet_patches", "inactive_wall_patches", "fan_active_patches", "fan_speed_ratio", "cooling_pad_delta_T_K", "avg_temperature_C", "avg_rh_pct", "avg_velocity_ms", "chicken_thi"],
  transition: ["case_name", "status", "active_inlet_patches", "inactive_wall_patches", "fan_active_patches", "fan_boundary_mode", "avg_temperature_C", "avg_rh_pct", "avg_velocity_ms", "velocity_cv", "velocity_uniformity_index"],
  temperature: ["season_label", "case_name", "temperature_min_C", "avg_temperature_C", "temperature_max_C", "temperature_cv", "temperature_uniformity_index"],
  humidity: ["season_label", "case_name", "rh_min_pct", "avg_rh_pct", "rh_max_pct", "humidity_cv", "humidity_uniformity_index"],
  comfort: ["season_label", "case_name", "avg_temperature_C", "avg_rh_pct", "avg_velocity_ms", "chicken_thi"],
  uniformity: ["season_label", "case_name", "temperature_cv", "temperature_uniformity_index", "humidity_cv", "humidity_uniformity_index", "velocity_cv", "velocity_uniformity_index"],
  velocity: ["season_label", "case_id", "fan_active_patches", "fan_speed_ratio", "fan_total_flow_m3s", "air_changes_per_hour", "velocity_min_ms", "avg_velocity_ms", "velocity_max_ms", "velocity_cv", "velocity_uniformity_index"],
};

function n(id, fallback = 0) {
  const value = Number($(id).value);
  return Number.isFinite(value) ? value : fallback;
}

function list(value) {
  return String(value || "").split(/[,，\s]+/).map((item) => item.trim()).filter(Boolean);
}

function numberList(value, fallback = [0]) {
  const values = list(value).map(Number).filter(Number.isFinite);
  return values.length ? values : fallback;
}

function patchSets(value) {
  const sets = String(value || "").split(/[;；]+/).map(list).filter((group) => group.length);
  return sets.length ? sets : [["fan-01"]];
}

function curve(value) {
  return String(value || "").split(/\n+/).map((line) => numberList(line, [])).filter((point) => point.length >= 2).map((point) => point.slice(0, 2));
}

function selectedValues(select) {
  return [...select.selectedOptions].map((option) => option.value);
}

function toast(message, isError = false) {
  const node = $("toast");
  node.textContent = message;
  node.className = isError ? "show error" : "show";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.className = ""; }, 3200);
}

function format(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    if (Math.abs(value) >= 1000) return value.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
    return value.toLocaleString("zh-CN", { maximumFractionDigits: 4 });
  }
  return String(value);
}

function canonicalSeason() {
  return {
    winter: "winter_window_ventilation",
    summer: "summer_cooling_pad_window_ventilation",
    transition: "transition_cooling_pad_window_ventilation",
  }[state.season];
}

function applySeason(season, loadDefaults = true) {
  if (loadDefaults && winterPreset) {
    clearWinter(); $("maxCases").value=""; $("designName").value="通风方案";
  }
  state.season = season;
  $("season").value = season;
  document.querySelectorAll(".season-switch button").forEach((button) => button.classList.toggle("active", button.dataset.season === season));
  const isWinter = season === "winter";
  const isSummer = season === "summer";
  const isTransition = season === "transition";
  $("windowPanel").hidden = isSummer;
  $("padPanel").hidden = isWinter;
  $("pressureJumpField").hidden = !isWinter;
  $("pqCurveField").hidden = isWinter;
  $("waterStrategyField").hidden = isTransition;
  $("waterTemp").closest("label").hidden = isTransition;
  $("fanModeLabel").textContent = isWinter ? "固定压力跃迁" : "P–Q 曲线 + 变频相似定律";
  $("padModeLabel").textContent = isSummer ? "湿帘供水并启用蒸发" : "干湿帘：仅多孔阻力，不供水";
  if (loadDefaults) {
    const defaults = {
      winter: [5, 70, 21.5, "0.55", "fan-02"],
      summer: [34, 50, 30, "1.0", "fan-01, fan-02, fan-03, fan-04"],
      transition: [22, 60, 24, "0.75", "fan-01, fan-04"],
    }[season];
    [["inletTemp", defaults[0]], ["inletRh", defaults[1]], ["wallTemp", defaults[2]], ["speedRatio", defaults[3]], ["fanActiveSets", defaults[4]]]
      .forEach(([id, value]) => { $(id).value = value; });
  }
  if(loadDefaults){
    const pool=list($("fanPatches").value);
    if(pool.length&&!list($("fanActiveSets").value).every(n=>pool.includes(n))){
      const current=season==="summer"?pool:season==="transition"?[pool[0],pool[pool.length-1]]:[pool[1]||pool[0]];
      $("fanActiveSets").value=[...new Set(current)].join(", ");
    }
  }
  updateWaterControls();refreshWall();
  links();
}

function updateWaterControls() {
  const show = state.season === "summer" && $("waterStrategy").value === "custom";
  document.querySelectorAll(".custom-water").forEach((label) => { label.hidden = !show; });
}

function updateProjectType() {
  if ($("projectType").value !== "henhouse" && winterPreset) clearWinter();
  const human = $("projectType").value === "human_building";
  $("henhousePanels").hidden = human;
  $("humanPanels").hidden = !human;
  document.querySelector(".season-switch").hidden = human;
  $("parts").hidden=human;
  if (!human) applySeason(state.season, false);
}

function readForm() {
  const human = $("projectType").value === "human_building";
  const onTime = n("waterOn", 60);
  const offTime = n("waterOff", 120);
  const pads = list($("padPatches").value);
  const windows = list($("windowPatches").value);
  return {
    name: $("designName").value,
    climate: { zone_key: "custom", zone_label: "用户自定义", season: human ? "custom" : canonicalSeason() },
    geometry: {
      project_type: human ? "human_building" : "henhouse",
      shape_mode: $("shapeMode").value,
      geometry_file: $("geometryFile").value,
      geometry_units: $("geometryUnits").value,
      boundary_patch_source: "mesh_file",
      geometry_source: $("shapeMode").value === "irregular_mesh" ? "file" : "parameters",
      length_m: n("lengthM", 108.15), width_m: n("widthM", 15.8), height_m: n("heightM", 9.115),
      window_width_m: n("windowWidth", .8), window_height_m: n("windowHeight", .5),
      cooling_pad_position_mode: "equivalent_area", cooling_pad_area_m2: 49,
    },
    window_components: {
      air_supply_angle_deg: [n("supplyAngle", 30)], opening_angle_deg: [n("openingAngle", 45)],
      max_opening_angle_deg: n("maxOpeningAngle", 60), open_fraction: [1], active_patch_names: windows,
      discharge_coefficient: .65, deflector_angle_deg: [n("deflectorAngle", 30)],
      top_to_eave_distance_m: n("topToEave", .18), sunshade_down_extension_m: [n("shadeExtension", .2)],
      sunshade_shape: "curved", deflector_shape: "curved",
    },
    boundary_conditions: {
      strategy: human ? "velocity_inlet_pressure_outlet" : "pressure_inlet_pressure_outlet",
      inlet_velocity_ms: [human ? n("humanWindSpeed", 3) : 0], inlet_pressure_Pa: [0], outlet_pressure_Pa: [0],
      inlet_temp_C: [n("inletTemp", 22)], inlet_rh_pct: [n("inletRh", 60)],
      window_inlet_patch_names: windows, cooling_pad_inlet_patch_names: pads,
      inlet_patch_names: human ? ["outdoor-inlet"] : windows, outlet_patch_names: list($("outletPatches").value),
      wall_patch_names: ["walls", "roof", "floor"], wind_profile_enabled: human,
      wind_profile_type: $("windProfile").value, reference_height_m: n("referenceHeight", 10),
      power_law_alpha: n("powerAlpha", .16), outdoor_domain_enabled: human,
      outdoor_upwind_fetch_m: n("upwindFetch", 30), outdoor_downwind_fetch_m: n("downwindFetch", 60),
      outdoor_side_margin_m: n("sideMargin", 20), outdoor_top_height_m: n("outdoorHeight", 18),
    },
    thermal_boundary: {
      mode: "constant_wall_temperature", wall_temp_C: [n("wallTemp", 24)],
      outside_air_temp_C: [n("inletTemp", 22)], roof_solar_W_m2: [state.season === "summer" ? 600 : state.season === "transition" ? 260 : 120],
      south_wall_solar_W_m2: [state.season === "summer" ? 210 : 50], west_wall_solar_W_m2: [state.season === "summer" ? 270 : 70],
    },
    fans: {
      study_enabled: !human, internal_fan_enabled: !human, internal_patch_names: list($("fanPatches").value),
      active_patch_sets: human ? [[]] : patchSets($("fanActiveSets").value), single_fan_flow_m3h: n("fanFlow", 36000),
      single_fan_area_m2: n("fanArea", 1.2), speed_ratio: numberList($("speedRatio").value, [1]),
      pressure_jump_Pa: n("pressureJump", -25), pressure_curve: curve($("pqCurve").value),
      boundary_mode: state.season === "winter" ? "internal_pressure_jump" : "internal_pq_curve",
      fan_wall_sides: selectedValues($("fanWalls")),
    },
    bird_zone: { enabled: !human, bird_count: n("birdCount", 12000), heat_per_bird_W: n("birdHeat", 8), sensible_fraction: .75, moisture_per_bird_g_h: 5 },
    bird_cage_layout: { column_count: n("cageColumns", 5), tier_count: n("cageTiers", 8), middle_group_gap_m: .18 },
    cooling_pad_model: {
      model_type: "porous_evaporative", media_type: $("padMedia").value, active_patch_names: human ? [] : pads,
      open_fraction: [human ? 0 : n("padOpenFraction", 1)], water_temp_C: [n("waterTemp", 24)],
      water_supply_strategy: [$("waterStrategy").value], custom_on_time_s: onTime, custom_off_time_s: offTime,
      custom_duty_cycle: onTime / Math.max(onTime + offTime, 1), evaporation_enabled: !human && state.season === "summer",
      viscous_resistance_1_m2_xyz: numberList($("viscousXYZ").value, [2000, 1e6, 1e6]),
      inertial_resistance_1_m_xyz: numberList($("inertialXYZ").value, [129, 1e4, 1e4]), liquid_film_reserved: false,
    },
    domains: human
      ? { fluid_zones: ["indoor_air", "outdoor_air"], solid_zones: ["building_walls", "roof"], porous_zones: [] }
      : { fluid_zones: ["main_air", "aisles"], solid_zones: ["walls", "roof", "cages"], porous_zones: ["cages", "cooling_pad"] },
    solver_controls: { iterations: n("iterations", 300), residual_p: 1e-4, residual_U: 1e-4, residual_k: 1e-4, residual_epsilon: 1e-4, residual_energy: 1e-6, residual_species: 1e-6 },
  };
}

function renderPreview(cases) {
  const columns = ["case_id", "active", "inactive", "fans", "fan_mode", "speed", "pad"];
  const labels = ["工况", "启用入口", "转墙面", "启用风机", "风机边界", "转速比", "湿帘状态"];
  const table = $("previewTable");
  table.tHead.innerHTML = `<tr>${labels.map((label) => `<th>${label}</th>`).join("")}</tr>`;
  table.tBodies[0].replaceChildren(...cases.map((item) => {
    const row = document.createElement("tr");
    const values = [item.case_id, (item.boundary_conditions.active_inlet_patch_names || []).join(", "), (item.boundary_conditions.inactive_wall_patch_names || []).join(", ") || "无", (item.fans.active_patch_names || []).join(", "), item.fans.boundary_mode, item.fans.speed_ratio, item.cooling_pad_model.evaporative_active ? "供水蒸发" : "干帘/墙面"];
    values.forEach((value) => { const cell = document.createElement("td"); cell.textContent = format(value); row.append(cell); });
    return row;
  }));
  void columns;
}

function metricDefinitions(row, view) {
  if (!row) return [];
  if (view === "temperature") return [
    ["平均温度", row.avg_temperature_C, "°C"], ["最低温度", row.temperature_min_C, "°C"], ["最高温度", row.temperature_max_C, "°C"],
    ["温度 CV", row.temperature_cv, "九区"], ["温度 UI", row.temperature_uniformity_index, "九区"],
  ];
  if (view === "humidity") return [
    ["平均 RH", row.avg_rh_pct, "%"], ["最低 RH", row.rh_min_pct, "%"], ["最高 RH", row.rh_max_pct, "%"],
    ["湿度 CV", row.humidity_cv, "九区"], ["湿度 UI", row.humidity_uniformity_index, "九区"],
  ];
  if (view === "comfort") return [
    ["鸡群 THI", row.chicken_thi, "温湿指数"], ["平均温度", row.avg_temperature_C, "°C"], ["平均 RH", row.avg_rh_pct, "%"],
    ["平均速度", row.avg_velocity_ms, "m/s"], ["季节", row.season_label, "当前工况"],
  ];
  if (view === "uniformity") return [
    ["温度 CV", row.temperature_cv, "越低越均匀"], ["温度 UI", row.temperature_uniformity_index, "越接近 1 越均匀"],
    ["湿度 CV", row.humidity_cv, "九区总体"], ["速度 CV", row.velocity_cv, "九区总体"], ["速度 UI", row.velocity_uniformity_index, "九区总体"],
  ];
  if (view === "velocity") return [
    ["平均速度", row.avg_velocity_ms, "m/s"], ["速度范围", `${format(row.velocity_min_ms)}–${format(row.velocity_max_ms)}`, "m/s"],
    ["速度 CV", row.velocity_cv, "九区"], ["速度 UI", row.velocity_uniformity_index, "九区"], ["换气次数", row.air_changes_per_hour, "1/h"],
  ];
  return [
    ["平均温度", row.avg_temperature_C, "°C"], ["平均相对湿度", row.avg_rh_pct, "%"],
    ["平均速度", row.avg_velocity_ms, "m/s"], ["鸡群 THI", row.chicken_thi, "温湿指数"], ["速度 UI", row.velocity_uniformity_index, "九区均匀性"],
  ];
}

function renderMetrics(row) {
  $("metricCards").replaceChildren(...metricDefinitions(row, state.view).map(([label, value, note]) => {
    const card = document.createElement("div"); card.className = "metric-card";
    const small = document.createElement("small"); small.textContent = label;
    const strong = document.createElement("strong"); strong.textContent = format(value);
    const em = document.createElement("em"); em.textContent = note;
    card.append(small, strong, em); return card;
  }));
}

function resultColumns() {
  return RESULT_COLUMNS[state.view] || RESULT_COLUMNS.temperature;
}

function renderResultTable(rows, columns = resultColumns()) {
  const table = $("resultsTable");
  table.tHead.innerHTML = `<tr>${columns.map((column) => `<th>${COLUMN_LABELS[column] || column}</th>`).join("")}</tr>`;
  table.tBodies[0].replaceChildren(...rows.map((item) => {
    const tr = document.createElement("tr"); tr.dataset.caseId = item.case_id || "";
    tr.classList.toggle("selected", item.case_id === state.selectedCaseId);
    columns.forEach((column) => { const td = document.createElement("td"); td.textContent = format(item[column]); tr.append(td); });
    if (item.case_id) tr.addEventListener("click", () => selectCase(item.case_id));
    return tr;
  }));
}

async function loadResults(view = state.view) {
  const data = {rows:allRows.filter(r=>!seasons.includes(view)||r.season===view),meta:{result_level:sourceLabel}};
  state.rows = data.rows || [];
  state.selectedCaseId = state.rows.some((row) => row.case_id === state.selectedCaseId) ? state.selectedCaseId : state.rows[0]?.case_id || null;
  const select = $("caseSelect"); select.replaceChildren(...state.rows.map((row) => {
    const option = document.createElement("option"); option.value = row.case_id; option.textContent = row.case_name || `${row.season_label || ""} ${row.case_id}`; return option;
  }));
  if (state.selectedCaseId) select.value = state.selectedCaseId;
  const level = data.meta?.result_level || "尚无三季结果";
  $("resultNotice").textContent = level;
  $("rowCount").textContent = `${state.rows.length} 条`;
  $("tableTitle").textContent = state.view === "velocity" ? "三季平均风速汇总" : state.view === "uniformity" ? "均匀性汇总" : state.view === "comfort" ? "舒适性明细" : "结果明细";
  renderResultTable(state.rows);
  await selectCase(state.selectedCaseId, false);
}

async function selectCase(caseId, rerenderTable = true) {
  state.selectedCaseId = caseId;
  if (caseId) $("caseSelect").value = caseId;
  const row = state.rows.find((item) => item.case_id === caseId) || state.rows[0];
  renderMetrics(row);
  if (rerenderTable) renderResultTable(state.rows);
  if (state.view === "uniformity" && caseId) await loadRegions(caseId);
  else if (state.view !== "comfort") await renderCloudMap(caseId);
}

async function loadRegions(caseId) {
  try {
    const data = {rows:state.rows.find(r=>r.case_id===caseId).regions};
    if (state.view !== "uniformity" || state.selectedCaseId !== caseId) return;
    const [key, unit] = {
      temperature: ["temperature_C", "°C"], humidity: ["rh_pct", "%"], velocity: ["velocity_ms", "m/s"]
    }[$("fieldFilter").value];
    const table = $("resultsTable");
    table.tHead.innerHTML = "<tr><th>高度</th><th>湿帘端附近</th><th>鸡舍中段</th><th>风机端附近</th></tr>";
    const rows = data.rows || [];
    table.tBodies[0].replaceChildren(...[["上部","上方"], ["中部","半高"], ["下部","近地面"]].map(([height, label]) => {
      const tr = document.createElement("tr");
      const th = document.createElement("th"); th.scope="row"; th.textContent=label; tr.append(th);
      for (const station of ["前部", "中部", "后部"]) {
        const point = rows.find(row => row.height_zone === height && row.longitudinal_zone === station);
        tr.insertCell().textContent = point ? Number(point[key]).toFixed(key === "velocity_ms" ? 3 : 2) : "—";
      }
      return tr;
    }));
    $("tableTitle").textContent = "九区分布 (" + unit + ")";
    $("rowCount").textContent = `${(data.rows || []).length} 区`;
  } catch (error) { toast(error.message, true); }
  await renderCloudMap(caseId);
}

function configureResultView(view) {
  const field = $("fieldFilter");
  if (view === "velocity") field.value = "velocity";
  if (view === "temperature") field.value = "temperature";
  if (view === "humidity") field.value = "humidity";
  const noMap = view === "comfort";
  $("fieldFilterWrap").hidden = noMap;
  $("viewFilterWrap").hidden = noMap;
  $("cloudMapPanel").hidden = noMap; $("exportPlot").hidden = noMap;
  const pressureOption = field.querySelector('option[value="pressure"]');
  pressureOption.hidden = view === "uniformity";
  if (view === "uniformity" && field.value === "pressure") field.value = "velocity";
}

async function switchView(view) {
  window.scrollTo(0,0); state.view = view; $('resultsTable').classList.toggle('zone',view==='uniformity');
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  $("viewTitle").textContent = VIEW_META[view];
  $("designView").classList.toggle("active", view === "design");
  $("resultsView").classList.toggle("active", view !== "design");
  if (view !== "design") { configureResultView(view); try { await loadResults(view); } catch (error) { toast(error.message, true); } }
}

document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.view)));
document.querySelectorAll(".season-switch button").forEach((button) => button.addEventListener("click", () => applySeason(button.dataset.season, true)));
$("projectType").addEventListener("change", updateProjectType);
$("waterStrategy").addEventListener("change", updateWaterControls);
$("inspectGeometry").addEventListener("click", inspectGeometry);
$("saveDesign").addEventListener("click", () => saveDesign().catch((error) => { $("runStatus").textContent = error.message; toast(error.message, true); }));
$("startRun").addEventListener("click", () => runWorkflow(false));
$("runAllSeasons").addEventListener("click", () => runWorkflow(true));
$("refreshResults").addEventListener("click", () => loadResults());
$("caseSelect").addEventListener("change", () => selectCase($("caseSelect").value));
$("fieldFilter").addEventListener("change", () => state.view === "uniformity" ? loadRegions(state.selectedCaseId) : renderCloudMap(state.selectedCaseId));
$("viewFilter").addEventListener("change", () => renderCloudMap(state.selectedCaseId));

let winterPreset = null;
let originalForm = null;
function clearWinter() {
  $("networkOutput").textContent="";
  winterPreset = null; originalForm = null; $("presetStatus").textContent = "";
}
async function loadWinter() {
  const code = $("winterCode").value.trim().toUpperCase();
  const cfg = archived(code); sync(code); resetMesh(); $("networkOutput").textContent="";
  clearWinter(); $("projectType").value="henhouse"; updateProjectType(); applySeason("winter",true);
  const {geometry:g,window_components:w,boundary_conditions:b,fans:f,bird_zone:birds,bird_cage_layout:c} = cfg;
  const fields = {
    shapeMode:g.shape_mode, geometryFile:g.geometry_file,geometryUnits:g.geometry_units,lengthM:g.length_m,widthM:g.width_m,heightM:g.height_m,
    windowWidth:g.window_width_m,windowHeight:g.window_height_m,openingAngle:w.opening_angle_deg,maxOpeningAngle:w.max_opening_angle_deg,
    supplyAngle:w.air_supply_angle_deg,deflectorAngle:w.deflector_angle_deg,topToEave:w.top_to_eave_distance_m,shadeExtension:w.sunshade_down_extension_m,
    windowPatches:w.active_patch_names,padPatches:b.cooling_pad_inlet_patch_names,outletPatches:b.outlet_patch_names,inletTemp:b.inlet_temp_C,inletRh:b.inlet_rh_pct,wallTemp:cfg.thermal_boundary.wall_temp_C,
    fanPatches:f.internal_patch_names,fanActiveSets:f.active_patch_sets[0],fanFlow:f.single_fan_flow_m3h,fanArea:f.single_fan_area_m2,
    speedRatio:f.speed_ratio,pressureJump:f.pressure_jump_Pa,birdCount:birds.bird_count,birdHeat:birds.heat_per_bird_W,cageColumns:c.column_count,cageTiers:c.tier_count,
    designName:code,maxCases:1,iterations:cfg.solver_controls.iterations,runMode:"engineering_preview"
  };
  for (const [id,value] of Object.entries(fields)) $(id).value=Array.isArray(value)?value.join(","):value;
  for (const opt of $("fanWalls").options) opt.selected=f.fan_wall_sides.includes(opt.value);
  winterPreset=cfg; refreshWall(); $("winterCode").value=code;
  $("presetStatus").textContent="已载入 "+code+"，104 个小窗，16 台风机";
}
$("loadWinter").addEventListener("click",async()=>{
  try { await loadWinter(); } catch(error) { $("presetStatus").textContent=error.message; }
});
$("winterNetwork").onclick=async()=>{
  const id=$("winterCode").value.trim().toUpperCase();
  const node=$("networkOutput");node.textContent="计算中…";
  try {
    const p=network(id); sync(id);
    const [t,h,u,pressure]=p.means;
    node.textContent=id+" · 归档设置 · 排风量 "+p.flow.toFixed(2)+" m³/s，均温 "+t.toFixed(2)+" °C，湿度 "+h.toFixed(2)+"%，风速 "+u.toFixed(3)+" m/s，静压 "+pressure.toFixed(2)+" Pa";
  } catch(error){node.textContent=error.message;}
};

import {seasons,archived,network,expand,evaluate} from './season.js';
import {config} from './constants.js';
import {presets} from './presets.js';
import {plot,geometry} from './visual.js';
const sourceLabel='工程预览';
const seasonNames=['冬季','夏季','过渡季'];
const safeName=s=>s.replace(/[^\w\u3400-\u9fff-]/g,'_').slice(0,60)||'方案';
const entries=()=>[...document.querySelectorAll('#designView input:not([type=file]),#designView textarea,#designView select:not(#saved)')];
const snapshot=()=>Object.fromEntries(entries().map(e=>[e.id,e.multiple?selectedValues(e):e.value]));
function fill(data){
  for(const e of entries()){
    const x=data[e.id];
    if(e.multiple&&Array.isArray(x)){for(const o of e.options)o.selected=x.includes(o.value)}
    else if(typeof x==='string'&&x.length<30000)e.value=x;
  }
  clearWinter();applySeason(seasons.includes(data.season)?data.season:'winter',false);updateProjectType();refreshWall();
  try{sync(data.winterCode); if(data.season==='winter'&&data.windowPatches.split(',').length===104)winterPreset=archived(data.winterCode)}catch{}
  if($('geometryFile').value!==$('localFile').files[0]?.name)$('localFile').value='';
  inspectGeometry();
}
function links(){
  for(const a of document.querySelectorAll('#parts a'))a.hidden=$(a.hash.slice(1)).hidden;
}
for(const [k,v] of Object.entries(presets.climates))$('region').add(new Option(v[0],k));
for(const [k,v] of Object.entries(config.windows))$('window').add(new Option(k+'　'+Math.round(v[0]*100)+'×'+Math.round(v[1]*100)+' cm　'+v[2]+'°',k));
for(const [k,v] of Object.entries(presets.fans))$('pattern').add(new Option(v,k));
function sync(code){
  archived(code);const [e,w,f]=code.split('-');
  $('winterCode').value=code;$('region').value=e;$('window').value=w;$('pattern').value=f;
  $('more').href='network.html?case='+code;
}
for(const id of ['region','window','pattern'])$(id).onchange=()=>{
  sync(['region','window','pattern'].map(k=>$(k).value).join('-'));$('networkOutput').textContent='';$('presetStatus').textContent='';};
$('winterCode').oninput=()=>{try{sync($('winterCode').value.trim().toUpperCase())}catch{}$('networkOutput').textContent='';$('presetStatus').textContent=''};
function refreshWall(){
  const wall=$('wallGrid'),all=list($('fanPatches').value),active=new Set(list($('fanActiveSets').value));
  wall.replaceChildren();
  if(all.length>72||/[;；]/.test($('fanActiveSets').value))return;
  wall.classList.toggle('matrix',all.length===36);
  all.forEach((name,i)=>{
    const btn=document.createElement('button');
    btn.textContent=all.length===36?i%9+1:name;
    btn.setAttribute('aria-label',name);btn.setAttribute('aria-pressed',active.has(name));
    btn.onclick=()=>{if(active.has(name))active.delete(name);else active.add(name);$('fanActiveSets').value=all.filter(n=>active.has(n)).join(', ');refreshWall()};
    wall.append(btn);
  });
}
for(const k of ['fanPatches','fanActiveSets'])$(k).oninput=refreshWall;
function resetMesh(){
  $('localFile').value='';$('geometryFile').value='mesh/model-1.stl';$('geometryUnits').value='mm';$('shapeMode').value='irregular_mesh';inspectGeometry();
}
let inspectId=0;
async function inspectGeometry(){
  const id=++inspectId;
  const file=$('localFile').files[0],mode=$('shapeMode').value;
  const pic=$('geometryImage');
  pic.style.display='none';$('geometryFacts').replaceChildren();$('geometryStatus').textContent='';$('geometryCaption').textContent='';$('patchInventory').replaceChildren();$('useDims').hidden=true;
  try{
    if(!file&&mode==='irregular_mesh'&&$('geometryFile').value!=='mesh/model-1.stl')throw Error('请重新选择本机文件');
    const item=await geometry(file,mode,$('geometryUnits').value,['lengthM','widthM','heightM'].map(k=>n(k)));
    if(id!==inspectId)return;
    if(item.image){pic.src=item.image;pic.style.display='block'}
    $('geometryCaption').textContent=mode==='irregular_mesh'?$('geometryFile').value:'参数化几何';
    $('geometryStatus').textContent=item.kind;
    $('geometryFacts').textContent=item.dims?item.dims.map(v=>+v.toFixed(6)).join(' × ')+' m':'';
    $('patchInventory').textContent=item.patches?.join('，')||'无命名边界';
    $('useDims').hidden=!(item.dims&&mode==='irregular_mesh');
    $('useDims').onclick=()=>['lengthM','widthM','heightM'].forEach((k,i)=>$(k).value=+item.dims[i].toFixed(6));
  }catch(e){$('geometryStatus').textContent=e.message}
}
$('localFile').onchange=()=>{const f=$('localFile').files[0];if(f){$('geometryFile').value=f.name;$('shapeMode').value='irregular_mesh';inspectGeometry()}};
$('resetMesh').onclick=resetMesh;
for(const k of ['geometryUnits','shapeMode','lengthM','widthM','heightM'])$(k).onchange=inspectGeometry;
function validate(){
  function valid(key,ok,msg){
    if(!ok){const el=$(key);const block=el.closest('details');if(block)block.open=true;el.focus();throw Error(msg)}
  }
  for(const el of document.querySelectorAll('#designView input[type=number]')){
    if(el.closest('[hidden]')||el.id==='maxCases'&&!el.value)continue;
    valid(el.id,el.value!==''&&Number.isFinite(el.valueAsNumber),'请填写'+el.parentElement.firstChild.textContent);
  }
  for(const id of ['lengthM','widthM','heightM','iterations','maxCases'])if(id!=='maxCases'||$(id).value)valid(id,n(id)>0&&(!['iterations','maxCases'].includes(id)||Number.isInteger(n(id))),'尺寸和运行次数须为正数');
  valid('designName',$('designName').value.trim(),'请填写设计名称');
  if($('projectType').value==='human_building')return;
  valid('inletRh',n('inletRh')>=0&&n('inletRh')<=100,'湿度范围 0 至 100%');
  valid('fanFlow',n('fanFlow')>0&&n('fanArea')>0,'风量和面积须大于 0');
  valid('speedRatio',list($('speedRatio').value).length&&list($('speedRatio').value).every(v=>Number.isFinite(+v)&&+v>0),'请填写正转速比');
  const pool=list($('fanPatches').value);
  valid('fanActiveSets',list($('fanActiveSets').value).length&&patchSets($('fanActiveSets').value).every(g=>new Set(g).size===g.length&&g.every(v=>pool.includes(v))),'请核对开启风机和可用名单');
  valid('birdCount',Number.isInteger(n('birdCount'))&&n('birdCount')>=0&&n('birdHeat')>=0,'请核对鸡只数量和发热量');
  for(const id of ['cageColumns','cageTiers'])valid(id,Number.isInteger(n(id))&&n(id)>0,'鸡笼列数和层数须为正整数');
  if(state.season!=='summer'){
    valid('windowWidth',n('windowWidth')>0&&n('windowHeight')>0,'窗宽和窗高须为正数');
    valid('openingAngle',n('openingAngle')>=0&&n('openingAngle')<=n('maxOpeningAngle'),'开启角须在最大开启角以内');
  }
  if(state.season!=='winter'){
    valid('pqCurve',curve($('pqCurve').value).length>=2,'请填写至少两组压力和流量');
    valid('padOpenFraction',n('padOpenFraction')>0&&n('padOpenFraction')<=1,'湿帘开启比例须大于 0 且不超过 1');
    for(const k of ['viscousXYZ','inertialXYZ'])valid(k,numberList($(k).value).length===3,'请填写三个方向的阻力');
    if(state.season==='summer'&&$('waterStrategy').value==='custom')valid('waterOn',n('waterOn')>0&&n('waterOff')>=0,'请核对供水时间');
  }
}
const db='henhouse.v2';
let designs=new Map(),allRows=[];
try{designs=new Map(JSON.parse(localStorage.getItem(db)||'[]'))}catch{}
function showSaved(){
  $('saved').replaceChildren(new Option('已存方案',''),...[...designs.keys()].map(k=>new Option(k,k)));
}
function design(){
  validate();
  const d=readForm();
  if(winterPreset&&state.season==='winter'){d.thermal_boundary.roof_solar_W_m2=[0];d.climate.zone_label=winterPreset.climate.zone_label}
  return d;
}
async function saveDesign(){
  const d=design(),cases=expand(d,state.season);
  designs.set(d.name,snapshot());showSaved();$('saved').value=d.name;
  let status='已保存';
  try{localStorage.setItem(db,JSON.stringify([...designs]))}catch{status='仅本次保存'}
  renderPreview(cases.slice(0,200));$('runStatus').textContent=status+' '+d.name+'，共 '+cases.length+' 个工况';
  return cases;
}
$('restore').onclick=()=>{if(designs.has($('saved').value)){fill(designs.get($('saved').value));toast('方案已载入')}else toast('请选择已存方案')};
function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
$('exportDesign').onclick=()=>{try{const d=design();download(new Blob([JSON.stringify({...d,mobile:snapshot()},null,2)],{type:'application/json'}),safeName(d.name)+'.json')}catch(e){toast(e.message,true)}};
$('importDesign').onchange=async()=>{
  try{const f=$('importDesign').files[0];if(!f)return;if(f.size>2e6)throw Error();
  const doc=JSON.parse(await f.text());
  if(!doc.mobile||!seasons.includes(doc.mobile.season)||!entries().every(e=>e.multiple?Array.isArray(doc.mobile[e.id]):typeof doc.mobile[e.id]==='string'))throw Error();
  fill(doc.mobile);toast('参数已导入')}catch{toast('请选择工作台导出的参数文件',true)}finally{$('importDesign').value=''}
};
function defaultRows(limit){
  return defaults.flatMap(([s,d])=>expand(d,s).slice(0,limit).map(evaluate));
}
async function runWorkflow(all=false){
  try{
    if($('runMode').value==='formal_cfd'){
      if(all){location.href='cfd.html?batch&v=6';return}
      await formal();return;
    }
    const max=n('maxCases')||Infinity;
    if(max!==Infinity&&(!Number.isInteger(max)||max<1))throw Error('最大工况数须为正整数');
    if(all)allRows=defaultRows(max);
    else{
      const cases=await saveDesign();
      const current=cases.slice(0,max).map(evaluate);
      allRows=[...allRows.filter(r=>r.season!==state.season),...current].sort((a,b)=>seasons.indexOf(a.season)-seasons.indexOf(b.season));
    }
    state.selectedCaseId=null;
    try{sessionStorage.setItem(db,JSON.stringify(allRows))}catch{}
    $('runStatus').textContent='计算完成';await switchView(all?'winter':state.season);
  }catch(e){$('runStatus').textContent=e.message;toast(e.message,true)}
}
function renderCloudMap(id){
  const r=state.rows.find(r=>r.case_id===id),box=$('cloudMapPanel');
  box.replaceChildren();
  if(!r){box.textContent='暂无结果';return}
  const img=new Image();img.alt=$('fieldFilter').selectedOptions[0].text+'分布图';img.src=plot(r,$('fieldFilter').value,$('viewFilter').value);box.append(img);
}
$('exportPlot').onclick=()=>{const img=$('cloudMapPanel').querySelector('img');if(img){const a=document.createElement('a');a.href=img.src;a.download=safeName(state.selectedCaseId)+'_'+$('fieldFilter').selectedOptions[0].text+$('viewFilter').selectedOptions[0].text+'.png';a.click()}};
function csv(rows,cols,name,returnOnly=false){
 const quote=v=>{let t=String(v??'');if(typeof v==='string'&&/^\s*[=+@-]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
 const lines=[cols.map(c=>COLUMN_LABELS[c]||c),...rows.map(row=>cols.map(c=>row[c]))];
 const out=new Blob(['\uFEFF',lines.map(l=>l.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}); if(returnOnly)return out;download(out,name+'.csv');
}
Object.assign(COLUMN_LABELS,{outdoor_temp_C:'室外温度 °C',outdoor_rh_pct:'室外湿度 %'});
$('exportTable').onclick=()=>csv(state.rows,Object.keys(state.rows[0]).filter(k=>k in COLUMN_LABELS),VIEW_META[state.view]+'工程预览');
$('exportRegions').onclick=()=>csv(state.rows.flatMap(r=>r.regions),['case_id','longitudinal_zone','height_zone','temperature_C','rh_pct','velocity_ms'],'九区工程预览');
$('compute').onclick=()=>runWorkflow(false);
$('toRun').onclick=()=>{$('runner').querySelector('details').open=true;$('runner').scrollIntoView()};
$('toTop').onclick=()=>window.scrollTo(0,0);
document.querySelectorAll('.jump a[href^="#"]').forEach(a=>a.onclick=()=>{const block=$(a.hash.slice(1)).querySelector('details');if(block)block.open=true});
const defaults=seasons.map(s=>{
  applySeason(s,true);
  const d=readForm();d.name='demo';if(s==='summer')d.cooling_pad_model.water_supply_strategy=['continuous','short_cycle','medium_cycle','long_cycle','custom'];
  return [s,d];
});
allRows=defaultRows(Infinity);
try{const savedRows=JSON.parse(sessionStorage.getItem(db));if(Array.isArray(savedRows)&&savedRows.length)allRows=savedRows}catch{}
applySeason('winter',true);updateProjectType();showSaved();sync('E1-W01-F1');inspectGeometry();
const code=new URLSearchParams(location.search).get('case');
if(code){$('winterCode').value=code;loadWinter().catch(e=>toast(e.message,true))}
async function formal(){
 const src=$('localFile').files[0];
 if(src){
  if(!/\.(obj|stl|zip)$/i.test(src.name))throw Error('正式求解请上传 STL、OBJ 或 OpenFOAM ZIP');
  const db=await new Promise((ok,fail)=>{const r=indexedDB.open('workbenchFiles',1);r.onupgradeneeded=()=>r.result.createObjectStore('inputs');r.onerror=()=>fail(Error('浏览器无法暂存文件，请从求解页直接上传'));r.onsuccess=()=>ok(r.result)});
  const id=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  await new Promise((ok,fail)=>{const t=db.transaction('inputs','readwrite');t.objectStore('inputs').put({file:src,units:$('geometryUnits').value,temp:n('inletTemp'),rh:n('inletRh'),wall:n('wallTemp'),steps:n('iterations')},id);t.oncomplete=ok;t.onabort=()=>fail(Error('请从求解页直接上传'))});db.close();
  location.href='cfd.html?upload='+id;return
 }

 if($('projectType').value!=='henhouse')throw Error('正式计算使用邯郸鸡舍原网格');
 validate();
 const d=readForm(),f=d.fans,w=d.window_components,p=d.cooling_pad_model;
 const changes={season:state.season,temp:n('inletTemp'),rh:n('inletRh'),wall:n('wallTemp'),count:n('birdCount'),heat:n('birdHeat'),speed:f.speed_ratio[0],flow:n('fanFlow'),steps:n('iterations'),angle:n('openingAngle'),guide:n('deflectorAngle'),opening:n('padOpenFraction'),water:n('waterTemp'),duty:({continuous:1,short_cycle:.1,medium_cycle:40/760,long_cycle:.5,custom:p.custom_duty_cycle})[$('waterStrategy').value],media:Number($('padMedia').value)||7090};
 const groups=f.active_patch_sets.map(g=>g.map(name=>{
   const m=/^fan[-_]?([1-4])[-_]([1-9])$/.exec(name);
   return m?10*Number(m[1])+Number(m[2]):0;
 }));
 const choices=[];
 const max=Math.min(n('maxCases')||12,12);
 for(const group of groups){
   const valid=group.length&&group.every(v=>v>=13&&![18,19].includes(v));
   for(const speed of f.speed_ratio){
     if(choices.length>=max)break;
     choices.push({...changes,speed,fans:valid?group:[],original:f.active_patch_sets[groups.indexOf(group)].join(', ')});
   }
   if(choices.length>=max)break;
 }
 changes.choices=choices;
 changes.truncated=groups.length*f.speed_ratio.length>choices.length;
 sessionStorage.setItem('foamDesign',JSON.stringify(changes));location.href='cfd.html?design&v=6';
}
const shareBtn=document.createElement('button');
shareBtn.className='secondary';shareBtn.textContent='分享结果';
if(navigator.share&&navigator.canShare){
 document.querySelector('.downloads').append(shareBtn);
 shareBtn.onclick=async()=>{
   const rows=state.rows,cols=Object.keys(rows[0]).filter(c=>c in COLUMN_LABELS);
   const file=new File([csv(rows,cols,'',true)],'工程预览.csv',{type:'text/csv'});
   try{if(navigator.canShare({files:[file]}))await navigator.share({files:[file]});else $('exportTable').click()}
   catch(e){if(e.name!=='AbortError')$('exportTable').click()}
 };
}

for(const id of ['runMode','startRun','runAllSeasons','saveDesign','compute','importDesign','exportDesign','restore'])$(id).disabled=false;
