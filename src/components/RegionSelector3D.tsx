import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  calculateMacroEconomy,
  computeRegionAlerts,
  EXPANSION_POP_TARGET,
  EXPANSION_TREASURY_TARGET,
  formatVnd,
  getRegionIdFromKey,
  getRegionName,
  getRegionTradeGridMap,
  HORIZONTAL_REGION_SLOTS,
  isBuiltStructure,
  isRoadTile,
  REGION_BIOME_SPECS,
} from '../game/rules';
import { CityGameState, RegionBiome, RegionState, TileData } from '../game/types';

export interface RegionSelector3DProps {
  gameState: CityGameState;
  selectedBiomeBySlot: Record<string, RegionBiome>;
  canUnlockNew: boolean;
  underCap: boolean;
  onSelectRegion: (rx: number, rz: number, biome?: RegionBiome) => void;
  onChangeSlotBiome: (slotKey: string, biome: RegionBiome) => void;
}

interface RegionTelemetrySnapshot {
  regionId: 1 | 2 | 3 | 4 | 5;
  key: string;
  rx: number;
  rz: number;
  name: string;
  biome: RegionBiome;
  unlocked: boolean;
  isActive: boolean;
  cityLevel: number;
  population: number;
  unskilled: number;
  skilled: number;
  educated: number;
  totalEmployed: number;
  totalJobSlots: number;
  netBalance: number;
  alerts: string[];
}

const ISLAND_COORDS: [number, number][] = [
  [0, 0],     // Vùng 1: Trung tâm
  [10.5, -1], // Vùng 2: Đông
  [-10.5, 1], // Vùng 3: Tây
  [-5.2, -7.8], // Vùng 4: Bắc
  [5.4, 7.6], // Vùng 5: Nam
];

const BIOME_HEX: Record<RegionBiome, { ground: number; rim: number; water: number }> = {
  river_delta: { ground: 0x3b7a57, rim: 0x2f5e44, water: 0x0e4f73 },
  archipelago: { ground: 0x2e8b7a, rim: 0x216358, water: 0x0d5c84 },
  lowland_valley: { ground: 0x5f8d4e, rim: 0x456b38, water: 0x16526d },
  rocky_highland: { ground: 0x7a7162, rim: 0x575046, water: 0x12425f },
};

const BIOME_LIST: RegionBiome[] = [
  'river_delta',
  'archipelago',
  'lowland_valley',
  'rocky_highland',
];

const BIOME_ICONS: Record<RegionBiome, string> = {
  river_delta: '🌊',
  archipelago: '🏝️',
  lowland_valley: '🌾',
  rocky_highland: '⛰️',
};

function computeIndependentRegionTelemetry(
  gameState: CityGameState,
  selectedBiomeBySlot: Record<string, RegionBiome>
): RegionTelemetrySnapshot[] {
  const activeKey = `${gameState.activeRegion.rx},${gameState.activeRegion.rz}`;
  const gridMap = getRegionTradeGridMap(gameState);

  return HORIZONTAL_REGION_SLOTS.map((slot, idx) => {
    const key = `${slot.rx},${slot.rz}`;
    const regionId = getRegionIdFromKey(key);
    const unlocked = gameState.unlockedRegions.includes(key);
    const isActive = key === activeKey;
    const regSaved: RegionState | undefined = gameState.regions?.[key];
    const biome: RegionBiome =
      regSaved?.biome ??
      gameState.regionBiomes?.[key] ??
      selectedBiomeBySlot[key] ??
      slot.suggestedBiome;

    if (!unlocked) {
      return {
        regionId,
        key,
        rx: slot.rx,
        rz: slot.rz,
        name: getRegionName(slot.rx, slot.rz, biome),
        biome,
        unlocked: false,
        isActive: false,
        cityLevel: 1,
        population: 0,
        unskilled: 0,
        skilled: 0,
        educated: 0,
        totalEmployed: 0,
        totalJobSlots: 0,
        netBalance: 0,
        alerts: ['Chưa mở khóa'],
      };
    }

    if (isActive) {
      const m = gameState.metrics;
      const alerts =
        gameState.alerts ??
        computeRegionAlerts({
          day: gameState.day,
          month: gameState.month,
          season: gameState.season,
          isCrisis: gameState.isCrisis,
          crisisTimer: gameState.crisisTimer,
          metrics: m,
          policies: gameState.policies,
        });
      return {
        regionId,
        key,
        rx: slot.rx,
        rz: slot.rz,
        name: getRegionName(slot.rx, slot.rz, biome),
        biome,
        unlocked: true,
        isActive: true,
        cityLevel: gameState.cityLevel ?? 1,
        population: m.population,
        unskilled: m.labor.unskilled,
        skilled: m.labor.skilled,
        educated: m.labor.educated,
        totalEmployed: m.labor.totalEmployed,
        totalJobSlots: m.labor.totalJobSlots,
        netBalance: m.netBalance,
        alerts,
      };
    }

    if (regSaved) {
      const m = regSaved.metrics;
      const alerts =
        regSaved.alerts ??
        computeRegionAlerts({
          day: gameState.day,
          month: gameState.month,
          season: gameState.season,
          isCrisis: regSaved.isCrisis,
          crisisTimer: regSaved.crisisTimer,
          metrics: m,
          policies: regSaved.policies,
        });
      return {
        regionId,
        key,
        rx: slot.rx,
        rz: slot.rz,
        name: regSaved.name || getRegionName(slot.rx, slot.rz, biome),
        biome,
        unlocked: true,
        isActive: false,
        cityLevel: regSaved.cityLevel ?? 1,
        population: m.population,
        unskilled: m.labor.unskilled,
        skilled: m.labor.skilled,
        educated: m.labor.educated,
        totalEmployed: m.labor.totalEmployed,
        totalJobSlots: m.labor.totalJobSlots,
        netBalance: m.netBalance,
        alerts,
      };
    }

    const rGrid = gridMap[key];
    const calc = rGrid
      ? calculateMacroEconomy(
          rGrid,
          gameState.policies,
          gameState.season,
          0,
          gameState.treasury,
          0,
          gameState.difficulty,
          undefined,
          gameState.month,
          gameState.year,
          1
        )
      : null;

    return {
      regionId,
      key,
      rx: slot.rx,
      rz: slot.rz,
      name: getRegionName(slot.rx, slot.rz, biome),
      biome,
      unlocked: true,
      isActive: false,
      cityLevel: 1,
      population: calc?.population ?? 0,
      unskilled: calc?.labor.unskilled ?? 0,
      skilled: calc?.labor.skilled ?? 0,
      educated: calc?.labor.educated ?? 0,
      totalEmployed: calc?.labor.totalEmployed ?? 0,
      totalJobSlots: calc?.labor.totalJobSlots ?? 0,
      netBalance: calc?.netBalance ?? 0,
      alerts: calc
        ? computeRegionAlerts({
            day: gameState.day,
            month: gameState.month,
            season: gameState.season,
            isCrisis: false,
            crisisTimer: 0,
            metrics: calc,
            policies: gameState.policies,
          })
        : [],
    };
  });
}

function createPadlockMesh(): THREE.Group {
  const lockGroup = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.45,
    metalness: 0.55,
  });
  const shackleMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.35,
    metalness: 0.75,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.78, 0.38), bodyMat);
  body.position.y = 0.45;
  lockGroup.add(body);

  const shackle = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.085, 8, 18, Math.PI),
    shackleMat
  );
  shackle.position.y = 0.85;
  lockGroup.add(shackle);

  const keyhole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
  );
  keyhole.rotation.x = Math.PI / 2;
  keyhole.position.y = 0.46;
  lockGroup.add(keyhole);

  return lockGroup;
}

function populateMiniCityOnIsland(
  group: THREE.Group,
  grid: TileData[][] | undefined,
  unlocked: boolean,
  biome: RegionBiome
): void {
  if (!unlocked || !grid || grid.length === 0) {
    return;
  }

  const buildingMat = new THREE.MeshStandardMaterial({
    color: biome === 'rocky_highland' ? 0xf59e0b : 0x38bdf8,
    roughness: 0.55,
    metalness: 0.15,
  });
  const residentialMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    roughness: 0.65,
    metalness: 0.08,
  });
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.9,
  });

  const step = 2;
  let placed = 0;
  for (let z = 0; z < grid.length && placed < 42; z += step) {
    for (let x = 0; x < (grid[z]?.length ?? 0) && placed < 42; x += step) {
      const tile = grid[z][x];
      if (!tile || !isBuiltStructure(tile.type)) continue;

      const lx = (x / Math.max(1, grid[z].length - 1) - 0.5) * 3.8;
      const lz = (z / Math.max(1, grid.length - 1) - 0.5) * 3.8;

      if (isRoadTile(tile.type)) {
        const roadStrip = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.06, 0.42),
          roadMat
        );
        roadStrip.position.set(lx, 0.54, lz);
        group.add(roadStrip);
        placed++;
        continue;
      }

      const isTall =
        tile.type === 'res_high' ||
        tile.type === 'com_office' ||
        tile.type === 'com_mall' ||
        tile.type === 'ind_fdi' ||
        tile.type === 'showbiz_stadium';
      const height = isTall ? 1.15 : 0.52;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, height, 0.38),
        tile.type.startsWith('res_') ? residentialMat : buildingMat
      );
      mesh.position.set(lx, 0.52 + height / 2, lz);
      group.add(mesh);
      placed++;
    }
  }

  if (placed === 0) {
    const starterHall = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.55, 0.65),
      buildingMat
    );
    starterHall.position.set(0, 0.78, 0);
    group.add(starterHall);
  }
}

export const RegionSelector3D: React.FC<RegionSelector3DProps> = ({
  gameState,
  selectedBiomeBySlot,
  canUnlockNew,
  underCap,
  onSelectRegion,
  onChangeSlotBiome,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const snapshots = useMemo(
    () => computeIndependentRegionTelemetry(gameState, selectedBiomeBySlot),
    [gameState, selectedBiomeBySlot]
  );

  const snapshotsRef = useRef<RegionTelemetrySnapshot[]>(snapshots);
  const gridMapRef = useRef<Record<string, TileData[][]>>(
    getRegionTradeGridMap(gameState)
  );
  const onSelectRegionRef = useRef(onSelectRegion);
  const selectedBiomeRef = useRef(selectedBiomeBySlot);

  snapshotsRef.current = snapshots;
  gridMapRef.current = getRegionTradeGridMap(gameState);
  onSelectRegionRef.current = onSelectRegion;
  selectedBiomeRef.current = selectedBiomeBySlot;

  const [focusedKey, setFocusedKey] = useState<string>(
    `${gameState.activeRegion.rx},${gameState.activeRegion.rz}`
  );
  const [hoveredCardPos, setHoveredCardPos] = useState<{
    x: number;
    y: number;
  } | null>(null);
  const [zoomingTargetKey, setZoomingTargetKey] = useState<string | null>(null);
  const [useFallback2D, setUseFallback2D] = useState(false);

  const zoomingKeyRef = useRef<string | null>(null);
  const rebuildIslandsRef = useRef<(() => void) | null>(null);
  const startZoomRef = useRef<((key: string, rx: number, rz: number, biome?: RegionBiome) => void) | null>(null);

  useEffect(() => {
    if (rebuildIslandsRef.current) {
      rebuildIslandsRef.current();
    }
  }, [snapshots]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let gl: WebGL2RenderingContext | null = null;
    let isSoftwareGl = false;

    const canvas = document.createElement('canvas');
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      }) as WebGL2RenderingContext | null;
      if (!gl || gl.isContextLost()) {
        gl = canvas.getContext('webgl2', {
          alpha: false,
          antialias: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        }) as WebGL2RenderingContext | null;
      }
    } catch {
      gl = null;
    }

    if (gl && !gl.isContextLost()) {
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? '');
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
          gpu
        );
      } catch {
        isSoftwareGl = false;
      }

      try {
        renderer = new THREE.WebGLRenderer({
          canvas,
          context: gl,
          alpha: false,
          antialias: !isSoftwareGl,
          powerPreference: 'default',
        });
      } catch {
        renderer = null;
      }
    }

    if (!renderer) {
      setUseFallback2D(true);
      return;
    }

    setUseFallback2D(false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5)
    );
    renderer.shadowMap.enabled = false;

    const rect = container.getBoundingClientRect();
    const initW = Math.max(320, Math.round(rect.width || 720));
    const initH = Math.max(240, Math.round(rect.height || 340));
    renderer.setSize(initW, initH);
    renderer.domElement.dataset.testid = 'region-selector-3d-canvas';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071a2c);
    scene.fog = new THREE.FogExp2(0x071a2c, 0.016);

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.5, 160);
    const defaultCamPos = new THREE.Vector3(0, 17.5, 21.5);
    const defaultLookAt = new THREE.Vector3(0, 0.2, 0);
    const currentCamPos = defaultCamPos.clone();
    const currentLookAt = defaultLookAt.clone();
    const targetCamPos = defaultCamPos.clone();
    const targetLookAt = defaultLookAt.clone();
    camera.position.copy(currentCamPos);
    camera.lookAt(currentLookAt);

    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x0f172a, 1.05);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xfff1d0, 1.45);
    dirLight.position.set(14, 24, 16);
    scene.add(dirLight);

    const seaMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 110),
      new THREE.MeshStandardMaterial({
        color: 0x0a3756,
        roughness: 0.35,
        metalness: 0.2,
      })
    );
    seaMesh.rotation.x = -Math.PI / 2;
    seaMesh.position.y = -0.1;
    scene.add(seaMesh);

    const islandsRoot = new THREE.Group();
    scene.add(islandsRoot);

    interface IslandEntry {
      key: string;
      group: THREE.Group;
      hitbox: THREE.Mesh;
      ringMat: THREE.MeshBasicMaterial;
      mats: THREE.MeshStandardMaterial[];
      baseY: number;
    }

    let islandEntries: IslandEntry[] = [];
    const hitboxes: THREE.Mesh[] = [];
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const scratchProj = new THREE.Vector3();

    const clearIslands = () => {
      for (const entry of islandEntries) {
        entry.group.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else if (mesh.material) {
            mesh.material.dispose();
          }
        });
      }
      islandsRoot.clear();
      islandEntries = [];
      hitboxes.length = 0;
    };

    const buildIslands = () => {
      clearIslands();
      const currentSnaps = snapshotsRef.current;
      const gMap = gridMapRef.current;

      currentSnaps.forEach((snap, idx) => {
        const [ix, iz] = ISLAND_COORDS[idx] ?? [0, 0];
        const group = new THREE.Group();
        group.position.set(ix, 0, iz);

        const palette = BIOME_HEX[snap.biome] ?? BIOME_HEX.river_delta;
        const groundColor = snap.unlocked ? palette.ground : 0x475569;
        const rimColor = snap.unlocked ? palette.rim : 0x334155;

        const baseMat = new THREE.MeshStandardMaterial({
          color: groundColor,
          roughness: snap.unlocked ? 0.78 : 0.95,
          metalness: 0.05,
          transparent: true,
          opacity: snap.unlocked ? 1 : 0.72,
        });
        const rimMat = new THREE.MeshStandardMaterial({
          color: rimColor,
          roughness: 0.88,
          metalness: 0.05,
          transparent: true,
          opacity: snap.unlocked ? 1 : 0.72,
        });

        const islandBase = new THREE.Mesh(
          new THREE.CylinderGeometry(3.15, 3.55, 0.55, 8),
          rimMat
        );
        islandBase.position.y = 0.2;
        group.add(islandBase);

        const islandTop = new THREE.Mesh(
          new THREE.CylinderGeometry(2.92, 3.08, 0.16, 8),
          baseMat
        );
        islandTop.position.y = 0.52;
        group.add(islandTop);

        const ringMat = new THREE.MeshBasicMaterial({
          color: snap.isActive
            ? 0xfbbf24
            : snap.unlocked
            ? 0x34d399
            : 0x64748b,
          transparent: true,
          opacity: snap.isActive ? 0.95 : snap.unlocked ? 0.65 : 0.4,
        });
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(3.55, 3.82, 32),
          ringMat
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.04;
        group.add(ring);

        if (snap.unlocked) {
          populateMiniCityOnIsland(group, gMap[snap.key], true, snap.biome);
        } else {
          const padlock = createPadlockMesh();
          padlock.position.y = 0.65;
          group.add(padlock);
        }

        const hitbox = new THREE.Mesh(
          new THREE.CylinderGeometry(3.7, 3.7, 2.2, 12),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitbox.position.y = 1.0;
        hitbox.userData = { regionKey: snap.key };
        group.add(hitbox);

        islandsRoot.add(group);
        hitboxes.push(hitbox);
        islandEntries.push({
          key: snap.key,
          group,
          hitbox,
          ringMat,
          mats: [baseMat, rimMat],
          baseY: 0,
        });
      });
    };

    buildIslands();
    rebuildIslandsRef.current = buildIslands;

    let zoomTimerId: number | null = null;
    startZoomRef.current = (
      key: string,
      rx: number,
      rz: number,
      biome?: RegionBiome
    ) => {
      const idx = ISLAND_COORDS.findIndex(
        (_, i) => snapshotsRef.current[i]?.key === key
      );
      const [ix, iz] = ISLAND_COORDS[idx >= 0 ? idx : 0];
      zoomingKeyRef.current = key;
      setZoomingTargetKey(key);
      targetCamPos.set(ix, 7.2, iz + 8.4);
      targetLookAt.set(ix, 0.6, iz);
      if (zoomTimerId !== null) window.clearTimeout(zoomTimerId);
      zoomTimerId = window.setTimeout(() => {
        zoomingKeyRef.current = null;
        setZoomingTargetKey(null);
        onSelectRegionRef.current(rx, rz, biome);
      }, 420);
    };

    const updateCardPositionForKey = (key: string) => {
      const entry = islandEntries.find((e) => e.key === key);
      if (!entry) return;
      const boxRect = renderer!.domElement.getBoundingClientRect();
      scratchProj.copy(entry.group.position);
      scratchProj.y += 1.8;
      scratchProj.project(camera);
      const px = ((scratchProj.x + 1) / 2) * boxRect.width;
      const py = ((-scratchProj.y + 1) / 2) * boxRect.height;
      setHoveredCardPos({
        x: Math.max(115, Math.min(boxRect.width - 115, px)),
        y: Math.max(24, Math.min(boxRect.height - 150, py)),
      });
    };

    const pickRegionFromPointer = (clientX: number, clientY: number): string | null => {
      const boxRect = renderer!.domElement.getBoundingClientRect();
      if (boxRect.width <= 0 || boxRect.height <= 0) return null;
      pointerNdc.x = ((clientX - boxRect.left) / boxRect.width) * 2 - 1;
      pointerNdc.y = -((clientY - boxRect.top) / boxRect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(hitboxes, false);
      if (hits.length > 0) {
        return String(hits[0].object.userData.regionKey ?? '');
      }
      return null;
    };

    let lastTappedKey: string | null = null;

    const handlePointerMove = (e: PointerEvent) => {
      if (zoomingKeyRef.current || e.pointerType === 'touch') return;
      const key = pickRegionFromPointer(e.clientX, e.clientY);
      if (key) {
        renderer!.domElement.style.cursor = 'pointer';
        setFocusedKey(key);
        updateCardPositionForKey(key);
      } else {
        renderer!.domElement.style.cursor = 'default';
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (zoomingKeyRef.current) return;
      const key = pickRegionFromPointer(e.clientX, e.clientY);
      if (!key) return;
      const snap = snapshotsRef.current.find((s) => s.key === key);
      if (!snap) return;

      if (e.pointerType === 'touch' && lastTappedKey !== key) {
        lastTappedKey = key;
        setFocusedKey(key);
        updateCardPositionForKey(key);
        return;
      }

      setFocusedKey(key);
      updateCardPositionForKey(key);

      if (snap.unlocked && !snap.isActive) {
        startZoomRef.current?.(snap.key, snap.rx, snap.rz);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || !renderer) return;
      const r = container.getBoundingClientRect();
      const w = Math.max(300, Math.round(r.width));
      const h = Math.max(220, Math.round(r.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const damp = 1 - Math.exp(-7.5 * dt);
      currentCamPos.lerp(targetCamPos, damp);
      currentLookAt.lerp(targetLookAt, damp);
      camera.position.copy(currentCamPos);
      camera.lookAt(currentLookAt);

      const zoomKey = zoomingKeyRef.current;
      for (let i = 0; i < islandEntries.length; i++) {
        const entry = islandEntries[i];
        entry.group.position.y =
          entry.baseY + Math.sin(now * 0.0016 + i * 1.1) * 0.08;
        if (zoomKey) {
          const targetOpacity = entry.key === zoomKey ? 1 : 0.2;
          entry.mats.forEach((m) => {
            m.opacity += (targetOpacity - m.opacity) * damp;
          });
          entry.ringMat.opacity += (targetOpacity - entry.ringMat.opacity) * damp;
        }
      }

      renderer!.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      if (zoomTimerId !== null) window.clearTimeout(zoomTimerId);
      window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer?.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer?.domElement.removeEventListener('pointerup', handlePointerUp);
      clearIslands();
      seaMesh.geometry.dispose();
      (seaMesh.material as THREE.Material).dispose();
      renderer?.dispose();
      if (renderer?.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const focusedSnap =
    snapshots.find((s) => s.key === focusedKey) ?? snapshots[0];
  const focusedBiome =
    selectedBiomeBySlot[focusedSnap.key] ?? focusedSnap.biome;

  return (
    <div
      data-testid="region-selector-3d"
      className="space-y-3"
    >
      {/* Khung cảnh 3D 5 Cụm Vùng Đất Tách Biệt trên Mặt Biển */}
      <div className="relative w-full h-[300px] sm:h-[340px] rounded-2xl overflow-hidden border border-cyan-500/40 bg-[#071a2c] shadow-inner">
        {!useFallback2D ? (
          <div ref={mountRef} className="w-full h-full" />
        ) : (
          <div
            data-testid="region-selector-2d-fallback"
            className="w-full h-full flex flex-wrap items-center justify-center gap-3 p-4 bg-[#071a2c]"
          >
            {snapshots.map((snap) => (
              <button
                key={snap.key}
                type="button"
                onClick={() => {
                  setFocusedKey(snap.key);
                  if (snap.unlocked && !snap.isActive) {
                    onSelectRegion(snap.rx, snap.rz);
                  }
                }}
                className={`px-3 py-2 rounded-xl border text-left text-xs cursor-pointer ${
                  snap.isActive
                    ? 'bg-[#172b3d] border-amber-400 text-amber-200'
                    : snap.unlocked
                    ? 'bg-[#122436] border-emerald-400/50 text-white'
                    : 'bg-slate-900/90 border-slate-700 text-slate-400 grayscale'
                }`}
              >
                <div className="font-extrabold">
                  {snap.unlocked ? `Vùng ${snap.regionId}` : `🔒 Vùng ${snap.regionId}`}
                </div>
                <div className="text-[11px]">{snap.name}</div>
              </button>
            ))}
          </div>
        )}

        {/* Thanh Chọn Nhanh Vùng 1-5 ở góc trên trái (không che tâm bản đồ 3D) */}
        <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5">
          {snapshots.map((snap) => {
            const isSelected = snap.key === focusedSnap.key;
            return (
              <button
                key={snap.key}
                type="button"
                data-testid={`region-3d-chip-${snap.key}`}
                onClick={() => {
                  setFocusedKey(snap.key);
                  setHoveredCardPos(null);
                }}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-amber-400 text-slate-950 border-white shadow'
                    : snap.unlocked
                    ? 'bg-[#0b1724]/92 text-emerald-200 border-emerald-400/50 hover:bg-[#13263b]'
                    : 'bg-[#0b1520]/90 text-slate-400 border-slate-700 grayscale'
                }`}
              >
                {snap.unlocked ? '' : '🔒 '}Vùng {snap.regionId}
                {snap.isActive ? ' ★' : ''}
              </button>
            );
          })}
        </div>

        {/* Floating Telemetry Card (NO backdrop-blur over WebGL canvas) */}
        <div
          data-testid="region-3d-telemetry-card"
          style={
            hoveredCardPos && !useFallback2D
              ? {
                  left: `${hoveredCardPos.x}px`,
                  top: `${hoveredCardPos.y}px`,
                  transform: 'translate(-50%, 0)',
                }
              : undefined
          }
          className={`${
            hoveredCardPos && !useFallback2D
              ? 'absolute z-20 w-[250px]'
              : 'absolute bottom-2.5 right-2.5 z-20 w-[min(310px,calc(100%-20px))]'
          } rounded-xl border ${
            focusedSnap.unlocked
              ? focusedSnap.isActive
                ? 'border-amber-400 bg-[#0b1724]/96'
                : 'border-emerald-400/70 bg-[#0b1724]/96'
              : 'border-slate-600 bg-[#0b131c]/96'
          } p-2.5 text-[11px] text-slate-100 shadow-2xl space-y-1.5`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-700/80 pb-1">
            <div className="min-w-0">
              <div className="text-[10px] font-mono font-bold text-amber-300">
                Vùng {focusedSnap.regionId} · Lv.{focusedSnap.cityLevel} ·{' '}
                {BIOME_ICONS[focusedBiome]} {REGION_BIOME_SPECS[focusedBiome].shortBadge}
              </div>
              <div className="font-extrabold text-white truncate">
                {focusedSnap.name}
              </div>
            </div>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold shrink-0 ${
                focusedSnap.isActive
                  ? 'bg-amber-400 text-slate-950'
                  : focusedSnap.unlocked
                  ? 'bg-emerald-500/25 text-emerald-300'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {focusedSnap.isActive
                ? 'Đang ở'
                : focusedSnap.unlocked
                ? 'Đã mở'
                : 'Khóa'}
            </span>
          </div>

          {focusedSnap.unlocked ? (
            <>
              <div className="grid grid-cols-3 gap-1 text-[10px] font-mono">
                <div className="rounded bg-[#081018] px-1.5 py-1 border border-slate-800">
                  <div className="text-[9px] font-sans text-slate-400">Phổ thông</div>
                  <div className="font-bold text-emerald-300">
                    {focusedSnap.unskilled.toLocaleString('vi-VN')}
                  </div>
                </div>
                <div className="rounded bg-[#081018] px-1.5 py-1 border border-slate-800">
                  <div className="text-[9px] font-sans text-slate-400">Trung cấp</div>
                  <div className="font-bold text-sky-300">
                    {focusedSnap.skilled.toLocaleString('vi-VN')}
                  </div>
                </div>
                <div className="rounded bg-[#081018] px-1.5 py-1 border border-slate-800">
                  <div className="text-[9px] font-sans text-slate-400">Bằng cấp</div>
                  <div className="font-bold text-amber-300">
                    {focusedSnap.educated.toLocaleString('vi-VN')}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-slate-300 font-sans">
                  Việc làm:{' '}
                  <strong className="font-mono text-cyan-300">
                    {focusedSnap.totalEmployed}/{focusedSnap.totalJobSlots}
                  </strong>
                </span>
                <span
                  className={`font-bold ${
                    focusedSnap.netBalance >= 0
                      ? 'text-emerald-300'
                      : 'text-rose-300'
                  }`}
                >
                  Ròng: {focusedSnap.netBalance >= 0 ? '+' : ''}
                  {formatVnd(focusedSnap.netBalance)}/th
                </span>
              </div>

              <div className="text-[10px] text-slate-300 leading-snug">
                <strong className="text-amber-300">Cảnh báo:</strong>{' '}
                {focusedSnap.alerts.length > 0
                  ? focusedSnap.alerts.join(' · ')
                  : 'Ổn định'}
              </div>

              {!focusedSnap.isActive && (
                <button
                  type="button"
                  data-testid={`region-3d-enter-btn-${focusedSnap.key}`}
                  disabled={Boolean(zoomingTargetKey)}
                  onClick={() => {
                    if (startZoomRef.current) {
                      startZoomRef.current(
                        focusedSnap.key,
                        focusedSnap.rx,
                        focusedSnap.rz
                      );
                    } else {
                      onSelectRegion(focusedSnap.rx, focusedSnap.rz);
                    }
                  }}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-[11px] cursor-pointer"
                >
                  {zoomingTargetKey === focusedSnap.key
                    ? 'Đang điều hướng tới vùng...'
                    : 'Chuyển Tới Vùng Này →'}
                </button>
              )}
            </>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[10px] text-slate-300">
                🔒 Chi phí mở khóa:{' '}
                <strong className="text-amber-300">
                  {EXPANSION_TREASURY_TARGET} Tỷ VNĐ
                </strong>{' '}
                (Yêu cầu ≥ {EXPANSION_POP_TARGET.toLocaleString('vi-VN')} dân).
              </div>
              {underCap && (
                <select
                  aria-label={`Chọn địa hình vùng ${focusedSnap.key}`}
                  value={focusedBiome}
                  onChange={(e) =>
                    onChangeSlotBiome(
                      focusedSnap.key,
                      e.target.value as RegionBiome
                    )
                  }
                  className="w-full rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[10px] font-semibold text-slate-100"
                >
                  {BIOME_LIST.map((b) => (
                    <option key={b} value={b}>
                      {BIOME_ICONS[b]} {REGION_BIOME_SPECS[b].name}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                data-testid={`region-3d-unlock-btn-${focusedSnap.key}`}
                disabled={!canUnlockNew}
                onClick={() =>
                  onSelectRegion(focusedSnap.rx, focusedSnap.rz, focusedBiome)
                }
                className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-extrabold ${
                  canUnlockNew
                    ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                }`}
              >
                {canUnlockNew
                  ? `+ Mở Khóa Vùng (-${EXPANSION_TREASURY_TARGET} Tỷ)`
                  : 'Chưa đủ điều kiện mở khóa'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Dải 5 Thẻ Tóm Tắt Độc Lập (Tương thích bàn phím & Accessibility) */}
      <div
        data-testid="region-horizontal-strip"
        className="grid grid-cols-2 sm:grid-cols-5 gap-2"
      >
        {snapshots.map((snap) => (
          <button
            key={snap.key}
            type="button"
            data-testid={`region-action-btn-${snap.key}`}
            disabled={snap.isActive || (!snap.unlocked && !canUnlockNew)}
            onClick={() => {
              setFocusedKey(snap.key);
              if (snap.unlocked && !snap.isActive) {
                if (startZoomRef.current && !useFallback2D) {
                  startZoomRef.current(snap.key, snap.rx, snap.rz);
                } else {
                  onSelectRegion(snap.rx, snap.rz);
                }
              } else if (!snap.unlocked && canUnlockNew) {
                onSelectRegion(
                  snap.rx,
                  snap.rz,
                  selectedBiomeBySlot[snap.key] ?? snap.biome
                );
              }
            }}
            className={`rounded-xl border p-2 text-left transition-colors ${
              snap.isActive
                ? 'bg-[#172b3d] border-amber-400 text-amber-200 cursor-default'
                : snap.unlocked
                ? 'bg-[#122233] border-emerald-400/50 hover:border-emerald-300 text-slate-100 cursor-pointer'
                : canUnlockNew
                ? 'bg-[#0e1b29] border-cyan-500/50 hover:border-cyan-300 text-cyan-200 cursor-pointer'
                : 'bg-[#0b131c] border-slate-800 text-slate-500 grayscale cursor-not-allowed'
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span>Vùng {snap.regionId}</span>
              <span>
                {snap.isActive
                  ? '★ Đang ở'
                  : snap.unlocked
                  ? `Lv.${snap.cityLevel}`
                  : '🔒 Khóa'}
              </span>
            </div>
            <div className="text-[11px] font-extrabold truncate mt-0.5">
              {snap.name}
            </div>
            <div className="text-[10px] font-mono text-slate-300 mt-0.5">
              {snap.unlocked
                ? `${snap.population.toLocaleString('vi-VN')} dân · ${snap.netBalance >= 0 ? '+' : ''}${snap.netBalance.toFixed(1)}B`
                : `-${EXPANSION_TREASURY_TARGET} Tỷ`}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
