import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronRight,
  Crosshair,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { usePlantStore } from '../store/usePlantStore';
import {
  ExternalSceneRefs,
  ExternalViewStyle,
  ExternalZoneId,
  OVERVIEW_CAMERA,
  ZONE_CAMERA_PRESETS,
  applyExternalViewStyle,
  buildExternalGHubScene,
} from '../three/externalGHubBuilder';

interface SearchEntry {
  id: string;
  title: string;
  subtitle: string;
  zone: ExternalZoneId;
}

const SEARCH_INDEX: SearchEntry[] = [
  { id: 'z-ghub', title: 'G-HUB (LPG Hub)', subtitle: '구형 LPG 저장탱크 9기 · 원료 허브', zone: 'G-HUB' },
  { id: 'z-pdh', title: 'PDH (프로필렌 공정)', subtitle: 'H-101 · R-101 · K-101 · C-201', zone: 'PDH' },
  { id: 'z-ket', title: 'KET (코리아에너지터미널)', subtitle: '초저온 LNG 저장탱크 12기', zone: 'KET' },
  { id: 'z-gps', title: 'GPS (울산GPS 복합화력)', subtitle: '터빈동 · 냉각탑 · 변전설비', zone: 'GPS' },
  { id: 'eq-h101', title: 'H-101 가열로', subtitle: 'PDH 반응열 공급 가열로', zone: 'PDH' },
  { id: 'eq-r101', title: 'R-101 PDH 반응기', subtitle: '프로판 탈수소 핵심 반응기', zone: 'PDH' },
  { id: 'eq-k101', title: 'K-101 공정 압축기', subtitle: '고압 공정가스 압축 설비', zone: 'PDH' },
  { id: 'eq-jt01', title: 'Jetty JT-01 해상 부두', subtitle: '울산만 LPG/LNG 선적 부두', zone: 'KET' },
];

const PIPE_NORMAL = new THREE.Color(0xf97316);
const PIPE_ESD = new THREE.Color(0xef4444);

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

export const ExternalGHubView: React.FC = () => {
  const { state, setActiveTab, setInternal3dZone, toggleEsdInterlock } = usePlantStore();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [selectedZone, setSelectedZone] = useState<ExternalZoneId>('G-HUB');
  const selectedZoneRef = useRef<ExternalZoneId>('G-HUB');
  selectedZoneRef.current = selectedZone;

  const [viewStyle, setViewStyle] = useState<ExternalViewStyle>('terrain');
  const viewStyleRef = useRef<ExternalViewStyle>('terrain');
  viewStyleRef.current = viewStyle;

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showInspectionModal, setShowInspectionModal] = useState(false);
  const [lastInspectedAt, setLastInspectedAt] = useState(() =>
    new Date().toLocaleTimeString('ko-KR', { hour12: false })
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Refs shared between Three.js lifecycle & UI triggers
  const sceneRef = useRef<THREE.Scene | null>(null);
  const refsRef = useRef<ExternalSceneRefs | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const camGoalPosRef = useRef<THREE.Vector3 | null>(null);
  const camGoalTargetRef = useRef<THREE.Vector3 | null>(null);

  // Direct DOM refs for per-frame 3D->2D zone badges & rotating compass (zero React setState in loop)
  const badgeRefs = useRef<Record<ExternalZoneId, HTMLButtonElement | null>>({
    'G-HUB': null,
    PDH: null,
    KET: null,
    GPS: null,
  });
  const compassNeedleRef = useRef<HTMLDivElement | null>(null);
  const badgeClickTimerRef = useRef<number | null>(null);

  const focusZoneCamera = useCallback((zone: ExternalZoneId) => {
    setSelectedZone(zone);
    const preset = ZONE_CAMERA_PRESETS[zone];
    camGoalPosRef.current = preset.pos.clone();
    camGoalTargetRef.current = preset.target.clone();
  }, []);

  const handleBadgeClick = useCallback(
    (zone: ExternalZoneId) => {
      if (badgeClickTimerRef.current !== null) {
        window.clearTimeout(badgeClickTimerRef.current);
      }
      badgeClickTimerRef.current = window.setTimeout(() => {
        badgeClickTimerRef.current = null;
        focusZoneCamera(zone);
      }, 210);
    },
    [focusZoneCamera]
  );

  const enterInternal3D = useCallback(
    (zone: ExternalZoneId) => {
      const zoneMap: Record<ExternalZoneId, 'ghub' | 'pdh' | 'ket' | 'gps'> = {
        'G-HUB': 'ghub',
        PDH: 'pdh',
        KET: 'ket',
        GPS: 'gps',
      };
      setInternal3dZone(zoneMap[zone]);
      setActiveTab('internal3d');
    },
    [setInternal3dZone, setActiveTab]
  );

  const handleBadgeDoubleClick = useCallback(
    (zone: ExternalZoneId) => {
      if (badgeClickTimerRef.current !== null) {
        window.clearTimeout(badgeClickTimerRef.current);
        badgeClickTimerRef.current = null;
      }
      enterInternal3D(zone);
    },
    [enterInternal3D]
  );

  const handleResetView = useCallback(() => {
    camGoalPosRef.current = OVERVIEW_CAMERA.pos.clone();
    camGoalTargetRef.current = OVERVIEW_CAMERA.target.clone();
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!showInspectionModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowInspectionModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showInspectionModal]);

  const handleZoom = useCallback((factor: number) => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    camGoalPosRef.current = null;
    camGoalTargetRef.current = null;
    const offset = cam.position.clone().sub(ctrl.target);
    const nextDist = Math.max(10, Math.min(48, offset.length() * factor));
    offset.setLength(nextDist);
    cam.position.copy(ctrl.target).add(offset);
    ctrl.update();
  }, []);

  // Main Pure Three.js Scene Mount (runs ONCE)
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xb8d4e8);
    scene.fog = new THREE.Fog(0xb8d4e8, 56, 138);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.5, 220);
    camera.position.copy(OVERVIEW_CAMERA.pos);
    cameraRef.current = camera;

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
    renderer.toneMappingExposure = 1.04;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (!isSoftwareGl) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } else {
      renderer.shadowMap.enabled = false;
    }
    container.appendChild(renderer.domElement);

    // Studio IBL environment for coastal ocean reflections & silver process towers
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.72;
    roomEnv.dispose();

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(OVERVIEW_CAMERA.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.1;
    controls.minPolarAngle = 0.22;
    controls.minDistance = 10;
    controls.maxDistance = 48;
    controls.update();
    controlsRef.current = controls;

    const onControlStart = () => {
      camGoalPosRef.current = null;
      camGoalTargetRef.current = null;
    };
    controls.addEventListener('start', onControlStart);

    // 3-Point Coastal Daylight Rig
    const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x64748b, 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    sunLight.position.set(18, 28, 16);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 4;
      sunLight.shadow.camera.far = 80;
      sunLight.shadow.camera.left = -24;
      sunLight.shadow.camera.right = 24;
      sunLight.shadow.camera.top = 24;
      sunLight.shadow.camera.bottom = -24;
      sunLight.shadow.bias = -0.0007;
    }
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.45);
    fillLight.position.set(-18, 14, -14);
    scene.add(fillLight);

    // Build Ulsan Nam-gu Yongjam-dong 3D Complex
    const refs = buildExternalGHubScene(scene);
    refsRef.current = refs;
    applyExternalViewStyle(scene, refs, viewStyleRef.current);

    // Raycaster for 3D Zone Click (Focus) & Double-Click (Enter 3D Internal)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastClickZone: ExternalZoneId | null = null;
    let lastClickTime = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      if (dx * dx + dy * dy > 25) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      const hits = raycaster.intersectObjects(refs.selectables, true);
      if (hits.length > 0) {
        const zid = hits[0].object.userData.zoneId as ExternalZoneId | undefined;
        if (zid) {
          const now = performance.now();
          if (lastClickZone === zid && now - lastClickTime < 380) {
            enterInternal3D(zid);
            lastClickZone = null;
          } else {
            lastClickZone = zid;
            lastClickTime = now;
            focusZoneCamera(zid);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => setContextLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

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

    // Pre-allocated scratch vectors (zero GC per frame)
    const projVec = new THREE.Vector3();
    let disposed = false;
    let rafId = 0;
    let timeoutId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    // Hardened Software-WebGL GPU completion pacer
    const afterDraw = (next: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        timeoutId = window.setTimeout(next, 160);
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
        if (status !== gl.TIMEOUT_EXPIRED || polls >= 10) {
          gl.deleteSync(sync);
          timeoutId = window.setTimeout(next, 160);
        } else {
          timeoutId = window.setTimeout(poll, 24);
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

      // 1. Smooth Camera Focus / Reset Transition
      if (camGoalPosRef.current && camGoalTargetRef.current) {
        const alpha = isSoftwareGl ? 0.55 : Math.min(1, dt * 5.8);
        camera.position.lerp(camGoalPosRef.current, alpha);
        controls.target.lerp(camGoalTargetRef.current, alpha);
        if (
          camera.position.distanceTo(camGoalPosRef.current) < 0.08 &&
          controls.target.distanceTo(camGoalTargetRef.current) < 0.06
        ) {
          camera.position.copy(camGoalPosRef.current);
          controls.target.copy(camGoalTargetRef.current);
          camGoalPosRef.current = null;
          camGoalTargetRef.current = null;
        }
      }
      controls.update();

      // 2. Subtle Ocean Shimmer & Carrier Ship Bobbing
      refs.waterMesh.position.y = -0.18 + Math.sin(elapsed * 1.15) * 0.025;
      for (const sh of refs.ships) {
        sh.group.position.y = sh.baseY + Math.sin(elapsed * 1.25 + sh.phase) * 0.055;
        sh.group.rotation.z = Math.sin(elapsed * 0.9 + sh.phase) * 0.015;
      }

      // 3. PDH Flare Flame & GPS Cooling Tower Steam Puffs
      if (s.esdActive) {
        refs.flareFlameMesh.visible = false;
        refs.flareLight.intensity = 0;
      } else {
        refs.flareFlameMesh.visible = true;
        const flick = 0.88 + Math.sin(elapsed * 11) * 0.15;
        refs.flareFlameMesh.scale.set(1, flick, 1);
        refs.flareLight.intensity = 2.6 * flick;
      }

      for (const puff of refs.steamPuffs) {
        if (s.esdActive) {
          puff.mesh.visible = false;
        } else {
          puff.mesh.visible = true;
          const cyc = ((elapsed * 0.42 + puff.phase) % 1 + 1) % 1;
          puff.mesh.position.y = puff.baseY + cyc * 1.65;
          const sc = 0.65 + cyc * 1.15;
          puff.mesh.scale.set(sc, sc * 0.85, sc);
        }
      }

      // 4. Inter-Zone Hyperconnected Energy Pipelines & Glowing Flow Spheres
      const pipeLerp = isSoftwareGl ? 1.0 : Math.min(1, dt * 8);
      refs.pipelineMat.color.lerp(s.esdActive ? PIPE_ESD : PIPE_NORMAL, pipeLerp);
      refs.pipelineMat.emissive.setHex(s.esdActive ? 0xb91c1c : 0xea580c);
      refs.pipelineMat.emissiveIntensity = s.esdActive ? 1.1 : 0.8;

      refs.ghubBoundaryMat.emissiveIntensity =
        selectedZoneRef.current === 'G-HUB'
          ? 1.55 + Math.sin(elapsed * 3.5) * 0.35
          : 1.05;

      const pulseSpeed = s.esdActive ? 0 : Math.max(0.06, (s.loadSP / 100) * 0.24);
      refs.energyPulseMat.color.setHex(s.esdActive ? 0xf87171 : 0xfef08a);
      refs.energyPulseMat.emissive.setHex(s.esdActive ? 0xdc2626 : 0xfacc15);

      for (const ep of refs.energyPulses) {
        if (pulseSpeed > 0) {
          ep.t = (ep.t + dt * pulseSpeed * ep.speedMult) % 1;
        }
        ep.curve.getPointAt(ep.t, ep.mesh.position);
      }

      // 5. Render Frame
      renderer.render(scene, camera);

      // 6. Project 4 Zone Anchors -> 2D Badge Positions (Direct DOM transform, zero React re-render)
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      for (const anchor of refs.zoneAnchors) {
        const el = badgeRefs.current[anchor.id];
        if (!el) continue;
        projVec.copy(anchor.worldPos).project(camera);
        if (projVec.z > 1) {
          el.style.opacity = '0';
        } else {
          const sx = (projVec.x * 0.5 + 0.5) * cw;
          const sy = (-projVec.y * 0.5 + 0.5) * ch;
          el.style.opacity = '1';
          el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -50%)`;
        }
      }

      // 7. Sync 3D Compass Bearing Needle
      if (compassNeedleRef.current) {
        const az = Math.atan2(
          camera.position.x - controls.target.x,
          camera.position.z - controls.target.z
        );
        const deg = Math.round((az * 180) / Math.PI);
        compassNeedleRef.current.style.transform = `rotate(${deg}deg)`;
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

      envTarget.dispose();
      pmrem.dispose();
      refs.terrainTextures.water.dispose();
      refs.terrainTextures.land.dispose();
      refs.terrainTextures.hill.dispose();
      refs.terrainTextures.ghubYard.dispose();
      disposeObjectTree(scene);
      refs.outlineRig.dispose();
      sceneRef.current = null;
      refsRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;

      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [focusZoneCamera, enterInternal3D]);

  // Apply [지형 3D] vs [스튜디오] style in-place without tearing down the 3D scene
  useEffect(() => {
    if (sceneRef.current && refsRef.current) {
      applyExternalViewStyle(sceneRef.current, refsRef.current, viewStyle);
    }
  }, [viewStyle]);

  // Derived Telemetry for Top Dark Navy Sub-Bar & Right Inspector
  const ghubFillPct = Math.min(100, Math.max(0, Math.round((state.ghubInventoryTon / 160000) * 100)));
  const ghubKt = Math.round(state.ghubInventoryTon / 1000);

  const zoneInspector = useMemo(() => {
    const isWarn = state.k101Vibration > 4.5;
    if (selectedZone === 'G-HUB') {
      return {
        title: 'G-HUB (LPG Hub)',
        chartTitle: 'LPG 재고량',
        chartValue: `${ghubKt} kt`,
        bars: [82, 74, 96, ghubKt, 92, 118, 102],
        highlightIdx: 3,
        temp: state.esdActive ? '24.0°C' : '35.0°C',
        vibration: `${state.k101Vibration.toFixed(1)} mm/s`,
        safetyIndex: state.esdActive ? 0.0 : isWarn ? 86.2 : 98.4,
        summary: '울산 용잠동 지하·지상 LPG 구형 저장탱크 허브',
      };
    }
    if (selectedZone === 'PDH') {
      return {
        title: 'PDH (프로필렌 공정)',
        chartTitle: '공정 운전 부하',
        chartValue: `${state.loadSP.toFixed(1)}%`,
        bars: [68, 76, 72, Math.round(state.loadSP), 79, 94, 83],
        highlightIdx: 3,
        temp: `${state.r101TempPV.toFixed(1)}°C`,
        vibration: `${state.k101Vibration.toFixed(1)} mm/s`,
        safetyIndex: state.esdActive ? 0.0 : isWarn ? 78.4 : 97.8,
        summary: 'H-101 가열로 · R-101/R-102 반응기 · K-101 압축기',
      };
    }
    if (selectedZone === 'KET') {
      return {
        title: 'KET (코리아에너지터미널)',
        chartTitle: 'LNG 저장량',
        chartValue: '214 kt',
        bars: [152, 168, 195, 214, 184, 224, 198],
        highlightIdx: 3,
        temp: '-162.0°C',
        vibration: '1.2 mm/s',
        safetyIndex: state.esdActive ? 0.0 : 99.1,
        summary: '울산만 연안 초저온 LNG 저장탱크 12기 · 해상 부두',
      };
    }
    return {
      title: 'GPS (울산GPS 복합화력)',
      chartTitle: '발전 출력 부하',
      chartValue: state.esdActive ? '0 MW' : `${Math.round(state.loadSP * 13.8)} MW`,
      bars: [840, 920, 1040, 1175, 990, 1210, 1080],
      highlightIdx: 3,
      temp: state.esdActive ? '95.0°C' : '542.0°C',
      vibration: '1.8 mm/s',
      safetyIndex: state.esdActive ? 0.0 : 98.9,
      summary: 'LNG/LPG 듀얼 연료 복합화력발전 · 냉각탑 · 변전소',
    };
  }, [ghubKt, selectedZone, state.esdActive, state.k101Vibration, state.loadSP, state.r101TempPV]);

  const filteredSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SEARCH_INDEX.slice(0, 5);
    return SEARCH_INDEX.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.zone.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const statusTone = state.esdActive
    ? { label: '비상 정지', text: 'text-red-600', dot: 'bg-red-500' }
    : state.k101Vibration > 4.5
    ? { label: '경고', text: 'text-amber-600', dot: 'bg-amber-500' }
    : { label: '정상', text: 'text-emerald-600', dot: 'bg-emerald-500' };

  const maxBar = Math.max(...zoneInspector.bars, 1);

  return (
    <div className="flex flex-col w-full h-[calc(100vh-100px)] min-h-[600px] overflow-hidden bg-[#0F172A] select-none">
      {/* 1. Top Dark Navy Telemetry Sub-Bar (38px, #1B2838) */}
      <div className="flex h-[38px] shrink-0 items-center justify-between border-b border-[#0F172A] bg-[#1B2838] px-4 text-[12px] text-slate-200">
        <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap">
          <span className="flex items-center gap-1.5 font-semibold text-white">
            <span
              className={`h-2 w-2 rounded-full ${
                state.esdActive ? 'bg-red-500 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            ISA-95 연동
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono">
            <span className="text-slate-400 mr-1">OEE</span>
            <strong className={state.oee.total < 85 ? 'text-amber-400' : 'text-emerald-400'}>
              {state.oee.total.toFixed(1)}%
            </strong>
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono">
            <span className="text-slate-400 mr-1">R-101</span>
            <strong className="text-amber-300">{state.r101TempPV.toFixed(1)}°C</strong>
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono">
            <span className="text-slate-400 mr-1">K-101</span>
            <strong
              className={
                state.k101Vibration > 4.5 ? 'text-red-400 animate-pulse' : 'text-sky-300'
              }
            >
              {state.k101Vibration.toFixed(1)} mm/s
            </strong>
          </span>
          <span className="text-slate-600">|</span>
          <span className="font-mono">
            <span className="text-slate-400 mr-1">G-HUB</span>
            <strong className={state.esdActive ? 'text-red-400' : 'text-emerald-400'}>
              {state.esdActive ? 'ESD 정지' : `${ghubFillPct}%`}
            </strong>
          </span>
        </div>

        {/* Right Controls: [지형 3D] / [스튜디오] + [시점 복원] */}
        <div className="flex items-center gap-2 shrink-0 ml-3">
          <div
            role="group"
            aria-label="3D 뷰 스타일 전환"
            className="flex items-center rounded-md bg-[#0F172A] p-0.5 border border-slate-700/80"
          >
            <button
              type="button"
              onClick={() => setViewStyle('terrain')}
              className={`rounded px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                viewStyle === 'terrain'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              지형 3D
            </button>
            <button
              type="button"
              onClick={() => setViewStyle('studio')}
              className={`rounded px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                viewStyle === 'studio'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              스튜디오
            </button>
          </div>

          <button
            type="button"
            onClick={handleResetView}
            className="flex items-center gap-1 rounded-md border border-slate-600 bg-[#243447] px-2.5 py-1 text-[11px] font-semibold text-slate-100 hover:bg-[#2F435B] transition-colors"
          >
            <RotateCcw className="h-3 w-3" />
            <span>시점 복원</span>
          </button>
        </div>
      </div>

      {/* 2. Main Split Area: Left 3D Complex Canvas + Right 300px White Inspector */}
      <div className="flex flex-1 min-h-0">
        {/* Left/Center Three.js Coastal Viewport */}
        <div className="relative flex-1 min-w-0 overflow-hidden bg-[#B8D4E8]">
          {/* Dedicated Empty Canvas Mount */}
          <div
            ref={canvasMountRef}
            className="absolute inset-0 cursor-grab active:cursor-grabbing"
          />

          {/* WebGL Context Lost Guard */}
          {contextLost && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-900/90 text-white">
              <div className="rounded-xl border border-slate-700 bg-slate-800 px-6 py-5 text-center">
                <AlertTriangle className="mx-auto mb-2 h-7 w-7 text-amber-400" />
                <p className="text-sm font-semibold">3D WebGL 컨텍스트가 중단되었습니다.</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 rounded-lg bg-[#E01E48] px-4 py-1.5 text-xs font-semibold text-white"
                >
                  새로고침
                </button>
              </div>
            </div>
          )}

          {/* 3D -> 2D Projected 4-Zone Interactive Badges (1-Click: Focus, Double-Click: Enter 3D Internal) */}
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {(['G-HUB', 'PDH', 'KET', 'GPS'] as ExternalZoneId[]).map((zid) => {
              const isSelected = selectedZone === zid;
              const isGhub = zid === 'G-HUB';
              return (
                <button
                  key={zid}
                  ref={(el) => {
                    badgeRefs.current[zid] = el;
                  }}
                  type="button"
                  onClick={() => handleBadgeClick(zid)}
                  onDoubleClick={() => handleBadgeDoubleClick(zid)}
                  title={`${zid} 구역 포커스 (더블클릭: ${
                    zid === 'G-HUB'
                      ? '3D 지허브 저장동'
                      : zid === 'KET'
                      ? '3D KET LNG 터미널'
                      : zid === 'GPS'
                      ? '3D GPS 복합발전동'
                      : '3D PDH 공정동'
                  } 진입)`}
                  style={{ opacity: 0, willChange: 'transform' }}
                  className={`pointer-events-auto absolute top-0 left-0 flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-bold tracking-wide shadow-md transition-colors border ${
                    state.esdActive
                      ? 'bg-red-900/95 border-red-400 text-white'
                      : isSelected
                      ? isGhub
                        ? 'bg-[#7C2D12]/95 border-[#F97316] text-orange-100 ring-2 ring-orange-400/60'
                        : 'bg-[#1E3A8A]/95 border-sky-400 text-white ring-2 ring-sky-400/60'
                      : isGhub
                      ? 'bg-[#431407]/90 border-[#F97316] text-orange-200 hover:bg-[#7C2D12]'
                      : 'bg-[#1E293B]/90 border-slate-500 text-white hover:bg-[#0F172A]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      state.esdActive
                        ? 'bg-red-400 animate-pulse'
                        : isGhub
                        ? 'bg-orange-400'
                        : 'bg-emerald-400'
                    }`}
                  />
                  <span>{zid}</span>
                </button>
              );
            })}
          </div>

          {/* ESD Active Banner Over Viewport */}
          {state.esdActive && (
            <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2 rounded-lg border border-red-400 bg-red-600/95 px-4 py-1.5 text-xs font-bold text-white shadow-lg">
              <ShieldAlert className="h-4 w-4 animate-pulse" />
              <span>ESD 비상정지 활성화 — 울산 용잠동 전 구역 배관 차단 및 공정 정지</span>
            </div>
          )}

          {/* Top-Right 3D Compass Indicator + Zoom Control */}
          <div className="absolute top-4 right-4 z-20 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetView}
              title="북쪽 정렬 / 기본 조감도 복원"
              className="relative flex h-12 w-12 items-center justify-center rounded-full border border-slate-300 bg-white/95 shadow-md hover:bg-slate-50"
            >
              <span className="absolute top-1 text-[9px] font-black text-red-600">N</span>
              <span className="absolute bottom-1 text-[8px] font-bold text-slate-400">S</span>
              <div
                ref={compassNeedleRef}
                className="flex h-7 w-7 items-center justify-center transition-transform duration-75"
              >
                <div className="flex flex-col items-center">
                  <div className="h-0 w-0 border-x-[4px] border-b-[9px] border-x-transparent border-b-red-600" />
                  <div className="h-0 w-0 border-x-[4px] border-t-[9px] border-x-transparent border-t-slate-400" />
                </div>
              </div>
            </button>

            <div className="flex flex-col overflow-hidden rounded-lg border border-slate-300 bg-white/95 shadow-md">
              <button
                type="button"
                onClick={() => handleZoom(0.82)}
                title="확대 (+)"
                aria-label="3D 확대"
                className="flex h-8 w-8 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-100"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(1.22)}
                title="축소 (-)"
                aria-label="3D 축소"
                className="flex h-8 w-8 items-center justify-center border-b border-slate-200 text-slate-700 hover:bg-slate-100"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => focusZoneCamera(selectedZone)}
                title={`${selectedZone} 구역 중심 포커스`}
                aria-label="선택 구역 포커스"
                className="flex h-8 w-8 items-center justify-center text-slate-700 hover:bg-slate-100"
              >
                <Crosshair className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Bottom-Left Compact Location & Controls Strip */}
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2 rounded-lg border border-slate-700/70 bg-[#1B2838]/92 px-3 py-1.5 text-[11px] text-slate-200 shadow-md">
            <Layers className="h-3.5 w-3.5 text-orange-400" />
            <span className="font-semibold text-white">울산 남구 용잠동 복합단지</span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300">
              {viewStyle === 'terrain' ? '지형 3D 모드' : '스튜디오 모형'}
            </span>
            <span className="text-slate-500">|</span>
            <span className="text-sky-300">구역 클릭: 포커스 · 더블클릭: 3D 내부 진입</span>
          </div>
        </div>

        {/* 3. Right White Inspector Sidebar (300px, #FFFFFF) */}
        <aside
          aria-label="외부 지허브 구역 인스펙터"
          className="flex w-[300px] shrink-0 flex-col border-l border-slate-200 bg-[#FFFFFF] text-slate-800"
        >
          {/* Top Search Bar */}
          <div className="relative border-b border-slate-200 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => window.setTimeout(() => setSearchOpen(false), 160)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredSearch.length > 0) {
                      e.preventDefault();
                      focusZoneCamera(filteredSearch[0].zone);
                      setSearchQuery('');
                      setSearchOpen(false);
                    } else if (e.key === 'Escape') {
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="구역·설비 검색 (Enter)..."
                  aria-label="구역 및 설비 검색"
                  className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pr-7 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="검색어 지우기"
                    className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowInspectionModal(true)}
                title="4개 구역 실시간 안전 점검 현황"
                aria-label="복합단지 안전 요약"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 text-slate-500 hover:bg-slate-100"
              >
                <Info className="h-3.5 w-3.5" />
              </button>
            </div>

            {searchOpen && (
              <div className="absolute right-3.5 left-3.5 top-[46px] z-30 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                {filteredSearch.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-slate-400">검색 결과가 없습니다.</div>
                ) : (
                  filteredSearch.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        focusZoneCamera(entry.zone);
                        setSearchQuery('');
                        setSearchOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-slate-50"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-800">{entry.title}</div>
                        <div className="text-[10.5px] text-slate-500">{entry.subtitle}</div>
                      </div>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                        {entry.zone}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Scrollable Inspector Cards */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 bg-[#F8FAFC]">
            {/* Zone Selector Header */}
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-[15px] font-bold tracking-tight text-slate-900">
                  {zoneInspector.title}
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">{zoneInspector.summary}</p>
              </div>
            </div>

            {/* Quick 4-Zone Switcher Strip */}
            <div className="grid grid-cols-4 gap-1">
              {(['G-HUB', 'PDH', 'KET', 'GPS'] as ExternalZoneId[]).map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => focusZoneCamera(z)}
                  className={`rounded-md py-1 text-[11px] font-bold transition-colors border ${
                    selectedZone === z
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {z}
                </button>
              ))}
            </div>

            {/* Card 1: 운영 상태 */}
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="text-[12.5px] font-semibold text-slate-700">
                운영 상태:{' '}
                <span className={`font-bold ${statusTone.text}`}>{statusTone.label}</span>
              </div>
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className={`h-2.5 w-2.5 rounded-full ${statusTone.dot}`} />
                <span className={`h-2.5 w-2.5 rounded-full ${statusTone.dot}`} />
                <span className={`h-2.5 w-2.5 rounded-full ${statusTone.dot}`} />
              </div>
            </div>

            {/* Card 2: LPG 재고량 + 7일 추이 미니 막대 차트 */}
            <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[12.5px] font-bold text-slate-800">
                  {zoneInspector.chartTitle}
                </span>
                <span className="font-mono text-[13px] font-bold tabular-nums text-slate-900">
                  {zoneInspector.chartValue}
                </span>
              </div>

              <div className="flex h-[78px] items-end gap-2 pt-1 border-b border-slate-100 pb-1.5">
                <div className="flex h-full flex-col justify-between pr-1 text-[9px] font-mono text-slate-400">
                  <span>{Math.ceil((maxBar * 1.15) / 10) * 10}</span>
                  <span>{Math.round((maxBar * 0.65) / 10) * 10}</span>
                  <span>0</span>
                </div>
                <div className="flex flex-1 h-full items-end justify-between gap-2">
                  {zoneInspector.bars.map((val, idx) => {
                    const pct = Math.max(18, Math.round((val / (maxBar * 1.15)) * 100));
                    const isToday = idx === zoneInspector.highlightIdx;
                    return (
                      <div
                        key={idx}
                        className="flex flex-1 flex-col items-center gap-1 h-full justify-end"
                      >
                        <div
                          className={`w-full max-w-[15px] rounded-t transition-all duration-300 ${
                            state.esdActive
                              ? 'bg-red-400'
                              : isToday
                              ? 'bg-[#3B6EA5]'
                              : 'bg-[#94A3B8]/80'
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`D-${6 - idx}: ${val}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="mt-1 flex justify-between pl-6 pr-0.5 text-[10px] font-mono text-slate-400">
                <span>D-6</span>
                <span>D-4</span>
                <span>오늘</span>
                <span>D+2</span>
                <span>D+3</span>
              </div>
            </div>

            {/* Card 3: 핵심 수치 (온도, 진동 mm/s — PDF '압력' 오타 교정) */}
            <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-2">
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="font-medium text-slate-600">온도</span>
                <span className="font-mono font-bold tabular-nums text-slate-900">
                  {zoneInspector.temp}
                </span>
              </div>
              <div className="h-[1px] bg-slate-100" />
              <div className="flex items-center justify-between text-[12.5px]">
                <span className="font-medium text-slate-600">진동 (mm/s)</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    state.k101Vibration > 4.5 && (selectedZone === 'G-HUB' || selectedZone === 'PDH')
                      ? 'text-red-600'
                      : 'text-slate-900'
                  }`}
                >
                  {zoneInspector.vibration}
                </span>
              </div>
            </div>

            {/* Card 4: 안전 지수 */}
            <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <span className="text-[12.5px] font-medium text-slate-600">안전 지수</span>
              <span
                className={`font-mono text-[15px] font-bold tabular-nums ${
                  state.esdActive
                    ? 'text-red-600'
                    : zoneInspector.safetyIndex < 90
                    ? 'text-amber-600'
                    : 'text-[#16A34A]'
                }`}
              >
                {zoneInspector.safetyIndex.toFixed(1)}%
              </span>
            </div>

            {/* Card 5: 비상 점검 > 모달 오픈 */}
            <button
              type="button"
              onClick={() => setShowInspectionModal(true)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[12.5px] font-semibold text-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-slate-50 transition-colors"
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-slate-500" />
                비상 점검
              </span>
              <ChevronRight className="h-4 w-4 text-slate-400" />
            </button>

            {/* Primary Blue CTA: [3D 내부 진입] */}
            <button
              type="button"
              onClick={() => enterInternal3D(selectedZone)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] py-2.5 text-[13px] font-bold text-white shadow-sm hover:bg-[#1D4ED8] transition-colors"
            >
              <Box className="h-4 w-4" />
              <span>
                {selectedZone === 'G-HUB'
                  ? '3D 지허브 저장동 진입'
                  : selectedZone === 'KET'
                  ? '3D KET LNG 터미널 진입'
                  : selectedZone === 'GPS'
                  ? '3D GPS 복합발전동 진입'
                  : '3D PDH 공정동 진입'}
              </span>
            </button>
          </div>

          {/* Fixed Bottom ESD Interlock + Fullscreen Toggle (No decorative arrows) */}
          <div className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
            {state.esdActive ? (
              <button
                type="button"
                onClick={() => toggleEsdInterlock(false)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2.5 text-[13px] font-bold text-white shadow-sm hover:bg-emerald-700 transition-colors"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>비상 정지 해제 (정상 복구)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => toggleEsdInterlock(true)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#DC2626] py-2.5 text-[13px] font-bold text-white shadow-sm hover:bg-[#B91C1C] transition-colors"
              >
                <ShieldAlert className="h-4 w-4" />
                <span>비상 정지</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title={isFullscreen ? '전체 화면 종료' : '전체 화면 전환'}
              aria-label="전체 화면 전환"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                isFullscreen
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </aside>
      </div>

      {/* 4-Zone Real-Time Safety Inspection Checklist Modal */}
      {showInspectionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="울산 용잠동 4개 구역 실시간 안전 점검 체크리스트"
        >
          <div className="flex max-h-[88vh] w-full max-w-[780px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1B2838] px-5 py-3.5 text-white">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <div>
                  <h3 className="text-[14px] font-bold">
                    울산 용잠동 4개 구역 실시간 비상 안전 점검 체크리스트
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    가스 누출 · 공정 온도 · 회전기 진동 · SIL-3 안전 인터록 통합 진단 (최근 점검:{' '}
                    {lastInspectedAt})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInspectionModal(false)}
                aria-label="안전 점검 모달 닫기"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold text-slate-500">전체 안전 상태</div>
                  <div
                    className={`mt-0.5 text-[14px] font-bold ${
                      state.esdActive
                        ? 'text-red-600'
                        : state.k101Vibration > 4.5 || state.faultedEquipmentIds.length > 0
                        ? 'text-amber-600'
                        : 'text-emerald-600'
                    }`}
                  >
                    {state.esdActive
                      ? 'ESD 비상정지 작동 중'
                      : state.k101Vibration > 4.5 || state.faultedEquipmentIds.length > 0
                      ? '주의 — 이상 설비 감지'
                      : '전 구역 정상 가동'}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    활성 예지보전(PdM)
                  </div>
                  <div className="mt-0.5 font-mono text-[14px] font-bold text-slate-900">
                    {state.pdmOrders.filter((o) => o.status === 'OPEN').length}건
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold text-slate-500">
                    SCADA 미확인 경보
                  </div>
                  <div className="mt-0.5 font-mono text-[14px] font-bold text-slate-900">
                    {state.alarms.filter((a) => !a.acknowledged).length}건
                  </div>
                </div>
              </div>

              {/* 4-Zone Checklist Table */}
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-left text-[12px]">
                  <thead className="bg-slate-100 text-[11px] font-bold text-slate-600">
                    <tr>
                      <th className="px-3.5 py-2.5">구역</th>
                      <th className="px-3 py-2.5">가스 누출</th>
                      <th className="px-3 py-2.5">온도</th>
                      <th className="px-3 py-2.5">진동</th>
                      <th className="px-3 py-2.5">안전 인터록</th>
                      <th className="px-3 py-2.5 text-right">판정</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {(
                      [
                        {
                          zone: 'G-HUB' as ExternalZoneId,
                          name: 'G-HUB (LPG 저장)',
                          gas: state.esdActive ? '격리 완료 (0 ppm)' : '0.0 ppm (LEL 0%)',
                          temp: '-42.1°C / 외기 35.0°C',
                          vib: `${(state.k101Vibration * 0.45).toFixed(1)} mm/s`,
                          interlock: state.esdActive ? '긴급 차단 작동' : 'SIL-3 정상',
                          warn: state.esdActive || state.ghubInventoryTon < 60000,
                        },
                        {
                          zone: 'PDH' as ExternalZoneId,
                          name: 'PDH (프로필렌 공정)',
                          gas: state.esdActive ? '플레어 소각 중' : '0.0 ppm (LEL 0%)',
                          temp: `R-101 ${state.r101TempPV.toFixed(1)}°C`,
                          vib: `K-101 ${state.k101Vibration.toFixed(1)} mm/s`,
                          interlock: state.esdActive
                            ? 'SV-201 차단'
                            : !state.furnaceDraft
                            ? '노압 이상 경고'
                            : 'SIL-3 정상',
                          warn:
                            state.esdActive ||
                            state.k101Vibration > 4.5 ||
                            state.r101TempPV > 622 ||
                            !state.furnaceDraft ||
                            state.faultedEquipmentIds.length > 0,
                        },
                        {
                          zone: 'KET' as ExternalZoneId,
                          name: 'KET (LNG 터미널)',
                          gas: '0.0 ppm (초저온 밀폐)',
                          temp: '-161.4°C',
                          vib: '1.4 mm/s',
                          interlock: state.esdActive ? '선적 암 정지' : 'SIL-3 정상',
                          warn: state.esdActive,
                        },
                        {
                          zone: 'GPS' as ExternalZoneId,
                          name: 'GPS (복합화력 발전)',
                          gas: '0.0 ppm (연료관 정상)',
                          temp: state.fuelMode === 'LPG' ? '548.2°C' : '542.6°C',
                          vib: '1.8 mm/s',
                          interlock: state.esdActive ? '계통 연계 보호' : 'SIL-3 정상',
                          warn: state.esdActive,
                        },
                      ]
                    ).map((row) => (
                      <tr
                        key={row.zone}
                        className={selectedZone === row.zone ? 'bg-blue-50/40' : ''}
                      >
                        <td className="px-3.5 py-2.5 font-bold text-slate-900">{row.name}</td>
                        <td className="px-3 py-2.5 font-mono text-[11.5px] text-slate-700">
                          {row.gas}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11.5px] text-slate-700">
                          {row.temp}
                        </td>
                        <td
                          className={`px-3 py-2.5 font-mono text-[11.5px] ${
                            row.zone === 'PDH' && state.k101Vibration > 4.5
                              ? 'font-bold text-red-600'
                              : 'text-slate-700'
                          }`}
                        >
                          {row.vib}
                        </td>
                        <td className="px-3 py-2.5 text-[11.5px] font-medium text-slate-700">
                          {row.interlock}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {row.warn ? (
                            <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                              <AlertTriangle className="h-3 w-3" />
                              점검 필요
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" />
                              정상
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() =>
                  setLastInspectedAt(new Date().toLocaleTimeString('ko-KR', { hour12: false }))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                전 구역 재점검
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowInspectionModal(false);
                    setActiveTab('mes');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                >
                  MES 보전 센터 이동
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowInspectionModal(false);
                    setActiveTab('scada');
                  }}
                  className="rounded-lg bg-[#1B2838] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  SCADA 제어실 이동
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
