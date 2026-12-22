import { chooseDetail, type Detail } from '../game/visBatch';
import { AdaptiveResolution, dprLimit, visualCaps } from '../game/visQuality';
import type { VisualTier } from '../game/visLens';
import { MiniatureLens, LENS, lensSettings } from '../game/visLens';
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mountIsometricCanvasFallback } from '../game/canvas2dFallback';
import {
  BridgeNeighborContext,
  buildTileStructureGroup,
  createBuildingLocatorPin,
  createWaterShipMesh,
  disposeGroupResources,
  optimizeBuilding,
  retainBuildingAssets,
  getMicroBumpTexture,
  getWaterNormalTexture,
  RiverBankConnections,
  TILE_WORLD_SIZE,
  updateCityLightsEmissiveIntensity,
  updateRoadSnapPreviewGroup,
  updateRoadWeatherWetness,
} from '../game/models3d';
import { keyboardInput } from '../game/keyboardInput';
import {
  createWaterShipAgent,
  generateWaterShipRoutesFromGrid,
  stepWaterShipAgent,
  WaterShipAgent,
} from '../game/navigation/waterPaths';
import {
  canPlaceToolAtTile,
  canRoadsConnect,
  computeMonthlySolarOrbitOffsets,
  detectGhostCollision,
  detectRoadProximitySnap,
  evaluatePlacementStatus,
  getCulvertCoveredTiles,
  getRoadConnections,
  GRID_SIZE,
  isBuiltStructure,
  isRoadTile,
} from '../game/rules';
import {
  generateVehicleRoutesFromGrid,
  getBridgeDeckHeight,
  isRiverBridgeTile,
} from '../game/roadVehiclePaths';
import {
  InstancedPedestrianSystem,
  InstancedTrafficSystem,
} from '../game/trafficPedestrians3d';
import { soundEngine } from '../game/soundEngine';
import {
  computeTileCapacityRatio,
  findResearchUniversityLinks,
  findSupplyChainLinks,
  isProductionStructureType,
  SUPPLY_CHAIN_RADIUS,
} from '../game/productionVisuals';
import {
  evaluateTileDrainageStatus,
  evaluateTileLandValueStatus,
  evaluateTileUtilitiesStatus,
  evaluateTileWelfareScore,
} from '../game/heatmaps';
import {
  CityGameState,
  HeatmapMode,
  RoadConnections,
  SeasonType,
  TileData,
  TileType,
  ToolId,
} from '../game/types';

export type GraphicQuality = VisualTier;
export type { HeatmapMode };

export interface HoverTileInfo {
  x: number;
  z: number;
  clientX: number;
  clientY: number;
}

interface CityViewport3DProps {
  gameState: CityGameState;
  viewingCity: boolean;
  graphicQuality: GraphicQuality;
  heatmapMode?: HeatmapMode;
  guideTarget?: { x: number; z: number };
  guideFocus?: number;
  focusedTileCoords?: { x: number; z: number } | null;
  onDetectSoftwareGl?: (isSoftwareGl: boolean) => void;
  onTileClick: (x: number, z: number) => void;
  onTileRightClick: (x: number, z: number, clientX: number, clientY: number) => void;
  onTileHover: (info: HoverTileInfo | null) => void;
  cameraPresetTrigger: number;
  pulseEventCount: number;
}

interface ActiveWaterShip {
  mesh: THREE.Group;
  agent: WaterShipAgent;
}

interface StreetlightWorldAnchor {
  x: number;
  y: number;
  z: number;
  distSq: number;
}

interface FactorySmokeAnchor {
  x: number;
  y: number;
  z: number;
}

interface ActiveSupplyArc {
  curve: THREE.QuadraticBezierCurve3;
  beads: THREE.Mesh[];
  phaseOffset: number;
  speed: number;
}

const PARTICLE_POOL_SIZE = 200;
const STREETLIGHT_POOL_SIZE = 6;
const DAY_NIGHT_CYCLE_SECONDS = 60;

const _scratchVec3 = new THREE.Vector3();
const _scratchRightVec3 = new THREE.Vector3();
const _scratchMat4 = new THREE.Matrix4();
const _scratchQuat = new THREE.Quaternion();
const _scratchScale = new THREE.Vector3();
const _scratchColor = new THREE.Color();
const _scratchColorB = new THREE.Color();
const _scratchGhostBox = new THREE.Box3();
const _scratchStructBox = new THREE.Box3();

const _colDaySky = new THREE.Color(0x162b40);
const _colSunsetSky = new THREE.Color(0x3b1f3b);
const _colNightSky = new THREE.Color(0x060b16);
const _colDawnSky = new THREE.Color(0x1f1b33);

const _colDaySun = new THREE.Color(0xffe6bf);
const _colSunsetSun = new THREE.Color(0xff7b42);
const _colNightMoon = new THREE.Color(0x475569);
const _colDawnSun = new THREE.Color(0xffb07c);

const _colDayHemiSky = new THREE.Color(0xc5e5ff);
const _colSunsetHemiSky = new THREE.Color(0xfdba74);
const _colNightHemiSky = new THREE.Color(0x0f172a);
const _colDayHemiGround = new THREE.Color(0x947b69);
const _colNightHemiGround = new THREE.Color(0x050811);

export const CityViewport3D: React.FC<CityViewport3DProps> = ({
  gameState,
  graphicQuality,
  viewingCity,
  heatmapMode = 'none',
  guideTarget,
  guideFocus = 0,
  focusedTileCoords = null,
  onDetectSoftwareGl,
  onTileClick,
  onTileRightClick,
  onTileHover,
  cameraPresetTrigger,
  pulseEventCount,
}) => {
  const guideRef = useRef({target:guideTarget, focus:guideFocus});
  guideRef.current = {target:guideTarget, focus:guideFocus};
  const guideLayer = useRef<SVGSVGElement>(null);
  const guideOutline = useRef<SVGPolygonElement>(null);
  const guidePin = useRef<SVGGElement>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<CityGameState>(gameState);
  const viewRef = useRef(viewingCity);
  viewRef.current = viewingCity;
  const graphicQualityRef = useRef<GraphicQuality>(graphicQuality);
  const heatmapModeRef = useRef<HeatmapMode>(heatmapMode);
  const focusedTileCoordsRef = useRef<{ x: number; z: number } | null>(focusedTileCoords);
  const onDetectSoftwareGlRef = useRef(onDetectSoftwareGl);
  const onTileClickRef = useRef(onTileClick);
  const onTileRightClickRef = useRef(onTileRightClick);
  const onTileHoverRef = useRef(onTileHover);
  const placementPillRef = useRef<HTMLDivElement | null>(null);

  stateRef.current = gameState;
  graphicQualityRef.current = graphicQuality;
  heatmapModeRef.current = heatmapMode;
  focusedTileCoordsRef.current = focusedTileCoords;
  onDetectSoftwareGlRef.current = onDetectSoftwareGl;
  onTileClickRef.current = onTileClick;
  onTileRightClickRef.current = onTileRightClick;
  onTileHoverRef.current = onTileHover;

  const sceneRebuildRef = useRef<((grid: TileData[][], season: string) => void) | null>(null);
  const triggerJuiceRef = useRef<((worldX: number, worldZ: number, colorHex: number) => void) | null>(null);
  const resetCameraRef = useRef<(() => void) | null>(null);
  const syncToolGhostRef = useRef<((tool: ToolId) => void) | null>(null);
  const syncQualityRef = useRef<((q: GraphicQuality) => void) | null>(null);
  const syncSupplyArcsRef = useRef<
    ((grid: TileData[][], selectedTile: { x: number; z: number } | null) => void) | null
  >(null);
  const syncFocusRef = useRef<
    ((coords: { x: number; z: number } | null, startCameraLerp?: boolean) => void) | null
  >(null);

  useEffect(() => {
    if (sceneRebuildRef.current) {
      sceneRebuildRef.current(gameState.grid, gameState.season);
    }
  }, [
    gameState.grid,
    gameState.season,
    gameState.activeRegion.rx,
    gameState.activeRegion.rz,
    gameState.metrics.utilityLoadPercent,
    Math.floor((gameState.metrics.population || 0) / 250),
    gameState.policies.transitLevel,
    gameState.policies.banTrucksInResidential,
    heatmapMode,
  ]);

  useEffect(() => {
    if (syncSupplyArcsRef.current) {
      syncSupplyArcsRef.current(
        gameState.grid,
        gameState.mode === 'playing' ? gameState.selectedTile : null
      );
    }
  }, [gameState.grid, gameState.selectedTile, gameState.mode]);

  useEffect(() => {
    if (syncFocusRef.current) {
      syncFocusRef.current(
        gameState.mode === 'playing' ? focusedTileCoords : null,
        true
      );
    }
  }, [focusedTileCoords, gameState.mode]);

  useEffect(() => {
    if (syncToolGhostRef.current) {
      syncToolGhostRef.current(gameState.selectedTool);
    }
  }, [gameState.selectedTool, gameState.mode]);

  useEffect(() => {
    if (syncQualityRef.current) {
      syncQualityRef.current(graphicQuality);
    }
  }, [graphicQuality]);

  useEffect(() => {
    if (pulseEventCount > 0 && triggerJuiceRef.current && gameState.selectedTile) {
      const half = (GRID_SIZE * TILE_WORLD_SIZE) / 2;
      const wx =
        gameState.selectedTile.x * TILE_WORLD_SIZE - half + TILE_WORLD_SIZE / 2;
      const wz =
        gameState.selectedTile.z * TILE_WORLD_SIZE - half + TILE_WORLD_SIZE / 2;
      const color =
        gameState.selectedTool === 'act_clearance'
          ? 0xf97316
          : gameState.selectedTool === 'sub_drainage' ||
            gameState.selectedTool === 'act_reserve_land'
          ? 0x06b6d4
          : 0xfacc15;
      triggerJuiceRef.current(wx, wz, color);
    }
  }, [pulseEventCount]);

  useEffect(() => {
    if (cameraPresetTrigger > 0 && resetCameraRef.current) {
      resetCameraRef.current();
    }
  }, [cameraPresetTrigger]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const mountFallback = (): (() => void) => {
      if (guideLayer.current) guideLayer.current.style.display = 'none';
      container.dataset.rendererMode = 'canvas-3d-fallback';
      container.dataset.graphicQuality = graphicQualityRef.current;
      return mountIsometricCanvasFallback({
        container,
        getState: () => stateRef.current,
        getHeatmapMode: () => heatmapModeRef.current,
        onTileClick: (x, z) => onTileClickRef.current(x, z),
        onTileRightClick: (x, z, cx, cy) =>
          onTileRightClickRef.current(x, z, cx, cy),
        onTileHover: (info) => onTileHoverRef.current(info),
        setSceneRebuild: (fn) => {
          sceneRebuildRef.current = fn;
        },
        setTriggerJuice: (fn) => {
          triggerJuiceRef.current = fn;
        },
        setResetCamera: (fn) => {
          resetCameraRef.current = fn;
        },
        setSyncToolGhost: (fn) => {
          syncToolGhostRef.current = fn;
        },
      });
    };

    // iPadOS 10.x / thiết bị không hỗ trợ WebGL 2.0: chuyển thẳng sang chế độ 2D Isometric Canvas để tránh crash WebGL1 & tiết kiệm RAM
    const isLegacyIos10 =
      typeof navigator !== 'undefined' && /OS 10_/i.test(navigator.userAgent);
    if (isLegacyIos10) {
      return mountFallback();
    }

    // Tiền kiểm tra và khởi tạo WebGL 2.0 context trực tiếp TRƯỚC khi gọi new THREE.WebGLRenderer
    // để nếu trình duyệt không hỗ trợ WebGL 2.0 hoặc chặn WebGL, chuyển mượt sang chế độ 2D Isometric.
    let createdRenderer: THREE.WebGLRenderer | null = null;
    let isSoftwareGl = false;

    const contextAttempts: {
      contextType: 'webgl2';
      attrs: WebGLContextAttributes;
    }[] = [
      {
        contextType: 'webgl2',
        attrs: {
          alpha: false,
          antialias: true,
          powerPreference: 'high-performance',
          failIfMajorPerformanceCaveat: false,
        },
      },
      {
        contextType: 'webgl2',
        attrs: {
          alpha: false,
          antialias: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        },
      },
    ];

    let acquiredCanvas: HTMLCanvasElement | null = null;
    let acquiredContext: WebGLRenderingContext | WebGL2RenderingContext | null =
      null;
    let acquiredAntialias = false;
    let acquiredPowerPref: WebGLPowerPreference = 'default';

    for (const attempt of contextAttempts) {
      let creationErrorMsg = '';
      const candidateCanvas = document.createElement('canvas');
      const onCreationError = (ev: Event) => {
        ev.preventDefault();
        const status = (ev as Event & { statusMessage?: string }).statusMessage;
        if (typeof status === 'string') {
          creationErrorMsg = status;
        }
      };
      candidateCanvas.addEventListener(
        'webglcontextcreationerror',
        onCreationError,
        false
      );

      let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
      try {
        gl = candidateCanvas.getContext(
          attempt.contextType,
          attempt.attrs
        ) as WebGLRenderingContext | WebGL2RenderingContext | null;
      } catch {
        gl = null;
      }

      candidateCanvas.removeEventListener(
        'webglcontextcreationerror',
        onCreationError,
        false
      );

      if (gl && !gl.isContextLost()) {
        acquiredCanvas = candidateCanvas;
        acquiredContext = gl;
        acquiredAntialias = Boolean(attempt.attrs.antialias);
        acquiredPowerPref = attempt.attrs.powerPreference ?? 'default';
        break;
      }

      // Nếu trình duyệt đã chặn WebGL trên trang (vd: "context loss and was blocked"),
      // dừng thử ngay lập tức và chuyển sang fallback sạch lỗi.
      if (/blocked|context loss|disabled/i.test(creationErrorMsg)) {
        break;
      }
    }

    if (acquiredCanvas && acquiredContext) {
      try {
        const ext = acquiredContext.getExtension('WEBGL_debug_renderer_info');
        const param = ext
          ? ext.UNMASKED_RENDERER_WEBGL
          : acquiredContext.RENDERER;
        const gpu = String(acquiredContext.getParameter(param) ?? '');
        isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
          gpu
        );
      } catch {
        isSoftwareGl = false;
      }

      try {
        createdRenderer = new THREE.WebGLRenderer({
          canvas: acquiredCanvas,
          context: acquiredContext,
          alpha: false,
          antialias: acquiredAntialias,
          powerPreference: acquiredPowerPref,
        });
      } catch {
        createdRenderer = null;
      }
    }

    if (onDetectSoftwareGlRef.current) {
      onDetectSoftwareGlRef.current(isSoftwareGl);
    }

    if (!createdRenderer) {
      return mountFallback();
    }

    const isTouch =
      typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches;

    container.dataset.rendererMode = 'webgl-3d';
    container.dataset.graphicQuality = graphicQualityRef.current;
    container.dataset.isSoftwareGl = isSoftwareGl ? 'true' : 'false';
    container.dataset.isTouch = isTouch ? 'true' : 'false';
    const renderer = createdRenderer;
    const releaseAssets = retainBuildingAssets();
    let adaptive = new AdaptiveResolution();
    let detail: Detail = graphicQualityRef.current === 'low' ? 'far' : 'near';

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    // [VIS-3D-2026.12] Áp dụng 4 mức chất lượng đồ họa (Thấp / Trung bình / Cao), luôn tắt bóng trên Software GL
    const initialQualitySpec =
      visualCaps[graphicQualityRef.current] ??
      visualCaps.medium;
    const initialShadowsActive =
      !isSoftwareGl && initialQualitySpec.shadowEnabled;
    const initialShadowSize = initialQualitySpec.shadowMapSize || 1024;
    renderer.setPixelRatio(
      isTouch || isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio, initialQualitySpec.pixelRatioCap)
    );
    renderer.shadowMap.enabled = initialShadowsActive;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    container.dataset.graphicQuality = graphicQualityRef.current;

    const initialRect = container.getBoundingClientRect();
    const initW = Math.min(2560, Math.max(1, initialRect.width || window.innerWidth));
    const initH = Math.min(2560, Math.max(1, initialRect.height || window.innerHeight));
    renderer.setSize(initW, initH);
    renderer.domElement.dataset.testid = 'city-3d-canvas';
    renderer.domElement.style.touchAction = 'none';

    const origSetPointerCapture = renderer.domElement.setPointerCapture?.bind(
      renderer.domElement
    );
    if (origSetPointerCapture) {
      renderer.domElement.setPointerCapture = (pointerId: number) => {
        try {
          origSetPointerCapture(pointerId);
        } catch {
          // Ignore synthetic pointerId capture error
        }
      };
    }
    const origReleasePointerCapture =
      renderer.domElement.releasePointerCapture?.bind(renderer.domElement);
    if (origReleasePointerCapture) {
      renderer.domElement.releasePointerCapture = (pointerId: number) => {
        try {
          origReleasePointerCapture(pointerId);
        } catch {
          // Ignore synthetic pointerId release error
        }
      };
    }

    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    const horizonColor = new THREE.Color(0x132232);
    scene.background = horizonColor;
    const sceneFog = new THREE.FogExp2(0x132232, 0.0082);
    scene.fog = sceneFog;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRenderTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envRenderTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    let lens: MiniatureLens | null = null;
    let lensSupported = !isSoftwareGl && !isTouch && renderer.extensions.has('EXT_color_buffer_float');
    const releaseLens = () => { lens?.dispose(); lens = null; };
    const camera = new THREE.PerspectiveCamera(LENS.planningFov, initW / initH, 0.5, 280);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2.15;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 10;
    controls.maxDistance = 165;
    controls.zoomSpeed = 0.82;
    controls.rotateSpeed = 0.72;
    controls.target.set(0, 0, 2);
    controls.touches = {
      ONE: THREE.TOUCH.PAN,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    let focusLerpTarget: THREE.Vector3 | null = null;
    let isFocusLerping = false;
    const panVelocity = new THREE.Vector3();
    const panInput = new THREE.Vector3();
    const onControlsUserStart = () => {
      panVelocity.setScalar(0);
      isFocusLerping = false;
      focusLerpTarget = null;
    };
    controls.addEventListener('start', onControlsUserStart);

    const getDefaultCameraDistanceScale = (w: number, h: number) => {
      const aspect = w / Math.max(1, h);
      return 1.25 * (aspect < 1
        ? Math.min(1.62, Math.max(1.05, 1.08 / Math.max(0.45, aspect)))
        : 1.0);
    };

    const initCamScale = getDefaultCameraDistanceScale(initW, initH);
    camera.position.set(0, 36 * initCamScale, 44 * initCamScale);

    const hemiLight = new THREE.HemisphereLight(0xc5e5ff, 0x1e293b, 0.85);
    hemiLight.position.set(0, 50, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe6bf, 1.85);
    keyLight.position.set(28, 46, 24);
    keyLight.castShadow = initialShadowsActive;
    let currentShadowHalfExtent = 34;
    let currentShadowMapSize = initialShadowSize;
    keyLight.shadow.camera.left = -currentShadowHalfExtent;
    keyLight.shadow.camera.right = currentShadowHalfExtent;
    keyLight.shadow.camera.top = currentShadowHalfExtent;
    keyLight.shadow.camera.bottom = -currentShadowHalfExtent;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 140;
    keyLight.shadow.mapSize.set(initialShadowSize, initialShadowSize);
    keyLight.shadow.radius = 2.25;
    keyLight.shadow.bias = -0.00028;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rimLight.position.set(-30, 25, -28);
    scene.add(rimLight);

    // Streetlight PointLight Pool (tối đa 6 THREE.PointLight tự động gán vào 6 cột đèn đường gần tâm nhìn camera nhất)
    const streetlightPool: THREE.PointLight[] = [];
    for (let i = 0; i < STREETLIGHT_POOL_SIZE; i++) {
      const pl = new THREE.PointLight(0xffbe55, 0, 9.5, 1.8);
      pl.castShadow = false;
      pl.visible = false;
      scene.add(pl);
      streetlightPool.push(pl);
    }
    let streetlightAnchors: StreetlightWorldAnchor[] = [];

    const bumpTex = getMicroBumpTexture(maxAnisotropy);
    const outerTerrain = new THREE.Mesh(
      new THREE.CylinderGeometry(120, 125, 1.2, 32),
      new THREE.MeshStandardMaterial({
        color: 0x1b3326,
        roughness: 0.92,
        metalness: 0.02,
        bumpMap: bumpTex,
        bumpScale: 0.04,
      })
    );
    outerTerrain.position.set(0, -0.75, 0);
    outerTerrain.receiveShadow = true;
    scene.add(outerTerrain);

    const hillGeo = new THREE.ConeGeometry(7, 11, 7);
    const hillMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a2f,
      roughness: 0.88,
      metalness: 0.05,
    });
    const hillPositions = [
      [-46, -42, 1.2],
      [-34, -48, 0.9],
      [42, -45, 1.3],
      [52, -32, 0.85],
      [-50, 28, 1.1],
    ];
    hillPositions.forEach(([hx, hz, hs]) => {
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.scale.set(hs, hs * 0.9, hs);
      hill.position.set(hx, 4.2, hz);
      scene.add(hill);
    });

    // Cây xanh tán tròn nhiều tầng ngoại vi sử dụng InstancedMesh shared geometry
    const treeCount = 76;
    const treeTrunkGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.85, 7);
    const treeTrunkMat = new THREE.MeshStandardMaterial({
      color: 0x5c4033,
      roughness: 0.88,
      metalness: 0.04,
    });
    const instancedTrunks = new THREE.InstancedMesh(
      treeTrunkGeo,
      treeTrunkMat,
      treeCount
    );

    const treeCrownGeo = new THREE.DodecahedronGeometry(0.95, 1);
    const treeCrownMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.78,
      metalness: 0.05,
    });
    const instancedTrees = new THREE.InstancedMesh(
      treeCrownGeo,
      treeCrownMat,
      treeCount
    );
    const instancedUpperCrowns = new THREE.InstancedMesh(
      treeCrownGeo,
      treeCrownMat,
      treeCount
    );

    const halfBoard = (GRID_SIZE * TILE_WORLD_SIZE) / 2;
    for (let i = 0; i < treeCount; i++) {
      const angle = (i / treeCount) * Math.PI * 2;
      const radius = halfBoard + 4.5 + (i % 5) * 2.4;
      const tx = Math.cos(angle) * radius;
      const tz = Math.sin(angle) * radius;
      const scale = 0.85 + (i % 4) * 0.12;

      _scratchQuat.setFromAxisAngle(
        new THREE.Vector3(0, 1, 0),
        (i * 1.7) % Math.PI
      );

      // Thân cây
      _scratchVec3.set(tx, 0.42 * scale, tz);
      _scratchScale.set(scale, scale, scale);
      _scratchMat4.compose(_scratchVec3, _scratchQuat, _scratchScale);
      instancedTrunks.setMatrixAt(i, _scratchMat4);

      // Tán tròn tầng dưới
      _scratchVec3.set(tx, 1.05 * scale, tz);
      _scratchScale.set(scale * 1.15, scale * 0.82, scale * 1.15);
      _scratchMat4.compose(_scratchVec3, _scratchQuat, _scratchScale);
      instancedTrees.setMatrixAt(i, _scratchMat4);

      // Tán tròn tầng trên
      _scratchVec3.set(tx, 1.62 * scale, tz);
      _scratchScale.set(scale * 0.78, scale * 0.72, scale * 0.78);
      _scratchMat4.compose(_scratchVec3, _scratchQuat, _scratchScale);
      instancedUpperCrowns.setMatrixAt(i, _scratchMat4);

      _scratchColor.setHSL(0.36 + (i % 3) * 0.02, 0.62, 0.34 + (i % 4) * 0.04);
      instancedTrees.setColorAt(i, _scratchColor);
      _scratchColor.setHSL(0.35 + (i % 3) * 0.02, 0.68, 0.4 + (i % 3) * 0.04);
      instancedUpperCrowns.setColorAt(i, _scratchColor);
    }
    instancedTrunks.instanceMatrix.needsUpdate = true;
    instancedTrees.instanceMatrix.needsUpdate = true;
    instancedUpperCrowns.instanceMatrix.needsUpdate = true;
    if (instancedTrees.instanceColor) instancedTrees.instanceColor.needsUpdate = true;
    if (instancedUpperCrowns.instanceColor) {
      instancedUpperCrowns.instanceColor.needsUpdate = true;
    }
    instancedTrunks.computeBoundingSphere();
    instancedTrees.computeBoundingSphere();
    instancedUpperCrowns.computeBoundingSphere();
    scene.add(instancedTrunks);
    scene.add(instancedTrees);
    scene.add(instancedUpperCrowns);

    // Đường lưới Grid 18x18 (làm mờ opacity ~0.1 khi đang ở chế độ inspect)
    const gridVertices: number[] = [];
    for (let i = 0; i <= GRID_SIZE; i++) {
      const coord = i * TILE_WORLD_SIZE - halfBoard;
      gridVertices.push(-halfBoard, 0.025, coord, halfBoard, 0.025, coord);
      gridVertices.push(coord, 0.025, -halfBoard, coord, 0.025, halfBoard);
    }
    const gridLinesGeo = new THREE.BufferGeometry();
    gridLinesGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(gridVertices, 3)
    );
    const gridLinesMat = new THREE.LineBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: stateRef.current.selectedTool === 'inspect' ? 0.1 : 0.28,
      depthWrite: false,
    });
    const gridLinesMesh = new THREE.LineSegments(gridLinesGeo, gridLinesMat);
    scene.add(gridLinesMesh);

    // Hàm dựng BufferGeometry mặt nước khớp CHÍNH XÁC trên các ô có tile.type === 'river_water'
    // (Không bao giờ dùng mặt phẳng lớn phủ tràn qua các ô đất ven sông)
    const buildRiverWaterBufferGeometry = (
      grid: TileData[][]
    ): THREE.BufferGeometry => {
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      let vertOffset = 0;
      const halfTile = TILE_WORLD_SIZE / 2;

      for (let z = 0; z < GRID_SIZE; z++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const cell = grid[z]?.[x];
          if (!cell || (cell.type !== 'river_water' && cell.elevation !== -1)) {
            continue;
          }
          const wx = x * TILE_WORLD_SIZE - halfBoard + halfTile;
          const wz = z * TILE_WORLD_SIZE - halfBoard + halfTile;
          // Do reflectiveWater xoay rotation.x = -Math.PI / 2, trục Y cục bộ tương ứng với -Z thế giới
          const x0 = wx - halfTile;
          const x1 = wx + halfTile;
          const y0 = -wz - halfTile;
          const y1 = -wz + halfTile;

          positions.push(
            x0,
            y0,
            0,
            x1,
            y0,
            0,
            x1,
            y1,
            0,
            x0,
            y1,
            0
          );
          normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
          uvs.push(x, z, x + 1, z, x + 1, z + 1, x, z + 1);
          indices.push(
            vertOffset,
            vertOffset + 1,
            vertOffset + 2,
            vertOffset,
            vertOffset + 2,
            vertOffset + 3
          );
          vertOffset += 4;
        }
      }

      if (positions.length === 0) {
        positions.push(0, 0, 0, 0.01, 0, 0, 0.01, 0.01, 0);
        normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
        uvs.push(0, 0, 1, 0, 1, 1);
        indices.push(0, 1, 2);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(positions, 3)
      );
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeBoundingSphere();
      return geo;
    };

    // Mặt nước Sông PBR phản chiếu 1-pass (dùng normalMap gợn sóng động + IBL RoomEnvironment)
    // Không dùng multi-pass Water reflection FBO để tránh nhân đôi draw-calls gây quá tải GPU / context loss.
    // Giữ cao độ mặt nước bình thường ở y = -0.26 (thấp hơn mặt trên lowland_marsh y = -0.06 đúng 0.20 đơn vị >= 0.15)
    // và chỉ dâng lên khi season === 'high_tide'.
    const waterNormalTex = getWaterNormalTexture(maxAnisotropy);
    waterNormalTex.repeat.set(1.5, 1.5);
    const initialWaterGeo = buildRiverWaterBufferGeometry(stateRef.current.grid);
    const waterShaderUniforms = {
      uWaterTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
      uFresnelEnabled: { value: initialQualitySpec.enableWaterFresnel ? 1.0 : 0.0 },
      uNightFactor: { value: 0.0 },
    };
    const reflectiveWaterMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x034569,
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.34,
      normalMap: waterNormalTex,
      normalScale: new THREE.Vector2(0.95, 0.95),
      envMapIntensity: 1.25,
    });
    reflectiveWaterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = waterShaderUniforms.uWaterTime;
      shader.uniforms.uSunDir = waterShaderUniforms.uSunDir;
      shader.uniforms.uFresnelEnabled = waterShaderUniforms.uFresnelEnabled;
      shader.uniforms.uNightFactor = waterShaderUniforms.uNightFactor;
      shader.fragmentShader =
        `uniform float uWaterTime;\nuniform vec3 uSunDir;\nuniform float uFresnelEnabled;\nuniform float uNightFactor;\n` +
        shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `if (uFresnelEnabled > 0.5) {
          vec3 wViewDir = normalize(vViewPosition);
          vec3 wNormal = normalize(normal);
          float wNdotV = clamp(dot(wNormal, wViewDir), 0.0, 1.0);
          float wFresnel = pow(1.0 - wNdotV, 3.2);
          float wRipple = 0.5 + 0.5 * sin(gl_FragCoord.x * 0.075 + uWaterTime * 2.1 + cos(gl_FragCoord.y * 0.06 - uWaterTime * 1.6));
          vec3 wSkyTint = mix(vec3(0.56, 0.84, 0.99), vec3(0.10, 0.18, 0.32), uNightFactor);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, wSkyTint, wFresnel * 0.42);
          vec3 wLightView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          vec3 wHalf = normalize(wLightView + wViewDir);
          float wSpec = pow(max(dot(wNormal, wHalf), 0.0), 48.0) * (0.65 + 0.35 * wRipple);
          vec3 wGlintCol = mix(vec3(1.0, 0.96, 0.84), vec3(0.62, 0.76, 0.96), uNightFactor);
          gl_FragColor.rgb += wGlintCol * wSpec * mix(0.62, 0.22, uNightFactor);
        }
        #include <dithering_fragment>`
      );
    };
    const reflectiveWater = new THREE.Mesh(initialWaterGeo, reflectiveWaterMat);
    reflectiveWater.rotation.x = -Math.PI / 2;
    reflectiveWater.position.y =
      stateRef.current.season === 'high_tide' ? -0.055 : -0.135;
    reflectiveWater.receiveShadow = !isTouch && !isSoftwareGl;
    reflectiveWater.visible = true;
    scene.add(reflectiveWater);

    // 18x18 Interactive Grid Tiles
    const tileProxies: THREE.Mesh[] = [];
    const tileBaseMeshes: THREE.Mesh[][] = [];
    const floodWaterMeshes: THREE.Mesh[][] = [];
    const reservedMarkerGroups: THREE.Group[][] = [];
    const auctionBadgeSprites: (THREE.Sprite | null)[][] = [];
    const tileGeo = new THREE.BoxGeometry(
      TILE_WORLD_SIZE - 0.06,
      0.35,
      TILE_WORLD_SIZE - 0.06
    );
    const floodGeo = new THREE.PlaneGeometry(
      TILE_WORLD_SIZE - 0.04,
      TILE_WORLD_SIZE - 0.04
    );
    floodGeo.rotateX(-Math.PI / 2);
    const floodMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      roughness: 0.12,
      metalness: 0.75,
      transparent: true,
      opacity: 0.68,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const floodBeaconGroups: THREE.Group[][] = [];
    interface ActiveFloodBeacon {
      droplet: THREE.Group;
      baseY: number;
      phase: number;
    }
    const floodBeaconEntries: (ActiveFloodBeacon | null)[][] = [];
    let activeFloodBeacons: ActiveFloodBeacon[] = [];

    // Item 4: Giọt nước 3D màu xanh #0EA5E9 với viền trắng phát sáng,
    // thay thế khung ring + khối octahedron cũ. Kích thước phóng 1.45x.
    const floodDropletSphereGeo = new THREE.SphereGeometry(0.34, 18, 14);
    const floodDropletConeGeo = new THREE.ConeGeometry(0.34, 0.7, 18);
    const floodDropletBodyMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.4,
      roughness: 0.16,
      metalness: 0.22,
      transparent: true,
      opacity: 0.92,
    });
    const floodDropletOutlineMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const createFloodDropletGroup = () => {
      const g = new THREE.Group();
      // Viền trắng phát sáng (lớp vỏ BackSide lớn hơn một chút)
      const sphereOutline = new THREE.Mesh(
        floodDropletSphereGeo,
        floodDropletOutlineMat
      );
      sphereOutline.scale.set(1.13, 1.02, 1.13);
      g.add(sphereOutline);
      const coneOutline = new THREE.Mesh(
        floodDropletConeGeo,
        floodDropletOutlineMat
      );
      coneOutline.position.y = 0.42;
      coneOutline.scale.set(1.13, 1.06, 1.13);
      g.add(coneOutline);
      // Thân giọt nước xanh
      const sphereBody = new THREE.Mesh(
        floodDropletSphereGeo,
        floodDropletBodyMat
      );
      sphereBody.scale.set(1, 0.92, 1);
      g.add(sphereBody);
      const coneBody = new THREE.Mesh(floodDropletConeGeo, floodDropletBodyMat);
      coneBody.position.y = 0.42;
      g.add(coneBody);
      g.scale.setScalar(1.45);
      return g;
    };

    // Khung viền & cọc mốc màu xanh ngọc (0x06b6d4) cho Quỹ Đất Công và hổ phách (0xf59e0b) khi đang Đấu giá
    const reservedBorderGeo = new THREE.RingGeometry(
      TILE_WORLD_SIZE * 0.42,
      TILE_WORLD_SIZE * 0.48,
      4
    );
    reservedBorderGeo.rotateX(-Math.PI / 2);
    reservedBorderGeo.rotateY(Math.PI / 4);
    const reservedPostGeo = new THREE.BoxGeometry(0.11, 0.34, 0.11);
    const reservedCyanMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      roughness: 0.45,
      metalness: 0.15,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
    });
    const reservedAmberMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.38,
      roughness: 0.35,
      metalness: 0.2,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });

    const createAuctionCountdownTexture = (
      remainingDays: number,
      totalDays: number
    ): THREE.CanvasTexture => {
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 88;
      const ctx2d = canvas.getContext('2d');
      if (ctx2d) {
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
        ctx2d.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx2d.strokeStyle = '#f59e0b';
        ctx2d.lineWidth = 4;
        ctx2d.beginPath();
        ctx2d.roundRect(6, 6, canvas.width - 12, canvas.height - 12, 16);
        ctx2d.fill();
        ctx2d.stroke();

        ctx2d.fillStyle = '#fde68a';
        ctx2d.font = 'bold 24px Inter, system-ui, sans-serif';
        ctx2d.textAlign = 'center';
        ctx2d.textBaseline = 'middle';
        ctx2d.fillText(
          `🏛 ĐẤU GIÁ · ${remainingDays}/${totalDays}N`,
          canvas.width / 2,
          33
        );

        const barX = 24;
        const barY = 55;
        const barW = canvas.width - 48;
        const barH = 14;
        ctx2d.fillStyle = '#1e293b';
        ctx2d.beginPath();
        ctx2d.roundRect(barX, barY, barW, barH, 7);
        ctx2d.fill();

        const ratio = Math.max(
          0.08,
          Math.min(1, (totalDays - remainingDays) / Math.max(1, totalDays))
        );
        const grad = ctx2d.createLinearGradient(barX, 0, barX + barW, 0);
        grad.addColorStop(0, '#f59e0b');
        grad.addColorStop(1, '#10b981');
        ctx2d.fillStyle = grad;
        ctx2d.beginPath();
        ctx2d.roundRect(barX, barY, Math.max(12, barW * ratio), barH, 7);
        ctx2d.fill();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    const structuresGroup = new THREE.Group();
    scene.add(structuresGroup);

    // [VIS-TRAFFIC-PED-2026.14B] Hệ thống phương tiện & người đi bộ 3D InstancedMesh (zero-GC)
    const instancedTraffic = new InstancedTrafficSystem();
    scene.add(instancedTraffic.group);
    const instancedPedestrians = new InstancedPedestrianSystem();
    scene.add(instancedPedestrians.group);
    let currentRoadWetness = stateRef.current.season === 'monsoon' ? 1.0 : stateRef.current.season === 'high_tide' ? 0.35 : 0.0;
    updateRoadWeatherWetness(currentRoadWetness);

    const waterShipGroup = new THREE.Group();
    scene.add(waterShipGroup);
    let waterShips: ActiveWaterShip[] = [];
    let floodedWorldPositions: { x: number; z: number }[] = [];

    // Dùng chung 8 Material nền cho toàn bộ 324 ô đất (giảm từ 324 xuống 8 material, chống tràn shader/VRAM)
    const sharedTileMaterials = {
      river: new THREE.MeshStandardMaterial({
        color: 0x0369a1,
        emissive: 0x034569,
        emissiveIntensity: 0.2,
        roughness: 0.15,
        metalness: 0.72,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      marsh: new THREE.MeshStandardMaterial({
        color: 0x274e37,
        roughness: 0.88,
        metalness: 0.05,
        bumpMap: bumpTex,
        bumpScale: 0.02,
      }),
      landElev1: new THREE.MeshStandardMaterial({
        color: 0x2f4f38,
        roughness: 0.85,
        metalness: 0.05,
        bumpMap: bumpTex,
        bumpScale: 0.02,
      }),
      landElev2: new THREE.MeshStandardMaterial({
        color: 0x3b593f,
        roughness: 0.85,
        metalness: 0.05,
        bumpMap: bumpTex,
        bumpScale: 0.02,
      }),
      heatGray: new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatGreen: new THREE.MeshStandardMaterial({
        color: 0x10b981,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatAmber: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatOrange: new THREE.MeshStandardMaterial({
        color: 0xea580c,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatRed: new THREE.MeshStandardMaterial({
        color: 0xef4444,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatTeal: new THREE.MeshStandardMaterial({
        color: 0x0d9488,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatBlue: new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatBrightGreen: new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatYellow: new THREE.MeshStandardMaterial({
        color: 0xeab308,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatBrightOrange: new THREE.MeshStandardMaterial({
        color: 0xf97316,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatCyan: new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
      heatSky: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.015,
      }),
    };

    const heatmapMaterialByHex: Record<number, THREE.MeshStandardMaterial> = {
      0x64748b: sharedTileMaterials.heatGray,
      0x10b981: sharedTileMaterials.heatGreen,
      0xf59e0b: sharedTileMaterials.heatAmber,
      0xea580c: sharedTileMaterials.heatOrange,
      0x0d9488: sharedTileMaterials.heatTeal,
      0x22c55e: sharedTileMaterials.heatBrightGreen,
      0xeab308: sharedTileMaterials.heatYellow,
      0xf97316: sharedTileMaterials.heatBrightOrange,
      0xef4444: sharedTileMaterials.heatRed,
      0x06b6d4: sharedTileMaterials.heatCyan,
      0x1d4ed8: sharedTileMaterials.heatBlue,
      0x38bdf8: sharedTileMaterials.heatSky,
    };

    for (let z = 0; z < GRID_SIZE; z++) {
      tileBaseMeshes[z] = [];
      floodWaterMeshes[z] = [];
      floodBeaconGroups[z] = [];
      floodBeaconEntries[z] = [];
      reservedMarkerGroups[z] = [];
      auctionBadgeSprites[z] = [];
      for (let x = 0; x < GRID_SIZE; x++) {
        auctionBadgeSprites[z][x] = null;
        const wx = x * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const wz = z * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;

        const baseMesh = new THREE.Mesh(tileGeo, sharedTileMaterials.landElev1);
        baseMesh.position.set(wx, -0.175, wz);
        baseMesh.receiveShadow = true;
        baseMesh.userData = { gridX: x, gridZ: z };
        boardGroup.add(baseMesh);
        tileProxies.push(baseMesh);
        tileBaseMeshes[z][x] = baseMesh;

        const floodMesh = new THREE.Mesh(floodGeo, floodMat);
        floodMesh.position.set(wx, 0.16, wz);
        floodMesh.visible = false;
        boardGroup.add(floodMesh);
        floodWaterMeshes[z][x] = floodMesh;

        // GV09/Item 4: Đèn hiệu ngập nổi — giọt nước 3D xanh #0EA5E9 viền trắng
        const fBeaconGroup = new THREE.Group();
        const fDroplet = createFloodDropletGroup();
        fBeaconGroup.add(fDroplet);
        fBeaconGroup.position.set(wx, 0, wz);
        fBeaconGroup.visible = false;
        fBeaconGroup.userData = { droplet: fDroplet };
        boardGroup.add(fBeaconGroup);
        floodBeaconGroups[z][x] = fBeaconGroup;
        floodBeaconEntries[z][x] = null;

        const markerGroup = new THREE.Group();
        const borderMesh = new THREE.Mesh(reservedBorderGeo, reservedCyanMat);
        borderMesh.position.y = 0.02;
        markerGroup.add(borderMesh);
        const cornerOffset = TILE_WORLD_SIZE * 0.42;
        const corners = [
          [-cornerOffset, -cornerOffset],
          [cornerOffset, -cornerOffset],
          [-cornerOffset, cornerOffset],
          [cornerOffset, cornerOffset],
        ];
        for (const [cx, cz] of corners) {
          const post = new THREE.Mesh(reservedPostGeo, reservedCyanMat);
          post.position.set(cx, 0.17, cz);
          markerGroup.add(post);
        }
        markerGroup.position.set(wx, 0, wz);
        markerGroup.visible = false;
        boardGroup.add(markerGroup);
        reservedMarkerGroups[z][x] = markerGroup;
      }
    }

    syncQualityRef.current = (q: GraphicQuality) => {
      container.dataset.graphicQuality = q;
      adaptive = new AdaptiveResolution();
      detail = chooseDetail(detail, camera.position.distanceTo(controls.target), q==='low');
      const spec = visualCaps[q] ?? visualCaps.medium;
      renderer.setPixelRatio(
        isTouch || isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio, spec.pixelRatioCap)
      );
      reflectiveWater.visible = true;
      waterShaderUniforms.uFresnelEnabled.value = spec.enableWaterFresnel
        ? 1.0
        : 0.0;
      scene.fog = q === 'low' ? null : sceneFog;
      const enableShadows = !isSoftwareGl && spec.shadowEnabled;
      renderer.shadowMap.enabled = enableShadows;
      keyLight.castShadow = enableShadows;
      if (!enableShadows && keyLight.shadow.map) {
        keyLight.shadow.map.dispose();
        keyLight.shadow.map = null;
      }
      if (enableShadows && spec.shadowMapSize > 0 && spec.shadowMapSize !== currentShadowMapSize) {
        currentShadowMapSize = spec.shadowMapSize;
        keyLight.shadow.mapSize.set(spec.shadowMapSize, spec.shadowMapSize);
        if (keyLight.shadow.map) {
          keyLight.shadow.map.dispose();
          keyLight.shadow.map = null;
        }
        keyLight.shadow.needsUpdate = true;
      }
      renderer.shadowMap.needsUpdate = true;
      if (sceneRebuildRef.current) {
        sceneRebuildRef.current(stateRef.current.grid, stateRef.current.season);
      }
    };

    const reticleGeo = new THREE.RingGeometry(
      TILE_WORLD_SIZE * 0.44,
      TILE_WORLD_SIZE * 0.5,
      4
    );
    reticleGeo.rotateX(-Math.PI / 2);
    reticleGeo.rotateY(Math.PI / 4);

    const hoverReticle = new THREE.Mesh(
      reticleGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    hoverReticle.position.y = 0.05;
    hoverReticle.visible = false;
    scene.add(hoverReticle);

    const selectedReticle = new THREE.Mesh(
      reticleGeo,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    selectedReticle.position.y = 0.06;
    scene.add(selectedReticle);

    const roadSnapPreviewGroup = new THREE.Group();
    roadSnapPreviewGroup.visible = false;
    scene.add(roadSnapPreviewGroup);

    // Pooled InstancedMesh (max 7 ô) tô sáng vùng phủ sóng cống 1+6 ô (MDP-01)
    const culvertCovGeo = new THREE.PlaneGeometry(
      TILE_WORLD_SIZE * 0.92,
      TILE_WORLD_SIZE * 0.92
    );
    culvertCovGeo.rotateX(-Math.PI / 2);
    const culvertCovMat = new THREE.MeshBasicMaterial({
      color: 0x14b8a6,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const culvertCovMesh = new THREE.InstancedMesh(culvertCovGeo, culvertCovMat, 7);
    culvertCovMesh.count = 0;
    culvertCovMesh.visible = false;
    culvertCovMesh.frustumCulled = false;
    culvertCovMesh.renderOrder = 8;
    scene.add(culvertCovMesh);

    const _identityQuat = new THREE.Quaternion();
    const updateCulvertCoverageHighlight = (
      hoverTile: { x: number; z: number } | null
    ) => {
      const st = stateRef.current;
      if (st.mode !== 'playing') {
        culvertCovMesh.count = 0;
        culvertCovMesh.visible = false;
        container.dataset.culvertCoverageCount = '0';
        return;
      }

      let targetTiles: { x: number; z: number }[] = [];
      const hTile = hoverTile ? st.grid[hoverTile.z]?.[hoverTile.x] : null;
      const selTile = st.selectedTile
        ? st.grid[st.selectedTile.z]?.[st.selectedTile.x]
        : null;

      if (hoverTile && hTile?.hasDrainage) {
        targetTiles = getCulvertCoveredTiles(
          st.grid,
          hoverTile.x,
          hoverTile.z,
          !hTile.isDrainageUpgraded
        );
      } else if (hoverTile && st.selectedTool === 'sub_drainage' && hTile && hTile.type !== 'river_water') {
        targetTiles = [{ x: hoverTile.x, z: hoverTile.z }];
      } else if (st.selectedTile && selTile?.hasDrainage) {
        targetTiles = getCulvertCoveredTiles(
          st.grid,
          st.selectedTile.x,
          st.selectedTile.z,
          !selTile.isDrainageUpgraded
        );
      }

      const count = Math.min(7, targetTiles.length);
      if (count === 0) {
        culvertCovMesh.count = 0;
        culvertCovMesh.visible = false;
        container.dataset.culvertCoverageCount = '0';
        return;
      }

      for (let i = 0; i < count; i++) {
        const pt = targetTiles[i];
        const baseMesh = tileBaseMeshes[pt.z]?.[pt.x];
        const y = baseMesh ? baseMesh.position.y + 0.21 : 0.035;
        const wx = pt.x * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const wz = pt.z * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        _scratchVec3.set(wx, y, wz);
        _scratchScale.set(1, 1, 1);
        _scratchMat4.compose(_scratchVec3, _identityQuat, _scratchScale);
        culvertCovMesh.setMatrixAt(i, _scratchMat4);
      }
      culvertCovMesh.count = count;
      culvertCovMesh.instanceMatrix.needsUpdate = true;
      culvertCovMesh.visible = true;
      container.dataset.culvertCoverageCount = String(count);
    };

    // Nhóm đường cung ánh sáng luồng cung ứng nguyên liệu (bán kính 5 ô cho Chợ, Xưởng Thực Phẩm, FDI)
    const supplyArcGroup = new THREE.Group();
    scene.add(supplyArcGroup);
    const supplyPulseGeo = new THREE.SphereGeometry(0.15, 10, 8);
    const supplySourceRingGeo = new THREE.RingGeometry(0.45, 0.64, 18);
    supplySourceRingGeo.rotateX(-Math.PI / 2);
    let activeSupplyArcs: ActiveSupplyArc[] = [];
    let supplyArcAnimClock = 0;

    const clearSupplyArcGroup = () => {
      while (supplyArcGroup.children.length > 0) {
        const child = supplyArcGroup.children[0];
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (
              obj.geometry &&
              obj.geometry !== supplyPulseGeo &&
              obj.geometry !== supplySourceRingGeo
            ) {
              obj.geometry.dispose();
            }
            if (Array.isArray(obj.material)) {
              obj.material.forEach((m) => m.dispose());
            } else if (obj.material) {
              obj.material.dispose();
            }
          } else if (obj instanceof THREE.Sprite) {
            const smat = obj.material as THREE.SpriteMaterial;
            if (smat.map) smat.map.dispose();
            smat.dispose();
          }
        });
        supplyArcGroup.remove(child);
      }
      activeSupplyArcs = [];
    };

    // Item 1: Nhãn 3D [đã giao / nhu cầu] nổi phía trên đỉnh cung cung ứng.
    const createSupplyLabelSprite = (text: string, colorHex: number) => {
      const canvas = document.createElement('canvas');
      const cssW = 256;
      const cssH = 80;
      const dpr = 2;
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(dpr, dpr);
        const colorStr = `#${colorHex.toString(16).padStart(6, '0')}`;
        const r = 22;
        ctx.beginPath();
        ctx.moveTo(r, 4);
        ctx.lineTo(cssW - r, 4);
        ctx.quadraticCurveTo(cssW - 4, 4, cssW - 4, r);
        ctx.lineTo(cssW - 4, cssH - 4 - r);
        ctx.quadraticCurveTo(cssW - 4, cssH - 4, cssW - 4 - r, cssH - 4);
        ctx.lineTo(r, cssH - 4);
        ctx.quadraticCurveTo(4, cssH - 4, 4, cssH - 4 - r);
        ctx.lineTo(4, r);
        ctx.quadraticCurveTo(4, 4, r, 4);
        ctx.closePath();
        ctx.fillStyle = 'rgba(6, 12, 20, 0.84)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = colorStr;
        ctx.stroke();
        ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = colorStr;
        ctx.fillText(text, cssW / 2, cssH / 2);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.anisotropy = maxAnisotropy;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(2.4, 0.75, 1);
      sprite.renderOrder = 20;
      return sprite;
    };

    const rebuildSupplyChainArcs = (
      grid: TileData[][],
      selectedTile: { x: number; z: number } | null
    ) => {
      updateCulvertCoverageHighlight(lastHoveredGridTile);
      clearSupplyArcGroup();
      if (!selectedTile) {
        container.dataset.supplyArcCount = '0';
        return;
      }

      const links = findSupplyChainLinks(
        grid,
        selectedTile.x,
        selectedTile.z,
        SUPPLY_CHAIN_RADIUS
      );
      container.dataset.supplyArcCount = String(links.length);

      for (let i = 0; i < links.length; i++) {
        const link = links[i];
        const fromWx =
          link.fromX * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const fromWz =
          link.fromZ * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const toWx =
          link.toX * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const toWz =
          link.toZ * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;

        const arcPeakY = 2.5 + Math.min(3.4, link.manhattanDistance * 0.52);
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(fromWx, 1.05, fromWz),
          new THREE.Vector3((fromWx + toWx) * 0.5, arcPeakY, (fromWz + toWz) * 0.5),
          new THREE.Vector3(toWx, 1.35, toWz)
        );

        const tubeGeo = new THREE.TubeGeometry(curve, 22, 0.052, 6, false);
        const tubeMat = new THREE.MeshBasicMaterial({
          color: link.colorHex,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.renderOrder = 12;
        supplyArcGroup.add(tubeMesh);

        // Vòng sáng định vị nguồn cung nguyên liệu
        const ringMat = new THREE.MeshBasicMaterial({
          color: link.colorHex,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ringMesh = new THREE.Mesh(supplySourceRingGeo, ringMat);
        ringMesh.position.set(fromWx, 0.24, fromWz);
        supplyArcGroup.add(ringMesh);

        // Item 1: nhãn [đã giao / nhu cầu] với màu xanh ≥90%, vàng 50–89%, đỏ <50%.
        const labelColorHex =
          link.fulfillmentRatio >= 0.9
            ? 0x22c55e
            : link.fulfillmentRatio >= 0.5
            ? 0xf59e0b
            : 0xef4444;
        const labelSprite = createSupplyLabelSprite(
          `${link.deliveredUnits}/${link.demandUnits}`,
          labelColorHex
        );
        const labelAnchor = curve.getPoint(0.5);
        labelSprite.position.set(
          labelAnchor.x,
          labelAnchor.y + 0.45,
          labelAnchor.z
        );
        supplyArcGroup.add(labelSprite);

        // 2 hạt ánh sáng chạy dọc đường cung thể hiện dòng chảy hàng hóa từ nguồn -> đích
        const beads: THREE.Mesh[] = [];
        for (let b = 0; b < 2; b++) {
          const beadMat = new THREE.MeshBasicMaterial({
            color: link.colorHex,
            transparent: true,
            opacity: 0.95,
            depthWrite: false,
          });
          const bead = new THREE.Mesh(supplyPulseGeo, beadMat);
          bead.renderOrder = 13;
          const initT = ((i * 0.17 + b * 0.5) % 1 + 1) % 1;
          curve.getPoint(initT, bead.position);
          supplyArcGroup.add(bead);
          beads.push(bead);
        }

        activeSupplyArcs.push({
          curve,
          beads,
          phaseOffset: i * 0.17,
          speed: 0.42 + (i % 3) * 0.06,
        });
      }

      // RI01: Vẽ đường cong liên kết ĐHQG - Viện Nghiên Cứu (Màu xanh lá 0x22c55e)
      if (selectedTile) {
        const sel = grid[selectedTile.z]?.[selectedTile.x];
        if (sel?.type === 'research_institute' || sel?.type === 'national_university') {
          const resLinks = findResearchUniversityLinks(grid);
          const relevant = resLinks.filter(
            (l) =>
              (l.fromX === selectedTile.x && l.fromZ === selectedTile.z) ||
              (l.toX === selectedTile.x && l.toZ === selectedTile.z)
          );
          for (let r = 0; r < relevant.length; r++) {
            const rl = relevant[r];
            const fromWx = rl.fromX * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
            const fromWz = rl.fromZ * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
            const toWx = rl.toX * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
            const toWz = rl.toZ * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
            const dist = Math.hypot(rl.fromX - rl.toX, rl.fromZ - rl.toZ);
            const arcPeakY = 3.0 + Math.min(3.6, dist * 0.65);
            const curve = new THREE.QuadraticBezierCurve3(
              new THREE.Vector3(fromWx, 1.25, fromWz),
              new THREE.Vector3((fromWx + toWx) * 0.5, arcPeakY, (fromWz + toWz) * 0.5),
              new THREE.Vector3(toWx, 1.25, toWz)
            );
            const tubeGeo = new THREE.TubeGeometry(curve, 24, 0.065, 6, false);
            const tubeMat = new THREE.MeshBasicMaterial({
              color: rl.isSubsidized ? 0x10b981 : 0x22c55e,
              transparent: true,
              opacity: 0.85,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            });
            const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
            tubeMesh.renderOrder = 14;
            supplyArcGroup.add(tubeMesh);

            const beads: THREE.Mesh[] = [];
            for (let b = 0; b < 2; b++) {
              const beadMat = new THREE.MeshBasicMaterial({
                color: 0xa7f3d0,
                transparent: true,
                opacity: 0.95,
                depthWrite: false,
              });
              const bead = new THREE.Mesh(supplyPulseGeo, beadMat);
              bead.renderOrder = 15;
              const initT = ((r * 0.25 + b * 0.5) % 1 + 1) % 1;
              curve.getPoint(initT, bead.position);
              supplyArcGroup.add(bead);
              beads.push(bead);
            }

            activeSupplyArcs.push({
              curve,
              beads,
              phaseOffset: r * 0.25,
              speed: 0.5,
            });
          }
        }
      }
    };

    syncSupplyArcsRef.current = rebuildSupplyChainArcs;

    const buildingLocatorPin = createBuildingLocatorPin();
    buildingLocatorPin.group.visible = false;
    scene.add(buildingLocatorPin.group);
    let locatorPinBaseY = 2.0;

    const syncBuildingFocusTarget = (
      coords: { x: number; z: number } | null,
      startCameraLerp = true
    ) => {
      if (!coords) {
        buildingLocatorPin.group.visible = false;
        isFocusLerping = false;
        focusLerpTarget = null;
        container.dataset.focusedBuilding = 'none';
        return;
      }

      const tileKey = `${coords.x},${coords.z}`;
      const structGroup = tileStructGroupMap.get(tileKey);
      const fallbackWx =
        coords.x * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
      const fallbackWz =
        coords.z * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;

      let centerX = fallbackWx;
      let centerZ = fallbackWz;
      let buildingTop = 0.6;

      if (structGroup && structGroup.children.length > 0) {
        structGroup.updateMatrixWorld(true);
        _scratchStructBox.setFromObject(structGroup);
        if (!_scratchStructBox.isEmpty()) {
          centerX = (_scratchStructBox.min.x + _scratchStructBox.max.x) * 0.5;
          centerZ = (_scratchStructBox.min.z + _scratchStructBox.max.z) * 0.5;
          buildingTop = Math.max(buildingTop, _scratchStructBox.max.y);
        }
      }

      locatorPinBaseY = buildingTop + 1.1;
      buildingLocatorPin.group.position.set(centerX, locatorPinBaseY, centerZ);
      buildingLocatorPin.group.visible = true;
      container.dataset.focusedBuilding = tileKey;

      if (startCameraLerp) {
        if (!focusLerpTarget) {
          focusLerpTarget = new THREE.Vector3(centerX, 0, centerZ);
        } else {
          focusLerpTarget.set(centerX, 0, centerZ);
        }
        isFocusLerping = true;
      }
    };
    syncFocusRef.current = syncBuildingFocusTarget;

    let previewMesh: THREE.Group | null = null;
    let previewToolId: TileType | ToolId | null = null;
    let previewIsValid = false;
    let previewIsColliding = false;
    let previewStatusLevel: 'optimal' | 'warning' | 'blocked' = 'optimal';
    const gridIntersectionPoint = new THREE.Vector3();
    let lastHoveredGridTile: { x: number; z: number } | null = null;

    // Item 3: Pill nổi hiển thị PlacementStatusResult.reason phía trên silhouette 3 màu.
    // Chỉ cập nhật nội dung/màu khi con trỏ chuyển sang ô (gridX, gridZ) khác.
    let lastPlacementPillKey: string | null = null;
    const hidePlacementPill = () => {
      const el = placementPillRef.current;
      if (el) el.style.display = 'none';
      lastPlacementPillKey = null;
    };
    const updatePlacementPill = (
      status: ReturnType<typeof evaluatePlacementStatus>,
      hit: { x: number; z: number },
      wx: number,
      wz: number,
      baseY: number
    ) => {
      const el = placementPillRef.current;
      if (!el) return;
      if (!status.reason) {
        hidePlacementPill();
        return;
      }
      const key = `${hit.x},${hit.z}`;
      if (key !== lastPlacementPillKey) {
        lastPlacementPillKey = key;
        el.textContent = status.reason;
        el.style.display = 'block';
        el.style.borderColor = status.colorHex;
        el.style.color = status.colorHex;
        el.style.boxShadow = `0 0 0 1px ${status.colorHex}55, 0 8px 22px rgba(0,0,0,0.55)`;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const projected = _scratchVec3
        .set(wx, baseY + 3.1, wz)
        .project(camera);
      const screenX = rect.left + (projected.x * 0.5 + 0.5) * rect.width;
      const screenY = rect.top + (-projected.y * 0.5 + 0.5) * rect.height;
      el.style.left = `${screenX}px`;
      el.style.top = `${screenY}px`;
    };

    const syncGhostDataset = () => {
      const isVis = Boolean(previewMesh && previewMesh.visible);
      container.dataset.ghostVisible = isVis ? 'true' : 'false';
      container.dataset.ghostTool = isVis && previewToolId ? previewToolId : 'none';
      container.dataset.ghostValid = isVis && previewIsValid ? 'true' : 'false';
      container.dataset.ghostColliding =
        isVis && previewIsColliding ? 'true' : 'false';
      container.dataset.placementStatus = isVis ? previewStatusLevel : 'none';
      container.dataset.ghostColor = !isVis
        ? 'none'
        : previewIsColliding
        ? 'vibrant-red'
        : previewStatusLevel === 'warning'
        ? 'amber'
        : previewIsValid
        ? 'green'
        : 'red';
      container.dataset.ghostOpacity = isVis
        ? previewIsColliding
          ? '0.68'
          : '0.5'
        : '0';
    };

    const disposeGhostPreview = () => {
      if (previewMesh) {
        previewMesh.visible = false;
        scene.remove(previewMesh);
        disposeGroupResources(previewMesh);
        previewMesh = null;
      }
      previewToolId = null;
      previewIsValid = false;
      previewIsColliding = false;
      previewStatusLevel = 'optimal';
      hidePlacementPill();
      (hoverReticle.material as THREE.MeshBasicMaterial).color.setHex(0xfacc15);
      syncGhostDataset();
    };

    const checkGhostMesh3DCollision = (
      ghostGroup: THREE.Group,
      hitX: number,
      hitZ: number,
      tool: ToolId
    ): boolean => {
      const logicalCollision = detectGhostCollision(
        stateRef.current.grid,
        hitX,
        hitZ,
        tool
      );
      if (logicalCollision.isColliding) {
        return true;
      }

      ghostGroup.updateMatrixWorld(true);
      _scratchGhostBox.setFromObject(ghostGroup);
      if (_scratchGhostBox.isEmpty()) return false;
      _scratchGhostBox.expandByScalar(-0.12);

      for (let i = 0; i < structuresGroup.children.length; i++) {
        const existingStruct = structuresGroup.children[i];
        const uData = existingStruct.userData;
        if (!uData || !isBuiltStructure(uData.tileType)) {
          continue;
        }
        if (uData.gridX === hitX && uData.gridZ === hitZ) {
          return true;
        }
        _scratchStructBox.setFromObject(existingStruct);
        if (
          !_scratchStructBox.isEmpty() &&
          _scratchGhostBox.intersectsBox(_scratchStructBox)
        ) {
          return true;
        }
      }
      return false;
    };

    const tintGhostPreview = (
      group: THREE.Group,
      statusLevel: 'optimal' | 'warning' | 'blocked',
      isColliding: boolean
    ) => {
      const reticleMat = hoverReticle.material as THREE.MeshBasicMaterial;
      if (isColliding) {
        reticleMat.color.setHex(0xff1744);
      } else if (statusLevel === 'optimal') {
        reticleMat.color.setHex(0x22c55e);
      } else if (statusLevel === 'warning') {
        reticleMat.color.setHex(0xf59e0b);
      } else {
        reticleMat.color.setHex(0xef4444);
      }

      group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const rawMat of mats) {
          const mat = rawMat as THREE.MeshStandardMaterial;
          mat.transparent = true;
          mat.depthWrite = false;

          if (isColliding) {
            mat.opacity = 0.68;
            if (mat.color) {
              mat.color.setHex(0xff1744);
            }
            if ('emissive' in mat && mat.emissive) {
              mat.emissive.setHex(0xff0033);
              mat.emissiveIntensity = 0.92;
            }
          } else {
            const tintColor =
              statusLevel === 'optimal'
                ? 0x22c55e
                : statusLevel === 'warning'
                ? 0xf59e0b
                : 0xef4444;
            const emissiveHex =
              statusLevel === 'optimal'
                ? 0x16a34a
                : statusLevel === 'warning'
                ? 0xd97706
                : 0xdc2626;
            mat.opacity = 0.5;
            if (mat.color) {
              const baseHex =
                typeof mat.userData?.baseColor === 'number'
                  ? mat.userData.baseColor
                  : mat.color.getHex();
              mat.color
                .setHex(baseHex)
                .lerp(_scratchColor.setHex(tintColor), 0.62);
            }
            if ('emissive' in mat && mat.emissive) {
              mat.emissive.setHex(emissiveHex);
              mat.emissiveIntensity = 0.45;
            }
          }
        }
      });
    };

    const ensureGhostPreviewMesh = (
      toolId: TileType,
      roadConn: RoadConnections,
      statusLevel: 'optimal' | 'warning' | 'blocked',
      isColliding: boolean
    ): THREE.Group => {
      if (previewMesh && previewToolId === toolId) {
        previewStatusLevel = statusLevel;
        previewIsValid = statusLevel !== 'blocked';
        previewIsColliding = isColliding;
        tintGhostPreview(previewMesh, statusLevel, isColliding);
        return previewMesh;
      }

      disposeGhostPreview();

      const ghostTile: TileData = {
        x: 0,
        z: 0,
        type: toolId,
        elevation: 1,
        landValue: 1,
        hasDrainage: true,
        drainageRemainingDays: 0,
        isFlooded: false,
        sidewalkVendors: false,
        disputeTurns: 0,
        supplyRatio: 1,
        level: 1,
        constructionTotalDays: 1,
        constructionRemainingDays: 0,
        maxCapacity: 0,
        currentOccupants: 0,
        occupantsByTier: { unskilled: 0, skilled: 0, educated: 0 },
        minimumWealthLevel: 'low',
        requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
        assignedWorkers: { unskilled: 0, skilled: 0, educated: 0 },
      };

      const builtClone = buildTileStructureGroup(
        ghostTile,
        roadConn,
        maxAnisotropy
      );

      builtClone.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const cloned = m.clone() as THREE.MeshStandardMaterial;
            cloned.userData.isSharedCachedMaterial = false;
            if (cloned.color) {
              cloned.userData = {
                ...cloned.userData,
                baseColor: cloned.color.getHex(),
              };
            }
            cloned.transparent = true;
            cloned.opacity = 0.5;
            cloned.depthWrite = false;
            return cloned;
          });
        } else {
          const cloned = mesh.material.clone() as THREE.MeshStandardMaterial;
          cloned.userData.isSharedCachedMaterial = false;
          if (cloned.color) {
            cloned.userData = {
              ...cloned.userData,
              baseColor: cloned.color.getHex(),
            };
          }
          cloned.transparent = true;
          cloned.opacity = 0.5;
          cloned.depthWrite = false;
          mesh.material = cloned;
        }
      });

      previewMesh = builtClone;
      previewToolId = toolId;
      previewStatusLevel = statusLevel;
      previewIsValid = statusLevel !== 'blocked';
      previewIsColliding = isColliding;
      tintGhostPreview(previewMesh, statusLevel, isColliding);
      scene.add(previewMesh);
      return previewMesh;
    };

    const updateGhostAtGridTile = (hit: { x: number; z: number }, tool: ToolId) => {
      const wx = hit.x * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
      const wz = hit.z * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
      const baseMesh = tileBaseMeshes[hit.z]?.[hit.x];
      const baseY = baseMesh ? baseMesh.position.y + 0.175 : 0;
      gridIntersectionPoint.set(wx, baseY, wz);

      const ghostCheck = canPlaceToolAtTile(
        stateRef.current,
        hit.x,
        hit.z,
        tool,
        false
      );
      const placementStatus = evaluatePlacementStatus(
        stateRef.current,
        hit.x,
        hit.z,
        tool,
        false
      );
      if (ghostCheck.isGhostBuilding) {
        const roadConn = getRoadConnections(
          stateRef.current.grid,
          hit.x,
          hit.z,
          tool as TileType
        );
        const ghost = ensureGhostPreviewMesh(
          tool as TileType,
          roadConn,
          placementStatus.level,
          ghostCheck.isColliding
        );
        ghost.position.copy(gridIntersectionPoint);
        const has3DCollision =
          ghostCheck.isColliding ||
          checkGhostMesh3DCollision(ghost, hit.x, hit.z, tool);
        if (has3DCollision) {
          ghost.position.y = gridIntersectionPoint.y + 0.06;
        }
        previewIsColliding = has3DCollision;
        previewStatusLevel = has3DCollision ? 'blocked' : placementStatus.level;
        previewIsValid = ghostCheck.allowed && !has3DCollision;
        tintGhostPreview(ghost, previewStatusLevel, previewIsColliding);
        ghost.visible = true;
        syncGhostDataset();
        updatePlacementPill(placementStatus, hit, wx, wz, baseY);
      } else {
        disposeGhostPreview();
        const reticleMat = hoverReticle.material as THREE.MeshBasicMaterial;
        if (tool !== 'inspect') {
          reticleMat.color.setHex(
            placementStatus.level === 'optimal'
              ? 0x22c55e
              : placementStatus.level === 'warning'
              ? 0xf59e0b
              : 0xef4444
          );
          container.dataset.placementStatus = placementStatus.level;
        }
        updatePlacementPill(placementStatus, hit, wx, wz, baseY);
      }
    };

    syncToolGhostRef.current = (tool: ToolId) => {
      // Làm mờ đường lưới Grid (opacity ~0.1) khi đang ở chế độ inspect
      gridLinesMat.opacity = tool === 'inspect' ? 0.1 : 0.28;
      container.dataset.gridOpacity = String(gridLinesMat.opacity);

      if (
        stateRef.current.mode !== 'playing' ||
        tool === 'inspect' ||
        tool === 'act_clearance' ||
        tool === 'act_reserve_land' ||
        tool === 'sub_drainage'
      ) {
        disposeGhostPreview();
        return;
      }
      if (lastHoveredGridTile) {
        updateGhostAtGridTile(lastHoveredGridTile, tool);
      }
    };

    syncGhostDataset();
    container.dataset.gridOpacity = String(gridLinesMat.opacity);

    // Pooled Particle Ring Buffer (Dùng chung cho hiệu ứng Xây dựng & Hạt bọt nước trắng phía sau đuôi tàu / mùa Triều Cường)
    const particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particleMesh = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      PARTICLE_POOL_SIZE
    );
    particleMesh.frustumCulled = false;
    scene.add(particleMesh);

    // =========================================================================
    // 3D SEASONAL WEATHER SYSTEMS (Monsoon Rain · Dry Heat Shimmer · High Tide Ripples)
    // =========================================================================
    // 1. Mùa Mưa Bão (monsoon): 38 vệt mưa THẲNG ĐỨNG (THREE.LineSegments) — chỉ hiện ở chế độ Tả thực ('high')
    const RAIN_DROP_COUNT = 38;
    const rainPositions = new Float32Array(RAIN_DROP_COUNT * 6);
    const rainMeta = Array.from({ length: RAIN_DROP_COUNT }, (_, i) => {
      const rx = ((i * 37) % 100) / 100 * (halfBoard * 2.2) - halfBoard * 1.1;
      const ry = ((i * 53) % 100) / 100 * 24 + 1;
      const rz = ((i * 71) % 100) / 100 * (halfBoard * 2.2) - halfBoard * 1.1;
      const speed = 21 + (i % 5) * 2.2;
      return { x: rx, y: ry, z: rz, speed };
    });
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(rainPositions, 3)
    );
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xc5e5ff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const monsoonRainLines = new THREE.LineSegments(rainGeo, rainMat);
    monsoonRainLines.frustumCulled = false;
    monsoonRainLines.visible = stateRef.current.season === 'monsoon';
    scene.add(monsoonRainLines);

    // 2. Mùa Khô (dry): 84 hạt bụi nắng & sóng nhiệt (Heat Haze Shimmer Motes)
    const HEAT_MOTE_COUNT = 84;
    const heatPositions = new Float32Array(HEAT_MOTE_COUNT * 3);
    const heatMeta = Array.from({ length: HEAT_MOTE_COUNT }, (_, i) => ({
      baseX: ((i * 41) % 100) / 100 * (halfBoard * 2.0) - halfBoard,
      y: ((i * 67) % 100) / 100 * 12 + 0.5,
      baseZ: ((i * 83) % 100) / 100 * (halfBoard * 2.0) - halfBoard,
      phase: i * 0.45,
      speed: 0.45 + (i % 4) * 0.15,
    }));
    const heatGeo = new THREE.BufferGeometry();
    heatGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(heatPositions, 3)
    );
    const heatMat = new THREE.PointsMaterial({
      color: 0xfde68a,
      size: 0.24,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const dryHeatPoints = new THREE.Points(heatGeo, heatMat);
    dryHeatPoints.frustumCulled = false;
    dryHeatPoints.visible = stateRef.current.season === 'dry';
    scene.add(dryHeatPoints);

    // 3. Đỉnh Triều Cường (high_tide): 16 vòng gợn sóng nước lan tỏa (Water Ripple Rings)
    const RIPPLE_RING_COUNT = 16;
    const rippleRingGeo = new THREE.RingGeometry(0.2, 0.28, 24);
    rippleRingGeo.rotateX(-Math.PI / 2);
    const highTideRippleGroup = new THREE.Group();
    const rippleRings: {
      mesh: THREE.Mesh;
      mat: THREE.MeshBasicMaterial;
      phase: number;
      anchorIdx: number;
    }[] = [];
    for (let i = 0; i < RIPPLE_RING_COUNT; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(rippleRingGeo, rMat);
      rMesh.position.set(0, -0.08, 0);
      highTideRippleGroup.add(rMesh);
      rippleRings.push({
        mesh: rMesh,
        mat: rMat,
        phase: (i / RIPPLE_RING_COUNT) % 1,
        anchorIdx: i,
      });
    }
    highTideRippleGroup.visible = stateRef.current.season === 'high_tide';
    scene.add(highTideRippleGroup);
    let weatherAnimClock = 0;

    const particleData = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      isSmoke: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 12,
      baseScale: 1,
      life: 0,
      maxLife: 0.5,
    }));
    let particleHead = 0;
    let factorySmokeAnchors: FactorySmokeAnchor[] = [];
    let activePaddleWheels: THREE.Object3D[] = [];
    let smokeSpawnAccumulator = 0;
    let smokeAnchorCursor = 0;

    const spawnFactorySmokeParticle = (wx: number, wy: number, wz: number) => {
      const idx = particleHead;
      particleHead = (particleHead + 1) % PARTICLE_POOL_SIZE;
      const p = particleData[idx];
      p.active = true;
      p.isSmoke = true;
      p.x = wx + (Math.random() - 0.5) * 0.12;
      p.y = wy + Math.random() * 0.08;
      p.z = wz + (Math.random() - 0.5) * 0.12;
      p.vx = 0.28 + (Math.random() - 0.5) * 0.2;
      p.vy = 0.82 + Math.random() * 0.36;
      p.vz = -0.16 + (Math.random() - 0.5) * 0.2;
      p.gravity = -0.18; // Lực đẩy nổi nhẹ bay lên trời
      p.baseScale = 1.35 + Math.random() * 0.55;
      p.life = 0;
      p.maxLife = 1.85 + Math.random() * 0.7;
      const smokePalette = [0xe2e8f0, 0xcbd5e1, 0x94a3b8];
      _scratchColor.setHex(
        smokePalette[Math.floor(Math.random() * smokePalette.length)]
      );
      particleMesh.setColorAt(idx, _scratchColor);
      if (particleMesh.instanceColor) {
        particleMesh.instanceColor.needsUpdate = true;
      }
    };

    const spawnWaterFoamParticle = (
      wx: number,
      wz: number,
      vx: number,
      vz: number,
      scale = 0.65,
      surfaceY = -0.26
    ) => {
      const idx = particleHead;
      particleHead = (particleHead + 1) % PARTICLE_POOL_SIZE;
      const p = particleData[idx];
      p.active = true;
      p.isSmoke = false;
      p.x = wx + (Math.random() - 0.5) * 0.28;
      p.y = surfaceY + 0.02 + Math.random() * 0.03;
      p.z = wz + (Math.random() - 0.5) * 0.28;
      p.vx = vx + (Math.random() - 0.5) * 0.35;
      p.vy = 0.16 + Math.random() * 0.18;
      p.vz = vz + (Math.random() - 0.5) * 0.35;
      p.gravity = 0.85;
      p.baseScale = scale;
      p.life = 0;
      p.maxLife = 0.55 + Math.random() * 0.35;
      _scratchColor.setHex(Math.random() > 0.35 ? 0xf8fafc : 0xe0f2fe);
      particleMesh.setColorAt(idx, _scratchColor);
      if (particleMesh.instanceColor) {
        particleMesh.instanceColor.needsUpdate = true;
      }
    };

    let hitstopTimer = 0;
    let cameraTrauma = 0;

    triggerJuiceRef.current = (worldX: number, worldZ: number, colorHex: number) => {
      hitstopTimer = 0.04;
      cameraTrauma = Math.min(1.0, cameraTrauma + 0.38);
      _scratchColor.setHex(colorHex);

      for (let i = 0; i < 16; i++) {
        const idx = particleHead;
        particleHead = (particleHead + 1) % PARTICLE_POOL_SIZE;
        const p = particleData[idx];
        p.active = true;
        p.isSmoke = false;
        p.x = worldX + (Math.random() - 0.5) * 1.2;
        p.y = 0.4 + Math.random() * 0.7;
        p.z = worldZ + (Math.random() - 0.5) * 1.2;
        const angle = Math.random() * Math.PI * 2;
        const spd = 2.2 + Math.random() * 4.0;
        p.vx = Math.cos(angle) * spd;
        p.vy = 3.2 + Math.random() * 4.0;
        p.vz = Math.sin(angle) * spd;
        p.gravity = 12;
        p.baseScale = 1.0;
        p.life = 0;
        p.maxLife = 0.4 + Math.random() * 0.3;
        particleMesh.setColorAt(idx, _scratchColor);
      }
      if (particleMesh.instanceColor) {
        particleMesh.instanceColor.needsUpdate = true;
      }
    };

    resetCameraRef.current = () => {
      const rect = container.getBoundingClientRect();
      const scale = getDefaultCameraDistanceScale(
        rect.width || window.innerWidth,
        rect.height || window.innerHeight
      );
      controls.target.set(0, 0, 2);
      camera.position.set(0, 36 * scale, 44 * scale);
      controls.update();
    };

    let lastRoadNetworkSignature = '';
    const countEconomicAndCommercialTiles = (grid: TileData[][]): number => {
      let count = 0;
      for (let z = 0; z < GRID_SIZE; z++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const t = grid[z][x].type;
          if (
            t === 'com_market' ||
            t === 'com_mall' ||
            t === 'com_office' ||
            t === 'ind_food' ||
            t === 'ind_factory' ||
            t === 'ind_fdi' ||
            t === 'agr_farm'
          ) {
            count += 1;
          }
        }
      }
      return count;
    };

    const computeRoadNetworkSignature = (grid: TileData[][]): string => {
      const st = stateRef.current;
      const pol = st.policies;
      const pop = st.metrics.population || 0;
      const popBucket = pop <= 0 ? 0 : Math.floor(pop / 12) + 1;
      const econCount = countEconomicAndCommercialTiles(grid);
      const qualityTier = visualCaps[graphicQualityRef.current].tier;
      const regionKey = `${st.activeRegion.rx},${st.activeRegion.rz}`;
      let builtPortalCount = 0;
      const parts: string[] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const t = grid[z][x];
          if (
            isRoadTile(t.type) ||
            t.type === 'park' ||
            t.type === 'gateway_port' ||
            t.type === 'gateway_station'
          ) {
            parts.push(`${x},${z}:${t.type}`);
          } else if (isBuiltStructure(t.type) && (t.constructionRemainingDays ?? 0) === 0) {
            builtPortalCount += 1;
          }
        }
      }
      parts.unshift(
        `rg:${regionKey}|tr:${pol.transitLevel ?? 0}|bt:${pol.banTrucksInResidential ? 1 : 0}|pb:${popBucket}|ec:${econCount}|bp:${builtPortalCount}|qt:${qualityTier}`
      );
      return parts.join(';');
    };

    const rebuildVehiclesFromRoads = (grid: TileData[][]) => {
      const population = stateRef.current.metrics.population || 0;
      const qualityTier = visualCaps[graphicQualityRef.current].tier;
      if (population <= 0) {
        instancedTraffic.rebuild(grid, [], 0, qualityTier);
        instancedPedestrians.rebuild(grid, 0, qualityTier);
        container.dataset.activeVehicleCount = '0';
        container.dataset.activePedestrianCount = '0';
        return;
      }

      const pol = stateRef.current.policies;
      const routes = generateVehicleRoutesFromGrid(grid, {
        banTrucksInResidential: pol.banTrucksInResidential,
        transitLevel: pol.transitLevel,
      });

      const vehCount = instancedTraffic.rebuild(
        grid,
        routes,
        population,
        qualityTier
      );
      const pedCount = instancedPedestrians.rebuild(
        grid,
        population,
        qualityTier
      );
      container.dataset.activeVehicleCount = String(vehCount);
      container.dataset.activePedestrianCount = String(pedCount);
    };

    let lastWaterSignature = '';
    const rebuildWaterShipsFromGrid = (grid: TileData[][]) => {
      const riverKeys: string[] = [];
      for (let z = 0; z < GRID_SIZE; z++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const cell = grid[z][x];
          if (cell.type === 'river_water' || cell.elevation === -1) {
            riverKeys.push(`${x},${z}`);
          }
        }
      }
      const nextWaterSig = riverKeys.join(';');
      if (nextWaterSig === lastWaterSignature && waterShips.length > 0) {
        return;
      }
      lastWaterSignature = nextWaterSig;

      // Cập nhật lại BufferGeometry của reflectiveWater cho toàn bộ ô lòng sông (kể cả ô đã xây cầu)
      const nextWaterGeo = buildRiverWaterBufferGeometry(grid);
      reflectiveWater.geometry.dispose();
      reflectiveWater.geometry = nextWaterGeo;

      while (waterShipGroup.children.length > 0) {
        const child = waterShipGroup.children[0];
        disposeGroupResources(child);
        waterShipGroup.remove(child);
      }
      waterShips = [];

      const shipRoutes = generateWaterShipRoutesFromGrid(grid, 3);
      for (let i = 0; i < shipRoutes.length; i++) {
        const route = shipRoutes[i];
        const agent = createWaterShipAgent(route, i * 0.33);
        const mesh = createWaterShipMesh(route.kind);
        mesh.position.set(agent.currentX, -0.14, agent.currentZ);
        mesh.rotation.y = agent.currentYaw;
        waterShipGroup.add(mesh);
        waterShips.push({ mesh, agent });
      }
      container.dataset.activeWaterShipCount = String(waterShips.length);
    };

    const tileStructGroupMap = new Map<string, THREE.Group>();
    const tileStateSignatureMap = new Map<string, string>();

    const rebuildSceneTiles = (grid: TileData[][], season: string) => {
      let dirtyTileCount = 0;
      let riverBridgeTileCount = 0;
      const nextFloodedPositions: { x: number; z: number }[] = [];

      // Mặt nước sông ổn định khớp với baseMesh.position.y = -0.32 (top = -0.145), nâng nhẹ khi triều cường
      const targetWaterY = season === 'high_tide' ? -0.055 : -0.135;
      reflectiveWater.position.y = targetWaterY;
      container.dataset.waterSurfaceY = targetWaterY.toFixed(2);

      for (let z = 0; z < GRID_SIZE; z++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const tile = grid[z][x];
          const wx = x * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
          const wz = z * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
          const isRiverBed = tile.elevation === -1 || tile.type === 'river_water';
          const isBridgeTile = isRiverBridgeTile(tile);
          if (isBridgeTile) {
            riverBridgeTileCount += 1;
          }

          if (tile.isFlooded && !isRiverBed) {
            nextFloodedPositions.push({ x: wx, z: wz });
          }

          const roadConn = getRoadConnections(grid, x, z);
          const riverBanks: RiverBankConnections | undefined =
            tile.type === 'river_water'
              ? {
                  northLand:
                    z > 0 &&
                    grid[z - 1][x].elevation !== -1 &&
                    grid[z - 1][x].type !== 'river_water',
                  southLand:
                    z < GRID_SIZE - 1 &&
                    grid[z + 1][x].elevation !== -1 &&
                    grid[z + 1][x].type !== 'river_water',
                  westLand:
                    x > 0 &&
                    grid[z][x - 1].elevation !== -1 &&
                    grid[z][x - 1].type !== 'river_water',
                  eastLand:
                    x < GRID_SIZE - 1 &&
                    grid[z][x + 1].elevation !== -1 &&
                    grid[z][x + 1].type !== 'river_water',
                }
              : undefined;

          // Ngữ cảnh cầu qua sông & đường dẫn dốc ven bờ (GV-05)
          const nbNorth = z > 0 ? grid[z - 1][x] : undefined;
          const nbSouth = z < GRID_SIZE - 1 ? grid[z + 1][x] : undefined;
          const nbWest = x > 0 ? grid[z][x - 1] : undefined;
          const nbEast = x < GRID_SIZE - 1 ? grid[z][x + 1] : undefined;

          const northBridge = Boolean(
            nbNorth &&
              isRiverBridgeTile(nbNorth) &&
              isRoadTile(tile.type) &&
              canRoadsConnect(tile.type, nbNorth.type)
          );
          const southBridge = Boolean(
            nbSouth &&
              isRiverBridgeTile(nbSouth) &&
              isRoadTile(tile.type) &&
              canRoadsConnect(tile.type, nbSouth.type)
          );
          const westBridge = Boolean(
            nbWest &&
              isRiverBridgeTile(nbWest) &&
              isRoadTile(tile.type) &&
              canRoadsConnect(tile.type, nbWest.type)
          );
          const eastBridge = Boolean(
            nbEast &&
              isRiverBridgeTile(nbEast) &&
              isRoadTile(tile.type) &&
              canRoadsConnect(tile.type, nbEast.type)
          );

          const baseTileSurfaceY = isRiverBed
            ? 0
            : tile.type === 'lowland_marsh'
            ? -0.06
            : tile.elevation === 2
            ? 0.075
            : 0;

          const bridgeCtx: BridgeNeighborContext | undefined = isRoadTile(
            tile.type
          )
            ? {
                isBridgeTile,
                northBridge,
                southBridge,
                westBridge,
                eastBridge,
                northBridgeDeckY: nbNorth ? getBridgeDeckHeight(nbNorth) : 1.35,
                southBridgeDeckY: nbSouth ? getBridgeDeckHeight(nbSouth) : 1.35,
                westBridgeDeckY: nbWest ? getBridgeDeckHeight(nbWest) : 1.35,
                eastBridgeDeckY: nbEast ? getBridgeDeckHeight(nbEast) : 1.35,
                tileSurfaceWorldY: baseTileSurfaceY,
                northHighway: Boolean(
                  !isBridgeTile &&
                    tile.type !== 'road_highway' &&
                    nbNorth?.type === 'road_highway' &&
                    canRoadsConnect(tile.type, nbNorth.type)
                ),
                southHighway: Boolean(
                  !isBridgeTile &&
                    tile.type !== 'road_highway' &&
                    nbSouth?.type === 'road_highway' &&
                    canRoadsConnect(tile.type, nbSouth.type)
                ),
                westHighway: Boolean(
                  !isBridgeTile &&
                    tile.type !== 'road_highway' &&
                    nbWest?.type === 'road_highway' &&
                    canRoadsConnect(tile.type, nbWest.type)
                ),
                eastHighway: Boolean(
                  !isBridgeTile &&
                    tile.type !== 'road_highway' &&
                    nbEast?.type === 'road_highway' &&
                    canRoadsConnect(tile.type, nbEast.type)
                ),
              }
            : undefined;

          const activeHeatmap = heatmapModeRef.current;
          const utilityLoadPercent =
            stateRef.current.metrics.utilityLoadPercent ?? 0;
          const prodSig = isProductionStructureType(tile.type)
            ? `|p:${Math.round(
                computeTileCapacityRatio(tile, utilityLoadPercent) * 6
              )}:${
                utilityLoadPercent > 125 ? 2 : utilityLoadPercent > 100 ? 1 : 0
              }`
            : '';
          const bridgeSig = bridgeCtx
            ? `|b:${bridgeCtx.isBridgeTile ? 1 : 0}${
                bridgeCtx.northBridge ? bridgeCtx.northBridgeDeckY : 0
              }${bridgeCtx.southBridge ? bridgeCtx.southBridgeDeckY : 0}${
                bridgeCtx.westBridge ? bridgeCtx.westBridgeDeckY : 0
              }${bridgeCtx.eastBridge ? bridgeCtx.eastBridgeDeckY : 0}${
                bridgeCtx.northHighway ? 'NH' : ''
              }${bridgeCtx.southHighway ? 'SH' : ''}${
                bridgeCtx.westHighway ? 'WH' : ''
              }${bridgeCtx.eastHighway ? 'EH' : ''}`
            : '';
          const tileKey = `${x},${z}`;
          const activeRegKey = `${stateRef.current.activeRegion.rx},${stateRef.current.activeRegion.rz}`;
          const activeCityLevel =
            stateRef.current.regions?.[activeRegKey]?.cityLevel ??
            stateRef.current.cityLevel ??
            1;
          const isMediumOrTouchQuality =
            isTouch || visualCaps[graphicQualityRef.current].tier !== 'high';

          const devWelfare = Boolean(
            stateRef.current.devMode?.enabled &&
              stateRef.current.devMode.forceFullWelfare
          );
          const devUtilities = Boolean(
            stateRef.current.devMode?.enabled &&
              stateRef.current.devMode.forceFullUtilities
          );

          // Đánh giá trực tiếp màu bản đồ nhiệt từng ô từ lõi heatmaps.ts (L · U · I · O)
          let heatmapColorHex = 0;
          if (!isRiverBed && activeHeatmap !== 'none') {
            if (activeHeatmap === 'land_value') {
              heatmapColorHex = evaluateTileLandValueStatus(tile).colorHex;
            } else if (activeHeatmap === 'welfare') {
              heatmapColorHex = evaluateTileWelfareScore(
                grid,
                x,
                z,
                devWelfare
              ).colorHex;
            } else if (activeHeatmap === 'utilities') {
              heatmapColorHex = evaluateTileUtilitiesStatus(
                grid,
                x,
                z,
                utilityLoadPercent,
                devUtilities
              ).colorHex;
            } else if (activeHeatmap === 'drainage') {
              heatmapColorHex = evaluateTileDrainageStatus(tile).colorHex;
            }
          }

          const auctionRem = tile.auctionRemainingDays ?? 0;
          const auctionTot = tile.auctionTotalDays ?? 0;
          const tileSig = `lod:${detail}|rg:${activeRegKey}|cl:${activeCityLevel}|dw:${devWelfare ? 1 : 0}|duv:${devUtilities ? 1 : 0}|qm:${
            isMediumOrTouchQuality ? 1 : 0
          }|${season}|${activeHeatmap}|hmc:${heatmapColorHex}|${tile.type}|${tile.elevation}|${
            tile.isUpgraded ? 1 : 0
          }|fb:${tile.isFlagBoulevard ? 1 : 0}|${tile.isFlooded ? 1 : 0}|${
            tile.hasDrainage ? 1 : 0
          }|du:${tile.isDrainageUpgraded ? 1 : 0}|dc:${
            tile.drainageCoveredBy ? 1 : 0
          }|${tile.isReservedPublicLand ? 1 : 0}|auc:${auctionRem}/${auctionTot}|age:${
            tile.publicLandAgeDays ?? 0
          }|${tile.constructionRemainingDays}|${tile.constructionTotalDays}|${
            tile.sidewalkVendors ? 1 : 0
          }|${tile.disputeTurns > 0 ? 1 : 0}|${roadConn.north ? 1 : 0}${
            roadConn.south ? 1 : 0
          }${roadConn.west ? 1 : 0}${roadConn.east ? 1 : 0}|${
            riverBanks
              ? `${riverBanks.northLand ? 1 : 0}${riverBanks.southLand ? 1 : 0}${
                  riverBanks.westLand ? 1 : 0
                }${riverBanks.eastLand ? 1 : 0}`
              : ''
          }${prodSig}${bridgeSig}`;

          if (tileStateSignatureMap.get(tileKey) === tileSig) {
            continue;
          }

          tileStateSignatureMap.set(tileKey, tileSig);
          dirtyTileCount += 1;

          const baseMesh = tileBaseMeshes[z][x];

          // GV-05: Khi ô có elevation === -1 (lòng sông), kể cả đã xây road_alley/road_urban/road_ring/road_highway,
          // LUÔN giữ baseMesh là mặt nước sông (0x0369a1, roughness 0.15, metalness 0.72, y = -0.32)
          if (isRiverBed) {
            baseMesh.material = sharedTileMaterials.river;
            baseMesh.position.y = season === 'high_tide' ? -0.24 : -0.32;
          } else {
            if (tile.type === 'lowland_marsh') {
              baseMesh.position.y = -0.235;
            } else {
              baseMesh.position.y = tile.elevation === 2 ? -0.1 : -0.175;
            }

            if (activeHeatmap !== 'none' && heatmapColorHex !== 0) {
              baseMesh.material =
                heatmapMaterialByHex[heatmapColorHex] ?? sharedTileMaterials.heatGray;
            } else if (tile.type === 'lowland_marsh') {
              baseMesh.material = sharedTileMaterials.marsh;
            } else {
              baseMesh.material =
                tile.elevation === 2
                  ? sharedTileMaterials.landElev2
                  : sharedTileMaterials.landElev1;
            }
          }

          // Chỉ hiện lớp nước ngập phẳng ở chế độ Tả thực ('high'); chế độ 'medium' dùng Beacon 3D nhẹ hơn
          const isTileFlooded = Boolean(tile.isFlooded) && !isRiverBed;
          floodWaterMeshes[z][x].position.y = baseMesh.position.y + 0.185;
          floodWaterMeshes[z][x].visible = isTileFlooded && !isMediumOrTouchQuality;

          // Khung viền & cọc mốc Quỹ Đất Công (cyan mặc định; amber khi đang phiên đấu giá đếm ngược)
          const markerGroup = reservedMarkerGroups[z][x];
          const isReservedVisible = Boolean(tile.isReservedPublicLand) && !isRiverBed;
          const isAuctionActive = isReservedVisible && auctionRem > 0;
          markerGroup.position.y = baseMesh.position.y + 0.178;
          markerGroup.visible = isReservedVisible;
          const targetMarkerMat = isAuctionActive ? reservedAmberMat : reservedCyanMat;
          for (const child of markerGroup.children) {
            if (child instanceof THREE.Mesh && child.material !== targetMarkerMat) {
              child.material = targetMarkerMat;
            }
          }

          // Biển đếm ngược Đấu giá 3D nổi trực quan trên ô đất công
          const existingAuctionSprite = auctionBadgeSprites[z][x];
          if (isAuctionActive) {
            const totalDays = Math.max(auctionRem, auctionTot || 10);
            const sig = `${auctionRem}/${totalDays}`;
            if (!existingAuctionSprite) {
              const tex = createAuctionCountdownTexture(auctionRem, totalDays);
              const spriteMat = new THREE.SpriteMaterial({
                map: tex,
                transparent: true,
                depthTest: false,
                depthWrite: false,
              });
              const sprite = new THREE.Sprite(spriteMat);
              sprite.position.set(wx, baseMesh.position.y + 1.12, wz);
              sprite.scale.set(2.55, 0.88, 1);
              sprite.renderOrder = 25;
              sprite.userData = { sig };
              boardGroup.add(sprite);
              auctionBadgeSprites[z][x] = sprite;
            } else {
              existingAuctionSprite.position.set(wx, baseMesh.position.y + 1.12, wz);
              if (existingAuctionSprite.userData.sig !== sig) {
                const mat = existingAuctionSprite.material as THREE.SpriteMaterial;
                if (mat.map) mat.map.dispose();
                mat.map = createAuctionCountdownTexture(auctionRem, totalDays);
                mat.needsUpdate = true;
                existingAuctionSprite.userData.sig = sig;
              }
            }
          } else if (existingAuctionSprite) {
            const mat = existingAuctionSprite.material as THREE.SpriteMaterial;
            if (mat.map) mat.map.dispose();
            mat.dispose();
            boardGroup.remove(existingAuctionSprite);
            auctionBadgeSprites[z][x] = null;
          }

          const prevStruct = tileStructGroupMap.get(tileKey);
          if (prevStruct) {
            disposeGroupResources(prevStruct);
            structuresGroup.remove(prevStruct);
            tileStructGroupMap.delete(tileKey);
          }

          const structGroup = buildTileStructureGroup(
            tile,
            roadConn,
            maxAnisotropy,
            riverBanks,
            {
              season: season as SeasonType,
              utilityLoadPercent,
              detailed: !isMediumOrTouchQuality && detail === 'near',
            },
            bridgeCtx,
            activeCityLevel
          );
          optimizeBuilding(structGroup,tile.type,detail);
          if (structGroup.children.length > 0) {
            // Ô cầu sông dùng structBaseY = 0; ô trên mặt nước sông (agr_farm thủy sản) nổi khớp mặt nước
            const structBaseY = isBridgeTile
              ? 0
              : tile.type === 'river_water' || tile.elevation === -1
              ? targetWaterY
              : baseMesh.position.y + 0.175;
            structGroup.position.set(wx, structBaseY, wz);
            structGroup.userData = {
              ...structGroup.userData,
              gridX: x,
              gridZ: z,
              tileType: tile.type,
            };
            structuresGroup.add(structGroup);
            tileStructGroupMap.set(tileKey, structGroup);
          }

          // GV09/Item 4: Giọt nước 3D lơ lửng phía trên nóc công trình bị ngập
          const fBeaconGroup = floodBeaconGroups[z][x];
          fBeaconGroup.visible = isTileFlooded;
          if (isTileFlooded) {
            let buildingTop = baseMesh.position.y + 0.35;
            if (structGroup.children.length > 0) {
              structGroup.updateMatrixWorld(true);
              _scratchStructBox.setFromObject(structGroup);
              if (!_scratchStructBox.isEmpty()) {
                buildingTop = Math.max(buildingTop, _scratchStructBox.max.y);
              }
            }
            const beaconBaseY = buildingTop + 1.15;
            const ud = fBeaconGroup.userData as {
              droplet: THREE.Group;
            };
            ud.droplet.position.y = beaconBaseY;
            floodBeaconEntries[z][x] = {
              droplet: ud.droplet,
              baseY: beaconBaseY,
              phase: (x * 0.73 + z * 1.17) % (Math.PI * 2),
            };
          } else {
            floodBeaconEntries[z][x] = null;
          }
        }
      }

      container.dataset.riverBridgeTileCount = String(riverBridgeTileCount);
      floodedWorldPositions = nextFloodedPositions;

      if (dirtyTileCount > 0) {
        boardGroup.updateMatrixWorld(true);
        structuresGroup.updateMatrixWorld(true);

        // Thu thập tọa độ thế giới của toàn bộ cột đèn đường, ống khói Nhà Máy SX và guồng quạt nước thủy sản đang vận hành
        const nextStreetlights: StreetlightWorldAnchor[] = [];
        const nextSmokeAnchors: FactorySmokeAnchor[] = [];
        const nextPaddleWheels: THREE.Object3D[] = [];
        for (const group of tileStructGroupMap.values()) {
          const localLights = group.userData?.streetlightLocalPositions as
            | { x: number; y: number; z: number }[]
            | undefined;
          if (localLights && localLights.length > 0) {
            for (const loc of localLights) {
              nextStreetlights.push({
                x: group.position.x + loc.x,
                y: group.position.y + loc.y,
                z: group.position.z + loc.z,
                distSq: 0,
              });
            }
          }

          const smokeEnabled = Boolean(group.userData?.smokeEnabled);
          const localSmoke = group.userData?.smokeLocalPositions as
            | { x: number; y: number; z: number }[]
            | undefined;
          if (smokeEnabled && localSmoke && localSmoke.length > 0) {
            for (const loc of localSmoke) {
              nextSmokeAnchors.push({
                x: group.position.x + loc.x,
                y: group.position.y + loc.y,
                z: group.position.z + loc.z,
              });
            }
          }

          const paddleWheels = group.userData?.paddleWheels as
            | THREE.Object3D[]
            | undefined;
          if (paddleWheels && paddleWheels.length > 0) {
            for (const wheel of paddleWheels) {
              nextPaddleWheels.push(wheel);
            }
          }
        }
        streetlightAnchors = nextStreetlights;
        factorySmokeAnchors = nextSmokeAnchors;
        activePaddleWheels = nextPaddleWheels;
        container.dataset.activeSmokeEmitterCount = String(
          factorySmokeAnchors.length
        );
        container.dataset.activePaddleWheelCount = String(
          activePaddleWheels.length
        );

        const nextActiveBeacons: ActiveFloodBeacon[] = [];
        for (let bz = 0; bz < GRID_SIZE; bz++) {
          for (let bx = 0; bx < GRID_SIZE; bx++) {
            const entry = floodBeaconEntries[bz][bx];
            if (entry) nextActiveBeacons.push(entry);
          }
        }
        activeFloodBeacons = nextActiveBeacons;
        container.dataset.floodBeaconCount = String(activeFloodBeacons.length);
      }
      container.dataset.lastDirtyTileCount = String(dirtyTileCount);

      const nextRoadSig = computeRoadNetworkSignature(grid);
      if (nextRoadSig !== lastRoadNetworkSignature) {
        lastRoadNetworkSignature = nextRoadSig;
        rebuildVehiclesFromRoads(grid);
      }

      rebuildWaterShipsFromGrid(grid);
      rebuildSupplyChainArcs(
        grid,
        stateRef.current.mode === 'playing'
          ? stateRef.current.selectedTile
          : null
      );
      syncBuildingFocusTarget(
        stateRef.current.mode === 'playing'
          ? focusedTileCoordsRef.current
          : null,
        false
      );
    };

    sceneRebuildRef.current = rebuildSceneTiles;
    rebuildSceneTiles(stateRef.current.grid, stateRef.current.season);
    if (stateRef.current.mode === 'playing' && focusedTileCoordsRef.current) {
      syncBuildingFocusTarget(focusedTileCoordsRef.current, true);
    }
    controls.update();
    camera.updateMatrixWorld();

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // HK-01: Trạng thái phím được quản lý tập trung bởi useGameHotkeys + keyboardInput.
    // Viewport chỉ đăng ký nhận tín hiệu reset (Escape/Shift) để ẩn ghost/reticle,
    // không tự gắn listener keydown/keyup riêng (tránh trùng lặp).
    const unsubscribeKeyboardReset = keyboardInput.onReset(() => {
      hoverReticle.visible = false;
      roadSnapPreviewGroup.visible = false;
      lastHoveredGridTile = null;
      disposeGhostPreview();
    });

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0, button: 0 };
    let touchLongPressTimer: number | null = null;
    let touchLongPressTriggered = false;

    const clearTouchLongPress = () => {
      if (touchLongPressTimer !== null) {
        window.clearTimeout(touchLongPressTimer);
        touchLongPressTimer = null;
      }
    };

    const getTileAtClientCoords = (
      clientX: number,
      clientY: number
    ): { x: number; z: number } | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(tileProxies, false);
      if (hits.length > 0) {
        const { gridX, gridZ } = hits[0].object.userData;
        return { x: gridX, z: gridZ };
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };
      touchLongPressTriggered = false;
      clearTouchLongPress();

      if (e.pointerType === 'touch' && stateRef.current.mode === 'playing') {
        const downX = e.clientX;
        const downY = e.clientY;
        touchLongPressTimer = window.setTimeout(() => {
          touchLongPressTimer = null;
          const hit = getTileAtClientCoords(downX, downY);
          if (hit) {
            touchLongPressTriggered = true;
            disposeGhostPreview();
            onTileRightClickRef.current(hit.x, hit.z, downX, downY);
          }
        }, 420);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stateRef.current.mode !== 'playing') return;

      if (e.pointerType === 'touch') {
        if (touchLongPressTimer !== null) {
          const moveDist = Math.hypot(
            e.clientX - pointerDownPos.x,
            e.clientY - pointerDownPos.y
          );
          if (moveDist > 8) {
            clearTouchLongPress();
          }
        }
        hoverReticle.visible = false;
        roadSnapPreviewGroup.visible = false;
        container.dataset.hoverReticleVisible = 'false';
        hidePlacementPill();
        return;
      }

      if (e.buttons !== 0) {
        hoverReticle.visible = false;
        roadSnapPreviewGroup.visible = false;
        container.dataset.hoverReticleVisible = 'false';
        hidePlacementPill();
        if (previewMesh) {
          previewMesh.visible = false;
          syncGhostDataset();
        }
        onTileHoverRef.current(null);
        return;
      }

      const hit = getTileAtClientCoords(e.clientX, e.clientY);
      if (hit) {
        lastHoveredGridTile = hit;
        const wx = hit.x * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const wz = hit.z * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
        const tool = stateRef.current.selectedTool;
        const targetTile = stateRef.current.grid[hit.z]?.[hit.x];

        const isFreePanMode = tool === 'inspect';
        const hasBuilding = Boolean(
          targetTile && isBuiltStructure(targetTile.type)
        );
        const isInspectableLand = Boolean(
          targetTile &&
            (targetTile.type === 'empty_land' ||
              targetTile.type === 'lowland_marsh')
        );

        hoverReticle.position.set(wx, 0.14, wz);
        hoverReticle.visible = isFreePanMode
          ? hasBuilding || isInspectableLand
          : true;

        updateGhostAtGridTile(hit, tool);
        updateCulvertCoverageHighlight(hit);

        if (
          !isFreePanMode &&
          targetTile &&
          !isBuiltStructure(targetTile.type) &&
          isRoadTile(tool as TileType)
        ) {
          const snapInfo = detectRoadProximitySnap(
            stateRef.current.grid,
            hit.x,
            hit.z,
            tool as TileType
          );
          updateRoadSnapPreviewGroup(
            roadSnapPreviewGroup,
            snapInfo.previewConnections
          );
          roadSnapPreviewGroup.position.set(wx, 0.04, wz);
          roadSnapPreviewGroup.visible = true;
        } else {
          roadSnapPreviewGroup.visible = false;
        }

        if (isFreePanMode && !hasBuilding && !isInspectableLand) {
          onTileHoverRef.current(null);
        } else {
          onTileHoverRef.current({
            x: hit.x,
            z: hit.z,
            clientX: e.clientX,
            clientY: e.clientY,
          });
        }
      } else {
        lastHoveredGridTile = null;
        hoverReticle.visible = false;
        roadSnapPreviewGroup.visible = false;
        hidePlacementPill();
        updateCulvertCoverageHighlight(null);
        if (previewMesh) {
          previewMesh.visible = false;
          syncGhostDataset();
        }
        onTileHoverRef.current(null);
      }
    };

    let lastRightClickAt = 0;

    const onPointerUp = (e: PointerEvent) => {
      clearTouchLongPress();
      if (touchLongPressTriggered) {
        touchLongPressTriggered = false;
        return;
      }
      if (stateRef.current.mode !== 'playing') return;
      const dist = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (dist > 10) return;
      const hit = getTileAtClientCoords(e.clientX, e.clientY);
      if (!hit) return;

      if (e.button === 2 || pointerDownPos.button === 2) {
        lastRightClickAt = performance.now();
        disposeGhostPreview();
        onTileRightClickRef.current(hit.x, hit.z, e.clientX, e.clientY);
      } else if (e.button === 0 || e.pointerType === 'touch') {
        disposeGhostPreview();
        onTileClickRef.current(hit.x, hit.z);
      }
    };

    const onPointerCancel = () => {
      clearTouchLongPress();
      touchLongPressTriggered = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      if (stateRef.current.mode !== 'playing') return;
      const now = performance.now();
      if (now - lastRightClickAt < 80) return;
      const dist = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (pointerDownPos.x !== 0 && dist > 10) return;
      const hit = getTileAtClientCoords(e.clientX, e.clientY);
      if (hit) {
        lastRightClickAt = now;
        disposeGhostPreview();
        onTileRightClickRef.current(hit.x, hit.z, e.clientX, e.clientY);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    let frameId = 0;
    let resizeRafId = 0;
    let isDisposed = false;
    let isContextLost = false;
    let fallbackActive = false;
    let fallbackCleanup: (() => void) | null = null;
    let contextLostFallbackTimer: number | null = null;

    let lastWasPortrait = initW < initH;
    const applyViewportSize = (rawW: number, rawH: number) => {
      if (isDisposed || isContextLost || fallbackActive) return;
      if (rawW <= 0 || rawH <= 0) return;

      cancelAnimationFrame(resizeRafId);
      resizeRafId = requestAnimationFrame(() => {
        if (isDisposed || isContextLost || fallbackActive) return;
        const width = Math.min(2560, Math.max(1, rawW));
        const height = Math.min(2560, Math.max(1, rawH));
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        const isPortrait = width < height;
        if (isPortrait !== lastWasPortrait) {
          lastWasPortrait = isPortrait;
          const scale = getDefaultCameraDistanceScale(width, height);
          camera.position.set(0, 36 * scale, 44 * scale);
          controls.update();
        }
      });
    };

    let resizeObserver: ResizeObserver | null = null;
    const onWindowResizeFallback = () => {
      const r = container.getBoundingClientRect();
      applyViewportSize(r.width || window.innerWidth, r.height || window.innerHeight);
    };
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver((entries) => {
        const latest = entries[entries.length - 1];
        if (!latest) return;
        applyViewportSize(latest.contentRect.width, latest.contentRect.height);
      });
      resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', onWindowResizeFallback);
    }

    const clock = new THREE.Clock();
    let titleOrbitAngle = 0.55;
    let ambienceUpdateAccumulator = 0;
    let dayPhase = 0.12; // Khởi đầu ở buổi sáng nắng đẹp
    let forcedDayPhase: number | null = null;
    (
      window as unknown as {
        __setCityDayPhase?: (phase: number | null) => void;
      }
    ).__setCityDayPhase = (phase: number | null) => {
      forcedDayPhase = phase;
    };
    let shipWakeAccumulator = 0;
    let highTideFoamAccumulator = 0;

    const clearContextLostTimer = () => {
      if (contextLostFallbackTimer !== null) {
        window.clearTimeout(contextLostFallbackTimer);
        contextLostFallbackTimer = null;
      }
    };

    const scheduleNextFrame = () => {
      if (isDisposed || isContextLost || fallbackActive || document.hidden) {
        return;
      }
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    const switchToCanvasFallbackAfterContextLoss = () => {
      if (isDisposed || fallbackActive) return;
      fallbackActive = true;
      releaseLens();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearContextLostTimer();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onWindowResizeFallback);
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      fallbackCleanup = mountFallback();
    };

    const onWebglContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      clearContextLostTimer();
      // Nếu trình duyệt không tự khôi phục context trong 2.5s, chuyển mượt sang Canvas 2D Isometric
      contextLostFallbackTimer = window.setTimeout(() => {
        if (!isDisposed && isContextLost && !fallbackActive) {
          switchToCanvasFallbackAfterContextLoss();
        }
      }, 2500);
    };

    const onWebglContextRestored = () => {
      if (isDisposed || fallbackActive) return;
      clearContextLostTimer();
      isContextLost = false;
      clock.getDelta();
      scheduleNextFrame();
    };

    const onVisibilityChange = () => {
      if (isDisposed || isContextLost || fallbackActive) return;
      if (document.hidden) {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
      } else {
        clock.getDelta();
        scheduleNextFrame();
      }
    };

    renderer.domElement.addEventListener(
      'webglcontextlost',
      onWebglContextLost,
      false
    );
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      onWebglContextRestored,
      false
    );
    document.addEventListener('visibilitychange', onVisibilityChange);

    function afterDraw(cb: () => void) {
      if (isDisposed || isContextLost || fallbackActive || document.hidden) {
        return;
      }
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || gl.isContextLost()) {
        return;
      }
      const sync = gl.fenceSync
        ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        : null;
      gl.flush();
      const poll = () => {
        if (isDisposed || isContextLost || fallbackActive || document.hidden) {
          if (sync && !gl.isContextLost()) gl.deleteSync(sync);
          return;
        }
        if (gl.isContextLost()) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateDayNightCycleAndStreetlights(dt: number, season: string) {
      if (forcedDayPhase !== null) {
        dayPhase = ((forcedDayPhase % 1) + 1) % 1;
      } else {
        dayPhase = (dayPhase + dt / DAY_NIGHT_CYCLE_SECONDS) % 1.0;
      }

      let nightFactor = 0;
      let sunAngle = Math.PI * 0.35;
      let keyIntensity = 1.85;
      let hemiIntensity = 0.85;
      let rimIntensity = 0.55;
      let envIntensity = 0.85;
      let exposure = 1.08;

      if (dayPhase < 0.45) {
        // Sáng (0.0–0.45): Nắng vàng trắng, HemisphereLight xanh trời
        const t = dayPhase / 0.45;
        horizonColor.copy(_colDaySky);
        keyLight.color.copy(_colDaySun);
        hemiLight.color.copy(_colDayHemiSky);
        hemiLight.groundColor.copy(_colDayHemiGround);
        sunAngle = THREE.MathUtils.lerp(0.55, 2.35, t);
        keyIntensity = 1.85;
        hemiIntensity = 0.85;
        rimIntensity = 0.55;
        envIntensity = 0.85;
        exposure = 1.08;
        nightFactor = 0;
      } else if (dayPhase < 0.6) {
        // Hoàng hôn (0.45–0.60): Góc DirectionalLight hạ thấp đổ bóng dài, ánh sáng cam ấm, chuyển dần sang đêm (#060b16)
        const t = (dayPhase - 0.45) / 0.15;
        if (t < 0.5) {
          horizonColor.lerpColors(_colDaySky, _colSunsetSky, t * 2);
          keyLight.color.lerpColors(_colDaySun, _colSunsetSun, t * 2);
          hemiLight.color.lerpColors(_colDayHemiSky, _colSunsetHemiSky, t * 2);
        } else {
          horizonColor.lerpColors(_colSunsetSky, _colNightSky, (t - 0.5) * 2);
          keyLight.color.lerpColors(_colSunsetSun, _colNightMoon, (t - 0.5) * 2);
          hemiLight.color.lerpColors(
            _colSunsetHemiSky,
            _colNightHemiSky,
            (t - 0.5) * 2
          );
        }
        hemiLight.groundColor.lerpColors(
          _colDayHemiGround,
          _colNightHemiGround,
          t
        );
        sunAngle = THREE.MathUtils.lerp(2.35, 2.92, t);
        keyIntensity = THREE.MathUtils.lerp(1.75, 0.14, t);
        hemiIntensity = THREE.MathUtils.lerp(0.8, 0.12, t);
        rimIntensity = THREE.MathUtils.lerp(0.5, 0.1, t);
        envIntensity = THREE.MathUtils.lerp(0.85, 0.08, t);
        exposure = THREE.MathUtils.lerp(1.08, 0.85, t);
        nightFactor = t;
      } else if (dayPhase < 0.9) {
        // Đêm (0.60–0.90):
        // - scene.environmentIntensity = 0.08 (tránh IBL chiếu sáng cả bàn cờ 18x18 như ban ngày)
        // - hemiLight.intensity = 0.12
        // - các đèn phụ (rimLight, keyLight mặt trăng) <= 0.15
        // - FogExp2 & background đồng bộ màu nền đêm (#060b16)
        // - renderer.toneMappingExposure = 0.85 để mặt đất, cây xanh và vỏ nhà tối xuống rõ rệt
        horizonColor.copy(_colNightSky);
        keyLight.color.copy(_colNightMoon);
        hemiLight.color.copy(_colNightHemiSky);
        hemiLight.groundColor.copy(_colNightHemiGround);
        sunAngle = 1.15;
        keyIntensity = 0.14;
        hemiIntensity = 0.12;
        rimIntensity = 0.1;
        envIntensity = 0.08;
        exposure = 0.85;
        nightFactor = 1.0;
      } else {
        // Bình minh (0.90–1.0): Chuyển dần về sáng
        const t = (dayPhase - 0.9) / 0.1;
        if (t < 0.5) {
          horizonColor.lerpColors(_colNightSky, _colDawnSky, t * 2);
          keyLight.color.lerpColors(_colNightMoon, _colDawnSun, t * 2);
        } else {
          horizonColor.lerpColors(_colDawnSky, _colDaySky, (t - 0.5) * 2);
          keyLight.color.lerpColors(_colDawnSun, _colDaySun, (t - 0.5) * 2);
        }
        hemiLight.color.lerpColors(_colNightHemiSky, _colDayHemiSky, t);
        hemiLight.groundColor.lerpColors(
          _colNightHemiGround,
          _colDayHemiGround,
          t
        );
        sunAngle = THREE.MathUtils.lerp(0.28, 0.55, t);
        keyIntensity = THREE.MathUtils.lerp(0.14, 1.85, t);
        hemiIntensity = THREE.MathUtils.lerp(0.12, 0.85, t);
        rimIntensity = THREE.MathUtils.lerp(0.1, 0.55, t);
        envIntensity = THREE.MathUtils.lerp(0.08, 0.85, t);
        exposure = THREE.MathUtils.lerp(0.85, 1.08, t);
        nightFactor = 1 - t;
      }

      // [VIS-3D-2026.12] Điều biến khí quyển theo mùa (Mùa Mưa Bão: giảm nắng, sương mù ẩm, giảm roughness mặt đường xuống 40%)
      const targetWetness =
        season === 'monsoon' ? 1.0 : season === 'high_tide' ? 0.35 : 0.0;
      if (Math.abs(currentRoadWetness - targetWetness) > 0.004) {
        currentRoadWetness = THREE.MathUtils.lerp(
          currentRoadWetness,
          targetWetness,
          Math.min(1, dt * 1.8)
        );
        updateRoadWeatherWetness(currentRoadWetness);
      }
      if (season === 'monsoon') {
        keyIntensity *= 0.68;
        hemiIntensity *= 0.92;
        _scratchColorB
          .setHex(0x324b63)
          .lerp(_colNightSky, nightFactor * 0.85);
        horizonColor.lerp(_scratchColorB, 0.36);
        sceneFog.density = THREE.MathUtils.lerp(
          sceneFog.density,
          0.0115,
          Math.min(1, dt * 2.5)
        );
      } else if (season === 'high_tide') {
        keyIntensity *= 0.82;
        sceneFog.density = THREE.MathUtils.lerp(
          sceneFog.density,
          0.0094,
          Math.min(1, dt * 2.5)
        );
      } else {
        sceneFog.density = THREE.MathUtils.lerp(
          sceneFog.density,
          0.0082,
          Math.min(1, dt * 2.5)
        );
      }

      // [VIS-3D-2026.12] Quỹ đạo Mặt Trời & ánh trăng biến thiên mượt theo chu kỳ ngày trong tháng (N1–N30)
      const solarOrbit = computeMonthlySolarOrbitOffsets(
        stateRef.current.day || 1
      );
      if (nightFactor > 0.1) {
        keyIntensity += nightFactor * solarOrbit.lunarGlowRatio * 0.08;
        rimIntensity += nightFactor * solarOrbit.lunarGlowRatio * 0.04;
      }

      const sunRadius = 54;
      const orbitedSunAngle = sunAngle + solarOrbit.azimuthOffsetRad;
      // Bám sát shadow camera target theo tâm nhìn camera (lượng tử 1.0 đơn vị tránh nhấp nháy texel bóng đổ)
      const snapTargetX = Math.max(
        -22,
        Math.min(22, Math.round(controls.target.x))
      );
      const snapTargetZ = Math.max(
        -22,
        Math.min(22, Math.round(controls.target.z))
      );
      keyLight.target.position.set(snapTargetX, 0, snapTargetZ);
      const sunOffsetX = Math.cos(orbitedSunAngle) * sunRadius;
      const sunOffsetY = Math.max(12, Math.sin(orbitedSunAngle) * sunRadius);
      const sunOffsetZ = solarOrbit.zOffsetWorld;
      keyLight.position.set(
        snapTargetX + sunOffsetX,
        sunOffsetY,
        snapTargetZ + sunOffsetZ
      );

      if (keyLight.castShadow) {
        const camDist = camera.position.distanceTo(controls.target);
        const desiredHalfExtent = Math.max(18, Math.min(42, camDist * 0.56));
        if (Math.abs(desiredHalfExtent - currentShadowHalfExtent) > 1.5) {
          currentShadowHalfExtent = desiredHalfExtent;
          keyLight.shadow.camera.left = -desiredHalfExtent;
          keyLight.shadow.camera.right = desiredHalfExtent;
          keyLight.shadow.camera.top = desiredHalfExtent;
          keyLight.shadow.camera.bottom = -desiredHalfExtent;
          keyLight.shadow.camera.updateProjectionMatrix();
        }
      }

      keyLight.intensity = keyIntensity * (1 + 0.21 * (1 - nightFactor));
      hemiLight.intensity = hemiIntensity * (1 + 0.13 * (1 - nightFactor));
      rimLight.intensity = rimIntensity;
      scene.environmentIntensity = envIntensity;
      renderer.toneMappingExposure = exposure;
      sceneFog.color.copy(horizonColor);

      // Đồng bộ mặt nước PBR gợn sóng động, Fresnel & lóa sáng mặt trời với chu kỳ Ngày / Đêm
      if (reflectiveWater.visible) {
        waterNormalTex.offset.x = (waterNormalTex.offset.x + dt * 0.045) % 1;
        waterNormalTex.offset.y = (waterNormalTex.offset.y + dt * 0.028) % 1;
        waterShaderUniforms.uWaterTime.value += dt;
        waterShaderUniforms.uNightFactor.value = nightFactor;
        waterShaderUniforms.uSunDir.value
          .set(sunOffsetX, sunOffsetY, sunOffsetZ)
          .normalize();
        _scratchColorB
          .setHex(season === 'monsoon' ? 0x0c4a6e : 0x0369a1)
          .lerp(_colNightSky, nightFactor * 0.72);
        reflectiveWaterMat.color.copy(_scratchColorB);
        reflectiveWaterMat.envMapIntensity = THREE.MathUtils.lerp(
          season === 'monsoon' ? 1.05 : 1.4,
          0.35,
          nightFactor
        );
      }

      // Cập nhật mượt emissiveIntensity của cửa sổ tòa nhà, bóng đèn đường và đèn pha/đèn hậu phương tiện
      updateCityLightsEmissiveIntensity(nightFactor);
      instancedTraffic.updateNightFactor(nightFactor);

      // Streetlight PointLight Pool (tối đa 6 đèn gần tâm nhìn camera nhất, tắt ở mức đồ họa Thấp)
      const activeQualitySpec =
        visualCaps[graphicQualityRef.current] ??
        visualCaps.medium;
      let activePoolLights = 0;
      if (
        activeQualitySpec.enableStreetlightPool &&
        nightFactor > 0.12 &&
        streetlightAnchors.length > 0
      ) {
        const cx = controls.target.x;
        const cz = controls.target.z;
        for (let i = 0; i < streetlightAnchors.length; i++) {
          const a = streetlightAnchors[i];
          const dx = a.x - cx;
          const dz = a.z - cz;
          a.distSq = dx * dx + dz * dz;
        }
        streetlightAnchors.sort((a, b) => a.distSq - b.distSq);

        const count = Math.min(STREETLIGHT_POOL_SIZE, streetlightAnchors.length);
        for (let i = 0; i < STREETLIGHT_POOL_SIZE; i++) {
          const pl = streetlightPool[i];
          if (i < count) {
            const anchor = streetlightAnchors[i];
            pl.position.set(anchor.x, anchor.y - 0.08, anchor.z);
            pl.intensity = nightFactor * 1.65;
            pl.visible = true;
            activePoolLights++;
          } else {
            pl.intensity = 0;
            pl.visible = false;
          }
        }
      } else {
        for (let i = 0; i < STREETLIGHT_POOL_SIZE; i++) {
          streetlightPool[i].intensity = 0;
          streetlightPool[i].visible = false;
        }
      }

      if (container) {
        container.dataset.dayPhase = dayPhase.toFixed(2);
        container.dataset.activeStreetlightPool = String(activePoolLights);
        container.dataset.environmentIntensity = envIntensity.toFixed(2);
        container.dataset.hemiIntensity = hemiIntensity.toFixed(2);
        container.dataset.rimIntensity = rimIntensity.toFixed(2);
        container.dataset.toneMappingExposure = exposure.toFixed(2);
      }
    }

    // Project the same tile surface used by raycasting. The SVG never receives
    // input and remains crisp at all DPR and tilt-shift settings.
    const projectedGuide = new THREE.Vector3();
    const corners = [[-1,-1],[1,-1],[1,1],[-1,1]];
    let lastGuideFocus = guideRef.current.focus;
    let lastGuidePoints = '';
    function updateGuideMarker() {
      const layer = guideLayer.current;
      if (!layer) return;
      const {target,focus} = guideRef.current;
      const tile = target && tileBaseMeshes[target.z]?.[target.x];
      const recenter = focus !== lastGuideFocus;
      lastGuideFocus = focus;
      if (!tile || stateRef.current.mode !== 'playing') {
        if (layer.style.display !== 'none') layer.style.display='none';
        return;
      }
      const {x,y,z} = tile.position;
      if (recenter) {
        focusLerpTarget = new THREE.Vector3(x,0,z);
        isFocusLerping = true;
      }
      const width = renderer.domElement.clientWidth;
      const height = renderer.domElement.clientHeight;
      camera.updateMatrixWorld();
      projectedGuide.set(x,y+0.175,z).project(camera);
      if (Math.abs(projectedGuide.z)>1 || Math.abs(projectedGuide.x)>1 || Math.abs(projectedGuide.y)>1) {
        layer.style.display='none';
        return;
      }
      const cx = (1+projectedGuide.x)*width/2;
      const cy = (1-projectedGuide.y)*height/2;
      const half = TILE_WORLD_SIZE*0.46;
      let points = '';
      for (const [dx,dz] of corners) {
        projectedGuide.set(x+half*dx,y+0.175,z+half*dz).project(camera);
        points += ((1+projectedGuide.x)*width/2).toFixed(1)+','+
          ((1-projectedGuide.y)*height/2).toFixed(1)+' ';
      }
      if (points !== lastGuidePoints) {
        lastGuidePoints = points;
        guideOutline.current?.setAttribute('points',points);
        guidePin.current?.setAttribute('transform',`translate(${cx} ${cy})`);
      }
      if (layer.style.display!=='block') layer.style.display='block';
    }

    function tick() {
      if (isDisposed || isContextLost || fallbackActive || document.hidden) {
        return;
      }
      if (renderer.getContext().isContextLost()) {
        isContextLost = true;
        return;
      }
      const rawDt = clock.getDelta();
      const dt = Math.min(rawDt, 0.05);
      const currentState = stateRef.current;
      const tier = graphicQualityRef.current;
      const cap = dprLimit(tier,window.devicePixelRatio,isTouch || isSoftwareGl);
      const nextRatio = isSoftwareGl ? 1 : adaptive.sample(rawDt,cap);
      if (Math.abs(renderer.getPixelRatio()-nextRatio)>0.005) renderer.setPixelRatio(nextRatio);
      const nextDetail = chooseDetail(detail,camera.position.distanceTo(controls.target),tier==='low');
      if(nextDetail !== detail){
        detail=nextDetail;
        rebuildSceneTiles(currentState.grid,currentState.season);
      }
      const viewing = viewRef.current && currentState.mode !== 'title';
      const settings = lensSettings(graphicQualityRef.current, viewing,
        heatmapModeRef.current !== 'none', currentState.selectedTool === 'inspect',
        camera.position.distanceTo(controls.target), lensSupported);
      if (Math.abs(camera.fov - settings.fov) > 0.005) {
        camera.fov = THREE.MathUtils.damp(camera.fov,settings.fov,9,dt);
        camera.updateProjectionMatrix();
      }
      controls.dampingFactor = 1 - Math.exp(-6 * Math.max(dt,0.001));
      // 1. Chu kỳ Ngày / Đêm mượt mà (60s/vòng, độc lập với tick ngày) + Streetlight PointLight Pool
      updateDayNightCycleAndStreetlights(dt, currentState.season);

      // 2. Đồng bộ trạng thái 3D Ghost Preview & Va chạm
      if (
        previewMesh &&
        (currentState.mode !== 'playing' ||
          currentState.selectedTool === 'inspect' ||
          currentState.selectedTool === 'act_clearance' ||
          currentState.selectedTool === 'sub_drainage')
      ) {
        disposeGhostPreview();
      } else if (
        currentState.mode === 'playing' &&
        lastHoveredGridTile &&
        previewMesh &&
        previewMesh.visible
      ) {
        const check = canPlaceToolAtTile(
          currentState,
          lastHoveredGridTile.x,
          lastHoveredGridTile.z,
          currentState.selectedTool,
          false
        );
        if (!check.isGhostBuilding) {
          disposeGhostPreview();
        } else if (
          previewToolId !== currentState.selectedTool ||
          previewIsValid !== (check.allowed && !check.isColliding) ||
          previewIsColliding !== check.isColliding
        ) {
          updateGhostAtGridTile(lastHoveredGridTile, currentState.selectedTool);
        }
      }

      if (currentState.selectedTile && currentState.mode === 'playing') {
        const sx =
          currentState.selectedTile.x * TILE_WORLD_SIZE -
          halfBoard +
          TILE_WORLD_SIZE / 2;
        const sz =
          currentState.selectedTile.z * TILE_WORLD_SIZE -
          halfBoard +
          TILE_WORLD_SIZE / 2;
        selectedReticle.position.set(sx, 0.15, sz);
        const isFocusedSelected =
          focusedTileCoordsRef.current &&
          focusedTileCoordsRef.current.x === currentState.selectedTile.x &&
          focusedTileCoordsRef.current.z === currentState.selectedTile.z;
        const pulseScale = isFocusedSelected
          ? 1.05 + Math.sin(weatherAnimClock * 5) * 0.12
          : 1.0;
        selectedReticle.scale.set(pulseScale, pulseScale, 1);
        selectedReticle.visible = true;
      } else {
        selectedReticle.visible = false;
      }

      if (currentState.mode === 'title') {
        controls.enabled = false;
        titleOrbitAngle += dt * 0.16;
        const targetCamX = Math.sin(titleOrbitAngle) * 38;
        const targetCamZ = Math.cos(titleOrbitAngle) * 38;
        const dampAlpha = 1 - Math.exp(-4 * dt);
        camera.position.x = THREE.MathUtils.lerp(
          camera.position.x,
          targetCamX,
          dampAlpha
        );
        camera.position.y = THREE.MathUtils.lerp(camera.position.y, 26, dampAlpha);
        camera.position.z = THREE.MathUtils.lerp(
          camera.position.z,
          targetCamZ,
          dampAlpha
        );
        camera.lookAt(0, 1.5, 0);
      } else if (currentState.mode === 'playing') {
        controls.enabled = true;

        const panSpeed = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target)*0.36, 6, 36);
        panInput.setScalar(0);
        const forward = _scratchVec3
          .set(0, 0, -1)
          .applyQuaternion(camera.quaternion);
        forward.y = 0;
        forward.normalize();
        const right = _scratchRightVec3
          .set(-forward.z, 0, forward.x)
          .normalize();

        const anyWasdPan =
          keyboardInput.isHeld('KeyW') ||
          keyboardInput.isHeld('ArrowUp') ||
          keyboardInput.isHeld('KeyS') ||
          keyboardInput.isHeld('ArrowDown') ||
          keyboardInput.isHeld('KeyA') ||
          keyboardInput.isHeld('ArrowLeft') ||
          keyboardInput.isHeld('KeyD') ||
          keyboardInput.isHeld('ArrowRight');
        if (anyWasdPan && isFocusLerping) {
          isFocusLerping = false;
          focusLerpTarget = null;
        }

        if (keyboardInput.isHeld('KeyW') || keyboardInput.isHeld('ArrowUp')) panInput.add(forward);
        if (keyboardInput.isHeld('KeyS') || keyboardInput.isHeld('ArrowDown')) panInput.sub(forward);
        if (keyboardInput.isHeld('KeyA') || keyboardInput.isHeld('ArrowLeft')) panInput.sub(right);
        if (keyboardInput.isHeld('KeyD') || keyboardInput.isHeld('ArrowRight')) panInput.add(right);
        panInput.normalize().multiplyScalar(panSpeed);
        panVelocity.lerp(panInput,1-Math.exp(-15*dt));
        if (isFocusLerping || panVelocity.lengthSq() < 0.001) panVelocity.setScalar(0);
        controls.target.addScaledVector(panVelocity,dt);
        camera.position.addScaledVector(panVelocity,dt);

        if (isFocusLerping && focusLerpTarget) {
          const lerpAlpha = 1 - Math.exp(-6.5 * dt);
          _scratchVec3
            .copy(controls.target)
            .lerp(focusLerpTarget, lerpAlpha)
            .sub(controls.target);
          controls.target.add(_scratchVec3);
          camera.position.add(_scratchVec3);
          if (controls.target.distanceToSquared(focusLerpTarget) < 0.0025) {
            _scratchVec3.copy(focusLerpTarget).sub(controls.target);
            controls.target.add(_scratchVec3);
            camera.position.add(_scratchVec3);
            isFocusLerping = false;
          }
        }

        if (cameraTrauma > 0.001) {
          const shake = cameraTrauma * cameraTrauma * 0.35;
          camera.position.x += (Math.random() - 0.5) * shake;
          camera.position.y += (Math.random() - 0.5) * shake;
          cameraTrauma = Math.max(0, cameraTrauma - dt * 2.8);
        }

        controls.update();

        ambienceUpdateAccumulator += dt;
        if (ambienceUpdateAccumulator >= 0.22) {
          ambienceUpdateAccumulator = 0;
          const focusX = lastHoveredGridTile
            ? lastHoveredGridTile.x
            : Math.floor((controls.target.x + halfBoard) / TILE_WORLD_SIZE);
          const focusZ = lastHoveredGridTile
            ? lastHoveredGridTile.z
            : Math.floor((controls.target.z + halfBoard) / TILE_WORLD_SIZE);
          const camDist = camera.position.distanceTo(controls.target);
          const profile = soundEngine.updateAmbienceFromCamera(
            currentState.grid,
            focusX,
            focusZ,
            currentState.metrics.population,
            camDist,
            {
              season: currentState.season,
              activeVehicleCount: instancedTraffic.activeCount,
              activePedestrianCount: instancedPedestrians.activeCount,
            }
          );
          if (container) {
            container.dataset.ambienceZone = profile.dominantZone;
            container.dataset.ambienceLabel = profile.zoneLabel;
          }
        }
      }

      const simDt = hitstopTimer > 0 ? 0 : dt;
      if (hitstopTimer > 0) {
        hitstopTimer = Math.max(0, hitstopTimer - dt);
      }

      if (currentState.mode === 'title' || currentState.mode === 'playing') {
        const speedFactor = Math.max(
          0.15,
          (currentState.metrics.trafficSpeedIndex ?? 100) / 100
        );

        // [VIS-TRAFFIC-PED-2026.14B] Cập nhật phương tiện & người đi bộ 3D InstancedMesh + Frustum culling
        instancedTraffic.update(simDt, speedFactor, currentState.grid, camera);
        instancedPedestrians.update(simDt, camera);

        // Cập nhật Tàu thủy di chuyển trên sông (chạy thông suốt dưới gầm cầu) + Hạt bọt nước trắng
        shipWakeAccumulator += simDt;
        const shouldEmitWake = shipWakeAccumulator >= 0.085;
        if (shouldEmitWake) {
          shipWakeAccumulator = 0;
        }

        const currentWaterSurfaceY =
          currentState.season === 'high_tide' ? -0.055 : -0.14;

        for (let i = 0; i < waterShips.length; i++) {
          const ship = waterShips[i];
          const sample = stepWaterShipAgent(ship.agent, simDt);
          const bobbingY = sample.y - (-0.24); // Giữ nguyên biên độ nhấp nhô sóng nhẹ quanh mặt nước ổn định
          ship.mesh.position.set(
            sample.x,
            currentWaterSurfaceY + bobbingY * 0.45,
            sample.z
          );
          ship.mesh.rotation.y = sample.yaw;
          ship.mesh.rotation.z = sample.roll;
          ship.mesh.rotation.x = sample.pitch;

          if (shouldEmitWake) {
            const wakeVx = -Math.sin(sample.yaw) * 0.45;
            const wakeVz = -Math.cos(sample.yaw) * 0.45;
            spawnWaterFoamParticle(
              sample.sternX,
              sample.sternZ,
              wakeVx,
              wakeVz,
              ship.agent.route.kind === 'cargo' ? 0.72 : 0.55,
              currentWaterSurfaceY
            );
          }
        }

        // Sinh hạt bọt nước tại khu vực nước dâng khi vào mùa Triều Cường (high_tide)
        if (
          currentState.season === 'high_tide' &&
          floodedWorldPositions.length > 0
        ) {
          highTideFoamAccumulator += simDt;
          if (highTideFoamAccumulator >= 0.14) {
            highTideFoamAccumulator = 0;
            const pick =
              floodedWorldPositions[
                Math.floor(Math.random() * floodedWorldPositions.length)
              ];
            if (pick) {
              spawnWaterFoamParticle(
                pick.x + (Math.random() - 0.5) * 1.6,
                pick.z + (Math.random() - 0.5) * 1.6,
                (Math.random() - 0.5) * 0.3,
                (Math.random() - 0.5) * 0.3,
                0.58,
                -0.04
              );
            }
          }
        }
      }

      // Cập nhật hiệu ứng thời tiết 3D theo mùa (Monsoon Rain · Dry Heat Haze · High Tide Water Ripples)
      weatherAnimClock += dt;
      const activeSeason = currentState.season;
      const isHighQualityRender = !isTouch && visualCaps[graphicQualityRef.current].tier === 'high';
      monsoonRainLines.visible = activeSeason === 'monsoon' && isHighQualityRender;
      dryHeatPoints.visible = activeSeason === 'dry';
      highTideRippleGroup.visible = activeSeason === 'high_tide';
      if (container) {
        container.dataset.weatherSeason = activeSeason;
        container.dataset.weatherEffect =
          activeSeason === 'monsoon'
            ? 'monsoon-rain'
            : activeSeason === 'high_tide'
            ? 'high-tide-ripples'
            : 'dry-heat-haze';
      }

      if (activeSeason === 'monsoon' && isHighQualityRender) {
        const posAttr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < RAIN_DROP_COUNT; i++) {
          const rm = rainMeta[i];
          rm.y -= rm.speed * dt;
          if (rm.y < 0.1) {
            rm.y = 23 + (i % 4) * 1.2;
            rm.x = ((i * 37 + Math.floor(weatherAnimClock * 11)) % 100) / 100 * (halfBoard * 2.2) - halfBoard * 1.1;
            rm.z = ((i * 71 + Math.floor(weatherAnimClock * 7)) % 100) / 100 * (halfBoard * 2.2) - halfBoard * 1.1;
          }
          const idx = i * 6;
          rainPositions[idx] = rm.x;
          rainPositions[idx + 1] = rm.y;
          rainPositions[idx + 2] = rm.z;
          rainPositions[idx + 3] = rm.x;
          rainPositions[idx + 4] = rm.y + 1.25;
          rainPositions[idx + 5] = rm.z;
        }
        posAttr.needsUpdate = true;
      } else if (activeSeason === 'dry') {
        const posAttr = heatGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < HEAT_MOTE_COUNT; i++) {
          const hm = heatMeta[i];
          hm.y += hm.speed * dt;
          if (hm.y > 12.5) hm.y = 0.35;
          const idx = i * 3;
          heatPositions[idx] =
            hm.baseX + Math.sin(weatherAnimClock * 1.5 + hm.phase) * 0.55;
          heatPositions[idx + 1] = hm.y;
          heatPositions[idx + 2] =
            hm.baseZ + Math.cos(weatherAnimClock * 1.2 + hm.phase) * 0.55;
        }
        posAttr.needsUpdate = true;
      } else if (activeSeason === 'high_tide') {
        for (let i = 0; i < RIPPLE_RING_COUNT; i++) {
          const rr = rippleRings[i];
          rr.phase = (rr.phase + dt * 0.45) % 1;
          const scale = 0.4 + rr.phase * 2.4;
          rr.mesh.scale.set(scale, 1, scale);
          rr.mat.opacity = (1 - rr.phase) * 0.52;
          if (floodedWorldPositions.length > 0 && i % 2 === 0) {
            const fp =
              floodedWorldPositions[i % floodedWorldPositions.length];
            rr.mesh.position.set(fp.x, 0.02, fp.z);
          } else {
            const rx = ((i * 5) % GRID_SIZE) * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
            const rz = (8 + (i % 2)) * TILE_WORLD_SIZE - halfBoard + TILE_WORLD_SIZE / 2;
            rr.mesh.position.set(rx, -0.08, rz);
          }
        }
      }

      // Item 4: Giọt nước 3D nhấp nhô nhẹ phía trên nóc các ô bị ngập
      if (activeFloodBeacons.length > 0) {
        for (let i = 0; i < activeFloodBeacons.length; i++) {
          const b = activeFloodBeacons[i];
          const bob = Math.sin(weatherAnimClock * 2.6 + b.phase) * 0.16;
          b.droplet.position.y = b.baseY + bob;
          b.droplet.rotation.y += dt * 1.2;
        }
      }

      // EA02: Pin định vị công trình 3D từ Bảng Cố Vấn xoay & nhấp nhô mượt mà
      if (buildingLocatorPin.group.visible) {
        buildingLocatorPin.group.position.y =
          locatorPinBaseY + Math.sin(weatherAnimClock * 4) * 0.15;
        buildingLocatorPin.group.rotation.y += dt * 2.2;
      }

      // Nhả khói công nghiệp nhẹ từ ống khói các nhà máy `ind_factory` đang vận hành
      if (
        currentState.mode === 'playing' &&
        factorySmokeAnchors.length > 0
      ) {
        smokeSpawnAccumulator += dt;
        if (smokeSpawnAccumulator >= 0.18) {
          smokeSpawnAccumulator = 0;
          const emitCount = Math.min(4, factorySmokeAnchors.length);
          for (let k = 0; k < emitCount; k++) {
            const anchor =
              factorySmokeAnchors[
                smokeAnchorCursor % factorySmokeAnchors.length
              ];
            smokeAnchorCursor =
              (smokeAnchorCursor + 1) % factorySmokeAnchors.length;
            spawnFactorySmokeParticle(anchor.x, anchor.y, anchor.z);
          }
        }
      }

      // Quay động các guồng quạt nước trên ao nuôi / bè cá trang trại thủy sản `agr_farm`
      if (currentState.mode === 'playing' && activePaddleWheels.length > 0) {
        for (let i = 0; i < activePaddleWheels.length; i++) {
          activePaddleWheels[i].rotation.x += dt * 3.8;
        }
      }

      // Di chuyển các hạt ánh sáng dọc đường cung luồng cung ứng nguyên liệu (0 allocation trong tick)
      if (activeSupplyArcs.length > 0) {
        supplyArcAnimClock += dt;
        for (let i = 0; i < activeSupplyArcs.length; i++) {
          const arc = activeSupplyArcs[i];
          for (let b = 0; b < arc.beads.length; b++) {
            const t =
              ((supplyArcAnimClock * arc.speed + arc.phaseOffset + b * 0.5) %
                1 +
                1) %
              1;
            arc.curve.getPoint(t, _scratchVec3);
            arc.beads[b].position.copy(_scratchVec3);
          }
        }
      }

      const minParticleY =
        currentState.season === 'high_tide' ? -0.09 : -0.25;
      let anyParticleUpdated = false;
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = particleData[i];
        if (!p.active) {
          _scratchVec3.set(0, -100, 0);
          _scratchScale.set(0.001, 0.001, 0.001);
          _scratchMat4.compose(_scratchVec3, _scratchQuat, _scratchScale);
          particleMesh.setMatrixAt(i, _scratchMat4);
          continue;
        }
        anyParticleUpdated = true;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vy -= p.gravity * dt;
        const progress = p.life / p.maxLife;
        let s: number;
        if (p.isSmoke) {
          // Khói phồng nhẹ khi bay lên và tan dần về cuối vòng đời
          const swell = progress < 0.45 ? 0.55 + (progress / 0.45) * 0.9 : 1.45 * (1 - (progress - 0.45) / 0.55);
          s = Math.max(0.04, swell * p.baseScale);
          _scratchVec3.set(p.x, Math.max(minParticleY, p.y), p.z);
          _scratchScale.set(s, s * 0.85, s);
        } else {
          s = Math.max(0.04, (1 - progress) * p.baseScale);
          _scratchVec3.set(p.x, Math.max(minParticleY, p.y), p.z);
          _scratchScale.set(s, s * 0.65, s);
        }
        _scratchMat4.compose(_scratchVec3, _scratchQuat, _scratchScale);
        particleMesh.setMatrixAt(i, _scratchMat4);
      }
      if (anyParticleUpdated) {
        particleMesh.instanceMatrix.needsUpdate = true;
      }

      updateGuideMarker();
      try {
        if (settings.blur > 0 && lensSupported) {
          try {
            lens ??= new MiniatureLens();
            lens.render(renderer,scene,camera,camera.position.distanceTo(controls.target),settings);
          } catch {
            lensSupported = false;
            releaseLens();
            renderer.render(scene,camera);
          }
        } else {
          if (!viewing || !LENS[graphicQualityRef.current].blur) releaseLens();
          renderer.render(scene,camera);
        }
      } catch {
        // Nếu GPU gặp sự cố đột ngột khi render, chuyển sang fallback 2D an toàn
        switchToCanvasFallbackAfterContextLoss();
        return;
      }

      scheduleNextFrame();
    }

    tick();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(resizeRafId);
      clearTimeout(frameId);
      clearContextLostTimer();
      clearTouchLongPress();
      disposeGhostPreview();

      if (fallbackCleanup) {
        fallbackCleanup();
        fallbackCleanup = null;
      }

      for (const group of tileStructGroupMap.values()) {
        disposeGroupResources(group);
        structuresGroup.remove(group);
      }
      tileStructGroupMap.clear();
      tileStateSignatureMap.clear();

      // Structures are already detached. Dispose the remaining per-instance
      // matrix and color buffers before their respective geometry owners.
      scene.traverse(obj=>{ if(obj instanceof THREE.InstancedMesh) obj.dispose(); });
      keyLight.shadow.dispose();
      instancedTraffic.dispose();
      scene.remove(instancedTraffic.group);
      instancedPedestrians.dispose();
      scene.remove(instancedPedestrians.group);
      while (waterShipGroup.children.length > 0) {
        const child = waterShipGroup.children[0];
        disposeGroupResources(child);
        waterShipGroup.remove(child);
      }
      while (roadSnapPreviewGroup.children.length > 0) {
        const child = roadSnapPreviewGroup.children[0];
        disposeGroupResources(child);
        roadSnapPreviewGroup.remove(child);
      }
      clearSupplyArcGroup();
      supplyPulseGeo.dispose();
      supplySourceRingGeo.dispose();

      outerTerrain.geometry.dispose();
      (outerTerrain.material as THREE.Material).dispose();
      hillGeo.dispose();
      hillMat.dispose();
      treeTrunkGeo.dispose();
      treeTrunkMat.dispose();
      treeCrownGeo.dispose();
      treeCrownMat.dispose();
      gridLinesGeo.dispose();
      gridLinesMat.dispose();
      reflectiveWater.geometry.dispose();
      reflectiveWaterMat.dispose();
      tileGeo.dispose();
      Object.values(sharedTileMaterials).forEach((m) => m.dispose());
      floodGeo.dispose();
      floodMat.dispose();
      floodDropletSphereGeo.dispose();
      floodDropletConeGeo.dispose();
      floodDropletBodyMat.dispose();
      floodDropletOutlineMat.dispose();
      reservedBorderGeo.dispose();
      reservedPostGeo.dispose();
      reservedCyanMat.dispose();
      reservedAmberMat.dispose();
      for (const row of auctionBadgeSprites) {
        for (const sprite of row) {
          if (sprite) {
            const mat = sprite.material as THREE.SpriteMaterial;
            if (mat.map) mat.map.dispose();
            mat.dispose();
          }
        }
      }
      reticleGeo.dispose();
      (hoverReticle.material as THREE.Material).dispose();
      (selectedReticle.material as THREE.Material).dispose();
      culvertCovGeo.dispose();
      culvertCovMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      rainGeo.dispose();
      rainMat.dispose();
      heatGeo.dispose();
      heatMat.dispose();
      rippleRingGeo.dispose();
      for (const rr of rippleRings) {
        rr.mat.dispose();
      }
      releaseLens();
      envRenderTarget.dispose();
      buildingLocatorPin.dispose();
      scene.remove(buildingLocatorPin.group);

      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', onWindowResizeFallback);
      }
      controls.removeEventListener('start', onControlsUserStart);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubscribeKeyboardReset();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        onWebglContextLost
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onWebglContextRestored
      );
      controls.dispose();
      releaseAssets();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <>
      <div
        ref={mountRef}
        data-testid="city-viewport-container"
        className="fixed inset-0 w-full h-full overflow-hidden touch-none bg-[#0c141d]"
      />
      <svg ref={guideLayer} aria-hidden="true" data-testid="guide-map-target"
        className="guide-map-target">
        <polygon ref={guideOutline} fill="#2dd4bf" fillOpacity=".28" stroke="#99f6e4"
          strokeWidth="2.5" strokeLinejoin="round"/>
        <g ref={guidePin}>
          <circle r="4" fill="white" stroke="#064e3b" strokeWidth="2"/>
          <g className="guide-arrow">
            <path d="M0 -10 L-13 -24 Q-15 -27 -11 -27 H-6 V-39 H6 V-27 H11 Q15 -27 13 -24 Z"
              fill="#5eead4" stroke="#052e2b" strokeWidth="2" strokeLinejoin="round"/>
          </g>
        </g>
      </svg>
      {/* Lớp phủ hiệu ứng thời tiết động trên khung nhìn 3D (Dynamic Visual Weather Effect Layer) */}
      <div
        data-testid="weather-effect-layer"
        data-season={gameState.season}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-[5] overflow-hidden"
      >
        {gameState.season === 'dry' && (
          <div
            data-testid="weather-dry-heathaze"
            className="absolute inset-0 weather-dry-heathaze-layer"
          />
        )}
        {gameState.season === 'high_tide' && (
          <div
            data-testid="weather-hightide-ripples"
            className="absolute inset-0"
          >
            <svg
              viewBox="0 0 1280 720"
              preserveAspectRatio="none"
              className="w-full h-full opacity-55"
            >
              <g stroke="rgba(125, 211, 252, 0.38)" fill="none" strokeWidth="1.5">
                <ellipse
                  cx="360"
                  cy="410"
                  rx="76"
                  ry="28"
                  className="weather-hightide-ripple-ring"
                />
                <ellipse
                  cx="640"
                  cy="435"
                  rx="92"
                  ry="34"
                  className="weather-hightide-ripple-ring"
                  style={{ animationDelay: '1.1s' }}
                />
                <ellipse
                  cx="910"
                  cy="395"
                  rx="80"
                  ry="30"
                  className="weather-hightide-ripple-ring"
                  style={{ animationDelay: '2.2s' }}
                />
              </g>
            </svg>
          </div>
        )}
      </div>
      {/* Item 3: Pill nổi hiển thị lý do đặt công trình (PlacementStatusResult.reason) */}
      <div
        ref={placementPillRef}
        data-testid="placement-reason-pill"
        aria-hidden="true"
        className="fixed z-[6] pointer-events-none max-w-[300px] -translate-x-1/2 -translate-y-full rounded-full border-2 bg-slate-950/90 px-3 py-1 text-center text-[11px] font-bold leading-snug backdrop-blur-sm"
        style={{ display: 'none', left: 0, top: 0 }}
      />
    </>
  );
};
