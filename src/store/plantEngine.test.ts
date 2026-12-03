import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialPlantState,
  applyRegisterErpOrder,
  applyTriggerK101VibrationFault,
  applyResolvePdmOrder,
  applyToggleEsdInterlock,
  applySetFuelMode,
  applyAdjustInventory,
  applyApsScenario,
  applyDispatchApsSchedule,
  applyIssuePdmOrder,
  applyTogglePump,
  applyToggleCompressor,
  applyToggleValveSV201,
  applyToggleAirFlowCtrl,
  applyToggleFurnaceDraft,
  applySetR101TempSP,
  applySetLoadSP,
  applyAckAllAlarms,
  applyAckTopAlarm,
  applyAddPlacedAsset,
  applyMovePlacedAsset,
  applyRemovePlacedAsset,
  applyToggleEquipmentFault,
  applyImportPlantSnapshot,
  stepSimulationTick,
  computeKosmoMetrics,
} from './plantEngine';

test('initial state matches baseline engineering telemetry and external default tab', () => {
  const s = createInitialPlantState();
  assert.equal(s.activeTab, 'external');
  assert.equal(s.ghubInventoryTon, 128400);
  assert.equal(s.dailyShipmentTon, 1680);
  assert.equal(s.efficiencyScore, 98.2);
  assert.equal(s.carbonIntensity, 0.84);
  assert.equal(s.oee.total, 92.4);
  assert.equal(s.spcPurityHistory.length, 20);
  assert.equal(s.pdmOrders.length, 2);
  assert.equal(s.ganttRows.length, 5);
  assert.equal(s.r101TempSP, 602.0);
  assert.equal(s.loadSP, 85.0);
  assert.equal(s.k101Vibration, 2.4);
  assert.equal(s.esdActive, false);
});

test('Scenario 1: registerErpOrder switches APS to SURGE, expands Gantt, raises SCADA loadSP, logs TOP-DOWN event', () => {
  const s0 = createInitialPlantState();
  const s1 = applyRegisterErpOrder(s0, 3200);

  assert.equal(s1.scenario, 'SURGE');
  assert.ok(s1.loadSP > s0.loadSP);
  assert.ok(s1.dailyShipmentTon > s0.dailyShipmentTon);
  assert.equal(s1.orders.length, s0.orders.length + 1);
  assert.equal(s1.eventLogs[0].direction, 'TOP-DOWN');
  assert.match(s1.eventLogs[0].id, /^EVT-\d{6}$/);

  const ghubEnd = s1.ganttRows.find((r) => r.id === 'ghub-feed')?.segments[0].endHour;
  assert.equal(ghubEnd, 23);
});

test('Scenario 2 & 3: K-101 vibration fault drops OEE, inserts 4h PM block, then resolvePdmOrder restores normal state', () => {
  const s0 = createInitialPlantState();
  const faulted = applyTriggerK101VibrationFault(s0);

  assert.equal(faulted.k101Vibration, 6.8);
  assert.equal(faulted.scenario, 'PM_K101');
  assert.ok(faulted.oee.total < 80);
  assert.ok(faulted.alarms.some((a) => a.tag === 'K-101' && a.severity === 'CRITICAL'));
  assert.equal(faulted.eventLogs[0].direction, 'BOTTOM-UP');

  const k101Row = faulted.ganttRows.find((r) => r.id === 'k101');
  const pmSeg = k101Row?.segments.find((seg) => seg.kind === 'MAINTENANCE');
  assert.ok(pmSeg, 'K-101 row must contain a maintenance segment');
  assert.equal(pmSeg.endHour - pmSeg.startHour, 4);

  const k101Order = faulted.pdmOrders[0];
  assert.equal(k101Order.equipmentTag, 'K-101');

  const resolved = applyResolvePdmOrder(faulted, k101Order.id);
  assert.equal(resolved.k101Vibration, 2.3);
  assert.equal(resolved.oee.total, 92.4);
  assert.equal(resolved.alarms.length, 0);
  assert.equal(resolved.scenario, 'NORMAL');
  assert.equal(resolved.pdmOrders.some((o) => o.id === k101Order.id), false);
});

test('Scenario 4: toggleEsdInterlock shuts down equipment and sets shipment to 0, then NORMAL RESET restores', () => {
  const s0 = createInitialPlantState();
  const tripped = applyToggleEsdInterlock(s0, true);

  assert.equal(tripped.esdActive, true);
  assert.equal(tripped.pumps.p101a, false);
  assert.equal(tripped.pumps.p101b, false);
  assert.equal(tripped.compressors.k101a, false);
  assert.equal(tripped.compressors.k101b, false);
  assert.equal(tripped.valveSV201Open, false);
  assert.equal(tripped.dailyShipmentTon, 0);
  assert.equal(tripped.eventLogs[0].direction, 'SAFETY');

  const restored = applyToggleEsdInterlock(tripped, false);
  assert.equal(restored.esdActive, false);
  assert.equal(restored.pumps.p101a, true);
  assert.equal(restored.compressors.k101a, true);
  assert.equal(restored.valveSV201Open, true);
  assert.equal(restored.dailyShipmentTon, 1680);
  assert.equal(restored.oee.total, 92.4);
});

test('Fuel mode, inventory adjust, APS dispatch, MES PdM issue, and simulation tick remain bounded', () => {
  let s = createInitialPlantState();
  s = applySetFuelMode(s, 'ETHANE');
  assert.equal(s.fuelMode, 'ETHANE');
  assert.equal(s.carbonIntensity, 0.76);

  s = applyAdjustInventory(s, 15000);
  assert.equal(s.ghubInventoryTon, 143400);

  s = applyApsScenario(s, 'REGEN_EARLY');
  assert.equal(s.scenario, 'REGEN_EARLY');

  s = applyDispatchApsSchedule(s, 91.0, 604.0);
  assert.equal(s.loadSP, 91.0);
  assert.equal(s.r101TempSP, 604.0);

  const prevPdmCount = s.pdmOrders.length;
  s = applyIssuePdmOrder(s, 'C-201');
  assert.equal(s.pdmOrders.length, prevPdmCount + 1);

  for (let i = 0; i < 6; i++) {
    s = stepSimulationTick(s);
  }
  assert.equal(s.spcPurityHistory.length, 20);
  const lastSpc = s.spcPurityHistory[s.spcPurityHistory.length - 1].value;
  assert.ok(lastSpc >= 99.45 && lastSpc <= 99.85);

  const kosmoDark = computeKosmoMetrics(s.placedAssets, true, false);
  assert.ok(kosmoDark.kosmoLevel >= 3 && kosmoDark.kosmoLevel <= 4);
});

test('SCADA remote controls: pump/compressor/valve toggles, R-101 >622C auto PdM, loadSP, and alarm acks', () => {
  let s = createInitialPlantState();

  // Pump toggle
  s = applyTogglePump(s, 'p101a');
  assert.equal(s.pumps.p101a, false);
  s = applyTogglePump(s, 'p101b');
  assert.equal(s.pumps.p101b, true);

  // Compressor duty alternation (K-101A -> K-101B)
  s = applyToggleCompressor(s, 'k101b');
  assert.equal(s.compressors.k101a, false);
  assert.equal(s.compressors.k101b, true);

  // SV-201 close drops shipment to 0
  s = applyToggleValveSV201(s);
  assert.equal(s.valveSV201Open, false);
  assert.equal(s.dailyShipmentTon, 0);
  s = applyToggleValveSV201(s);
  assert.equal(s.valveSV201Open, true);

  // Air flow & furnace draft toggles
  s = applyToggleAirFlowCtrl(s);
  assert.equal(s.airFlowCtrl, false);
  s = applyToggleFurnaceDraft(s);
  assert.equal(s.furnaceDraft, false);

  // Load SP adjustment
  s = applySetLoadSP(s, 102);
  assert.equal(s.loadSP, 102);

  // R-101 SP > 622C auto high-temp alarm + MES PdM order
  const prevPdm = s.pdmOrders.length;
  s = applySetR101TempSP(s, 625.5);
  assert.equal(s.r101TempSP, 625.5);
  assert.ok(s.alarms.some((a) => a.tag === 'R-101' && a.severity === 'CRITICAL'));
  assert.equal(s.pdmOrders.length, prevPdm + 1);
  assert.equal(s.pdmOrders[0].equipmentTag, 'R-101');

  // Ack Top & Ack All
  s = applyAckTopAlarm(s);
  assert.equal(s.alarms[0].acknowledged, true);
  s = applyAckAllAlarms(s);
  assert.ok(s.alarms.every((a) => a.acknowledged));
});

test('3D palette placement: add Robot & Sensor boosts KOSMO metrics, move updates coords, remove restores', () => {
  let s = createInitialPlantState();
  const baseUnmanned = s.kosmoMetrics.unmannedRate;
  const baseIiot = s.kosmoMetrics.iiotCoverage;

  const r1 = applyAddPlacedAsset(s, 'Robot', [3, 0, 5]);
  s = r1.nextState;
  assert.ok(s.kosmoMetrics.unmannedRate > baseUnmanned);

  const r2 = applyAddPlacedAsset(s, 'Sensor', [-2, 0, 4]);
  s = r2.nextState;
  assert.ok(s.kosmoMetrics.iiotCoverage > baseIiot);

  s = applyMovePlacedAsset(s, r1.createdId, [6, 0, 7]);
  const moved = s.placedAssets.find((a) => a.id === r1.createdId);
  assert.deepEqual(moved?.position, [6, 0, 7]);

  s = applyRemovePlacedAsset(s, r1.createdId);
  assert.equal(s.placedAssets.some((a) => a.id === r1.createdId), false);
});

test('SafetyPLC & AMR palette placement boosts KOSMO safetyInterlockScore and unmannedRate', () => {
  let s = createInitialPlantState();
  const baseSafety = s.kosmoMetrics.safetyInterlockScore;
  const baseUnmanned = s.kosmoMetrics.unmannedRate;

  const plc = applyAddPlacedAsset(s, 'SafetyPLC', [1, 0, 2]);
  s = plc.nextState;
  assert.ok(s.kosmoMetrics.safetyInterlockScore > baseSafety);

  const amr = applyAddPlacedAsset(s, 'AMR', [-3, 0, 4]);
  s = amr.nextState;
  assert.ok(s.kosmoMetrics.unmannedRate > baseUnmanned);
});

test('3D equipment fault toggle degrades OEE/CQDF/MTBF/MTTR and creates PdM order, then recovery restores', () => {
  let s = createInitialPlantState();
  const baseOee = s.oee.total;
  const baseCqdf = s.cqdfIndex;
  const baseMtbf = s.mtbfHours;
  const baseMttr = s.mttrMin;

  s = applyToggleEquipmentFault(s, 'core-k101', 'K-101 공정 압축기');
  assert.ok(s.faultedEquipmentIds.includes('core-k101'));
  assert.ok(s.oee.total < baseOee);
  assert.ok(s.cqdfIndex < baseCqdf);
  assert.ok(s.mtbfHours < baseMtbf);
  assert.ok(s.mttrMin > baseMttr);
  assert.ok(s.pdmOrders.some((o) => o.id === 'PDM-3D-CORE-K101'));
  assert.ok(s.alarms.some((a) => a.tag === 'K-101'));

  s = applyToggleEquipmentFault(s, 'core-k101', 'K-101 공정 압축기');
  assert.equal(s.faultedEquipmentIds.includes('core-k101'), false);
  assert.equal(s.pdmOrders.some((o) => o.id === 'PDM-3D-CORE-K101'), false);
  assert.ok(s.oee.total >= baseOee - 0.1);
});

test('SCADA Air Flow Ctrl OFF raises H-101 temp & carbonIntensity; Furnace Draft OFF spikes furnaceDraftWC', () => {
  let s = createInitialPlantState();
  const baseH101 = s.h101TempPV;
  const baseCarbon = s.carbonIntensity;
  const baseDraft = s.furnaceDraftWC;

  s = applyToggleAirFlowCtrl(s);
  assert.equal(s.airFlowCtrl, false);
  assert.ok(s.h101TempPV > baseH101);
  assert.ok(s.carbonIntensity > baseCarbon);

  s = applyToggleFurnaceDraft(s);
  assert.equal(s.furnaceDraft, false);
  assert.ok(s.furnaceDraftWC > 0 && s.furnaceDraftWC > baseDraft);
  assert.ok(s.alarms.some((a) => a.tag === 'H-101 DRAFT'));
});

test('Cloud Sync snapshot import restores state and logs SYNC event', () => {
  const s0 = createInitialPlantState();
  const imported = applyImportPlantSnapshot(
    s0,
    { ghubInventoryTon: 141200, loadSP: 94.0, r101TempSP: 605.5 },
    'Cloud Sync GET'
  );
  assert.equal(imported.ghubInventoryTon, 141200);
  assert.equal(imported.loadSP, 94.0);
  assert.equal(imported.r101TempSP, 605.5);
  assert.equal(imported.eventLogs[0].sourceLayer, 'CLOUD_SYNC');
});



