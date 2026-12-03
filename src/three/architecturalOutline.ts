import * as THREE from 'three';

export interface OutlineRig {
  edgeMat: THREE.LineBasicMaterial;
  hullMat: THREE.ShaderMaterial;
  setTheme: (isDark: boolean) => void;
  dispose: () => void;
}

export interface ArchitecturalOutlineOptions {
  /** Edge line color in light studio mode (default: crisp architectural slate-ink #253244) */
  edgeColor?: number;
  /** Edge opacity in light mode (default: 0.78) */
  edgeOpacity?: number;
  /** BackSide view-space silhouette outline thickness in world units (default: 0.022) */
  hullThickness?: number;
  /** Crease angle threshold in degrees for EdgesGeometry (default: 24) */
  edgeThresholdDeg?: number;
  /** Whether to add BackSide silhouette hulls on smooth curved solids (default: true) */
  includeCurvedHull?: boolean;
}

const SMOOTH_CURVED_GEOMETRIES = new Set([
  'SphereGeometry',
  'CylinderGeometry',
  'CapsuleGeometry',
  'TubeGeometry',
  'TorusGeometry',
  'LatheGeometry',
  'ConeGeometry',
  'ExtrudeGeometry',
]);

/**
 * Creates a reusable shared OutlineRig (1 LineBasicMaterial + 1 View-Space BackSide ShaderMaterial)
 * that delivers crisp architectural CAD / technical illustration ink outlines matching reference style.
 */
export function createArchitecturalOutlineRig(options: ArchitecturalOutlineOptions = {}): OutlineRig {
  const edgeColor = options.edgeColor ?? 0x253244;
  const edgeOpacity = options.edgeOpacity ?? 0.78;
  const hullThickness = options.hullThickness ?? 0.022;

  const edgeMat = new THREE.LineBasicMaterial({
    color: edgeColor,
    transparent: true,
    opacity: edgeOpacity,
    depthWrite: false,
  });

  // View-space normal extrusion ensures uniform ink contour thickness regardless of non-uniform mesh scaling
  const hullMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(edgeColor) },
      uThickness: { value: hullThickness },
      uOpacity: { value: 0.88 },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      void main() {
        vec3 viewNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        // Subtle distance-aware compensation so far models stay crisp without bloating
        float distScale = clamp(length(mvPosition.xyz) * 0.038, 0.55, 1.45);
        mvPosition.xyz += viewNormal * (uThickness * distScale);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: true,
  });

  const setTheme = (isDark: boolean) => {
    if (isDark) {
      edgeMat.color.setHex(0x64748b);
      edgeMat.opacity = 0.58;
      (hullMat.uniforms.uColor.value as THREE.Color).setHex(0x0f172a);
      hullMat.uniforms.uOpacity.value = 0.85;
    } else {
      edgeMat.color.setHex(edgeColor);
      edgeMat.opacity = edgeOpacity;
      (hullMat.uniforms.uColor.value as THREE.Color).setHex(edgeColor);
      hullMat.uniforms.uOpacity.value = 0.88;
    }
  };

  const dispose = () => {
    edgeMat.dispose();
    hullMat.dispose();
  };

  return { edgeMat, hullMat, setTheme, dispose };
}

function shouldSkipMesh(mesh: THREE.Mesh, minRadius: number): boolean {
  if (mesh.userData.isOutline || mesh.userData.noOutline) return true;
  if (mesh instanceof THREE.InstancedMesh) return true;

  // Walk ancestors for opt-out flag (e.g. laser scan cones, radar rings, AI screens, terrain)
  let cur: THREE.Object3D | null = mesh;
  while (cur) {
    if (cur.userData.noOutline || cur.userData.isOutline) return true;
    cur = cur.parent;
  }

  const geo = mesh.geometry;
  if (!geo) return true;
  const geoType = geo.type;
  if (geoType === 'RingGeometry' || geoType === 'PlaneGeometry' || geoType === 'CircleGeometry') {
    return true;
  }

  // Skip transparent / emissive VFX meshes (flames, steam, scan beams, flow spheres, halos)
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  for (const m of mats) {
    if (!m) continue;
    if (m.transparent && m.opacity < 0.92) return true;
    if (m instanceof THREE.MeshBasicMaterial && !mesh.userData.forceOutline) return true;
    if (
      m instanceof THREE.MeshStandardMaterial &&
      m.emissiveIntensity >= 1.25 &&
      !mesh.userData.forceOutline
    ) {
      return true;
    }
  }

  // Skip ultra-tiny decorative rivets/bolts/legs below minRadius to avoid clutter & excess draw calls
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const radius = geo.boundingSphere?.radius ?? 0;
  if (radius < minRadius) return true;

  return false;
}

/**
 * Traverses a 3D model hierarchy and attaches crisp architectural CAD outlines:
 *  - EdgesGeometry LineSegments for sharp mechanical/structural creases (boxes, platforms, ladders, rims)
 *  - BackSide view-space silhouette hull meshes for curved solids (reactors, pipes, domes, robot hulls/wheels)
 * Idempotent: meshes already processed are tagged with `userData.outlined = true`.
 */
export function applyArchitecturalOutlines(
  root: THREE.Object3D,
  rig: OutlineRig,
  options: { edgeThresholdDeg?: number; includeCurvedHull?: boolean; minRadius?: number } = {}
): void {
  const thresholdDeg = options.edgeThresholdDeg ?? 24;
  const includeCurvedHull = options.includeCurvedHull ?? true;
  const minRadius = options.minRadius ?? 0.045;

  // Collect candidate meshes first so adding children doesn't mutate traversal mid-walk
  const targets: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !obj.userData.outlined && !shouldSkipMesh(obj, minRadius)) {
      targets.push(obj);
    }
  });

  for (const mesh of targets) {
    mesh.userData.outlined = true;
    const geoType = mesh.geometry.type;
    const isCurved = SMOOTH_CURVED_GEOMETRIES.has(geoType);

    // 1. Sharp crease edges (Boxes, Extrudes, Cylinder rims, Cones, Platforms, Crates)
    // Skip dense EdgesGeometry on pure spheres/tubes/toruses where smooth silhouette hull looks cleaner
    const skipEdges =
      geoType === 'SphereGeometry' || geoType === 'TubeGeometry' || geoType === 'TorusGeometry';
    if (!skipEdges) {
      const deg =
        geoType === 'CylinderGeometry' || geoType === 'ExtrudeGeometry'
          ? Math.max(thresholdDeg, 34)
          : thresholdDeg;
      const edgesGeo = new THREE.EdgesGeometry(mesh.geometry, deg);
      if (edgesGeo.attributes.position && edgesGeo.attributes.position.count > 0) {
        const line = new THREE.LineSegments(edgesGeo, rig.edgeMat);
        line.userData.isOutline = true;
        line.raycast = () => {}; // Never intercept user click/selection raycasting
        mesh.add(line);
      } else {
        edgesGeo.dispose();
      }
    }

    // 2. Smooth silhouette contour hull on curved solids (Reactors, Pipes, Spheres, Wheels, Robot hulls)
    if (includeCurvedHull && isCurved) {
      const hull = new THREE.Mesh(mesh.geometry, rig.hullMat);
      hull.userData.isOutline = true;
      hull.castShadow = false;
      hull.receiveShadow = false;
      hull.raycast = () => {}; // Never intercept click/hover raycasting
      mesh.add(hull);
    }
  }
}
