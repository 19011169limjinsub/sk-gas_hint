import * as THREE from 'three';
import {
  FlowSphereRef,
  RadarRingRef,
  buildStructuralFrame,
  createRadarRing,
  createRoundedBoxGeo,
  populateRoundedDroneModel,
  populateRoundedSpotModel,
  populateRoundedUgvChassis,
  tagSelectable,
} from './pdhSceneBuilders';

export interface KetSceneRefs {
  rootGroup: THREE.Group;
  concreteMat: THREE.MeshStandardMaterial;
  concreteSideMat: THREE.MeshStandardMaterial;
  lng01Group: THREE.Group;
  lng02Group: THREE.Group;
  orvGroup: THREE.Group;
  bogGroup: THREE.Group;
  bogRotor: THREE.Group;
  lng01LiquidMesh: THREE.Mesh;
  lng02LiquidMesh: THREE.Mesh;
  liquidBaseY: number;
  liquidMaxH: number;
  pipeMat: THREE.MeshStandardMaterial;
  flowSpheres: FlowSphereRef[];
  flowSphereMat: THREE.MeshStandardMaterial;
  patrolRobotGroup: THREE.Group;
  patrolRobotLegs: THREE.Object3D[];
  droneGroup: THREE.Group;
  droneRotors: THREE.Object3D[];
  radarRings: RadarRingRef[];
  selectables: THREE.Object3D[];
  labelAnchors: { id: string; text: string; object: THREE.Object3D; yOffset: number }[];
}

export interface GpsSceneRefs {
  rootGroup: THREE.Group;
  concreteMat: THREE.MeshStandardMaterial;
  concreteSideMat: THREE.MeshStandardMaterial;
  gtGroup: THREE.Group;
  gtCombustionMat: THREE.MeshStandardMaterial;
  gtRotor: THREE.Group;
  hrsgGroup: THREE.Group;
  stGroup: THREE.Group;
  stRotor: THREE.Group;
  ctGroup: THREE.Group;
  ctFans: THREE.Object3D[];
  steamPuffs: { mesh: THREE.Mesh; baseY: number; phase: number }[];
  pipeMat: THREE.MeshStandardMaterial;
  flowSpheres: FlowSphereRef[];
  flowSphereMat: THREE.MeshStandardMaterial;
  patrolRobotGroup: THREE.Group;
  droneGroup: THREE.Group;
  droneRotors: THREE.Object3D[];
  radarRings: RadarRingRef[];
  selectables: THREE.Object3D[];
  labelAnchors: { id: string; text: string; object: THREE.Object3D; yOffset: number }[];
}

/**
 * Builds the dedicated KET Korea Energy Terminal 3D Internal Scene:
 * - 2 full-containment cryogenic LNG domed cylindrical tanks (LNG-TK01, LNG-TK02) with cutaway -162°C liquid gauge
 * - ORV-301 Open-Rack Seawater Vaporizer finned heat-exchanger bank
 * - BOG-K301 Boil-Off Gas High-Pressure Compressor Skid
 * - Cryogenic cyan-blue transfer pipe network + rounded KET autonomous robot & drone
 */
export function buildKetTerminalBay(scene: THREE.Scene): KetSceneRefs {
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
  const cryoWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.28,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xd8e0ea,
    roughness: 0.28,
    metalness: 0.68,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.46,
    metalness: 0.52,
  });
  const cryoCyanMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.28,
    metalness: 0.36,
    emissive: new THREE.Color(0x000000),
  });
  const safetyTealMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5e9,
    roughness: 0.36,
    metalness: 0.28,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    roughness: 0.14,
    metalness: 0.1,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const liquidMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: new THREE.Color(0x0891b2),
    emissiveIntensity: 0.6,
    roughness: 0.18,
    transparent: true,
    opacity: 0.88,
  });

  // Architectural Concrete Process Plinth (identical footprint to PDH/G-HUB so shared perimeter lanes align)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.8, platformTopY, 10.6), [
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

  const liquidBaseY = 0.48;
  const liquidMaxH = 4.25;
  const tankR = 2.35;
  const tankH = 4.7;

  const buildLngTank = (id: string, label: string, x: number, z: number) => {
    const group = new THREE.Group();
    group.position.set(x, platformTopY, z);

    // Reinforced pre-stressed concrete foundation ring
    const base = new THREE.Mesh(new THREE.CylinderGeometry(tankR + 0.2, tankR + 0.28, 0.44, 32), darkMetalMat);
    base.position.y = 0.22;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    // Outer white cryogenic concrete-steel containment wall (with front cutaway viewport)
    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(tankR, tankR, tankH, 32, 1, true, Math.PI * 0.36, Math.PI * 1.44),
      cryoWhiteMat
    );
    wall.position.y = 0.44 + tankH / 2;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // Front frost-glass level viewport
    const windowGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(tankR + 0.015, tankR + 0.015, tankH, 22, 1, true, -Math.PI * 0.2, Math.PI * 0.56),
      glassMat
    );
    windowGlass.position.y = 0.44 + tankH / 2;
    group.add(windowGlass);

    // Vertical prestressed ribs & horizontal stiffening bands
    [0.14, 0.48, 0.84].forEach((f) => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(tankR + 0.04, 0.045, 8, 34), darkMetalMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.44 + tankH * f;
      group.add(band);
    });

    // Domed LNG containment roof matching external KET silos
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(tankR + 0.02, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2.1),
      cryoWhiteMat
    );
    dome.scale.set(1, 0.46, 1);
    dome.position.y = 0.44 + tankH;
    dome.castShadow = true;
    group.add(dome);

    // Top pump column head & boil-off gas relief turret
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.58, 16), safetyTealMat);
    turret.position.y = 0.44 + tankH + 1.15;
    group.add(turret);

    // Side access stairway tower
    const tower = buildStructuralFrame(0.86, 0.86, tankH + 0.4, 3, darkMetalMat, safetyTealMat);
    tower.position.set(-tankR - 0.58, 0, 0.1);
    group.add(tower);

    // Animated internal -162°C cryogenic LNG liquid column
    const liquidMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(tankR - 0.18, tankR - 0.18, 1.0, 28),
      liquidMat
    );
    liquidMesh.scale.y = liquidMaxH * 0.78;
    liquidMesh.position.y = liquidBaseY + (liquidMaxH * 0.78) / 2;
    group.add(liquidMesh);

    tagSelectable(group, id, label, false);
    rootGroup.add(group);
    return { group, liquidMesh };
  };

  const lng01 = buildLngTank('ket-lng01', 'LNG-TK01', -4.4, -0.9);
  const lng02 = buildLngTank('ket-lng02', 'LNG-TK02', 1.5, -0.9);

  // ORV-301 Open-Rack Seawater Vaporizer Bank (Front-Center)
  const orvGroup = new THREE.Group();
  orvGroup.position.set(-1.8, platformTopY, 3.0);
  const orvBasin = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.42, 2.1), darkMetalMat);
  orvBasin.position.y = 0.21;
  orvBasin.castShadow = true;
  orvGroup.add(orvBasin);

  // 4 Finned vertical aluminum vaporization panels + seawater header troughs
  const panelGeo = new THREE.BoxGeometry(4.4, 1.75, 0.14);
  const troughGeo = new THREE.CylinderGeometry(0.11, 0.11, 4.5, 12);
  troughGeo.rotateZ(Math.PI / 2);
  [-0.65, -0.22, 0.22, 0.65].forEach((pz) => {
    const panel = new THREE.Mesh(panelGeo, silverMetalMat);
    panel.position.set(0, 1.3, pz);
    panel.castShadow = true;
    const trough = new THREE.Mesh(troughGeo, safetyTealMat);
    trough.position.set(0, 2.22, pz);
    orvGroup.add(panel, trough);
  });
  tagSelectable(orvGroup, 'ket-orv301', 'ORV-301 기화기', false);
  rootGroup.add(orvGroup);

  // BOG-K301 Boil-Off Gas Compressor Skid (Right Side)
  const bogGroup = new THREE.Group();
  bogGroup.position.set(5.5, platformTopY, 1.6);
  const bogSkid = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.26, 2.4), darkMetalMat);
  bogSkid.position.y = 0.13;
  bogSkid.castShadow = true;
  bogGroup.add(bogSkid);

  const bogDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 2.35, 24), silverMetalMat);
  bogDrum.rotation.z = Math.PI / 2;
  bogDrum.position.set(0, 1.12, -0.35);
  bogDrum.castShadow = true;
  bogGroup.add(bogDrum);

  const bogScrubber = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 2.3, 20), cryoWhiteMat);
  bogScrubber.position.set(0.95, 1.38, 0.55);
  bogScrubber.castShadow = true;
  bogGroup.add(bogScrubber);

  const bogRotor = new THREE.Group();
  bogRotor.position.set(-1.26, 1.12, -0.35);
  const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.16, 16), safetyTealMat);
  rotorHub.rotation.z = Math.PI / 2;
  const rotorFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.52, 0.1), darkMetalMat);
  bogRotor.add(rotorHub, rotorFin);
  bogGroup.add(bogRotor);

  tagSelectable(bogGroup, 'ket-bog301', 'BOG-K301 압축기', false);
  rootGroup.add(bogGroup);

  // Cryogenic Blue Transfer Piping + Animated Glowing Flow Spheres
  const flowSpheres: FlowSphereRef[] = [];
  const flowSphereMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: new THREE.Color(0x38bdf8),
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const flowSphereGeo = new THREE.SphereGeometry(0.1, 10, 10);

  const addKetPipe = (pts: [number, number, number][], spheres = 3) => {
    const vectors = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.05);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 10, 0.075, 10, false), cryoCyanMat);
    tube.castShadow = true;
    rootGroup.add(tube);
    for (let i = 0; i < spheres; i++) {
      const m = new THREE.Mesh(flowSphereGeo, flowSphereMat);
      rootGroup.add(m);
      flowSpheres.push({ mesh: m, curve, t: i / spheres, speedMult: 0.95 });
    }
  };

  // LNG Tank Roof BOG Collector -> BOG-K301
  addKetPipe(
    [
      [-4.4, platformTopY + 6.45, -0.9],
      [-4.4, platformTopY + 7.1, -0.9],
      [1.5, platformTopY + 7.1, -0.9],
      [5.5, platformTopY + 7.1, -0.9],
      [5.5, platformTopY + 2.0, 1.25],
    ],
    4
  );
  // LNG Tank Bottom Sendout -> ORV-301 Vaporizer -> Export Header
  addKetPipe(
    [
      [-4.4, platformTopY + 0.95, 1.4],
      [-4.4, platformTopY + 0.95, 3.0],
      [-1.8, platformTopY + 0.95, 3.0],
      [1.5, platformTopY + 0.95, 3.0],
      [1.5, platformTopY + 0.95, 1.4],
    ],
    4
  );
  addKetPipe(
    [
      [0.8, platformTopY + 2.25, 3.0],
      [3.8, platformTopY + 2.25, 3.0],
      [5.5, platformTopY + 2.25, 1.6],
    ],
    3
  );

  // Rounded KET Autonomous Patrol SPOT Robot & Aerial Drone
  const radarRings: RadarRingRef[] = [];
  const patrolRobotGroup = new THREE.Group();
  patrolRobotGroup.position.set(-2.2, 0, 6.15);
  const robotRing = createRadarRing(0x0ea5e9, 1.38);
  patrolRobotGroup.add(robotRing.group);
  radarRings.push(robotRing);
  const patrolRobotLegs = populateRoundedSpotModel(patrolRobotGroup);
  tagSelectable(patrolRobotGroup, 'ket-robot', 'KET 극저온 순찰로봇', false);
  rootGroup.add(patrolRobotGroup);

  const droneGroup = new THREE.Group();
  droneGroup.position.set(6.8, 4.4, 2.2);
  const droneRotors = populateRoundedDroneModel(droneGroup);
  tagSelectable(droneGroup, 'ket-drone', 'KET 가스감시 드론', false);
  rootGroup.add(droneGroup);

  const selectables: THREE.Object3D[] = [
    lng01.group,
    lng02.group,
    orvGroup,
    bogGroup,
    patrolRobotGroup,
    droneGroup,
  ];
  const labelAnchors = [
    { id: 'ket-lng01', text: 'LNG-TK01 (-162°C)', object: lng01.group, yOffset: 6.2 },
    { id: 'ket-lng02', text: 'LNG-TK02 (-162°C)', object: lng02.group, yOffset: 6.2 },
    { id: 'ket-orv301', text: 'ORV-301 기화기', object: orvGroup, yOffset: 2.5 },
    { id: 'ket-bog301', text: 'BOG-K301 압축기', object: bogGroup, yOffset: 2.6 },
  ];

  return {
    rootGroup,
    concreteMat,
    concreteSideMat,
    lng01Group: lng01.group,
    lng02Group: lng02.group,
    orvGroup,
    bogGroup,
    bogRotor,
    lng01LiquidMesh: lng01.liquidMesh,
    lng02LiquidMesh: lng02.liquidMesh,
    liquidBaseY,
    liquidMaxH,
    pipeMat: cryoCyanMat,
    flowSpheres,
    flowSphereMat,
    patrolRobotGroup,
    patrolRobotLegs,
    droneGroup,
    droneRotors,
    radarRings,
    selectables,
    labelAnchors,
  };
}

/**
 * Builds the dedicated GPS Ulsan Combined-Cycle Power Plant 3D Internal Scene:
 * - GT-401 LNG/LPG Dual-Fuel Gas Turbine Generator with glowing combustion viewport & intake filter house
 * - HRSG-401 Heat Recovery Steam Generator with twin tall exhaust stacks (matching external GPS silhouette!)
 * - ST-401 Steam Turbine Generator Hall & high-voltage transformer
 * - CT-401 3-Cell Induced-Draft Cooling Tower with spinning fans & rising steam puffs
 * - Golden-amber power/steam bus conduits + rounded GPS patrol UGV & drone
 */
export function buildGpsPowerPlantBay(scene: THREE.Scene): GpsSceneRefs {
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
  const hallWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.34,
    metalness: 0.18,
  });
  const silverMetalMat = new THREE.MeshStandardMaterial({
    color: 0xd4dce6,
    roughness: 0.28,
    metalness: 0.68,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: 0x3b4859,
    roughness: 0.45,
    metalness: 0.52,
  });
  const powerAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.32,
    metalness: 0.4,
    emissive: new THREE.Color(0x000000),
  });
  const redBandMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.42,
    metalness: 0.2,
  });

  // Architectural Concrete Process Plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(16.8, platformTopY, 10.6), [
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

  // 1. GT-401 Dual-Fuel Gas Turbine Generator (Left)
  const gtGroup = new THREE.Group();
  gtGroup.position.set(-4.8, platformTopY, 0.8);

  const gtBase = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 3.0), darkSlateMat);
  gtBase.position.y = 0.16;
  gtBase.castShadow = true;
  gtGroup.add(gtBase);

  // Elevated air intake filter house
  const intake = new THREE.Mesh(createRoundedBoxGeo(1.3, 1.9, 2.2, 0.12, 0.04), hallWhiteMat);
  intake.position.set(-1.35, 1.95, 0);
  intake.castShadow = true;
  gtGroup.add(intake);

  // Cylindrical gas turbine casing + glowing combustion viewport
  const gtCasing = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 2.75, 26), silverMetalMat);
  gtCasing.rotation.z = Math.PI / 2;
  gtCasing.position.set(0.55, 1.35, 0);
  gtCasing.castShadow = true;
  gtGroup.add(gtCasing);

  const gtCombustionMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 1.9,
    roughness: 0.18,
  });
  const combustorWindow = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.56, 22), gtCombustionMat);
  combustorWindow.rotation.z = Math.PI / 2;
  combustorWindow.position.set(0.35, 1.35, 0);
  gtGroup.add(combustorWindow);

  const gtRotor = new THREE.Group();
  gtRotor.position.set(1.98, 1.35, 0);
  const gtHub = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 16), powerAmberMat);
  gtHub.rotation.z = Math.PI / 2;
  const gtBlade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.1), darkSlateMat);
  gtRotor.add(gtHub, gtBlade);
  gtGroup.add(gtRotor);

  tagSelectable(gtGroup, 'gps-gt401', 'GT-401 가스터빈', false);
  rootGroup.add(gtGroup);

  // 2. HRSG-401 Heat Recovery Steam Generator + Twin Tall Exhaust Stacks (Center-Rear, matching external GPS!)
  const hrsgGroup = new THREE.Group();
  hrsgGroup.position.set(-0.6, platformTopY, -0.7);

  const hrsgBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.3, 3.8), hallWhiteMat);
  hrsgBody.position.y = 1.65;
  hrsgBody.castShadow = true;
  hrsgBody.receiveShadow = true;
  hrsgGroup.add(hrsgBody);

  // High-pressure steam drum atop HRSG
  const steamDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 3.0, 20), silverMetalMat);
  steamDrum.rotation.z = Math.PI / 2;
  steamDrum.position.set(0, 3.72, 0.95);
  steamDrum.castShadow = true;
  hrsgGroup.add(steamDrum);

  // Twin tall silver exhaust stacks with aviation warning stripes
  [-0.85, 0.85].forEach((sx) => {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 4.4, 22), silverMetalMat);
    stack.position.set(sx, 5.4, -0.8);
    stack.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.45, 0.45, 22), redBandMat);
    stripe.position.set(sx, 7.1, -0.8);
    hrsgGroup.add(stack, stripe);
  });

  const hrsgFrame = buildStructuralFrame(0.95, 0.95, 3.6, 2, darkSlateMat, powerAmberMat);
  hrsgFrame.position.set(2.15, 0, -0.5);
  hrsgGroup.add(hrsgFrame);

  tagSelectable(hrsgGroup, 'gps-hrsg401', 'HRSG-401 배열회수보일러', false);
  rootGroup.add(hrsgGroup);

  // 3. ST-401 Steam Turbine Generator & Step-Up Transformer (Front-Center-Right)
  const stGroup = new THREE.Group();
  stGroup.position.set(2.6, platformTopY, 2.1);

  const stPedestal = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.4, 2.2), darkSlateMat);
  stPedestal.position.y = 0.2;
  stPedestal.castShadow = true;
  stGroup.add(stPedestal);

  const stBody = new THREE.Mesh(createRoundedBoxGeo(2.4, 1.35, 1.55, 0.16, 0.05), hallWhiteMat);
  stBody.position.set(-0.3, 1.05, 0);
  stBody.castShadow = true;
  stGroup.add(stBody);

  // High-voltage transformer with ceramic insulators
  const xfmr = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 1.2), darkSlateMat);
  xfmr.position.set(1.25, 0.96, 0);
  xfmr.castShadow = true;
  stGroup.add(xfmr);
  [-0.3, 0, 0.3].forEach((iz) => {
    const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.55, 10), powerAmberMat);
    bushing.position.set(1.25, 1.75, iz);
    stGroup.add(bushing);
  });

  const stRotor = new THREE.Group();
  stRotor.position.set(-1.55, 1.05, 0);
  const stHub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.16, 14), powerAmberMat);
  stHub.rotation.z = Math.PI / 2;
  const stFin = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.48, 0.09), darkSlateMat);
  stRotor.add(stHub, stFin);
  stGroup.add(stRotor);

  tagSelectable(stGroup, 'gps-st401', 'ST-401 증기터빈', false);
  rootGroup.add(stGroup);

  // 4. CT-401 3-Cell Induced-Draft Cooling Tower Bank (Far Right, matching external GPS!)
  const ctGroup = new THREE.Group();
  ctGroup.position.set(5.7, platformTopY, -0.9);

  const ctHousing = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 6.2), darkSlateMat);
  ctHousing.position.y = 1.2;
  ctHousing.castShadow = true;
  ctHousing.receiveShadow = true;
  ctGroup.add(ctHousing);

  const ctFans: THREE.Object3D[] = [];
  const steamPuffs: { mesh: THREE.Mesh; baseY: number; phase: number }[] = [];
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.95,
    transparent: true,
    opacity: 0.62,
  });
  const puffGeo = new THREE.SphereGeometry(0.45, 10, 8);

  [-1.95, 0, 1.95].forEach((cz, idx) => {
    const shroud = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.88, 0.72, 20), hallWhiteMat);
    shroud.position.set(0, 2.75, cz);
    shroud.castShadow = true;
    ctGroup.add(shroud);

    const fan = new THREE.Group();
    fan.position.set(0, 2.78, cz);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.06, 0.16), silverMetalMat);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 1.25), silverMetalMat);
    fan.add(b1, b2);
    ctGroup.add(fan);
    ctFans.push(fan);

    const puff = new THREE.Mesh(puffGeo, puffMat);
    puff.position.set(0, 3.4, cz);
    puff.userData.noOutline = true;
    ctGroup.add(puff);
    steamPuffs.push({ mesh: puff, baseY: 3.35, phase: idx * 0.34 });
  });

  tagSelectable(ctGroup, 'gps-ct401', 'CT-401 냉각탑', false);
  rootGroup.add(ctGroup);

  // Steam & High-Voltage Power Transfer Piping + Animated Flow Spheres
  const flowSpheres: FlowSphereRef[] = [];
  const flowSphereMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 1.9,
    roughness: 0.2,
  });
  const flowSphereGeo = new THREE.SphereGeometry(0.1, 10, 10);

  const addGpsPipe = (pts: [number, number, number][], spheres = 3) => {
    const vectors = pts.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const curve = new THREE.CatmullRomCurve3(vectors, false, 'catmullrom', 0.05);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 10, 0.08, 10, false), powerAmberMat);
    tube.castShadow = true;
    rootGroup.add(tube);
    for (let i = 0; i < spheres; i++) {
      const m = new THREE.Mesh(flowSphereGeo, flowSphereMat);
      rootGroup.add(m);
      flowSpheres.push({ mesh: m, curve, t: i / spheres, speedMult: 1.05 });
    }
  };

  // GT-401 Exhaust -> HRSG-401 -> ST-401 Steam Header -> CT-401 Condenser Loop
  addGpsPipe(
    [
      [-2.8, platformTopY + 1.4, 0.8],
      [-2.1, platformTopY + 1.4, -0.7],
      [-0.6, platformTopY + 3.7, 0.25],
      [2.3, platformTopY + 3.7, 0.25],
      [2.3, platformTopY + 1.65, 2.1],
    ],
    4
  );
  addGpsPipe(
    [
      [3.8, platformTopY + 1.2, 2.1],
      [5.7, platformTopY + 1.2, 2.1],
      [5.7, platformTopY + 1.2, 0.8],
    ],
    3
  );

  // Rounded GPS Patrol UGV & Aerial Inspection Drone
  const radarRings: RadarRingRef[] = [];
  const patrolRobotGroup = new THREE.Group();
  patrolRobotGroup.position.set(-1.5, 0, 6.15);
  const robotRing = createRadarRing(0xf59e0b, 1.38);
  patrolRobotGroup.add(robotRing.group);
  radarRings.push(robotRing);
  populateRoundedUgvChassis(patrolRobotGroup, 0xf59e0b);
  tagSelectable(patrolRobotGroup, 'gps-robot', 'GPS 발전동 순찰 UGV', false);
  rootGroup.add(patrolRobotGroup);

  const droneGroup = new THREE.Group();
  droneGroup.position.set(6.5, 4.6, 2.4);
  const droneRotors = populateRoundedDroneModel(droneGroup);
  tagSelectable(droneGroup, 'gps-drone', 'GPS 연돌감시 드론', false);
  rootGroup.add(droneGroup);

  const selectables: THREE.Object3D[] = [
    gtGroup,
    hrsgGroup,
    stGroup,
    ctGroup,
    patrolRobotGroup,
    droneGroup,
  ];
  const labelAnchors = [
    { id: 'gps-gt401', text: 'GT-401 가스터빈', object: gtGroup, yOffset: 3.1 },
    { id: 'gps-hrsg401', text: 'HRSG-401 보일러', object: hrsgGroup, yOffset: 7.5 },
    { id: 'gps-st401', text: 'ST-401 증기터빈', object: stGroup, yOffset: 2.3 },
    { id: 'gps-ct401', text: 'CT-401 냉각탑', object: ctGroup, yOffset: 3.6 },
  ];

  return {
    rootGroup,
    concreteMat,
    concreteSideMat,
    gtGroup,
    gtCombustionMat,
    gtRotor,
    hrsgGroup,
    stGroup,
    stRotor,
    ctGroup,
    ctFans,
    steamPuffs,
    pipeMat: powerAmberMat,
    flowSpheres,
    flowSphereMat,
    patrolRobotGroup,
    droneGroup,
    droneRotors,
    radarRings,
    selectables,
    labelAnchors,
  };
}
