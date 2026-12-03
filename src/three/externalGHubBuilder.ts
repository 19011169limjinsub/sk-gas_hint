import * as THREE from 'three';
import {
  OutlineRig,
  applyArchitecturalOutlines,
  createArchitecturalOutlineRig,
} from './architecturalOutline';
import {
  COAST_WORLD_POLYGON,
  DONGHAE_HIGHWAY,
  EXTERNAL_LAYOUT,
  GROUND_Y,
  YONGJAM_ROAD,
  distanceToNearestRoadEdge,
  fbm2D,
  hash2D,
  sampleHillElevation,
} from './externalLayoutGeometry';

export type ExternalZoneId = 'G-HUB' | 'PDH' | 'KET' | 'GPS';
export type ExternalViewStyle = 'terrain' | 'studio';

export interface EnergyPulseRef {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  t: number;
  speedMult: number;
}

export interface ZoneCameraPreset {
  id: ExternalZoneId;
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

export interface ExternalSceneRefs {
  waterMesh: THREE.Mesh;
  waterMat: THREE.MeshStandardMaterial;
  landMat: THREE.MeshStandardMaterial;
  quayMat: THREE.MeshStandardMaterial;
  hillMat: THREE.MeshStandardMaterial;
  ghubPadMat: THREE.MeshStandardMaterial;
  treeCrownMat: THREE.MeshStandardMaterial;
  treeTrunkMat: THREE.MeshStandardMaterial;
  roadMat: THREE.MeshStandardMaterial;
  tankWhiteMat: THREE.MeshStandardMaterial;
  metalTowerMat: THREE.MeshStandardMaterial;
  buildingMat: THREE.MeshStandardMaterial;
  ghubBoundaryMat: THREE.MeshStandardMaterial;
  cyanBoundaryMat: THREE.MeshStandardMaterial;
  pipelineMat: THREE.MeshStandardMaterial;
  energyPulseMat: THREE.MeshStandardMaterial;
  flareFlameMesh: THREE.Mesh;
  flareFlameMat: THREE.MeshStandardMaterial;
  flareLight: THREE.PointLight;
  energyPulses: EnergyPulseRef[];
  ships: { group: THREE.Group; baseY: number; phase: number }[];
  steamPuffs: { mesh: THREE.Mesh; baseY: number; phase: number }[];
  zoneGroups: Record<ExternalZoneId, THREE.Group>;
  zoneAnchors: { id: ExternalZoneId; label: string; worldPos: THREE.Vector3 }[];
  selectables: THREE.Object3D[];
  canopyInst: THREE.InstancedMesh;
  outlineRig: OutlineRig;
  terrainTextures: {
    water: THREE.CanvasTexture;
    land: THREE.CanvasTexture;
    hill: THREE.CanvasTexture;
    ghubYard: THREE.CanvasTexture;
  };
}

export const OVERVIEW_CAMERA = {
  pos: new THREE.Vector3(-19.2, 17.6, 23.6),
  target: new THREE.Vector3(0.4, 0.3, -1.2),
};

export const ZONE_CAMERA_PRESETS: Record<ExternalZoneId, ZoneCameraPreset> = {
  'G-HUB': {
    id: 'G-HUB',
    pos: new THREE.Vector3(-13.8, 10.2, 11.2),
    target: new THREE.Vector3(-6.2, 0.9, 1.4),
  },
  PDH: {
    id: 'PDH',
    pos: new THREE.Vector3(-8.2, 11.2, 5.8),
    target: new THREE.Vector3(-0.6, 2.0, -4.4),
  },
  KET: {
    id: 'KET',
    pos: new THREE.Vector3(-1.4, 11.8, 7.2),
    target: new THREE.Vector3(6.2, 1.0, -3.2),
  },
  GPS: {
    id: 'GPS',
    pos: new THREE.Vector3(0.6, 10.2, 12.8),
    target: new THREE.Vector3(7.5, 1.2, 3.6),
  },
};

function tagZone(obj: THREE.Object3D, zoneId: ExternalZoneId) {
  obj.userData.zoneId = zoneId;
  obj.traverse((child) => {
    child.userData.zoneId = zoneId;
  });
}

// Terrain heightfield, road clearance, and hash/fBm helpers are imported from ./externalLayoutGeometry

/**
 * Procedural coastal ocean texture with Ulsan Bay turquoise-navy depth gradient & sunlit ripples
 */
function createOceanTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createRadialGradient(480, 560, 80, 512, 420, 740);
  grad.addColorStop(0, '#36879F');
  grad.addColorStop(0.32, '#2B7792');
  grad.addColorStop(0.68, '#1F5F7C');
  grad.addColorStop(1, '#174963');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 1800; i++) {
    const x = (i * 137) % 1024;
    const y = (i * 251) % 1024;
    const w = 10 + (i % 24);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(204, 240, 255, 0.068)' : 'rgba(10, 38, 56, 0.075)';
    ctx.fillRect(x, y, w, 1.5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-resolution weathered satellite industrial yard texture (Images 6 & 7: dark/warm concrete,
 * gravel lots, service alleys, subtle oil/weathering patches & drainage lines)
 */
function createIndustrialLandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#9E9A90';
  ctx.fillRect(0, 0, 1024, 1024);

  const patches = ['#8F8C83', '#ACA89E', '#838078', '#B5B0A5', '#7B7C76', '#959186'];
  for (let i = 0; i < 2200; i++) {
    const x = (i * 157 + Math.floor(i / 23) * 31) % 1024;
    const y = (i * 271 + Math.floor(i / 17) * 43) % 1024;
    const w = 12 + (i % 44);
    const h = 10 + ((i * 7) % 36);
    ctx.fillStyle = patches[i % patches.length];
    ctx.globalAlpha = 0.24;
    ctx.fillRect(x, y, w, h);
  }

  // Subtle industrial tarmac service strips & concrete expansion slabs
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  for (let p = 0; p < 1024; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(1024, p);
    ctx.stroke();
  }

  // Fine mineral gravel grain
  ctx.globalAlpha = 0.18;
  for (let i = 0; i < 3500; i++) {
    const x = (i * 313) % 1024;
    const y = (i * 577) % 1024;
    ctx.fillStyle = i % 2 === 0 ? '#5C5A54' : '#CBC7BE';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.14, 0.14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Warm weathered earth/gravel compound texture for G-HUB spherical LPG yard (Image 7)
 */
function createGHubYardTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#9D9388';
  ctx.fillRect(0, 0, 512, 512);

  const tones = ['#8D8377', '#ACA297', '#7F776D', '#B6ACA1', '#948B80'];
  for (let i = 0; i < 1200; i++) {
    const x = (i * 113) % 512;
    const y = (i * 227) % 512;
    const r = 6 + (i % 18);
    ctx.fillStyle = tones[i % tones.length];
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Concrete access bay strips & gravel drainage lines
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#5B534A';
  ctx.lineWidth = 2;
  for (let g = 64; g < 512; g += 96) {
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Rich aerial satellite hillside forest, sunlit mossy clearings & dirt trail texture (Image 5)
 */
function createSculptedHillTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d')!;

  // Base deep Korean coastal forest woodland green
  ctx.fillStyle = '#1E4420';
  ctx.fillRect(0, 0, 1024, 1024);

  // Broad sunlit mossy meadows and deep ravine shadows
  for (let i = 0; i < 240; i++) {
    const x = hash2D(i * 1.3, 4.7) * 1024;
    const y = hash2D(i * 2.1, 9.2) * 1024;
    const rad = 28 + hash2D(i, 12.1) * 72;
    const meadow = i % 3 === 0;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, rad);
    if (meadow) {
      grad.addColorStop(0, 'rgba(84, 134, 58, 0.44)');
      grad.addColorStop(0.65, 'rgba(54, 98, 42, 0.22)');
      grad.addColorStop(1, 'rgba(30, 68, 32, 0)');
    } else {
      grad.addColorStop(0, 'rgba(13, 36, 17, 0.55)');
      grad.addColorStop(1, 'rgba(30, 68, 32, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dense dappled aerial tree-crown texture clusters (matching Image 5's lush foliage granularity)
  const crownTones = [
    '#153418',
    '#1D4320',
    '#275427',
    '#34672F',
    '#437836',
    '#102813',
    '#4E833C',
  ];
  for (let i = 0; i < 6500; i++) {
    const x = hash2D(i * 3.7, 1.9) * 1024;
    const y = hash2D(i * 5.3, 8.1) * 1024;
    const rad = 3.5 + hash2D(i, 2.3) * 10.5;
    ctx.fillStyle = crownTones[i % crownTones.length];
    ctx.globalAlpha = 0.52;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle sunlit sandy-brown mountain footpath & earth clearing patch (signature detail of Image 5!)
  ctx.globalAlpha = 0.68;
  ctx.strokeStyle = '#9C8D70';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(290, 260);
  ctx.bezierCurveTo(220, 410, 240, 560, 380, 690);
  ctx.bezierCurveTo(460, 760, 540, 820, 610, 880);
  ctx.stroke();

  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = '#C2B394';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Small rocky/earth clearings along hillside
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#A89A7E';
  ctx.beginPath();
  ctx.ellipse(245, 720, 26, 15, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 2.4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a smooth, rounded multi-lobe broadleaf foliage cluster BufferGeometry
 * so aerial hillside forest looks velvety and organic (no jagged low-poly crystal facets, Image 5).
 */
function createOrganicBroadleafCrownGeo(): THREE.BufferGeometry {
  const puffs: [number, number, number, number][] = [
    [0, 0.16, 0, 0.34],
    [-0.18, 0.11, 0.14, 0.24],
    [0.19, 0.12, -0.1, 0.23],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  for (const [ox, oy, oz, rad] of puffs) {
    const sph = new THREE.SphereGeometry(rad, 7, 5);
    const posAttr = sph.attributes.position;
    const normAttr = sph.attributes.normal;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const bump = 0.92 + 0.16 * hash2D(vx * 6.5 + ox, vz * 7.8 + oz);
      positions.push(vx * bump + ox, vy * bump * 0.68 + oy, vz * bump + oz);
      normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
    }
    if (sph.index) {
      for (let i = 0; i < sph.index.count; i++) {
        indices.push(sph.index.getX(i) + vOffset);
      }
    } else {
      for (let i = 0; i < posAttr.count; i++) {
        indices.push(i + vOffset);
      }
    }
    vOffset += posAttr.count;
    sph.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  return merged;
}

function buildGlowingPolygonLoop(
  points: [number, number][],
  y: number,
  radius: number,
  mat: THREE.Material
): THREE.Mesh {
  const vecs = points.map(([x, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs, true, 'catmullrom', 0.04);
  const geo = new THREE.TubeGeometry(curve, points.length * 14, radius, 8, true);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noOutline = true;
  return mesh;
}

/**
 * Realistic scaled ocean-going LPG/LNG carrier ship with sleek hull, deck manifold, bridge, and sea wake
 */
function buildRealisticTankerShip(length: number, isLng: boolean): THREE.Group {
  const ship = new THREE.Group();
  const beam = length * 0.18;

  const lowerHullMat = new THREE.MeshStandardMaterial({
    color: 0x8f2424,
    roughness: 0.72,
    metalness: 0.15,
  });
  const upperHullMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.52,
    metalness: 0.32,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x3b6e5c,
    roughness: 0.78,
  });
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.35,
    metalness: 0.1,
  });

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-length * 0.48, -beam * 0.44);
  hullShape.lineTo(length * 0.28, -beam * 0.5);
  hullShape.quadraticCurveTo(length * 0.46, -beam * 0.32, length * 0.54, 0);
  hullShape.quadraticCurveTo(length * 0.46, beam * 0.32, length * 0.28, beam * 0.5);
  hullShape.lineTo(-length * 0.48, beam * 0.44);
  hullShape.quadraticCurveTo(-length * 0.53, 0, -length * 0.48, -beam * 0.44);

  const lowerGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.16, bevelEnabled: false });
  lowerGeo.rotateX(-Math.PI / 2);
  const lowerHull = new THREE.Mesh(lowerGeo, lowerHullMat);
  lowerHull.position.y = -0.02;

  const upperGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  upperGeo.rotateX(-Math.PI / 2);
  const upperHull = new THREE.Mesh(upperGeo, upperHullMat);
  upperHull.position.y = 0.14;
  upperHull.castShadow = true;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(length * 0.74, 0.04, beam * 0.82), deckMat);
  deck.position.set(-length * 0.04, 0.37, 0);

  const bridge = new THREE.Mesh(new THREE.BoxGeometry(length * 0.13, 0.48, beam * 0.78), whiteMat);
  bridge.position.set(-length * 0.35, 0.62, 0);
  bridge.castShadow = true;
  const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(length * 0.06, 0.12, beam * 1.05), whiteMat);
  bridgeWing.position.set(-length * 0.32, 0.76, 0);
  const funnel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.085, 0.28, 10),
    new THREE.MeshStandardMaterial({ color: 0xe01e48, roughness: 0.45 })
  );
  funnel.position.set(-length * 0.38, 0.96, 0);

  const wakeGeo = new THREE.RingGeometry(beam * 0.48, beam * 0.75, 24);
  wakeGeo.rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(
    wakeGeo,
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    })
  );
  wake.userData.noOutline = true;
  wake.scale.set((length / beam) * 0.9, 1, 1);
  wake.position.set(-length * 0.08, 0.01, 0);

  ship.add(lowerHull, upperHull, deck, bridge, bridgeWing, funnel, wake);

  if (isLng) {
    const domeGeo = new THREE.SphereGeometry(beam * 0.36, 14, 10);
    for (let i = 0; i < 4; i++) {
      const dome = new THREE.Mesh(domeGeo, whiteMat);
      dome.position.set(-length * 0.15 + i * (length * 0.155), 0.44, 0);
      dome.castShadow = true;
      ship.add(dome);
    }
  } else {
    const tankGeo = new THREE.BoxGeometry(length * 0.14, 0.18, beam * 0.62);
    for (let i = 0; i < 3; i++) {
      const tk = new THREE.Mesh(tankGeo, whiteMat);
      tk.position.set(-length * 0.12 + i * (length * 0.18), 0.46, 0);
      ship.add(tk);
    }
    const pipeRun = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, length * 0.62, 6),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 })
    );
    pipeRun.rotation.z = Math.PI / 2;
    pipeRun.position.set(length * 0.03, 0.56, 0);
    ship.add(pipeRun);
  }

  return ship;
}

export function buildExternalGHubScene(scene: THREE.Scene): ExternalSceneRefs {
  const waterTex = createOceanTexture();
  const landTex = createIndustrialLandTexture();
  const hillTex = createSculptedHillTexture();
  const ghubYardTex = createGHubYardTexture();

  // Shared Architectural Outline Rig for crisp industrial models (natural terrain/trees/ocean opt-out)
  const outlineRig = createArchitecturalOutlineRig({
    edgeColor: 0x1e293b,
    edgeOpacity: 0.55,
    hullThickness: 0.016,
    edgeThresholdDeg: 26,
    includeCurvedHull: true,
  });

  // Shared themeable materials (mutated in-place for [지형 3D] vs [스튜디오])
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: waterTex,
    roughness: 0.22,
    metalness: 0.28,
  });
  const landMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: landTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const ghubPadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ghubYardTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const quayMat = new THREE.MeshStandardMaterial({
    color: 0x9599a0,
    roughness: 0.82,
    metalness: 0.06,
  });
  const bundWallMat = new THREE.MeshStandardMaterial({
    color: 0x74787e,
    roughness: 0.85,
    metalness: 0.08,
  });
  const hillMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hillTex,
    vertexColors: true,
    roughness: 0.95,
    metalness: 0.0,
  });
  const treeCrownMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.94,
    metalness: 0.0,
  });
  const treeTrunkMat = new THREE.MeshStandardMaterial({
    color: 0x463226,
    roughness: 0.95,
  });
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x3f4854,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const tankWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf4f6f9,
    roughness: 0.34,
    metalness: 0.2,
  });
  const metalTowerMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.28,
    metalness: 0.68,
  });
  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.5,
    metalness: 0.54,
  });
  const buildingMat = new THREE.MeshStandardMaterial({
    color: 0xd8dfe8,
    roughness: 0.56,
    metalness: 0.16,
  });

  // Glowing Zone Boundary & Energy Pipeline Materials (Dual-layer neon match to Images 6 & 7)
  const ghubBoundaryMat = new THREE.MeshStandardMaterial({
    color: 0xfdba74,
    emissive: new THREE.Color(0xf97316),
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });
  const ghubHaloMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const cyanBoundaryMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: new THREE.Color(0x06b6d4),
    emissiveIntensity: 1.35,
    roughness: 0.22,
  });
  const cyanHaloMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  const pipelineMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: new THREE.Color(0xea580c),
    emissiveIntensity: 0.72,
    roughness: 0.3,
    metalness: 0.42,
  });
  const energyPulseMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xfacc15),
    emissiveIntensity: 2.2,
    roughness: 0.15,
  });

  // 1. ULSAN BAY OCEAN (Full realistic coastal water plane)
  const waterGeo = new THREE.PlaneGeometry(240, 240, 24, 24);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = -0.18;
  waterMesh.receiveShadow = true;
  waterMesh.userData.noOutline = true;
  scene.add(waterMesh);

  // 2. ULSAN NAM-GU YONGJAM-DONG COASTAL PENINSULA (derived from authoritative COAST_WORLD_POLYGON)
  const coastShape = new THREE.Shape();
  COAST_WORLD_POLYGON.forEach(([wx, wz], idx) => {
    // rotateX(-PI/2) maps Shape (x, y) -> world (x, z = -y)
    if (idx === 0) coastShape.moveTo(wx, -wz);
    else coastShape.lineTo(wx, -wz);
  });
  coastShape.closePath();

  const landGeo = new THREE.ExtrudeGeometry(coastShape, {
    depth: 0.52,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.18,
    bevelSegments: 2,
  });
  landGeo.rotateX(-Math.PI / 2);
  const landMesh = new THREE.Mesh(landGeo, [landMat, quayMat]);
  landMesh.position.y = -0.22;
  landMesh.receiveShadow = true;
  landMesh.userData.noOutline = true;
  scene.add(landMesh);

  const groundY = GROUND_Y;

  // Weathered industrial terrace pads & retaining embankments
  const addPad = (
    x: number,
    z: number,
    w: number,
    d: number,
    rotY = 0,
    mat: THREE.Material = quayMat
  ) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), mat);
    pad.position.set(x, groundY + 0.015, z);
    pad.rotation.y = rotY;
    pad.receiveShadow = true;
    pad.userData.noOutline = true;
    scene.add(pad);
  };
  addPad(-6.7, 1.0, 11.0, 9.0, 0.02, ghubPadMat); // Warm earth/concrete G-HUB compound
  addPad(-0.6, -4.6, 6.2, 6.0, -0.02, quayMat); // PDH concrete process apron
  addPad(6.8, -3.5, 8.2, 9.6, 0.06, quayMat); // KET coastal pad
  addPad(7.6, 3.9, 6.2, 5.4, 0.04, quayMat); // GPS pad
  addPad(6.0, 9.7, 10.2, 7.2, -0.1, landMat); // SE coastal tank yard pad

  // =========================================================================
  // 3. CONTINUOUS SCULPTED COASTAL MOUNTAINS & LUSH FOREGROUND HILLS (High-Res Road-Carved Grid)
  // =========================================================================
  const terrainW = 76;
  const terrainD = 64;
  const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, 128, 108);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cValley = new THREE.Color(0x6b7c68);
  const cMidSlope = new THREE.Color(0xb8c8b0);
  const cRidge = new THREE.Color(0xdce6d4);
  const cTmp = new THREE.Color();

  const terrainCenterX = -14.0;
  const terrainCenterZ = 8.0;

  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) + terrainCenterX;
    const wz = posAttr.getZ(i) + terrainCenterZ;
    const elev = sampleHillElevation(wx, wz);
    posAttr.setY(i, groundY + elev);

    // Subtle elevation + fBm ambient occlusion tinting for realistic aerial mountain depth
    const hNorm = Math.max(0, Math.min(1, elev / 5.2));
    if (hNorm < 0.45) {
      cTmp.copy(cValley).lerp(cMidSlope, hNorm / 0.45);
    } else {
      cTmp.copy(cMidSlope).lerp(cRidge, (hNorm - 0.45) / 0.55);
    }
    const shadeVar = 0.88 + fbm2D(wx * 0.22 + 2.5, wz * 0.22 - 3.1) * 0.24;
    colors[i * 3] = Math.min(1, cTmp.r * shadeVar);
    colors[i * 3 + 1] = Math.min(1, cTmp.g * shadeVar);
    colors[i * 3 + 2] = Math.min(1, cTmp.b * shadeVar);
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const sculptedHillMesh = new THREE.Mesh(terrainGeo, hillMat);
  sculptedHillMesh.position.set(terrainCenterX, 0, terrainCenterZ);
  sculptedHillMesh.receiveShadow = true;
  sculptedHillMesh.castShadow = true;
  sculptedHillMesh.userData.noOutline = true;
  scene.add(sculptedHillMesh);

  // Dense Fine-Grained Organic Broadleaf Forest Canopy (~620 soft low-profile clusters hugging slopes, Image 5!)
  const maxTrees = 620;
  const canopyGeo = createOrganicBroadleafCrownGeo();
  const trunkGeo = new THREE.CylinderGeometry(0.025, 0.04, 0.16, 5);
  const canopyInst = new THREE.InstancedMesh(canopyGeo, treeCrownMat, maxTrees);
  const trunkInst = new THREE.InstancedMesh(trunkGeo, treeTrunkMat, maxTrees);
  canopyInst.castShadow = true;
  canopyInst.receiveShadow = true;
  canopyInst.userData.noOutline = true;
  trunkInst.userData.noOutline = true;

  const foliagePalette = [
    new THREE.Color(0x143318),
    new THREE.Color(0x1d4320),
    new THREE.Color(0x275427),
    new THREE.Color(0x33652e),
    new THREE.Color(0x3f7434),
    new THREE.Color(0x102914),
  ];

  const dummy = new THREE.Object3D();
  let tIdx = 0;
  for (let i = 0; i < 4200 && tIdx < maxTrees; i++) {
    const r1 = hash2D(i * 1.13, 3.71);
    const r2 = hash2D(i * 2.47, 9.13);
    const r3 = hash2D(i * 4.19, 15.3);

    // Sample across the foreground velvety hills, western ridges & far mountain flank
    const tx = -34 + r1 * 46;
    const tz = -10 + r2 * 34;
    const elev = sampleHillElevation(tx, tz);
    // Strict elevation + exact road-corridor exclusion so NO tree ever touches a road, yard, or building
    if (elev < 0.28) continue;
    if (distanceToNearestRoadEdge(tx, tz) < 1.2) continue;

    // Preserve a natural sunlit grassy clearing + curved dirt footpath in foreground hill
    const distTrail = Math.hypot((tx + 6.8) * 0.85, (tz - 9.2) * 1.1);
    if (distTrail < 1.45 && r3 > 0.18) continue;

    // Fine-grained aerial canopy scale (tightly hugging slopes rather than oversized blobs)
    const isDistant = tx < -18 || tz > 16;
    const sc = isDistant ? 0.54 + r3 * 0.48 : 0.32 + r3 * 0.3;

    dummy.position.set(tx, groundY + elev - 0.02, tz);
    dummy.scale.set(sc * 0.85, sc * 0.75, sc * 0.85);
    dummy.rotation.set(0, r1 * Math.PI * 2, 0);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx, dummy.matrix);

    dummy.position.set(tx, groundY + elev + 0.03 * sc, tz);
    dummy.scale.set(sc * 1.18, sc * 0.62, sc * 1.14);
    dummy.rotation.set((r2 - 0.5) * 0.18, r1 * Math.PI * 2, (r3 - 0.5) * 0.18);
    dummy.updateMatrix();
    canopyInst.setMatrixAt(tIdx, dummy.matrix);
    canopyInst.setColorAt(tIdx, foliagePalette[i % foliagePalette.length]);
    tIdx++;
  }
  trunkInst.count = tIdx;
  canopyInst.count = tIdx;
  trunkInst.instanceMatrix.needsUpdate = true;
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  scene.add(trunkInst, canopyInst);

  // 4. SLEEK REALISTIC MULTI-LANE YONGJAM-RO (용잠로) & FOREGROUND INTERCHANGE + DONGHAE BRIDGE
  const buildRoadStrip = (pts: [number, number, number][], width: number, hasMedian = false) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
    const segments = 76;
    const ribbonGeo = new THREE.BufferGeometry();
    const positions: number[] = [];
    const indices: number[] = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3().crossVectors(up, tan).normalize().multiplyScalar(width / 2);
      positions.push(p.x - side.x, p.y, p.z - side.z);
      positions.push(p.x + side.x, p.y, p.z + side.z);
      if (i < segments) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }
    ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    ribbonGeo.setIndex(indices);
    ribbonGeo.computeVertexNormals();
    const roadMesh = new THREE.Mesh(ribbonGeo, roadMat);
    roadMesh.receiveShadow = true;
    roadMesh.userData.noOutline = true;
    scene.add(roadMesh);

    const markMat = new THREE.MeshBasicMaterial({ color: hasMedian ? 0xfde047 : 0xe2e8f0 });
    const markGeo = new THREE.BoxGeometry(0.055, 0.015, 0.42);
    for (let i = 1; i < 44; i += 2) {
      const t = i / 44;
      const p = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const mark = new THREE.Mesh(markGeo, markMat);
      mark.position.set(p.x, p.y + 0.02, p.z);
      mark.rotation.y = Math.atan2(tan.x, tan.z);
      mark.userData.noOutline = true;
      scene.add(mark);
    }
    return curve;
  };

  buildRoadStrip(YONGJAM_ROAD.points, YONGJAM_ROAD.width, YONGJAM_ROAD.hasMedian);
  const highwayCurve = buildRoadStrip(
    DONGHAE_HIGHWAY.points,
    DONGHAE_HIGHWAY.width,
    DONGHAE_HIGHWAY.hasMedian
  );

  // Spline-aligned Donghae Bridge (동해교): underside concrete deck + twin side parapets + piers
  // Sampled directly from highwayCurve so it NEVER crosses, clips, or z-fights the asphalt surface
  const bridgeRailMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
  const bridgeStartT = 0.64;
  const bridgeEndT = 0.88;
  const bridgeSteps = 16;
  const railOffset = DONGHAE_HIGHWAY.width * 0.5 + 0.07;
  const upVec = new THREE.Vector3(0, 1, 0);
  const leftRailPts: THREE.Vector3[] = [];
  const rightRailPts: THREE.Vector3[] = [];
  const deckPts: THREE.Vector3[] = [];

  for (let i = 0; i <= bridgeSteps; i++) {
    const t = bridgeStartT + ((bridgeEndT - bridgeStartT) * i) / bridgeSteps;
    const p = highwayCurve.getPointAt(t);
    const tan = highwayCurve.getTangentAt(t).normalize();
    const side = new THREE.Vector3().crossVectors(upVec, tan).normalize();
    deckPts.push(new THREE.Vector3(p.x, p.y - 0.11, p.z));
    leftRailPts.push(new THREE.Vector3(p.x - side.x * railOffset, p.y + 0.09, p.z - side.z * railOffset));
    rightRailPts.push(new THREE.Vector3(p.x + side.x * railOffset, p.y + 0.09, p.z + side.z * railOffset));
  }
  const leftRailCurve = new THREE.CatmullRomCurve3(leftRailPts);
  const rightRailCurve = new THREE.CatmullRomCurve3(rightRailPts);
  const deckGirderCurve = new THREE.CatmullRomCurve3(deckPts);
  const leftRail = new THREE.Mesh(new THREE.TubeGeometry(leftRailCurve, 24, 0.06, 6, false), bridgeRailMat);
  const rightRail = new THREE.Mesh(new THREE.TubeGeometry(rightRailCurve, 24, 0.06, 6, false), bridgeRailMat);
  const deckGirder = new THREE.Mesh(new THREE.TubeGeometry(deckGirderCurve, 24, 0.11, 6, false), quayMat);
  leftRail.userData.noOutline = true;
  rightRail.userData.noOutline = true;
  deckGirder.userData.noOutline = true;
  scene.add(leftRail, rightRail, deckGirder);

  for (const ptT of [0.66, 0.73, 0.80, 0.87]) {
    const p = highwayCurve.getPointAt(ptT);
    const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.85, 10), quayMat);
    pier.position.set(p.x, p.y - 0.48, p.z);
    pier.userData.noOutline = true;
    scene.add(pier);
  }

  // 5. HARBOR BREAKWATERS (OFFSHORE), JETTY JT-01 & 5 REALISTIC OFFSHORE TANKER SHIPS
  const bwMat = new THREE.MeshStandardMaterial({ color: 0x8d959e, roughness: 0.85 });
  for (const bw of EXTERNAL_LAYOUT.breakwaters) {
    const bwMesh = new THREE.Mesh(new THREE.BoxGeometry(bw.w, bw.h, bw.d), bwMat);
    bwMesh.position.set(bw.x, 0.08, bw.z);
    bwMesh.rotation.y = bw.rotY;
    scene.add(bwMesh);
  }

  const jettyTrestle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.26, 7.6), quayMat);
  jettyTrestle.position.set(0.7, 0.2, -16.8);
  jettyTrestle.rotation.y = -0.34;
  const jettyHead = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 0.88), quayMat);
  jettyHead.position.set(2.1, 0.22, -20.0);
  jettyHead.rotation.y = -0.34;
  scene.add(jettyTrestle, jettyHead);

  const eastJetty = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.28, 0.62), quayMat);
  eastJetty.position.set(15.6, 0.2, -7.2);
  eastJetty.rotation.y = 0.24;
  scene.add(eastJetty);

  const ships: { group: THREE.Group; baseY: number; phase: number }[] = [];
  for (const s of EXTERNAL_LAYOUT.ships) {
    const vessel = buildRealisticTankerShip(s.len, s.isLng);
    vessel.position.set(s.x, -0.12, s.z);
    vessel.rotation.y = s.rotY;
    applyArchitecturalOutlines(vessel, outlineRig, { includeCurvedHull: false, minRadius: 0.25 });
    scene.add(vessel);
    ships.push({ group: vessel, baseY: -0.12, phase: s.phase });
  }

  // =========================================================================
  // 6. FOUR CORE INDUSTRIAL ZONES — IMAGE 6 & IMAGE 7 FAITHFUL ARCHITECTURE
  // =========================================================================

  // --- ZONE 1: G-HUB (18 Detailed 8-Leg Horton LPG Spheres in 3 Terraced Bays + Dual-Layer Orange Neon Perimeter, Image 7) ---
  const ghubGroup = new THREE.Group();
  const largeSphereGeo = new THREE.SphereGeometry(0.76, 22, 16);
  const medSphereGeo = new THREE.SphereGeometry(0.56, 18, 14);
  const smallSphereGeo = new THREE.SphereGeometry(0.4, 16, 12);
  const largeBandGeo = new THREE.TorusGeometry(0.77, 0.028, 6, 24);
  largeBandGeo.rotateX(Math.PI / 2);
  const medBandGeo = new THREE.TorusGeometry(0.57, 0.022, 6, 20);
  medBandGeo.rotateX(Math.PI / 2);
  const legGeo = new THREE.CylinderGeometry(0.032, 0.042, 0.96, 6);
  const topHatchGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.1, 10);

  // Exact 3-bay layout matching Image 7 (Upper-bay 6 large, Left-bay 6 med/small, Lower-bay 6 large + central small)
  const sphereSpecs: [number, number, 'L' | 'M' | 'S'][] = [
    // Upper-left bay (6 large spheres)
    [-9.7, -2.15, 'L'],
    [-7.85, -2.2, 'L'],
    [-6.0, -2.25, 'L'],
    [-9.25, -0.55, 'L'],
    [-7.4, -0.6, 'L'],
    [-5.55, -0.65, 'L'],
    // Mid-left bay (6 medium/small spheres matching Image 7 left compound)
    [-10.65, 1.15, 'M'],
    [-9.15, 1.05, 'M'],
    [-10.35, 2.55, 'M'],
    [-8.95, 2.5, 'S'],
    [-9.85, 3.85, 'S'],
    [-8.6, 3.9, 'S'],
    // Lower-center main bay (6 large spheres + 1 central service sphere matching Image 7)
    [-6.95, 1.75, 'L'],
    [-5.1, 1.65, 'L'],
    [-3.35, 1.9, 'L'],
    [-6.35, 3.6, 'L'],
    [-4.45, 3.7, 'L'],
    [-6.1, 0.65, 'S'],
  ];

  for (const [sx, sz, size] of sphereSpecs) {
    const unit = new THREE.Group();
    unit.position.set(sx, groundY, sz);
    const r = size === 'L' ? 0.76 : size === 'M' ? 0.56 : 0.4;
    const geo = size === 'L' ? largeSphereGeo : size === 'M' ? medSphereGeo : smallSphereGeo;
    const orb = new THREE.Mesh(geo, tankWhiteMat);
    orb.position.y = r + 0.36;
    orb.castShadow = true;
    orb.receiveShadow = true;

    const hatch = new THREE.Mesh(topHatchGeo, darkSteelMat);
    hatch.position.y = r * 2 + 0.36;
    hatch.scale.setScalar(size === 'S' ? 0.7 : 1.0);
    unit.add(orb, hatch);

    if (size !== 'S') {
      const band = new THREE.Mesh(size === 'L' ? largeBandGeo : medBandGeo, darkSteelMat);
      band.position.y = r + 0.36;
      // Lower cross-bracing structural skirt ring (signature detail of Image 7!)
      const skirtRing = new THREE.Mesh(size === 'L' ? largeBandGeo : medBandGeo, darkSteelMat);
      skirtRing.scale.set(0.76, 1, 0.76);
      skirtRing.position.y = 0.42;
      unit.add(band, skirtRing);
    }

    // 8 structural steel support columns around sphere base (matching Image 7!)
    const legCount = size === 'L' ? 8 : 6;
    for (let l = 0; l < legCount; l++) {
      const a = (l * Math.PI * 2) / legCount + Math.PI / 8;
      const leg = new THREE.Mesh(legGeo, darkSteelMat);
      const legHScale = size === 'S' ? 0.68 : size === 'M' ? 0.84 : 1.0;
      leg.scale.set(1, legHScale, 1);
      leg.position.set(Math.cos(a) * r * 0.74, 0.46 * legHScale, Math.sin(a) * r * 0.74);
      unit.add(leg);
    }
    ghubGroup.add(unit);
  }

  // Central G-HUB manifold pipe-rack shed (cleanly spaced from sub-bay divider and service sphere)
  const ghubShed = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.42, 0.56), buildingMat);
  ghubShed.position.set(-7.18, groundY + 0.21, 0.92);
  ghubGroup.add(ghubShed);

  // Vivid Dual-Layer Glowing Orange-Amber Perimeter around G-HUB (Image 7 signature!)
  const ghubPolyPts: [number, number][] = [
    [-11.5, -3.15],
    [-4.3, -3.35],
    [-4.1, -0.1],
    [-2.15, 0.8],
    [-2.45, 5.05],
    [-7.6, 5.2],
    [-11.6, 4.3],
  ];
  ghubGroup.add(buildGlowingPolygonLoop(ghubPolyPts, groundY + 0.14, 0.088, ghubBoundaryMat));
  ghubGroup.add(buildGlowingPolygonLoop(ghubPolyPts, groundY + 0.06, 0.28, ghubHaloMat));

  // Inner orange sub-bay road divider lines (Image 7)
  const subBayCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-11.3, groundY + 0.11, 0.32),
    new THREE.Vector3(-4.2, groundY + 0.11, 0.32),
  ]);
  const subBayCurve2 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-7.9, groundY + 0.11, 0.32),
    new THREE.Vector3(-7.75, groundY + 0.11, 4.95),
  ]);
  for (const c of [subBayCurve1, subBayCurve2]) {
    const coreLine = new THREE.Mesh(new THREE.TubeGeometry(c, 18, 0.055, 6, false), ghubBoundaryMat);
    const haloLine = new THREE.Mesh(new THREE.TubeGeometry(c, 18, 0.17, 6, false), ghubHaloMat);
    coreLine.userData.noOutline = true;
    haloLine.userData.noOutline = true;
    ghubGroup.add(coreLine, haloLine);
  }

  applyArchitecturalOutlines(ghubGroup, outlineRig, { minRadius: 0.25 });
  tagZone(ghubGroup, 'G-HUB');
  scene.add(ghubGroup);

  // --- ZONE 2: PDH (Dense Tall Distillation Columns, Steel Lattice Frames, Pipe Bridges & Flare Stack) ---
  const pdhGroup = new THREE.Group();
  pdhGroup.position.set(-0.6, groundY, -4.6);

  const towerSpecs: [number, number, number, number][] = [
    [-1.6, -1.2, 0.34, 4.9],
    [-0.5, -1.5, 0.28, 5.6],
    [0.6, -1.0, 0.32, 4.3],
    [1.6, -0.8, 0.26, 3.8],
    [0.4, 0.6, 0.42, 3.2],
    [-0.9, 0.8, 0.4, 3.5],
    [-1.9, 0.4, 0.3, 2.9],
  ];
  for (const [tx, tz, r, h] of towerSpecs) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16), metalTowerMat);
    col.position.set(tx, h / 2, tz);
    col.castShadow = true;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(r, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      metalTowerMat
    );
    cap.position.set(tx, h, tz);
    pdhGroup.add(col, cap);

    for (const frac of [0.35, 0.65, 0.88]) {
      const plat = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.14, r + 0.14, 0.06, 12),
        darkSteelMat
      );
      plat.position.set(tx, h * frac, tz);
      pdhGroup.add(plat);
    }
  }

  const fBox = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.35, 1.25), buildingMat);
  fBox.position.set(-2.2, 0.68, 1.35);
  fBox.castShadow = true;
  pdhGroup.add(fBox);
  [-0.52, 0, 0.52].forEach((ox) => {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 1.55, 8), darkSteelMat);
    stack.position.set(-2.2 + ox, 2.1, 1.35);
    pdhGroup.add(stack);
  });

  const rack1 = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.22, 0.72), darkSteelMat);
  rack1.position.set(0.1, 1.55, -0.15);
  const rack2 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.22, 3.6), darkSteelMat);
  rack2.position.set(0.9, 1.55, -0.4);
  pdhGroup.add(rack1, rack2);

  const flareX = 1.85;
  const flareZ = -1.85;
  const flareRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  for (let seg = 0; seg < 6; seg++) {
    const segMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1 - seg * 0.007, 0.11 - seg * 0.007, 0.82, 8),
      seg % 2 === 0 ? tankWhiteMat : flareRedMat
    );
    segMesh.position.set(flareX, 0.41 + seg * 0.82, flareZ);
    pdhGroup.add(segMesh);
  }
  const flareFlameMat = new THREE.MeshStandardMaterial({
    color: 0xffa500,
    emissive: new THREE.Color(0xff5500),
    emissiveIntensity: 2.3,
    roughness: 0.2,
  });
  const flareFlameMesh = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.68, 10), flareFlameMat);
  flareFlameMesh.position.set(flareX, 5.25, flareZ);
  flareFlameMesh.userData.noOutline = true;
  pdhGroup.add(flareFlameMesh);

  const flareLight = new THREE.PointLight(0xff7a1a, 2.4, 7.0);
  flareLight.position.set(flareX, 5.5, flareZ);
  pdhGroup.add(flareLight);

  // Compact PDH buffer drums tucked cleanly inside the PDH north apron (well south of Yongjam-ro)
  const smallBufGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.52, 14);
  for (let b = 0; b < 8; b++) {
    const bt = new THREE.Mesh(smallBufGeo, tankWhiteMat);
    bt.position.set(-2.25 + (b % 4) * 0.84, 0.26, -2.15 - Math.floor(b / 4) * 0.82);
    pdhGroup.add(bt);
  }

  applyArchitecturalOutlines(pdhGroup, outlineRig, { minRadius: 0.25 });
  tagZone(pdhGroup, 'PDH');
  scene.add(pdhGroup);

  // --- ZONE 3: KET (East Coastline — 3 Giant Cryogenic LNG Domes + 15 Dense Cylindrical Tanks) ---
  const ketGroup = new THREE.Group();
  const giantCylGeo = new THREE.CylinderGeometry(1.05, 1.05, 1.48, 22);
  const giantDomeGeo = new THREE.SphereGeometry(1.05, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.36);
  const giantTrimGeo = new THREE.TorusGeometry(1.06, 0.035, 6, 22);
  giantTrimGeo.rotateX(Math.PI / 2);

  [
    [5.2, -7.8],
    [7.8, -8.2],
    [10.2, -6.4],
  ].forEach(([tx, tz]) => {
    const tk = new THREE.Group();
    tk.position.set(tx, groundY, tz);
    const body = new THREE.Mesh(giantCylGeo, tankWhiteMat);
    body.position.y = 0.74;
    body.castShadow = true;
    const dome = new THREE.Mesh(giantDomeGeo, tankWhiteMat);
    dome.position.y = 1.04;
    const trim = new THREE.Mesh(giantTrimGeo, darkSteelMat);
    trim.position.y = 1.46;
    tk.add(body, dome, trim);
    ketGroup.add(tk);
  });

  const medCylGeo = new THREE.CylinderGeometry(0.68, 0.68, 1.05, 18);
  const medDomeGeo = new THREE.SphereGeometry(0.68, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
  const medTrimGeo = new THREE.TorusGeometry(0.69, 0.025, 6, 18);
  medTrimGeo.rotateX(Math.PI / 2);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 3; c++) {
      const tx = 4.1 + c * 1.68 + r * 0.36;
      const tz = -5.4 + r * 1.52 - c * 0.28;
      const tk = new THREE.Group();
      tk.position.set(tx, groundY, tz);
      const body = new THREE.Mesh(medCylGeo, tankWhiteMat);
      body.position.y = 0.52;
      body.castShadow = true;
      const dome = new THREE.Mesh(medDomeGeo, tankWhiteMat);
      dome.position.y = 0.78;
      const trim = new THREE.Mesh(medTrimGeo, darkSteelMat);
      trim.position.y = 1.03;
      tk.add(body, dome, trim);
      ketGroup.add(tk);
    }
  }

  const ketPolyPts: [number, number][] = [
    [3.15, -9.2],
    [11.2, -9.35],
    [11.15, 1.0],
    [3.55, 1.4],
  ];
  ketGroup.add(buildGlowingPolygonLoop(ketPolyPts, groundY + 0.11, 0.06, cyanBoundaryMat));
  ketGroup.add(buildGlowingPolygonLoop(ketPolyPts, groundY + 0.05, 0.18, cyanHaloMat));

  applyArchitecturalOutlines(ketGroup, outlineRig, { minRadius: 0.25 });
  tagZone(ketGroup, 'KET');
  scene.add(ketGroup);

  // --- ZONE 4: GPS (South-East Coast Combined-Cycle Power Plant) ---
  const gpsGroup = new THREE.Group();
  gpsGroup.position.set(7.6, groundY, 3.8);

  const hall1 = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.45, 1.55), buildingMat);
  hall1.position.set(-0.6, 0.72, -0.85);
  hall1.castShadow = true;
  const hall2 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.25, 1.35), buildingMat);
  hall2.position.set(-0.7, 0.62, 0.95);
  hall2.castShadow = true;
  gpsGroup.add(hall1, hall2);

  [-1.5, 0.25].forEach((sx) => {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 3.4, 12), metalTowerMat);
    stack.position.set(sx, 1.7, -1.55);
    stack.castShadow = true;
    gpsGroup.add(stack);
  });

  const coolingBase = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.15, 3.1), darkSteelMat);
  coolingBase.position.set(1.85, 0.58, -0.15);
  coolingBase.castShadow = true;
  gpsGroup.add(coolingBase);

  const steamPuffs: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  const steamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    roughness: 1.0,
    depthWrite: false,
  });
  for (let k = 0; k < 3; k++) {
    const fanShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.32, 12), buildingMat);
    fanShroud.position.set(1.85, 1.3, -1.05 + k * 0.92);
    gpsGroup.add(fanShroud);

    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), steamMat);
    puff.position.set(1.85, 1.8, -1.05 + k * 0.92);
    puff.userData.noOutline = true;
    gpsGroup.add(puff);
    steamPuffs.push({ mesh: puff, baseY: 1.72, phase: k * 2.1 });
  }

  for (let t = 0; t < 4; t++) {
    const xfmr = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.58, 0.48), darkSteelMat);
    xfmr.position.set(-1.1 + t * 0.78, 0.29, 2.2);
    gpsGroup.add(xfmr);
  }

  const gpsPolyPts: [number, number][] = [
    [-2.9, -2.6],
    [2.9, -2.5],
    [3.0, 2.9],
    [-2.8, 2.8],
  ];
  gpsGroup.add(buildGlowingPolygonLoop(gpsPolyPts, 0.1, 0.058, cyanBoundaryMat));
  gpsGroup.add(buildGlowingPolygonLoop(gpsPolyPts, 0.05, 0.17, cyanHaloMat));

  applyArchitecturalOutlines(gpsGroup, outlineRig, { minRadius: 0.25 });
  tagZone(gpsGroup, 'GPS');
  scene.add(gpsGroup);

  // --- HIGH-DENSITY SOUTH-EAST COASTAL TANK FARM (40 Multi-Size Domed White Tanks + Concrete Bunds + Dual Cyan Corridor, Image 6!) ---
  const seTankGroup = new THREE.Group();
  const seLargeCylGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.76, 18);
  const seLargeDomeGeo = new THREE.SphereGeometry(0.52, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
  const seLargeTrimGeo = new THREE.TorusGeometry(0.525, 0.02, 5, 18);
  seLargeTrimGeo.rotateX(Math.PI / 2);

  const seMedCylGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.62, 16);
  const seMedDomeGeo = new THREE.SphereGeometry(0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
  const seMedTrimGeo = new THREE.TorusGeometry(0.385, 0.018, 5, 16);
  seMedTrimGeo.rotateX(Math.PI / 2);

  // Upper 2 rows (14 medium tanks) + Lower 2 rows (12 large foreground tanks) + 6 compact side tanks
  for (let r = 0; r < 4; r++) {
    const isFrontLarge = r >= 2;
    const cols = isFrontLarge ? 6 : 7;
    for (let c = 0; c < cols; c++) {
      const st = new THREE.Group();
      const spacingX = isFrontLarge ? 1.38 : 1.18;
      st.position.set(1.25 + c * spacingX + r * 0.36, groundY, 7.25 + r * 1.32 - c * 0.15);
      const body = new THREE.Mesh(isFrontLarge ? seLargeCylGeo : seMedCylGeo, tankWhiteMat);
      body.position.y = isFrontLarge ? 0.38 : 0.31;
      body.castShadow = true;
      const dome = new THREE.Mesh(isFrontLarge ? seLargeDomeGeo : seMedDomeGeo, tankWhiteMat);
      dome.position.y = isFrontLarge ? 0.58 : 0.46;
      const trim = new THREE.Mesh(isFrontLarge ? seLargeTrimGeo : seMedTrimGeo, darkSteelMat);
      trim.position.y = isFrontLarge ? 0.75 : 0.61;
      st.add(body, dome, trim);
      seTankGroup.add(st);
    }
  }

  // Concrete bund divider walls & central pipeway rack positioned cleanly in the exact aisle between Row 1 and Row 2 tanks
  const bundCenter = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.22, 0.16), bundWallMat);
  bundCenter.position.set(5.3, groundY + 0.11, 8.72);
  bundCenter.rotation.y = 0.13;
  const pipeRackSe = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.16, 0.22), darkSteelMat);
  pipeRackSe.position.set(5.2, groundY + 0.3, 8.72);
  pipeRackSe.rotation.y = 0.13;
  seTankGroup.add(bundCenter, pipeRackSe);

  // Dual-layer Luminous Cyan/Aqua Corridor Perimeter around SE Tank Yard (cleanly east of Yongjam-ro)
  const sePolyPts: [number, number][] = [
    [0.55, 6.7],
    [9.8, 5.7],
    [11.3, 12.1],
    [1.8, 13.1],
  ];
  seTankGroup.add(buildGlowingPolygonLoop(sePolyPts, groundY + 0.11, 0.068, cyanBoundaryMat));
  seTankGroup.add(buildGlowingPolygonLoop(sePolyPts, groundY + 0.05, 0.21, cyanHaloMat));

  // Parallel cyan corridor line running along the northern arterial edge (east of Yongjam-ro)
  const seCorridorCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.85, groundY + 0.11, 6.0),
    new THREE.Vector3(4.8, groundY + 0.11, 5.45),
    new THREE.Vector3(10.6, groundY + 0.11, 5.2),
  ]);
  const seCorrCore = new THREE.Mesh(
    new THREE.TubeGeometry(seCorridorCurve, 24, 0.055, 6, false),
    cyanBoundaryMat
  );
  const seCorrHalo = new THREE.Mesh(
    new THREE.TubeGeometry(seCorridorCurve, 24, 0.17, 6, false),
    cyanHaloMat
  );
  seCorrCore.userData.noOutline = true;
  seCorrHalo.userData.noOutline = true;
  seTankGroup.add(seCorrCore, seCorrHalo);

  applyArchitecturalOutlines(seTankGroup, outlineRig, { minRadius: 0.25 });
  scene.add(seTankGroup);

  // --- ADDITIONAL YONGJAM-DONG INDUSTRIAL COMPLEXES (Built from verified zero-overlap EXTERNAL_LAYOUT) ---
  const extraIndustrialGroup = new THREE.Group();

  const auxTankCylGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.88, 16);
  const auxTankDomeGeo = new THREE.SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.3);
  const auxTankTrimGeo = new THREE.TorusGeometry(0.63, 0.022, 5, 16);
  auxTankTrimGeo.rotateX(Math.PI / 2);

  const auxSmallCylGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.64, 14);
  const auxSmallDomeGeo = new THREE.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.3);

  const pondMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a5f,
    roughness: 0.22,
    metalness: 0.28,
  });
  const roofSlateMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.58,
    metalness: 0.25,
  });

  const addAuxTank = (x: number, z: number, small = false) => {
    const tk = new THREE.Group();
    tk.position.set(x, groundY, z);
    const body = new THREE.Mesh(small ? auxSmallCylGeo : auxTankCylGeo, tankWhiteMat);
    body.position.y = small ? 0.32 : 0.44;
    body.castShadow = true;
    body.receiveShadow = true;
    const dome = new THREE.Mesh(small ? auxSmallDomeGeo : auxTankDomeGeo, tankWhiteMat);
    dome.position.y = small ? 0.5 : 0.68;
    tk.add(body, dome);
    if (!small) {
      const trim = new THREE.Mesh(auxTankTrimGeo, darkSteelMat);
      trim.position.y = 0.86;
      tk.add(trim);
    }
    extraIndustrialGroup.add(tk);
  };

  const addRoofedBuilding = (b: { x: number; z: number; w: number; h: number; d: number }, withRoof = true) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), buildingMat);
    mesh.position.set(b.x, groundY + b.h / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    extraIndustrialGroup.add(mesh);
    if (withRoof) {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.08, 0.07, b.d + 0.08), roofSlateMat);
      roof.position.set(b.x, groundY + b.h + 0.035, b.z);
      extraIndustrialGroup.add(roof);
    }
  };

  // A. North-West Logistics Warehouses & Petrochemical Tank Farm (100% on flat coastal terrace, zero hill overlap)
  addPad(-12.6, -12.2, 20.6, 6.8, 0, quayMat);
  for (const w of EXTERNAL_LAYOUT.nwLogisticsWarehouses) {
    addRoofedBuilding(w, true);
  }
  for (const [tx, tz] of EXTERNAL_LAYOUT.nwLargeTanks) {
    addAuxTank(tx, tz, false);
  }
  const basin = EXTERNAL_LAYOUT.retentionBasin;
  const basinWall = new THREE.Mesh(new THREE.BoxGeometry(basin.w, basin.h, basin.d), bundWallMat);
  basinWall.position.set(basin.x, groundY + basin.h / 2, basin.z);
  const basinWater = new THREE.Mesh(new THREE.BoxGeometry(basin.w - 0.34, 0.18, basin.d - 0.34), pondMat);
  basinWater.position.set(basin.x, groundY + 0.16, basin.z);
  basinWater.userData.noOutline = true;
  extraIndustrialGroup.add(basinWall, basinWater);

  for (const [tx, tz] of EXTERNAL_LAYOUT.nwCoastSmallTanks) {
    addAuxTank(tx, tz, true);
  }
  for (const b of EXTERNAL_LAYOUT.nwCoastBuildings) {
    addRoofedBuilding(b, true);
  }
  const nwCoastRack = EXTERNAL_LAYOUT.nwCoastPipeRack;
  const nwCoastRackMesh = new THREE.Mesh(
    new THREE.BoxGeometry(nwCoastRack.w, nwCoastRack.h, nwCoastRack.d),
    darkSteelMat
  );
  nwCoastRackMesh.position.set(nwCoastRack.x, groundY + 0.42, nwCoastRack.z);
  extraIndustrialGroup.add(nwCoastRackMesh);

  // B. Mid-NW Chemical Storage Block cleanly south of Yongjam-ro & north of G-HUB
  for (const [tx, tz] of EXTERNAL_LAYOUT.nwMidSmallTanks) {
    addAuxTank(tx, tz, true);
  }
  const midRack = EXTERNAL_LAYOUT.nwMidPipeRack;
  const midRackMesh = new THREE.Mesh(
    new THREE.BoxGeometry(midRack.w, midRack.h, midRack.d),
    darkSteelMat
  );
  midRackMesh.position.set(midRack.x, groundY + 0.4, midRack.z);
  extraIndustrialGroup.add(midRackMesh);
  addRoofedBuilding(EXTERNAL_LAYOUT.nwControlBldg, true);

  // C. North-East Coastal Buffer Terminal (strictly inside coast & north of KET)
  addPad(7.3, -12.3, 8.6, 4.4, 0, quayMat);
  for (const [tx, tz] of EXTERNAL_LAYOUT.neBufferSmallTanks) {
    addAuxTank(tx, tz, true);
  }
  const neBridge = EXTERNAL_LAYOUT.nePipeBridge;
  const neBridgeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(neBridge.w, neBridge.h, neBridge.d),
    darkSteelMat
  );
  neBridgeMesh.position.set(neBridge.x, groundY + 0.46, neBridge.z);
  extraIndustrialGroup.add(neBridgeMesh);
  addRoofedBuilding(EXTERNAL_LAYOUT.neCoastalHouse, true);

  // D. Central-South Utility & BITCO-Style Process Complex (cleanly west of Yongjam-ro)
  addPad(-0.35, 2.4, 3.2, 5.2, 0, quayMat);
  addRoofedBuilding(EXTERNAL_LAYOUT.csBuildings[0], true);
  addRoofedBuilding(EXTERNAL_LAYOUT.csBuildings[1], false);
  const csFin = EXTERNAL_LAYOUT.csBuildings[2];
  const csFinMesh = new THREE.Mesh(new THREE.BoxGeometry(csFin.w, csFin.h, csFin.d), darkSteelMat);
  csFinMesh.position.set(csFin.x, groundY + csFin.h / 2, csFin.z);
  extraIndustrialGroup.add(csFinMesh);

  for (const c of EXTERNAL_LAYOUT.csColumns) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(c.r, c.r, c.h, 12), metalTowerMat);
    col.position.set(c.x, groundY + c.h / 2, c.z);
    col.castShadow = true;
    extraIndustrialGroup.add(col);
  }

  // E. Mid-East Substation & Switchyard cleanly east of Yongjam-ro & west of GPS
  for (const sub of EXTERNAL_LAYOUT.midSubstations) {
    addRoofedBuilding(sub, true);
  }
  for (const xf of EXTERNAL_LAYOUT.midTransformers) {
    const xfMesh = new THREE.Mesh(new THREE.BoxGeometry(xf.w, xf.h, xf.d), darkSteelMat);
    xfMesh.position.set(xf.x, groundY + xf.h / 2, xf.z);
    extraIndustrialGroup.add(xfMesh);
  }

  // F. East Waterfront Quay Utility Strip (strictly inside east coastline & clear of KET/GPS/SE)
  for (const shed of EXTERNAL_LAYOUT.eastQuaySheds) {
    addRoofedBuilding(shed, true);
  }

  applyArchitecturalOutlines(extraIndustrialGroup, outlineRig, { minRadius: 0.25 });
  scene.add(extraIndustrialGroup);

  // =========================================================================
  // 7. SLEEK HYPERCONNECTED INTER-ZONE ENERGY PIPELINES + LUMINOUS FLOW PULSES
  // =========================================================================
  const energyPulses: EnergyPulseRef[] = [];
  const pulseGeo = new THREE.SphereGeometry(0.16, 10, 10);

  const addInterZonePipeline = (
    pts: [number, number, number][],
    pulseCount = 4,
    speedMult = 1.0
  ) => {
    const curve = new THREE.CatmullRomCurve3(
      pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      'catmullrom',
      0.12
    );
    const tubeGeo = new THREE.TubeGeometry(curve, pts.length * 14, 0.075, 8, false);
    const tube = new THREE.Mesh(tubeGeo, pipelineMat);
    tube.castShadow = true;
    tube.userData.noOutline = true;
    scene.add(tube);

    for (let i = 0; i < pulseCount; i++) {
      const m = new THREE.Mesh(pulseGeo, energyPulseMat);
      m.userData.noOutline = true;
      scene.add(m);
      energyPulses.push({
        mesh: m,
        curve,
        t: i / pulseCount,
        speedMult,
      });
    }
  };

  const pH = groundY + 0.42;
  addInterZonePipeline(
    [
      [-4.2, pH, 0.0],
      [-2.8, pH + 0.16, -1.8],
      [-1.5, pH + 0.16, -3.8],
    ],
    4,
    1.1
  );
  addInterZonePipeline(
    [
      [0.8, pH + 0.16, -4.6],
      [3.1, pH + 0.16, -4.8],
      [5.4, pH + 0.1, -3.8],
    ],
    4,
    0.95
  );
  addInterZonePipeline(
    [
      [7.4, pH + 0.1, -1.2],
      [7.7, pH + 0.14, 1.0],
      [7.6, pH + 0.14, 3.0],
    ],
    4,
    1.05
  );
  addInterZonePipeline(
    [
      [-2.5, pH + 0.08, 4.9],
      [1.6, pH + 0.42, 5.55],
      [5.2, pH + 0.14, 5.2],
    ],
    5,
    0.9
  );
  addInterZonePipeline(
    [
      [-0.4, pH + 0.16, -6.2],
      [0.3, pH + 0.16, -12.5],
      [1.8, 0.56, -19.4],
    ],
    5,
    1.2
  );

  const zoneGroups: Record<ExternalZoneId, THREE.Group> = {
    'G-HUB': ghubGroup,
    PDH: pdhGroup,
    KET: ketGroup,
    GPS: gpsGroup,
  };

  const zoneAnchors: { id: ExternalZoneId; label: string; worldPos: THREE.Vector3 }[] = [
    { id: 'G-HUB', label: 'G-HUB', worldPos: new THREE.Vector3(-6.4, groundY + 2.8, 1.2) },
    { id: 'PDH', label: 'PDH', worldPos: new THREE.Vector3(-0.3, groundY + 5.8, -4.6) },
    { id: 'KET', label: 'KET', worldPos: new THREE.Vector3(6.4, groundY + 2.6, -3.4) },
    { id: 'GPS', label: 'GPS', worldPos: new THREE.Vector3(7.6, groundY + 3.6, 3.8) },
  ];

  return {
    waterMesh,
    waterMat,
    landMat,
    quayMat,
    hillMat,
    ghubPadMat,
    treeCrownMat,
    treeTrunkMat,
    roadMat,
    tankWhiteMat,
    metalTowerMat,
    buildingMat,
    ghubBoundaryMat,
    cyanBoundaryMat,
    pipelineMat,
    energyPulseMat,
    flareFlameMesh,
    flareFlameMat,
    flareLight,
    energyPulses,
    ships,
    steamPuffs,
    zoneGroups,
    zoneAnchors,
    selectables: [ghubGroup, pdhGroup, ketGroup, gpsGroup],
    canopyInst,
    outlineRig,
    terrainTextures: {
      water: waterTex,
      land: landTex,
      hill: hillTex,
      ghubYard: ghubYardTex,
    },
  };
}

const TERRAIN_TREE_PALETTE = [
  new THREE.Color(0x16351a),
  new THREE.Color(0x1f4723),
  new THREE.Color(0x2a5a2b),
  new THREE.Color(0x366b30),
  new THREE.Color(0x427836),
  new THREE.Color(0x122b16),
];

const STUDIO_TREE_PALETTE = [
  new THREE.Color(0xc5d2d9),
  new THREE.Color(0xd2dde3),
  new THREE.Color(0xb8c7cf),
  new THREE.Color(0xcad6dc),
  new THREE.Color(0xd9e3e8),
  new THREE.Color(0xbfcdd5),
];

/**
 * Switches all terrain/studio architectural materials in-place without recreating the 3D scene
 */
export function applyExternalViewStyle(
  scene: THREE.Scene,
  refs: ExternalSceneRefs,
  style: ExternalViewStyle
) {
  const palette = style === 'terrain' ? TERRAIN_TREE_PALETTE : STUDIO_TREE_PALETTE;
  for (let i = 0; i < refs.canopyInst.count; i++) {
    refs.canopyInst.setColorAt(i, palette[i % palette.length]);
  }
  if (refs.canopyInst.instanceColor) {
    refs.canopyInst.instanceColor.needsUpdate = true;
  }

  if (style === 'terrain') {
    const sky = new THREE.Color(0x9ec4dc);
    scene.background = sky;
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(sky);
    }
    refs.waterMat.map = refs.terrainTextures.water;
    refs.waterMat.color.setHex(0xffffff);
    refs.waterMat.roughness = 0.22;
    refs.waterMat.needsUpdate = true;

    refs.landMat.map = refs.terrainTextures.land;
    refs.landMat.color.setHex(0xffffff);
    refs.landMat.needsUpdate = true;

    refs.ghubPadMat.map = refs.terrainTextures.ghubYard;
    refs.ghubPadMat.color.setHex(0xffffff);
    refs.ghubPadMat.needsUpdate = true;

    refs.hillMat.map = refs.terrainTextures.hill;
    refs.hillMat.color.setHex(0xffffff);
    refs.hillMat.needsUpdate = true;

    refs.quayMat.color.setHex(0x9599a0);
    refs.treeCrownMat.color.setHex(0xffffff);
    refs.treeTrunkMat.color.setHex(0x463226);
    refs.roadMat.color.setHex(0x3f4854);
    refs.tankWhiteMat.color.setHex(0xf4f6f9);
    refs.metalTowerMat.color.setHex(0xcbd5e1);
    refs.buildingMat.color.setHex(0xd8dfe8);
    refs.outlineRig.edgeMat.opacity = 0.55;
  } else {
    // Clean White Architectural Studio Scale Model Style
    const studioBg = new THREE.Color(0xeef2f6);
    scene.background = studioBg;
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.copy(studioBg);
    }
    refs.waterMat.map = null;
    refs.waterMat.color.setHex(0xd8e4ef);
    refs.waterMat.roughness = 0.42;
    refs.waterMat.needsUpdate = true;

    refs.landMat.map = null;
    refs.landMat.color.setHex(0xf1f5f9);
    refs.landMat.needsUpdate = true;

    refs.ghubPadMat.map = null;
    refs.ghubPadMat.color.setHex(0xeef2f6);
    refs.ghubPadMat.needsUpdate = true;

    refs.hillMat.map = null;
    refs.hillMat.color.setHex(0xdbe3ec);
    refs.hillMat.needsUpdate = true;

    refs.quayMat.color.setHex(0xdbe3ec);
    refs.treeCrownMat.color.setHex(0xffffff);
    refs.treeTrunkMat.color.setHex(0x94a3b8);
    refs.roadMat.color.setHex(0x94a3b8);
    refs.tankWhiteMat.color.setHex(0xffffff);
    refs.metalTowerMat.color.setHex(0xe2e8f0);
    refs.buildingMat.color.setHex(0xf8fafc);
    refs.outlineRig.edgeMat.opacity = 0.72;
  }
}
