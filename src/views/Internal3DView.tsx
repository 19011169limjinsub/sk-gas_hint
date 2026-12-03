import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Activity,
  AlertTriangle,
  Bot,
  Box,
  CheckCircle2,
  Cpu,
  HelpCircle,
  Moon,
  Move,
  Radio,
  RotateCcw,
  Settings,
  Sliders,
  Sun,
  Trash2,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { Internal3DZone, PaletteAssetKind, usePlantStore } from '../store/usePlantStore';
import {
  CoreSceneRefs,
  GHubStorageRefs,
  buildCorePdhPlant,
  buildDynamicPaletteAsset,
  buildGHubStorageBay,
  updateAiWallTextures,
} from '../three/pdhSceneBuilders';
import {
  GpsSceneRefs,
  KetSceneRefs,
  buildGpsPowerPlantBay,
  buildKetTerminalBay,
} from '../three/ketGpsSceneBuilders';
import {
  AutonomousUnitRole,
  AutonomousUnitRuntime,
  FacilityWorkpointSet,
  InspectionFeedbackEvent,
  LANE_LOGISTICS_OUT_Z,
  LANE_LOGISTICS_RET_Z,
  LANE_PATROL_Z,
  Vec3Tuple,
  buildFacilityWorkpoints,
  buildUnitTelemetrySnapshot,
  createAutonomousUnitRuntime,
  stepAutonomousFleetFsm,
} from '../three/autonomousFleetFsm';
import {
  UnitVisualRig,
  attachUnitVisualRig,
  buildFacilitySupportPads,
  syncVisualRigFromRuntime,
} from '../three/unitVisualRig';
import {
  OutlineRig,
  applyArchitecturalOutlines,
  createArchitecturalOutlineRig,
} from '../three/architecturalOutline';

interface SelectedObjectInfo {
  id: string;
  label: string;
  isDynamic: boolean;
}

const DEFAULT_CAM_POS = new THREE.Vector3(-12.4, 13.6, 25.4);
const DEFAULT_CAM_TARGET = new THREE.Vector3(0.4, 1.9, 0.5);

const LIGHT_BG = new THREE.Color(0xeef1f5);
const DARK_BG = new THREE.Color(0x0b1120);
const CONCRETE_LIGHT = new THREE.Color(0xe3e7ee);
const CONCRETE_DARK = new THREE.Color(0x1e293b);
const CONCRETE_SIDE_LIGHT = new THREE.Color(0xbcc4d0);
const CONCRETE_SIDE_DARK = new THREE.Color(0x0f172a);
const PIPE_NORMAL = new THREE.Color(0xea580c);
const PIPE_ESD = new THREE.Color(0xdc2626);
const KEY_LIGHT_NORMAL = new THREE.Color(0xfff8ee);
const KEY_LIGHT_DARK = new THREE.Color(0x64748b);

/**
 * Probes WebGL2 renderer string to detect software rasterizers (SwiftShader / llvmpipe).
 * Frees the temporary context immediately so GPU memory is unaffected.
 */
function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|Software|Mesa OffScreen/i.test(renderer);
  } catch {
    return true;
  }
}

function disposeObjectTree(root: THREE.Object3D) {
  root.traverse((obj) => {
    if (obj.userData.isOutline) {
      // Only dispose owned EdgesGeometry on LineSegments; shared outline materials & parent mesh geometries are disposed separately
      if (obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
      }
      return;
    }
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        m.dispose();
      }
    }
  });
}

/**
 * Richly shaded 3D isometric industrial SVG illustrations matching Image 3 Add Palette
 */
function PaletteIcon({ kind }: { kind: PaletteAssetKind }) {
  switch (kind) {
    case 'Reactor':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="rxBody" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#9A3412" />
              <stop offset="32%" stopColor="#EA580C" />
              <stop offset="68%" stopColor="#C2410C" />
              <stop offset="100%" stopColor="#7C2D12" />
            </linearGradient>
            <linearGradient id="rxMetal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#64748B" />
              <stop offset="38%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="55" rx="14" ry="4" fill="#CBD5E1" opacity="0.6" />
          {/* Steel support collar & legs */}
          <rect x="23" y="45" width="3.5" height="9" rx="1" fill="#475569" />
          <rect x="37.5" y="45" width="3.5" height="9" rx="1" fill="#334155" />
          <ellipse cx="32" cy="46" rx="11" ry="3.5" fill="url(#rxMetal)" stroke="#334155" strokeWidth="1" />
          {/* Main 3D terracotta-orange reactor vessel */}
          <path d="M21 19 C21 11, 43 11, 43 19 L43 45 C43 48.5, 21 48.5, 21 45 Z" fill="url(#rxBody)" stroke="#7C2D12" strokeWidth="1.2" />
          {/* Metallic horizontal weld rings */}
          <path d="M21 24 Q32 27.5 43 24" fill="none" stroke="#E2E8F0" strokeWidth="2.4" />
          <path d="M21 36 Q32 39.5 43 36" fill="none" stroke="#94A3B8" strokeWidth="2" />
          {/* Top nozzle & flange */}
          <rect x="29" y="6" width="6" height="6.5" rx="1.2" fill="url(#rxMetal)" stroke="#475569" strokeWidth="1" />
          <ellipse cx="32" cy="6.5" rx="4.2" ry="1.5" fill="#94A3B8" />
          {/* Side orange process pipe */}
          <path d="M43 21 H48 V41 H43" fill="none" stroke="#64748B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="32" cy="30" r="2.2" fill="#FDE68A" opacity="0.8" />
        </svg>
      );
    case 'Compressor':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="cpSteel" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F1F5F9" />
              <stop offset="40%" stopColor="#CBD5E1" />
              <stop offset="78%" stopColor="#7C8FA6" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <linearGradient id="cpEnd" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#64748B" />
            </linearGradient>
          </defs>
          <ellipse cx="33" cy="52" rx="22" ry="5" fill="#CBD5E1" opacity="0.55" />
          {/* Twin steel mounting skids */}
          <polygon points="16,42 25,45 25,51 16,48" fill="#475569" />
          <polygon points="36,36 45,39 45,46 36,43" fill="#334155" />
          <path d="M12 46 L28 52 L52 43 L38 38 Z" fill="#64748B" opacity="0.45" />
          {/* Isometric horizontal compressor cylinder */}
          <path d="M18 25 L39 17 C45 15, 51 22, 48 31 C47 34, 44 36, 41 37 L21 45 Z" fill="url(#cpSteel)" stroke="#475569" strokeWidth="1.2" />
          {/* Cooling fins along casing */}
          <path d="M27 22 C31 24, 33 32, 30 41" fill="none" stroke="#64748B" strokeWidth="1.4" opacity="0.7" />
          <path d="M33 20 C37 22, 39 30, 36 39" fill="none" stroke="#64748B" strokeWidth="1.4" opacity="0.7" />
          {/* Front circular flywheel / rotor face */}
          <ellipse cx="20" cy="35" rx="7.5" ry="10.5" transform="rotate(-14 20 35)" fill="url(#cpEnd)" stroke="#334155" strokeWidth="1.4" />
          <ellipse cx="19.5" cy="35" rx="4.2" ry="6" transform="rotate(-14 19.5 35)" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
          <circle cx="19" cy="35" r="2.2" fill="#334155" />
          {/* Top suction & discharge manifold ports */}
          <rect x="26" y="13" width="5" height="8" rx="1.2" fill="#94A3B8" stroke="#475569" strokeWidth="1" />
          <rect x="35" y="10" width="5" height="8" rx="1.2" fill="#CBD5E1" stroke="#475569" strokeWidth="1" />
        </svg>
      );
    case 'Tank':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="tkBody" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#9C7143" />
              <stop offset="28%" stopColor="#E6BE8A" />
              <stop offset="62%" stopColor="#D3A26A" />
              <stop offset="100%" stopColor="#8A6035" />
            </linearGradient>
            <linearGradient id="tkTop" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F3D9B1" />
              <stop offset="100%" stopColor="#BA8B57" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="54" rx="17" ry="4.5" fill="#CBD5E1" opacity="0.6" />
          {/* 4 Industrial Steel Support Legs */}
          <line x1="20" y1="42" x2="20" y2="54" stroke="#475569" strokeWidth="3" strokeLinecap="round" />
          <line x1="44" y1="42" x2="44" y2="54" stroke="#334155" strokeWidth="3" strokeLinecap="round" />
          <line x1="27" y1="44" x2="27" y2="56" stroke="#64748B" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="37" y1="44" x2="37" y2="56" stroke="#475569" strokeWidth="2.6" strokeLinecap="round" />
          {/* Main 3D Tan Cylinder Tank */}
          <path d="M16 17 L16 42 C16 46.8, 48 46.8, 48 42 L48 17 Z" fill="url(#tkBody)" stroke="#78512A" strokeWidth="1.2" />
          {/* Top Rim & Domed Hatch */}
          <ellipse cx="32" cy="17" rx="16" ry="5.5" fill="url(#tkTop)" stroke="#78512A" strokeWidth="1.2" />
          <ellipse cx="32" cy="16.2" rx="4.5" ry="1.8" fill="#64748B" stroke="#334155" strokeWidth="1" />
          <path d="M16 29 Q32 34 48 29" fill="none" stroke="#8A6035" strokeWidth="1.1" opacity="0.55" />
        </svg>
      );
    case 'Robot':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="rbWhite" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="57" rx="13" ry="3.6" fill="#CBD5E1" opacity="0.65" />
          {/* Antenna */}
          <line x1="32" y1="7" x2="32" y2="12" stroke="#475569" strokeWidth="1.8" />
          <circle cx="32" cy="6.5" r="2.2" fill="#F97316" />
          {/* Glossy Rounded Humanoid Head */}
          <rect x="21" y="11" width="22" height="14" rx="6.5" fill="url(#rbWhite)" stroke="#475569" strokeWidth="1.2" />
          <rect x="24.5" y="14.5" width="15" height="7" rx="3" fill="#1E293B" />
          <circle cx="29" cy="18" r="1.8" fill="#38BDF8" />
          <circle cx="35" cy="18" r="1.8" fill="#38BDF8" />
          {/* Articulated Arms */}
          <path d="M21 29 C15 31, 14 38, 17 42" fill="none" stroke="#64748B" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M43 29 C49 31, 50 38, 47 42" fill="none" stroke="#64748B" strokeWidth="4.2" strokeLinecap="round" />
          {/* Torso with Orange Core Module */}
          <rect x="22" y="26" width="20" height="16" rx="4.5" fill="url(#rbWhite)" stroke="#475569" strokeWidth="1.2" />
          <rect x="27" y="30" width="10" height="6.5" rx="1.8" fill="#F97316" stroke="#C2410C" strokeWidth="0.9" />
          {/* Legs & Boots */}
          <rect x="24" y="42" width="6.5" height="12" rx="2.5" fill="url(#rbWhite)" stroke="#475569" strokeWidth="1.1" />
          <rect x="33.5" y="42" width="6.5" height="12" rx="2.5" fill="url(#rbWhite)" stroke="#475569" strokeWidth="1.1" />
          <rect x="23" y="51.5" width="8.5" height="4" rx="1.8" fill="#334155" />
          <rect x="32.5" y="51.5" width="8.5" height="4" rx="1.8" fill="#334155" />
        </svg>
      );
    case 'Drone':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="drWhite" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="52" rx="16" ry="3.5" fill="#CBD5E1" opacity="0.5" />
          {/* Landing Skids */}
          <path d="M23 36 L21 45 H29" fill="none" stroke="#475569" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M41 36 L43 45 H35" fill="none" stroke="#475569" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          {/* 4 Diagonal Arms */}
          <line x1="12" y1="22" x2="52" y2="36" stroke="#475569" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="52" y1="22" x2="12" y2="36" stroke="#475569" strokeWidth="2.8" strokeLinecap="round" />
          {/* 4 Spinning Rotor Blades */}
          <ellipse cx="12" cy="21" rx="9" ry="2.6" fill="#94A3B8" opacity="0.55" stroke="#334155" strokeWidth="1" />
          <ellipse cx="52" cy="21" rx="9" ry="2.6" fill="#94A3B8" opacity="0.55" stroke="#334155" strokeWidth="1" />
          <ellipse cx="12" cy="35" rx="9" ry="2.6" fill="#94A3B8" opacity="0.55" stroke="#334155" strokeWidth="1" />
          <ellipse cx="52" cy="35" rx="9" ry="2.6" fill="#94A3B8" opacity="0.55" stroke="#334155" strokeWidth="1" />
          {/* Sleek White Quadcopter Hull */}
          <path d="M22 26 C22 22, 42 22, 42 26 L40 34 C40 36, 24 36, 24 34 Z" fill="url(#drWhite)" stroke="#334155" strokeWidth="1.3" />
          {/* Gimbal Camera */}
          <circle cx="32" cy="37" r="3.4" fill="#1E293B" />
          <circle cx="33" cy="36.5" r="1.2" fill="#38BDF8" />
        </svg>
      );
    case 'Pump':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="pmBlue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="50%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="53" rx="20" ry="4.5" fill="#CBD5E1" opacity="0.6" />
          <rect x="12" y="45" width="40" height="6" rx="2" fill="#475569" />
          <rect x="14" y="27" width="22" height="17" rx="4" fill="url(#pmBlue)" stroke="#1E3A8A" strokeWidth="1.2" />
          <line x1="19" y1="29" x2="19" y2="42" stroke="#93C5FD" strokeWidth="1.4" opacity="0.7" />
          <line x1="25" y1="29" x2="25" y2="42" stroke="#93C5FD" strokeWidth="1.4" opacity="0.7" />
          <line x1="31" y1="29" x2="31" y2="42" stroke="#93C5FD" strokeWidth="1.4" opacity="0.7" />
          <circle cx="43" cy="36" r="10.5" fill="#E2E8F0" stroke="#334155" strokeWidth="1.5" />
          <circle cx="43" cy="36" r="4.8" fill="#64748B" />
          <rect x="40" y="15" width="6" height="11" rx="1.2" fill="#EA580C" stroke="#9A3412" strokeWidth="1" />
          <rect x="38" y="13" width="10" height="3" rx="1" fill="#475569" />
        </svg>
      );
    case 'AMR':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <ellipse cx="32" cy="54" rx="21" ry="4.5" fill="#CBD5E1" opacity="0.6" />
          <rect x="11" y="37" width="42" height="11" rx="3.5" fill="#1E293B" stroke="#0F172A" strokeWidth="1.2" />
          <rect x="11" y="44" width="42" height="4" rx="1.5" fill="#FACC15" />
          <circle cx="19" cy="49" r="3.5" fill="#334155" stroke="#94A3B8" strokeWidth="1" />
          <circle cx="45" cy="49" r="3.5" fill="#334155" stroke="#94A3B8" strokeWidth="1" />
          <rect x="15" y="33" width="34" height="5" rx="1.5" fill="#F8FAFC" stroke="#64748B" strokeWidth="1" />
          <rect x="17" y="18" width="20" height="15" rx="2" fill="#D9AB73" stroke="#92602F" strokeWidth="1.2" />
          <line x1="27" y1="18" x2="27" y2="33" stroke="#92602F" strokeWidth="1.1" />
          <rect x="41" y="25" width="7" height="8" rx="2" fill="#0EA5E9" stroke="#0369A1" strokeWidth="1" />
        </svg>
      );
    case 'SafetyPLC':
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="plcRed" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#7F1D1D" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="56" rx="16" ry="3.8" fill="#CBD5E1" opacity="0.6" />
          <rect x="29" y="7" width="6" height="7" rx="2" fill="#22C55E" stroke="#15803D" strokeWidth="1" />
          <rect x="18" y="14" width="28" height="39" rx="3" fill="url(#plcRed)" stroke="#450A0A" strokeWidth="1.3" />
          <rect x="18" y="19" width="28" height="4.5" fill="#FACC15" />
          <rect x="23" y="27" width="18" height="11" rx="1.5" fill="#0F172A" stroke="#94A3B8" strokeWidth="1" />
          <path d="M26 33 L30 35 L38 29" fill="none" stroke="#4ADE80" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="25" cy="45" r="2.2" fill="#4ADE80" />
          <circle cx="32" cy="45" r="2.2" fill="#FACC15" />
          <circle cx="39" cy="45" r="2.2" fill="#EF4444" />
        </svg>
      );
    case 'Sensor':
    default:
      return (
        <svg viewBox="0 0 64 64" className="w-14 h-14 drop-shadow-[0_3px_4px_rgba(15,23,42,0.16)]" aria-hidden="true">
          <defs>
            <linearGradient id="snPost" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#64748B" />
              <stop offset="45%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#475569" />
            </linearGradient>
            <linearGradient id="snRed" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F87171" />
              <stop offset="50%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#991B1B" />
            </linearGradient>
          </defs>
          <ellipse cx="32" cy="54" rx="13" ry="3.8" fill="#CBD5E1" opacity="0.6" />
          <ellipse cx="32" cy="51.5" rx="9" ry="3.2" fill="#64748B" stroke="#334155" strokeWidth="1.1" />
          <rect x="29" y="28" width="6" height="23" rx="1.5" fill="url(#snPost)" stroke="#475569" strokeWidth="1.1" />
          <path d="M21 15 L36 12 L44 16 L44 29 L29 32 L21 28 Z" fill="url(#snPost)" stroke="#475569" strokeWidth="1.2" />
          <polygon points="21,15 31,17 31,31 21,28" fill="url(#snRed)" stroke="#991B1B" strokeWidth="1.1" />
          <ellipse cx="26" cy="23" rx="2.4" ry="3.4" fill="#1E293B" />
          <circle cx="25.5" cy="22" r="0.9" fill="#38BDF8" />
          <circle cx="38" cy="20" r="1.8" fill="#22C55E" />
        </svg>
      );
  }
}

const PALETTE_ITEMS: { kind: PaletteAssetKind; label: string }[] = [
  { kind: 'Reactor', label: 'Reactor' },
  { kind: 'Compressor', label: 'Compressor' },
  { kind: 'Tank', label: 'Tank' },
  { kind: 'Robot', label: 'Robot' },
  { kind: 'Drone', label: 'Drone' },
  { kind: 'Sensor', label: 'Sensor' },
  { kind: 'Pump', label: 'Pump' },
  { kind: 'AMR', label: 'AMR' },
  { kind: 'SafetyPLC', label: 'Safety PLC' },
];

export const Internal3DView: React.FC = () => {
  const {
    state,
    autonomousUnitTelemetry,
    updateAutonomousTelemetry,
    setInternal3dZone,
    toggleDarkFactoryMode,
    setR101TempSP,
    setLoadSP,
    addPlacedAsset,
    movePlacedAsset,
    removePlacedAsset,
    toggleEquipmentFault,
    resetPlantToNormal,
  } = usePlantStore();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [selectedObj, setSelectedObj] = useState<SelectedObjectInfo | null>(null);
  const selectedObjRef = useRef<SelectedObjectInfo | null>(null);
  selectedObjRef.current = selectedObj;

  const [moveMode, setMoveMode] = useState(false);
  const moveModeRef = useRef(false);
  moveModeRef.current = moveMode;

  // 6-Icon Left Rail interactive toggles/modals
  const [showPalette, setShowPalette] = useState(true);
  const [showMiniHud, setShowMiniHud] = useState(false);
  const [showDetails, setShowDetails] = useState(true);
  const [showRenderPopover, setShowRenderPopover] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const showGridRef = useRef(true);
  showGridRef.current = showGrid;
  const [showLabels, setShowLabels] = useState(true);
  const showLabelsRef = useRef(true);
  showLabelsRef.current = showLabels;
  const [showComparisonModal, setShowComparisonModal] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Refs shared between the scene lifecycle and React handlers
  const sceneRef = useRef<THREE.Scene | null>(null);
  const coreRef = useRef<CoreSceneRefs | null>(null);
  const ghubRef = useRef<GHubStorageRefs | null>(null);
  const ketRef = useRef<KetSceneRefs | null>(null);
  const gpsRef = useRef<GpsSceneRefs | null>(null);
  const dynamicMeshesRef = useRef<Map<string, THREE.Group>>(new Map());
  const fleetRuntimesRef = useRef<Map<string, AutonomousUnitRuntime>>(new Map());
  const fleetVisualRigsRef = useRef<Map<string, UnitVisualRig>>(new Map());
  const outlineRigRef = useRef<OutlineRig | null>(null);
  const feedbackEventsRef = useRef<InspectionFeedbackEvent[]>([]);
  const workpointsDirtyRef = useRef(true);
  const resettingViewRef = useRef(false);
  const spawnCounterRef = useRef(0);

  // Direct DOM refs for 3D->2D projected labels & 1.5s inspection feedback badges (zero React setState in rAF)
  const labelDomRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const feedbackDomRefs = useRef<(HTMLDivElement | null)[]>([]);

  // Live flow rate derived from loadSP (kg/h)
  const liveFlowRate = useMemo(() => {
    if (state.esdActive) return 0;
    return Math.round(state.loadSP * 20.6);
  }, [state.esdActive, state.loadSP]);

  const ghubFillPct = Math.min(100, Math.max(5, Math.round((state.ghubInventoryTon / 160000) * 100)));

  // Spawn an asset from Add Palette onto a clear slot around/on the plant
  const handleSpawnPaletteAsset = useCallback(
    (kind: PaletteAssetKind) => {
      const idx = spawnCounterRef.current++;
      const isProcessUnit =
        kind === 'Reactor' ||
        kind === 'Compressor' ||
        kind === 'Tank' ||
        kind === 'Pump' ||
        kind === 'SafetyPLC';
      let pos: [number, number, number];
      if (isProcessUnit) {
        // Place neatly along open bays on the concrete platform (y = 0.48)
        const slots: [number, number][] = [
          [-2.8, -2.2],
          [3.1, -2.2],
          [-5.6, 2.7],
          [-0.4, 2.9],
          [6.1, 2.5],
          [3.2, 0.2],
        ];
        const [sx, sz] = slots[idx % slots.length];
        const offset = Math.floor(idx / slots.length) * 0.85;
        pos = [sx + offset, 0.48, sz];
      } else {
        // Place autonomous fleet / sensors cleanly on outer patrol & logistics lanes (outside plinth, y = 0)
        const slots: [number, number][] = [
          [-4.4, LANE_LOGISTICS_OUT_Z],
          [1.6, LANE_LOGISTICS_OUT_Z],
          [6.8, LANE_PATROL_Z],
          [-9.3, 3.1],
          [9.2, -1.6],
          [0.2, LANE_LOGISTICS_RET_Z],
        ];
        const [sx, sz] = slots[idx % slots.length];
        const offset = Math.floor(idx / slots.length) * 0.7;
        pos = [sx + offset, 0, sz];
      }

      const newId = addPlacedAsset(kind, pos);
      const count = stateRef.current.placedAssets.length + 1;
      setSelectedObj({
        id: newId,
        label: `${kind}-${String(count).padStart(2, '0')}`,
        isDynamic: true,
      });
      setMoveMode(false);
    },
    [addPlacedAsset]
  );

  const handleResetView = useCallback(() => {
    resettingViewRef.current = true;
  }, []);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedObj || !selectedObj.isDynamic) return;
    removePlacedAsset(selectedObj.id);
    setSelectedObj(null);
    setMoveMode(false);
  }, [removePlacedAsset, selectedObj]);

  useEffect(() => {
    if (!showHelp && !showComparisonModal && !showRenderPopover) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowHelp(false);
        setShowComparisonModal(false);
        setShowRenderPopover(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHelp, showComparisonModal, showRenderPopover]);

  // Main Three.js scene mount (runs ONCE; continuous telemetry updates happen inside the render loop)
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const scene = new THREE.Scene();
    scene.background = stateRef.current.darkFactoryMode ? DARK_BG.clone() : LIGHT_BG.clone();
    scene.fog = new THREE.Fog(
      stateRef.current.darkFactoryMode ? 0x0b1120 : 0xeef1f5,
      36,
      96
    );
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.5, 160);
    camera.position.copy(DEFAULT_CAM_POS);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } else {
      renderer.shadowMap.enabled = false;
    }
    container.appendChild(renderer.domElement);

    // Studio IBL reflections via RoomEnvironment so metallic silver vessels look bright & clean
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(DEFAULT_CAM_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minPolarAngle = 0.22;
    controls.minDistance = 8;
    controls.maxDistance = 42;
    controls.update();

    const onControlStart = () => {
      resettingViewRef.current = false;
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Architectural Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.05);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff8ee, 1.5);
    keyLight.position.set(14, 22, 14);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 55;
      keyLight.shadow.camera.left = -15;
      keyLight.shadow.camera.right = 15;
      keyLight.shadow.camera.top = 13;
      keyLight.shadow.camera.bottom = -13;
      keyLight.shadow.bias = -0.0006;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.52);
    rimLight.position.set(-14, 12, -11);
    scene.add(rimLight);

    // Ground Floor Plane + Subtle Architectural Grid
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xf4f6f9,
      roughness: 0.92,
      metalness: 0.02,
    });
    const floorGeo = new THREE.PlaneGeometry(90, 90);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.y = -0.005;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gridHelper = new THREE.GridHelper(64, 42, 0xcbd5e1, 0xdce3ec);
    gridHelper.position.y = 0.004;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.45;
    });
    scene.add(gridHelper);

    // Build Core PDH Process Plant, G-Hub Storage Bay, KET LNG Terminal, GPS Power Plant & Shared Support Pads
    const core = buildCorePdhPlant(scene);
    coreRef.current = core;
    const ghub = buildGHubStorageBay(scene);
    ghubRef.current = ghub;
    const ket = buildKetTerminalBay(scene);
    ketRef.current = ket;
    const gps = buildGpsPowerPlantBay(scene);
    gpsRef.current = gps;
    const supportPads = buildFacilitySupportPads(scene);
    core.rootGroup.visible = stateRef.current.internal3dZone === 'pdh';
    ghub.rootGroup.visible = stateRef.current.internal3dZone === 'ghub';
    ket.rootGroup.visible = stateRef.current.internal3dZone === 'ket';
    gps.rootGroup.visible = stateRef.current.internal3dZone === 'gps';

    // Register Default Autonomous Fleet into Task-Driven FSM & attach zero-GC 3D scan/cargo rigs
    const registerUnit = (params: {
      unitId: string;
      label: string;
      role: AutonomousUnitRole;
      zone: Internal3DZone;
      isDynamic: boolean;
      rootGroup: THREE.Group;
      startPos: Vec3Tuple;
      quadrupedLegs?: THREE.Object3D[];
      droneRotors?: THREE.Object3D[];
    }) => {
      const runtime = createAutonomousUnitRuntime({
        unitId: params.unitId,
        label: params.label,
        role: params.role,
        zone: params.zone,
        isDynamic: params.isDynamic,
        startPos: params.startPos,
      });
      const rig = attachUnitVisualRig({
        unitId: params.unitId,
        role: params.role,
        rootGroup: params.rootGroup,
        scene,
        isDynamic: params.isDynamic,
        quadrupedLegs: params.quadrupedLegs,
        droneRotors: params.droneRotors,
      });
      fleetRuntimesRef.current.set(params.unitId, runtime);
      fleetVisualRigsRef.current.set(params.unitId, rig);
    };

    registerUnit({
      unitId: 'fleet-spot',
      label: '4족 순찰로봇 SPOT',
      role: 'Robot',
      zone: 'pdh',
      isDynamic: false,
      rootGroup: core.quadrupedGroup,
      startPos: { x: -2.1, y: 0, z: LANE_PATROL_Z },
      quadrupedLegs: core.quadrupedLegs,
    });
    registerUnit({
      unitId: 'fleet-drone',
      label: '감시 드론 DRN-01',
      role: 'Drone',
      zone: 'pdh',
      isDynamic: false,
      rootGroup: core.droneGroup,
      startPos: { x: 7.6, y: 4.5, z: 2.8 },
      droneRotors: core.droneRotors,
    });
    registerUnit({
      unitId: 'fleet-amr',
      label: '물류 AMR 로봇',
      role: 'AMR',
      zone: 'pdh',
      isDynamic: false,
      rootGroup: core.amrGroup,
      startPos: { x: 4.8, y: 0, z: LANE_LOGISTICS_OUT_Z },
    });
    registerUnit({
      unitId: 'fleet-ugv',
      label: 'UGV 물류·순찰차량',
      role: 'UGV',
      zone: 'pdh',
      isDynamic: false,
      rootGroup: core.ugvGroup,
      startPos: { x: -6.2, y: 0, z: LANE_LOGISTICS_RET_Z },
    });
    registerUnit({
      unitId: 'ghub-robot',
      label: '저장동 가스순찰 로봇',
      role: 'Robot',
      zone: 'ghub',
      isDynamic: false,
      rootGroup: ghub.patrolRobotGroup,
      startPos: { x: 0, y: 0, z: LANE_PATROL_Z },
    });
    registerUnit({
      unitId: 'ket-robot',
      label: 'KET 초저온 순찰 SPOT',
      role: 'Robot',
      zone: 'ket',
      isDynamic: false,
      rootGroup: ket.patrolRobotGroup,
      startPos: { x: -2.6, y: 0, z: LANE_PATROL_Z },
      quadrupedLegs: ket.patrolRobotLegs,
    });
    registerUnit({
      unitId: 'ket-drone',
      label: 'KET LNG 감시 드론',
      role: 'Drone',
      zone: 'ket',
      isDynamic: false,
      rootGroup: ket.droneGroup,
      startPos: { x: 5.5, y: 4.6, z: 2.6 },
      droneRotors: ket.droneRotors,
    });
    registerUnit({
      unitId: 'gps-robot',
      label: 'GPS 터빈 순찰 UGV',
      role: 'Robot',
      zone: 'gps',
      isDynamic: false,
      rootGroup: gps.patrolRobotGroup,
      startPos: { x: -2.0, y: 0, z: LANE_PATROL_Z },
    });
    registerUnit({
      unitId: 'gps-drone',
      label: 'GPS 열화상 드론',
      role: 'Drone',
      zone: 'gps',
      isDynamic: false,
      rootGroup: gps.droneGroup,
      startPos: { x: 5.2, y: 4.9, z: 2.4 },
      droneRotors: gps.droneRotors,
    });

    // Apply crisp architectural CAD ink outlines to ALL 4 facility bays, Support Pads & Autonomous Fleet models
    const outlineRig = createArchitecturalOutlineRig({
      edgeColor: 0x243142,
      edgeOpacity: 0.78,
      hullThickness: 0.022,
      edgeThresholdDeg: 22,
      includeCurvedHull: true,
    });
    outlineRigRef.current = outlineRig;
    outlineRig.setTheme(stateRef.current.darkFactoryMode);
    applyArchitecturalOutlines(core.rootGroup, outlineRig);
    applyArchitecturalOutlines(ghub.rootGroup, outlineRig);
    applyArchitecturalOutlines(ket.rootGroup, outlineRig);
    applyArchitecturalOutlines(gps.rootGroup, outlineRig);
    applyArchitecturalOutlines(supportPads.rootGroup, outlineRig);

    // Initial AI Control Wall draw
    updateAiWallTextures(core.aiWallPanels, stateRef.current);

    // Selection Highlight Ring on Floor
    const selRingGeo = new THREE.RingGeometry(1.38, 1.62, 40);
    selRingGeo.rotateX(-Math.PI / 2);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: 0xe01e48,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const selectionRing = new THREE.Mesh(selRingGeo, selRingMat);
    selectionRing.visible = false;
    scene.add(selectionRing);

    // Reusable Red Pulsing Fault Warning Ring Pool (for [고장 전환 / 정상 복구] equipment simulation)
    const faultRingGeo = new THREE.TorusGeometry(1.75, 0.09, 12, 44);
    faultRingGeo.rotateX(Math.PI / 2);
    const faultRingMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xdc2626),
      emissiveIntensity: 1.85,
      transparent: true,
      opacity: 0.9,
    });
    const faultRingPool: THREE.Mesh[] = Array.from({ length: 6 }, () => {
      const m = new THREE.Mesh(faultRingGeo, faultRingMat);
      m.visible = false;
      scene.add(m);
      return m;
    });

    // Sync any pre-existing dynamic assets from store on mount
    const currentDynamicAssets = stateRef.current.placedAssets.filter((a) => a.isDynamic);
    for (const asset of currentDynamicAssets) {
      const kind: PaletteAssetKind = asset.paletteKind ?? 'Sensor';
      const mesh = buildDynamicPaletteAsset(asset.id, kind, asset.label);
      mesh.position.set(asset.position[0], asset.position[1], asset.position[2]);
      scene.add(mesh);
      dynamicMeshesRef.current.set(asset.id, mesh);
      if (kind === 'Robot' || kind === 'Drone' || kind === 'AMR') {
        registerUnit({
          unitId: asset.id,
          label: asset.label,
          role: kind,
          zone: stateRef.current.internal3dZone,
          isDynamic: true,
          rootGroup: mesh,
          startPos: {
            x: asset.position[0],
            y: kind === 'Drone' ? 3.8 : 0,
            z: asset.position[2],
          },
          quadrupedLegs: mesh.userData.quadrupedLegs as THREE.Object3D[] | undefined,
          droneRotors: mesh.userData.droneRotors as THREE.Object3D[] | undefined,
        });
      }
      applyArchitecturalOutlines(mesh, outlineRig);
    }
    workpointsDirtyRef.current = true;

    // Raycaster & Pointer Handling (Click to select or move)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    let pointerDownX = 0;
    let pointerDownY = 0;

    const findObjectById = (id: string): THREE.Object3D | null => {
      const dyn = dynamicMeshesRef.current.get(id);
      if (dyn) return dyn;
      for (const s of core.selectables) {
        if (s.userData.selectableId === id) return s;
      }
      for (const s of ghub.selectables) {
        if (s.userData.selectableId === id) return s;
      }
      for (const s of ket.selectables) {
        if (s.userData.selectableId === id) return s;
      }
      for (const s of gps.selectables) {
        if (s.userData.selectableId === id) return s;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      if (dx * dx + dy * dy > 25) return; // Was an orbit drag, not a click

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      // Move Mode: reposition selected object to clicked ground/platform point
      if (moveModeRef.current && selectedObjRef.current) {
        const target = findObjectById(selectedObjRef.current.id);
        if (target && raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
          const clampedX = Math.max(-11.5, Math.min(11.5, Number(hitPoint.x.toFixed(2))));
          const clampedZ = Math.max(-6.5, Math.min(8.5, Number(hitPoint.z.toFixed(2))));
          const onPlatform =
            clampedX >= -8.0 && clampedX <= 8.0 && clampedZ >= -4.8 && clampedZ <= 5.2;
          const nextY = onPlatform ? core.platformTopY : 0;
          target.position.set(clampedX, nextY, clampedZ);
          if (selectedObjRef.current.id === 'core-k101') {
            core.k101BasePos.set(clampedX, nextY, clampedZ);
          }
          const movedUnit = fleetRuntimesRef.current.get(selectedObjRef.current.id);
          if (movedUnit) {
            movedUnit.pos.x = clampedX;
            movedUnit.pos.z = clampedZ;
            movedUnit.pos.y = movedUnit.role === 'Drone' ? Math.max(2.6, movedUnit.pos.y) : 0;
            movedUnit.waypoints = [];
          }
          if (selectedObjRef.current.isDynamic) {
            movePlacedAsset(selectedObjRef.current.id, [clampedX, nextY, clampedZ]);
          }
          workpointsDirtyRef.current = true;
          setMoveMode(false);
        }
        return;
      }

      // Normal Selection Raycast (only against currently visible zone + dynamic assets)
      const activeZone = stateRef.current.internal3dZone;
      const zoneSelectables =
        activeZone === 'ghub'
          ? ghub.selectables
          : activeZone === 'ket'
          ? ket.selectables
          : activeZone === 'gps'
          ? gps.selectables
          : core.selectables;
      const candidates: THREE.Object3D[] = [
        ...zoneSelectables,
        ...Array.from(dynamicMeshesRef.current.values()),
      ];
      const hits = raycaster.intersectObjects(candidates, true);
      if (hits.length > 0) {
        const hitObj = hits[0].object;
        const id = hitObj.userData.selectableId as string | undefined;
        const label = hitObj.userData.selectableLabel as string | undefined;
        const isDynamic = Boolean(hitObj.userData.isDynamic);
        if (id && label) {
          setSelectedObj({ id, label, isDynamic });
          return;
        }
      }
      setSelectedObj(null);
      setMoveMode(false);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // WebGL context loss guard
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 320);
        const h = Math.max(Math.floor(entry.contentRect.height), 240);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Pre-allocated scratch objects for zero-GC render loop
    const projVec = new THREE.Vector3();
    const worldPos = new THREE.Vector3();
    const bgScratch = new THREE.Color();
    const floorScratch = new THREE.Color();
    const pipeBlueScratch = new THREE.Color(0x2563eb);
    let lastAiWallSig = '';
    let lastWorkpointSig = '';
    let cachedWorkpoints: FacilityWorkpointSet | null = null;
    let lastTelemetryPushTime = 0;
    let disposed = false;
    let rafId = 0;
    let timeoutId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    // Software-WebGL GPU completion pacer so headless Chromium never stalls or deadlocks
    const afterDraw = (next: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        timeoutId = window.setTimeout(next, 90);
        return;
      }
      gl.flush();
      let polls = 0;
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        polls += 1;
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status !== gl.TIMEOUT_EXPIRED || polls >= 12) {
          gl.deleteSync(sync);
          timeoutId = window.setTimeout(next, 85);
        } else {
          timeoutId = window.setTimeout(poll, 16);
        }
      };
      poll();
    };

    const tick = () => {
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      elapsed += dt;

      const s = stateRef.current;

      // 0. Zero-Recreation 4-Zone Visibility Toggle ([PDH] | [G-HUB] | [KET] | [GPS])
      const activeZone = s.internal3dZone;
      const isPdhZone = activeZone === 'pdh';
      const isGhubZone = activeZone === 'ghub';
      const isKetZone = activeZone === 'ket';
      const isGpsZone = activeZone === 'gps';
      core.rootGroup.visible = isPdhZone;
      ghub.rootGroup.visible = isGhubZone;
      ket.rootGroup.visible = isKetZone;
      gps.rootGroup.visible = isGpsZone;

      // 1. Camera Reset Smooth Damping
      if (resettingViewRef.current) {
        camera.position.lerp(DEFAULT_CAM_POS, Math.min(1, dt * 6.5));
        controls.target.lerp(DEFAULT_CAM_TARGET, Math.min(1, dt * 6.5));
        if (
          camera.position.distanceTo(DEFAULT_CAM_POS) < 0.06 &&
          controls.target.distanceTo(DEFAULT_CAM_TARGET) < 0.04
        ) {
          camera.position.copy(DEFAULT_CAM_POS);
          controls.target.copy(DEFAULT_CAM_TARGET);
          resettingViewRef.current = false;
        }
      }
      controls.update();

      // 2. Light Mode vs Dark Factory Mode Atmosphere (crisp transition on GPU & software WebGL)
      const darkTarget = s.darkFactoryMode ? 1 : 0;
      const lerpAlpha = isSoftwareGl ? 1.0 : Math.min(1, dt * 10.0);
      bgScratch.copy(s.darkFactoryMode ? DARK_BG : LIGHT_BG);
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(bgScratch, lerpAlpha);
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.lerp(bgScratch, lerpAlpha);
      }
      floorScratch.setHex(s.darkFactoryMode ? 0x070c18 : 0xf4f6f9);
      floorMat.color.lerp(floorScratch, lerpAlpha);
      const targetConc = s.darkFactoryMode ? CONCRETE_DARK : CONCRETE_LIGHT;
      const targetSide = s.darkFactoryMode ? CONCRETE_SIDE_DARK : CONCRETE_SIDE_LIGHT;
      core.concreteMat.color.lerp(targetConc, lerpAlpha);
      core.concreteSideMat.color.lerp(targetSide, lerpAlpha);
      ghub.concreteMat.color.lerp(targetConc, lerpAlpha);
      ghub.concreteSideMat.color.lerp(targetSide, lerpAlpha);
      ket.concreteMat.color.lerp(targetConc, lerpAlpha);
      ket.concreteSideMat.color.lerp(targetSide, lerpAlpha);
      gps.concreteMat.color.lerp(targetConc, lerpAlpha);
      gps.concreteSideMat.color.lerp(targetSide, lerpAlpha);

      scene.environmentIntensity +=
        ((s.darkFactoryMode ? 0.14 : 1.0) - scene.environmentIntensity) * lerpAlpha;
      hemiLight.intensity += ((s.darkFactoryMode ? 0.16 : 1.05) - hemiLight.intensity) * lerpAlpha;
      keyLight.intensity += ((s.darkFactoryMode ? 0.25 : 1.5) - keyLight.intensity) * lerpAlpha;
      keyLight.color.lerp(s.darkFactoryMode ? KEY_LIGHT_DARK : KEY_LIGHT_NORMAL, lerpAlpha);
      rimLight.intensity += ((s.darkFactoryMode ? 0.65 : 0.52) - rimLight.intensity) * lerpAlpha;
      renderer.toneMappingExposure +=
        ((s.darkFactoryMode ? 0.92 : 1.06) - renderer.toneMappingExposure) * lerpAlpha;

      gridHelper.visible = showGridRef.current;
      gridMats.forEach((m) => {
        m.opacity = s.darkFactoryMode ? 0.18 : 0.45;
      });
      outlineRig.setTheme(s.darkFactoryMode);

      // 3. H-101 Furnace Radiant Flame & PointLight (linked to h101TempPV & ESD)
      if (s.esdActive || !isPdhZone) {
        core.furnaceFlameMesh.visible = !s.esdActive;
        core.furnaceLight.intensity = 0;
      } else {
        core.furnaceFlameMesh.visible = true;
        const heatFactor = Math.max(0.25, Math.min(1.6, (s.h101TempPV - 540) / 85));
        const flicker = 0.92 + Math.sin(elapsed * 9.5) * 0.08;
        const darkBoost = darkTarget ? 1.55 : 1.0;
        core.furnaceFlameMat.emissiveIntensity = 1.65 * heatFactor * flicker * darkBoost;
        core.furnaceLight.intensity = 4.6 * heatFactor * flicker * darkBoost;
      }

      // 3B. G-Hub Storage Bay Cutaway Propane Level Animation (Synced to ERP ghubInventoryTon)
      if (isGhubZone) {
        const fillRatio = Math.max(0.1, Math.min(0.96, s.ghubInventoryTon / 160000));
        const targetH = ghub.liquidMaxH * fillRatio;
        const levelAlpha = isSoftwareGl ? 1.0 : Math.min(1, dt * 4.5);
        const curH1 = ghub.tk01LiquidMesh.scale.y + (targetH - ghub.tk01LiquidMesh.scale.y) * levelAlpha;
        const targetH2 = ghub.liquidMaxH * Math.max(0.08, fillRatio - 0.04);
        const curH2 = ghub.tk02LiquidMesh.scale.y + (targetH2 - ghub.tk02LiquidMesh.scale.y) * levelAlpha;

        ghub.tk01LiquidMesh.scale.y = curH1;
        ghub.tk01LiquidMesh.position.y = ghub.liquidBaseY + curH1 / 2;
        ghub.tk01MeniscusMesh.position.y = ghub.liquidBaseY + curH1 + 0.02;

        ghub.tk02LiquidMesh.scale.y = curH2;
        ghub.tk02LiquidMesh.position.y = ghub.liquidBaseY + curH2 / 2;
        ghub.tk02MeniscusMesh.position.y = ghub.liquidBaseY + curH2 + 0.02;

        ghub.liquidMat.emissiveIntensity = s.darkFactoryMode ? 0.95 : 0.45;
        ghub.pipeMat.color.lerp(s.esdActive ? PIPE_ESD : pipeBlueScratch, lerpAlpha);

        const gFlowSpeed = s.esdActive ? 0 : Math.max(0.06, (s.loadSP / 100) * 0.22);
        for (const fs of ghub.flowSpheres) {
          if (gFlowSpeed > 0) fs.t = (fs.t + dt * gFlowSpeed * fs.speedMult) % 1;
          fs.curve.getPointAt(fs.t, fs.mesh.position);
        }
      }

      // 3C. KET LNG Terminal Cryogenic Animation (Liquid Gauge, BOG Compressor Rotor, Cyan Cryo Flow)
      if (isKetZone) {
        const lngFill = Math.max(0.14, Math.min(0.94, 0.72 + ((s.ghubInventoryTon - 128400) / 160000) * 0.6));
        const lvlAlpha = isSoftwareGl ? 1.0 : Math.min(1, dt * 4.5);
        const h1 = ket.lng01LiquidMesh.scale.y + (ket.liquidMaxH * lngFill - ket.lng01LiquidMesh.scale.y) * lvlAlpha;
        const h2 =
          ket.lng02LiquidMesh.scale.y +
          (ket.liquidMaxH * Math.max(0.12, lngFill - 0.05) - ket.lng02LiquidMesh.scale.y) * lvlAlpha;
        ket.lng01LiquidMesh.scale.y = h1;
        ket.lng01LiquidMesh.position.y = ket.liquidBaseY + h1 / 2;
        ket.lng02LiquidMesh.scale.y = h2;
        ket.lng02LiquidMesh.position.y = ket.liquidBaseY + h2 / 2;
        if (!s.esdActive) {
          ket.bogRotor.rotation.z += dt * Math.max(1.5, (s.loadSP / 100) * 9.0);
        }
        ket.pipeMat.color.lerp(s.esdActive ? PIPE_ESD : pipeBlueScratch, lerpAlpha);
        const kFlowSpeed = s.esdActive ? 0 : Math.max(0.06, (s.loadSP / 100) * 0.24);
        for (const fs of ket.flowSpheres) {
          if (kFlowSpeed > 0) fs.t = (fs.t + dt * kFlowSpeed * fs.speedMult) % 1;
          fs.curve.getPointAt(fs.t, fs.mesh.position);
        }
      }

      // 3D. GPS Combined-Cycle Power Plant Animation (Gas/Steam Turbines, Cooling Fans, Steam Plumes)
      if (isGpsZone) {
        const powerOn = !s.esdActive;
        const spin = powerOn ? Math.max(1.6, (s.loadSP / 100) * 10.5) : 0;
        gps.gtRotor.rotation.z += dt * spin;
        gps.stRotor.rotation.z += dt * spin * 0.85;
        for (const fan of gps.ctFans) {
          fan.rotation.y += dt * (powerOn ? 5.5 : 0);
        }
        const combHex = !powerOn
          ? 0x334155
          : s.fuelMode === 'LPG'
          ? 0xf97316
          : s.fuelMode === 'ETHANE'
          ? 0x10b981
          : 0x38bdf8;
        gps.gtCombustionMat.color.setHex(combHex);
        gps.gtCombustionMat.emissive.setHex(combHex);
        gps.gtCombustionMat.emissiveIntensity = powerOn ? (s.darkFactoryMode ? 2.4 : 1.55) : 0.1;
        for (const puff of gps.steamPuffs) {
          puff.mesh.visible = powerOn;
          if (powerOn) {
            const cyc = ((elapsed * 0.45 + puff.phase) % 1 + 1) % 1;
            puff.mesh.position.y = puff.baseY + cyc * 1.55;
            const sc = 0.65 + cyc * 1.1;
            puff.mesh.scale.set(sc, sc * 0.82, sc);
          }
        }
        gps.pipeMat.color.lerp(s.esdActive ? PIPE_ESD : PIPE_NORMAL, lerpAlpha);
        const pFlowSpeed = powerOn ? Math.max(0.06, (s.loadSP / 100) * 0.26) : 0;
        for (const fs of gps.flowSpheres) {
          if (pFlowSpeed > 0) fs.t = (fs.t + dt * pFlowSpeed * fs.speedMult) % 1;
          fs.curve.getPointAt(fs.t, fs.mesh.position);
        }
      }

      // 4. K-101 Compressor Rotor Spin & Vibration Warning Ring (> 4.5 mm/s)
      const compRunning = !s.esdActive && (s.compressors.k101a || s.compressors.k101b);
      if (compRunning) {
        const rpmSpeed = Math.max(1.2, (s.loadSP / 100) * 8.5);
        core.k101Rotor.rotation.x += dt * rpmSpeed;
      }

      if (s.k101Vibration > 4.5) {
        core.k101WarningRing.visible = true;
        const pulse = 0.55 + Math.sin(elapsed * 10) * 0.45;
        core.k101WarningMat.opacity = 0.45 + pulse * 0.5;
        core.k101WarningMat.emissiveIntensity = 1.4 + pulse * 1.4;
        const amp = Math.min(0.08, (s.k101Vibration - 4.0) * 0.018);
        core.k101Group.position.set(
          core.k101BasePos.x + Math.sin(elapsed * 52) * amp,
          core.k101BasePos.y,
          core.k101BasePos.z + Math.cos(elapsed * 47) * amp
        );
      } else {
        core.k101WarningRing.visible = false;
        core.k101WarningMat.opacity = 0;
        core.k101Group.position.copy(core.k101BasePos);
      }

      // 5. Orange 3D Piping & Animated Fluid Flow Spheres
      const targetPipeColor = s.esdActive ? PIPE_ESD : PIPE_NORMAL;
      for (const pm of core.pipeMaterials) {
        pm.color.lerp(targetPipeColor, lerpAlpha);
        pm.emissive.setHex(s.esdActive ? 0x7f1d1d : s.darkFactoryMode ? 0x9a3412 : 0x000000);
        pm.emissiveIntensity = s.esdActive ? 0.55 : s.darkFactoryMode ? 0.55 : 0.0;
      }

      const flowSpeed = s.esdActive ? 0 : Math.max(0.05, (s.loadSP / 100) * 0.24);
      core.flowSphereMat.color.setHex(s.esdActive ? 0xf87171 : 0xfef08a);
      core.flowSphereMat.emissive.setHex(s.esdActive ? 0xdc2626 : 0xfacc15);
      core.flowSphereMat.emissiveIntensity = s.darkFactoryMode ? 2.6 : 1.7;

      for (const fs of core.flowSpheres) {
        if (flowSpeed > 0) {
          fs.t = (fs.t + dt * flowSpeed * fs.speedMult) % 1;
        }
        fs.curve.getPointAt(fs.t, fs.mesh.position);
      }

      // 6. Task-Driven Autonomous Fleet FSM (Default + Dynamic Robot / Drone / AMR / UGV)
      const wpSig = `${s.internal3dZone}|${s.placedAssets.length}|${core.k101BasePos.x.toFixed(1)},${core.k101BasePos.z.toFixed(1)}`;
      if (!cachedWorkpoints || workpointsDirtyRef.current || wpSig !== lastWorkpointSig) {
        lastWorkpointSig = wpSig;
        workpointsDirtyRef.current = false;
        const livePositions = new Map<string, Vec3Tuple>([
          ['core-h101', { x: core.furnaceGroup.position.x, y: core.furnaceGroup.position.y, z: core.furnaceGroup.position.z }],
          ['core-r101', { x: core.r101Group.position.x, y: core.r101Group.position.y, z: core.r101Group.position.z }],
          ['core-r102', { x: core.r102Group.position.x, y: core.r102Group.position.y, z: core.r102Group.position.z }],
          ['core-k101', { x: core.k101BasePos.x, y: core.k101BasePos.y, z: core.k101BasePos.z }],
          ['core-c201', { x: core.c201Group.position.x, y: core.c201Group.position.y, z: core.c201Group.position.z }],
          ['ghub-tk01', { x: ghub.tk01Group.position.x, y: ghub.tk01Group.position.y, z: ghub.tk01Group.position.z }],
          ['ghub-tk02', { x: ghub.tk02Group.position.x, y: ghub.tk02Group.position.y, z: ghub.tk02Group.position.z }],
          ['ghub-manifold', { x: ghub.manifoldGroup.position.x, y: ghub.manifoldGroup.position.y, z: ghub.manifoldGroup.position.z }],
          ['ket-lng01', { x: ket.lng01Group.position.x, y: ket.lng01Group.position.y, z: ket.lng01Group.position.z }],
          ['ket-lng02', { x: ket.lng02Group.position.x, y: ket.lng02Group.position.y, z: ket.lng02Group.position.z }],
          ['ket-orv301', { x: ket.orvGroup.position.x, y: ket.orvGroup.position.y, z: ket.orvGroup.position.z }],
          ['ket-bog301', { x: ket.bogGroup.position.x, y: ket.bogGroup.position.y, z: ket.bogGroup.position.z }],
          ['gps-gt401', { x: gps.gtGroup.position.x, y: gps.gtGroup.position.y, z: gps.gtGroup.position.z }],
          ['gps-hrsg401', { x: gps.hrsgGroup.position.x, y: gps.hrsgGroup.position.y, z: gps.hrsgGroup.position.z }],
          ['gps-st401', { x: gps.stGroup.position.x, y: gps.stGroup.position.y, z: gps.stGroup.position.z }],
          ['gps-ct401', { x: gps.ctGroup.position.x, y: gps.ctGroup.position.y, z: gps.ctGroup.position.z }],
        ]);
        cachedWorkpoints = buildFacilityWorkpoints(s.internal3dZone, s.placedAssets, livePositions);
      }

      const activeUnits: AutonomousUnitRuntime[] = [];
      for (const unit of fleetRuntimesRef.current.values()) {
        const isActiveInZone = unit.isDynamic || unit.zone === s.internal3dZone;
        if (isActiveInZone) {
          if (unit.zone !== s.internal3dZone && unit.isDynamic) {
            unit.zone = s.internal3dZone;
            unit.assignedTargetId = null;
            unit.waypoints = [];
            unit.fsmState =
              unit.role === 'Robot'
                ? 'NEXT_TASK'
                : unit.role === 'Drone'
                ? 'TRANSIT_NEXT'
                : 'TO_DOCK';
          }
          activeUnits.push(unit);
        } else {
          // Hide world-space scan rings for inactive zone units
          const inactiveRig = fleetVisualRigsRef.current.get(unit.unitId);
          if (inactiveRig?.surfaceScanRingGroup) {
            inactiveRig.surfaceScanRingGroup.visible = false;
          }
        }
      }

      feedbackEventsRef.current = stepAutonomousFleetFsm(
        activeUnits,
        cachedWorkpoints,
        {
          esdActive: s.esdActive,
          k101Vibration: s.k101Vibration,
          faultedEquipmentIds: s.faultedEquipmentIds,
          simPaused: s.simPaused,
          simSpeed: s.simSpeed,
        },
        dt,
        elapsed,
        feedbackEventsRef.current
      );

      for (const unit of activeUnits) {
        const rig = fleetVisualRigsRef.current.get(unit.unitId);
        if (rig) {
          syncVisualRigFromRuntime(rig, unit, dt, elapsed, s.darkFactoryMode);
        }
      }

      // Throttled live telemetry push to central store (~350ms) for Details Panel Unit Monitor
      if (now - lastTelemetryPushTime >= 350) {
        lastTelemetryPushTime = now;
        updateAutonomousTelemetry(buildUnitTelemetrySnapshot(activeUnits));
      }

      // 7. Selection Highlight Ring Tracking
      const sel = selectedObjRef.current;
      if (sel) {
        const targetObj = findObjectById(sel.id);
        if (targetObj && targetObj.visible) {
          targetObj.getWorldPosition(worldPos);
          selectionRing.visible = true;
          selectionRing.position.set(worldPos.x, worldPos.y + 0.04, worldPos.z);
          const sPulse = 1 + Math.sin(elapsed * 5) * 0.06;
          selectionRing.scale.set(sPulse, sPulse, 1);
        } else {
          selectionRing.visible = false;
        }
      } else {
        selectionRing.visible = false;
      }

      // 7B. Pulsing Red Fault Warning Rings for Any Faulted Equipment IDs
      const faultPulse = 0.55 + Math.sin(elapsed * 9.0) * 0.45;
      faultRingMat.opacity = 0.45 + faultPulse * 0.5;
      faultRingMat.emissiveIntensity = 1.4 + faultPulse * 1.5;
      let poolIdx = 0;
      for (const fId of s.faultedEquipmentIds) {
        if (poolIdx >= faultRingPool.length) break;
        const targetObj = findObjectById(fId);
        const ownerZone: Internal3DZone | 'dynamic' =
          fId.startsWith('ghub-')
            ? 'ghub'
            : fId.startsWith('ket-')
            ? 'ket'
            : fId.startsWith('gps-')
            ? 'gps'
            : fId.startsWith('core-') || fId.startsWith('fleet-')
            ? 'pdh'
            : 'dynamic';
        if (targetObj && (ownerZone === 'dynamic' || ownerZone === activeZone)) {
          targetObj.getWorldPosition(worldPos);
          const ringMesh = faultRingPool[poolIdx++];
          ringMesh.visible = true;
          ringMesh.position.set(worldPos.x, worldPos.y + 0.09, worldPos.z);
          const sc = ownerZone === 'ghub' || ownerZone === 'ket' ? 1.55 : 1.0 + faultPulse * 0.08;
          ringMesh.scale.set(sc, sc, 1);
        }
      }
      for (let i = poolIdx; i < faultRingPool.length; i++) {
        faultRingPool[i].visible = false;
      }

      // 8. Rear 3-Panel Panoramic AI Control Wall
      const aiSig = `${s.tickCount}|${s.esdActive}|${s.loadSP.toFixed(1)}|${s.r101TempPV.toFixed(1)}|${s.k101Vibration.toFixed(1)}|${s.kosmoMetrics.unmannedRate}|${s.pdmOrders.length}`;
      if (aiSig !== lastAiWallSig) {
        lastAiWallSig = aiSig;
        updateAiWallTextures(core.aiWallPanels, s);
      }

      // 9. Render Frame
      renderer.render(scene, camera);

      // 10. Project Active Zone 3D Anchors -> 2D HTML Labels (Respects showLabels toggle)
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const allAnchors = [
        ...core.labelAnchors.map((a) => ({ ...a, zone: 'pdh' as const })),
        ...ghub.labelAnchors.map((a) => ({ ...a, zone: 'ghub' as const })),
        ...ket.labelAnchors.map((a) => ({ ...a, zone: 'ket' as const })),
        ...gps.labelAnchors.map((a) => ({ ...a, zone: 'gps' as const })),
      ];
      for (const anchor of allAnchors) {
        const el = labelDomRefs.current[anchor.id];
        if (!el) continue;
        if (!showLabelsRef.current || anchor.zone !== s.internal3dZone) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        anchor.object.getWorldPosition(projVec);
        projVec.y += anchor.yOffset;
        projVec.project(camera);
        if (projVec.z > 1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
        } else {
          const sx = (projVec.x * 0.5 + 0.5) * cw;
          const sy = (-projVec.y * 0.5 + 0.5) * ch;
          el.style.opacity = '1';
          el.style.pointerEvents = 'auto';
          el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
        }
      }

      // 10B. Project 1.5s Mini Inspection / Delivery Completion Feedback Badges ('점검 완료 ✓')
      const feedbacks = feedbackEventsRef.current;
      for (let i = 0; i < 6; i++) {
        const el = feedbackDomRefs.current[i];
        if (!el) continue;
        const fb = feedbacks[i];
        if (!fb) {
          el.style.opacity = '0';
          continue;
        }
        projVec.set(fb.worldPos.x, fb.worldPos.y + (1.5 - fb.remainingSec) * 0.45, fb.worldPos.z);
        projVec.project(camera);
        if (projVec.z > 1) {
          el.style.opacity = '0';
        } else {
          const sx = (projVec.x * 0.5 + 0.5) * cw;
          const sy = (-projVec.y * 0.5 + 0.5) * ch;
          const fade = Math.min(1, fb.remainingSec / 0.35);
          el.textContent = fb.message;
          el.style.opacity = String(fade.toFixed(2));
          el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      tick();
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      // Dispose AI Wall CanvasTextures
      for (const panel of core.aiWallPanels) {
        panel.texture.dispose();
      }
      // Dispose PMREM environment & all scene meshes/materials (includes all scan cones, rings, pads & dynamic units)
      envTarget.dispose();
      pmrem.dispose();
      disposeObjectTree(scene);
      outlineRig.dispose();
      outlineRigRef.current = null;
      dynamicMeshesRef.current.clear();
      fleetRuntimesRef.current.clear();
      fleetVisualRigsRef.current.clear();
      sceneRef.current = null;
      coreRef.current = null;
      ghubRef.current = null;
      ketRef.current = null;
      gpsRef.current = null;

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [movePlacedAsset, updateAutonomousTelemetry]);

  // Synchronize dynamically added/moved/deleted palette assets without recreating the 3D scene
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const map = dynamicMeshesRef.current;
    const dynamicAssets = state.placedAssets.filter((a) => a.isDynamic);
    const activeIds = new Set(dynamicAssets.map((a) => a.id));

    // Remove & dispose deleted assets (and their FSM runtime / world-space scan rings)
    for (const [id, group] of map.entries()) {
      if (!activeIds.has(id)) {
        const rig = fleetVisualRigsRef.current.get(id);
        if (rig?.surfaceScanRingGroup) {
          scene.remove(rig.surfaceScanRingGroup);
          disposeObjectTree(rig.surfaceScanRingGroup);
        }
        fleetVisualRigsRef.current.delete(id);
        fleetRuntimesRef.current.delete(id);
        scene.remove(group);
        disposeObjectTree(group);
        map.delete(id);
      }
    }

    // Add new assets and enroll Robot/Drone/AMR immediately into Task-Driven FSM
    for (const asset of dynamicAssets) {
      const existing = map.get(asset.id);
      const kind: PaletteAssetKind = asset.paletteKind ?? 'Sensor';
      const isFsmUnit = kind === 'Robot' || kind === 'Drone' || kind === 'AMR';

      if (!existing) {
        const group = buildDynamicPaletteAsset(asset.id, kind, asset.label);
        group.position.set(asset.position[0], asset.position[1], asset.position[2]);
        scene.add(group);
        map.set(asset.id, group);

        if (isFsmUnit) {
          const runtime = createAutonomousUnitRuntime({
            unitId: asset.id,
            label: asset.label,
            role: kind,
            zone: stateRef.current.internal3dZone,
            isDynamic: true,
            startPos: {
              x: asset.position[0],
              y: kind === 'Drone' ? 3.8 : 0,
              z: asset.position[2],
            },
          });
          const rig = attachUnitVisualRig({
            unitId: asset.id,
            role: kind,
            rootGroup: group,
            scene,
            isDynamic: true,
            quadrupedLegs: group.userData.quadrupedLegs as THREE.Object3D[] | undefined,
            droneRotors: group.userData.droneRotors as THREE.Object3D[] | undefined,
          });
          fleetRuntimesRef.current.set(asset.id, runtime);
          fleetVisualRigsRef.current.set(asset.id, rig);
        }
        if (outlineRigRef.current) {
          applyArchitecturalOutlines(group, outlineRigRef.current);
        }
      } else if (!isFsmUnit) {
        // Static equipment follows store coordinates; FSM units move continuously in rAF
        existing.position.set(asset.position[0], asset.position[1], asset.position[2]);
      }
    }
    workpointsDirtyRef.current = true;
  }, [state.placedAssets]);

  const isDark = state.darkFactoryMode;
  const cardSurface = isDark
    ? 'bg-slate-900/95 border-slate-700/90 text-slate-100 shadow-2xl'
    : 'bg-white/95 border-slate-200/90 text-slate-800 shadow-[0_8px_28px_rgba(15,23,42,0.08)]';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';

  const tempPct = Math.max(0, Math.min(100, ((state.r101TempSP - 575) / (630 - 575)) * 100));
  const loadPct = Math.max(0, Math.min(100, ((state.loadSP - 50) / (110 - 50)) * 100));

  const autonomousCount = useMemo(
    () =>
      state.placedAssets.filter(
        (a) =>
          a.type === 'ROBOT' ||
          a.type === 'AMR' ||
          a.type === 'DRONE' ||
          a.type === 'IIOT_SENSOR' ||
          a.type === 'SAFETY_INTERLOCK'
      ).length,
    [state.placedAssets]
  );

  // Target equipment for [고장 전환 / 정상 복구] simulation button in Details Panel
  const selectedUnitTelemetry = selectedObj ? autonomousUnitTelemetry[selectedObj.id] ?? null : null;
  const activeUnitList = useMemo(
    () => Object.values(autonomousUnitTelemetry),
    [autonomousUnitTelemetry]
  );

  const faultTarget =
    selectedObj && !selectedUnitTelemetry
      ? selectedObj
      : state.internal3dZone === 'ghub'
      ? { id: 'ghub-tk01', label: 'GH-TK01', isDynamic: false }
      : state.internal3dZone === 'ket'
      ? { id: 'ket-bog301', label: 'BOG-K301', isDynamic: false }
      : state.internal3dZone === 'gps'
      ? { id: 'gps-gt401', label: 'GT-401', isDynamic: false }
      : { id: 'core-k101', label: 'K-101', isDynamic: false };
  const isTargetFaulted = state.faultedEquipmentIds.includes(faultTarget.id);

  return (
    <div
      className={`relative w-full h-[calc(100vh-100px)] min-h-[600px] overflow-hidden select-none transition-colors duration-300 ${
        isDark ? 'bg-[#0B1120]' : 'bg-[#EEF1F5]'
      }`}
    >
      {/* Dedicated Empty Three.js Canvas Mount */}
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 ${moveMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/90 text-white">
          <div className="rounded-xl border border-slate-700 bg-slate-800 px-6 py-5 text-center shadow-xl">
            <AlertTriangle className="mx-auto mb-2 h-7 w-7 text-amber-400" />
            <p className="text-sm font-semibold">3D WebGL 그래픽 컨텍스트가 일시 중단되었습니다.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 rounded-lg bg-[#E01E48] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#c81940]"
            >
              3D 뷰 다시 불러오기
            </button>
          </div>
        </div>
      )}

      {/* Per-Frame 3D -> 2D Projected Equipment Tag Labels (PDH, G-Hub, KET LNG & GPS Power) */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {[
          { id: 'core-h101', text: 'H-101 furnace' },
          { id: 'core-r101', text: 'R-101' },
          { id: 'core-r102', text: 'R-102' },
          { id: 'core-k101', text: 'K-101' },
          { id: 'core-c201', text: 'C-201' },
          { id: 'ghub-tk01', text: 'GH-TK01' },
          { id: 'ghub-tk02', text: 'GH-TK02' },
          { id: 'ghub-manifold', text: 'G-HUB 매니폴드' },
          { id: 'ket-lng01', text: 'LNG-TK01 (-162°C)' },
          { id: 'ket-lng02', text: 'LNG-TK02 (-162°C)' },
          { id: 'ket-orv301', text: 'ORV-301 기화기' },
          { id: 'ket-bog301', text: 'BOG-K301 압축기' },
          { id: 'gps-gt401', text: 'GT-401 가스터빈' },
          { id: 'gps-hrsg401', text: 'HRSG-401 배열보일러' },
          { id: 'gps-st401', text: 'ST-401 스팀터빈' },
          { id: 'gps-ct401', text: 'CT-401 냉각탑' },
        ].map((item) => {
          const isSelected = selectedObj?.id === item.id;
          const isFaulted =
            state.faultedEquipmentIds.includes(item.id) ||
            (item.id === 'core-k101' && state.k101Vibration > 4.5);
          return (
            <button
              key={item.id}
              ref={(el) => {
                labelDomRefs.current[item.id] = el;
              }}
              type="button"
              onClick={() =>
                setSelectedObj({ id: item.id, label: item.text, isDynamic: false })
              }
              style={{ opacity: 0, willChange: 'transform' }}
              className={`pointer-events-auto absolute top-0 left-0 rounded px-2 py-0.5 text-[11px] font-bold tracking-tight transition-colors shadow-sm cursor-pointer ${
                isFaulted
                  ? 'bg-red-600 text-white ring-2 ring-red-300 animate-pulse'
                  : isSelected
                  ? 'bg-[#E01E48] text-white ring-2 ring-rose-300'
                  : 'bg-[#334155]/92 text-white hover:bg-[#1E293B]'
              }`}
            >
              {item.text}
              {item.id === 'ghub-tk01' || item.id === 'ghub-tk02' ? ` (${ghubFillPct}%)` : ''}
            </button>
          );
        })}

        {/* Projected 1.5s Mini Inspection / Supply Completion Feedback Pool ('점검 완료 ✓') */}
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <div
            key={`fb-${idx}`}
            ref={(el) => {
              feedbackDomRefs.current[idx] = el;
            }}
            style={{ opacity: 0, willChange: 'transform, opacity' }}
            className="pointer-events-none absolute top-0 left-0 rounded-md border border-emerald-400/80 bg-emerald-600/95 px-2 py-0.5 text-[10.5px] font-bold text-white shadow-md whitespace-nowrap"
          />
        ))}
      </div>

      {/* 1. Far-Left Slim White Icon Rail (44px) — 6 Fully Functional Controls */}
      <aside
        aria-label="3D 도구 레일"
        className={`absolute top-0 left-0 bottom-0 z-20 flex w-[44px] flex-col items-center justify-between border-r py-3 ${
          isDark
            ? 'bg-slate-900 border-slate-800 text-slate-400'
            : 'bg-white border-slate-200 text-slate-500'
        }`}
      >
        <div className="flex flex-col items-center gap-2">
          {/* 1. Cube: Collapse/Expand Add Palette */}
          <button
            type="button"
            onClick={() => setShowPalette((v) => !v)}
            aria-label="Add Palette 패널 접기/펼치기"
            aria-pressed={showPalette}
            title="Add Palette 패널 접기/펼치기"
            className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showPalette
                ? 'bg-rose-500/10 text-[#E01E48]'
                : isDark
                ? 'hover:bg-slate-800 hover:text-white'
                : 'hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {showPalette && (
              <span className="absolute -left-[6px] top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#E01E48]" />
            )}
            <Box className="h-[18px] w-[18px]" />
          </button>

          {/* 2. Chart: Toggle Top Live Mini HUD Overlay */}
          <button
            type="button"
            onClick={() => setShowMiniHud((v) => !v)}
            aria-label="실시간 미니 HUD 오버레이 토글"
            aria-pressed={showMiniHud}
            title="실시간 미니 HUD 오버레이 토글"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showMiniHud
                ? 'bg-sky-500/15 text-sky-600'
                : isDark
                ? 'hover:bg-slate-800 hover:text-white'
                : 'hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Activity className="h-[18px] w-[18px]" />
          </button>

          {/* 3. Sliders: Collapse/Expand Right Details Panel */}
          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            aria-label="우측 Details Panel 접기/펼치기"
            aria-pressed={showDetails}
            title="우측 Details Panel 접기/펼치기"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showDetails
                ? isDark
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 text-slate-900'
                : isDark
                ? 'hover:bg-slate-800 hover:text-white'
                : 'hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Sliders className="h-[18px] w-[18px]" />
          </button>

          {/* 4. Gear: 3D Rendering Options Popover (Grid ON/OFF, Labels ON/OFF) */}
          <button
            type="button"
            onClick={() => setShowRenderPopover((v) => !v)}
            aria-label="3D 렌더링 옵션 (그리드/라벨)"
            aria-expanded={showRenderPopover}
            title="3D 렌더링 옵션 (그리드/라벨)"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showRenderPopover
                ? 'bg-amber-500/15 text-amber-600'
                : isDark
                ? 'hover:bg-slate-800 hover:text-white'
                : 'hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Settings className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          {/* 5. Users: Manned vs Dark Factory Efficiency Comparison Modal */}
          <button
            type="button"
            onClick={() => setShowComparisonModal(true)}
            aria-label="유인 운전 vs 다크팩토리 무인화 효율 비교"
            title="유인 운전 vs 다크팩토리 무인화 효율 비교"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showComparisonModal
                ? 'bg-emerald-500/15 text-emerald-600'
                : isDark
                ? 'hover:bg-slate-800 hover:text-white'
                : 'hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Users className="h-[18px] w-[18px]" />
          </button>

          {/* 6. Help: 3D Camera / Placement / Move Guide Modal */}
          <button
            type="button"
            onClick={() => setShowHelp((v) => !v)}
            aria-label="3D 카메라 조작 및 설비 배치 안내"
            aria-expanded={showHelp}
            title="3D 조작 안내"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
              showHelp
                ? 'bg-rose-500/15 text-[#E01E48]'
                : isDark
                ? 'hover:bg-slate-800 hover:text-white'
                : 'hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <HelpCircle className="h-[18px] w-[18px]" />
          </button>
        </div>
      </aside>

      {/* Gear Icon Popover: 3D Rendering Options */}
      {showRenderPopover && (
        <div
          aria-label="3D 렌더링 옵션"
          className={`absolute top-[132px] left-[54px] z-30 w-52 rounded-xl border p-3 text-xs space-y-2.5 ${cardSurface}`}
        >
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-1.5">
            <span className="font-bold">3D 렌더링 옵션</span>
            <button
              type="button"
              onClick={() => setShowRenderPopover(false)}
              aria-label="렌더링 옵션 닫기"
              className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <label className="flex items-center justify-between cursor-pointer">
            <span>바닥 그리드 (Grid)</span>
            <input
              type="checkbox"
              checked={showGrid}
              onChange={(e) => setShowGrid(e.target.checked)}
              className="accent-[#E01E48] w-4 h-4 cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>3D 설비 라벨 표시</span>
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(e) => setShowLabels(e.target.checked)}
              className="accent-[#E01E48] w-4 h-4 cursor-pointer"
            />
          </label>
        </div>
      )}

      {/* 2. Left Floating Card: Add Palette (128px, 9 Items with Vertical Scroll) */}
      {showPalette && (
        <section
          aria-label="Add Palette"
          className={`absolute top-3 left-[56px] bottom-3 z-20 flex w-[128px] flex-col rounded-xl border ${cardSurface}`}
        >
          <div
            className={`px-3 py-2.5 text-[13px] font-bold tracking-tight border-b flex items-center justify-between ${
              isDark ? 'border-slate-800 text-slate-100' : 'border-slate-100 text-slate-800'
            }`}
          >
            <span>Add Palette</span>
            <span className="text-[10px] font-mono text-slate-400">9</span>
          </div>
          <div className="flex-1 overflow-y-auto px-2 py-1.5 flex flex-col gap-1">
            {PALETTE_ITEMS.map((item) => (
              <button
                key={item.kind}
                type="button"
                onClick={() => handleSpawnPaletteAsset(item.kind)}
                className={`group flex flex-col items-center justify-center rounded-lg py-1.5 px-1 transition-all border border-transparent shrink-0 cursor-pointer ${
                  isDark
                    ? 'hover:bg-slate-800/90 hover:border-slate-700'
                    : 'hover:bg-slate-50 hover:border-slate-200'
                }`}
                title={`${item.label} 설비를 3D 공정동에 배치`}
              >
                <div className="transition-transform duration-150 group-hover:scale-105">
                  <PaletteIcon kind={item.kind} />
                </div>
                <span
                  className={`mt-0.5 text-[11px] font-semibold tracking-tight ${
                    isDark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 3. Top-Center Compact Floating Toolbar ([PDH 공정동] | [지허브 저장동] + Controls) */}
      <div
        className={`pointer-events-none absolute top-3 z-20 flex flex-col items-center gap-2 ${
          showPalette ? 'left-[196px]' : 'left-[58px]'
        } ${showDetails ? 'right-[294px]' : 'right-4'}`}
      >
        <div
          className={`pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-xl border px-2.5 py-1.5 ${cardSurface}`}
        >
          {/* Sub-Zone Segmented Toggle (4 Distinct Facilities: PDH | G-HUB | KET | GPS) */}
          <div
            role="group"
            aria-label="3D 내부 구역 전환"
            className={`inline-flex items-center rounded-lg p-0.5 border ${
              isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {(
              [
                { id: 'pdh', label: 'PDH 공정동', activeCls: 'bg-[#D91E36] text-white shadow-xs' },
                { id: 'ghub', label: '지허브 저장동', activeCls: 'bg-[#2563EB] text-white shadow-xs' },
                { id: 'ket', label: 'KET 터미널', activeCls: 'bg-[#0284C7] text-white shadow-xs' },
                { id: 'gps', label: 'GPS 발전소', activeCls: 'bg-[#EA580C] text-white shadow-xs' },
              ] as const
            ).map((z) => (
              <button
                key={z.id}
                type="button"
                onClick={() => {
                  setInternal3dZone(z.id);
                  setSelectedObj(null);
                  setMoveMode(false);
                }}
                aria-pressed={state.internal3dZone === z.id}
                className={`rounded-md px-2 py-1 text-[11.5px] font-bold transition-colors cursor-pointer ${
                  state.internal3dZone === z.id
                    ? z.activeCls
                    : isDark
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {z.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleDarkFactoryMode}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              isDark
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {isDark ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5" />}
            <span>다크팩토리 {isDark ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetView}
            className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              isDark
                ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>시점 복원</span>
          </button>

          {selectedObj && (
            <>
              <div
                className={`mx-0.5 h-4 w-[1px] ${isDark ? 'bg-slate-700' : 'bg-slate-200'}`}
              />
              <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-[11px] font-bold text-[#E01E48]">
                {selectedObj.label}
              </span>

              <button
                type="button"
                onClick={() => setMoveMode((prev) => !prev)}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  moveMode
                    ? 'bg-orange-500 text-white shadow-sm'
                    : isDark
                    ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Move className="h-3.5 w-3.5" />
                <span>{moveMode ? '바닥 클릭해 이동' : '위치 이동 모드'}</span>
              </button>

              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={!selectedObj.isDynamic}
                title={
                  selectedObj.isDynamic
                    ? '배치된 설비 삭제 및 KOSMO 지표 재계산'
                    : '핵심 고정 공정 설비는 삭제할 수 없습니다'
                }
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  selectedObj.isDynamic
                    ? 'bg-red-600 text-white hover:bg-red-700 cursor-pointer'
                    : isDark
                    ? 'cursor-not-allowed bg-slate-800 text-slate-500'
                    : 'cursor-not-allowed bg-slate-100 text-slate-400'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>선택 삭제</span>
              </button>
            </>
          )}

          {state.esdActive && (
            <button
              type="button"
              onClick={resetPlantToNormal}
              className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-xs font-bold text-white animate-pulse hover:bg-red-700 cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>ESD 해제</span>
            </button>
          )}
        </div>

        {/* Live Mini Telemetry HUD (Toggled by Left Rail Chart Icon) */}
        {showMiniHud && (
          <div
            aria-label="실시간 3D 미니 텔레메트리 HUD"
            className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-lg bg-[#1B2838]/92 border border-slate-700 px-3.5 py-1.5 text-[11px] font-mono text-slate-200 shadow-lg"
          >
            <span>
              OEE <strong className="text-emerald-400">{state.oee.total.toFixed(1)}%</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              R-101 <strong className="text-amber-300">{state.r101TempPV.toFixed(1)}°C</strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              K-101{' '}
              <strong className={state.k101Vibration > 4.5 ? 'text-red-400' : 'text-sky-300'}>
                {state.k101Vibration.toFixed(2)} mm/s
              </strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              G-HUB{' '}
              <strong className="text-sky-300">
                {state.ghubInventoryTon.toLocaleString()} t ({ghubFillPct}%)
              </strong>
            </span>
            <span className="text-slate-600">|</span>
            <span>
              CQDF <strong className="text-emerald-300">{state.cqdfIndex.toFixed(1)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Help Guide Modal (Toggled by Left Rail Help Icon) */}
      {showHelp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="internal3d-help-title"
          onClick={() => setShowHelp(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden text-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#1B2028] text-white flex items-center justify-between">
              <h3 id="internal3d-help-title" className="text-sm font-bold">
                3D 디지털트윈 카메라 · 설비 배치 가이드
              </h3>
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                aria-label="가이드 닫기"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="p-5 space-y-2.5 text-xs text-slate-600 leading-relaxed">
              <li>
                <strong className="text-slate-900">• 카메라 회전 / 줌 / 이동:</strong> 좌클릭 드래그로 360° 회전, 마우스 휠로 확대·축소, 우클릭 드래그로 패닝합니다.
              </li>
              <li>
                <strong className="text-slate-900">• 4대 공장 구역 전환:</strong> 상단 <code>[PDH 공정동] | [지허브 저장동] | [KET 터미널] | [GPS 발전소]</code> 버튼 또는 외부 지허브 더블클릭으로 각 공장의 고유 3D 설비로 진입합니다.
              </li>
              <li>
                <strong className="text-slate-900">• 9종 설비 배치 및 KOSMO 연동:</strong> 좌측 Add Palette에서 설비(Pump, AMR, Safety PLC 포함)를 클릭하면 즉시 배치되며 KOSMO 성숙도가 재계산됩니다.
              </li>
              <li>
                <strong className="text-slate-900">• 설비 이동 및 고장 시뮬레이션:</strong> 3D 설비를 클릭 후 <code>[위치 이동 모드]</code>로 바닥 재배치, 우측 하단 <code>[고장 전환 / 정상 복구]</code>로 전사 OEE·CQDF·PdM 연동을 검증합니다.
              </li>
            </ul>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowHelp(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                확인
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manned vs Dark Factory Efficiency Comparison Modal (Toggled by Left Rail Users Icon) */}
      {showComparisonModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dark-factory-compare-title"
          onClick={() => setShowComparisonModal(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden text-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#1B2028] text-white flex items-center justify-between">
              <div>
                <h3 id="dark-factory-compare-title" className="text-sm font-bold">
                  유인 운전 vs 다크팩토리(Lights-Out) 무인화 효율 비교
                </h3>
                <p className="text-[11px] text-slate-400">
                  현재 KOSMO Level {state.kosmoMetrics.kosmoLevel} · 배치 자율 설비 {autonomousCount}대 기준 실시간 시뮬레이션
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowComparisonModal(false)}
                aria-label="효율 비교 모달 닫기"
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <div className="p-5">
              <div className="grid grid-cols-3 gap-2 text-xs font-bold text-slate-500 pb-2 border-b border-slate-200">
                <span>핵심 운영 지표</span>
                <span className="text-center">기존 유인 교대 운전</span>
                <span className="text-center text-[#D91E36]">다크팩토리 (현재)</span>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {[
                  {
                    metric: '야간 현장 상주 인력',
                    manned: '18명 / 교대',
                    dark: `${Math.max(2, Math.round(18 * (1 - state.kosmoMetrics.unmannedRate / 100)))}명 (원격 CCR)`,
                  },
                  {
                    metric: '설비 이상 감지 속도 (MTTD)',
                    manned: '42분 (수동 순찰)',
                    dark: `${Math.max(2, Math.round(12 - state.kosmoMetrics.iiotCoverage * 0.08))}분 (IIoT·로봇 상시)`,
                  },
                  {
                    metric: '평균 수리 시간 (MTTR)',
                    manned: '64 min',
                    dark: `${state.mttrMin} min`,
                  },
                  {
                    metric: '단위원가 지수 (CQDF)',
                    manned: '91.2 pt',
                    dark: `${state.cqdfIndex.toFixed(1)} pt`,
                  },
                  {
                    metric: '안전 인터록 준비도 (SIL-3)',
                    manned: '78%',
                    dark: `${state.kosmoMetrics.safetyInterlockScore}%`,
                  },
                ].map((row) => (
                  <div key={row.metric} className="grid grid-cols-3 gap-2 py-2.5 items-center">
                    <span className="font-semibold text-slate-700">{row.metric}</span>
                    <span className="text-center text-slate-500 font-mono">{row.manned}</span>
                    <span className="text-center font-bold text-emerald-700 font-mono">
                      {row.dark}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  toggleDarkFactoryMode();
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#D91E36] hover:bg-[#BE182E] text-white text-xs font-bold cursor-pointer"
              >
                야간 무인 조명 {isDark ? 'OFF 전환' : 'ON 전환'}
              </button>
              <button
                type="button"
                onClick={() => setShowComparisonModal(false)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold cursor-pointer"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Right Floating Cards: Details Panel (270px) */}
      {showDetails && (
        <aside
          aria-label="Details Panel"
          className="absolute top-3 right-3 bottom-3 z-20 flex w-[270px] flex-col gap-2.5 overflow-y-auto pointer-events-none"
        >
          {/* Real-Time Selected Autonomous Unit Task Monitor Card (shown when Robot/Drone/AMR/UGV clicked) */}
          {selectedUnitTelemetry && (
            <div
              aria-label="선택된 자율 유닛 실시간 작업 현황"
              className={`pointer-events-auto sticky top-0 z-10 shrink-0 rounded-xl border p-3 ${
                selectedUnitTelemetry.isEmergency
                  ? isDark
                    ? 'bg-red-950 border-red-500/80 text-red-50 shadow-2xl'
                    : 'bg-red-50 border-red-300 text-slate-900 shadow-lg'
                  : isDark
                  ? 'bg-slate-900 border-slate-700/90 text-slate-100 shadow-2xl'
                  : 'bg-white border-slate-200 text-slate-800 shadow-[0_8px_24px_rgba(15,23,42,0.08)]'
              }`}
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-200/70 dark:border-slate-700/80">
                <div className="flex items-center gap-1.5 min-w-0">
                  {selectedUnitTelemetry.role === 'Drone' ? (
                    <Radio className="w-4 h-4 shrink-0 text-sky-500" />
                  ) : selectedUnitTelemetry.role === 'AMR' || selectedUnitTelemetry.role === 'UGV' ? (
                    <Truck className="w-4 h-4 shrink-0 text-amber-500" />
                  ) : (
                    <Bot className="w-4 h-4 shrink-0 text-orange-500" />
                  )}
                  <span className="text-[12.5px] font-bold truncate">
                    {selectedUnitTelemetry.label}
                  </span>
                </div>
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                    selectedUnitTelemetry.isEsd
                      ? 'bg-red-600 text-white'
                      : selectedUnitTelemetry.isEmergency
                      ? 'bg-red-600 text-white'
                      : 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                  }`}
                >
                  {selectedUnitTelemetry.isEsd
                    ? 'ESD 비상'
                    : selectedUnitTelemetry.isEmergency
                    ? '긴급 급파'
                    : selectedUnitTelemetry.role}
                </span>
              </div>

              <div className="space-y-2 text-[11.5px]">
                <div>
                  <div className={`text-[10.5px] font-semibold mb-0.5 ${mutedText}`}>
                    현재 수행 작업
                  </div>
                  <div
                    className={`font-semibold leading-snug ${
                      selectedUnitTelemetry.isEmergency ? 'text-red-600 dark:text-red-300' : ''
                    }`}
                  >
                    {selectedUnitTelemetry.statusText}
                  </div>
                </div>

                {/* Task Progress Bar */}
                <div
                  className={`h-1.5 w-full overflow-hidden rounded-full ${
                    isDark ? 'bg-slate-800' : 'bg-slate-200'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      selectedUnitTelemetry.isEmergency
                        ? 'bg-red-500'
                        : 'bg-gradient-to-r from-sky-500 to-emerald-500'
                    }`}
                    style={{ width: `${selectedUnitTelemetry.progressPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <div
                    className={`rounded-lg px-2 py-1.5 ${
                      isDark ? 'bg-slate-800/80' : 'bg-slate-100/90'
                    }`}
                  >
                    <div className={`text-[10px] ${mutedText}`}>대상 설비</div>
                    <div className="font-mono text-[11.5px] font-bold truncate">
                      {selectedUnitTelemetry.targetEquipmentTag}
                    </div>
                  </div>
                  <div
                    className={`rounded-lg px-2 py-1.5 ${
                      isDark ? 'bg-slate-800/80' : 'bg-slate-100/90'
                    }`}
                  >
                    <div className={`text-[10px] ${mutedText}`}>누적 완료 작업</div>
                    <div className="font-mono text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400">
                      {selectedUnitTelemetry.completedTasks}건
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Top Card: Live Process Variable */}
          <div className={`pointer-events-auto rounded-xl border p-4 ${cardSurface}`}>
            <div
              className={`pb-2.5 mb-3 text-[15px] font-bold tracking-tight border-b flex items-center justify-between ${
                isDark ? 'border-slate-800 text-white' : 'border-slate-100 text-slate-900'
              }`}
            >
              <span>Details Panel</span>
              <span className="text-[10.5px] font-mono font-semibold text-slate-400">
                {state.internal3dZone === 'ghub'
                  ? 'G-HUB'
                  : state.internal3dZone === 'ket'
                  ? 'KET LNG'
                  : state.internal3dZone === 'gps'
                  ? 'GPS 발전'
                  : 'PDH'}
              </span>
            </div>

            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[13px] font-bold tracking-tight">Live process variable</h3>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
              </div>
            </div>

            {/* Corrected Engineering Units (kg/h, RPM, %) + Zone-Specific Telemetry */}
            <div className="space-y-2 text-[12.5px]">
              {state.internal3dZone === 'ghub' && (
                <div className="flex items-center justify-between rounded-md bg-sky-500/10 px-2 py-1 text-sky-700 dark:text-sky-300">
                  <span className="font-semibold">프로판 수위</span>
                  <span className="font-mono font-bold tabular-nums">
                    {ghubFillPct}% ({state.ghubInventoryTon.toLocaleString()} t)
                  </span>
                </div>
              )}
              {state.internal3dZone === 'ket' && (
                <div className="flex items-center justify-between rounded-md bg-cyan-500/10 px-2 py-1 text-cyan-700 dark:text-cyan-300">
                  <span className="font-semibold">LNG 초저온</span>
                  <span className="font-mono font-bold tabular-nums">-162.0°C · 214 kt</span>
                </div>
              )}
              {state.internal3dZone === 'gps' && (
                <div className="flex items-center justify-between rounded-md bg-orange-500/10 px-2 py-1 text-orange-700 dark:text-orange-300">
                  <span className="font-semibold">발전 출력</span>
                  <span className="font-mono font-bold tabular-nums">
                    {state.esdActive ? '0 MW' : `${Math.round(state.loadSP * 13.8)} MW`} ({state.fuelMode})
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className={mutedText}>유량 (kg/h)</span>
                <span className="font-mono font-bold tabular-nums">
                  {liveFlowRate.toLocaleString()} kg/h
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className={mutedText}>회전수 (RPM)</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    state.k101Vibration > 4.5 ? 'text-red-500' : ''
                  }`}
                >
                  {state.k101Rpm.toLocaleString()} RPM
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className={mutedText}>부하 (%)</span>
                <span className="font-mono font-bold tabular-nums">{state.loadSP.toFixed(1)} %</span>
              </div>
            </div>

            {/* Temperature Slider (575~630°C) */}
            <div className="mt-3.5 pt-3 border-t border-slate-200/60 dark:border-slate-800">
              <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                <label htmlFor="internal3d-temp-slider" className="font-semibold">
                  Temperature
                </label>
                <span className="font-mono font-bold tabular-nums text-[#EA580C]">
                  {state.r101TempSP.toFixed(1)}°C
                </span>
              </div>
              <input
                id="internal3d-temp-slider"
                type="range"
                min={575}
                max={630}
                step={0.5}
                value={state.r101TempSP}
                onChange={(e) => setR101TempSP(Number(e.target.value))}
                style={{
                  background: `linear-gradient(to right, #DC2626 0%, #F97316 ${tempPct}%, ${
                    isDark ? '#334155' : '#E2E8F0'
                  } ${tempPct}%, ${isDark ? '#334155' : '#E2E8F0'} 100%)`,
                }}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-slate-300 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
              />
              <div className={`mt-1 flex justify-between text-[10px] font-mono ${mutedText}`}>
                <span>575°C</span>
                <span>PV {state.r101TempPV.toFixed(1)}°C</span>
                <span>630°C</span>
              </div>
            </div>

            {/* Load Slider (50~110%) */}
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-[12.5px]">
                <label htmlFor="internal3d-load-slider" className="font-semibold">
                  Load
                </label>
                <span className="font-mono font-bold tabular-nums">{state.loadSP.toFixed(0)}%</span>
              </div>
              <input
                id="internal3d-load-slider"
                type="range"
                min={50}
                max={110}
                step={1}
                value={state.loadSP}
                onChange={(e) => setLoadSP(Number(e.target.value))}
                style={{
                  background: `linear-gradient(to right, #DC2626 0%, #F97316 ${loadPct}%, ${
                    isDark ? '#334155' : '#E2E8F0'
                  } ${loadPct}%, ${isDark ? '#334155' : '#E2E8F0'} 100%)`,
                }}
                className="h-1.5 w-full cursor-pointer appearance-none rounded-full outline-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-slate-300 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-md"
              />
              <div className={`mt-1 flex justify-between text-[10px] font-mono ${mutedText}`}>
                <span>50%</span>
                <span>H-101 {state.h101TempPV.toFixed(1)}°C</span>
                <span>110%</span>
              </div>
            </div>

            {/* Compact Vibration Health Strip */}
            <div
              className={`mt-3 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] ${
                state.k101Vibration > 4.5
                  ? 'bg-red-500/15 text-red-500 font-semibold'
                  : isDark
                  ? 'bg-slate-800/80 text-slate-300'
                  : 'bg-slate-50 text-slate-600'
              }`}
            >
              <span>K-101 진동</span>
              <span className="font-mono font-bold tabular-nums">
                {state.k101Vibration.toFixed(1)} mm/s {state.k101Vibration > 4.5 ? '경고' : '정상'}
              </span>
            </div>
          </div>

          {/* Bottom Card: Dark Factory Maturity (KOSMO Lv.2~4) + Equipment Fault Toggle */}
          <div className={`pointer-events-auto flex-1 flex flex-col justify-between rounded-xl border p-4 ${cardSurface}`}>
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-[13px] font-bold tracking-tight">Dark Factory maturity</h3>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
                </div>
              </div>

              <div className="space-y-3">
                {/* Bar 1: 무인화율 (KOSMO Lv.X) */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="font-semibold">
                      무인화율 (KOSMO Lv.{state.kosmoMetrics.kosmoLevel})
                    </span>
                    <span className="font-mono font-bold tabular-nums">
                      {state.kosmoMetrics.unmannedRate}%
                    </span>
                  </div>
                  <div
                    className={`h-2 w-full overflow-hidden rounded-full ${
                      isDark ? 'bg-slate-800' : 'bg-slate-200/85'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] transition-all duration-300"
                      style={{ width: `${state.kosmoMetrics.unmannedRate}%` }}
                    />
                  </div>
                </div>

                {/* Bar 2: IIoT 커버리지 */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="font-semibold">IIoT 커버리지</span>
                    <span className="font-mono font-bold tabular-nums">
                      {state.kosmoMetrics.iiotCoverage}%
                    </span>
                  </div>
                  <div
                    className={`h-2 w-full overflow-hidden rounded-full ${
                      isDark ? 'bg-slate-800' : 'bg-slate-200/85'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] transition-all duration-300"
                      style={{ width: `${state.kosmoMetrics.iiotCoverage}%` }}
                    />
                  </div>
                </div>

                {/* Bar 3: 안전 인터록 준비도 */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="font-semibold">안전 인터록 준비도</span>
                    <span className="font-mono font-bold tabular-nums">
                      {state.kosmoMetrics.safetyInterlockScore}%
                    </span>
                  </div>
                  <div
                    className={`h-2 w-full overflow-hidden rounded-full ${
                      isDark ? 'bg-slate-800' : 'bg-slate-200/85'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#F59E0B] transition-all duration-300"
                      style={{ width: `${state.kosmoMetrics.safetyInterlockScore}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className={mutedText}>자율 유닛 작업 모니터링</span>
                <span className="font-mono font-bold text-[#EA580C]">
                  {activeUnitList.length}대 가동
                </span>
              </div>

              {/* Compact Quick-Select Active Fleet Chips (Click any unit to view live FSM telemetry) */}
              {activeUnitList.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {activeUnitList.map((u, idx) => {
                    const isPicked = selectedObj?.id === u.unitId;
                    const suffix = u.label.match(/(\d+)$/)?.[1] ?? String(idx + 1);
                    const shortName =
                      u.unitId === 'fleet-spot'
                        ? 'SPOT'
                        : u.unitId === 'fleet-drone'
                        ? 'DRN-01'
                        : u.unitId === 'fleet-amr'
                        ? 'AMR-01'
                        : u.unitId === 'fleet-ugv'
                        ? 'UGV-01'
                        : u.unitId === 'ghub-robot'
                        ? 'G-BOT'
                        : u.unitId === 'ket-robot'
                        ? 'K-SPOT'
                        : u.unitId === 'ket-drone'
                        ? 'K-DRN'
                        : u.unitId === 'gps-robot'
                        ? 'P-UGV'
                        : u.unitId === 'gps-drone'
                        ? 'P-DRN'
                        : u.role === 'Robot'
                        ? `RBT-${suffix}`
                        : u.role === 'Drone'
                        ? `DRN-${suffix}`
                        : `AMR-${suffix}`;
                    return (
                      <button
                        key={u.unitId}
                        type="button"
                        onClick={() =>
                          setSelectedObj({
                            id: u.unitId,
                            label: u.label,
                            isDynamic: u.unitId.startsWith('dyn-'),
                          })
                        }
                        title={`${u.label}: ${u.statusText}`}
                        className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition-colors cursor-pointer ${
                          isPicked
                            ? 'border-[#E01E48] bg-rose-500/15 text-[#E01E48] ring-1 ring-[#E01E48]/40'
                            : u.isEmergency
                            ? 'border-red-400 bg-red-500/15 text-red-600 dark:text-red-300'
                            : isDark
                            ? 'border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {u.isEmergency ? (
                          <span className="h-1.5 w-1.5 rounded-full bg-red-500 shrink-0" />
                        ) : (
                          <Cpu className="w-2.5 h-2.5 shrink-0" />
                        )}
                        <span>{shortName}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Selected 3D Equipment Fault Simulation Toggle */}
              <button
                type="button"
                onClick={() => toggleEquipmentFault(faultTarget.id, faultTarget.label)}
                className={`w-full py-2 px-2.5 rounded-lg text-[11.5px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isTargetFaulted
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                    : 'bg-red-50 hover:bg-red-100 text-[#D91E36] border border-red-200'
                }`}
              >
                {isTargetFaulted ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{faultTarget.label} 정상 복구</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>{faultTarget.label} 고장 전환</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
