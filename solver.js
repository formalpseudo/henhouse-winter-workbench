/**
 * Winter multizone pressure, sensible heat and moisture balance.
 * Model equations and constants follow openfoam/winter_network.py.
 */
const nz = 4;
const ny = 9;
const nx = 15;
const size = nz * ny * nx;
const dx = 105 / nx;
const dy = 15.5 / ny;
const dz = 7.55 / nz;
const atmosphere = 101325;
const fanSpeeds = [0, 6, 10, 12].map(value => value * 0.55);
const fanPressures = [105, 60, 30, 0].map(value => value * 0.55 ** 2);
const radians = Math.PI / 180;

// Put adjacent heights next to each other in the linear system. This keeps
// the largest distance between neighbouring matrix entries at 36 columns.
const halfBand = nz * ny;
const span = 2 * halfBand + 1;
const index = (z, y, x) => (x * ny + y) * nz + z;
const position = (row, column) => row * span + halfBand + column - row;

const cells = [];
const edges = [];
const pressureMatrix = new Float64Array(size * span);
const mixingMatrix = new Float64Array(size * span);

function addDiffusion(matrix, a, b, rate) {
  matrix[position(a, a)] += rate;
  matrix[position(b, b)] += rate;
  matrix[position(a, b)] -= rate;
  matrix[position(b, a)] -= rate;
}

function addEdge(a, b, axis, faceArea, conductance) {
  edges.push({a, b, axis, faceArea, conductance});
  addDiffusion(pressureMatrix, a, b, conductance);
  addDiffusion(mixingMatrix, a, b, 0.11 * conductance);
}

for (let z = 0; z < nz; ++z) {
  for (let y = 0; y < ny; ++y) {
    for (let x = 0; x < nx; ++x) {
      const i = index(z, y, x);
      const wallArea = Number(x === 0 || x === nx - 1) * dy * dz
        + Number(y === 0 || y === ny - 1) * dx * dz
        + Number(z === 0 || z === nz - 1) * dx * dy;
      const bird = y % 2 === 0 && x > 0 && x < nx - 1 ? 1 / (nz * 5 * (nx - 2)) : 0;
      cells.push({i, y, wallArea, bird});
      if (x + 1 < nx) addEdge(i, index(z, y, x + 1), 2, dy * dz, dy * dz * 9 / dx);
      if (y + 1 < ny) addEdge(i, index(z, y + 1, x), 1, dx * dz, dx * dz * 1.2 / dy * (y % 2 === 0 ? 0.6 : 1));
      if (z + 1 < nz) addEdge(i, index(z + 1, y, x), 0, dx * dy, dx * dy * 0.8 / dz * (z === 1 ? 0.4 : 1));
    }
  }
}

// Both pressure and upwind transport matrices have non-positive off-diagonal
// entries and are anchored by inlets, outlets, or heat transfer. Banded
// elimination uses their nonsingular M-matrix structure without pivoting.
function solveBanded(matrix, rhs) {
  for (let k = 0; k < size; ++k) {
    const pivot = matrix[position(k, k)];
    if (!(pivot > 0) || !Number.isFinite(pivot)) throw new Error("无法求解当前工况。");
    const end = Math.min(size - 1, k + halfBand);
    for (let i = k + 1; i <= end; ++i) {
      const factor = matrix[position(i, k)] / pivot;
      if (factor === 0) continue;
      const row = position(i, k);
      const eliminationRow = position(k, k);
      for (let j = 1; j <= end - k; ++j) {
        matrix[row + j] -= factor * matrix[eliminationRow + j];
      }
      rhs[i] -= factor * rhs[k];
    }
  }
  for (let i = size - 1; i >= 0; --i) {
    const end = Math.min(size - 1, i + halfBand);
    let value = rhs[i];
    for (let j = i + 1; j <= end; ++j) value -= matrix[position(i, j)] * rhs[j];
    rhs[i] = value / matrix[position(i, i)];
  }
  return rhs;
}

function fanOperatingFlow(lossPerFlow, count) {
  // Intersect the linear pressure loss with the matching piece of the fan curve.
  for (let i = 1; i < fanSpeeds.length; ++i) {
    const upperFlow = fanSpeeds[i] * count;
    if (lossPerFlow * upperFlow < fanPressures[i]) continue;
    const lowerFlow = fanSpeeds[i - 1] * count;
    const slope = (fanPressures[i] - fanPressures[i - 1]) / (upperFlow - lowerFlow);
    return (fanPressures[i - 1] - slope * lowerFlow) / (lossPerFlow - slope);
  }
  throw new Error("无法求出风机工作点。");
}

function saturationPressure(temp) {
  return 610.94 * Math.exp(17.625 * temp / (temp + 243.04));
}

export function solveWinter({params, rows, temp, rh}) {
  if (!Array.isArray(params) || params.length !== 6 || !params.every(Number.isFinite)
      || !Number.isFinite(temp) || temp <= -243.04 || !Number.isFinite(rh)
      || !Array.isArray(rows) || rows.length !== nz
      || rows.some(row => !Array.isArray(row) || row.some(col => !Number.isInteger(col) || col < 1 || col > ny))) {
    throw new TypeError("冬季工况参数有误。");
  }
  const [windowWidth, windowHeight, openingAngle, guideAngle, eave, hood] = params;
  if (windowWidth <= 0 || windowHeight <= 0) throw new RangeError("小窗宽度和高度必须大于零。");

  const active = new Set();
  for (const [row, columns] of rows.entries()) {
    for (const col of columns) active.add(index(nz - 1 - row, col - 1, nx - 1));
  }
  const fanCount = active.size;
  if (!fanCount) throw new RangeError("请开启至少一台风机。");

  const projectedHeight = 7.5 - eave - 0.5 * windowHeight
    - 0.5 * dy * Math.tan(guideAngle * radians) - hood;
  const upperShare = Math.max(0, Math.min(1, (projectedHeight - 2.5 * dz) / dz));
  const clearHeight = Math.max(0.05, windowHeight * Math.sin(openingAngle * radians));
  const openingLoss = 1 + (hood / (windowHeight + clearHeight)) ** 2 + (1 - Math.cos(guideAngle * radians));
  const effectiveArea = 104 * windowWidth * clearHeight * 0.65 / Math.sqrt(openingLoss);
  const density = atmosphere / (287.05 * (temp + 273.15));
  const inletConductance = new Float64Array(size);
  const windowConductance = effectiveArea / (2 * nx) * Math.sqrt(2 / (15 * density));
  for (const y of [0, ny - 1]) {
    for (let x = 0; x < nx; ++x) {
      inletConductance[index(3, y, x)] = windowConductance * upperShare;
      inletConductance[index(2, y, x)] = windowConductance * (1 - upperShare);
    }
  }

  const pressureSystem = pressureMatrix.slice();
  const unitLoad = new Float64Array(size);
  for (const i of active) unitLoad[i] = -1 / fanCount;
  for (let i = 0; i < size; ++i) pressureSystem[position(i, i)] += inletConductance[i];
  const unitPressure = solveBanded(pressureSystem, unitLoad);
  let lossPerFlow = 0;
  for (const i of active) lossPerFlow -= unitPressure[i] / fanCount;
  const flow = fanOperatingFlow(lossPerFlow, fanCount);
  const pressure = unitPressure.map(value => value * flow);
  const transport = mixingMatrix.slice();
  const velocity = Array.from({length: 3}, () => new Float64Array(size));
  const residual = new Float64Array(size);

  for (const {a, b, axis, faceArea, conductance} of edges) {
    const airFlow = conductance * (pressure[a] - pressure[b]);
    const [upwind, downwind] = airFlow >= 0 ? [a, b] : [b, a];
    const rate = Math.abs(airFlow);
    transport[position(upwind, upwind)] += rate;
    transport[position(downwind, upwind)] -= rate;
    const faceVelocity = airFlow / (2 * faceArea);
    velocity[axis][a] += faceVelocity;
    velocity[axis][b] += faceVelocity;
    residual[a] += airFlow;
    residual[b] -= airFlow;
  }

  const vaporPressure = Math.min(Math.max(0, Math.min(100, rh)) / 100
    * saturationPressure(temp), atmosphere * 0.98);
  const inletMoisture = 0.62198 * vaporPressure / Math.max(atmosphere - vaporPressure, 1);
  const airHeatCapacity = density * 1005;
  const wallConductance = new Float64Array(size);
  const heatLoad = new Float64Array(size);
  const moistureLoad = new Float64Array(size);
  let massResidual = 0;
  for (const {i, y, wallArea, bird} of cells) {
    const incoming = -inletConductance[i] * pressure[i];
    const outgoing = active.has(i) ? flow / fanCount : 0;
    transport[position(i, i)] += outgoing;
    wallConductance[i] = 0.65 * wallArea / airHeatCapacity;
    heatLoad[i] = (incoming + wallConductance[i]) * temp + 72000 * bird / airHeatCapacity;
    moistureLoad[i] = incoming * inletMoisture + (12000 * 5 / 3.6e6) * bird / density;
    velocity[2][i] += outgoing / (2 * dy * dz);
    velocity[1][i] += (y === 0 ? incoming : -incoming) / (2 * dx * dz);
    massResidual = Math.max(massResidual, Math.abs(residual[i] - incoming + outgoing));
  }

  if (!(massResidual < 1e-7)) throw new Error("当前工况未通过流量守恒校验。");
  const heatSystem = transport.slice();
  for (let i = 0; i < size; ++i) heatSystem[position(i, i)] += wallConductance[i];
  const temperature = solveBanded(heatSystem, heatLoad);
  const moisture = solveBanded(transport, moistureLoad);
  const fields = Array.from({length: 4}, () => new Array(size));
  for (const [j, {i}] of cells.entries()) {
    fields[0][j] = temperature[i];
    fields[1][j] = 100 * (atmosphere * moisture[i] / (0.62198 + moisture[i]))
      / saturationPressure(temperature[i]);
    fields[2][j] = Math.sqrt(velocity[0][i] ** 2 + velocity[1][i] ** 2 + velocity[2][i] ** 2);
    fields[3][j] = pressure[i];
  }
  if (!fields.every(field => field.every(Number.isFinite))) throw new Error("当前工况包含无效结果。");
  return {fields, shape: [nz, ny, nx], flow, fanPressure: lossPerFlow * flow, effectiveArea, massResidual};
}
