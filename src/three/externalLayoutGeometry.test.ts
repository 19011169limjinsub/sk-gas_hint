import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ROADS,
  EXTERNAL_LAYOUT,
  Footprint2D,
  distanceToNearestRoadEdge,
  getAllOnshoreFootprints,
  isPointInsideCoast,
  sampleHillElevation,
  sampleRoadPolyline2D,
} from './externalLayoutGeometry';

function footprintOverlap(a: Footprint2D, b: Footprint2D): boolean {
  const pad = 0.04; // Require at least 4cm physical clearance between separate structures
  if (a.kind === 'circle' && b.kind === 'circle') {
    return Math.hypot(a.x - b.x, a.z - b.z) < a.r + b.r + pad;
  }
  if (a.kind === 'box' && b.kind === 'box') {
    const dx = Math.abs(a.x - b.x);
    const dz = Math.abs(a.z - b.z);
    return dx < a.w / 2 + b.w / 2 + pad && dz < a.d / 2 + b.d / 2 + pad;
  }
  const box = a.kind === 'box' ? a : (b as Extract<Footprint2D, { kind: 'box' }>);
  const cir = a.kind === 'circle' ? a : (b as Extract<Footprint2D, { kind: 'circle' }>);
  const clampedX = Math.max(box.x - box.w / 2, Math.min(cir.x, box.x + box.w / 2));
  const clampedZ = Math.max(box.z - box.d / 2, Math.min(cir.z, box.z + box.d / 2));
  return Math.hypot(cir.x - clampedX, cir.z - clampedZ) < cir.r + pad;
}

function footprintSamplePoints(f: Footprint2D): [number, number][] {
  if (f.kind === 'circle') {
    const pts: [number, number][] = [[f.x, f.z]];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      pts.push([f.x + Math.cos(a) * f.r, f.z + Math.sin(a) * f.r]);
    }
    return pts;
  }
  const hw = f.w / 2;
  const hd = f.d / 2;
  return [
    [f.x, f.z],
    [f.x - hw, f.z - hd],
    [f.x + hw, f.z - hd],
    [f.x - hw, f.z + hd],
    [f.x + hw, f.z + hd],
    [f.x, f.z - hd],
    [f.x, f.z + hd],
    [f.x - hw, f.z],
    [f.x + hw, f.z],
  ];
}

test('External G-Hub spatial layout guarantees zero overlaps', async (t) => {
  const footprints = getAllOnshoreFootprints();

  await t.test('no two onshore auxiliary structures/tanks overlap each other', () => {
    const collisions: string[] = [];
    for (let i = 0; i < footprints.length; i++) {
      for (let j = i + 1; j < footprints.length; j++) {
        if (footprintOverlap(footprints[i], footprints[j])) {
          collisions.push(`${footprints[i].id} <-> ${footprints[j].id}`);
        }
      }
    }
    assert.deepEqual(collisions, [], `Structure collisions found: ${collisions.join(', ')}`);
  });

  await t.test('all onshore structures sit strictly on flat terrain (zero hill intrusion) and clear of roads', () => {
    const hillHits: string[] = [];
    const roadHits: string[] = [];
    for (const f of footprints) {
      for (const [px, pz] of footprintSamplePoints(f)) {
        const elev = sampleHillElevation(px, pz);
        if (elev > -0.15) {
          hillHits.push(`${f.id}@(${px.toFixed(1)},${pz.toFixed(1)}) elev=${elev.toFixed(2)}`);
          break;
        }
        const roadClear = distanceToNearestRoadEdge(px, pz);
        if (roadClear < 0.08) {
          roadHits.push(`${f.id}@(${px.toFixed(1)},${pz.toFixed(1)}) roadClear=${roadClear.toFixed(2)}`);
          break;
        }
      }
    }
    assert.deepEqual(hillHits, [], `Hill overlaps found: ${hillHits.join(', ')}`);
    assert.deepEqual(roadHits, [], `Road overlaps found: ${roadHits.join(', ')}`);
  });

  await t.test('all onshore structures stay inside coastline and all ships/breakwaters stay offshore', () => {
    const oceanOverhangs: string[] = [];
    for (const f of footprints) {
      for (const [px, pz] of footprintSamplePoints(f)) {
        if (!isPointInsideCoast(px, pz, 0.08)) {
          oceanOverhangs.push(`${f.id}@(${px.toFixed(1)},${pz.toFixed(1)})`);
          break;
        }
      }
    }
    assert.deepEqual(oceanOverhangs, [], `Coastline overhangs: ${oceanOverhangs.join(', ')}`);

    for (const ship of EXTERNAL_LAYOUT.ships) {
      assert.equal(
        isPointInsideCoast(ship.x, ship.z, 0),
        false,
        `Ship ${ship.id} at (${ship.x}, ${ship.z}) must be in open ocean`
      );
    }
    for (const bw of EXTERNAL_LAYOUT.breakwaters) {
      assert.equal(
        isPointInsideCoast(bw.x, bw.z, 0),
        false,
        `Breakwater ${bw.id} at (${bw.x}, ${bw.z}) must be offshore`
      );
    }
  });

  await t.test('every sampled point across Yongjam-ro and Donghae Highway is strictly clear of hills', () => {
    const buriedRoadPts: string[] = [];
    for (const road of ALL_ROADS) {
      const poly = sampleRoadPolyline2D(road, 16);
      for (const [rx, rz] of poly) {
        const elev = sampleHillElevation(rx, rz);
        if (elev > -0.25) {
          buriedRoadPts.push(`${road.id}@(${rx.toFixed(1)},${rz.toFixed(1)}) elev=${elev.toFixed(2)}`);
        }
      }
    }
    assert.deepEqual(buriedRoadPts, [], `Buried road points: ${buriedRoadPts.join(', ')}`);
  });

  await t.test('core zones (G-HUB, PDH, KET, GPS, SE Tank Farm) sit flat with zero road or hill overlap', () => {
    const coreBoxes: Footprint2D[] = [
      { id: 'zone-ghub', kind: 'box', x: -6.9, z: 0.9, w: 9.0, d: 8.0 },
      { id: 'zone-pdh', kind: 'box', x: -0.6, z: -4.8, w: 4.9, d: 5.4 },
      { id: 'zone-ket', kind: 'box', x: 7.3, z: -3.8, w: 7.8, d: 9.8 },
      { id: 'zone-gps', kind: 'box', x: 7.6, z: 3.9, w: 5.6, d: 5.0 },
      { id: 'zone-se-farm', kind: 'box', x: 6.0, z: 9.6, w: 9.4, d: 6.0 },
    ];
    for (const zBox of coreBoxes) {
      for (const [px, pz] of footprintSamplePoints(zBox)) {
        const elev = sampleHillElevation(px, pz);
        assert.ok(elev <= -0.15, `${zBox.id} hit hill at (${px},${pz}): elev=${elev}`);
        const roadClear = distanceToNearestRoadEdge(px, pz);
        assert.ok(roadClear >= 0.05, `${zBox.id} hit road at (${px},${pz}): clear=${roadClear}`);
      }
    }
  });
});
