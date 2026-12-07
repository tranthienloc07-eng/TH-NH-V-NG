import * as THREE from 'three';
import {
  computeTargetPedestrianCount,
  computeTargetVehicleCount,
  GRAPHICS_QUALITY_CAPS,
  GRID_SIZE,
  PEDESTRIAN_DOOR_APPROACH_TILES,
  PEDESTRIAN_DOOR_DESPAWN_SECONDS,
  PEDESTRIAN_SIDEWALK_OFFSET_TILES,
  ROAD_CURB_ELEVATION_UNITS,
  VEHICLE_MIX_SPEC,
  VEHICLE_PORTAL_APPROACH_TILES,
  VEHICLE_PORTAL_DESPAWN_SECONDS,
} from './constants';
import { TILE_WORLD_SIZE } from './models3d';
import {
  getRoadSurfaceYAndPitch,
  sampleRouteAtDistance,
  VehicleSplineRoute,
} from './roadVehiclePaths';
import { GraphicsQualityTier, TileData, TileType, VehicleType } from './types';

// Pre-allocated zero-GC scratch math objects for per-frame InstancedMesh updates
const _mat = new THREE.Matrix4();
const _partMat = new THREE.Matrix4();
const _localMat = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _partEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _partQuat = new THREE.Quaternion();
const _partPos = new THREE.Vector3();
const _partScale = new THREE.Vector3(1, 1, 1);
const _projScreen = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _cullPt = new THREE.Vector3();
const _color = new THREE.Color();
const _zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);

const MAX_VEHICLES_ABS = GRAPHICS_QUALITY_CAPS.high.maxVehicles; // 320
const MAX_PEDS_ABS = GRAPHICS_QUALITY_CAPS.high.maxPedestrians; // 450

const HALF_BOARD = (GRID_SIZE * TILE_WORLD_SIZE) / 2;

export interface BuildingRoadPortal {
  buildingX: number;
  buildingZ: number;
  buildingType: TileType;
  roadX: number;
  roadZ: number;
  /** World X/Z right at the building gate / doorway facing the road */
  portalX: number;
  portalZ: number;
  /** World X/Z on the road edge/sidewalk adjacent to the doorway */
  curbX: number;
  curbZ: number;
  /** Yaw facing FROM road INTO the building entrance */
  intoDoorYaw: number;
}

const ROAD_TILE_TYPES = new Set<TileType>([
  'road_alley',
  'road_urban',
  'road_ring',
  'road_highway',
]);

const NON_PORTAL_TYPES = new Set<TileType>([
  'empty_land',
  'lowland_marsh',
  'river_water',
  'road_alley',
  'road_urban',
  'road_ring',
  'road_highway',
  'park',
]);

const BUS_ORIGIN_TYPES = new Set<TileType>(['res_low', 'res_mid', 'res_high']);
const BUS_DEST_TYPES = new Set<TileType>([
  'pub_school',
  'priv_school',
  'national_university',
  'pub_hospital',
  'priv_hospital',
  'pub_edu_med',
  'com_mall',
]);
const TRUCK_ORIGIN_TYPES = new Set<TileType>([
  'agr_farm',
  'ind_food',
  'ind_factory',
  'ind_fdi',
]);
const TRUCK_DEST_TYPES = new Set<TileType>([
  'com_market',
  'com_mall',
  'infra_train_station',
  'gateway_port',
  'gateway_station',
]);

export function tileToWorldCenter(tx: number, tz: number): { x: number; z: number } {
  return {
    x: tx * TILE_WORLD_SIZE - HALF_BOARD + TILE_WORLD_SIZE * 0.5,
    z: tz * TILE_WORLD_SIZE - HALF_BOARD + TILE_WORLD_SIZE * 0.5,
  };
}

/**
 * Tìm toàn bộ cổng/cửa công trình đã xây dựng tiếp giáp với ô đường bộ (4 hướng N/S/E/W).
 */
export function findBuildingRoadPortals(grid: TileData[][]): BuildingRoadPortal[] {
  const portals: BuildingRoadPortal[] = [];
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const dirs = [
    { dx: 0, dz: -1 },
    { dx: 0, dz: 1 },
    { dx: -1, dz: 0 },
    { dx: 1, dz: 0 },
  ];
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = grid[z][x];
      if (
        !tile ||
        NON_PORTAL_TYPES.has(tile.type) ||
        (tile.constructionRemainingDays ?? 0) > 0
      ) {
        continue;
      }
      for (const d of dirs) {
        const rx = x + d.dx;
        const rz = z + d.dz;
        if (rx < 0 || rx >= cols || rz < 0 || rz >= rows) continue;
        const nb = grid[rz][rx];
        if (!nb || !ROAD_TILE_TYPES.has(nb.type) || nb.type === 'road_highway') {
          continue;
        }
        const bWorld = tileToWorldCenter(x, z);
        const rWorld = tileToWorldCenter(rx, rz);
        // Cửa nằm sát ranh công trình hướng về phía đường (0.44 ô từ tâm công trình)
        const portalX = bWorld.x + d.dx * TILE_WORLD_SIZE * 0.44;
        const portalZ = bWorld.z + d.dz * TILE_WORLD_SIZE * 0.44;
        // Điểm vỉa hè tương ứng trên ô đường (0.38 ô từ tâm đường về phía công trình)
        const curbX = rWorld.x - d.dx * TILE_WORLD_SIZE * PEDESTRIAN_SIDEWALK_OFFSET_TILES;
        const curbZ = rWorld.z - d.dz * TILE_WORLD_SIZE * PEDESTRIAN_SIDEWALK_OFFSET_TILES;
        const intoDoorYaw = Math.atan2(portalX - curbX, portalZ - curbZ);
        portals.push({
          buildingX: x,
          buildingZ: z,
          buildingType: tile.type,
          roadX: rx,
          roadZ: rz,
          portalX,
          portalZ,
          curbX,
          curbZ,
          intoDoorYaw,
        });
        break; // Mỗi công trình lấy 1 cổng chính gần nhất để gọn đẹp
      }
    }
  }
  return portals;
}

/**
 * Chia quota 4 loại xe đúng tỷ lệ 45% xe máy / 30% ô tô / 10% xe buýt / 15% xe tải (largest-remainder).
 */
export function allocateVehicleMixQuotas(
  targetCount: number,
  availableKinds: VehicleType[] = ['motorbike', 'car', 'bus', 'truck']
): Record<VehicleType, number> {
  const quotas: Record<VehicleType, number> = {
    motorbike: 0,
    car: 0,
    bus: 0,
    truck: 0,
  };
  const safeTarget = Math.max(0, Math.floor(targetCount));
  if (safeTarget === 0 || availableKinds.length === 0) return quotas;

  const totalWeight = availableKinds.reduce(
    (sum, k) => sum + (VEHICLE_MIX_SPEC[k]?.weightPercent ?? 0),
    0
  );
  let allocated = 0;
  const rems: { kind: VehicleType; rem: number }[] = [];
  for (const k of availableKinds) {
    const exact =
      (safeTarget * (VEHICLE_MIX_SPEC[k]?.weightPercent ?? 0)) /
      Math.max(1, totalWeight);
    const base = Math.floor(exact);
    quotas[k] = base;
    allocated += base;
    rems.push({ kind: k, rem: exact - base });
  }
  rems.sort((a, b) => b.rem - a.rem);
  let idx = 0;
  while (allocated < safeTarget && rems.length > 0) {
    quotas[rems[idx % rems.length].kind] += 1;
    allocated += 1;
    idx += 1;
  }
  return quotas;
}

/**
 * Tính hệ số thu nhỏ mượt (1.0 -> 0.0) khi xe vào cổng/gara hoặc người đi bộ bước vào cửa nhà.
 */
export function computePortalDespawnScale(
  elapsedSec: number,
  durationSec: number
): number {
  if (durationSec <= 0) return 0;
  const t = Math.max(0, Math.min(1, elapsedSec / durationSec));
  // Smoothstep easing xuống 0
  const eased = t * t * (3 - 2 * t);
  return Number(Math.max(0, 1 - eased).toFixed(4));
}

/**
 * Hoạt ảnh góc vung chân người đi bộ đồng bộ tốc độ di chuyển: sin(time * speed + phase).
 */
export function computePedestrianStrideAngle(
  timeSec: number,
  speed: number,
  phase: number,
  maxAmplitudeRad = 0.58
): number {
  return Math.sin(timeSec * speed * 4.4 + phase) * maxAmplitudeRad;
}

function lerpAngle(current: number, target: number, alpha: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, Math.max(0, alpha));
}

function createSeededRand(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. INSTANCED TRAFFIC SYSTEM (Tối đa 320 xe, 4 chủng loại, vào cổng thu nhỏ 0.35s)
// ═════════════════════════════════════════════════════════════════════════════

interface TrafficAgent {
  kind: VehicleType;
  route: VehicleSplineRoute;
  distance: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  phase: 'spawning' | 'driving' | 'entering_portal';
  phaseTimer: number;
  scale: number;
  originPortal: BuildingRoadPortal | null;
  destinationPortal: BuildingRoadPortal | null;
  colorIndex: number;
  slotIndex: number;
  tripCooldown: number;
}

const MOTO_COLORS = [0xef4444, 0x10b981, 0x3b82f6, 0xf59e0b, 0x06b6d4, 0xe2e8f0];
const CAR_COLORS = [
  0xf8fafc, 0x1e293b, 0x94a3b8, 0x2563eb, 0xdc2626, 0x0f766e, 0xd97706, 0x475569,
];
const BUS_COLORS = [0x0284c7, 0x059669, 0x0ea5e9, 0xd97706];
const TRUCK_CARGO_COLORS = [0xf1f5f9, 0x38bdf8, 0xf59e0b, 0x22c55e, 0x94a3b8];

export class InstancedTrafficSystem {
  public readonly group = new THREE.Group();
  private agents: TrafficAgent[] = [];
  public activeCount = 0;

  // Shared materials (night headlight/taillight emissive updates)
  private headlightMat: THREE.MeshStandardMaterial;
  private taillightMat: THREE.MeshStandardMaterial;
  private glassCabinMat: THREE.MeshStandardMaterial;
  private darkTrimMat: THREE.MeshStandardMaterial;
  private riderMat: THREE.MeshStandardMaterial;

  // InstancedMesh pools per kind
  private motoBody: THREE.InstancedMesh;
  private motoRider: THREE.InstancedMesh;
  private motoHead: THREE.InstancedMesh;

  private carBody: THREE.InstancedMesh;
  private carCabin: THREE.InstancedMesh;
  private carHead: THREE.InstancedMesh;
  private carTail: THREE.InstancedMesh;

  private busBody: THREE.InstancedMesh;
  private busGlass: THREE.InstancedMesh;
  private busAc: THREE.InstancedMesh;
  private busHead: THREE.InstancedMesh;
  private busTail: THREE.InstancedMesh;

  private truckCab: THREE.InstancedMesh;
  private truckCargo: THREE.InstancedMesh;
  private truckHead: THREE.InstancedMesh;
  private truckTail: THREE.InstancedMesh;

  private allMeshes: THREE.InstancedMesh[] = [];
  private cachedRoutesByKind: Record<VehicleType, VehicleSplineRoute[]> = {
    motorbike: [],
    car: [],
    bus: [],
    truck: [],
  };
  private cachedPortals: BuildingRoadPortal[] = [];
  private portalsByRoadKey = new Map<string, BuildingRoadPortal[]>();
  private rng = createSeededRand(202614);

  constructor() {
    this.group.name = 'InstancedTrafficSystem';

    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfef9c3,
      roughness: 0.15,
      metalness: 0.2,
      emissive: new THREE.Color(0xffe999),
      emissiveIntensity: 0.35,
    });
    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      roughness: 0.2,
      metalness: 0.15,
      emissive: new THREE.Color(0xef4444),
      emissiveIntensity: 0.28,
    });
    // Kính ô tô/buýt phản chiếu PBR
    this.glassCabinMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.15,
      metalness: 0.8,
      envMapIntensity: 1.45,
    });
    this.darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.65,
      metalness: 0.25,
    });
    this.riderMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.6,
      metalness: 0.1,
    });

    const paintMat = () =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.28,
        metalness: 0.38,
        envMapIntensity: 1.1,
      });

    const s = 0.85;
    const capMoto = Math.ceil(MAX_VEHICLES_ABS * 0.65);
    const capCar = Math.ceil(MAX_VEHICLES_ABS * 0.55);
    const capBus = Math.ceil(MAX_VEHICLES_ABS * 0.3);
    const capTruck = Math.ceil(MAX_VEHICLES_ABS * 0.35);

    // Motorbike (Xe máy - chạy sát làn phải)
    this.motoBody = this.makePool(
      new THREE.BoxGeometry(0.16 * s, 0.18 * s, 0.44 * s),
      paintMat(),
      capMoto
    );
    this.motoRider = this.makePool(
      new THREE.CylinderGeometry(0.085 * s, 0.095 * s, 0.28 * s, 6),
      this.riderMat,
      capMoto
    );
    this.motoHead = this.makePool(
      new THREE.BoxGeometry(0.09 * s, 0.06 * s, 0.04 * s),
      this.headlightMat,
      capMoto
    );

    // Car (Ô tô con - có kính phản chiếu & đèn pha/đèn hậu ban đêm)
    this.carBody = this.makePool(
      new THREE.BoxGeometry(0.46 * s, 0.19 * s, 0.88 * s),
      paintMat(),
      capCar
    );
    this.carCabin = this.makePool(
      new THREE.BoxGeometry(0.4 * s, 0.16 * s, 0.48 * s),
      this.glassCabinMat,
      capCar
    );
    this.carHead = this.makePool(
      new THREE.BoxGeometry(0.36 * s, 0.055 * s, 0.04 * s),
      this.headlightMat,
      capCar
    );
    this.carTail = this.makePool(
      new THREE.BoxGeometry(0.36 * s, 0.055 * s, 0.04 * s),
      this.taillightMat,
      capCar
    );

    // Bus (Xe buýt đô thị)
    this.busBody = this.makePool(
      new THREE.BoxGeometry(0.56 * s, 0.4 * s, 1.48 * s),
      paintMat(),
      capBus
    );
    this.busGlass = this.makePool(
      new THREE.BoxGeometry(0.575 * s, 0.16 * s, 1.3 * s),
      this.glassCabinMat,
      capBus
    );
    this.busAc = this.makePool(
      new THREE.BoxGeometry(0.34 * s, 0.08 * s, 0.56 * s),
      this.darkTrimMat,
      capBus
    );
    this.busHead = this.makePool(
      new THREE.BoxGeometry(0.44 * s, 0.065 * s, 0.04 * s),
      this.headlightMat,
      capBus
    );
    this.busTail = this.makePool(
      new THREE.BoxGeometry(0.44 * s, 0.065 * s, 0.04 * s),
      this.taillightMat,
      capBus
    );

    // Truck (Xe tải chở hàng chuỗi cung ứng)
    this.truckCab = this.makePool(
      new THREE.BoxGeometry(0.52 * s, 0.34 * s, 0.42 * s),
      this.darkTrimMat,
      capTruck
    );
    this.truckCargo = this.makePool(
      new THREE.BoxGeometry(0.56 * s, 0.46 * s, 0.96 * s),
      paintMat(),
      capTruck
    );
    this.truckHead = this.makePool(
      new THREE.BoxGeometry(0.4 * s, 0.06 * s, 0.04 * s),
      this.headlightMat,
      capTruck
    );
    this.truckTail = this.makePool(
      new THREE.BoxGeometry(0.44 * s, 0.06 * s, 0.04 * s),
      this.taillightMat,
      capTruck
    );
  }

  private makePool(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    capacity: number
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
    this.allMeshes.push(mesh);
    return mesh;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public updateNightFactor(nightFactor: number): void {
    const nf = Math.max(0, Math.min(1, nightFactor));
    this.headlightMat.emissiveIntensity = 0.25 + nf * 3.1;
    this.taillightMat.emissiveIntensity = 0.2 + nf * 2.4;
    this.glassCabinMat.envMapIntensity = THREE.MathUtils.lerp(1.5, 0.65, nf);
  }

  public rebuild(
    grid: TileData[][],
    routes: VehicleSplineRoute[],
    totalPopulation: number,
    qualityTier: GraphicsQualityTier
  ): number {
    this.agents = [];
    this.activeCount = 0;
    this.portalsByRoadKey.clear();
    this.cachedRoutesByKind = {
      motorbike: [],
      car: [],
      bus: [],
      truck: [],
    };
    for (const m of this.allMeshes) {
      m.count = 0;
    }

    if (totalPopulation <= 0 || routes.length === 0) {
      return 0;
    }

    for (const r of routes) {
      this.cachedRoutesByKind[r.kind].push(r);
    }

    this.cachedPortals = findBuildingRoadPortals(grid);
    for (const p of this.cachedPortals) {
      const key = `${p.roadX},${p.roadZ}`;
      const list = this.portalsByRoadKey.get(key) ?? [];
      list.push(p);
      this.portalsByRoadKey.set(key, list);
    }

    const kindOrder: VehicleType[] = ['motorbike', 'car', 'bus', 'truck'];
    const availableKinds = kindOrder.filter(
      (k) => this.cachedRoutesByKind[k].length > 0
    );
    if (availableKinds.length === 0) {
      return 0;
    }

    // Công thức chính xác: TargetVehicles = Math.min(Cap_tier, 12 + Math.floor(TotalPopulation / 18))
    const targetCount = computeTargetVehicleCount(totalPopulation, qualityTier);
    const quotas = allocateVehicleMixQuotas(targetCount, availableKinds);

    // Kẹp theo sức chứa pool từng chủng loại
    const poolCaps: Record<VehicleType, number> = {
      motorbike: this.motoBody.instanceMatrix.count,
      car: this.carBody.instanceMatrix.count,
      bus: this.busBody.instanceMatrix.count,
      truck: this.truckCargo.instanceMatrix.count,
    };

    const slotCounters: Record<VehicleType, number> = {
      motorbike: 0,
      car: 0,
      bus: 0,
      truck: 0,
    };

    for (const kind of availableKinds) {
      const desired = Math.min(quotas[kind], poolCaps[kind]);
      const pool = this.cachedRoutesByKind[kind];
      for (let i = 0; i < desired; i++) {
        const route = pool[i % pool.length];
        const slotIndex = slotCounters[kind]++;
        const initialDist =
          (route.totalLength * ((i * 0.37 + this.rng() * 0.25) % 1)) %
          Math.max(0.1, route.totalLength);
        const sample = sampleRouteAtDistance(route, initialDist);
        const elev = getRoadSurfaceYAndPitch(
          sample.x,
          sample.z,
          grid,
          sample.tangentX,
          sample.tangentZ
        );
        const destPortal = this.pickDestinationPortalForRoute(route, kind);
        const originPortal = this.pickOriginPortalForRoute(route, kind);
        const colorIndex = Math.floor(this.rng() * 100);

        const agent: TrafficAgent = {
          kind,
          route,
          distance: initialDist,
          speed: route.speed * (0.9 + this.rng() * 0.22),
          x: sample.x,
          y: elev.y,
          z: sample.z,
          yaw: Math.atan2(sample.tangentX, sample.tangentZ),
          pitch: elev.pitch,
          phase: 'driving',
          phaseTimer: 0,
          scale: 1,
          originPortal,
          destinationPortal: destPortal,
          colorIndex,
          slotIndex,
          tripCooldown: 1.5 + this.rng() * 5.0,
        };
        this.agents.push(agent);
        this.applyAgentTint(agent);
      }
    }

    this.motoBody.count = slotCounters.motorbike;
    this.motoRider.count = slotCounters.motorbike;
    this.motoHead.count = slotCounters.motorbike;

    this.carBody.count = slotCounters.car;
    this.carCabin.count = slotCounters.car;
    this.carHead.count = slotCounters.car;
    this.carTail.count = slotCounters.car;

    this.busBody.count = slotCounters.bus;
    this.busGlass.count = slotCounters.bus;
    this.busAc.count = slotCounters.bus;
    this.busHead.count = slotCounters.bus;
    this.busTail.count = slotCounters.bus;

    this.truckCab.count = slotCounters.truck;
    this.truckCargo.count = slotCounters.truck;
    this.truckHead.count = slotCounters.truck;
    this.truckTail.count = slotCounters.truck;

    if (this.motoBody.instanceColor) this.motoBody.instanceColor.needsUpdate = true;
    if (this.motoRider.instanceColor) this.motoRider.instanceColor.needsUpdate = true;
    if (this.carBody.instanceColor) this.carBody.instanceColor.needsUpdate = true;
    if (this.busBody.instanceColor) this.busBody.instanceColor.needsUpdate = true;
    if (this.truckCargo.instanceColor) this.truckCargo.instanceColor.needsUpdate = true;

    this.activeCount = this.agents.length;
    return this.activeCount;
  }

  private applyAgentTint(agent: TrafficAgent): void {
    const idx = agent.slotIndex;
    if (agent.kind === 'motorbike') {
      _color.setHex(MOTO_COLORS[agent.colorIndex % MOTO_COLORS.length]);
      this.motoBody.setColorAt(idx, _color);
      const shirtHex = [0x38bdf8, 0xfbbf24, 0xf472b6, 0x4ade80, 0xf8fafc, 0xa78bfa][
        (agent.colorIndex * 3) % 6
      ];
      _color.setHex(shirtHex);
      this.motoRider.setColorAt(idx, _color);
    } else if (agent.kind === 'car') {
      _color.setHex(CAR_COLORS[agent.colorIndex % CAR_COLORS.length]);
      this.carBody.setColorAt(idx, _color);
    } else if (agent.kind === 'bus') {
      _color.setHex(BUS_COLORS[agent.colorIndex % BUS_COLORS.length]);
      this.busBody.setColorAt(idx, _color);
    } else {
      _color.setHex(
        TRUCK_CARGO_COLORS[agent.colorIndex % TRUCK_CARGO_COLORS.length]
      );
      this.truckCargo.setColorAt(idx, _color);
    }
  }

  private pickOriginPortalForRoute(
    route: VehicleSplineRoute,
    kind: VehicleType
  ): BuildingRoadPortal | null {
    const candidates: BuildingRoadPortal[] = [];
    const seenKeys = new Set<string>();
    for (const pt of route.points) {
      const key = `${pt.tileX},${pt.tileZ}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const list = this.portalsByRoadKey.get(key);
      if (!list) continue;
      for (const p of list) {
        if (kind === 'bus' && !BUS_ORIGIN_TYPES.has(p.buildingType)) continue;
        if (kind === 'truck' && !TRUCK_ORIGIN_TYPES.has(p.buildingType)) continue;
        candidates.push(p);
      }
    }
    if (candidates.length > 0) {
      return candidates[Math.floor(this.rng() * candidates.length)];
    }
    if (this.cachedPortals.length > 0) {
      const anyOnRoute: BuildingRoadPortal[] = [];
      for (const key of seenKeys) {
        const list = this.portalsByRoadKey.get(key);
        if (list) anyOnRoute.push(...list);
      }
      if (anyOnRoute.length > 0) {
        return anyOnRoute[Math.floor(this.rng() * anyOnRoute.length)];
      }
    }
    return null;
  }

  private pickDestinationPortalForRoute(
    route: VehicleSplineRoute,
    kind: VehicleType
  ): BuildingRoadPortal | null {
    const preferred: BuildingRoadPortal[] = [];
    const fallback: BuildingRoadPortal[] = [];
    const seenKeys = new Set<string>();
    for (const pt of route.points) {
      const key = `${pt.tileX},${pt.tileZ}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      const list = this.portalsByRoadKey.get(key);
      if (!list) continue;
      for (const p of list) {
        fallback.push(p);
        if (kind === 'bus' && BUS_DEST_TYPES.has(p.buildingType)) {
          preferred.push(p);
        } else if (kind === 'truck' && TRUCK_DEST_TYPES.has(p.buildingType)) {
          preferred.push(p);
        }
      }
    }
    const pool = preferred.length > 0 ? preferred : fallback;
    if (pool.length === 0) return null;
    return pool[Math.floor(this.rng() * pool.length)];
  }

  private respawnAgentAtOrigin(agent: TrafficAgent, grid: TileData[][]): void {
    const pool = this.cachedRoutesByKind[agent.kind];
    if (pool.length > 0) {
      agent.route = pool[Math.floor(this.rng() * pool.length)];
    }
    agent.originPortal = this.pickOriginPortalForRoute(agent.route, agent.kind);
    agent.destinationPortal = this.pickDestinationPortalForRoute(
      agent.route,
      agent.kind
    );
    // Tìm điểm gần originPortal nhất trên tuyến để xe xuất phát mượt từ cổng
    let startDist = this.rng() * Math.max(0.1, agent.route.totalLength);
    if (agent.originPortal) {
      const samples = 12;
      let bestDistSq = Infinity;
      for (let s = 0; s < samples; s++) {
        const d = (s / samples) * agent.route.totalLength;
        const smp = sampleRouteAtDistance(agent.route, d);
        const dx = smp.x - agent.originPortal.curbX;
        const dz = smp.z - agent.originPortal.curbZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          startDist = d;
        }
      }
    }
    agent.distance = startDist;
    const smp = sampleRouteAtDistance(agent.route, agent.distance);
    const elev = getRoadSurfaceYAndPitch(
      smp.x,
      smp.z,
      grid,
      smp.tangentX,
      smp.tangentZ
    );
    if (agent.originPortal) {
      agent.x = agent.originPortal.portalX;
      agent.z = agent.originPortal.portalZ;
      agent.yaw = agent.originPortal.intoDoorYaw + Math.PI;
    } else {
      agent.x = smp.x;
      agent.z = smp.z;
      agent.yaw = Math.atan2(smp.tangentX, smp.tangentZ);
    }
    agent.y = elev.y;
    agent.pitch = 0;
    agent.phase = 'spawning';
    agent.phaseTimer = 0;
    agent.scale = 0.05;
    agent.tripCooldown = 2.8 + this.rng() * 5.5;
  }

  public update(
    dt: number,
    speedFactor: number,
    grid: TileData[][],
    camera: THREE.Camera
  ): void {
    if (this.agents.length === 0) return;

    camera.updateMatrixWorld();
    _projScreen.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    _frustum.setFromProjectionMatrix(_projScreen);

    const portalRadiusWorld = VEHICLE_PORTAL_APPROACH_TILES * TILE_WORLD_SIZE * 1.9;
    const portalRadiusSq = portalRadiusWorld * portalRadiusWorld;
    const s = 0.85;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.phase === 'spawning') {
        a.phaseTimer += dt;
        const t = Math.min(1, a.phaseTimer / 0.28);
        a.scale = Math.max(0.02, t * t * (3 - 2 * t));
        const smp = sampleRouteAtDistance(a.route, a.distance);
        a.x = THREE.MathUtils.lerp(a.x, smp.x, Math.min(1, dt * 8));
        a.z = THREE.MathUtils.lerp(a.z, smp.z, Math.min(1, dt * 8));
        a.yaw = lerpAngle(
          a.yaw,
          Math.atan2(smp.tangentX, smp.tangentZ),
          dt * 10
        );
        if (t >= 1) {
          a.phase = 'driving';
          a.scale = 1;
        }
      } else if (a.phase === 'entering_portal') {
        a.phaseTimer += dt;
        // Giảm tốc, hướng mũi vào cổng/gara và thu nhỏ mượt về 0 trong 0.35s
        if (a.destinationPortal) {
          const targetX = a.destinationPortal.portalX;
          const targetZ = a.destinationPortal.portalZ;
          const targetYaw = Math.atan2(targetX - a.x, targetZ - a.z);
          a.yaw = lerpAngle(a.yaw, targetYaw, dt * 14);
          a.x = THREE.MathUtils.lerp(a.x, targetX, Math.min(1, dt * 4.2));
          a.z = THREE.MathUtils.lerp(a.z, targetZ, Math.min(1, dt * 4.2));
        }
        a.scale = computePortalDespawnScale(
          a.phaseTimer,
          VEHICLE_PORTAL_DESPAWN_SECONDS
        );
        if (a.phaseTimer >= VEHICLE_PORTAL_DESPAWN_SECONDS) {
          this.respawnAgentAtOrigin(a, grid);
        }
      } else {
        // Driving dọc spline tuyến đường
        a.tripCooldown = Math.max(0, a.tripCooldown - dt);
        const step = a.speed * speedFactor * dt;
        a.distance = (a.distance + step) % Math.max(0.1, a.route.totalLength);
        const smp = sampleRouteAtDistance(a.route, a.distance);
        const elev = getRoadSurfaceYAndPitch(
          smp.x,
          smp.z,
          grid,
          smp.tangentX,
          smp.tangentZ
        );
        const dx = smp.x - a.x;
        const dz = smp.z - a.z;
        const routeYaw = Math.atan2(smp.tangentX, smp.tangentZ);
        if (dx * dx + dz * dz > TILE_WORLD_SIZE * TILE_WORLD_SIZE) {
          a.x = smp.x;
          a.z = smp.z;
          a.yaw = routeYaw;
        } else {
          const alpha = Math.min(1, dt * 16);
          a.x += dx * alpha;
          a.z += dz * alpha;
          a.yaw = lerpAngle(a.yaw, routeYaw, dt * 12);
        }
        a.y = elev.y;
        a.pitch = elev.pitch;
        a.scale = 1;

        // Kiểm tra tiếp cận cổng/gara công trình đích (distanceToPortal <= 0.35 ô từ mép đường)
        if (a.destinationPortal && a.tripCooldown <= 0) {
          const pdx = a.x - a.destinationPortal.curbX;
          const pdz = a.z - a.destinationPortal.curbZ;
          if (pdx * pdx + pdz * pdz <= portalRadiusSq) {
            a.phase = 'entering_portal';
            a.phaseTimer = 0;
          }
        }
      }

      // Frustum culling nhanh trước khi ghi ma trận
      _cullPt.set(a.x, a.y + 0.3, a.z);
      const visible = a.scale > 0.01 && _frustum.containsPoint(_cullPt);
      const idx = a.slotIndex;

      if (!visible) {
        this.hideSlot(a.kind, idx);
        continue;
      }

      // Trục tiến cục bộ của InstancedTrafficSystem là +Z -> pitch leo dốc dương cần xoay -pitch quanh +X
      _euler.set(-a.pitch, a.yaw, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      _pos.set(a.x, a.y, a.z);
      _scale.set(a.scale, a.scale, a.scale);
      _mat.compose(_pos, _quat, _scale);

      if (a.kind === 'motorbike') {
        this.writePart(this.motoBody, idx, 0, 0.13 * s, 0);
        this.writePart(this.motoRider, idx, 0, 0.31 * s, -0.04 * s);
        this.writePart(this.motoHead, idx, 0, 0.21 * s, 0.23 * s);
      } else if (a.kind === 'car') {
        this.writePart(this.carBody, idx, 0, 0.14 * s, 0);
        this.writePart(this.carCabin, idx, 0, 0.3 * s, -0.05 * s);
        this.writePart(this.carHead, idx, 0, 0.15 * s, 0.45 * s);
        this.writePart(this.carTail, idx, 0, 0.15 * s, -0.45 * s);
      } else if (a.kind === 'bus') {
        this.writePart(this.busBody, idx, 0, 0.24 * s, 0);
        this.writePart(this.busGlass, idx, 0, 0.31 * s, 0);
        this.writePart(this.busAc, idx, 0, 0.48 * s, -0.08 * s);
        this.writePart(this.busHead, idx, 0, 0.16 * s, 0.75 * s);
        this.writePart(this.busTail, idx, 0, 0.16 * s, -0.75 * s);
      } else {
        this.writePart(this.truckCab, idx, 0, 0.22 * s, 0.48 * s);
        this.writePart(this.truckCargo, idx, 0, 0.28 * s, -0.22 * s);
        this.writePart(this.truckHead, idx, 0, 0.15 * s, 0.7 * s);
        this.writePart(this.truckTail, idx, 0, 0.16 * s, -0.71 * s);
      }
    }

    for (const m of this.allMeshes) {
      if (m.count > 0) {
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private writePart(
    mesh: THREE.InstancedMesh,
    slot: number,
    lx: number,
    ly: number,
    lz: number
  ): void {
    _partPos.set(lx, ly, lz);
    _partQuat.identity();
    _localMat.compose(_partPos, _partQuat, _partScale);
    _partMat.multiplyMatrices(_mat, _localMat);
    mesh.setMatrixAt(slot, _partMat);
  }

  private hideSlot(kind: VehicleType, slot: number): void {
    if (kind === 'motorbike') {
      this.motoBody.setMatrixAt(slot, _zeroMat);
      this.motoRider.setMatrixAt(slot, _zeroMat);
      this.motoHead.setMatrixAt(slot, _zeroMat);
    } else if (kind === 'car') {
      this.carBody.setMatrixAt(slot, _zeroMat);
      this.carCabin.setMatrixAt(slot, _zeroMat);
      this.carHead.setMatrixAt(slot, _zeroMat);
      this.carTail.setMatrixAt(slot, _zeroMat);
    } else if (kind === 'bus') {
      this.busBody.setMatrixAt(slot, _zeroMat);
      this.busGlass.setMatrixAt(slot, _zeroMat);
      this.busAc.setMatrixAt(slot, _zeroMat);
      this.busHead.setMatrixAt(slot, _zeroMat);
      this.busTail.setMatrixAt(slot, _zeroMat);
    } else {
      this.truckCab.setMatrixAt(slot, _zeroMat);
      this.truckCargo.setMatrixAt(slot, _zeroMat);
      this.truckHead.setMatrixAt(slot, _zeroMat);
      this.truckTail.setMatrixAt(slot, _zeroMat);
    }
  }

  public dispose(): void {
    const mats = new Set<THREE.Material>();
    for (const m of this.allMeshes) {
      m.geometry.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mt) => mats.add(mt));
      } else {
        mats.add(m.material);
      }
    }
    mats.forEach((mt) => mt.dispose());
    this.agents = [];
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. INSTANCED 3D WALKING PEDESTRIAN SYSTEM (Tối đa 450 người, về cửa nhà 0.30s)
// ═════════════════════════════════════════════════════════════════════════════

interface SidewalkSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  y: number;
  isPark: boolean;
  isCrosswalk: boolean;
  roadX: number;
  roadZ: number;
}

interface PedestrianAgent {
  mode: 'sidewalk' | 'park';
  segIndex: number;
  t: number; // 0..1 along current segment
  dir: 1 | -1;
  speed: number;
  stridePhase: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  lifePhase: 'exiting_door' | 'walking' | 'entering_door';
  phaseTimer: number;
  doorCooldown: number;
  targetDoor: BuildingRoadPortal | null;
  slotIndex: number;
  heightScale: number;
}

const PED_SHIRT_PALETTE = [
  0xf8fafc, 0x38bdf8, 0xfb7185, 0x34d399, 0xfbbf24, 0xa78bfa, 0xf97316,
  0x2dd4bf, 0xe2e8f0, 0x60a5fa, 0xef4444, 0x84cc16,
];
const PED_SKIN_PALETTE = [0xf5d0b5, 0xf1c29b, 0xe8b58b, 0xf8dbc4];
const PED_HAT_PALETTE = [0x1e293b, 0x3b2f2f, 0xe5d3a3, 0x0f172a, 0xd6c08a]; // gồm nón lá vàng rơm
const PED_PANTS_PALETTE = [0x1e293b, 0x334155, 0x1e3a5f, 0x3f3f46, 0x475569];

export class InstancedPedestrianSystem {
  public readonly group = new THREE.Group();
  private agents: PedestrianAgent[] = [];
  public activeCount = 0;
  private animClock = 0;

  private segments: SidewalkSegment[] = [];
  private parkSegments: number[] = [];
  private sidewalkSegments: number[] = [];
  private segsByTileKey = new Map<string, number[]>();
  private portalsByRoadKey = new Map<string, BuildingRoadPortal[]>();
  private allPortals: BuildingRoadPortal[] = [];

  private headMesh: THREE.InstancedMesh;
  private hatMesh: THREE.InstancedMesh;
  private torsoMesh: THREE.InstancedMesh;
  private leftLegMesh: THREE.InstancedMesh;
  private rightLegMesh: THREE.InstancedMesh;
  private allMeshes: THREE.InstancedMesh[] = [];
  private rng = createSeededRand(20261402);

  constructor() {
    this.group.name = 'InstancedPedestrianSystem';

    const makeMat = (rough = 0.72) =>
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: rough,
        metalness: 0.04,
      });

    this.headMesh = this.makePool(
      new THREE.SphereGeometry(0.055, 6, 5),
      makeMat(0.68)
    );
    this.hatMesh = this.makePool(
      new THREE.ConeGeometry(0.082, 0.048, 7),
      makeMat(0.76)
    );
    this.torsoMesh = this.makePool(
      new THREE.BoxGeometry(0.11, 0.16, 0.075),
      makeMat(0.78)
    );
    // Chân có tâm xoay đặt tại khớp hông (translate xuống -0.075)
    const legGeoL = new THREE.BoxGeometry(0.042, 0.15, 0.048);
    legGeoL.translate(0, -0.075, 0);
    const legGeoR = new THREE.BoxGeometry(0.042, 0.15, 0.048);
    legGeoR.translate(0, -0.075, 0);

    this.leftLegMesh = this.makePool(legGeoL, makeMat(0.84));
    this.rightLegMesh = this.makePool(legGeoR, makeMat(0.84));
  }

  private makePool(
    geo: THREE.BufferGeometry,
    mat: THREE.Material
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, MAX_PEDS_ABS);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
    this.allMeshes.push(mesh);
    return mesh;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  private pushSegment(seg: SidewalkSegment): void {
    const idx = this.segments.length;
    this.segments.push(seg);
    if (seg.isPark) {
      this.parkSegments.push(idx);
    } else {
      this.sidewalkSegments.push(idx);
    }
    const key = `${seg.roadX},${seg.roadZ}`;
    const list = this.segsByTileKey.get(key) ?? [];
    list.push(idx);
    this.segsByTileKey.set(key, list);
  }

  private buildWalkGraph(grid: TileData[][]): void {
    this.segments = [];
    this.parkSegments = [];
    this.sidewalkSegments = [];
    this.segsByTileKey.clear();
    this.portalsByRoadKey.clear();

    this.allPortals = findBuildingRoadPortals(grid);
    for (const p of this.allPortals) {
      const key = `${p.roadX},${p.roadZ}`;
      const list = this.portalsByRoadKey.get(key) ?? [];
      list.push(p);
      this.portalsByRoadKey.set(key, list);
    }

    const rows = grid.length;
    const cols = rows > 0 ? grid[0].length : 0;
    const half = TILE_WORLD_SIZE * 0.5;
    // Bó vỉa hè hai bên đường offset ±0.38 ô
    const off = TILE_WORLD_SIZE * PEDESTRIAN_SIDEWALK_OFFSET_TILES;
    const s = TILE_WORLD_SIZE / 4.0;
    const sidewalkY = 0.1 * s + ROAD_CURB_ELEVATION_UNITS;
    const isWalkableRoad = (t?: TileData) =>
      Boolean(
        t &&
          (t.type === 'road_urban' ||
            t.type === 'road_ring' ||
            t.type === 'road_alley') &&
          t.elevation !== -1 &&
          (t.constructionRemainingDays ?? 0) <= 0
      );

    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const tile = grid[z][x];
        if (!tile || (tile.constructionRemainingDays ?? 0) > 0) continue;
        const c = tileToWorldCenter(x, z);

        if (tile.type === 'park') {
          // 4 đoạn đường dạo bộ vòng quanh trong Công viên cây xanh
          const r = TILE_WORLD_SIZE * 0.3;
          const py = 0.1 * s;
          this.pushSegment({ x1: c.x - r, z1: c.z - r, x2: c.x + r, z2: c.z - r, y: py, isPark: true, isCrosswalk: false, roadX: x, roadZ: z });
          this.pushSegment({ x1: c.x + r, z1: c.z - r, x2: c.x + r, z2: c.z + r, y: py, isPark: true, isCrosswalk: false, roadX: x, roadZ: z });
          this.pushSegment({ x1: c.x + r, z1: c.z + r, x2: c.x - r, z2: c.z + r, y: py, isPark: true, isCrosswalk: false, roadX: x, roadZ: z });
          this.pushSegment({ x1: c.x - r, z1: c.z + r, x2: c.x - r, z2: c.z - r, y: py, isPark: true, isCrosswalk: false, roadX: x, roadZ: z });
          continue;
        }

        if (!isWalkableRoad(tile)) continue;

        const n = z > 0 && isWalkableRoad(grid[z - 1][x]);
        const so = z < rows - 1 && isWalkableRoad(grid[z + 1][x]);
        const w = x > 0 && isWalkableRoad(grid[z][x - 1]);
        const e = x < cols - 1 && isWalkableRoad(grid[z][x + 1]);
        const connCount = (n ? 1 : 0) + (so ? 1 : 0) + (w ? 1 : 0) + (e ? 1 : 0);
        const y = tile.type === 'road_ring' ? 0.14 * s + ROAD_CURB_ELEVATION_UNITS : sidewalkY;

        if ((n || so) && !w && !e) {
          // Đường thẳng Bắc-Nam: 2 vỉa hè ±0.38 ô theo trục X
          this.pushSegment({ x1: c.x - off, z1: c.z - half, x2: c.x - off, z2: c.z + half, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          this.pushSegment({ x1: c.x + off, z1: c.z - half, x2: c.x + off, z2: c.z + half, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
        } else if ((w || e) && !n && !so) {
          // Đường thẳng Đông-Tây: 2 vỉa hè ±0.38 ô theo trục Z
          this.pushSegment({ x1: c.x - half, z1: c.z - off, x2: c.x + half, z2: c.z - off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          this.pushSegment({ x1: c.x - half, z1: c.z + off, x2: c.x + half, z2: c.z + off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
        } else {
          // Nút giao (T-junction / 4-way crossroad / corner): vạch sơn trắng qua đường!
          const crossY = y - ROAD_CURB_ELEVATION_UNITS * 0.5;
          if (n) {
            this.pushSegment({ x1: c.x - off, z1: c.z - off, x2: c.x + off, z2: c.z - off, y: connCount >= 3 ? crossY : y, isPark: false, isCrosswalk: connCount >= 3, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x - off, z1: c.z - half, x2: c.x - off, z2: c.z - off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x + off, z1: c.z - half, x2: c.x + off, z2: c.z - off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          } else {
            this.pushSegment({ x1: c.x - off, z1: c.z - off, x2: c.x + off, z2: c.z - off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          }
          if (so) {
            this.pushSegment({ x1: c.x - off, z1: c.z + off, x2: c.x + off, z2: c.z + off, y: connCount >= 3 ? crossY : y, isPark: false, isCrosswalk: connCount >= 3, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x - off, z1: c.z + off, x2: c.x - off, z2: c.z + half, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x + off, z1: c.z + off, x2: c.x + off, z2: c.z + half, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          } else {
            this.pushSegment({ x1: c.x - off, z1: c.z + off, x2: c.x + off, z2: c.z + off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          }
          if (w) {
            this.pushSegment({ x1: c.x - off, z1: c.z - off, x2: c.x - off, z2: c.z + off, y: connCount >= 3 ? crossY : y, isPark: false, isCrosswalk: connCount >= 3, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x - half, z1: c.z - off, x2: c.x - off, z2: c.z - off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x - half, z1: c.z + off, x2: c.x - off, z2: c.z + off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          } else {
            this.pushSegment({ x1: c.x - off, z1: c.z - off, x2: c.x - off, z2: c.z + off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          }
          if (e) {
            this.pushSegment({ x1: c.x + off, z1: c.z - off, x2: c.x + off, z2: c.z + off, y: connCount >= 3 ? crossY : y, isPark: false, isCrosswalk: connCount >= 3, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x + off, z1: c.z - off, x2: c.x + half, z2: c.z - off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
            this.pushSegment({ x1: c.x + off, z1: c.z + off, x2: c.x + half, z2: c.z + off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          } else {
            this.pushSegment({ x1: c.x + off, z1: c.z - off, x2: c.x + off, z2: c.z + off, y, isPark: false, isCrosswalk: false, roadX: x, roadZ: z });
          }
        }
      }
    }
  }

  public rebuild(
    grid: TileData[][],
    totalPopulation: number,
    qualityTier: GraphicsQualityTier
  ): number {
    this.agents = [];
    this.activeCount = 0;
    for (const m of this.allMeshes) m.count = 0;

    if (totalPopulation <= 0) return 0;

    this.buildWalkGraph(grid);
    if (this.segments.length === 0) return 0;

    // Công thức chính xác: TargetPedestrians = Math.min(PedCap_tier, 15 + Math.floor(TotalPopulation / 12))
    const targetCount = computeTargetPedestrianCount(totalPopulation, qualityTier);
    const parkShare =
      this.parkSegments.length > 0 && this.sidewalkSegments.length > 0
        ? Math.min(
            Math.floor(targetCount * 0.22),
            this.parkSegments.length * 3
          )
        : this.sidewalkSegments.length === 0
        ? targetCount
        : 0;

    for (let i = 0; i < targetCount; i++) {
      const usePark = i < parkShare && this.parkSegments.length > 0;
      const pool = usePark ? this.parkSegments : this.sidewalkSegments;
      if (pool.length === 0) continue;
      const segIndex = pool[Math.floor(this.rng() * pool.length)];
      const seg = this.segments[segIndex];
      const t = this.rng();
      const dir: 1 | -1 = this.rng() < 0.5 ? 1 : -1;
      const x = THREE.MathUtils.lerp(seg.x1, seg.x2, t);
      const z = THREE.MathUtils.lerp(seg.z1, seg.z2, t);
      const yaw = Math.atan2((seg.x2 - seg.x1) * dir, (seg.z2 - seg.z1) * dir);

      const agent: PedestrianAgent = {
        mode: usePark ? 'park' : 'sidewalk',
        segIndex,
        t,
        dir,
        speed: usePark ? 0.55 + this.rng() * 0.32 : 0.72 + this.rng() * 0.45,
        stridePhase: this.rng() * Math.PI * 2,
        x,
        y: seg.y,
        z,
        yaw,
        scale: 1,
        lifePhase: 'walking',
        phaseTimer: 0,
        doorCooldown: 1.8 + this.rng() * 6.5,
        targetDoor: null,
        slotIndex: this.agents.length,
        heightScale: 0.88 + this.rng() * 0.24,
      };
      this.agents.push(agent);

      const slot = agent.slotIndex;
      _color.setHex(PED_SKIN_PALETTE[slot % PED_SKIN_PALETTE.length]);
      this.headMesh.setColorAt(slot, _color);
      _color.setHex(
        PED_HAT_PALETTE[(slot * 3 + Math.floor(this.rng() * 3)) % PED_HAT_PALETTE.length]
      );
      this.hatMesh.setColorAt(slot, _color);
      _color.setHex(
        PED_SHIRT_PALETTE[Math.floor(this.rng() * PED_SHIRT_PALETTE.length)]
      );
      this.torsoMesh.setColorAt(slot, _color);
      _color.setHex(
        PED_PANTS_PALETTE[Math.floor(this.rng() * PED_PANTS_PALETTE.length)]
      );
      this.leftLegMesh.setColorAt(slot, _color);
      this.rightLegMesh.setColorAt(slot, _color);
    }

    this.activeCount = this.agents.length;
    for (const m of this.allMeshes) {
      m.count = this.activeCount;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    return this.activeCount;
  }

  private pickNextConnectedSegment(agent: PedestrianAgent): void {
    const cur = this.segments[agent.segIndex];
    const ex = agent.dir === 1 ? cur.x2 : cur.x1;
    const ez = agent.dir === 1 ? cur.z2 : cur.z1;

    let bestCandidates: { idx: number; dir: 1 | -1 }[] = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.segsByTileKey.get(`${cur.roadX + dx},${cur.roadZ + dz}`);
        if (!list) continue;
        for (const candIdx of list) {
          if (candIdx === agent.segIndex) continue;
          const cand = this.segments[candIdx];
          if (agent.mode === 'park' && !cand.isPark) continue;
          if (agent.mode === 'sidewalk' && cand.isPark) continue;
          const d1 = Math.hypot(cand.x1 - ex, cand.z1 - ez);
          const d2 = Math.hypot(cand.x2 - ex, cand.z2 - ez);
          if (d1 < 0.22) {
            bestCandidates.push({ idx: candIdx, dir: 1 });
          } else if (d2 < 0.22) {
            bestCandidates.push({ idx: candIdx, dir: -1 });
          }
        }
      }
    }

    if (bestCandidates.length > 0) {
      const pick =
        bestCandidates[Math.floor(this.rng() * bestCandidates.length)];
      agent.segIndex = pick.idx;
      agent.dir = pick.dir;
      agent.t = pick.dir === 1 ? 0.01 : 0.99;
    } else {
      // Quay đầu tại cuối hẻm / đường cụt
      agent.dir = agent.dir === 1 ? -1 : 1;
      agent.t = agent.dir === 1 ? 0.01 : 0.99;
    }
  }

  private respawnFromRandomDoor(agent: PedestrianAgent): void {
    if (this.allPortals.length > 0 && this.sidewalkSegments.length > 0) {
      const door =
        this.allPortals[Math.floor(this.rng() * this.allPortals.length)];
      const tileSegs = this.segsByTileKey.get(`${door.roadX},${door.roadZ}`);
      if (tileSegs && tileSegs.length > 0) {
        const segIndex = tileSegs[Math.floor(this.rng() * tileSegs.length)];
        const seg = this.segments[segIndex];
        agent.segIndex = segIndex;
        agent.mode = 'sidewalk';
        agent.t = 0.5;
        agent.dir = this.rng() < 0.5 ? 1 : -1;
        agent.x = door.portalX;
        agent.z = door.portalZ;
        agent.y = seg.y;
        agent.yaw = door.intoDoorYaw + Math.PI;
        agent.scale = 0.05;
        agent.lifePhase = 'exiting_door';
        agent.phaseTimer = 0;
        agent.targetDoor = door;
        agent.doorCooldown = 4.0 + this.rng() * 7.5;
        return;
      }
    }
    agent.lifePhase = 'walking';
    agent.scale = 1;
    agent.doorCooldown = 4.0;
  }

  public update(dt: number, camera: THREE.Camera): void {
    if (this.agents.length === 0) return;
    this.animClock += dt;

    camera.updateMatrixWorld();
    _projScreen.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    );
    _frustum.setFromProjectionMatrix(_projScreen);

    const doorTriggerWorld = PEDESTRIAN_DOOR_APPROACH_TILES * TILE_WORLD_SIZE * 1.4;
    const doorTriggerSq = doorTriggerWorld * doorTriggerWorld;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      const seg = this.segments[a.segIndex];
      if (!seg) continue;

      if (a.lifePhase === 'exiting_door') {
        a.phaseTimer += dt;
        const t = Math.min(1, a.phaseTimer / 0.25);
        a.scale = Math.max(0.02, t * t * (3 - 2 * t));
        if (a.targetDoor) {
          a.x = THREE.MathUtils.lerp(a.x, a.targetDoor.curbX, Math.min(1, dt * 8));
          a.z = THREE.MathUtils.lerp(a.z, a.targetDoor.curbZ, Math.min(1, dt * 8));
        }
        if (t >= 1) {
          a.lifePhase = 'walking';
          a.scale = 1;
          a.targetDoor = null;
        }
      } else if (a.lifePhase === 'entering_door') {
        // Tiến sát bậc thềm cửa công trình đích -> xoay hướng đối diện cửa & thu nhỏ mượt 1.0 -> 0.0 trong 0.30s
        a.phaseTimer += dt;
        if (a.targetDoor) {
          a.yaw = lerpAngle(a.yaw, a.targetDoor.intoDoorYaw, dt * 18);
          a.x = THREE.MathUtils.lerp(a.x, a.targetDoor.portalX, Math.min(1, dt * 6));
          a.z = THREE.MathUtils.lerp(a.z, a.targetDoor.portalZ, Math.min(1, dt * 6));
        }
        a.scale = computePortalDespawnScale(
          a.phaseTimer,
          PEDESTRIAN_DOOR_DESPAWN_SECONDS
        );
        if (a.phaseTimer >= PEDESTRIAN_DOOR_DESPAWN_SECONDS) {
          this.respawnFromRandomDoor(a);
        }
      } else {
        a.doorCooldown = Math.max(0, a.doorCooldown - dt);
        const segLen = Math.max(0.2, Math.hypot(seg.x2 - seg.x1, seg.z2 - seg.z1));
        a.t += (a.speed * dt * a.dir) / segLen;
        if (a.t >= 1 || a.t <= 0) {
          this.pickNextConnectedSegment(a);
        }
        const curSeg = this.segments[a.segIndex];
        const ct = Math.max(0, Math.min(1, a.t));
        const tx = THREE.MathUtils.lerp(curSeg.x1, curSeg.x2, ct);
        const tz = THREE.MathUtils.lerp(curSeg.z1, curSeg.z2, ct);
        const desiredYaw = Math.atan2(
          (curSeg.x2 - curSeg.x1) * a.dir,
          (curSeg.z2 - curSeg.z1) * a.dir
        );
        a.x = tx;
        a.z = tz;
        a.y = curSeg.y;
        a.yaw = lerpAngle(a.yaw, desiredYaw, dt * 12);
        a.scale = 1;

        // Kiểm tra đến sát bậc thềm cửa nhà/công trình đích (distanceToDoor <= 0.25 ô)
        if (a.mode === 'sidewalk' && a.doorCooldown <= 0 && !curSeg.isCrosswalk) {
          const doors = this.portalsByRoadKey.get(`${curSeg.roadX},${curSeg.roadZ}`);
          if (doors && doors.length > 0) {
            for (const door of doors) {
              const ddx = a.x - door.curbX;
              const ddz = a.z - door.curbZ;
              if (ddx * ddx + ddz * ddz <= doorTriggerSq) {
                a.targetDoor = door;
                a.lifePhase = 'entering_door';
                a.phaseTimer = 0;
                break;
              }
            }
          }
        }
      }

      // Frustum culling per pedestrian
      _cullPt.set(a.x, a.y + 0.22, a.z);
      const slot = a.slotIndex;
      if (a.scale <= 0.01 || !_frustum.containsPoint(_cullPt)) {
        this.headMesh.setMatrixAt(slot, _zeroMat);
        this.hatMesh.setMatrixAt(slot, _zeroMat);
        this.torsoMesh.setMatrixAt(slot, _zeroMat);
        this.leftLegMesh.setMatrixAt(slot, _zeroMat);
        this.rightLegMesh.setMatrixAt(slot, _zeroMat);
        continue;
      }

      const stride = computePedestrianStrideAngle(
        this.animClock,
        a.lifePhase === 'entering_door' ? a.speed * 0.45 : a.speed,
        a.stridePhase
      );
      const bob = Math.abs(Math.sin(this.animClock * a.speed * 4.4 + a.stridePhase)) * 0.016;
      const sc = a.scale * a.heightScale;

      _euler.set(0, a.yaw, 0, 'YXZ');
      _quat.setFromEuler(_euler);
      _pos.set(a.x, a.y + bob * sc, a.z);
      _scale.set(sc, sc, sc);
      _mat.compose(_pos, _quat, _scale);

      // Torso
      this.writePart(this.torsoMesh, slot, 0, 0.23, 0, 0);
      // Head
      this.writePart(this.headMesh, slot, 0, 0.365, 0, 0);
      // Hat / Hair / Nón lá
      this.writePart(this.hatMesh, slot, 0, 0.42, 0, 0);
      // Two articulated legs swinging in opposite phase
      this.writePart(this.leftLegMesh, slot, -0.028, 0.15, 0, stride);
      this.writePart(this.rightLegMesh, slot, 0.028, 0.15, 0, -stride);
    }

    for (const m of this.allMeshes) {
      if (m.count > 0) m.instanceMatrix.needsUpdate = true;
    }
  }

  private writePart(
    mesh: THREE.InstancedMesh,
    slot: number,
    lx: number,
    ly: number,
    lz: number,
    rotX: number
  ): void {
    _partPos.set(lx, ly, lz);
    _partEuler.set(rotX, 0, 0, 'XYZ');
    _partQuat.setFromEuler(_partEuler);
    _localMat.compose(_partPos, _partQuat, _partScale);
    _partMat.multiplyMatrices(_mat, _localMat);
    mesh.setMatrixAt(slot, _partMat);
  }

  public dispose(): void {
    const mats = new Set<THREE.Material>();
    for (const m of this.allMeshes) {
      m.geometry.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mt) => mats.add(mt));
      } else {
        mats.add(m.material);
      }
    }
    mats.forEach((mt) => mt.dispose());
    this.agents = [];
  }
}
