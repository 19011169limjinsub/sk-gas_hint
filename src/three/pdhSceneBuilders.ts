import * as THREE from 'three';
import { PaletteAssetKind, PlantState } from '../store/usePlantStore';

export interface FlowSphereRef {
  mesh: THREE.Mesh;
  curve: THREE.CatmullRomCurve3;
  t: number;
  speedMult: number;
}

export interface RadarRingRef {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  baseColor: number;
}

export interface AiWallPanelRef {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  kind: 'ERP' | 'PDM' | 'APS';
}

export interface CoreSceneRefs {
  rootGroup: THREE.Group;
  platformTopY: number;
  concreteMat: THREE.MeshStandardMaterial;
  concreteSideMat: THREE.MeshStandardMaterial;
  furnaceGroup: THREE.Group;
  furnaceFlameMesh: THREE.Mesh;
  furnaceFlameMat: THREE.MeshStandardMaterial;
  furnaceLight: THREE.PointLight;
  r101Group: THREE.Group;
  r102Group: THREE.Group;
  k101Group: THREE.Group;
  k101Rotor: THREE.Group;
  k101WarningRing: THREE.Mesh;
  k101WarningMat: THREE.MeshStandardMaterial;
  k101BasePos: THREE.Vector3;
  c201Group: THREE.Group;
  pipeMaterials: THREE.MeshStandardMaterial[];
  flowSpheres: FlowSphereRef[];
  flowSphereMat: THREE.MeshStandardMaterial;
  aiWallPanels: AiWallPanelRef[];
  ugvGroup: THREE.Group;
  quadrupedGroup: THREE.Group;
  quadrupedLegs: THREE.Object3D[];
  amrGroup: THREE.Group;
  droneGroup: THREE.Group;
  droneRotors: THREE.Object3D[];
  radarRings: RadarRingRef[];
  selectables: THREE.Object3D[];
  labelAnchors: { id: string; text: string; object: THREE.Object3D; yOffset: number }[];
}

export function tagSelectable(obj: THREE.Object3D, id: string, label: string, isDynamic = false) {
  obj.userData.selectableId = id;
  obj.userData.selectableLabel = label;
  obj.userData.isDynamic = isDynamic;
  obj.traverse((child) => {
    child.userData.selectableId = id;
    child.userData.selectableLabel = label;
    child.userData.isDynamic = isDynamic;
  });
}

/**
 * Procedural incandescent furnace hearth fire texture (rich glowing embers -> bright orange flames)
 */
function createFurnaceFireTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 192, 0, 0);
  bg.addColorStop(0, '#FFF1A8');
  bg.addColorStop(0.28, '#FF9E1B');
  bg.addColorStop(0.65, '#EA580C');
  bg.addColorStop(1, '#7C2D12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 192);

  // Subtle vertical burner tongues & glowing refractory embers
  for (let i = 0; i < 11; i++) {
    const x = 14 + i * 22;
    const g = ctx.createRadialGradient(x, 155, 4, x, 118, 42);
    g.addColorStop(0, 'rgba(255, 251, 200, 0.85)');
    g.addColorStop(0.5, 'rgba(249, 115, 22, 0.45)');
    g.addColorStop(1, 'rgba(154, 52, 18, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 36, 42, 72, 150);
  }

  // Fine dark vertical burner tube silhouettes for realistic industrial firebox depth
  ctx.fillStyle = 'rgba(67, 20, 7, 0.28)';
  for (let i = 0; i < 8; i++) {
    ctx.fillRect(22 + i * 30, 0, 5, 192);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoundedBoxGeo(
  width: number,
  height: number,
  depth: number,
  cornerRadius = 0.14,
  bevelSize = 0.045
): THREE.BufferGeometry {
  const w = Math.max(0.06, width - bevelSize * 2);
  const d = Math.max(0.06, depth - bevelSize * 2);
  const r = Math.min(cornerRadius, w * 0.45, d * 0.45);
  const hw = w / 2;
  const hd = d / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const extrudeH = Math.max(0.02, height - bevelSize * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeH,
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 8,
  });
  // Rotate so extrusion axis runs vertically along +Y and center on origin
  geo.rotateX(-Math.PI / 2);
  geo.center();
  return geo;
}

export function createRadarRing(colorHex: number, radius = 1.25): RadarRingRef {
  const group = new THREE.Group();

  const discGeo = new THREE.CircleGeometry(radius * 1.04, 40);
  discGeo.rotateX(-Math.PI / 2);
  const discMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = 0.012;
  group.add(disc);

  const midGeo = new THREE.RingGeometry(radius * 0.44, radius * 0.54, 40);
  midGeo.rotateX(-Math.PI / 2);
  const midMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(midGeo, midMat);
  innerRing.position.y = 0.02;
  group.add(innerRing);

  const outerGeo = new THREE.RingGeometry(radius * 0.84, radius * 0.96, 44);
  outerGeo.rotateX(-Math.PI / 2);
  const outerMat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(outerGeo, outerMat);
  outerRing.position.y = 0.024;
  group.add(outerRing);

  return { group, outerRing, innerRing, baseColor: colorHex };
}

/**
 * Sleek rounded industrial UGV patrol vehicle matching reference Image 4 (left green halo)
 */
export function populateRoundedUgvChassis(group: THREE.Group, accentColor = 0xf59e0b): void {
  const whiteShellMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.12 });
  const topAccentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.34, metalness: 0.18 });
  const tealBumperMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.32, metalness: 0.25 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.08 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.45 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xfacc15),
    emissiveIntensity: 1.1,
  });

  // Rounded pill-chamfered white hull
  const body = new THREE.Mesh(createRoundedBoxGeo(1.1, 0.46, 0.72, 0.15, 0.055), whiteShellMat);
  body.position.y = 0.44;
  body.castShadow = true;
  group.add(body);

  // Smooth inset rounded orange top deck lid
  const topDeck = new THREE.Mesh(createRoundedBoxGeo(0.88, 0.11, 0.56, 0.1, 0.03), topAccentMat);
  topDeck.position.y = 0.7;
  topDeck.castShadow = true;
  group.add(topDeck);

  // Sleek rounded front teal sensor bumper + round headlamp lens
  const frontBumper = new THREE.Mesh(createRoundedBoxGeo(0.24, 0.22, 0.58, 0.08, 0.03), tealBumperMat);
  frontBumper.position.set(0.49, 0.33, 0);
  const headlight = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), lampMat);
  headlight.position.set(0.6, 0.34, 0);
  group.add(frontBumper, headlight);

  // 4 chunky rounded rubber wheels with clean white hubcaps
  const tireGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.15, 18);
  tireGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.165, 14);
  hubGeo.rotateX(Math.PI / 2);
  [
    [-0.34, 0.19, 0.4],
    [0.34, 0.19, 0.4],
    [-0.34, 0.19, -0.4],
    [0.34, 0.19, -0.4],
  ].forEach(([wx, wy, wz]) => {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(wx, wy, wz);
    tire.castShadow = true;
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.position.set(wx, wy, wz);
    group.add(tire, hub);
  });
}

/**
 * Sleek rounded articulated SPOT quadruped inspection robot matching reference Image 4 (center)
 */
export function populateRoundedSpotModel(group: THREE.Group): THREE.Object3D[] {
  const whiteBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.28, metalness: 0.16 });
  const orangeTrimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.2 });
  const silverLegMat = new THREE.MeshStandardMaterial({ color: 0xd8e0ea, roughness: 0.3, metalness: 0.55 });
  const darkJointMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.45 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });

  // Smooth rounded capsule-beveled torso
  const torso = new THREE.Mesh(createRoundedBoxGeo(1.06, 0.28, 0.44, 0.12, 0.055), whiteBodyMat);
  torso.position.y = 0.78;
  torso.castShadow = true;
  group.add(torso);

  // Smooth rounded orange saddle panel on back
  const saddle = new THREE.Mesh(createRoundedBoxGeo(0.56, 0.08, 0.34, 0.08, 0.025), orangeTrimMat);
  saddle.position.set(0.08, 0.93, 0);
  group.add(saddle);

  // Rounded front camera housing bezel + recessed dark sensor visor
  const headBezel = new THREE.Mesh(createRoundedBoxGeo(0.2, 0.22, 0.3, 0.07, 0.03), orangeTrimMat);
  headBezel.position.set(0.52, 0.79, 0);
  const visor = new THREE.Mesh(createRoundedBoxGeo(0.08, 0.14, 0.21, 0.04, 0.015), visorMat);
  visor.position.set(0.61, 0.79, 0);
  group.add(headBezel, visor);

  // 4 smooth articulated capsule legs with spherical hip/knee joints & rounded paws
  const legs: THREE.Object3D[] = [];
  const hipGeo = new THREE.SphereGeometry(0.095, 12, 10);
  const kneeGeo = new THREE.SphereGeometry(0.068, 10, 8);
  const upperGeo = new THREE.CapsuleGeometry(0.052, 0.24, 6, 12);
  const lowerGeo = new THREE.CapsuleGeometry(0.04, 0.28, 6, 12);
  const pawGeo = new THREE.SphereGeometry(0.062, 10, 8);

  [
    [-0.38, 0.71, 0.24],
    [0.36, 0.71, 0.24],
    [-0.38, 0.71, -0.24],
    [0.36, 0.71, -0.24],
  ].forEach(([lx, ly, lz]) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, ly, lz);

    const hip = new THREE.Mesh(hipGeo, orangeTrimMat);
    const upper = new THREE.Mesh(upperGeo, silverLegMat);
    upper.position.set(-0.07, -0.17, 0);
    upper.rotation.z = -0.34;
    upper.castShadow = true;

    const knee = new THREE.Mesh(kneeGeo, darkJointMat);
    knee.position.set(-0.13, -0.34, 0);

    const lower = new THREE.Mesh(lowerGeo, silverLegMat);
    lower.position.set(-0.04, -0.5, 0);
    lower.rotation.z = 0.24;
    lower.castShadow = true;

    const paw = new THREE.Mesh(pawGeo, darkJointMat);
    paw.position.set(0.04, -0.66, 0);

    legPivot.add(hip, upper, knee, lower, paw);
    group.add(legPivot);
    legs.push(legPivot);
  });

  return legs;
}

/**
 * Sleek automotive-rounded AMR logistics carrier matching reference Image 4 (bottom-right)
 */
export function populateRoundedAmrModel(group: THREE.Group, includeStaticCargo = true): void {
  const skirtMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.32 });
  const whiteBodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.26, metalness: 0.14 });
  const navyTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.35, metalness: 0.3 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.42, metalness: 0.2 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.5 });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xdc2626),
    emissiveIntensity: 1.1,
  });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 1.0,
  });

  // Lower rounded charcoal bumper skirt
  const skirt = new THREE.Mesh(createRoundedBoxGeo(1.24, 0.2, 0.88, 0.24, 0.04), skirtMat);
  skirt.position.y = 0.2;
  skirt.castShadow = true;
  group.add(skirt);

  // Curved smooth white vehicle shell
  const body = new THREE.Mesh(createRoundedBoxGeo(1.18, 0.24, 0.84, 0.22, 0.045), whiteBodyMat);
  body.position.y = 0.36;
  body.castShadow = true;
  group.add(body);

  // Sleek dark-navy rounded rim collar & recessed deck pad
  const collar = new THREE.Mesh(createRoundedBoxGeo(1.14, 0.08, 0.8, 0.2, 0.025), navyTrimMat);
  collar.position.y = 0.5;
  const deck = new THREE.Mesh(createRoundedBoxGeo(0.96, 0.05, 0.66, 0.14, 0.015), deckMat);
  deck.position.y = 0.54;
  group.add(collar, deck);

  // Twin rear red lamps + front cyan sensors
  [-0.22, 0.22].forEach((lz) => {
    const tail = new THREE.Mesh(createRoundedBoxGeo(0.06, 0.07, 0.14, 0.02, 0.01), tailLightMat);
    tail.position.set(-0.58, 0.35, lz);
    const head = new THREE.Mesh(createRoundedBoxGeo(0.06, 0.07, 0.14, 0.02, 0.01), headLightMat);
    head.position.set(0.58, 0.35, lz);
    group.add(tail, head);
  });

  // 4 tucked rounded wheels
  const tireGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.13, 16);
  tireGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.145, 12);
  hubGeo.rotateX(Math.PI / 2);
  [
    [-0.36, 0.16, 0.42],
    [0.36, 0.16, 0.42],
    [-0.36, 0.16, -0.42],
    [0.36, 0.16, -0.42],
  ].forEach(([wx, wy, wz]) => {
    const t = new THREE.Mesh(tireGeo, tireMat);
    t.position.set(wx, wy, wz);
    const h = new THREE.Mesh(hubGeo, hubMat);
    h.position.set(wx, wy, wz);
    group.add(t, h);
  });

  if (includeStaticCargo) {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0xd9a86c, roughness: 0.74 });
    const crateGeo = createRoundedBoxGeo(0.38, 0.36, 0.34, 0.035, 0.018);
    [
      [-0.2, 0.74, -0.17],
      [0.2, 0.74, -0.17],
      [-0.2, 0.74, 0.17],
      [0.2, 0.74, 0.17],
    ].forEach(([cx, cy, cz]) => {
      const c = new THREE.Mesh(crateGeo, crateMat);
      c.position.set(cx, cy, cz);
      c.castShadow = true;
      group.add(c);
    });
  }
}

/**
 * Sleek aerodynamic curved quadcopter drone matching reference Image 4 (top-right white Phantom-style drone)
 */
export function populateRoundedDroneModel(group: THREE.Group): THREE.Object3D[] {
  const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.16 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.48 });
  const cameraMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.18, metalness: 0.75 });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.35, metalness: 0.35 });

  // Sculpted pillowed smooth fuselage dome (not a boxy cube!)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), hullMat);
  body.scale.set(1.25, 0.38, 0.96);
  body.castShadow = true;
  group.add(body);

  // Subtle curved top battery cowling bump
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), hullMat);
  canopy.scale.set(1.1, 0.42, 0.85);
  canopy.position.set(0, 0.09, 0);
  group.add(canopy);

  // Sleek under-slung spherical gimbal camera pod
  const gimbalMount = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.1, 12), slateMat);
  gimbalMount.position.set(0.08, -0.13, 0);
  const camSphere = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), cameraMat);
  camSphere.position.set(0.1, -0.2, 0);
  group.add(gimbalMount, camSphere);

  // Twin smooth arched landing skids using TubeGeometry
  [-0.25, 0.25].forEach((sz) => {
    const skidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.24, -0.05, sz * 0.72),
      new THREE.Vector3(-0.34, -0.32, sz),
      new THREE.Vector3(0.34, -0.32, sz),
      new THREE.Vector3(0.24, -0.05, sz * 0.72),
    ]);
    const skid = new THREE.Mesh(new THREE.TubeGeometry(skidCurve, 18, 0.026, 8, false), hullMat);
    group.add(skid);
  });

  // 4 swept organic curved tubular arms + rounded motor pods + aerodynamic rotors
  const rotors: THREE.Object3D[] = [];
  const motorPodGeo = new THREE.CylinderGeometry(0.075, 0.065, 0.14, 14);
  const motorCapGeo = new THREE.SphereGeometry(0.045, 10, 8);
  const bladeGeo = new THREE.CapsuleGeometry(0.028, 0.48, 4, 8);
  bladeGeo.rotateZ(Math.PI / 2);

  [
    [-0.56, 0.48],
    [0.56, 0.48],
    [-0.56, -0.48],
    [0.56, -0.48],
  ].forEach(([rx, rz]) => {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rx * 0.25, 0.0, rz * 0.25),
      new THREE.Vector3(rx * 0.65, 0.05, rz * 0.65),
      new THREE.Vector3(rx, 0.07, rz),
    ]);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(armCurve, 10, 0.042, 8, false), hullMat);
    arm.castShadow = true;
    group.add(arm);

    const pod = new THREE.Mesh(motorPodGeo, hullMat);
    pod.position.set(rx, 0.07, rz);
    const cap = new THREE.Mesh(motorCapGeo, slateMat);
    cap.position.set(rx, 0.15, rz);
    group.add(pod, cap);

    const rotorGroup = new THREE.Group();
    rotorGroup.position.set(rx, 0.16, rz);
    const blade = new THREE.Mesh(bladeGeo, rotorMat);
    blade.scale.set(1, 0.35, 1);
    rotorGroup.add(blade);
    group.add(rotorGroup);
    rotors.push(rotorGroup);
  });

  return rotors;
}

export function buildStructuralFrame(
  width: number,
  depth: number,
  height: number,
  tiers: number,
  frameMat: THREE.Material,
  ladderMat: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const postGeo = new THREE.BoxGeometry(0.055, height, 0.055);
  const corners: [number, number][] = [
    [-width / 2, -depth / 2],
    [width / 2, -depth / 2],
    [-width / 2, depth / 2],
    [width / 2, depth / 2],
  ];
  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(cx, height / 2, cz);
    post.castShadow = true;
    group.add(post);
  }

  const deckGeo = new THREE.BoxGeometry(width + 0.06, 0.045, depth + 0.06);
  const railXGeo = new THREE.BoxGeometry(width, 0.03, 0.03);
  const railZGeo = new THREE.BoxGeometry(0.03, 0.03, depth);

  for (let t = 1; t <= tiers; t++) {
    const ty = (height / tiers) * t * 0.9;
    const deck = new THREE.Mesh(deckGeo, frameMat);
    deck.position.y = ty;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    // Double-bar safety handrails matching fine CAD detail in Image 3
    for (const hOff of [0.22, 0.42]) {
      const rFront = new THREE.Mesh(railXGeo, ladderMat);
      rFront.position.set(0, ty + hOff, depth / 2);
      const rBack = new THREE.Mesh(railXGeo, ladderMat);
      rBack.position.set(0, ty + hOff, -depth / 2);
      const rLeft = new THREE.Mesh(railZGeo, ladderMat);
      rLeft.position.set(-width / 2, ty + hOff, 0);
      const rRight = new THREE.Mesh(railZGeo, ladderMat);
      rRight.position.set(width / 2, ty + hOff, 0);
      group.add(rFront, rBack, rLeft, rRight);
    }
  }

  // Crisp orange vertical safety ladder
  const railGeo = new THREE.BoxGeometry(0.032, height, 0.032);
  const l1 = new THREE.Mesh(railGeo, ladderMat);
  l1.position.set(width / 2 + 0.1, height / 2, -0.15);
  const l2 = new THREE.Mesh(railGeo, ladderMat);
  l2.position.set(width / 2 + 0.1, height / 2, 0.15);
  group.add(l1, l2);

  const rungGeo = new THREE.BoxGeometry(0.03, 0.025, 0.3);
  const rungCount = Math.floor(height / 0.3);
  for (let i = 1; i <= rungCount; i++) {
    const rung = new THREE.Mesh(rungGeo, ladderMat);
    rung.position.set(width / 2 + 0.1, i * 0.29, 0);
    group.add(rung);
  }

  return group;
}

export function buildCorePdhPlant(scene: THREE.Scene): CoreSceneRefs {
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);
  const platformTopY = 0.32;

  // Shared Crisp Architectural & Metallic Materials
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xeaeef3,
    roughness: 0.86,
    metalness: 0.04,
  });
  const concreteSideMat = new THREE.MeshStandardMaterial({
    color: 0xb6bfcc,
    roughness: 0.88,
    metalness: 0.06,
  });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xdce2ea,
    roughness: 0.26,
    metalness: 0.72,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x526072,
    roughness: 0.46,
    metalness: 0.56,
  });
  const furnaceShellMat = new THREE.MeshStandardMaterial({
    color: 0xe2e6ed,
    roughness: 0.5,
    metalness: 0.2,
  });
  const chimneyMat = new THREE.MeshStandardMaterial({
    color: 0x8f9aa8,
    roughness: 0.44,
    metalness: 0.52,
  });
  const safetyOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xe07010,
    roughness: 0.42,
    metalness: 0.3,
  });
  const pipeMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.3,
    metalness: 0.4,
    emissive: new THREE.Color(0x000000),
  });

  // 1. Sleek Architectural Concrete Process Plinth
  const platformGroup = new THREE.Group();
  const mainSlab = new THREE.Mesh(new THREE.BoxGeometry(16.8, platformTopY, 10.6), [
    concreteSideMat,
    concreteSideMat,
    concreteMat,
    concreteSideMat,
    concreteSideMat,
    concreteSideMat,
  ]);
  mainSlab.position.set(0, platformTopY / 2, 0.2);
  mainSlab.receiveShadow = true;
  mainSlab.castShadow = true;
  platformGroup.add(mainSlab);

  const slabShadowGeo = new THREE.PlaneGeometry(17.5, 11.3);
  slabShadowGeo.rotateX(-Math.PI / 2);
  const slabShadow = new THREE.Mesh(
    slabShadowGeo,
    new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    })
  );
  slabShadow.position.set(0.18, 0.01, 0.32);
  platformGroup.add(slabShadow);
  rootGroup.add(platformGroup);

  // 2. H-101 FURNACE (Left) with Incandescent Fiery Hearth
  const furnaceGroup = new THREE.Group();
  furnaceGroup.position.set(-5.35, platformTopY, 0.35);

  const fBase = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.22, 2.65), darkMetalMat);
  fBase.position.y = 0.11;
  fBase.castShadow = true;
  fBase.receiveShadow = true;
  furnaceGroup.add(fBase);

  const fBack = new THREE.Mesh(new THREE.BoxGeometry(3.25, 2.05, 0.32), furnaceShellMat);
  fBack.position.set(0, 1.24, -1.04);
  fBack.castShadow = true;
  const fLeft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.05, 2.4), furnaceShellMat);
  fLeft.position.set(-1.46, 1.24, 0);
  fLeft.castShadow = true;
  const fRight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.05, 2.4), furnaceShellMat);
  fRight.position.set(1.46, 1.24, 0);
  fRight.castShadow = true;
  const fTop = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.42, 2.46), furnaceShellMat);
  fTop.position.set(0, 2.42, 0);
  fTop.castShadow = true;
  const fTopTrim = new THREE.Mesh(new THREE.BoxGeometry(3.42, 0.1, 2.58), darkMetalMat);
  fTopTrim.position.set(0, 2.66, 0);
  furnaceGroup.add(fBack, fLeft, fRight, fTop, fTopTrim);

  // 3 Tall Architectural Chimneys with dark bevel caps
  [-0.95, 0, 0.95].forEach((sx) => {
    const stack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.38, 0.52), chimneyMat);
    stack.position.set(sx, 3.36, -0.08);
    stack.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.62), darkMetalMat);
    cap.position.set(sx, 4.08, -0.08);
    furnaceGroup.add(stack, cap);
  });

  // Procedural rich fiery gradient firebox (matches Image 3 warm incandescent glow)
  const fireTex = createFurnaceFireTexture();
  const furnaceFlameMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: fireTex,
    emissive: new THREE.Color(0xea580c),
    emissiveMap: fireTex,
    emissiveIntensity: 1.55,
    roughness: 0.35,
    metalness: 0.05,
  });
  const furnaceFlameMesh = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.75, 1.68), furnaceFlameMat);
  furnaceFlameMesh.position.set(0, 1.15, 0.08);
  furnaceGroup.add(furnaceFlameMesh);

  // Radiant Orange PointLight spilling onto concrete slab in front of H-101
  const furnaceLight = new THREE.PointLight(0xff6b1a, 5.2, 9.2, 1.6);
  furnaceLight.position.set(0, 1.1, 1.85);
  furnaceGroup.add(furnaceLight);

  tagSelectable(furnaceGroup, 'core-h101', 'H-101 furnace', false);
  rootGroup.add(furnaceGroup);

  // 3. R-101 & R-102 Sleek Metallic Vertical Reactors (Center)
  const buildReactorUnit = (id: string, label: string, x: number, z: number, cylH: number) => {
    const group = new THREE.Group();
    group.position.set(x, platformTopY, z);

    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.86, 0.5, 24), darkMetalMat);
    skirt.position.y = 0.25;
    skirt.castShadow = true;
    group.add(skirt);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, cylH, 28), silverMetalMat);
    body.position.y = 0.5 + cylH / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const domeGeo = new THREE.SphereGeometry(0.72, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const topDome = new THREE.Mesh(domeGeo, silverMetalMat);
    topDome.position.y = 0.5 + cylH;
    topDome.castShadow = true;
    group.add(topDome);

    const ringGeo = new THREE.TorusGeometry(0.74, 0.036, 10, 28);
    ringGeo.rotateX(Math.PI / 2);
    [0.24, 0.52, 0.82].forEach((f) => {
      const ring = new THREE.Mesh(ringGeo, darkMetalMat);
      ring.position.y = 0.5 + cylH * f;
      group.add(ring);
    });

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.55, 14), silverMetalMat);
    nozzle.position.y = 0.5 + cylH + 0.86;
    group.add(nozzle);

    const frame = buildStructuralFrame(1.12, 1.12, cylH * 0.85, 2, darkMetalMat, safetyOrangeMat);
    frame.position.set(-1.18, 0, 0.08);
    group.add(frame);

    tagSelectable(group, id, label, false);
    rootGroup.add(group);
    return group;
  };

  const r101Group = buildReactorUnit('core-r101', 'R-101', -1.55, 1.0, 4.1);
  const r102Group = buildReactorUnit('core-r102', 'R-102', 0.75, -1.25, 4.55);

  // 4. K-101 Horizontal Compressor (Front-Right) with Rotating Rotor & Vibration Warning Ring
  const k101Group = new THREE.Group();
  const k101BasePos = new THREE.Vector3(2.45, platformTopY, 2.35);
  k101Group.position.copy(k101BasePos);

  const saddleGeo = new THREE.BoxGeometry(0.36, 0.58, 1.42);
  const s1 = new THREE.Mesh(saddleGeo, darkMetalMat);
  s1.position.set(-0.9, 0.29, 0);
  s1.castShadow = true;
  const s2 = new THREE.Mesh(saddleGeo, darkMetalMat);
  s2.position.set(0.9, 0.29, 0);
  s2.castShadow = true;
  k101Group.add(s1, s2);

  const kBodyGeo = new THREE.CylinderGeometry(0.76, 0.76, 2.4, 28);
  kBodyGeo.rotateZ(Math.PI / 2);
  const kBody = new THREE.Mesh(kBodyGeo, silverMetalMat);
  kBody.position.y = 1.06;
  kBody.castShadow = true;
  kBody.receiveShadow = true;
  k101Group.add(kBody);

  const kEndGeo = new THREE.SphereGeometry(0.76, 22, 16);
  const kEndL = new THREE.Mesh(kEndGeo, silverMetalMat);
  kEndL.scale.set(0.42, 1, 1);
  kEndL.position.set(-1.2, 1.06, 0);
  const kEndR = new THREE.Mesh(kEndGeo, silverMetalMat);
  kEndR.scale.set(0.42, 1, 1);
  kEndR.position.set(1.2, 1.06, 0);
  k101Group.add(kEndL, kEndR);

  const kFlangeGeo = new THREE.TorusGeometry(0.78, 0.036, 10, 28);
  kFlangeGeo.rotateY(Math.PI / 2);
  [-0.62, 0.62].forEach((fx) => {
    const fl = new THREE.Mesh(kFlangeGeo, darkMetalMat);
    fl.position.set(fx, 1.06, 0);
    k101Group.add(fl);
  });

  const k101Rotor = new THREE.Group();
  k101Rotor.position.set(-1.55, 1.06, 0);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 16), darkMetalMat);
  hub.rotation.z = Math.PI / 2;
  k101Rotor.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.07, 0.84, 0.12);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(bladeGeo, safetyOrangeMat);
    blade.rotation.x = (b * Math.PI) / 4;
    k101Rotor.add(blade);
  }
  k101Group.add(k101Rotor);

  const kWarnGeo = new THREE.TorusGeometry(1.68, 0.08, 12, 42);
  kWarnGeo.rotateX(Math.PI / 2);
  const k101WarningMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: new THREE.Color(0xdc2626),
    emissiveIntensity: 1.6,
    transparent: true,
    opacity: 0.0,
  });
  const k101WarningRing = new THREE.Mesh(kWarnGeo, k101WarningMat);
  k101WarningRing.position.y = 0.08;
  k101WarningRing.visible = false;
  k101Group.add(k101WarningRing);

  tagSelectable(k101Group, 'core-k101', 'K-101', false);
  rootGroup.add(k101Group);

  // 5. C-201 Tallest Separation Distillation Column (Far Right)
  const c201Group = new THREE.Group();
  c201Group.position.set(5.45, platformTopY, -0.75);

  const cSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.58, 24), darkMetalMat);
  cSkirt.position.y = 0.29;
  cSkirt.castShadow = true;
  c201Group.add(cSkirt);

  const cHeight = 7.1;
  const cBody = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, cHeight, 28), silverMetalMat);
  cBody.position.y = 0.58 + cHeight / 2;
  cBody.castShadow = true;
  cBody.receiveShadow = true;
  c201Group.add(cBody);

  const cTopDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    silverMetalMat
  );
  cTopDome.position.y = 0.58 + cHeight;
  cTopDome.castShadow = true;
  c201Group.add(cTopDome);

  const cRingGeo = new THREE.TorusGeometry(0.7, 0.036, 10, 28);
  cRingGeo.rotateX(Math.PI / 2);
  [0.16, 0.34, 0.54, 0.74, 0.92].forEach((f) => {
    const r = new THREE.Mesh(cRingGeo, darkMetalMat);
    r.position.y = 0.58 + cHeight * f;
    c201Group.add(r);
  });

  const cFrame = buildStructuralFrame(1.16, 1.16, 5.1, 3, darkMetalMat, safetyOrangeMat);
  cFrame.position.set(-1.18, 0, 0.16);
  c201Group.add(cFrame);

  tagSelectable(c201Group, 'core-c201', 'C-201', false);
  rootGroup.add(c201Group);

  // 6. SLEEK MULTI-TUBE ORANGE 3D PIPING NETWORK & ZONED FLOOR ROUTING RAILS (Exact Image 3 fineness!)
  const pipeMaterials: THREE.MeshStandardMaterial[] = [pipeMat];
  const flowSpheres: FlowSphereRef[] = [];
  const flowSphereMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xfacc15),
    emissiveIntensity: 1.85,
    roughness: 0.2,
  });
  const flowSphereGeo = new THREE.SphereGeometry(0.095, 10, 10);

  const addPipeRoute = (pts: [number, number, number][], radius = 0.058, spheres = 3, speedMult = 1) => {
    const vectors = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.04);
    const tubeGeo = new THREE.TubeGeometry(curve, pts.length * 10, radius, 10, false);
    const tube = new THREE.Mesh(tubeGeo, pipeMat);
    tube.castShadow = true;
    rootGroup.add(tube);

    for (let i = 0; i < spheres; i++) {
      const mesh = new THREE.Mesh(flowSphereGeo, flowSphereMat);
      rootGroup.add(mesh);
      flowSpheres.push({
        mesh,
        curve,
        t: i / Math.max(1, spheres),
        speedMult,
      });
    }
  };

  const pY = platformTopY;

  // Triple Parallel Overhead Process Header Manifold (Signature of Image 3!)
  [-3.35, -3.65, -3.95].forEach((rz, idx) => {
    addPipeRoute(
      [
        [-5.5 + idx * 0.35, pY + 2.55, -0.5],
        [-5.5 + idx * 0.35, pY + 3.25 + idx * 0.14, rz],
        [4.8, pY + 3.25 + idx * 0.14, rz],
        [5.45, pY + 4.4 + idx * 0.65, -0.75],
      ],
      0.054,
      3,
      0.95 + idx * 0.08
    );
  });

  // Drop risers into R-101 & R-102
  addPipeRoute(
    [
      [-1.55, pY + 3.35, -3.35],
      [-1.55, pY + 5.2, -3.35],
      [-1.55, pY + 5.2, 1.0],
    ],
    0.058,
    2,
    1.05
  );
  addPipeRoute(
    [
      [0.75, pY + 3.55, -3.65],
      [0.75, pY + 5.65, -3.65],
      [0.75, pY + 5.65, -1.25],
    ],
    0.058,
    2,
    1.0
  );

  // R-102 -> K-101 -> C-201 Foreground Process Transfer Pipes
  addPipeRoute(
    [
      [0.75, pY + 2.1, -0.45],
      [0.75, pY + 2.1, 2.35],
      [1.2, pY + 1.45, 2.35],
    ],
    0.058,
    2,
    1.15
  );
  addPipeRoute(
    [
      [3.35, pY + 1.65, 2.35],
      [5.45, pY + 1.65, 2.35],
      [5.45, pY + 3.0, -0.05],
    ],
    0.058,
    3,
    1.1
  );

  // C-201 Tall Overhead Reflux Pipe down to Right Outlet (matches Image 3 right side of C-201)
  addPipeRoute(
    [
      [5.45, pY + 7.95, -0.75],
      [6.35, pY + 7.95, -0.75],
      [6.35, pY + 1.35, -0.75],
      [7.45, pY + 1.35, 0.3],
    ],
    0.056,
    3,
    0.92
  );

  // Zoned Crisp Orange Floor Routing Bays (Exact 3-Zone Floor Loops from Image 3!)
  // Zone Loop A: H-101 Furnace Bay
  addPipeRoute(
    [
      [-7.5, pY + 0.055, 3.85],
      [-7.5, pY + 0.055, -2.5],
      [-3.1, pY + 0.055, -2.5],
      [-3.1, pY + 0.055, 3.85],
      [-7.5, pY + 0.055, 3.85],
    ],
    0.048,
    2,
    0.48
  );
  // Zone Loop B: R-101 & R-102 Reactor Bay
  addPipeRoute(
    [
      [-2.85, pY + 0.055, 3.85],
      [-2.85, pY + 0.055, -3.2],
      [2.2, pY + 0.055, -3.2],
      [2.2, pY + 0.055, 0.6],
      [-0.4, pY + 0.055, 3.85],
      [-2.85, pY + 0.055, 3.85],
    ],
    0.048,
    2,
    0.52
  );
  // Zone Loop C: K-101 & C-201 Bay
  addPipeRoute(
    [
      [0.35, pY + 0.055, 4.1],
      [3.9, pY + 0.055, 0.45],
      [7.45, pY + 0.055, 0.45],
      [7.45, pY + 0.055, 4.1],
      [0.35, pY + 0.055, 4.1],
    ],
    0.048,
    3,
    0.5
  );

  // Fine Steel Pipe Rack Vertical Support Portal Frames
  const rackPostGeo = new THREE.BoxGeometry(0.1, 3.55, 0.1);
  const rackCrossGeo = new THREE.BoxGeometry(0.1, 0.09, 0.85);
  [-4.6, -2.2, 0.2, 2.6, 4.6].forEach((rx) => {
    const p1 = new THREE.Mesh(rackPostGeo, chimneyMat);
    p1.position.set(rx, pY + 1.78, -3.3);
    const p2 = new THREE.Mesh(rackPostGeo, chimneyMat);
    p2.position.set(rx, pY + 1.78, -4.05);
    const cross = new THREE.Mesh(rackCrossGeo, chimneyMat);
    cross.position.set(rx, pY + 3.18, -3.68);
    rootGroup.add(p1, p2, cross);
  });

  // 7. Rear 3-Panel Panoramic AI Control Wall (Sleek Translucent Glass Bezels + Live CanvasTextures)
  const aiWallPanels: AiWallPanelRef[] = [];
  const wallConfigs: {
    kind: 'ERP' | 'PDM' | 'APS';
    x: number;
    z: number;
    rotY: number;
    bezelColor: number;
  }[] = [
    { kind: 'ERP', x: -6.15, z: -7.7, rotY: 0.12, bezelColor: 0x38bdf8 },
    { kind: 'PDM', x: 0.0, z: -8.25, rotY: 0, bezelColor: 0xe11d48 },
    { kind: 'APS', x: 6.15, z: -7.7, rotY: -0.12, bezelColor: 0xf59e0b },
  ];

  for (const cfg of wallConfigs) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 288;
    const ctx = canvas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;

    const boardGroup = new THREE.Group();
    boardGroup.position.set(cfg.x, 5.7, cfg.z);
    boardGroup.rotation.y = cfg.rotY;

    const bezel = new THREE.Mesh(
      new THREE.BoxGeometry(5.85, 3.4, 0.1),
      new THREE.MeshStandardMaterial({
        color: cfg.bezelColor,
        emissive: new THREE.Color(cfg.bezelColor),
        emissiveIntensity: 0.42,
        roughness: 0.25,
        metalness: 0.35,
      })
    );
    boardGroup.add(bezel);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(5.58, 3.14),
      new THREE.MeshBasicMaterial({ map: texture })
    );
    screen.position.z = 0.06;
    boardGroup.add(screen);

    rootGroup.add(boardGroup);
    aiWallPanels.push({ canvas, ctx, texture, kind: cfg.kind });
  }

  // 8. Autonomous Fleet on Glowing Multi-Ring Radar Halos
  const radarRings: RadarRingRef[] = [];

  // 8A. Green Radar Ring Rounded UGV Patrol Vehicle (Front-Left, Image 4)
  const ugvGroup = new THREE.Group();
  ugvGroup.position.set(-6.4, 0, 8.95);
  const ugvRing = createRadarRing(0x22c55e, 1.38);
  ugvGroup.add(ugvRing.group);
  radarRings.push(ugvRing);
  populateRoundedUgvChassis(ugvGroup, 0xf59e0b);
  tagSelectable(ugvGroup, 'fleet-ugv', 'UGV 순찰차량', false);
  rootGroup.add(ugvGroup);

  // 8B. Orange Radar Ring Rounded Articulated Quadruped SPOT Robot (Front-Center, Image 4)
  const quadrupedGroup = new THREE.Group();
  quadrupedGroup.position.set(-2.1, 0, 6.15);
  const qRing = createRadarRing(0xf97316, 1.42);
  quadrupedGroup.add(qRing.group);
  radarRings.push(qRing);
  const quadrupedLegs = populateRoundedSpotModel(quadrupedGroup);
  tagSelectable(quadrupedGroup, 'fleet-spot', '4족 순찰로봇 SPOT', false);
  rootGroup.add(quadrupedGroup);

  // 8C. Orange Radar Ring Sleek Rounded AMR Logistics Robot (Front-Right, Image 4)
  const amrGroup = new THREE.Group();
  amrGroup.position.set(4.8, 0, 7.55);
  const amrRing = createRadarRing(0xf97316, 1.42);
  amrGroup.add(amrRing.group);
  radarRings.push(amrRing);
  populateRoundedAmrModel(amrGroup, false);
  tagSelectable(amrGroup, 'fleet-amr', '물류 AMR 로봇', false);
  rootGroup.add(amrGroup);

  // 8D. Hovering Sleek Rounded Quadcopter Surveillance Drone (Right Airspace, Image 4)
  const droneGroup = new THREE.Group();
  droneGroup.position.set(7.6, 3.2, 2.8);
  const droneRotors = populateRoundedDroneModel(droneGroup);
  tagSelectable(droneGroup, 'fleet-drone', '감시 드론 DRN-01', false);
  rootGroup.add(droneGroup);

  const selectables: THREE.Object3D[] = [
    furnaceGroup,
    r101Group,
    r102Group,
    k101Group,
    c201Group,
    ugvGroup,
    quadrupedGroup,
    amrGroup,
    droneGroup,
  ];

  const labelAnchors = [
    { id: 'core-h101', text: 'H-101 furnace', object: furnaceGroup, yOffset: 0.4 },
    { id: 'core-r101', text: 'R-101', object: r101Group, yOffset: -0.25 },
    { id: 'core-r102', text: 'R-102', object: r102Group, yOffset: 0.35 },
    { id: 'core-k101', text: 'K-101', object: k101Group, yOffset: -0.25 },
    { id: 'core-c201', text: 'C-201', object: c201Group, yOffset: 2.55 },
  ];

  return {
    rootGroup,
    platformTopY,
    concreteMat,
    concreteSideMat,
    furnaceGroup,
    furnaceFlameMesh,
    furnaceFlameMat,
    furnaceLight,
    r101Group,
    r102Group,
    k101Group,
    k101Rotor,
    k101WarningRing,
    k101WarningMat,
    k101BasePos,
    c201Group,
    pipeMaterials,
    flowSpheres,
    flowSphereMat,
    aiWallPanels,
    ugvGroup,
    quadrupedGroup,
    quadrupedLegs,
    amrGroup,
    droneGroup,
    droneRotors,
    radarRings,
    selectables,
    labelAnchors,
  };
}

/**
 * Redraws the 3 rear panoramic AI Control Wall HTML5 CanvasTextures with live store telemetry
 */
export function updateAiWallTextures(panels: AiWallPanelRef[], state: PlantState) {
  for (const p of panels) {
    const { ctx, canvas, kind, texture } = p;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (kind === 'ERP') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#0B1F3A');
      grad.addColorStop(1, '#124675');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#38BDF8';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('ERP · G-HUB AI 통합 현황', 22, 36);

      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const px = 22 + i * 30;
        const py = 90 + Math.sin(i * 0.7 + state.tickCount * 0.2) * 18;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.fillStyle = 'rgba(15,23,42,0.72)';
      ctx.fillRect(22, 136, 224, 126);
      ctx.fillRect(264, 136, 226, 126);

      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('G-Hub 저장량', 38, 166);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`${state.ghubInventoryTon.toLocaleString()} t`, 38, 204);
      ctx.fillStyle = '#4ADE80';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`Fuel: ${state.fuelMode}`, 38, 240);

      ctx.fillStyle = '#94A3B8';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('당일 출하량', 280, 166);
      ctx.fillStyle = state.esdActive ? '#F87171' : '#38BDF8';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`${state.dailyShipmentTon.toLocaleString()} t/d`, 280, 204);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`CO2: ${state.carbonIntensity.toFixed(2)} t/t`, 280, 240);
    } else if (kind === 'PDM') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#440C1D');
      grad.addColorStop(1, '#881337');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(46, 44, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('AI', 36, 51);

      ctx.fillStyle = '#FDA4AF';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('AI 예지보전 · 설비 진단', 80, 50);

      ctx.fillStyle = 'rgba(15,23,42,0.74)';
      ctx.fillRect(22, 86, 468, 178);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('설비 종합 효율 (OEE)', 40, 120);
      ctx.fillStyle = state.oee.total < 85 ? '#F87171' : '#4ADE80';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(`${state.oee.total.toFixed(1)}%`, 40, 162);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('K-101 압축기 진동', 260, 120);
      ctx.fillStyle = state.k101Vibration > 4.5 ? '#EF4444' : '#34D399';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(`${state.k101Vibration.toFixed(1)} mm/s`, 260, 162);

      ctx.fillStyle = state.esdActive ? '#EF4444' : '#FDE68A';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(
        state.esdActive
          ? 'STATUS: ESD EMERGENCY SHUTDOWN'
          : `ACTIVE PdM: ${state.pdmOrders.length}건  |  ALARMS: ${state.alarms.length}건`,
        40,
        226
      );
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#422B06');
      grad.addColorStop(1, '#85530B');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('APS · MES 다크팩토리 관제', 22, 36);

      ctx.fillStyle = 'rgba(15,23,42,0.74)';
      ctx.fillRect(22, 62, 468, 202);

      ctx.fillStyle = '#FDE68A';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(`R-101 반응기 PV / SP`, 40, 96);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(`${state.r101TempPV.toFixed(1)}°C / ${state.r101TempSP.toFixed(1)}°C`, 40, 130);

      ctx.fillStyle = '#FDE68A';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(`플랜트 부하 (LOAD SP)`, 40, 174);
      ctx.fillStyle = '#4ADE80';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(`${state.loadSP.toFixed(1)}%  (${state.scenario})`, 40, 208);

      ctx.fillStyle = '#F59E0B';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(
        `KOSMO Lv.${state.kosmoMetrics.kosmoLevel} · 무인화율 ${state.kosmoMetrics.unmannedRate}%`,
        40,
        246
      );
    }

    texture.needsUpdate = true;
  }
}

/**
 * Builds a composite 3D mesh group for a dynamic asset spawned from Add Palette
 */
export function buildDynamicPaletteAsset(
  id: string,
  kind: PaletteAssetKind,
  label: string
): THREE.Group {
  const group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.28, metalness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.5 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.38, metalness: 0.35 });

  if (kind === 'Reactor') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.65, 0.35, 20), dark);
    base.position.y = 0.18;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.2, 22), metal);
    cyl.position.y = 1.45;
    cyl.castShadow = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 12), orange);
    dome.position.y = 2.55;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.57, 0.04, 8, 22), dark);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.5;
    group.add(base, cyl, dome, ring);
  } else if (kind === 'Compressor') {
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.45, 0.95), dark);
    s1.position.set(-0.5, 0.22, 0);
    const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.45, 0.95), dark);
    s2.position.set(0.5, 0.22, 0);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.5, 22), metal);
    drum.rotation.z = Math.PI / 2;
    drum.position.y = 0.78;
    drum.castShadow = true;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.15, 16), orange);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(-0.82, 0.78, 0);
    group.add(s1, s2, drum, wheel);
  } else if (kind === 'Tank') {
    const tankMat = new THREE.MeshStandardMaterial({ color: 0xe2b887, roughness: 0.55, metalness: 0.25 });
    const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.55, 10);
    [
      [-0.45, 0.27, 0.45],
      [0.45, 0.27, 0.45],
      [-0.45, 0.27, -0.45],
      [0.45, 0.27, -0.45],
    ].forEach(([lx, ly, lz]) => {
      const l = new THREE.Mesh(legGeo, dark);
      l.position.set(lx, ly, lz);
      group.add(l);
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 1.45, 24), tankMat);
    body.position.y = 1.2;
    body.castShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.74, 0.35, 24), dark);
    cap.position.y = 2.08;
    group.add(body, cap);
  } else if (kind === 'Robot') {
    const ring = createRadarRing(0xf97316, 1.08);
    group.add(ring.group);
    group.userData.quadrupedLegs = populateRoundedSpotModel(group);
  } else if (kind === 'Drone') {
    const rotors = populateRoundedDroneModel(group);
    group.userData.droneRotors = rotors;
  } else if (kind === 'Pump') {
    const pumpBlue = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.34, metalness: 0.48 });
    const skid = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.2, 0.85), dark);
    skid.position.y = 0.1;
    skid.castShadow = true;
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.72, 18), pumpBlue);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(-0.28, 0.52, 0);
    motor.castShadow = true;
    const volute = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.28, 20), metal);
    volute.rotation.x = Math.PI / 2;
    volute.position.set(0.38, 0.54, 0);
    volute.castShadow = true;
    const discharge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.48, 12), orange);
    discharge.position.set(0.38, 0.92, 0);
    group.add(skid, motor, volute, discharge);
  } else if (kind === 'AMR') {
    const ring = createRadarRing(0xf59e0b, 1.15);
    group.add(ring.group);
    populateRoundedAmrModel(group, false);
  } else if (kind === 'SafetyPLC') {
    const ring = createRadarRing(0xef4444, 0.92);
    group.add(ring.group);
    const cabMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.38, metalness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 0.66), dark);
    plinth.position.y = 0.09;
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.55, 0.58), cabMat);
    cabinet.position.y = 0.95;
    cabinet.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.6), trimMat);
    stripe.position.y = 1.52;
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.32, 0.04),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x22c55e, emissiveIntensity: 0.9 })
    );
    screen.position.set(0, 1.15, 0.29);
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.26, 12),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 1.6 })
    );
    beacon.position.set(0, 1.85, 0);
    group.add(plinth, cabinet, stripe, screen, beacon);
  } else {
    const ring = createRadarRing(0x22c55e, 0.78);
    group.add(ring.group);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 1.65, 14), dark);
    mast.position.y = 0.82;
    mast.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.34), metal);
    head.position.y = 1.72;
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 1.8 })
    );
    led.position.set(0, 1.98, 0);
    group.add(mast, head, led);
  }

  tagSelectable(group, id, label, true);
  return group;
}

export interface GHubStorageRefs {
  rootGroup: THREE.Group;
  concreteMat: THREE.MeshStandardMaterial;
  concreteSideMat: THREE.MeshStandardMaterial;
  tk01Group: THREE.Group;
  tk02Group: THREE.Group;
  manifoldGroup: THREE.Group;
  patrolRobotGroup: THREE.Group;
  radarRing: RadarRingRef;
  tk01LiquidMesh: THREE.Mesh;
  tk02LiquidMesh: THREE.Mesh;
  tk01MeniscusMesh: THREE.Mesh;
  tk02MeniscusMesh: THREE.Mesh;
  liquidMat: THREE.MeshStandardMaterial;
  liquidBaseY: number;
  liquidMaxH: number;
  pipeMat: THREE.MeshStandardMaterial;
  flowSpheres: FlowSphereRef[];
  flowSphereMat: THREE.MeshStandardMaterial;
  selectables: THREE.Object3D[];
  labelAnchors: { id: string; text: string; object: THREE.Object3D; yOffset: number }[];
}

/**
 * Builds the G-Hub Propane Storage Bay (GH-TK01 & GH-TK02 cutaway tanks with live propane level + manifold + patrol robot)
 */
export function buildGHubStorageBay(scene: THREE.Scene): GHubStorageRefs {
  const rootGroup = new THREE.Group();
  rootGroup.visible = false;
  scene.add(rootGroup);

  const platformTopY = 0.32;
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xeaeef3,
    roughness: 0.86,
    metalness: 0.04,
  });
  const concreteSideMat = new THREE.MeshStandardMaterial({
    color: 0xb6bfcc,
    roughness: 0.88,
    metalness: 0.06,
  });
  const shellMetalMat = new THREE.MeshStandardMaterial({
    color: 0xdce2ea,
    roughness: 0.28,
    metalness: 0.68,
    side: THREE.DoubleSide,
  });
  const cutawayGlassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.55,
  });
  const safetyOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xea580c,
    roughness: 0.38,
    metalness: 0.32,
  });
  const pipeMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    roughness: 0.3,
    metalness: 0.42,
    emissive: new THREE.Color(0x000000),
  });
  const liquidMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    emissive: new THREE.Color(0x0284c7),
    emissiveIntensity: 0.55,
    roughness: 0.2,
    metalness: 0.15,
    transparent: true,
    opacity: 0.86,
  });

  // Concrete Storage Plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.6, platformTopY, 10.6), [
    concreteSideMat,
    concreteSideMat,
    concreteMat,
    concreteSideMat,
    concreteSideMat,
    concreteSideMat,
  ]);
  plinth.position.set(0, platformTopY / 2, 0.2);
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  rootGroup.add(plinth);

  const liquidBaseY = 0.52;
  const liquidMaxH = 4.65;
  const tankRadius = 2.65;
  const tankHeight = 5.1;

  const buildCutawayTank = (id: string, label: string, x: number, z: number) => {
    const group = new THREE.Group();
    group.position.set(x, platformTopY, z);

    // Concrete & steel foundation ring
    const baseRing = new THREE.Mesh(
      new THREE.CylinderGeometry(tankRadius + 0.16, tankRadius + 0.26, 0.48, 36),
      darkMetalMat
    );
    baseRing.position.y = 0.24;
    baseRing.castShadow = true;
    baseRing.receiveShadow = true;
    group.add(baseRing);

    // Solid rear 220° insulated metallic shell (leaves 140° front cutaway facing camera!)
    const rearWall = new THREE.Mesh(
      new THREE.CylinderGeometry(
        tankRadius,
        tankRadius,
        tankHeight,
        36,
        1,
        true,
        Math.PI * 0.42,
        Math.PI * 1.32
      ),
      shellMetalMat
    );
    rearWall.position.y = 0.48 + tankHeight / 2;
    rearWall.castShadow = true;
    rearWall.receiveShadow = true;
    group.add(rearWall);

    // Translucent glass cutaway front window revealing live propane liquid
    const frontGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(
        tankRadius + 0.01,
        tankRadius + 0.01,
        tankHeight,
        28,
        1,
        true,
        -Math.PI * 0.26,
        Math.PI * 0.68
      ),
      cutawayGlassMat
    );
    frontGlass.position.y = 0.48 + tankHeight / 2;
    group.add(frontGlass);

    // Horizontal structural stiffener rings
    [0.12, 0.5, 0.92].forEach((f) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(tankRadius + 0.03, 0.05, 10, 40),
        darkMetalMat
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.48 + tankHeight * f;
      group.add(ring);
    });

    // Domed cryogenic roof + top safety relief nozzle
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(tankRadius, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2.2),
      shellMetalMat
    );
    dome.scale.set(1, 0.48, 1);
    dome.position.y = 0.48 + tankHeight;
    dome.castShadow = true;
    group.add(dome);

    const roofValve = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.62, 14), safetyOrangeMat);
    roofValve.position.y = 0.48 + tankHeight + 1.35;
    group.add(roofValve);

    // Side access stair tower
    const frame = buildStructuralFrame(0.95, 0.95, tankHeight + 0.4, 3, darkMetalMat, safetyOrangeMat);
    frame.position.set(x < 0 ? -tankRadius - 0.65 : tankRadius + 0.65, 0, -0.2);
    group.add(frame);

    // Inner animated Liquid Propane cylinder (unit height 1.0 scaled smoothly by scale.y)
    const liquidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(tankRadius - 0.16, tankRadius - 0.16, 1.0, 32),
      liquidMat
    );
    liquidMesh.scale.y = liquidMaxH * 0.78;
    liquidMesh.position.y = liquidBaseY + (liquidMaxH * 0.78) / 2;
    group.add(liquidMesh);

    // Bright surface meniscus ring on top of liquid propane
    const meniscusMesh = new THREE.Mesh(
      new THREE.RingGeometry(tankRadius - 0.34, tankRadius - 0.14, 32),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    meniscusMesh.rotation.x = -Math.PI / 2;
    meniscusMesh.position.y = liquidBaseY + liquidMaxH * 0.78 + 0.02;
    group.add(meniscusMesh);

    tagSelectable(group, id, label, false);
    rootGroup.add(group);
    return { group, liquidMesh, meniscusMesh };
  };

  const tk01 = buildCutawayTank('ghub-tk01', 'GH-TK01', -3.75, -0.55);
  const tk02 = buildCutawayTank('ghub-tk02', 'GH-TK02', 3.75, -0.55);

  // Center-Front G-Hub Inlet/Outlet Valve Manifold Skid
  const manifoldGroup = new THREE.Group();
  manifoldGroup.position.set(0, platformTopY, 3.1);
  const skidBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 1.8), darkMetalMat);
  skidBase.position.y = 0.12;
  skidBase.castShadow = true;
  manifoldGroup.add(skidBase);

  [-1.1, 0, 1.1].forEach((vx) => {
    const valveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.65, 16), safetyOrangeMat);
    valveBody.position.set(vx, 0.65, 0);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 8, 18), darkMetalMat);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(vx, 1.05, 0);
    manifoldGroup.add(valveBody, wheel);
  });
  tagSelectable(manifoldGroup, 'ghub-manifold', 'G-HUB 매니폴드', false);
  rootGroup.add(manifoldGroup);

  // Transfer Piping & Flow Spheres connecting GH-TK01 <-> Manifold <-> GH-TK02
  const flowSpheres: FlowSphereRef[] = [];
  const flowSphereMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const flowSphereGeo = new THREE.SphereGeometry(0.1, 10, 10);

  const addStoragePipe = (pts: [number, number, number][], mat: THREE.Material, spheres = 3) => {
    const vectors = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.05);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 10, 0.085, 10, false), mat);
    tube.castShadow = true;
    rootGroup.add(tube);

    for (let i = 0; i < spheres; i++) {
      const m = new THREE.Mesh(flowSphereGeo, flowSphereMat);
      rootGroup.add(m);
      flowSpheres.push({ mesh: m, curve, t: i / spheres, speedMult: 0.9 });
    }
  };

  // Blue cryogenic liquid feed header
  addStoragePipe(
    [
      [-3.75, platformTopY + 0.85, 2.0],
      [-3.75, platformTopY + 0.85, 3.1],
      [-1.1, platformTopY + 0.85, 3.1],
      [1.1, platformTopY + 0.85, 3.1],
      [3.75, platformTopY + 0.85, 3.1],
      [3.75, platformTopY + 0.85, 2.0],
    ],
    pipeMat,
    5
  );
  // Overhead vapor-balance equalizer pipe (orange)
  addStoragePipe(
    [
      [-3.75, platformTopY + 6.95, -0.55],
      [-3.75, platformTopY + 7.55, -0.55],
      [3.75, platformTopY + 7.55, -0.55],
      [3.75, platformTopY + 6.95, -0.55],
    ],
    safetyOrangeMat,
    3
  );

  // Autonomous Rounded Gas-Leak Patrol Robot in front of storage bay
  const patrolRobotGroup = new THREE.Group();
  patrolRobotGroup.position.set(0, 0, 6.15);
  const radarRing = createRadarRing(0x22c55e, 1.35);
  patrolRobotGroup.add(radarRing.group);
  populateRoundedUgvChassis(patrolRobotGroup, 0x0ea5e9);
  tagSelectable(patrolRobotGroup, 'ghub-robot', '저장동 가스순찰 로봇', false);
  rootGroup.add(patrolRobotGroup);

  const selectables: THREE.Object3D[] = [
    tk01.group,
    tk02.group,
    manifoldGroup,
    patrolRobotGroup,
  ];

  const labelAnchors = [
    { id: 'ghub-tk01', text: 'GH-TK01', object: tk01.group, yOffset: 6.3 },
    { id: 'ghub-tk02', text: 'GH-TK02', object: tk02.group, yOffset: 6.3 },
    { id: 'ghub-manifold', text: 'G-HUB 매니폴드', object: manifoldGroup, yOffset: 1.5 },
  ];

  return {
    rootGroup,
    concreteMat,
    concreteSideMat,
    tk01Group: tk01.group,
    tk02Group: tk02.group,
    manifoldGroup,
    patrolRobotGroup,
    radarRing,
    tk01LiquidMesh: tk01.liquidMesh,
    tk02LiquidMesh: tk02.liquidMesh,
    tk01MeniscusMesh: tk01.meniscusMesh,
    tk02MeniscusMesh: tk02.meniscusMesh,
    liquidMat,
    liquidBaseY,
    liquidMaxH,
    pipeMat,
    flowSpheres,
    flowSphereMat,
    selectables,
    labelAnchors,
  };
}
