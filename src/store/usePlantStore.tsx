import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ApsScenario,
  EquipmentTag,
  FuelMode,
  Internal3DZone,
  PaletteAssetKind,
  PlantState,
  PlantTab,
  SimSpeed,
  applyAckAllAlarms,
  applyAckTopAlarm,
  applyAddPlacedAsset,
  applyAdjustInventory,
  applyApsScenario,
  applyDispatchApsSchedule,
  applyImportPlantSnapshot,
  applyIssuePdmOrder,
  applyLogSyncEvent,
  applyMovePlacedAsset,
  applyRegisterErpOrder,
  applyRemovePlacedAsset,
  applyResolvePdmOrder,
  applySetFuelMode,
  applySetLoadSP,
  applySetR101TempSP,
  applyToggleAirFlowCtrl,
  applyToggleCompressor,
  applyToggleEquipmentFault,
  applyToggleEsdInterlock,
  applyToggleFurnaceDraft,
  applyTogglePump,
  applyToggleValveSV201,
  applyTriggerK101VibrationFault,
  computeKosmoMetrics,
  createInitialPlantState,
  stepSimulationTick,
} from './plantEngine';
import type { AutonomousUnitTelemetry } from '../three/autonomousFleetFsm';

export * from './plantEngine';
export type { AutonomousUnitTelemetry };

export interface PlantContextValue {
  state: PlantState;
  setActiveTab: (tab: PlantTab) => void;
  goToPreviousTab: () => void;
  setInternal3dZone: (zone: Internal3DZone) => void;
  toggleSimPaused: () => void;
  setSimSpeed: (speed: SimSpeed) => void;
  registerErpOrder: (ton: number) => void;
  adjustInventory: (deltaTon: number) => void;
  setFuelMode: (mode: FuelMode) => void;
  applyScenario: (scenario: ApsScenario) => void;
  dispatchApsSchedule: (loadSP: number, r101TempSP: number) => void;
  issuePdmOrder: (equipmentTag: EquipmentTag) => void;
  triggerK101VibrationFault: () => void;
  resolvePdmOrder: (orderId: string) => void;
  toggleEsdInterlock: (active: boolean) => void;
  resetPlantToNormal: () => void;
  hardResetAllState: () => void;
  toggleDarkFactoryMode: () => void;
  // SCADA remote controls
  togglePump: (pump: 'p101a' | 'p101b') => void;
  toggleCompressor: (comp: 'k101a' | 'k101b') => void;
  toggleValveSV201: () => void;
  toggleAirFlowCtrl: () => void;
  toggleFurnaceDraft: () => void;
  setR101TempSP: (temp: number) => void;
  setLoadSP: (load: number) => void;
  ackAllAlarms: () => void;
  ackTopAlarm: () => void;
  // 3D Internal Plant asset placement & fault toggle
  addPlacedAsset: (kind: PaletteAssetKind, position: [number, number, number]) => string;
  movePlacedAsset: (id: string, position: [number, number, number]) => void;
  removePlacedAsset: (id: string) => void;
  toggleEquipmentFault: (equipmentId: string, equipmentLabel: string) => void;
  // Cloud Sync & JSON Snapshot
  logCloudSyncEvent: (title: string, detail: string) => void;
  importPlantSnapshot: (raw: Partial<PlantState>, sourceLabel: string) => void;
  // Real-time Task-Driven Autonomous Fleet FSM Telemetry (throttled updates from 3D engine)
  autonomousUnitTelemetry: Record<string, AutonomousUnitTelemetry>;
  updateAutonomousTelemetry: (snapshot: Record<string, AutonomousUnitTelemetry>) => void;
}

const PlantContext = createContext<PlantContextValue | null>(null);

export const PlantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PlantState>(() => createInitialPlantState());
  const [autonomousUnitTelemetry, setAutonomousUnitTelemetry] = useState<
    Record<string, AutonomousUnitTelemetry>
  >({});

  // Speed-controlled real-time simulation tick (0.5x = 2000ms, 1x = 1000ms, 2x = 500ms)
  useEffect(() => {
    if (state.simPaused) return;
    const intervalMs = Math.round(1000 / state.simSpeed);
    const timer = window.setInterval(() => {
      setState((prev) => (prev.simPaused ? prev : stepSimulationTick(prev)));
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [state.simPaused, state.simSpeed]);

  const setActiveTab = useCallback((tab: PlantTab) => {
    setState((prev) =>
      prev.activeTab === tab
        ? prev
        : { ...prev, previousTab: prev.activeTab, activeTab: tab }
    );
  }, []);

  const goToPreviousTab = useCallback(() => {
    setState((prev) => {
      const target = prev.previousTab && prev.previousTab !== prev.activeTab ? prev.previousTab : 'aps';
      return { ...prev, previousTab: prev.activeTab, activeTab: target };
    });
  }, []);

  const setInternal3dZone = useCallback((zone: Internal3DZone) => {
    setState((prev) => (prev.internal3dZone === zone ? prev : { ...prev, internal3dZone: zone }));
  }, []);

  const toggleSimPaused = useCallback(() => {
    setState((prev) => ({ ...prev, simPaused: !prev.simPaused }));
  }, []);

  const setSimSpeed = useCallback((speed: SimSpeed) => {
    setState((prev) => ({ ...prev, simPaused: false, simSpeed: speed }));
  }, []);

  const registerErpOrder = useCallback((ton: number) => {
    setState((prev) => applyRegisterErpOrder(prev, ton));
  }, []);

  const adjustInventory = useCallback((deltaTon: number) => {
    setState((prev) => applyAdjustInventory(prev, deltaTon));
  }, []);

  const setFuelMode = useCallback((mode: FuelMode) => {
    setState((prev) => applySetFuelMode(prev, mode));
  }, []);

  const applyScenario = useCallback((scenario: ApsScenario) => {
    setState((prev) => applyApsScenario(prev, scenario));
  }, []);

  const dispatchApsSchedule = useCallback((loadSP: number, r101TempSP: number) => {
    setState((prev) => applyDispatchApsSchedule(prev, loadSP, r101TempSP));
  }, []);

  const issuePdmOrder = useCallback((equipmentTag: EquipmentTag) => {
    setState((prev) => applyIssuePdmOrder(prev, equipmentTag));
  }, []);

  const triggerK101VibrationFault = useCallback(() => {
    setState((prev) => applyTriggerK101VibrationFault(prev));
  }, []);

  const resolvePdmOrder = useCallback((orderId: string) => {
    setState((prev) => applyResolvePdmOrder(prev, orderId));
  }, []);

  const toggleEsdInterlock = useCallback((active: boolean) => {
    setState((prev) => applyToggleEsdInterlock(prev, active));
  }, []);

  const resetPlantToNormal = useCallback(() => {
    setState((prev) => applyToggleEsdInterlock(prev, false));
  }, []);

  const hardResetAllState = useCallback(() => {
    setState((prev) => {
      const fresh = createInitialPlantState();
      return {
        ...fresh,
        activeTab: prev.activeTab,
        previousTab: prev.previousTab,
      };
    });
  }, []);

  const toggleDarkFactoryMode = useCallback(() => {
    setState((prev) => {
      const nextDark = !prev.darkFactoryMode;
      return {
        ...prev,
        darkFactoryMode: nextDark,
        kosmoMetrics: computeKosmoMetrics(prev.placedAssets, nextDark, prev.esdActive),
      };
    });
  }, []);

  const togglePump = useCallback((pump: 'p101a' | 'p101b') => {
    setState((prev) => applyTogglePump(prev, pump));
  }, []);

  const toggleCompressor = useCallback((comp: 'k101a' | 'k101b') => {
    setState((prev) => applyToggleCompressor(prev, comp));
  }, []);

  const toggleValveSV201 = useCallback(() => {
    setState((prev) => applyToggleValveSV201(prev));
  }, []);

  const toggleAirFlowCtrl = useCallback(() => {
    setState((prev) => applyToggleAirFlowCtrl(prev));
  }, []);

  const toggleFurnaceDraft = useCallback(() => {
    setState((prev) => applyToggleFurnaceDraft(prev));
  }, []);

  const setR101TempSP = useCallback((temp: number) => {
    setState((prev) => applySetR101TempSP(prev, temp));
  }, []);

  const setLoadSP = useCallback((load: number) => {
    setState((prev) => applySetLoadSP(prev, load));
  }, []);

  const ackAllAlarms = useCallback(() => {
    setState((prev) => applyAckAllAlarms(prev));
  }, []);

  const ackTopAlarm = useCallback(() => {
    setState((prev) => applyAckTopAlarm(prev));
  }, []);

  const addPlacedAsset = useCallback(
    (kind: PaletteAssetKind, position: [number, number, number]): string => {
      const createdId = `dyn-${kind.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      setState((prev) => applyAddPlacedAsset(prev, kind, position, createdId).nextState);
      return createdId;
    },
    []
  );

  const movePlacedAsset = useCallback((id: string, position: [number, number, number]) => {
    setState((prev) => applyMovePlacedAsset(prev, id, position));
  }, []);

  const removePlacedAsset = useCallback((id: string) => {
    setState((prev) => applyRemovePlacedAsset(prev, id));
  }, []);

  const toggleEquipmentFault = useCallback((equipmentId: string, equipmentLabel: string) => {
    setState((prev) => applyToggleEquipmentFault(prev, equipmentId, equipmentLabel));
  }, []);

  const logCloudSyncEvent = useCallback((title: string, detail: string) => {
    setState((prev) => applyLogSyncEvent(prev, title, detail));
  }, []);

  const importPlantSnapshot = useCallback((raw: Partial<PlantState>, sourceLabel: string) => {
    setState((prev) => applyImportPlantSnapshot(prev, raw, sourceLabel));
  }, []);

  const updateAutonomousTelemetry = useCallback(
    (snapshot: Record<string, AutonomousUnitTelemetry>) => {
      setAutonomousUnitTelemetry(snapshot);
    },
    []
  );

  const value = useMemo<PlantContextValue>(
    () => ({
      state,
      setActiveTab,
      goToPreviousTab,
      setInternal3dZone,
      toggleSimPaused,
      setSimSpeed,
      registerErpOrder,
      adjustInventory,
      setFuelMode,
      applyScenario,
      dispatchApsSchedule,
      issuePdmOrder,
      triggerK101VibrationFault,
      resolvePdmOrder,
      toggleEsdInterlock,
      resetPlantToNormal,
      hardResetAllState,
      toggleDarkFactoryMode,
      togglePump,
      toggleCompressor,
      toggleValveSV201,
      toggleAirFlowCtrl,
      toggleFurnaceDraft,
      setR101TempSP,
      setLoadSP,
      ackAllAlarms,
      ackTopAlarm,
      addPlacedAsset,
      movePlacedAsset,
      removePlacedAsset,
      toggleEquipmentFault,
      logCloudSyncEvent,
      importPlantSnapshot,
      autonomousUnitTelemetry,
      updateAutonomousTelemetry,
    }),
    [
      state,
      setActiveTab,
      goToPreviousTab,
      setInternal3dZone,
      toggleSimPaused,
      setSimSpeed,
      registerErpOrder,
      adjustInventory,
      setFuelMode,
      applyScenario,
      dispatchApsSchedule,
      issuePdmOrder,
      triggerK101VibrationFault,
      resolvePdmOrder,
      toggleEsdInterlock,
      resetPlantToNormal,
      hardResetAllState,
      toggleDarkFactoryMode,
      togglePump,
      toggleCompressor,
      toggleValveSV201,
      toggleAirFlowCtrl,
      toggleFurnaceDraft,
      setR101TempSP,
      setLoadSP,
      ackAllAlarms,
      ackTopAlarm,
      addPlacedAsset,
      movePlacedAsset,
      removePlacedAsset,
      toggleEquipmentFault,
      logCloudSyncEvent,
      importPlantSnapshot,
      autonomousUnitTelemetry,
      updateAutonomousTelemetry,
    ]
  );

  return <PlantContext.Provider value={value}>{children}</PlantContext.Provider>;
};

export function usePlantStore(): PlantContextValue {
  const ctx = useContext(PlantContext);
  if (!ctx) {
    throw new Error('usePlantStore must be used within a PlantProvider');
  }
  return ctx;
}
