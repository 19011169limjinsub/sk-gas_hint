import * as THREE from 'three';
import type { AutonomousUnitRole, AutonomousUnitRuntime } from './autonomousFleetFsm';

export interface UnitVisualRig {
  unitId: string;
  role: AutonomousUnitRole;
  rootGroup: THREE.Group;
  /** Optional inner sub-group for dynamic drones whose pod sits above origin */
  bodyGroup?: THREE.Object3D;
  /** Rotors for drones (both default & dynamic) */
  rotors: THREE.Object3D[];
  /** Articulated legs for quadruped robot */
  legs: THREE.Object3D[];
  /** Radar ring meshes on unit floor */
  radarOuter?: THREE.Mesh;
  radarInner?: THREE.Mesh;
  radarBaseColor: number;
  /** Robot horizontal/vertical sweeping laser scan fan */
  laserFanPivot?: THREE.Group;
  laserFanMat?: THREE.MeshBasicMaterial;
  laserCoreMat?: THREE.MeshBasicMaterial;
  /** Drone downward thermal/gas cone */
  droneConeGroup?: THREE.Group;
  droneConeOuterMat?: THREE.MeshBasicMaterial;
  droneConeInnerMat?: THREE.MeshBasicMaterial;
  /** Projected rotating surface scan ring placed in world scene above target equipment */
  surfaceScanRingGroup?: THREE.Group;
  surfaceScanRingMat?: THREE.MeshBasicMaterial;
  surfaceScanInnerMat?: THREE.MeshBasicMaterial;
  /** AMR / UGV cargo group (catalyst drum + spare parts box) */
  cargoGroup?: THREE.Group;
  cargoBaseY: number;
  /** Warning / Emergency beacon light mesh */
  beaconMat?: THREE.MeshStandardMaterial;
  /** Optional meshes hidden when replacing static crates with dynamic cargo */
  hiddenStaticMeshes?: THREE.Object3D[];
}

const COLOR_CYAN = new THREE.Color(0x06b6d4);
const COLOR_GREEN = new THREE.Color(0x22c55e);
const COLOR_ORANGE = new THREE.Color(0xf97316);
const COLOR_AMBER = new THREE.Color(0xf59e0b);
const COLOR_RED = new THREE.Color(0xef4444);
const COLOR_OFF = new THREE.Color(0x334155);
const _scratchColor = new THREE.Color();
const _targetVec = new THREE.Vector3();
const _originVec = new THREE.Vector3();

function findRadarRings(group: THREE.Object3D): { outer?: THREE.Mesh; inner?: THREE.Mesh; baseColor: number } {
  const ringMeshes: THREE.Mesh[] = [];
  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry instanceof THREE.RingGeometry) {
      ringMeshes.push(child);
    }
  });
  // Sort by bounding sphere radius ascending: inner first, outer second
  ringMeshes.sort((a, b) => {
    a.geometry.computeBoundingSphere();
    b.geometry.computeBoundingSphere();
    return (a.geometry.boundingSphere?.radius ?? 0) - (b.geometry.boundingSphere?.radius ?? 0);
  });
  const inner = ringMeshes[0];
  const outer = ringMeshes[ringMeshes.length - 1];
  let baseColor = 0xf97316;
  if (outer && outer.material instanceof THREE.MeshBasicMaterial) {
    baseColor = outer.material.color.getHex();
  }
  return { outer, inner, baseColor };
}

/**
 * Attaches procedural laser scan fan, thermal cone, projected surface scan ring,
 * removable cargo mesh, and warning strobe beacon to an autonomous unit group.
 * All geometries/materials live inside the scene graph and are freed by disposeObjectTree().
 */
export function attachUnitVisualRig(params: {
  unitId: string;
  role: AutonomousUnitRole;
  rootGroup: THREE.Group;
  scene: THREE.Scene;
  isDynamic: boolean;
  quadrupedLegs?: THREE.Object3D[];
  droneRotors?: THREE.Object3D[];
}): UnitVisualRig {
  const { unitId, role, rootGroup, scene, isDynamic } = params;
  const radar = findRadarRings(rootGroup);

  const rig: UnitVisualRig = {
    unitId,
    role,
    rootGroup,
    rotors: params.droneRotors ? [...params.droneRotors] : [],
    legs: params.quadrupedLegs ? [...params.quadrupedLegs] : [],
    radarOuter: radar.outer,
    radarInner: radar.inner,
    radarBaseColor: radar.baseColor,
    cargoBaseY: 0.52,
  };

  // Warning/Status Beacon (shared across all autonomous roles)
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0,
    roughness: 0.25,
    metalness: 0.3,
  });
  rig.beaconMat = beaconMat;

  if (role === 'Robot') {
    // Orient dynamic palette Robot children so local +X is forward (matching default quadruped/ghub robot)
    if (isDynamic) {
      rootGroup.children.forEach((child) => {
        // Keep floor radar ring unrotated, rotate body/head/visor so visor faces +X
        if (!(child instanceof THREE.Group)) {
          child.rotation.y += Math.PI / 2;
          // Remap visor Z offset (0, 1.16, 0.24) -> (0.24, 1.16, 0)
          if (Math.abs(child.position.z) > 0.1) {
            const z = child.position.z;
            child.position.x = z;
            child.position.z = 0;
          }
        }
      });
    }

    const headX = unitId === 'fleet-spot' ? 0.78 : isDynamic ? 0.28 : 0.56;
    const headY = unitId === 'fleet-spot' ? 0.88 : isDynamic ? 1.16 : 0.92;

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.14, 12), beaconMat);
    beacon.position.set(isDynamic ? 0 : 0.15, headY + 0.26, 0);
    rootGroup.add(beacon);

    // Sweeping Translucent Laser Scan Fan (extending along +X from robot head)
    const laserFanPivot = new THREE.Group();
    laserFanPivot.userData.noOutline = true;
    laserFanPivot.position.set(headX, headY, 0);
    laserFanPivot.visible = false;

    const laserFanMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const laserCoreMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    // Wide translucent triangular fan cone: rotateZ(PI/2) puts apex at -2.2 and base at +2.2;
    // translate(+2.2, 0, 0) puts apex right at robot head (0,0,0) fanning wide onto equipment (+4.4)
    const fanGeo = new THREE.ConeGeometry(1.18, 4.4, 18, 1, true);
    fanGeo.rotateZ(Math.PI / 2);
    fanGeo.translate(2.2, 0, 0);
    const fanMesh = new THREE.Mesh(fanGeo, laserFanMat);
    fanMesh.scale.set(1, 0.38, 1.0); // Flatten vertically into a crisp sweeping laser fan sheet

    // High-intensity central laser scan line plane
    const coreGeo = new THREE.PlaneGeometry(4.4, 0.085);
    coreGeo.translate(2.2, 0, 0);
    const coreMeshH = new THREE.Mesh(coreGeo, laserCoreMat);
    const coreMeshV = new THREE.Mesh(coreGeo.clone(), laserCoreMat);
    coreMeshV.rotation.x = Math.PI / 2;

    laserFanPivot.add(fanMesh, coreMeshH, coreMeshV);
    rootGroup.add(laserFanPivot);

    rig.laserFanPivot = laserFanPivot;
    rig.laserFanMat = laserFanMat;
    rig.laserCoreMat = laserCoreMat;
  } else if (role === 'Drone') {
    // Dynamic palette Drone builds a floor ring + pod at y=2.2. Move hull to origin so unit.pos controls altitude cleanly!
    if (isDynamic) {
      let podGroup: THREE.Object3D | null = null;
      const toHide: THREE.Object3D[] = [];
      for (const child of rootGroup.children) {
        if (child instanceof THREE.Group && child.position.y > 1.0) {
          podGroup = child;
        } else if (child instanceof THREE.Group) {
          // Floor radar ring attached to dynamic drone shouldn't float mid-air with the drone
          toHide.push(child);
        }
      }
      toHide.forEach((c) => {
        c.visible = false;
      });
      if (podGroup) {
        podGroup.position.y = 0;
        rig.bodyGroup = podGroup;
        // Add 4 spinning rotor blades to dynamic drone pod
        const rotorGeo = new THREE.BoxGeometry(0.48, 0.02, 0.055);
        const rotorMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 });
        [
          [-0.42, 0.12, 0.42],
          [0.42, 0.12, 0.42],
          [-0.42, 0.12, -0.42],
          [0.42, 0.12, -0.42],
        ].forEach(([rx, ry, rz]) => {
          const r = new THREE.Mesh(rotorGeo, rotorMat);
          r.position.set(rx, ry, rz);
          podGroup!.add(r);
          rig.rotors.push(r);
        });
      }
    }

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), beaconMat);
    beacon.position.set(0, 0.18, 0);
    rootGroup.add(beacon);

    // Downward Translucent Thermal / Gas Scan Cone (apex at gimbal, base below)
    const droneConeGroup = new THREE.Group();
    droneConeGroup.userData.noOutline = true;
    droneConeGroup.position.set(0, -0.2, 0);
    droneConeGroup.visible = false;

    const droneConeOuterMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const droneConeInnerMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    // ConeGeometry has apex at +H/2, base at -H/2 -> translate down by -H/2 so apex is at (0,0,0)
    const coneH = 2.4;
    const outerConeGeo = new THREE.ConeGeometry(1.12, coneH, 24, 1, true);
    outerConeGeo.translate(0, -coneH / 2, 0);
    const outerCone = new THREE.Mesh(outerConeGeo, droneConeOuterMat);

    const innerConeGeo = new THREE.ConeGeometry(0.45, coneH, 16, 1, true);
    innerConeGeo.translate(0, -coneH / 2, 0);
    const innerCone = new THREE.Mesh(innerConeGeo, droneConeInnerMat);

    droneConeGroup.add(outerCone, innerCone);
    rootGroup.add(droneConeGroup);

    // World-space Projected Surface Scan Ring on top of inspected equipment
    const surfaceScanRingGroup = new THREE.Group();
    surfaceScanRingGroup.userData.noOutline = true;
    surfaceScanRingGroup.visible = false;

    const surfaceScanRingMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const surfaceScanInnerMat = new THREE.MeshBasicMaterial({
      color: 0x0ea5e9,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const sRingOuterGeo = new THREE.RingGeometry(0.95, 1.12, 32);
    sRingOuterGeo.rotateX(-Math.PI / 2);
    const sRingOuter = new THREE.Mesh(sRingOuterGeo, surfaceScanRingMat);

    // 4 rotating reticle arcs
    for (let i = 0; i < 4; i++) {
      const arcGeo = new THREE.RingGeometry(0.56, 0.72, 12, 1, i * (Math.PI / 2) + 0.15, Math.PI / 3.2);
      arcGeo.rotateX(-Math.PI / 2);
      const arc = new THREE.Mesh(arcGeo, surfaceScanInnerMat);
      arc.position.y = 0.02;
      surfaceScanRingGroup.add(arc);
    }
    surfaceScanRingGroup.add(sRingOuter);
    scene.add(surfaceScanRingGroup);

    rig.droneConeGroup = droneConeGroup;
    rig.droneConeOuterMat = droneConeOuterMat;
    rig.droneConeInnerMat = droneConeInnerMat;
    rig.surfaceScanRingGroup = surfaceScanRingGroup;
    rig.surfaceScanRingMat = surfaceScanRingMat;
    rig.surfaceScanInnerMat = surfaceScanInnerMat;
  } else {
    // AMR / UGV Logistics Rig: hide any static cardboard crate meshes so dynamic cargoGroup controls loading/unloading
    const hiddenStaticMeshes: THREE.Object3D[] = [];
    if (unitId === 'fleet-amr' || isDynamic) {
      rootGroup.children.forEach((child) => {
        if (child instanceof THREE.Mesh && child.position.y >= 0.62) {
          child.visible = false;
          hiddenStaticMeshes.push(child);
        }
      });
    }
    rig.hiddenStaticMeshes = hiddenStaticMeshes;

    const deckY = role === 'UGV' ? 0.86 : 0.51;
    rig.cargoBaseY = deckY;

    // Composite Cargo Mesh: Catalyst Drum (SK Orange Steel) + Industrial Spare Parts Crate
    const cargoGroup = new THREE.Group();
    cargoGroup.position.set(-0.08, deckY, 0);
    cargoGroup.visible = false;

    const drumMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.36,
      metalness: 0.45,
    });
    const drumBandMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.28,
      metalness: 0.68,
    });
    const crateMat = new THREE.MeshStandardMaterial({
      color: 0xd9ab73,
      roughness: 0.72,
      metalness: 0.08,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
    });

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.52, 18), drumMat);
    drum.position.set(-0.22, 0.26, 0);
    drum.castShadow = true;
    const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.018, 8, 18), drumBandMat);
    band1.rotation.x = Math.PI / 2;
    band1.position.set(-0.22, 0.16, 0);
    const band2 = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.018, 8, 18), drumBandMat);
    band2.rotation.x = Math.PI / 2;
    band2.position.set(-0.22, 0.36, 0);

    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.4, 0.46), crateMat);
    crate.position.set(0.22, 0.2, 0);
    crate.castShadow = true;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.48), strapMat);
    strap.position.set(0.22, 0.2, 0);

    cargoGroup.add(drum, band1, band2, crate, strap);
    rootGroup.add(cargoGroup);
    rig.cargoGroup = cargoGroup;

    // Warning / ESD Stop Strobe Beacon mounted at front deck corner
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
    );
    pole.position.set(0.48, deckY + 0.12, 0.32);
    const strobe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.14, 12), beaconMat);
    strobe.position.set(0.48, deckY + 0.28, 0.32);
    rootGroup.add(pole, strobe);
  }

  return rig;
}

/**
 * Applies FSM runtime state directly to Three.js mesh properties inside rAF (zero allocation).
 */
export function syncVisualRigFromRuntime(
  rig: UnitVisualRig,
  unit: AutonomousUnitRuntime,
  dt: number,
  elapsed: number,
  darkMode: boolean
) {
  // 1. Transform: position, yaw, pitch, roll
  rig.rootGroup.position.set(unit.pos.x, unit.pos.y, unit.pos.z);
  rig.rootGroup.rotation.set(unit.roll, unit.yaw, unit.pitch);

  // 2. Quadruped walking gait (only swings legs when moving)
  if (rig.legs.length > 0) {
    const isWalking =
      unit.fsmState === 'DISPATCHING' ||
      unit.fsmState === 'EMERGENCY_DISPATCH' ||
      (unit.fsmState === 'ESD_STANDOFF' && unit.pos.z < 6.72);
    rig.legs.forEach((leg, i) => {
      const offset = i === 0 || i === 3 ? 0 : Math.PI;
      const targetAngle = isWalking ? Math.sin(unit.legPhase + offset) * 0.28 : 0;
      leg.rotation.z += (targetAngle - leg.rotation.z) * Math.min(1, dt * 12);
    });
  }

  // 3. Drone rotors spin proportional to unit.rotorSpeed
  if (rig.rotors.length > 0) {
    rig.rotors.forEach((rotor, i) => {
      rotor.rotation.y += dt * unit.rotorSpeed * (i % 2 === 0 ? 1 : -1);
    });
  }

  // 4. Floor radar ring pulse & dynamic color shift (Normal / Scanning / Emergency)
  if (rig.radarOuter && rig.radarOuter.material instanceof THREE.MeshBasicMaterial) {
    const pulse = 1 + Math.sin(elapsed * unit.radarPulseSpeed) * (unit.scanActive ? 0.11 : 0.05);
    rig.radarOuter.scale.set(pulse, pulse, 1);
    if (unit.isEmergency || unit.fsmState === 'ESD_STOP' || unit.fsmState === 'ESD_STANDOFF') {
      rig.radarOuter.material.color.copy(COLOR_RED);
      rig.radarOuter.material.opacity = 0.72 + Math.sin(elapsed * 10) * 0.24;
    } else if (unit.scanActive) {
      rig.radarOuter.material.color.copy(COLOR_CYAN);
      rig.radarOuter.material.opacity = 0.92;
    } else {
      rig.radarOuter.material.color.setHex(rig.radarBaseColor);
      rig.radarOuter.material.opacity = darkMode ? 0.95 : 0.82;
    }
    if (rig.radarInner && rig.radarInner.material instanceof THREE.MeshBasicMaterial) {
      rig.radarInner.material.color.copy(rig.radarOuter.material.color);
      const innerScale = unit.scanActive
        ? 0.75 + ((elapsed * 1.8) % 1) * 0.55
        : 1.0;
      rig.radarInner.scale.set(innerScale, innerScale, 1);
    }
  }

  // 5. Robot Sweeping Laser Scan Fan
  if (rig.laserFanPivot && rig.laserFanMat && rig.laserCoreMat) {
    rig.laserFanPivot.visible = unit.scanActive;
    if (unit.scanActive) {
      // Aim fan length roughly toward equipment surface distance (clamped 2.4m..5.5m)
      _originVec.set(unit.pos.x, unit.pos.y + 0.9, unit.pos.z);
      _targetVec.set(unit.scanTargetPos.x, unit.scanTargetPos.y, unit.scanTargetPos.z);
      const dist = Math.max(2.2, Math.min(5.6, _originVec.distanceTo(_targetVec)));
      rig.laserFanPivot.scale.set(dist / 4.4, 1, 1);
      // Up-and-down vertical sweep
      rig.laserFanPivot.rotation.z = unit.scanSweepAngle;

      if (unit.scanColorMode === 'EMERGENCY') {
        rig.laserFanMat.color.copy(COLOR_RED);
        rig.laserCoreMat.color.setHex(0xdc2626);
        rig.laserFanMat.opacity = 0.42 + Math.sin(elapsed * 14) * 0.14;
      } else {
        const blend = 0.5 + 0.5 * Math.sin(elapsed * 3.8);
        _scratchColor.copy(COLOR_CYAN).lerp(COLOR_GREEN, blend);
        rig.laserFanMat.color.copy(_scratchColor);
        rig.laserCoreMat.color.copy(COLOR_GREEN);
        rig.laserFanMat.opacity = darkMode ? 0.48 : 0.36;
      }
    }
  }

  // 6. Drone Thermal/Gas Downward Scan Cone + Surface Scan Ring
  if (rig.droneConeGroup && rig.droneConeOuterMat && rig.droneConeInnerMat) {
    rig.droneConeGroup.visible = unit.scanActive;
    if (unit.scanActive) {
      const dropH = Math.max(1.35, Math.min(3.8, unit.pos.y - unit.scanTargetPos.y));
      rig.droneConeGroup.scale.set(1, dropH / 2.4, 1);
      // Point cone gently inward toward equipment center
      rig.droneConeGroup.rotation.z = 0.24;

      if (unit.scanColorMode === 'EMERGENCY') {
        rig.droneConeOuterMat.color.copy(COLOR_RED);
        rig.droneConeInnerMat.color.setHex(0xdc2626);
        rig.droneConeOuterMat.opacity = 0.38 + Math.sin(elapsed * 12) * 0.14;
      } else {
        const alt = 0.5 + 0.5 * Math.sin(elapsed * 3.4);
        _scratchColor.copy(COLOR_ORANGE).lerp(COLOR_CYAN, alt);
        rig.droneConeOuterMat.color.copy(_scratchColor);
        rig.droneConeInnerMat.color.copy(alt > 0.5 ? COLOR_CYAN : COLOR_ORANGE);
        rig.droneConeOuterMat.opacity = darkMode ? 0.44 : 0.34;
      }
    }
  }

  if (rig.surfaceScanRingGroup && rig.surfaceScanRingMat && rig.surfaceScanInnerMat) {
    rig.surfaceScanRingGroup.visible = unit.scanRingVisible;
    if (unit.scanRingVisible) {
      rig.surfaceScanRingGroup.position.set(
        unit.scanRingPos.x,
        unit.scanRingPos.y + 0.08,
        unit.scanRingPos.z
      );
      rig.surfaceScanRingGroup.rotation.y = elapsed * (unit.isEmergency ? 3.2 : 1.6);
      const s = 1 + Math.sin(elapsed * 5.0) * 0.08;
      rig.surfaceScanRingGroup.scale.set(s, 1, s);

      if (unit.scanColorMode === 'EMERGENCY') {
        rig.surfaceScanRingMat.color.copy(COLOR_RED);
        rig.surfaceScanInnerMat.color.setHex(0xfca5a5);
      } else {
        const alt = 0.5 + 0.5 * Math.sin(elapsed * 3.4);
        rig.surfaceScanRingMat.color.copy(alt > 0.5 ? COLOR_CYAN : COLOR_ORANGE);
        rig.surfaceScanInnerMat.color.copy(alt > 0.5 ? COLOR_ORANGE : COLOR_CYAN);
      }
    }
  }

  // 7. AMR / UGV Cargo Loading Animation & Visibility
  if (rig.cargoGroup) {
    rig.cargoGroup.visible = unit.cargoVisible;
    if (unit.cargoVisible) {
      const liftOffset = (1 - unit.cargoDropProgress) * 1.15;
      rig.cargoGroup.position.y = rig.cargoBaseY + liftOffset;
    }
  }

  // 8. Warning / Emergency Strobe Beacon
  if (rig.beaconMat) {
    if (unit.isEmergency || unit.beaconMode === 'RED_EMERGENCY') {
      const flash = Math.sin(elapsed * 14) > 0 ? 2.4 : 0.45;
      rig.beaconMat.color.copy(COLOR_RED);
      rig.beaconMat.emissive.copy(COLOR_RED);
      rig.beaconMat.emissiveIntensity = flash;
    } else if (unit.beaconMode === 'AMBER_BLINK') {
      const flash = Math.sin(elapsed * 10) > 0 ? 2.2 : 0.25;
      rig.beaconMat.color.copy(COLOR_AMBER);
      rig.beaconMat.emissive.copy(COLOR_AMBER);
      rig.beaconMat.emissiveIntensity = flash;
    } else {
      rig.beaconMat.color.copy(COLOR_OFF);
      rig.beaconMat.emissive.setHex(0x000000);
      rig.beaconMat.emissiveIntensity = 0;
    }
  }
}

/**
 * Builds grounded perimeter Staging Dock (자재 적재 구역) & Charging Pad (충전 스테이션/드론 착륙장)
 * shared by PDH and G-Hub internal 3D scenes. Disposed cleanly with disposeObjectTree(scene).
 */
export function buildFacilitySupportPads(scene: THREE.Scene): {
  rootGroup: THREE.Group;
  stagingDockAnchor: THREE.Object3D;
  chargingPadAnchor: THREE.Object3D;
} {
  const rootGroup = new THREE.Group();
  scene.add(rootGroup);

  const slateMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.25 });
  const padLightMat = new THREE.MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.82, metalness: 0.08 });
  const amberStripeMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
  const orangeDrumMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.38, metalness: 0.42 });
  const blueDrumMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.38, metalness: 0.42 });
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xd9ab73, roughness: 0.75 });
  const cyanLedMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(0x0ea5e9),
    emissiveIntensity: 1.5,
  });

  // 1. Staging Dock (Left-Front Perimeter aligned with divided logistics lanes: x = -10.1, z = 7.65)
  const stagingGroup = new THREE.Group();
  stagingGroup.position.set(-10.1, 0, 7.65);

  const dockPad = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 3.2), padLightMat);
  dockPad.position.y = 0.04;
  dockPad.receiveShadow = true;
  stagingGroup.add(dockPad);

  // Safety border curb bars
  const curbF = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.09, 0.1), amberStripeMat);
  curbF.position.set(0, 0.045, 1.6);
  const curbB = new THREE.Mesh(new THREE.BoxGeometry(2.84, 0.09, 0.1), amberStripeMat);
  curbB.position.set(0, 0.045, -1.6);
  stagingGroup.add(curbF, curbB);

  // Stacked Catalyst Drums & Spare Parts Pallet on Dock
  const pallet = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 1.8), slateMat);
  pallet.position.set(-0.55, 0.13, 0);
  stagingGroup.add(pallet);

  [
    [-0.75, 0.44, -0.45, orangeDrumMat],
    [-0.35, 0.44, -0.45, blueDrumMat],
    [-0.75, 0.44, 0.08, orangeDrumMat],
  ].forEach(([dx, dy, dz, mat]) => {
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.19, 0.19, 0.52, 16),
      mat as THREE.Material
    );
    drum.position.set(dx as number, dy as number, dz as number);
    drum.castShadow = true;
    stagingGroup.add(drum);
  });

  const spareCrate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.46, 0.56), crateMat);
  spareCrate.position.set(-0.45, 0.41, 0.58);
  spareCrate.castShadow = true;
  stagingGroup.add(spareCrate);

  rootGroup.add(stagingGroup);

  // 2. Charging Station & Drone Landing Pad (Cleanly outside right plinth edge x=8.4 & north of patrol lane)
  const chargingGroup = new THREE.Group();
  chargingGroup.position.set(10.55, 0, 2.9);

  const padBase = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.48, 0.1, 28), slateMat);
  padBase.position.y = 0.05;
  padBase.receiveShadow = true;
  chargingGroup.add(padBase);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const padRingGeo = new THREE.RingGeometry(1.05, 1.18, 32);
  padRingGeo.rotateX(-Math.PI / 2);
  const padRing = new THREE.Mesh(padRingGeo, ringMat);
  padRing.position.y = 0.11;
  padRing.userData.noOutline = true;
  chargingGroup.add(padRing);

  // Crisp 'H' Landing Marking
  const hMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const hL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.92), hMat);
  hL.position.set(-0.32, 0.11, 0);
  hL.userData.noOutline = true;
  const hR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.92), hMat);
  hR.position.set(0.32, 0.11, 0);
  hR.userData.noOutline = true;
  const hC = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.02, 0.14), hMat);
  hC.position.set(0, 0.11, 0);
  hC.userData.noOutline = true;
  chargingGroup.add(hL, hR, hC);

  // Side inductive charger kiosk pillar
  const kiosk = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.15, 0.28), slateMat);
  kiosk.position.set(1.45, 0.58, -0.55);
  kiosk.castShadow = true;
  const kioskLed = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.3), cyanLedMat);
  kioskLed.position.set(1.45, 0.95, -0.55);
  chargingGroup.add(kiosk, kioskLed);

  rootGroup.add(chargingGroup);

  // 3. Dedicated Collision-Free Floor Safety Lanes (Patrol Lane z=6.15 | Logistics Outbound z=7.55 | Return z=8.95)
  const laneGroup = new THREE.Group();
  laneGroup.userData.noOutline = true;

  const patrolLaneMat = new THREE.MeshBasicMaterial({
    color: 0x0ea5e9,
    transparent: true,
    opacity: 0.13,
    depthWrite: false,
  });
  const logisticsLaneMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
  });
  const dividerMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  // Inner Robot Patrol Lane strip (z = 6.15, safely outside slab edge z = 5.5)
  const patrolStrip = new THREE.Mesh(new THREE.PlaneGeometry(16.6, 0.92), patrolLaneMat);
  patrolStrip.rotation.x = -Math.PI / 2;
  patrolStrip.position.set(0.0, 0.012, 6.15);
  laneGroup.add(patrolStrip);

  // Divided Logistics Outbound (z = 7.55) & Return (z = 8.95) lanes
  const outStrip = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 1.05), logisticsLaneMat);
  outStrip.rotation.x = -Math.PI / 2;
  outStrip.position.set(-0.1, 0.012, 7.55);
  const retStrip = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 1.05), logisticsLaneMat);
  retStrip.rotation.x = -Math.PI / 2;
  retStrip.position.set(-0.1, 0.012, 8.95);
  laneGroup.add(outStrip, retStrip);

  // Crisp dashed center divider between Outbound & Return logistics lanes (z = 8.25)
  const dashGeo = new THREE.PlaneGeometry(0.7, 0.07);
  dashGeo.rotateX(-Math.PI / 2);
  for (let dx = -7.8; dx <= 7.8; dx += 1.35) {
    const dash = new THREE.Mesh(dashGeo, dividerMat);
    dash.position.set(dx, 0.015, 8.25);
    laneGroup.add(dash);
  }
  // Solid lane boundary between Robot Patrol Lane & Logistics Road (z = 6.85)
  const borderLine = new THREE.Mesh(new THREE.PlaneGeometry(17.2, 0.055), dividerMat);
  borderLine.rotation.x = -Math.PI / 2;
  borderLine.position.set(-0.1, 0.015, 6.85);
  laneGroup.add(borderLine);

  rootGroup.add(laneGroup);

  return {
    rootGroup,
    stagingDockAnchor: stagingGroup,
    chargingPadAnchor: chargingGroup,
  };
}
