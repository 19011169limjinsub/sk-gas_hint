export interface BoxFootprint {
  id: string;
  kind: 'box';
  x: number;
  z: number;
  w: number;
  d: number;
  h?: number;
  rotY?: number;
}

export interface CircleFootprint {
  id: string;
  kind: 'circle';
  x: number;
  z: number;
  r: number;
}

export type Footprint2D = BoxFootprint | CircleFootprint;

export interface RoadSpec {
  id: string;
  width: number;
  hasMedian: boolean;
  points: [number, number, number][];
}

export const GROUND_Y = 0.38;

/**
 * Yongjam-dong coastal peninsula polygon in world (x, z) coordinates.
 * Note: Three.js Shape uses (x, y) which maps to world (x, z = -y) after rotateX(-PI/2).
 */
export const COAST_WORLD_POLYGON: [number, number][] = [
  [-48, 36],
  [18, 36],
  [19, 15],
  [15.2, 7.2],
  [12.8, 1.5],
  [13.4, -5.2],
  [12.4, -11.4],
  [11.2, -16.0],
  [-10.0, -16.6],
  [-48, -16.6],
];

/**
 * Authoritative Yongjam-ro (용잠로) and Donghae Highway (동해고속화도로) centerlines.
 * Routed strictly through clear industrial corridors with smooth junctions and zero overlap
 * with G-HUB, PDH, KET, GPS, SE tank farm, or utility complexes.
 */
export const YONGJAM_ROAD: RoadSpec = {
  id: 'yongjam-ro',
  width: 0.78,
  hasMedian: false,
  points: [
    [-14.6, GROUND_Y + 0.14, 14.35],
    [-13.3, GROUND_Y + 0.1, 8.6],
    [-12.8, GROUND_Y + 0.1, 1.4],
    [-12.5, GROUND_Y + 0.1, -5.0],
    [-9.6, GROUND_Y + 0.1, -8.4],
    [-3.6, GROUND_Y + 0.1, -8.85],
    [2.15, GROUND_Y + 0.1, -8.35],
    [2.35, GROUND_Y + 0.1, -2.0],
    [2.1, GROUND_Y + 0.1, 2.2],
    [0.25, GROUND_Y + 0.1, 5.75],
    [-0.95, GROUND_Y + 0.1, 9.6],
    [-1.45, GROUND_Y + 0.15, 13.85],
  ],
};

export const DONGHAE_HIGHWAY: RoadSpec = {
  id: 'donghae-highway',
  width: 1.18,
  hasMedian: true,
  points: [
    [-23.5, GROUND_Y + 0.24, 16.0],
    [-14.6, GROUND_Y + 0.24, 14.4],
    [-6.2, GROUND_Y + 0.24, 13.7],
    [2.2, GROUND_Y + 0.3, 14.45],
    [11.6, GROUND_Y + 0.38, 15.5],
    [17.2, GROUND_Y + 0.38, 16.2],
  ],
};

export const ALL_ROADS: RoadSpec[] = [YONGJAM_ROAD, DONGHAE_HIGHWAY];

/** Deterministic pseudo-random hash in [0, 1) */
export function hash2D(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Smooth 2D value noise for organic coastal mountains and hillside ridges */
export function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2D(x: number, y: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * valueNoise2D(x * freq, y * freq);
    freq *= 2.05;
    amp *= 0.48;
  }
  return v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Catmull-Rom 2D sampling so road clearance math matches Three.js CatmullRomCurve3 closely */
function catmullRom1D(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function sampleRoadPolyline2D(road: RoadSpec, samplesPerSeg = 8): [number, number][] {
  const pts = road.points;
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      out.push([
        catmullRom1D(p0[0], p1[0], p2[0], p3[0], t),
        catmullRom1D(p0[2], p1[2], p2[2], p3[2], t),
      ]);
    }
  }
  const last = pts[pts.length - 1];
  out.push([last[0], last[2]]);
  return out;
}

const SAMPLED_ROADS = ALL_ROADS.map((road) => ({
  id: road.id,
  halfWidth: road.width * 0.5,
  poly: sampleRoadPolyline2D(road, 10),
}));

/** Minimum distance from point (px, pz) to segment (ax, az)-(bx, bz) */
export function pointToSegmentDist2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const cx = ax + t * dx;
  const cz = az + t * dz;
  return Math.hypot(px - cx, pz - cz);
}

/**
 * Signed edge clearance from point (x, z) to the nearest road edge.
 * Returns <= 0 when inside the asphalt ribbon, or positive distance outside the curb.
 */
export function distanceToNearestRoadEdge(x: number, z: number): number {
  let minClearance = Infinity;
  for (const r of SAMPLED_ROADS) {
    const poly = r.poly;
    for (let i = 0; i < poly.length - 1; i++) {
      const d = pointToSegmentDist2D(
        x,
        z,
        poly[i][0],
        poly[i][1],
        poly[i + 1][0],
        poly[i + 1][1]
      );
      const clearance = d - r.halfWidth;
      if (clearance < minClearance) minClearance = clearance;
    }
  }
  return minClearance;
}

/** Standard ray-casting point-in-polygon + minimum boundary distance for COAST_WORLD_POLYGON */
export function isPointInsideCoast(x: number, z: number, margin = 0): boolean {
  const poly = COAST_WORLD_POLYGON;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (intersect) inside = !inside;
  }
  if (!inside) return false;
  if (margin <= 0) return true;

  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d = pointToSegmentDist2D(x, z, poly[j][0], poly[j][1], poly[i][0], poly[i][1]);
    if (d < margin) return false;
  }
  return true;
}

/**
 * Analytic continuous coastal mountain & hill heightfield matching Ulsan Yongjam-dong topography:
 *  - Strictly buried below groundY (-0.55..-0.80) across ALL industrial zones, NW coastal terminals,
 *    SE tank farm, ocean, and a guaranteed wide buffer around EVERY road centerline.
 *  - Lush rolling foreground hill strictly inside the clean south-west green pocket (south of G-HUB,
 *    west of Yongjam-ro's southern leg, north of Donghae Highway) and south embankment beyond highway.
 *  - Scenic coastal mountain ridges rising behind the western road & far-west horizon with ZERO
 *    intrusion into any warehouse, tank, or road.
 */
export function sampleHillElevation(x: number, z: number): number {
  // 1. Keep ocean & north-east coastline strictly clear
  if (z < -15.5 || x > 11.4) return -0.8;

  // 2. Keep ALL flat industrial terraces strictly below groundY (guaranteed zero terrain poke-through)
  //    a) North-West coastal petrochemical tank farm & logistics terminal terrace
  const inNwCoastalTerminal = x > -24.2 && x < 12.0 && z > -16.0 && z < -7.4;
  //    b) Central Yongjam-dong industrial core (G-HUB, PDH, KET, GPS, Central-South utility)
  const inCentralIndustrial = x > -13.0 && x < 12.2 && z >= -7.4 && z < 6.0;
  //    c) South-East dense coastal tank farm yard
  const inSeTankYard = x > -0.3 && x < 12.2 && z >= 6.0 && z < 13.7;
  if (inNwCoastalTerminal || inCentralIndustrial || inSeTankYard) return -0.65;

  // 3. Exact road corridor depression: smoothly push terrain strictly below groundY around ALL roads
  const roadEdgeDist = distanceToNearestRoadEdge(x, z);
  if (roadEdgeDist < 1.15) return -0.58;
  const roadFade = smoothstep(1.15, 2.55, roadEdgeDist);

  // 4. Clean hill region masks (strictly outside industrial yards)
  //    a) Foreground velvety rolling hill pocket south of G-HUB (organically rounded contour, clear of roads/G-HUB)
  const edgeWarpX = (fbm2D(x * 0.28 + 2.1, z * 0.28 - 1.4) - 0.5) * 1.6;
  const edgeWarpZ = (fbm2D(x * 0.28 - 3.7, z * 0.28 + 4.2) - 0.5) * 1.4;
  const fgSouth =
    smoothstep(6.2, 8.4, z + edgeWarpZ * 0.45) *
    (1 - smoothstep(11.1, 12.6, z + edgeWarpZ * 0.45)) *
    smoothstep(-12.2, -10.0, x + edgeWarpX * 0.5) *
    (1 - smoothstep(-3.0, -1.5, x + edgeWarpX * 0.5));

  //    b) South embankment hills cleanly south of Donghae highway
  const farSouth = smoothstep(15.6, 18.2, z) * (1 - smoothstep(10.5, 15.0, x));

  //    c) Western forested coastal ridge cleanly west of Yongjam-ro & south of NW logistics terrace
  const westFlank = smoothstep(-14.2, -18.2, x) * smoothstep(-7.2, -2.6, z);

  //    d) Far-West & South-West coastal mountain backdrop silhouettes
  const distantMtn = smoothstep(-24.2, -31.0, x) * smoothstep(-14.5, -5.5, z);
  const distantSouthMtn = smoothstep(19.5, 26.5, z) * (1 - smoothstep(8.0, 16.0, x));

  const fgMask = Math.max(fgSouth, farSouth * 0.92);
  if (
    fgMask <= 0.001 &&
    westFlank <= 0.001 &&
    distantMtn <= 0.001 &&
    distantSouthMtn <= 0.001
  ) {
    return -0.6;
  }

  const macroNoise = fbm2D(x * 0.11 + 3.1, z * 0.11 + 1.7);
  const ridgeNoise = 1 - Math.abs(fbm2D(x * 0.16 - 4.2, z * 0.16 + 5.8) * 2 - 1);
  const microUndulation = fbm2D(x * 0.34 + 11.4, z * 0.34 - 6.3) * 0.22;

  let elev = fgMask * (0.44 + macroNoise * 0.52 + ridgeNoise * 0.28 + microUndulation);
  elev = Math.max(
    elev,
    westFlank * (0.95 + macroNoise * 1.0 + ridgeNoise * 0.58 + microUndulation)
  );
  elev += distantMtn * (1.85 + ridgeNoise * 2.35 + macroNoise * 1.35);
  elev += distantSouthMtn * (1.2 + ridgeNoise * 1.6 + macroNoise * 0.9);

  // Smooth blend down to -0.58 as we approach any road shoulder so hill skirts sink cleanly under landMesh
  return -0.58 + (elev + 0.58) * roadFade;
}

/**
 * Clean non-overlapping layout coordinates for auxiliary Yongjam-dong industrial structures,
 * tanks, warehouses, waterfront strips, breakwaters, and offshore vessels.
 */
export const EXTERNAL_LAYOUT = {
  // NW Logistics Warehouses strictly on the flat NW coastal terrace (north of z = -7.6, zero hill overlap!)
  nwLogisticsWarehouses: [
    { id: 'nw-wh-1', x: -21.4, z: -14.2, w: 3.4, h: 0.82, d: 1.8 },
    { id: 'nw-wh-2', x: -21.4, z: -11.6, w: 3.2, h: 0.78, d: 1.7 },
    { id: 'nw-wh-3', x: -21.0, z: -9.1, w: 2.9, h: 0.72, d: 1.6 },
    { id: 'nw-wh-4', x: -17.4, z: -8.8, w: 2.5, h: 0.64, d: 1.45 },
    { id: 'nw-wh-5', x: -14.1, z: -8.6, w: 2.2, h: 0.6, d: 1.35 },
  ],

  // NW Petrochemical Tank Farm (large domed tanks, r = 0.62) + Firewater Retention Basin
  nwLargeTanks: [
    [-17.4, -14.4],
    [-15.6, -14.4],
    [-13.8, -14.4],
    [-12.0, -14.4],
    [-10.2, -14.3],
    [-8.4, -14.2],
    [-6.6, -14.1],
    [-17.4, -12.3],
    [-15.6, -12.3],
    [-13.8, -12.3],
    [-12.0, -12.3],
    [-17.4, -10.6],
    [-15.6, -10.6],
    [-13.8, -10.6],
    [-8.4, -10.5],
    [-6.6, -10.5],
  ] as [number, number][],

  // Rectangular dark-blue firewater retention basin cleanly nestled inside NW tank farm
  retentionBasin: { id: 'nw-basin', x: -11.0, z: -10.5, w: 2.3, h: 0.24, d: 1.8 },

  // Compact NW Coastal Chemical Terminal & Utility Buildings (east of NW large tanks, west of PDH jetty)
  nwCoastSmallTanks: [
    [-4.8, -14.1],
    [-3.5, -13.9],
    [-4.8, -12.4],
    [-3.5, -12.2],
    [-4.8, -10.6],
    [-3.5, -10.5],
  ] as [number, number][],
  nwCoastBuildings: [
    { id: 'nw-coast-bldg-1', x: -8.4, z: -12.35, w: 2.5, h: 0.68, d: 1.3 },
    { id: 'nw-coast-bldg-2', x: -6.1, z: -12.35, w: 1.45, h: 0.58, d: 1.25 },
  ],
  nwCoastPipeRack: { id: 'nw-coast-rack', x: -10.2, z: -13.3, w: 11.4, h: 0.16, d: 0.24 },

  // Mid-NW Chemical Block cleanly south of Yongjam-ro north curve & north of G-HUB
  nwMidSmallTanks: [
    [-9.8, -6.35],
    [-8.4, -6.35],
    [-7.0, -6.35],
    [-9.8, -4.65],
    [-8.4, -4.65],
    [-7.0, -4.65],
  ] as [number, number][],
  nwMidPipeRack: { id: 'nw-mid-rack', x: -8.4, z: -5.5, w: 3.6, h: 0.16, d: 0.24 },
  nwControlBldg: { id: 'nw-ctrl-bldg', x: -5.35, z: -5.5, w: 1.4, h: 0.66, d: 1.6 },

  // North-East Coastal Buffer Terminal (strictly inside coast & north of KET z = -9.4, east of jetty)
  neBufferSmallTanks: [
    [4.0, -13.55],
    [5.3, -13.55],
    [6.6, -13.55],
    [7.9, -13.55],
    [9.2, -13.55],
    [4.0, -11.15],
    [5.3, -11.15],
    [6.6, -11.15],
    [7.9, -11.15],
    [9.2, -11.15],
  ] as [number, number][],
  nePipeBridge: { id: 'ne-pipe-bridge', x: 6.6, z: -12.35, w: 5.8, h: 0.16, d: 0.24 },
  neCoastalHouse: { id: 'ne-coast-house', x: 10.65, z: -12.1, w: 1.25, h: 0.58, d: 2.0 },

  // Central-South Utility & BITCO-Style Process Complex (cleanly between G-HUB x=-2.15 and Yongjam-ro x=2.1)
  csBuildings: [
    { id: 'cs-plant-main', x: -0.95, z: 1.15, w: 1.7, h: 0.86, d: 2.0 },
    { id: 'cs-pump-house', x: -0.95, z: 3.55, w: 1.45, h: 0.62, d: 1.35 },
    { id: 'cs-fin-fan', x: 0.55, z: 2.45, w: 1.1, h: 0.52, d: 1.65 },
  ],
  csColumns: [
    { id: 'cs-col-1', x: 0.45, z: 0.5, r: 0.22, h: 2.1 },
    { id: 'cs-col-2', x: 0.95, z: 0.85, r: 0.18, h: 1.7 },
    { id: 'cs-col-3', x: -0.15, z: 4.5, r: 0.24, h: 1.5 },
  ],

  // Mid-East Substation & Switchyard cleanly between Yongjam-ro (x <= 2.4) and GPS (x >= 4.7), south of KET (z >= 1.5)
  midSubstations: [
    { id: 'mid-sub-1', x: 3.55, z: 2.3, w: 1.35, h: 0.68, d: 1.2 },
    { id: 'mid-sub-2', x: 3.55, z: 4.6, w: 1.4, h: 0.82, d: 1.3 },
  ],
  midTransformers: [
    { id: 'mid-xf-1', x: 3.0, z: 3.45, w: 0.4, h: 0.46, d: 0.4 },
    { id: 'mid-xf-2', x: 3.55, z: 3.45, w: 0.4, h: 0.46, d: 0.4 },
    { id: 'mid-xf-3', x: 4.1, z: 3.45, w: 0.4, h: 0.46, d: 0.4 },
  ],

  // East Waterfront Quay Utility Strip (strictly inside coast & east of KET/GPS/SE boundaries)
  eastQuaySheds: [
    { id: 'eq-shed-1', x: 11.95, z: -3.8, w: 0.95, h: 0.56, d: 2.0 },
    { id: 'eq-shed-2', x: 11.85, z: -0.8, w: 0.95, h: 0.6, d: 1.8 },
    { id: 'eq-shed-3', x: 11.65, z: 2.4, w: 1.05, h: 0.58, d: 1.8 },
    { id: 'eq-shed-4', x: 12.25, z: 5.6, w: 1.1, h: 0.54, d: 1.8 },
    { id: 'eq-shed-5', x: 12.6, z: 9.2, w: 1.15, h: 0.52, d: 2.1 },
  ],

  // Offshore Breakwaters (strictly in open ocean north of z = -16.6!)
  breakwaters: [
    { id: 'bw-west-1', x: -14.8, z: -19.2, w: 11.2, h: 0.42, d: 0.72, rotY: 0.16 },
    { id: 'bw-west-2', x: -6.4, z: -18.5, w: 7.4, h: 0.42, d: 0.68, rotY: -0.14 },
  ],

  // Offshore LPG/LNG Logistics Tanker Ships (ALL 5 strictly in open ocean!)
  ships: [
    { id: 'ship-nw-1', x: -16.4, z: -21.8, rotY: -0.18, len: 3.0, isLng: false, phase: 0.4 },
    { id: 'ship-nw-2', x: -9.8, z: -21.0, rotY: -0.12, len: 3.4, isLng: false, phase: 0.0 },
    { id: 'ship-n-3', x: 2.4, z: -22.4, rotY: 0.06, len: 3.0, isLng: true, phase: 1.3 },
    { id: 'ship-ne-4', x: 14.4, z: -19.8, rotY: 0.16, len: 3.2, isLng: false, phase: 2.4 },
    { id: 'ship-e-5', x: 17.2, z: -9.8, rotY: 0.24, len: 3.5, isLng: true, phase: 3.7 },
  ],
};

/**
 * Collects all onshore industrial footprints for automated spatial collision & clearance tests.
 */
export function getAllOnshoreFootprints(): Footprint2D[] {
  const list: Footprint2D[] = [];

  for (const w of EXTERNAL_LAYOUT.nwLogisticsWarehouses) {
    list.push({ id: w.id, kind: 'box', x: w.x, z: w.z, w: w.w, d: w.d });
  }
  EXTERNAL_LAYOUT.nwLargeTanks.forEach(([x, z], idx) => {
    list.push({ id: `nw-lg-tank-${idx}`, kind: 'circle', x, z, r: 0.62 });
  });
  list.push({
    id: EXTERNAL_LAYOUT.retentionBasin.id,
    kind: 'box',
    x: EXTERNAL_LAYOUT.retentionBasin.x,
    z: EXTERNAL_LAYOUT.retentionBasin.z,
    w: EXTERNAL_LAYOUT.retentionBasin.w,
    d: EXTERNAL_LAYOUT.retentionBasin.d,
  });
  EXTERNAL_LAYOUT.nwCoastSmallTanks.forEach(([x, z], idx) => {
    list.push({ id: `nw-coast-tank-${idx}`, kind: 'circle', x, z, r: 0.42 });
  });
  for (const b of EXTERNAL_LAYOUT.nwCoastBuildings) {
    list.push({ id: b.id, kind: 'box', x: b.x, z: b.z, w: b.w, d: b.d });
  }
  list.push({
    id: EXTERNAL_LAYOUT.nwCoastPipeRack.id,
    kind: 'box',
    x: EXTERNAL_LAYOUT.nwCoastPipeRack.x,
    z: EXTERNAL_LAYOUT.nwCoastPipeRack.z,
    w: EXTERNAL_LAYOUT.nwCoastPipeRack.w,
    d: EXTERNAL_LAYOUT.nwCoastPipeRack.d,
  });

  EXTERNAL_LAYOUT.nwMidSmallTanks.forEach(([x, z], idx) => {
    list.push({ id: `nw-mid-tank-${idx}`, kind: 'circle', x, z, r: 0.42 });
  });
  list.push({
    id: EXTERNAL_LAYOUT.nwMidPipeRack.id,
    kind: 'box',
    x: EXTERNAL_LAYOUT.nwMidPipeRack.x,
    z: EXTERNAL_LAYOUT.nwMidPipeRack.z,
    w: EXTERNAL_LAYOUT.nwMidPipeRack.w,
    d: EXTERNAL_LAYOUT.nwMidPipeRack.d,
  });
  list.push({
    id: EXTERNAL_LAYOUT.nwControlBldg.id,
    kind: 'box',
    x: EXTERNAL_LAYOUT.nwControlBldg.x,
    z: EXTERNAL_LAYOUT.nwControlBldg.z,
    w: EXTERNAL_LAYOUT.nwControlBldg.w,
    d: EXTERNAL_LAYOUT.nwControlBldg.d,
  });

  EXTERNAL_LAYOUT.neBufferSmallTanks.forEach(([x, z], idx) => {
    list.push({ id: `ne-buf-tank-${idx}`, kind: 'circle', x, z, r: 0.42 });
  });
  list.push({
    id: EXTERNAL_LAYOUT.nePipeBridge.id,
    kind: 'box',
    x: EXTERNAL_LAYOUT.nePipeBridge.x,
    z: EXTERNAL_LAYOUT.nePipeBridge.z,
    w: EXTERNAL_LAYOUT.nePipeBridge.w,
    d: EXTERNAL_LAYOUT.nePipeBridge.d,
  });
  list.push({
    id: EXTERNAL_LAYOUT.neCoastalHouse.id,
    kind: 'box',
    x: EXTERNAL_LAYOUT.neCoastalHouse.x,
    z: EXTERNAL_LAYOUT.neCoastalHouse.z,
    w: EXTERNAL_LAYOUT.neCoastalHouse.w,
    d: EXTERNAL_LAYOUT.neCoastalHouse.d,
  });

  for (const b of EXTERNAL_LAYOUT.csBuildings) {
    list.push({ id: b.id, kind: 'box', x: b.x, z: b.z, w: b.w, d: b.d });
  }
  for (const c of EXTERNAL_LAYOUT.csColumns) {
    list.push({ id: c.id, kind: 'circle', x: c.x, z: c.z, r: c.r });
  }
  for (const s of EXTERNAL_LAYOUT.midSubstations) {
    list.push({ id: s.id, kind: 'box', x: s.x, z: s.z, w: s.w, d: s.d });
  }
  for (const t of EXTERNAL_LAYOUT.midTransformers) {
    list.push({ id: t.id, kind: 'box', x: t.x, z: t.z, w: t.w, d: t.d });
  }
  for (const e of EXTERNAL_LAYOUT.eastQuaySheds) {
    list.push({ id: e.id, kind: 'box', x: e.x, z: e.z, w: e.w, d: e.d });
  }

  return list;
}
