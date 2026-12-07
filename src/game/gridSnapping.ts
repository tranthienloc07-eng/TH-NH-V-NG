import {
  BASE_EMPTY_LAND_PRICE,
  BASE_MARSH_LAND_PRICE,
  BUILDING_SPECS,
  canRoadsConnect,
  classifyRoadJunction,
  computeCityLevel,
  DRAINAGE_BUILD_COST,
  DRAINAGE_UPGRADE_COST,
  EMERGENCY_DRAINAGE_OVERDRAFT,
  evaluateOnboardingProgress,
  FLAG_BOULEVARD_UPGRADE_COST_BILLION,
  formatVnd,
  generateDefaultBuildingIdentity,
  generateDeterministicVietnameseDisplayName,
  getBuildingFinancialPreview,
  getDifficultySpec,
  getEffectiveRequiredWorkers,
  getToolUnlockRequirementLabel,
  GRID_SIZE,
  hasNeighborOfType,
  isBuiltStructure,
  isMainArterialRoad,
  isPublicServiceModule,
  isRoadTile,
  isToolUnlockedAtLevel,
  PRIVATE_AUCTION_BUILDING_POOL,
  PUBLIC_LAND_AUCTION_DURATION_DAYS,
  PUBLIC_LAND_EARLY_REFUND_RATE,
  PUBLIC_LAND_MIN_HOLD_DAYS,
  PUBLIC_LAND_STANDARD_REFUND_RATE,
  TILE_LABELS,
} from './constants';
import {
  calculateMacroEconomy,
  calculateRegionalTradeSummary,
  computeDrainageCoverage,
  evaluateImmediateCrisisClear,
  evaluatePublicLandUnreserveRefund,
  getCreditLimitInfo,
  getRegionLaborBalance,
  GlobalLedger,
  renameBuildingCustomName,
  sanitizeOrphanNuRiLinks,
} from './economy';
import { evaluateTileLandValueStatus, evaluateTileUtilitiesStatus } from './heatmaps';
import {
  BankLoan,
  CityGameState,
  CompensationLevel,
  DifficultyLevel,
  LaborTierCounts,
  LedgerEntry,
  MacroMetrics,
  PlacementRiskEvaluation,
  PlacementStatusResult,
  RegionBiome,
  RoadConnections,
  TileData,
  TileType,
  ToolId,
} from './types';

/**
 * ROAD01.2: Công tắc "Nối đường" toàn cục cho thao tác đặt/sửa đường mới.
 * - `true` (mặc định): giữ nguyên 100% thuật toán snap hiện có.
 * - `false`: nối theo trục (`roadAxis`), chặn tự nối giữa 2 đường song song.
 * Chỉ ảnh hưởng thao tác mới; ô đường cũ chưa phân trục vẫn giữ hình học legacy.
 */
let autoRoadConnectEnabled = true;
export function setAutoRoadConnectEnabled(enabled: boolean): void {
  autoRoadConnectEnabled = enabled;
}
export function isAutoRoadConnectEnabled(): boolean {
  return autoRoadConnectEnabled;
}

export function getRoadConnections(
  grid: TileData[][],
  x: number,
  z: number,
  selfRoadType?: TileType
): RoadConnections {
  const currentTileType =
    selfRoadType ??
    (z >= 0 &&
    z < grid.length &&
    x >= 0 &&
    x < grid[0].length &&
    isRoadTile(grid[z][x].type)
      ? grid[z][x].type
      : 'road_urban');

  const selfAxis =
    z >= 0 && z < grid.length && x >= 0 && x < grid[0].length
      ? grid[z][x]?.roadAxis
      : undefined;
  const useAxisAware = !autoRoadConnectEnabled && Boolean(selfAxis);

  const check = (nx: number, nz: number, dir: 'north' | 'south' | 'east' | 'west'): boolean => {
    if (nz < 0 || nz >= grid.length || nx < 0 || nx >= grid[0].length) {
      return false;
    }
    if (!canRoadsConnect(currentTileType, grid[nz][nx].type)) return false;
    if (!useAxisAware) return true;
    const nAxis = grid[nz][nx].roadAxis;
    if (!nAxis) return true; // Ô đường cũ chưa phân trục: giữ nguyên hình học legacy
    if (selfAxis === 'JUNCTION' || nAxis === 'JUNCTION') return true;
    const isVertical = dir === 'north' || dir === 'south';
    if (isVertical) {
      // Cấm tự nối ngang giữa 2 tuyến EW song song sát nhau
      return !(selfAxis === 'EW' && nAxis === 'EW');
    }
    // Cấm tự nối dọc giữa 2 tuyến NS song song sát nhau
    return !(selfAxis === 'NS' && nAxis === 'NS');
  };
  const north = check(x, z - 1, 'north');
  const south = check(x, z + 1, 'south');
  const west = check(x - 1, z, 'west');
  const east = check(x + 1, z, 'east');
  return {
    north,
    south,
    west,
    east,
    junctionType: classifyRoadJunction(north, south, west, east),
  };
}

export function detectRoadProximitySnap(
  grid: TileData[][],
  x: number,
  z: number,
  targetRoadType: TileType = 'road_urban'
): {
  previewConnections: RoadConnections;
  snappedGapTiles: { x: number; z: number }[];
  junctionLabel: string;
} {
  const snappedGapTiles: { x: number; z: number }[] = [];
  const dirs = [
    { dx: 0, dz: -1, key: 'north' as const },
    { dx: 0, dz: 1, key: 'south' as const },
    { dx: -1, dz: 0, key: 'west' as const },
    { dx: 1, dz: 0, key: 'east' as const },
  ];

  const conn = {
    north: false,
    south: false,
    west: false,
    east: false,
  };

  for (const d of dirs) {
    const nx1 = x + d.dx;
    const nz1 = z + d.dz;
    if (nz1 < 0 || nz1 >= grid.length || nx1 < 0 || nx1 >= grid[0].length) {
      continue;
    }
    if (canRoadsConnect(targetRoadType, grid[nz1][nx1].type)) {
      conn[d.key] = true;
    } else if (autoRoadConnectEnabled) {
      const nx2 = x + d.dx * 2;
      const nz2 = z + d.dz * 2;
      const midTile = grid[nz1][nx1];
      const canAutoSnapMid =
        (midTile.type === 'empty_land' || midTile.type === 'lowland_marsh') &&
        midTile.disputeTurns === 0;
      if (
        canAutoSnapMid &&
        nz2 >= 0 &&
        nz2 < grid.length &&
        nx2 >= 0 &&
        nx2 < grid[0].length &&
        isRoadTile(grid[nz2][nx2].type) &&
        canRoadsConnect(targetRoadType, grid[nz2][nx2].type)
      ) {
        conn[d.key] = true;
        snappedGapTiles.push({ x: nx1, z: nz1 });
      }
    }
  }

  const junctionType = classifyRoadJunction(
    conn.north,
    conn.south,
    conn.west,
    conn.east
  );

  const junctionLabel =
    junctionType === 'crossroad'
      ? 'Ngã Tư (Cross-Intersection)'
      : junctionType === 't_junction'
      ? 'Ngã Ba Chữ T (T-Junction)'
      : junctionType === 'corner'
      ? 'Khúc Cua Vuông Góc (L-Corner)'
      : junctionType === 'straight_we'
      ? 'Tuyến Đường Ngang (Tây - Đông)'
      : junctionType === 'straight_ns'
      ? 'Tuyến Đường Dọc (Bắc - Nam)'
      : 'Điểm Đường Đơn';

  return {
    previewConnections: { ...conn, junctionType },
    snappedGapTiles,
    junctionLabel,
  };
}

export function refreshAllRoadJunctions(grid: TileData[][]): void {
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (isRoadTile(tile.type)) {
        // ROAD01.2: khi tắt "Nối đường", ô đường cũ chưa phân trục giữ nguyên
        // junctionType để bảo toàn 100% hình học giao lộ đã xây trước đó.
        if (!autoRoadConnectEnabled && !tile.roadAxis) continue;
        const c = getRoadConnections(grid, x, z, tile.type);
        tile.junctionType = c.junctionType;
      } else {
        tile.junctionType = undefined;
      }
    }
  }
}

/**
 * ROAD01.2: Gán trục (`roadAxis`) cho ô đường vừa đặt khi tắt "Nối đường".
 * Ưu tiên nối thẳng cùng trục, lan truyền sang nhánh cụt cùng trục, và chuyển
 * thành `JUNCTION` khi có nhánh vuông góc chạm cạnh.
 */
function assignRoadAxisForPlacement(
  grid: TileData[][],
  x: number,
  z: number
): void {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const isRoad = (nx: number, nz: number): boolean =>
    nz >= 0 && nz < rows && nx >= 0 && nx < cols && isRoadTile(grid[nz][nx].type);
  const tile = grid[z]?.[x];
  if (!tile || !isRoadTile(tile.type)) return;

  const hasN = isRoad(x, z - 1);
  const hasS = isRoad(x, z + 1);
  const hasE = isRoad(x + 1, z);
  const hasW = isRoad(x - 1, z);
  const hasNS = hasN || hasS;
  const hasEW = hasE || hasW;

  let axis: 'EW' | 'NS' | 'JUNCTION' =
    hasNS && !hasEW
      ? 'NS'
      : hasEW && !hasNS
      ? 'EW'
      : hasNS && hasEW
      ? 'JUNCTION'
      : 'EW';

  const propagateStub = (nx: number, nz: number, expected: 'EW' | 'NS') => {
    if (!isRoad(nx, nz)) return;
    const n = grid[nz][nx];
    if (n.roadAxis) return;
    const nHasEW = isRoad(nx + 1, nz) || isRoad(nx - 1, nz);
    const nHasNS = isRoad(nx, nz + 1) || isRoad(nx, nz - 1);
    if (expected === 'NS' && nHasNS && !nHasEW) n.roadAxis = 'NS';
    if (expected === 'EW' && nHasEW && !nHasNS) n.roadAxis = 'EW';
  };

  // Lan truyền trục cho nhánh cụt cùng hướng trước khi kiểm tra vuông góc.
  if (axis === 'NS') {
    propagateStub(x, z - 1, 'NS');
    propagateStub(x, z + 1, 'NS');
  } else if (axis === 'EW') {
    propagateStub(x + 1, z, 'EW');
    propagateStub(x - 1, z, 'EW');
  }

  // Nếu có nhánh vuông góc đã phân trục chạm cạnh -> JUNCTION và đồng bộ nhánh đó.
  const perpNeighbors: { x: number; z: number }[] = [];
  if (hasN && grid[z - 1][x].roadAxis === 'EW') perpNeighbors.push({ x, z: z - 1 });
  if (hasS && grid[z + 1][x].roadAxis === 'EW') perpNeighbors.push({ x, z: z + 1 });
  if (hasE && grid[z][x + 1].roadAxis === 'NS') perpNeighbors.push({ x: x + 1, z });
  if (hasW && grid[z][x - 1].roadAxis === 'NS') perpNeighbors.push({ x: x - 1, z });
  if (perpNeighbors.length > 0) {
    axis = 'JUNCTION';
    for (const p of perpNeighbors) {
      grid[p.z][p.x].roadAxis = 'JUNCTION';
    }
  }

  tile.roadAxis = axis;
}

/**
 * Khuếch tán Giá Đất Đô Thị (`recalculateGridLandValues`):
 * Cập nhật `tile.landValue` dựa trên bán kính 3 ô xung quanh:
 * - Tăng mạnh gần `road_urban`, `road_ring`, `pub_school`, `pub_hospital`, `com_mall`, `com_office`
 * - Giảm mạnh khi gần `ind_factory` (ô nhiễm công nghiệp nặng)
 */
export function recalculateGridLandValues(grid: TileData[][]): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  const getNeighborLandImpact = (neighborType: TileType): number => {
    switch (neighborType) {
      case 'road_urban':
        return 1.35;
      case 'road_ring':
        return 2.4;
      case 'road_highway':
        return 1.8;
      case 'pub_school':
        return 3.2;
      case 'pub_hospital':
        return 3.5;
      case 'priv_school':
        return 2.6;
      case 'priv_hospital':
        return 2.8;
      case 'pub_admin':
        return 2.5;
      case 'com_mall':
        return 4.6;
      case 'com_office':
        return 5.4;
      case 'res_high':
        return 1.8;
      case 'showbiz_stadium':
        return 3.4;
      case 'research_institute':
        return 4.2;
      case 'national_university':
        return 5.0;
      case 'ind_factory':
        return -3.8;
      default:
        return 0;
    }
  };

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = grid[z][x];
      if (tile.type === 'river_water') {
        tile.landValue = 0;
        continue;
      }

      const basePrice =
        tile.elevation <= 0 ? BASE_MARSH_LAND_PRICE : BASE_EMPTY_LAND_PRICE;
      const spec = BUILDING_SPECS[tile.type];
      const selfBuildingValue =
        isBuiltStructure(tile.type) && spec
          ? Math.max(0.02, spec.costBillion * 0.65)
          : 0;
      const drainageValue = tile.hasDrainage ? 0.02 : 0;

      let diffusionDelta = 0;
      const zMin = Math.max(0, z - 3);
      const zMax = Math.min(rows - 1, z + 3);
      const xMin = Math.max(0, x - 3);
      const xMax = Math.min(cols - 1, x + 3);

      for (let rz = zMin; rz <= zMax; rz++) {
        for (let rx = xMin; rx <= xMax; rx++) {
          if (rx === x && rz === z) continue;
          const dist = Math.max(Math.abs(rx - x), Math.abs(rz - z));
          if (dist > 3) continue;
          const neighbor = grid[rz][rx];
          const rawImpact = getNeighborLandImpact(neighbor.type);
          if (rawImpact === 0) continue;
          const falloff = (4 - dist) / 3; // dist 1 => 1.0, dist 2 => 0.667, dist 3 => 0.333
          diffusionDelta += rawImpact * falloff;
        }
      }

      const computed = Math.max(
        0.0005,
        Math.min(180, basePrice + selfBuildingValue + drainageValue + diffusionDelta)
      );
      tile.landValue = Number(computed.toFixed(3));
    }
  }
}

function makeEmptyTile(
  x: number,
  z: number,
  type: TileType,
  elevation: number
): TileData {
  const landValue =
    type === 'river_water'
      ? 0
      : elevation <= 0
      ? BASE_MARSH_LAND_PRICE
      : BASE_EMPTY_LAND_PRICE;

  return {
    x,
    z,
    type,
    elevation,
    landValue,
    hasDrainage: false,
    drainageRemainingDays: 0,
    isFlooded: false,
    sidewalkVendors: false,
    disputeTurns: 0,
    supplyRatio: 1.0,
    level: 1,
    isUpgraded: false,
    constructionTotalDays: 0,
    constructionRemainingDays: 0,
    maxCapacity: 0,
    currentOccupants: 0,
    occupantsByTier: { unskilled: 0, skilled: 0, educated: 0 },
    minimumWealthLevel: 'low',
    requiredWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    assignedWorkers: { unskilled: 0, skilled: 0, educated: 0 },
    lowEfficiencyMonths: 0,
    localSupplyIndex: 100,
  };
}

export function createBiomeGrid(
  biome: RegionBiome = 'river_delta',
  seedOffset = 0
): TileData[][] {
  const grid: TileData[][] = [];

  for (let z = 0; z < GRID_SIZE; z++) {
    const row: TileData[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      let type: TileType = 'empty_land';
      let elevation = 1;

      if (biome === 'archipelago') {
        // Quần đảo & vịnh biển: 3 cụm đảo nổi xen kẽ mặt nước rộng để nuôi thủy sản & bắc cầu
        const island1 = Math.hypot((x - 4) * 0.9, z - 4) <= 3.6;
        const island2 = Math.hypot(x - 13, (z - 5) * 0.95) <= 3.3;
        const island3 = Math.hypot((x - 9) * 0.8, z - 13) <= 3.9;
        const isLand = island1 || island2 || island3;
        if (!isLand) {
          type = 'river_water';
          elevation = -1;
        } else {
          const isCore =
            Math.hypot((x - 4) * 0.9, z - 4) <= 2.3 ||
            Math.hypot(x - 13, (z - 5) * 0.95) <= 2.0 ||
            Math.hypot((x - 9) * 0.8, z - 13) <= 2.5;
          type = isCore ? 'empty_land' : 'lowland_marsh';
          elevation = isCore ? (x < 5 ? 2 : 1) : 0;
        }
      } else if (biome === 'lowland_valley') {
        // Thung lũng trũng phù sa: đất trũng màu mỡ, suối hẹp uốn lượn & 2 dải gò cao ven biên
        const streamCenter =
          9 + Math.round(Math.sin((z + seedOffset) * 0.45) * 1.4);
        const isRiver = x === streamCenter;
        const isRidge = x <= 2 || x >= GRID_SIZE - 3;
        if (isRiver) {
          type = 'river_water';
          elevation = -1;
        } else if (isRidge) {
          type = 'empty_land';
          elevation = 1;
        } else {
          type = 'lowland_marsh';
          elevation = 0;
        }
      } else if (biome === 'rocky_highland') {
        // Cao nguyên đá cao: nền gò cao elevation = 2 miễn nhiễm ngập lụt + khe suối nhỏ ở rìa
        const gorgeCenter = 14 + Math.round(Math.cos((z + seedOffset) * 0.35));
        const isRiver = x === gorgeCenter;
        const isTerrace = Math.abs(x - gorgeCenter) === 1;
        if (isRiver) {
          type = 'river_water';
          elevation = -1;
        } else if (isTerrace) {
          type = 'empty_land';
          elevation = 1;
        } else {
          type = 'empty_land';
          elevation = 2;
        }
      } else {
        // 'river_delta' (mặc định): Đồng bằng sông nước cân bằng (Sông trục Đông-Tây tại z = 11..12)
        const riverRow = 11 + (Math.abs(seedOffset) % 2 === 1 ? 0 : 0);
        const isRiver = z === riverRow || z === riverRow + 1;
        const isNearRiver =
          (z === riverRow - 1 || z === riverRow + 2) && !isRiver;

        type = isRiver
          ? 'river_water'
          : isNearRiver
          ? 'lowland_marsh'
          : 'empty_land';
        elevation = isRiver ? -1 : isNearRiver ? 0 : z <= 2 || x < 4 ? 2 : 1;
      }

      row.push(makeEmptyTile(x, z, type, elevation));
    }
    grid.push(row);
  }

  return grid;
}

export function createInitialGrid(seedOffset = 0): TileData[][] {
  return createBiomeGrid('river_delta', seedOffset);
}

/**
 * Kiểm tra điều kiện tiên quyết (Prerequisites) trước khi cho phép khởi công xây dựng bất kỳ công trình nào
 */
export function validateBuildPrerequisites(
  grid: TileData[][],
  x: number,
  z: number,
  targetType: TileType,
  metrics: MacroMetrics,
  forceFullUtilities = false
): { allowed: boolean; reason?: string } {
  if (
    isRoadTile(targetType) ||
    targetType === 'agr_farm' ||
    targetType === 'util_power_water' ||
    targetType === 'park'
  ) {
    return { allowed: true };
  }

  const nearAnyRoad = hasNeighborOfType(grid, x, z, [
    'road_alley',
    'road_urban',
    'road_ring',
    'road_highway',
  ]);
  const nearMainRoad = hasNeighborOfType(grid, x, z, [
    'road_urban',
    'road_ring',
    'road_highway',
  ]);

  if (!nearAnyRoad) {
    return {
      allowed: false,
      reason: `Điều kiện quy hoạch: Không thể xây ${TILE_LABELS[targetType]} giữa đất trống chưa có đường! Hãy xây Đường Hẻm [1], Đường Nhựa [2], Vành Đai [K] hoặc Cao Tốc [3] dẫn tới ô (${x + 1}, ${z + 1}) trước.`,
    };
  }

  const requiresMainRoad =
    targetType === 'res_high' ||
    targetType === 'com_mall' ||
    targetType === 'com_office' ||
    targetType === 'ind_fdi' ||
    targetType === 'pub_edu_med' ||
    targetType === 'pub_hospital' ||
    targetType === 'priv_hospital' ||
    targetType === 'priv_school' ||
    targetType === 'showbiz_stadium' ||
    targetType === 'infra_train_station' ||
    targetType === 'research_institute' ||
    targetType === 'national_university';

  if (requiresMainRoad && !nearMainRoad) {
    return {
      allowed: false,
      reason: `Điều kiện hạ tầng: ${TILE_LABELS[targetType]} có quy mô lớn, xe cứu hỏa và xe cấp cứu không thể vào Đường Hẻm [1]! Bắt buộc phải đặt sát cạnh Đường Nhựa Đô Thị [2], Đường Vành Đai [K] hoặc Cao Tốc [3].`,
    };
  }

  const requiresPowerWater =
    targetType === 'com_mall' ||
    targetType === 'com_office' ||
    targetType === 'ind_fdi' ||
    targetType === 'showbiz_stadium';

  if (requiresPowerWater && !forceFullUtilities) {
    let hasPowerWater = false;
    for (let rz = 0; rz < grid.length; rz++) {
      for (let rx = 0; rx < grid[rz].length; rx++) {
        if (grid[rz][rx].type === 'util_power_water') {
          hasPowerWater = true;
          break;
        }
      }
    }
    if (!hasPowerWater) {
      return {
        allowed: false,
        reason: `Điều kiện tiện ích: Cần xây ít nhất 1 công trình Thủy Lợi, Điện & Cấp Thoát Nước [I] trước khi khởi công ${TILE_LABELS[targetType]}!`,
      };
    }
  }

  if (targetType === 'ind_fdi' && metrics.pci < 55) {
    return {
      allowed: false,
      reason: `Điều kiện thu hút FDI: Chỉ số PCI hiện tại (${metrics.pci}/100) chưa đạt ngưỡng 55 để tập đoàn bán dẫn đặt nhà máy! Hãy xây UBND [U], Thủy Lợi & Điện [I] hoặc ưu đãi thuế FDI.`,
    };
  }

  if (targetType === 'showbiz_stadium' && metrics.population < 80) {
    return {
      allowed: false,
      reason: `Điều kiện dân sinh: Thành phố cần đạt tối thiểu 80 cư dân (hiện có ${metrics.population} người) mới đủ điều kiện khởi công Tổ Hợp Sân Vận Động & Showbiz [J]!`,
    };
  }

  return { allowed: true };
}

/**
 * ECON04.0: Ràng buộc hạ tầng bắt buộc trước khi khoanh đất công đấu giá (`act_reserve_land`):
 * Ô đất phải hội tụ đủ 3 yếu tố: Đường kết nối + Điện + Nước.
 */
export function checkPublicLandInfraPrerequisites(
  grid: TileData[][],
  x: number,
  z: number,
  utilityLoadPercent = 0,
  forceFullUtilities = false
): {
  allowed: boolean;
  reason?: string;
  hasRoad: boolean;
  hasPower: boolean;
  hasWater: boolean;
} {
  const hasRoad = hasNeighborOfType(grid, x, z, [
    'road_alley',
    'road_urban',
    'road_ring',
    'road_highway',
  ]);
  const utilityStatus = evaluateTileUtilitiesStatus(
    grid,
    x,
    z,
    utilityLoadPercent,
    forceFullUtilities
  );
  const hasPower = utilityStatus.hasPower;
  const hasWater = utilityStatus.hasWater;

  if (!hasRoad || !hasPower || !hasWater) {
    return {
      allowed: false,
      reason: 'Cần đủ Đường, Điện và Nước trước khi khoanh đất công đấu giá',
      hasRoad,
      hasPower,
      hasWater,
    };
  }

  return {
    allowed: true,
    hasRoad,
    hasPower,
    hasWater,
  };
}

/**
 * Kiểm tra va chạm (Collision Detection) cho Mô hình 3D Ghost Preview (`previewMesh`)
 */
export function detectGhostCollision(
  grid: TileData[][],
  x: number,
  z: number,
  toolId?: ToolId
): {
  isColliding: boolean;
  collidedWithType: TileType | null;
  collidedWithLabel: string | null;
  collisionReason: string | null;
} {
  if (
    !toolId ||
    toolId === 'inspect' ||
    toolId === 'act_clearance' ||
    toolId === 'act_reserve_land' ||
    toolId === 'sub_drainage'
  ) {
    return {
      isColliding: false,
      collidedWithType: null,
      collidedWithLabel: null,
      collisionReason: null,
    };
  }

  if (z < 0 || z >= grid.length || x < 0 || x >= grid[0].length) {
    return {
      isColliding: false,
      collidedWithType: null,
      collidedWithLabel: null,
      collisionReason: null,
    };
  }

  const tile = grid[z][x];
  if (isBuiltStructure(tile.type)) {
    const label = TILE_LABELS[tile.type];
    return {
      isColliding: true,
      collidedWithType: tile.type,
      collidedWithLabel: label,
      collisionReason: `Va chạm công trình: Không thể đặt đè lên ${label}!`,
    };
  }

  return {
    isColliding: false,
    collidedWithType: null,
    collidedWithLabel: null,
    collisionReason: null,
  };
}

/**
 * Kiểm tra nhanh ô đất (x, z) có đủ điều kiện đặt công trình/công cụ đang chọn hay không
 */
export function canPlaceToolAtTile(
  state: CityGameState,
  x: number,
  z: number,
  toolId?: ToolId,
  bypassLevelLock = true
): {
  allowed: boolean;
  isGhostBuilding: boolean;
  isColliding: boolean;
  collidedWithLabel?: string;
  reason?: string;
} {
  const activeTool = toolId ?? state.selectedTool;
  if (activeTool === 'inspect' || activeTool === 'act_clearance') {
    return { allowed: false, isGhostBuilding: false, isColliding: false };
  }

  if (z < 0 || z >= state.grid.length || x < 0 || x >= state.grid[0].length) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: 'Tọa độ ngoài phạm vi quy hoạch.',
    };
  }

  const tile = state.grid[z][x];

  if (activeTool === 'sub_drainage') {
    if (tile.type === 'river_water') {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: true,
        reason: 'Không thể lắp cống thoát nước trên lòng sông.',
      };
    }
    if (
      tile.hasDrainage ||
      (tile.drainageRemainingDays && tile.drainageRemainingDays > 0) ||
      Boolean(tile.drainageCoveredBy)
    ) {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: false,
        reason:
          'Ô này đã có hệ thống thoát nước hoặc đã được phủ sóng bởi cống nâng cấp (1+6 ô).',
      };
    }
    const creditInfo = getCreditLimitInfo(state);
    const inflationMult = 1 + creditInfo.constructionSurchargePercent / 100;
    const cost = Number((DRAINAGE_BUILD_COST * inflationMult).toFixed(4));
    if (state.treasury - cost < EMERGENCY_DRAINAGE_OVERDRAFT) {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: false,
        reason: `Vượt hạn mức thấu chi chống ngập (${EMERGENCY_DRAINAGE_OVERDRAFT} Tỷ VNĐ).`,
      };
    }
    return { allowed: true, isGhostBuilding: false, isColliding: false };
  }

  if (activeTool === 'act_reserve_land') {
    if (tile.type !== 'empty_land' && tile.type !== 'lowland_marsh') {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: true,
        reason: 'Chỉ khoanh quỹ đất công trên Đất Trống hoặc Đất Trũng chưa xây dựng.',
      };
    }
    if (tile.isReservedPublicLand) {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: false,
        reason: 'Ô đất này đã được khoanh quỹ đất công.',
      };
    }
    const infraCheck = checkPublicLandInfraPrerequisites(
      state.grid,
      x,
      z,
      state.metrics.utilityLoadPercent ?? 0,
      Boolean(state.devMode?.enabled && state.devMode.forceFullUtilities)
    );
    if (!infraCheck.allowed) {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: false,
        reason: infraCheck.reason,
      };
    }
    const reserveCost = Math.max(0.0005, tile.landValue);
    if (state.treasury < reserveCost) {
      return {
        allowed: false,
        isGhostBuilding: false,
        isColliding: false,
        reason: 'Ngân sách không đủ để đặt cọc khoanh đất.',
      };
    }
    return { allowed: true, isGhostBuilding: false, isColliding: false };
  }

  const targetType = activeTool as TileType;
  const spec = BUILDING_SPECS[targetType];
  if (!spec) {
    return { allowed: false, isGhostBuilding: false, isColliding: false };
  }

  const collision = detectGhostCollision(state.grid, x, z, activeTool);
  if (collision.isColliding) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: true,
      collidedWithLabel: collision.collidedWithLabel ?? undefined,
      reason:
        collision.collisionReason ?? 'Ô đất đã có công trình hiện hữu.',
    };
  }

  if (
    !bypassLevelLock &&
    !isToolUnlockedAtLevel(activeTool, state.cityLevel ?? 1)
  ) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: getToolUnlockRequirementLabel(activeTool),
    };
  }

  if (state.treasury < 0) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: 'Ngân sách không đủ',
    };
  }

  if (tile.disputeTurns > 0) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: 'Đang vướng khiếu kiện giải phóng mặt bằng.',
    };
  }

  if (
    tile.type === 'river_water' &&
    !isRoadTile(targetType) &&
    targetType !== 'agr_farm'
  ) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: 'Trên sông chỉ có thể xây cầu đường bộ hoặc Trang trại Thủy sản.',
    };
  }

  const prereq = validateBuildPrerequisites(
    state.grid,
    x,
    z,
    targetType,
    state.metrics,
    Boolean(state.devMode?.enabled && state.devMode.forceFullUtilities)
  );
  if (!prereq.allowed) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: prereq.reason,
    };
  }

  const bridgeSurcharge =
    tile.type === 'river_water' && isRoadTile(targetType)
      ? targetType === 'road_alley'
        ? 0.12
        : 0.35
      : 0;
  const totalCost = spec.costBillion + bridgeSurcharge;
  if (state.treasury < totalCost) {
    return {
      allowed: false,
      isGhostBuilding: true,
      isColliding: false,
      reason: 'Ngân sách không đủ',
    };
  }

  return { allowed: true, isGhostBuilding: true, isColliding: false };
}

/**
 * Pre-flight Check trước khi trừ tiền (`evaluatePlacementRisk`):
 * Kiểm tra nếu thiếu nhân sự phù hợp hoặc upkeep > 15% thu nhập dự kiến,
 * trả về dữ liệu cảnh báo để bật hộp thoại xác nhận màu vàng ("Vẫn Xây" hoặc "Hủy").
 */
export function evaluatePlacementRisk(
  state: CityGameState,
  toolId: ToolId,
  _x: number,
  _z: number
): PlacementRiskEvaluation {
  const emptyTier: LaborTierCounts = { unskilled: 0, skilled: 0, educated: 0 };

  if (
    toolId === 'inspect' ||
    toolId === 'act_clearance' ||
    toolId === 'act_reserve_land' ||
    toolId === 'sub_drainage' ||
    isRoadTile(toolId as TileType)
  ) {
    return {
      hasRisk: false,
      missingWorkersTotal: 0,
      missingByTier: emptyTier,
      expectedMonthlyUpkeep: 0,
      expectedMonthlyRevenueContribution: 0,
      expectedMonthlyNetDeficit: 0,
      upkeepToRevenuePercent: 0,
      isWorkerShortageRisk: false,
      isUpkeepOverThresholdRisk: false,
      reasons: [],
      warningTitle: '',
      warningMessage: '',
    };
  }

  const targetType = toolId as TileType;
  const spec = BUILDING_SPECS[targetType];
  if (!spec) {
    return {
      hasRisk: false,
      missingWorkersTotal: 0,
      missingByTier: emptyTier,
      expectedMonthlyUpkeep: 0,
      expectedMonthlyRevenueContribution: 0,
      expectedMonthlyNetDeficit: 0,
      upkeepToRevenuePercent: 0,
      isWorkerShortageRisk: false,
      isUpkeepOverThresholdRisk: false,
      reasons: [],
      warningTitle: '',
      warningMessage: '',
    };
  }

  const preview = getBuildingFinancialPreview(
    targetType,
    state.policies,
    state.difficulty ?? 'hard'
  );
  const req = getEffectiveRequiredWorkers(spec.requiredWorkers);
  const reqTotal = req.unskilled + req.skilled + req.educated;

  const availUnskilled = Math.max(
    0,
    state.metrics.labor.unskilled - state.metrics.labor.employedUnskilled
  );
  const availSkilled = Math.max(
    0,
    state.metrics.labor.skilled - state.metrics.labor.employedSkilled
  );
  const availEducated = Math.max(
    0,
    state.metrics.labor.educated - state.metrics.labor.employedEducated
  );

  const missingByTier: LaborTierCounts = {
    unskilled: Math.max(0, req.unskilled - availUnskilled),
    skilled: Math.max(0, req.skilled - availSkilled),
    educated: Math.max(0, req.educated - availEducated),
  };
  const missingWorkersTotal =
    missingByTier.unskilled + missingByTier.skilled + missingByTier.educated;

  const isWorkerShortageRisk = reqTotal > 0 && missingWorkersTotal > 0;

  const staffedRatio =
    reqTotal > 0
      ? Math.max(0, (reqTotal - missingWorkersTotal) / reqTotal)
      : 1;
  const expectedMonthlyUpkeep = preview.upkeepBillion;
  const expectedMonthlyRevenueContribution = Number(
    (preview.expectedMonthlyTaxOrOutputBillion * staffedRatio).toFixed(3)
  );

  // So sánh upkeep với thu nhập dự kiến của thành phố (hoặc thu nhập công trình)
  const expectedCityRevenue = Math.max(
    0.4,
    state.metrics.monthlyRevenue + expectedMonthlyRevenueContribution
  );
  const upkeepToRevenuePercent =
    expectedMonthlyUpkeep > 0
      ? Math.round((expectedMonthlyUpkeep / expectedCityRevenue) * 100)
      : 0;

  const isUpkeepOverThresholdRisk =
    expectedMonthlyUpkeep > 0 && upkeepToRevenuePercent > 15;

  const expectedMonthlyNetDeficit = Number(
    Math.max(
      0,
      expectedMonthlyUpkeep - expectedMonthlyRevenueContribution
    ).toFixed(3)
  );

  const reasons: string[] = [];
  if (isWorkerShortageRisk) {
    const tierParts: string[] = [];
    if (missingByTier.unskilled > 0)
      tierParts.push(`${missingByTier.unskilled} Phổ thông`);
    if (missingByTier.skilled > 0)
      tierParts.push(`${missingByTier.skilled} Trung cấp`);
    if (missingByTier.educated > 0)
      tierParts.push(`${missingByTier.educated} Bằng cấp`);
    reasons.push(
      `Thiếu ${missingWorkersTotal}/${reqTotal} nhân sự (${tierParts.join(', ')}) — công trình chỉ đạt ~${Math.round(staffedRatio * 100)}% công suất.`
    );
  }

  if (isUpkeepOverThresholdRisk) {
    reasons.push(
      `Phí duy trì (${formatVnd(expectedMonthlyUpkeep)}/tháng) chiếm ${upkeepToRevenuePercent}% tổng thu ngân sách dự kiến (> ngưỡng an toàn 15%).`
    );
  }

  const hasRisk = isWorkerShortageRisk || isUpkeepOverThresholdRisk;
  const warningTitle = `Cảnh Báo Rủi Ro Tài Chính & Nhân Sự: ${TILE_LABELS[targetType]}`;
  const deficitLabel =
    expectedMonthlyNetDeficit > 0
      ? `Dự kiến thâm hụt ròng -${formatVnd(expectedMonthlyNetDeficit)}/tháng.`
      : `Thu ròng dự kiến chỉ đạt +${formatVnd(Math.max(0, expectedMonthlyRevenueContribution - expectedMonthlyUpkeep))}/tháng.`;

  return {
    hasRisk,
    missingWorkersTotal,
    missingByTier,
    expectedMonthlyUpkeep,
    expectedMonthlyRevenueContribution,
    expectedMonthlyNetDeficit,
    upkeepToRevenuePercent,
    isWorkerShortageRisk,
    isUpkeepOverThresholdRisk,
    reasons,
    warningTitle,
    warningMessage: hasRisk ? `${reasons.join(' ')} ${deficitLabel}` : '',
  };
}

export function calculateLandClearanceCost(
  tile: TileData,
  compensationLevel: CompensationLevel,
  difficulty: DifficultyLevel = 'hard'
): {
  canClear: boolean;
  isWildLandClearance: boolean;
  compensationCost: number;
  protestDelayTurns: number;
  stabilityPenalty: number;
} {
  if (tile.type === 'river_water') {
    return {
      canClear: false,
      isWildLandClearance: false,
      compensationCost: 0,
      protestDelayTurns: 0,
      stabilityPenalty: 0,
    };
  }

  const multiplier =
    compensationLevel === 'low'
      ? 0.65
      : compensationLevel === 'fair'
      ? 1.0
      : 1.35;

  const diffClearanceMult = getDifficultySpec(difficulty).clearanceCostMultiplier;

  const reservedDiscountMult = tile.isReservedPublicLand ? 0.3 : 1.0;

  if (!isBuiltStructure(tile.type)) {
    const baseWildPrice =
      tile.type === 'lowland_marsh'
        ? BASE_MARSH_LAND_PRICE
        : BASE_EMPTY_LAND_PRICE;
    const rawWildCost = Math.max(
      0.0005,
      Math.min(0.0015, baseWildPrice * multiplier * diffClearanceMult)
    );
    const wildCost = Number((rawWildCost * reservedDiscountMult).toFixed(4));
    return {
      canClear: true,
      isWildLandClearance: true,
      compensationCost: wildCost,
      protestDelayTurns: 0,
      stabilityPenalty: 0,
    };
  }

  const structureWeight =
    tile.type === 'res_high' ||
    tile.type === 'com_mall' ||
    tile.type === 'com_office'
      ? 1.15
      : tile.type === 'com_market' ||
        tile.type === 'res_mid' ||
        tile.type === 'ind_food'
      ? 1.0
      : 0.85;

  const compensationCost = Number(
    (
      Math.max(
        0.005,
        tile.landValue * multiplier * structureWeight * diffClearanceMult
      ) * reservedDiscountMult
    ).toFixed(3)
  );

  const protestDelayTurns =
    compensationLevel === 'low' && !isRoadTile(tile.type) ? 2 : 0;
  const stabilityPenalty =
    compensationLevel === 'low' ? 6 : compensationLevel === 'fair' ? 1 : -2;

  return {
    canClear: true,
    isWildLandClearance: false,
    compensationCost,
    protestDelayTurns,
    stabilityPenalty,
  };
}

export interface ToolActionResult {
  nextState: CityGameState;
  success: boolean;
  message: string;
  costDelta: number;
  effectType: 'build' | 'clearance' | 'drainage' | 'inspect' | 'error';
}

function initializeTileWithSpec(
  tile: TileData,
  targetType: TileType,
  instanceSeq: number
): void {
  const spec = BUILDING_SPECS[targetType];
  const { instanceId, customName } = generateDefaultBuildingIdentity(
    targetType,
    instanceSeq
  );
  tile.type = targetType;
  tile.instanceId = instanceId;
  tile.customName =
    targetType === 'agr_farm' && tile.elevation === -1
      ? `Nuôi Trồng Thủy Sản #${Math.max(1, instanceSeq)}`
      : customName;
  tile.displayName = generateDeterministicVietnameseDisplayName(
    targetType,
    tile.x,
    tile.z,
    instanceSeq,
    tile.elevation,
    false
  );
  tile.isCustomRenamed = false;
  tile.isFlagBoulevard = false;
  tile.isUpgraded = false;
  tile.level = 1;
  tile.constructionTotalDays = spec.constructionDays;
  tile.constructionRemainingDays = spec.constructionDays;
  tile.maxCapacity = spec.maxCapacity;
  tile.currentOccupants = 0;
  tile.occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
  tile.minimumWealthLevel = spec.minimumWealthLevel;
  tile.requiredWorkers = { ...spec.requiredWorkers };
  tile.assignedWorkers = { unskilled: 0, skilled: 0, educated: 0 };
  tile.revenue = 0;
  tile.taxPIT = 0;
  tile.taxCIT = 0;
  tile.maintenanceCost = Number(spec.maintenanceBillion.toFixed(4));
  tile.netIncome = Number((-spec.maintenanceBillion).toFixed(4));
  tile.lowEfficiencyMonths = 0;
  tile.localSupplyIndex = 100;
  tile.landValue = Number(
    Math.min(
      180,
      tile.landValue + Math.max(0.02, spec.costBillion * 0.85)
    ).toFixed(3)
  );
  if (
    targetType === 'road_highway' ||
    targetType === 'road_ring' ||
    targetType === 'ind_fdi'
  ) {
    tile.hasDrainage = true;
  }
  if (targetType === 'national_university') {
    tile.universityOwnershipMode = 'public';
    tile.universityOwnershipLocked = false;
    tile.universityTuitionMultiplier = 1.0;
    tile.universityEnrolledStudents = { unskilled: 0, skilled: 0, educated: 0 };
    tile.universitySubsidizedByResearch = false;
  }
  if (targetType === 'research_institute') {
    tile.riAutoRenew = true;
    tile.riSelectedSubsidyCoords = [];
    tile.riTechTransferActive = false;
    tile.riExchangeSentCountThisCycle = 0;
    tile.riExchangeSentBreakdown = { unskilled: 0, skilled: 0, educated: 0 };
    tile.riShortageAlerts = [];
  }
}

export function applyToolToTile(
  state: CityGameState,
  x: number,
  z: number,
  toolId?: ToolId,
  bypassLevelLock?: boolean
): ToolActionResult {
  const activeTool = toolId ?? state.selectedTool;
  const shouldBypassLevelLock = bypassLevelLock ?? (toolId !== undefined);

  if (z < 0 || z >= state.grid.length || x < 0 || x >= state.grid[0].length) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ ngoài phạm vi quy hoạch.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      universityEnrolledStudents: cell.universityEnrolledStudents
        ? { ...cell.universityEnrolledStudents }
        : undefined,
      riExchangeSentBreakdown: cell.riExchangeSentBreakdown
        ? { ...cell.riExchangeSentBreakdown }
        : undefined,
    }))
  );
  const tile = nextGrid[z][x];
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;

  if (activeTool === 'inspect') {
    const lv = evaluateTileLandValueStatus(tile).landValue;
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Đang khảo sát ô (${x + 1}, ${z + 1}): ${TILE_LABELS[tile.type]} — Giá trị đất: ${formatVnd(lv, true)}/ô.`,
      },
      success: true,
      message: `Đã chọn ô (${x + 1}, ${z + 1})`,
      costDelta: 0,
      effectType: 'inspect',
    };
  }

  if (
    !shouldBypassLevelLock &&
    !isToolUnlockedAtLevel(activeTool, state.cityLevel ?? 1)
  ) {
    const reqMsg = getToolUnlockRequirementLabel(activeTool);
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `🔒 Chưa mở khóa công trình: ${reqMsg}!`,
      },
      success: false,
      message: reqMsg,
      costDelta: 0,
      effectType: 'error',
    };
  }

  if (activeTool === 'sub_drainage') {
    if (tile.type === 'river_water') {
      return {
        nextState: { ...state, selectedTile: { x, z } },
        success: false,
        message: 'Không thể lắp ống thoát nước trực tiếp trên lòng sông.',
        costDelta: 0,
        effectType: 'error',
      };
    }
    if (
      tile.hasDrainage ||
      (tile.drainageRemainingDays && tile.drainageRemainingDays > 0)
    ) {
      return {
        nextState: { ...state, selectedTile: { x, z } },
        success: false,
        message: 'Phân khu này đã có hoặc đang lắp đặt ống cống thoát nước.',
        costDelta: 0,
        effectType: 'error',
      };
    }
    const creditInfo = getCreditLimitInfo(state);
    const inflationMult = 1 + creditInfo.constructionSurchargePercent / 100;
    const cost = Number((DRAINAGE_BUILD_COST * inflationMult).toFixed(4));
    const projectedTreasury = Number((state.treasury - cost).toFixed(4));
    if (projectedTreasury < EMERGENCY_DRAINAGE_OVERDRAFT) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner: `Vượt hạn mức thấu chi chống ngập (${EMERGENCY_DRAINAGE_OVERDRAFT} Tỷ VNĐ)! Cần ${formatVnd(cost, true)} nhưng ngân sách hiện có ${formatVnd(state.treasury, true)}.`,
        },
        success: false,
        message: 'Ngân sách không đủ',
        costDelta: 0,
        effectType: 'error',
      };
    }

    tile.drainageRemainingDays = 1;
    tile.isDrainageUpgraded = false;
    tile.landValue = Number((tile.landValue + 0.02).toFixed(3));

    const nextTreasury = projectedTreasury;
    const nextMetrics = calculateMacroEconomy(
      nextGrid,
      state.policies,
      state.season,
      state.activeConcertMonths,
      nextTreasury,
      state.crisisMonthsElapsed,
      state.difficulty,
      undefined,
      state.month,
      state.year,
      state.cityLevel ?? 1,
      state.devMode
    );
    const nextCityLevel = computeCityLevel(
      nextMetrics.population,
      nextTreasury,
      state.cityLevel ?? 1
    );
    const obEval = evaluateOnboardingProgress(
      nextGrid,
      nextMetrics.population,
      nextCityLevel,
      state.completedQuests ?? []
    );

    const overdraftNote =
      nextTreasury < 0 ? ' (Dùng hạn mức thấu chi chống ngập tới -1,5 Tỷ)' : '';
    const builtState: CityGameState = {
      ...state,
      treasury: nextTreasury,
      sharedTreasury: nextTreasury,
      bestPci: Math.max(state.bestPci, nextMetrics.pci),
      selectedTile: { x, z },
      grid: nextGrid,
      regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
      metrics: nextMetrics,
      cityLevel: nextCityLevel,
      onboardingStep: obEval.onboardingStep,
      onboardingCompleted: obEval.onboardingCompleted,
      completedQuests: obEval.completedQuests,
      lastEventBanner: `Đang lắp Ống Thoát Nước tại (${x + 1}, ${z + 1}) (-${formatVnd(cost, true)} · Hoàn thiện sau 1 ngày)${overdraftNote}.`,
    };
    const crisisRes = evaluateImmediateCrisisClear(builtState);

    return {
      nextState: crisisRes.nextState,
      success: true,
      message: 'Đang lắp đặt ống thoát nước (1 ngày)',
      costDelta: -cost,
      effectType: 'drainage',
    };
  }

  if (state.treasury < 0) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Ngân sách không đủ! Ngân sách hiện đang âm (${formatVnd(state.treasury, true)}), không thể thi công công trình mới (riêng Cống thoát nước được thấu chi khẩn cấp tới -1,5 Tỷ).`,
      },
      success: false,
      message: 'Ngân sách không đủ',
      costDelta: 0,
      effectType: 'error',
    };
  }

  if (activeTool === 'act_reserve_land') {
    if (tile.type !== 'empty_land' && tile.type !== 'lowland_marsh') {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner:
            'Chỉ có thể Khoanh Quỹ Đất Công trên Đất Trống hoặc Đất Trũng chưa xây dựng.',
        },
        success: false,
        message: 'Chỉ khoanh quỹ đất công trên đất trống/đất trũng.',
        costDelta: 0,
        effectType: 'error',
      };
    }

    if (tile.isReservedPublicLand) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner: `Ô đất (${x + 1}, ${z + 1}) đã được khoanh quỹ đất công trước đó!`,
        },
        success: false,
        message: 'Ô đất đã được khoanh quỹ đất công.',
        costDelta: 0,
        effectType: 'error',
      };
    }

    const infraCheck = checkPublicLandInfraPrerequisites(
      nextGrid,
      x,
      z,
      state.metrics.utilityLoadPercent ?? 0,
      Boolean(state.devMode?.enabled && state.devMode.forceFullUtilities)
    );
    if (!infraCheck.allowed) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner:
            infraCheck.reason ??
            'Cần đủ Đường, Điện và Nước trước khi khoanh đất công đấu giá',
        },
        success: false,
        message:
          infraCheck.reason ??
          'Cần đủ Đường, Điện và Nước trước khi khoanh đất công đấu giá',
        costDelta: 0,
        effectType: 'error',
      };
    }

    const reserveCost = Number(Math.max(0.0005, tile.landValue).toFixed(4));
    if (state.treasury < reserveCost) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(reserveCost, true)} (100% giá đất hiện tại) để khoanh quỹ đất công tại (${x + 1}, ${z + 1}).`,
        },
        success: false,
        message: 'Ngân sách không đủ',
        costDelta: 0,
        effectType: 'error',
      };
    }

    tile.isReservedPublicLand = true;
    tile.reservedCostPaid = reserveCost;
    tile.publicLandAgeDays = 0;
    tile.auctionRemainingDays = 0;
    tile.auctionTotalDays = 0;

    const nextTreasury = Number((state.treasury - reserveCost).toFixed(4));
    const nextMetrics = calculateMacroEconomy(
      nextGrid,
      state.policies,
      state.season,
      state.activeConcertMonths,
      nextTreasury,
      state.crisisMonthsElapsed,
      state.difficulty,
      undefined,
      state.month,
      state.year,
      state.cityLevel ?? 1,
      state.devMode
    );

    const reserveLedgerEntry: LedgerEntry = {
      id: `RESERVE-Y${state.year}-M${state.month}-D${state.day}-${x + 1}x${z + 1}`,
      day: state.day,
      month: state.month,
      year: state.year,
      season: state.season,
      entryType: 'daily_build',
      summary: `Khoanh Quỹ Đất Công tại (${x + 1}, ${z + 1}) · Đặt cọc 100% giá đất (-${formatVnd(reserveCost, true)})`,
      totalRevenue: 0,
      totalTaxCIT: 0,
      totalTaxPIT: 0,
      totalMaintenanceCost: reserveCost,
      buildingMaintenanceCost: 0,
      infraMaintenanceCost: reserveCost,
      welfareAndFloodCost: 0,
      fdiBonus: 0,
      monthlyPropertyTax: 0,
      monthlyLandUseRevenue: 0,
      monthlyBankNet: 0,
      netIncome: Number((-reserveCost).toFixed(4)),
      treasuryAfter: nextTreasury,
      roadAndDrainageTileCount: 0,
      activeEntityCount: 1,
      entityBreakdown: [],
    };
    const nextGlobalLedger = [
      ...(state.globalLedger ?? []),
      reserveLedgerEntry,
    ].slice(-60);
    GlobalLedger.length = 0;
    GlobalLedger.push(...nextGlobalLedger);

    return {
      nextState: {
        ...state,
        treasury: nextTreasury,
        sharedTreasury: nextTreasury,
        bestPci: Math.max(state.bestPci, nextMetrics.pci),
        selectedTile: { x, z },
        grid: nextGrid,
        regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
        metrics: nextMetrics,
        globalLedger: nextGlobalLedger,
        lastEventBanner: `Đã khoanh Quỹ Đất Công tại (${x + 1}, ${z + 1}): đặt cọc -${formatVnd(reserveCost, true)} · Giảm 70% phí GPMB cho công trình công & đường bộ (hoặc Đấu giá Đất Đỏ / Nhả đất / Cầm cố).`,
      },
      success: true,
      message: 'Khoanh quỹ đất công thành công',
      costDelta: -reserveCost,
      effectType: 'build',
    };
  }

  if (activeTool === 'act_clearance') {
    const clearance = calculateLandClearanceCost(
      tile,
      state.policies.compensationLevel,
      state.difficulty ?? 'hard'
    );
    if (!clearance.canClear) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner: 'Không thể giải tỏa lòng sông tự nhiên.',
        },
        success: false,
        message: 'Không thể giải tỏa lòng sông.',
        costDelta: 0,
        effectType: 'error',
      };
    }

    if (state.treasury < clearance.compensationCost) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(clearance.compensationCost, true)} đền bù giải tỏa nhưng hiện chỉ có ${formatVnd(state.treasury, true)}.`,
        },
        success: false,
        message: 'Ngân sách không đủ',
        costDelta: 0,
        effectType: 'error',
      };
    }

    const oldName = tile.customName ?? TILE_LABELS[tile.type];
    tile.type =
      tile.elevation === -1
        ? 'river_water'
        : tile.elevation === 0
        ? 'lowland_marsh'
        : 'empty_land';
    tile.instanceId = undefined;
    tile.customName = undefined;
    tile.displayName = undefined;
    tile.isCustomRenamed = false;
    tile.isFlagBoulevard = false;
    tile.revenue = 0;
    tile.taxPIT = 0;
    tile.taxCIT = 0;
    tile.maintenanceCost = 0;
    tile.netIncome = 0;
    tile.sidewalkVendors = false;
    tile.disputeTurns = clearance.protestDelayTurns;
    tile.constructionTotalDays = 0;
    tile.constructionRemainingDays = 0;
    tile.maxCapacity = 0;
    tile.currentOccupants = 0;
    tile.occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
    tile.requiredWorkers = { unskilled: 0, skilled: 0, educated: 0 };
    tile.assignedWorkers = { unskilled: 0, skilled: 0, educated: 0 };
    tile.lowEfficiencyMonths = 0;
    tile.localSupplyIndex = 100;
    tile.isReservedPublicLand = false;
    tile.reservedCostPaid = undefined;
    tile.publicLandAgeDays = undefined;
    tile.auctionRemainingDays = undefined;
    tile.auctionTotalDays = undefined;
    tile.isUpgraded = false;
    tile.level = 1;
    tile.universityOwnershipMode = undefined;
    tile.universityOwnershipLocked = undefined;
    tile.universityTuitionMultiplier = undefined;
    tile.universityEnrolledStudents = undefined;
    tile.universitySubsidizedByResearch = false;
    tile.universitySubsidizedInstituteName = undefined;
    tile.riSelectedSubsidyCoords = undefined;
    tile.riAutoRenew = undefined;
    tile.riTechTransferActive = false;
    tile.riExchangeSentCountThisCycle = 0;
    tile.riExchangeSentBreakdown = { unskilled: 0, skilled: 0, educated: 0 };
    tile.riShortageAlerts = undefined;
    tile.subsidyNote = undefined;
    tile.landValue =
      tile.elevation === -1
        ? 0
        : tile.elevation === 0
        ? BASE_MARSH_LAND_PRICE
        : BASE_EMPTY_LAND_PRICE;

    sanitizeOrphanNuRiLinks(nextGrid);
    recalculateGridLandValues(nextGrid);

    const nextTreasury = Number(
      (state.treasury - clearance.compensationCost).toFixed(4)
    );
    const nextMetrics = calculateMacroEconomy(
      nextGrid,
      state.policies,
      state.season,
      state.activeConcertMonths,
      nextTreasury,
      state.crisisMonthsElapsed,
      state.difficulty,
      undefined,
      state.month,
      state.year,
      state.cityLevel ?? 1,
      state.devMode
    );

    const protestNote = clearance.isWildLandClearance
      ? ' (Đền bù san lấp đất nông nghiệp/đất hoang)'
      : clearance.protestDelayTurns > 0
      ? ` (Đền bù thấp gây khiếu kiện, chậm tiến độ ${clearance.protestDelayTurns} tháng!)`
      : ' (Người dân đồng thuận bàn giao mặt bằng sạch)';

    const clearedState: CityGameState = {
      ...state,
      treasury: nextTreasury,
      sharedTreasury: nextTreasury,
      bestPci: Math.max(state.bestPci, nextMetrics.pci),
      selectedTile: { x, z },
      grid: nextGrid,
      regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
      metrics: nextMetrics,
      lastEventBanner: `Đã giải tỏa ${oldName} tại (${x + 1}, ${z + 1}): -${formatVnd(clearance.compensationCost, true)}${protestNote}`,
    };
    const crisisRes = evaluateImmediateCrisisClear(clearedState);

    return {
      nextState: crisisRes.nextState,
      success: true,
      message: 'Giải tỏa mặt bằng thành công',
      costDelta: -clearance.compensationCost,
      effectType: 'clearance',
    };
  }

  if (tile.disputeTurns > 0) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Ô đất (${x + 1}, ${z + 1}) đang vướng khiếu kiện đền bù, còn chờ ${tile.disputeTurns} tháng!`,
      },
      success: false,
      message: 'Đang vướng khiếu kiện giải phóng mặt bằng.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  if (
    tile.type === 'river_water' &&
    !isRoadTile(activeTool as TileType) &&
    activeTool !== 'agr_farm'
  ) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner:
          'Trên mặt nước sông chỉ có thể quy hoạch cầu Đường (Hẻm [1], Nhựa [2], Vành Đai [K], Cao Tốc [3]) hoặc Nông-Thủy sản [7].',
      },
      success: false,
      message: 'Chỉ có thể xây cầu đường bộ hoặc thủy sản trên mặt nước.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  if (isBuiltStructure(tile.type)) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Ô (${x + 1}, ${z + 1}) đã có ${TILE_LABELS[tile.type]}. Hãy dùng "Đền Bù Giải Tỏa [B]" hoặc Chuột phải vào công trình để giải tỏa trước!`,
      },
      success: false,
      message: 'Cần Đền Bù Giải Tỏa công trình hiện hữu trước.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const targetType = activeTool as TileType;
  const spec = BUILDING_SPECS[targetType];
  if (!spec || spec.costBillion <= 0) {
    return {
      nextState: state,
      success: false,
      message: 'Công cụ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  const bridgeSurcharge =
    tile.type === 'river_water' && isRoadTile(targetType)
      ? targetType === 'road_alley'
        ? 0.12
        : 0.35
      : 0;

  const prereqCheck = validateBuildPrerequisites(
    nextGrid,
    x,
    z,
    targetType,
    state.metrics,
    Boolean(state.devMode?.enabled && state.devMode.forceFullUtilities)
  );
  if (!prereqCheck.allowed) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: prereqCheck.reason ?? 'Chưa đủ điều kiện xây dựng.',
      },
      success: false,
      message: prereqCheck.reason ?? 'Chưa đủ điều kiện xây dựng.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const creditInfo = getCreditLimitInfo(state);
  const inflationSurchargePercent = creditInfo.constructionSurchargePercent;
  const inflationMult = 1 + inflationSurchargePercent / 100;
  let totalCost = Number(
    ((spec.costBillion + bridgeSurcharge) * inflationMult).toFixed(4)
  );
  const inflationNote =
    inflationSurchargePercent > 0
      ? ` · Lạm phát tín dụng (+${inflationSurchargePercent}% chi phí xây)`
      : '';
  const wasReservedPublicLand = Boolean(tile.isReservedPublicLand);
  const preBuildLandValue = tile.landValue;
  let reservedDiscountNote = '';

  // Nếu ô đã khoanh quỹ đất công và xây công trình công hoặc đường bộ: giảm 70% chi phí giải phóng mặt bằng/mặt bằng công
  // Nếu xây công trình không phải công ích trên quỹ đất đã khoanh (ECON-03): tính thêm phần chênh lệch tăng giá đất (tối đa 40% giá xây)
  const isPublicOrRoadBuild =
    isRoadTile(targetType) ||
    isPublicServiceModule(targetType) ||
    targetType === 'util_power_water';
  if (wasReservedPublicLand && isPublicOrRoadBuild) {
    const gpmbDiscount = Number(
      Math.min(totalCost * 0.5, preBuildLandValue * 0.7).toFixed(4)
    );
    if (gpmbDiscount > 0) {
      totalCost = Number(Math.max(0.001, totalCost - gpmbDiscount).toFixed(4));
      reservedDiscountNote = ` · Quỹ đất công (-70% phí GPMB: tiết kiệm ${formatVnd(gpmbDiscount, true)})`;
    }
  } else if (wasReservedPublicLand && !isPublicOrRoadBuild) {
    const appreciationDiff = Math.max(
      0,
      preBuildLandValue - (tile.reservedCostPaid ?? preBuildLandValue)
    );
    const appreciationSurcharge = Number(
      Math.min(spec.costBillion * 0.4, appreciationDiff).toFixed(4)
    );
    if (appreciationSurcharge > 0) {
      totalCost = Number((totalCost + appreciationSurcharge).toFixed(4));
      reservedDiscountNote = ` · Chênh lệch tăng giá đất (+${formatVnd(appreciationSurcharge, true)})`;
    }
  }

  // Thu tiền sử dụng đất 1 lần (12% * tile.landValue) khi xây dự án thương mại/chung cư cao cấp
  const earnsLandUseFee =
    targetType === 'res_high' ||
    targetType === 'com_mall' ||
    targetType === 'com_office';
  const landUseRevenue = earnsLandUseFee
    ? Number((0.12 * preBuildLandValue).toFixed(3))
    : 0;
  const landUseNote =
    landUseRevenue > 0
      ? ` · +Thu tiền sử dụng đất 1 lần: +${formatVnd(landUseRevenue, true)}`
      : '';

  let snapMessage = '';
  let nextSeq = state.nextInstanceSeq || 1;

  if (isRoadTile(targetType)) {
    const snapInfo = detectRoadProximitySnap(nextGrid, x, z, targetType);
    const inflatedUnitRoadCost = Number(
      (spec.costBillion * inflationMult).toFixed(4)
    );
    const extraSnapCost = snapInfo.snappedGapTiles.length * inflatedUnitRoadCost;
    if (state.treasury < totalCost + extraSnapCost) {
      if (state.treasury < totalCost) {
        return {
          nextState: {
            ...state,
            selectedTile: { x, z },
            lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(totalCost, true)} để xây ${TILE_LABELS[targetType]} nhưng hiện chỉ còn ${formatVnd(state.treasury, true)}.`,
          },
          success: false,
          message: 'Ngân sách không đủ',
          costDelta: 0,
          effectType: 'error',
        };
      }
      initializeTileWithSpec(tile, targetType, nextSeq++);
      tile.ownershipType = 'public_ppp';
      tile.isSpontaneous = false;
    } else {
      initializeTileWithSpec(tile, targetType, nextSeq++);
      tile.ownershipType = 'public_ppp';
      tile.isSpontaneous = false;
      if (snapInfo.snappedGapTiles.length > 0) {
        for (const gap of snapInfo.snappedGapTiles) {
          const gapTile = nextGrid[gap.z][gap.x];
          initializeTileWithSpec(gapTile, targetType, nextSeq++);
          gapTile.ownershipType = 'public_ppp';
          gapTile.isSpontaneous = false;
          gapTile.isReservedPublicLand = false;
          gapTile.reservedCostPaid = undefined;
          gapTile.publicLandAgeDays = undefined;
          gapTile.auctionRemainingDays = undefined;
          gapTile.auctionTotalDays = undefined;
          totalCost = Number((totalCost + inflatedUnitRoadCost).toFixed(4));
        }
        snapMessage = ` · Tự động bắt dính nối liền ${snapInfo.snappedGapTiles.length} ô đường tạo ${snapInfo.junctionLabel}`;
      }
    }

    if (!autoRoadConnectEnabled) assignRoadAxisForPlacement(nextGrid, x, z);
    refreshAllRoadJunctions(nextGrid);
    if (!snapMessage) {
      const updatedConn = getRoadConnections(nextGrid, x, z, targetType);
      if (updatedConn.junctionType === 'crossroad') {
        snapMessage = ' · Tự động khớp nối tạo Ngã Tư (Cross-Intersection)';
      } else if (updatedConn.junctionType === 't_junction') {
        snapMessage = ' · Tự động khớp nối tạo Ngã Ba Chữ T (T-Junction)';
      } else if (updatedConn.junctionType === 'corner') {
        snapMessage = ' · Tự động khớp nối tạo Góc Cua (L-Junction)';
      }
    }
  } else {
    if (state.treasury < totalCost) {
      return {
        nextState: {
          ...state,
          selectedTile: { x, z },
          lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(totalCost, true)} để khởi công ${TILE_LABELS[targetType]} nhưng hiện chỉ còn ${formatVnd(state.treasury, true)}.`,
        },
        success: false,
        message: 'Ngân sách không đủ',
        costDelta: 0,
        effectType: 'error',
      };
    }
    initializeTileWithSpec(tile, targetType, nextSeq++);
    tile.ownershipType = 'public_ppp';
    tile.isSpontaneous = false;
  }

  tile.isReservedPublicLand = false;
  tile.reservedCostPaid = undefined;
  tile.publicLandAgeDays = undefined;
  tile.auctionRemainingDays = undefined;
  tile.auctionTotalDays = undefined;

  if (!autoRoadConnectEnabled) assignRoadAxisForPlacement(nextGrid, x, z);
  refreshAllRoadJunctions(nextGrid);
  recalculateGridLandValues(nextGrid);

  const nextTreasury = Number(
    (state.treasury - totalCost + landUseRevenue).toFixed(4)
  );
  const nextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );
  if (landUseRevenue > 0) {
    nextMetrics.monthlyLandUseRevenue = Number(
      ((nextMetrics.monthlyLandUseRevenue ?? 0) + landUseRevenue).toFixed(3)
    );
  }

  const effectiveSpecReq = getEffectiveRequiredWorkers(spec.requiredWorkers);
  const effectiveSpecReqTotal =
    effectiveSpecReq.unskilled +
    effectiveSpecReq.skilled +
    effectiveSpecReq.educated;

  const netBuildCashflow = Number((landUseRevenue - totalCost).toFixed(4));
  const buildLedgerEntry: LedgerEntry = {
    id: `BUILD-Y${state.year}-M${state.month}-D${state.day}-${tile.instanceId ?? nextSeq}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Khởi công ${tile.customName ?? TILE_LABELS[targetType]} (${tile.instanceId}) tại (${x + 1}, ${z + 1})${landUseNote}${reservedDiscountNote}${inflationNote}`,
    totalRevenue: landUseRevenue,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: Number(totalCost.toFixed(4)),
    buildingMaintenanceCost: isRoadTile(targetType) ? 0 : Number(totalCost.toFixed(4)),
    infraMaintenanceCost: isRoadTile(targetType) ? Number(totalCost.toFixed(4)) : 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: landUseRevenue,
    monthlyBankNet: 0,
    netIncome: netBuildCashflow,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: isRoadTile(targetType) ? 1 : 0,
    activeEntityCount: 1,
    entityBreakdown: [
      {
        instanceId: tile.instanceId ?? `BLD-${nextSeq}`,
        customName: tile.customName ?? TILE_LABELS[targetType],
        tileType: targetType,
        x,
        z,
        occupantsOrWorkers:
          spec.maxCapacity > 0
            ? `0/${spec.maxCapacity} dân`
            : `${effectiveSpecReqTotal} nhân sự`,
        revenue: landUseRevenue,
        taxCIT: 0,
        taxPIT: 0,
        maintenanceCost: Number(totalCost.toFixed(4)),
        netIncome: netBuildCashflow,
      },
    ],
  };

  const nextGlobalLedger = [...(state.globalLedger ?? []), buildLedgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const capNote =
    spec.maxCapacity > 0
      ? ` · Sức chứa 0/${spec.maxCapacity} người`
      : effectiveSpecReqTotal > 0
      ? ` · Cần 0/${effectiveSpecReqTotal} nhân sự`
      : '';

  const nextCityLevel = computeCityLevel(
    nextMetrics.population,
    nextTreasury,
    state.cityLevel ?? 1
  );
  const obEval = evaluateOnboardingProgress(
    nextGrid,
    nextMetrics.population,
    nextCityLevel,
    state.completedQuests ?? []
  );

  const builtState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    selectedTile: { x, z },
    grid: nextGrid,
    regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
    metrics: nextMetrics,
    nextInstanceSeq: nextSeq,
    globalLedger: nextGlobalLedger,
    cityLevel: nextCityLevel,
    onboardingStep: obEval.onboardingStep,
    onboardingCompleted: obEval.onboardingCompleted,
    completedQuests: obEval.completedQuests,
    lastEventBanner: `Khởi công ${tile.customName ?? TILE_LABELS[targetType]} [${tile.instanceId}] tại (${x + 1}, ${z + 1}): -${formatVnd(totalCost, true)} · Hoàn thiện sau ${spec.constructionDays} ngày${capNote}${snapMessage}${reservedDiscountNote}${landUseNote}.`,
  };
  const crisisRes = evaluateImmediateCrisisClear(builtState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Khởi công ${TILE_LABELS[targetType]}`,
    costDelta: netBuildCashflow,
    effectType: 'build',
  };
}

/**
 * Gỡ vốn Land Banking (`unreservePublicLand`):
 * Hủy đánh dấu `isReservedPublicLand` trên ô đất trống đã khoanh và hoàn trả tiền cọc về Ngân sách.
 * ECON04.0: Nếu duy trì < 60 ngày (`PUBLIC_LAND_MIN_HOLD_DAYS`), áp dụng chế tài hoàn 50%; >= 60 ngày mới hoàn chuẩn 85%.
 */
export function unreservePublicLand(
  state: CityGameState,
  x: number,
  z: number
): ToolActionResult {
  if (z < 0 || z >= state.grid.length || x < 0 || x >= state.grid[0].length) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const targetTile = state.grid[z][x];
  if (!targetTile.isReservedPublicLand) {
    return {
      nextState: state,
      success: false,
      message: 'Ô đất này chưa được khoanh quỹ đất công.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const isCollateralized = (state.loans ?? []).some(
    (loan) =>
      loan.collateralTile &&
      loan.collateralTile.x === x &&
      loan.collateralTile.z === z
  );
  if (isCollateralized) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Không thể nhả ô đất (${x + 1}, ${z + 1}) vì đang được cầm cố thế chấp tại Ngân hàng Đô thị! Hãy tất toán khoản vay trước.`,
      },
      success: false,
      message: 'Ô đất đang được thế chấp tại Ngân hàng.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
    }))
  );
  const tile = nextGrid[z][x];
  const refundEval = evaluatePublicLandUnreserveRefund(tile);
  const refundAmount = refundEval.refundAmount;
  const penaltyNote = refundEval.isEarlyPenalty
    ? `Chế tài hủy sớm (<${PUBLIC_LAND_MIN_HOLD_DAYS} ngày, giữ ${refundEval.ageDays}N): hoàn ${Math.round(PUBLIC_LAND_EARLY_REFUND_RATE * 100)}%`
    : `Đủ thời hạn (>=${PUBLIC_LAND_MIN_HOLD_DAYS} ngày, giữ ${refundEval.ageDays}N): hoàn ${Math.round(PUBLIC_LAND_STANDARD_REFUND_RATE * 100)}%`;

  tile.isReservedPublicLand = false;
  tile.reservedCostPaid = undefined;
  tile.publicLandAgeDays = undefined;
  tile.auctionRemainingDays = undefined;
  tile.auctionTotalDays = undefined;

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextTreasury = Number((state.treasury + refundAmount).toFixed(4));
  const nextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const ledgerEntry: LedgerEntry = {
    id: `UNRES-Y${state.year}-M${state.month}-D${state.day}-${x + 1}x${z + 1}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Nhả Quỹ Đất Công tại (${x + 1}, ${z + 1}): ${penaltyNote} (+${formatVnd(refundAmount, true)})`,
    totalRevenue: refundAmount,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: 0,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: 0,
    netIncome: refundAmount,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), ledgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const unreservedState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    grid: nextGrid,
    regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `Đã nhả Quỹ Đất Công ô (${x + 1}, ${z + 1}) — ${penaltyNote}: +${formatVnd(refundAmount, true)} vào Ngân sách.`,
  };
  const crisisRes = evaluateImmediateCrisisClear(unreservedState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Nhả đất thành công (+${formatVnd(refundAmount, true)})`,
    costDelta: refundAmount,
    effectType: 'clearance',
  };
}

/**
 * Cầm cố Quỹ Đất Công (`mortgageReservedLand`):
 * Cho vay thế chấp bằng 70% * tile.landValue với lãi suất ưu đãi 0.6%/tháng (kỳ hạn 6 tháng),
 * gắn `collateralTile`. Nếu quá hạn khi đáo hạn mà không đủ tiền trả, tự động thanh lý quỹ đất công.
 */
export function mortgageReservedLand(
  state: CityGameState,
  x: number,
  z: number
): ToolActionResult {
  if (z < 0 || z >= state.grid.length || x < 0 || x >= state.grid[0].length) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const tile = state.grid[z][x];
  if (!tile.isReservedPublicLand) {
    return {
      nextState: state,
      success: false,
      message: 'Chỉ có thể cầm cố ô đất đã khoanh quỹ đất công.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const alreadyMortgaged = (state.loans ?? []).some(
    (loan) =>
      loan.collateralTile &&
      loan.collateralTile.x === x &&
      loan.collateralTile.z === z
  );
  if (alreadyMortgaged) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Ô đất (${x + 1}, ${z + 1}) hiện đã được cầm cố thế chấp cho một khoản vay đang chạy!`,
      },
      success: false,
      message: 'Ô đất đã được cầm cố trước đó.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const principal = Number((0.7 * tile.landValue).toFixed(4));
  if (principal < 0.0001) {
    return {
      nextState: state,
      success: false,
      message: 'Giá trị đất quá thấp để thế chấp.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const newLoan: BankLoan = {
    id: `MORT-Y${state.year}-M${state.month}-D${state.day}-${x + 1}x${z + 1}`,
    principal,
    remainingPrincipal: principal,
    monthlyRatePercent: 0.6,
    totalMonths: 6,
    remainingMonths: 6,
    collateralTile: { x, z },
  };

  const nextTreasury = Number((state.treasury + principal).toFixed(4));
  const nextLoans = [...(state.loans ?? []), newLoan];
  const nextMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const ledgerEntry: LedgerEntry = {
    id: `BANK-MORT-${newLoan.id}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Cầm cố Quỹ Đất Công (${x + 1}, ${z + 1}) vay 70% giá trị (+${formatVnd(principal, true)} · 0,6%/th · 6 tháng)`,
    totalRevenue: principal,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: 0,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: principal,
    netIncome: principal,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), ledgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const mortgagedState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    loans: nextLoans,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `Đã cầm cố Quỹ Đất Công (${x + 1}, ${z + 1}): giải ngân +${formatVnd(principal, true)} (lãi suất ưu đãi 0,6%/tháng, kỳ hạn 6 tháng).`,
  };
  const crisisRes = evaluateImmediateCrisisClear(mortgagedState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Giải ngân vay thế chấp +${formatVnd(principal, true)}`,
    costDelta: principal,
    effectType: 'build',
  };
}

export interface TileUpgradeInfo {
  canUpgrade: boolean;
  alreadyUpgraded: boolean;
  costBillion: number;
  buttonLabel: string;
  upgradedTitle: string;
  effectSummary: string;
}

/**
 * Tính chi phí & thông tin nâng cấp tại chỗ cho:
 * - IE01 (`util_power_water` -> Nhà máy Điện Nước): 45% * giá xây gốc + 10% * landValue + (100 - pci) * 0.01 Tỷ
 * - IE02 (`agr_farm` -> Nông trường / Trang trại Thủy sản): 60% * giá xây gốc + 10% * landValue
 */
export function getTileUpgradeInfo(
  tile: TileData,
  pci: number
): TileUpgradeInfo {
  if (tile.type !== 'util_power_water' && tile.type !== 'agr_farm') {
    return {
      canUpgrade: false,
      alreadyUpgraded: false,
      costBillion: 0,
      buttonLabel: '',
      upgradedTitle: '',
      effectSummary: '',
    };
  }

  const alreadyUpgraded = Boolean(tile.isUpgraded);
  if (tile.type === 'util_power_water') {
    const baseCost = BUILDING_SPECS.util_power_water.costBillion;
    const pciSurcharge = Math.max(0, 100 - pci) * 0.01;
    const costBillion = Number(
      (0.45 * baseCost + 0.1 * tile.landValue + pciSurcharge).toFixed(4)
    );
    return {
      canUpgrade: !alreadyUpgraded && tile.constructionRemainingDays === 0,
      alreadyUpgraded,
      costBillion,
      buttonLabel: 'Nâng cấp Nhà máy (1.000 hộ)',
      upgradedTitle: 'Nhà máy Điện Nước',
      effectSummary:
        'Công suất 1.000 hộ dân & 60 công trình (gấp 4 lần trạm gốc)',
    };
  }

  const baseCost = BUILDING_SPECS.agr_farm.costBillion;
  const costBillion = Number(
    (0.6 * baseCost + 0.1 * tile.landValue).toFixed(4)
  );
  const isWater = tile.elevation === -1;
  return {
    canUpgrade: !alreadyUpgraded && tile.constructionRemainingDays === 0,
    alreadyUpgraded,
    costBillion,
    buttonLabel: isWater
      ? 'Nâng cấp Trại Thủy sản'
      : 'Nâng cấp Nông trường',
    upgradedTitle: isWater ? 'Trang trại Thủy sản' : 'Nông trường',
    effectSummary:
      '+70% sản lượng cơ bản, nuôi 306 dân & tăng lên 35 nhân sự',
  };
}

export function upgradeTileInPlace(
  state: CityGameState,
  x: number,
  z: number
): ToolActionResult {
  if (z < 0 || z >= state.grid.length || x < 0 || x >= state.grid[0].length) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const sourceTile = state.grid[z][x];
  if (
    sourceTile.type !== 'util_power_water' &&
    sourceTile.type !== 'agr_farm'
  ) {
    return {
      nextState: state,
      success: false,
      message: 'Công trình này chưa hỗ trợ nâng cấp tại chỗ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  if (sourceTile.constructionRemainingDays > 0) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Cần chờ công trình hoàn thiện thi công trước khi nâng cấp!',
      },
      success: false,
      message: 'Công trình đang thi công.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  if (sourceTile.isUpgraded) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Công trình này đã được nâng cấp lên cấp tối đa.',
      },
      success: false,
      message: 'Công trình đã nâng cấp trước đó.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const info = getTileUpgradeInfo(sourceTile, state.metrics.pci);
  if (state.treasury < info.costBillion) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(info.costBillion, true)} để ${info.buttonLabel} tại (${x + 1}, ${z + 1}).`,
      },
      success: false,
      message: 'Ngân sách không đủ',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
    }))
  );
  const tile = nextGrid[z][x];
  tile.isUpgraded = true;
  tile.level = 2;
  const seqSuffix = tile.customName?.match(/#\d+/)?.[0] ?? '';
  tile.customName = `${info.upgradedTitle}${seqSuffix ? ` ${seqSuffix}` : ''}`;
  if (!tile.isCustomRenamed) {
    tile.displayName = generateDeterministicVietnameseDisplayName(
      tile.type,
      tile.x,
      tile.z,
      tile.instanceId ?? `${x}_${z}`,
      tile.elevation,
      true
    );
  }

  if (tile.type === 'agr_farm') {
    tile.requiredWorkers = { unskilled: 26, skilled: 7, educated: 2 };
  }

  tile.landValue = Number(
    Math.min(180, tile.landValue + Math.max(0.05, info.costBillion * 0.45)).toFixed(3)
  );
  recalculateGridLandValues(nextGrid);

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const nextTreasury = Number((state.treasury - info.costBillion).toFixed(4));

  const tradeSummary =
    state.unlockedRegions.length >= 2 && (state.tradeRoutes?.length ?? 0) > 0
      ? calculateRegionalTradeSummary(
          nextRegionGrids,
          state.unlockedRegions,
          state.tradeRoutes,
          state.policies,
          state.season,
          state.activeConcertMonths,
          nextTreasury,
          state.crisisMonthsElapsed,
          state.difficulty
        )
      : null;

  const nextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    tradeSummary?.perRegionBonuses[regKey],
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const ledgerEntry: LedgerEntry = {
    id: `UPG-Y${state.year}-M${state.month}-D${state.day}-${x + 1}x${z + 1}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Nâng cấp ${info.upgradedTitle} tại (${x + 1}, ${z + 1}): -${formatVnd(info.costBillion, true)} · ${info.effectSummary}`,
    totalRevenue: 0,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: info.costBillion,
    buildingMaintenanceCost: info.costBillion,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: 0,
    netIncome: Number((-info.costBillion).toFixed(4)),
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), ledgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const upgradedState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    selectedTile: { x, z },
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `Đã nâng cấp thành công ${tile.displayName ?? tile.customName} tại (${x + 1}, ${z + 1}) (-${formatVnd(info.costBillion, true)}) · ${info.effectSummary}.`,
  };
  const crisisRes = evaluateImmediateCrisisClear(upgradedState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Đã nâng cấp ${info.upgradedTitle}`,
    costDelta: -info.costBillion,
    effectType: 'build',
  };
}

export function getConnectedRoadUrbanFlagUpgradeCandidates(
  grid: TileData[][],
  startX: number,
  startZ: number
): { x: number; z: number }[] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (startZ < 0 || startZ >= rows || startX < 0 || startX >= cols) return [];
  const startTile = grid[startZ][startX];
  if (
    !startTile ||
    startTile.type !== 'road_urban' ||
    startTile.constructionRemainingDays > 0
  ) {
    return [];
  }

  const visited = new Set<string>([`${startX},${startZ}`]);
  const queue: { x: number; z: number }[] = [{ x: startX, z: startZ }];
  const candidates: { x: number; z: number }[] = [];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const cell = grid[curr.z][curr.x];
    if (!cell.isFlagBoulevard) {
      candidates.push({ x: curr.x, z: curr.z });
    }
    for (const [dx, dz] of dirs) {
      const nx = curr.x + dx;
      const nz = curr.z + dz;
      const key = `${nx},${nz}`;
      if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || visited.has(key)) {
        continue;
      }
      const nb = grid[nz][nx];
      if (nb && nb.type === 'road_urban' && nb.constructionRemainingDays === 0) {
        visited.add(key);
        queue.push({ x: nx, z: nz });
      }
    }
  }

  return candidates;
}

function applyFlagBoulevardToCoords(
  state: CityGameState,
  coords: { x: number; z: number }[],
  focusX: number,
  focusZ: number
): ToolActionResult {
  const totalCost = Number(
    (coords.length * FLAG_BOULEVARD_UPGRADE_COST_BILLION).toFixed(4)
  );
  if (state.treasury < totalCost) {
    return {
      nextState: {
        ...state,
        selectedTile: { x: focusX, z: focusZ },
        lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(totalCost, true)} để trang trí ${coords.length} đoạn Đường Cờ Tổ Quốc.`,
      },
      success: false,
      message: 'Ngân sách không đủ',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
    }))
  );

  for (const c of coords) {
    const t = nextGrid[c.z]?.[c.x];
    if (t && t.type === 'road_urban' && t.constructionRemainingDays === 0) {
      t.isFlagBoulevard = true;
      t.landValue = Number(Math.min(180, t.landValue + 0.025).toFixed(3));
    }
  }
  recalculateGridLandValues(nextGrid);

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const nextTreasury = Number((state.treasury - totalCost).toFixed(4));

  const tradeSummary =
    state.unlockedRegions.length >= 2 && (state.tradeRoutes?.length ?? 0) > 0
      ? calculateRegionalTradeSummary(
          nextRegionGrids,
          state.unlockedRegions,
          state.tradeRoutes,
          state.policies,
          state.season,
          state.activeConcertMonths,
          nextTreasury,
          state.crisisMonthsElapsed,
          state.difficulty
        )
      : null;

  const nextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    tradeSummary?.perRegionBonuses[regKey],
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const ledgerEntry: LedgerEntry = {
    id: `FLAG-Y${state.year}-M${state.month}-D${state.day}-${focusX + 1}x${focusZ + 1}-${coords.length}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Trang trí ${coords.length} đoạn Đường Cờ Tổ Quốc: -${formatVnd(totalCost, true)}`,
    totalRevenue: 0,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: totalCost,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: totalCost,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: 0,
    netIncome: Number((-totalCost).toFixed(4)),
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: coords.length,
    activeEntityCount: coords.length,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), ledgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const msg =
    coords.length === 1
      ? `Hoàn thiện Đường Cờ Tổ Quốc tại (${focusX + 1}, ${focusZ + 1}) (-${formatVnd(totalCost, true)}) · +0.5 Hạnh phúc.`
      : `Hoàn thiện ${coords.length} đoạn Đường Cờ Tổ Quốc (-${formatVnd(totalCost, true)}) · +${Math.min(10, Number((coords.length * 0.5).toFixed(1)))} Hạnh phúc.`;

  const flagState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    selectedTile: { x: focusX, z: focusZ },
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: msg,
  };
  const crisisRes = evaluateImmediateCrisisClear(flagState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: msg,
    costDelta: -totalCost,
    effectType: 'build',
  };
}

export function upgradeRoadToFlagBoulevard(
  state: CityGameState,
  x: number,
  z: number
): ToolActionResult {
  const tile = state.grid[z]?.[x];
  if (!tile) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  if (tile.type !== 'road_urban') {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Đường Cờ Tổ Quốc chỉ áp dụng cho Đường Nhựa Đô Thị.',
      },
      success: false,
      message: 'Chỉ áp dụng cho Đường Đô Thị (road_urban).',
      costDelta: 0,
      effectType: 'error',
    };
  }
  if (tile.constructionRemainingDays > 0) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Cần chờ đoạn đường hoàn thiện thi công trước khi nâng cấp Đường Cờ Tổ Quốc.',
      },
      success: false,
      message: 'Đoạn đường đang thi công.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  if (tile.isFlagBoulevard) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Đoạn đường này đã là Đường Cờ Tổ Quốc.',
      },
      success: false,
      message: 'Đoạn đường đã được nâng cấp trước đó.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  return applyFlagBoulevardToCoords(state, [{ x, z }], x, z);
}

export function upgradeConnectedRoadsToFlagBoulevard(
  state: CityGameState,
  x: number,
  z: number
): ToolActionResult {
  const tile = state.grid[z]?.[x];
  if (!tile || tile.type !== 'road_urban') {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Đường Cờ Tổ Quốc chỉ áp dụng cho Đường Nhựa Đô Thị.',
      },
      success: false,
      message: 'Chỉ áp dụng cho Đường Đô Thị (road_urban).',
      costDelta: 0,
      effectType: 'error',
    };
  }
  if (tile.constructionRemainingDays > 0) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Cần chờ đoạn đường hoàn thiện thi công trước khi nâng cấp.',
      },
      success: false,
      message: 'Đoạn đường đang thi công.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  const candidates = getConnectedRoadUrbanFlagUpgradeCandidates(state.grid, x, z);
  if (candidates.length === 0) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Toàn bộ tuyến Đường Đô Thị này đã là Đường Cờ Tổ Quốc.',
      },
      success: false,
      message: 'Tuyến đường đã nâng cấp toàn bộ.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  return applyFlagBoulevardToCoords(state, candidates, x, z);
}

export function renameBuildingAt(
  state: CityGameState,
  x: number,
  z: number,
  newName: string
): CityGameState {
  return renameBuildingCustomName(state, x, z, newName);
}

/**
 * MDP-01: Lấy danh sách tọa độ được phủ sóng bởi 1 ô cống (1 ô tâm nếu Cấp 1, hoặc 1+6 ô nếu Cấp 2)
 */
export function getCulvertCoveredTiles(
  grid: TileData[][],
  x: number,
  z: number,
  includePreviewUpgrade = false
): { x: number; z: number }[] {
  const tile = grid[z]?.[x];
  if (!tile || !tile.hasDrainage) return [];

  const coverage = computeDrainageCoverage(grid, false);
  const key = `${x},${z}`;
  const existing = coverage.coverageBySource[key];
  if (tile.isDrainageUpgraded && existing) {
    return existing;
  }

  if (includePreviewUpgrade) {
    // Tạo bản sao nhẹ chỉ nâng cấp ô (x, z) để xem trước phạm vi 1+6 ô trước khi bấm nâng cấp
    const cloned = grid.map((row) =>
      row.map((c) => ({
        ...c,
        isDrainageUpgraded: c.x === x && c.z === z ? true : c.isDrainageUpgraded,
      }))
    );
    const previewCov = computeDrainageCoverage(cloned, false);
    return previewCov.coverageBySource[key] ?? [{ x, z }];
  }

  return existing ?? [{ x, z }];
}

/**
 * MDP02-UI Rev.2: Kiểm tra ô đất có nằm trong vùng bảo vệ 1+6 ô của bất kỳ
 * cống đã nâng cấp Cấp 2 nào hay không (kể cả chính ô đặt cống).
 */
export function isTileCoveredByUpgradedCulvert(
  grid: TileData[][],
  x: number,
  z: number
): boolean {
  const coverage = computeDrainageCoverage(grid, false);
  for (const [srcKey, tiles] of Object.entries(coverage.coverageBySource)) {
    const [srcXStr, srcZStr] = srcKey.split(',');
    const srcTile = grid[Number(srcZStr)]?.[Number(srcXStr)];
    if (!srcTile?.hasDrainage || !srcTile.isDrainageUpgraded) continue;
    if (tiles.some((t) => t.x === x && t.z === z)) return true;
  }
  return false;
}

/**
 * MDP-01 (SUP-THNV-2026-017): Nâng cấp Cống thoát nước tại chỗ Cấp 1 -> Cấp 2
 * Chi phí 30 Triệu VNĐ (DRAINAGE_UPGRADE_COST = 0.03 Tỷ), duy trì giữ nguyên 5 Triệu/tháng,
 * mở rộng bảo vệ tối đa 6 ô đô thị xung quanh (tổng 7 ô) và kiểm tra CrU01 tức thì.
 */
export function upgradeDrainageAtTile(
  state: CityGameState,
  x: number,
  z: number
): ToolActionResult {
  if (z < 0 || z >= state.grid.length || x < 0 || x >= (state.grid[0]?.length ?? 0)) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const srcTile = state.grid[z][x];
  if (!srcTile.hasDrainage) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Phân khu này chưa hoàn thiện Cống thoát nước Cấp 1 để nâng cấp.',
      },
      success: false,
      message: 'Chưa có cống thoát nước.',
      costDelta: 0,
      effectType: 'error',
    };
  }
  if (srcTile.isDrainageUpgraded) {
    return {
      nextState: {
        ...state,
        lastEventBanner: 'Cống thoát nước tại ô này đã nâng cấp lên Cấp 2 (Mở rộng 1+6 ô).',
      },
      success: false,
      message: 'Cống đã nâng cấp Cấp 2.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const upgradeCost = DRAINAGE_UPGRADE_COST;
  const nextTreasury = Number((state.treasury - upgradeCost).toFixed(4));
  if (nextTreasury < EMERGENCY_DRAINAGE_OVERDRAFT) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Vượt hạn mức thấu chi chống ngập (${EMERGENCY_DRAINAGE_OVERDRAFT} Tỷ VNĐ)! Cần ${formatVnd(upgradeCost, true)} để nâng cấp Cống Mở Rộng.`,
      },
      success: false,
      message: 'Ngân sách không đủ',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
    }))
  );

  const tile = nextGrid[z][x];
  tile.isDrainageUpgraded = true;
  tile.isFlooded = false;
  tile.landValue = Number(Math.min(180, tile.landValue + 0.03).toFixed(3));
  const cov = computeDrainageCoverage(nextGrid, true);
  for (const key of cov.coveredKeys) {
    const [cxStr, czStr] = key.split(',');
    const cx = Number(cxStr);
    const cz = Number(czStr);
    if (nextGrid[cz]?.[cx]) {
      nextGrid[cz][cx].isFlooded = false;
    }
  }
  const coveredList = cov.coverageBySource[`${x},${z}`] ?? [{ x, z }];

  recalculateGridLandValues(nextGrid);

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const nextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const ledgerEntry: LedgerEntry = {
    id: `DRN-UPG-Y${state.year}-M${state.month}-D${state.day}-${x + 1}x${z + 1}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Nâng cấp Cống Mở Rộng Cấp 2 tại (${x + 1}, ${z + 1}): -${formatVnd(upgradeCost, true)} (Phủ ${coveredList.length}/7 ô · Duy trì giữ nguyên 5 Triệu/th)`,
    totalRevenue: 0,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: upgradeCost,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: upgradeCost,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: 0,
    netIncome: Number((-upgradeCost).toFixed(4)),
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: coveredList.length,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), ledgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const upgradedState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    selectedTile: { x, z },
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `Đã nâng cấp Cống Mở Rộng Cấp 2 tại (${x + 1}, ${z + 1}) (-${formatVnd(upgradeCost, true)}): bảo vệ ${coveredList.length}/7 ô · Duy trì giữ nguyên 5 Triệu/th.`,
  };
  const crisisRes = evaluateImmediateCrisisClear(upgradedState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Nâng cấp Cống Cấp 2 (${coveredList.length}/7 ô)`,
    costDelta: -upgradeCost,
    effectType: 'drainage',
  };
}

/**
 * ECON-03: Đấu giá Đất Đỏ trên ô đã khoanh Quỹ đất công (`[F4]`)
 * Thu 100% giá đất hiện tại (`tile.landValue`) vào ngân sách, sinh công trình tư nhân tự phát
 * (`ownershipType: 'spontaneous'`, `isSpontaneous: true`) không tốn phí xây ngân sách.
 */
export function auctionReservedLand(
  state: CityGameState,
  x: number,
  z: number,
  forcedBuildingType?: TileType
): ToolActionResult {
  if (z < 0 || z >= state.grid.length || x < 0 || x >= (state.grid[0]?.length ?? 0)) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const targetTile = state.grid[z][x];
  if (!targetTile.isReservedPublicLand) {
    return {
      nextState: state,
      success: false,
      message: 'Chỉ có thể Đấu giá Đất Đỏ trên ô đã khoanh Quỹ đất công.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const isCollateralized = (state.loans ?? []).some(
    (loan) =>
      loan.collateralTile &&
      loan.collateralTile.x === x &&
      loan.collateralTile.z === z
  );
  if (isCollateralized) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Không thể đấu giá ô đất (${x + 1}, ${z + 1}) vì đang cầm cố thế chấp tại Ngân hàng Đô thị!`,
      },
      success: false,
      message: 'Ô đất đang được thế chấp tại Ngân hàng.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
    }))
  );
  const tile = nextGrid[z][x];

  const nearMainRoad = hasNeighborOfType(nextGrid, x, z, [
    'road_urban',
    'road_ring',
    'road_highway',
  ]);
  const nearAnyRoad =
    nearMainRoad ||
    hasNeighborOfType(nextGrid, x, z, [
      'road_alley',
      'road_urban',
      'road_ring',
      'road_highway',
    ]);

  let chosenType: TileType = 'agr_farm';
  if (forcedBuildingType && BUILDING_SPECS[forcedBuildingType]) {
    chosenType = forcedBuildingType;
  } else {
    // ECON-03 Rev.1: Lọc theo cấp đô thị của vùng và nguồn nhân lực Bằng cấp sẵn có.
    const auctionRegionKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
    const regionCityLevel =
      state.regions?.[auctionRegionKey]?.cityLevel ?? state.cityLevel ?? 1;
    const laborBalance = getRegionLaborBalance(nextGrid, state.policies);
    const availableEducated = laborBalance.supply.educated;

    const eligiblePool = PRIVATE_AUCTION_BUILDING_POOL.filter((entry) => {
      if (entry.minCityLevel > regionCityLevel) return false;
      if (entry.requiredEducated > availableEducated) return false;
      const t = entry.type;
      if (
        t === 'com_mall' ||
        t === 'com_office' ||
        t === 'res_high' ||
        t === 'priv_hospital' ||
        t === 'priv_school'
      ) {
        return nearMainRoad;
      }
      return nearAnyRoad;
    }).map((entry) => entry.type);

    const finalPool =
      eligiblePool.length > 0 ? eligiblePool : (['res_low'] as TileType[]);
    const deterministicIdx =
      (x * 7 + z * 13 + state.day + state.month) % finalPool.length;
    chosenType = finalPool[deterministicIdx];
  }

  const auctionProceeds = Number(Math.max(0.001, tile.landValue).toFixed(4));
  let nextSeq = state.nextInstanceSeq || 1;
  initializeTileWithSpec(tile, chosenType, nextSeq++);
  tile.isReservedPublicLand = false;
  tile.reservedCostPaid = undefined;
  tile.publicLandAgeDays = undefined;
  tile.auctionRemainingDays = undefined;
  tile.auctionTotalDays = undefined;
  tile.ownershipType = 'spontaneous';
  tile.isSpontaneous = true;

  recalculateGridLandValues(nextGrid);

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const nextTreasury = Number((state.treasury + auctionProceeds).toFixed(4));
  const nextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const ledgerEntry: LedgerEntry = {
    id: `AUCTION-Y${state.year}-M${state.month}-D${state.day}-${x + 1}x${z + 1}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Đấu giá Đất Đỏ (${x + 1}, ${z + 1}) thu 100% giá đất (+${formatVnd(auctionProceeds, true)}) · Tư nhân khởi công ${TILE_LABELS[chosenType]} [Tự phát]`,
    totalRevenue: auctionProceeds,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: 0,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: auctionProceeds,
    monthlyBankNet: 0,
    netIncome: auctionProceeds,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), ledgerEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const nextCityLevel = computeCityLevel(
    nextMetrics.population,
    nextTreasury,
    state.cityLevel ?? 1
  );

  const auctionState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    selectedTile: { x, z },
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    nextInstanceSeq: nextSeq,
    globalLedger: nextGlobalLedger,
    cityLevel: nextCityLevel,
    lastEventBanner: `🔥 Đấu giá Đất Đỏ (${x + 1}, ${z + 1}): +${formatVnd(auctionProceeds, true)} (100% giá đất) · Nhà đầu tư khởi công ${TILE_LABELS[chosenType]} [Tự phát]!`,
  };
  const crisisRes = evaluateImmediateCrisisClear(auctionState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Đấu giá Đất Đỏ thành công (+${formatVnd(auctionProceeds, true)})`,
    costDelta: auctionProceeds,
    effectType: 'build',
  };
}

/**
 * ECON04.0: Khởi tạo phiên Đấu giá Đất Đỏ có đếm ngược ngày trên ô quỹ đất công.
 * Sau `durationDays` ngày (mặc định `PUBLIC_LAND_AUCTION_DURATION_DAYS = 10` ngày),
 * hệ thống tự động chốt phiên qua `auctionReservedLand`.
 */
export function startPublicLandAuction(
  state: CityGameState,
  x: number,
  z: number,
  durationDays = PUBLIC_LAND_AUCTION_DURATION_DAYS
): ToolActionResult {
  if (z < 0 || z >= state.grid.length || x < 0 || x >= (state.grid[0]?.length ?? 0)) {
    return {
      nextState: state,
      success: false,
      message: 'Tọa độ không hợp lệ.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const targetTile = state.grid[z][x];
  if (!targetTile.isReservedPublicLand) {
    return {
      nextState: state,
      success: false,
      message: 'Chỉ có thể mở phiên Đấu giá trên ô đã khoanh Quỹ đất công.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const isCollateralized = (state.loans ?? []).some(
    (loan) =>
      loan.collateralTile &&
      loan.collateralTile.x === x &&
      loan.collateralTile.z === z
  );
  if (isCollateralized) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Không thể mở đấu giá ô đất (${x + 1}, ${z + 1}) vì đang cầm cố thế chấp tại Ngân hàng Đô thị!`,
      },
      success: false,
      message: 'Ô đất đang được thế chấp tại Ngân hàng.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  if ((targetTile.auctionRemainingDays ?? 0) > 0) {
    return {
      nextState: {
        ...state,
        selectedTile: { x, z },
        lastEventBanner: `Ô đất (${x + 1}, ${z + 1}) đang trong phiên Đấu giá (còn ${targetTile.auctionRemainingDays}/${targetTile.auctionTotalDays ?? PUBLIC_LAND_AUCTION_DURATION_DAYS} ngày).`,
      },
      success: false,
      message: 'Ô đất đang trong phiên đấu giá.',
      costDelta: 0,
      effectType: 'error',
    };
  }

  const totalDays = Math.max(1, Math.round(durationDays));
  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
    }))
  );
  const tile = nextGrid[z][x];
  tile.auctionTotalDays = totalDays;
  tile.auctionRemainingDays = totalDays;

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  return {
    nextState: {
      ...state,
      selectedTile: { x, z },
      grid: nextGrid,
      regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
      lastEventBanner: `🏛️ Đã mở phiên Đấu giá Đất Đỏ tại (${x + 1}, ${z + 1}) · Đếm ngược ${totalDays} ngày (hoặc nhấn "Chốt Đấu Giá Ngay").`,
    },
    success: true,
    message: `Đã mở phiên Đấu giá (${totalDays} ngày)`,
    costDelta: 0,
    effectType: 'build',
  };
}

/**
 * DeP-UI06: Hệ thống Đèn Tín hiệu Trạng thái Đặt Công trình (Xanh / Vàng / Đỏ)
 */
export function evaluatePlacementStatus(
  state: CityGameState,
  x: number,
  z: number,
  toolId?: ToolId,
  bypassLevelLock = false
): PlacementStatusResult {
  const activeTool = toolId ?? state.selectedTool;
  if (activeTool === 'inspect') {
    return {
      level: 'optimal',
      colorHex: '#22C55E',
      label: 'Khảo sát thông tin',
      reason: null,
    };
  }

  if (z < 0 || z >= state.grid.length || x < 0 || x >= (state.grid[0]?.length ?? 0)) {
    return {
      level: 'blocked',
      colorHex: '#EF4444',
      label: 'Ngoài vùng quy hoạch',
      reason: 'Tọa độ nằm ngoài bản đồ đô thị.',
    };
  }

  const tile = state.grid[z][x];

  if (activeTool === 'act_clearance') {
    if (tile.type === 'river_water') {
      return {
        level: 'blocked',
        colorHex: '#EF4444',
        label: 'Không thể giải tỏa',
        reason: 'Không thể giải tỏa lòng sông tự nhiên.',
      };
    }
    const clearance = calculateLandClearanceCost(
      tile,
      state.policies.compensationLevel,
      state.difficulty ?? 'hard'
    );
    if (state.treasury < clearance.compensationCost) {
      return {
        level: 'blocked',
        colorHex: '#EF4444',
        label: 'Không đủ ngân sách',
        reason: `Cần ${formatVnd(clearance.compensationCost, true)} đền bù giải tỏa.`,
      };
    }
    if (clearance.protestDelayTurns > 0) {
      return {
        level: 'warning',
        colorHex: '#F59E0B',
        label: 'Cảnh báo khiếu kiện',
        reason: `Đền bù Thấp (65%) sẽ gây chậm tiến độ ${clearance.protestDelayTurns} tháng.`,
      };
    }
    return {
      level: 'optimal',
      colorHex: '#22C55E',
      label: 'Sẵn sàng giải tỏa',
      reason: null,
    };
  }

  // MDP02-UI Rev.2: Các ô đã kế thừa bảo vệ từ cống nâng cấp (1+6 ô) hiện
  // Silhouette Vàng cảnh báo "không cần lắp cống" thay vì báo lỗi đỏ.
  if (
    activeTool === 'sub_drainage' &&
    isTileCoveredByUpgradedCulvert(state.grid, x, z)
  ) {
    return {
      level: 'warning',
      colorHex: '#F59E0B',
      label: 'Đã có cống nâng cấp',
      reason: 'Đã nâng cấp cống · Không cần lắp cống',
    };
  }

  const check = canPlaceToolAtTile(state, x, z, activeTool, bypassLevelLock);
  if (!check.allowed) {
    return {
      level: 'blocked',
      colorHex: '#EF4444',
      label: 'Không thể đặt',
      reason: check.reason ?? 'Chưa đáp ứng điều kiện xây dựng.',
    };
  }

  if (activeTool === 'sub_drainage') {
    return {
      level: 'optimal',
      colorHex: '#22C55E',
      label: 'Vị trí Tối ưu',
      reason: state.treasury - DRAINAGE_BUILD_COST < 0 ? 'Sử dụng hạn mức thấu chi chống ngập (-1,5 Tỷ).' : null,
    };
  }

  if (activeTool === 'act_reserve_land') {
    return {
      level: 'optimal',
      colorHex: '#22C55E',
      label: 'Sẵn sàng khoanh quỹ đất',
      reason: null,
    };
  }

  const warningReasons: string[] = [];
  const risk = evaluatePlacementRisk(state, activeTool, x, z);
  if (risk.hasRisk && risk.reasons.length > 0) {
    warningReasons.push(risk.reasons[0]);
  }

  const targetType = activeTool as TileType;
  const cov = computeDrainageCoverage(state.grid, false);
  const isCovered = tile.hasDrainage || cov.coveredKeys.has(`${x},${z}`);
  if (
    isBuiltStructure(targetType) &&
    !isRoadTile(targetType) &&
    targetType !== 'agr_farm' &&
    tile.elevation <= 0 &&
    !isCovered
  ) {
    warningReasons.push('Đất trũng ven sông chưa có cống bảo vệ — dễ ngập mùa mưa/triều cường.');
  }

  if (targetType === 'ind_factory') {
    let nearRes = false;
    for (let rz = Math.max(0, z - 2); rz <= Math.min(state.grid.length - 1, z + 2); rz++) {
      for (let rx = Math.max(0, x - 2); rx <= Math.min(state.grid[rz].length - 1, x + 2); rx++) {
        const nb = state.grid[rz][rx];
        if (nb.type === 'res_low' || nb.type === 'res_mid' || nb.type === 'res_high') {
          nearRes = true;
        }
      }
    }
    if (nearRes) {
      warningReasons.push('Đặt nhà máy công nghiệp gần khu dân cư (bán kính 2 ô) sẽ gây ô nhiễm -4 Hạnh phúc/ô.');
    }
  } else if (
    targetType === 'res_low' ||
    targetType === 'res_mid' ||
    targetType === 'res_high'
  ) {
    let nearFactory = false;
    for (let rz = Math.max(0, z - 2); rz <= Math.min(state.grid.length - 1, z + 2); rz++) {
      for (let rx = Math.max(0, x - 2); rx <= Math.min(state.grid[rz].length - 1, x + 2); rx++) {
        if (state.grid[rz][rx].type === 'ind_factory') {
          nearFactory = true;
        }
      }
    }
    if (nearFactory) {
      warningReasons.push('Gần Nhà máy công nghiệp (< 2 ô): cư dân bị trừ -4 Hạnh phúc do ô nhiễm.');
    }
  }

  if (warningReasons.length > 0) {
    return {
      level: 'warning',
      colorHex: '#F59E0B',
      label: 'Cảnh báo quy hoạch',
      reason: warningReasons[0],
    };
  }

  return {
    level: 'optimal',
    colorHex: '#22C55E',
    label: 'Vị trí Tối ưu',
    reason: null,
  };
}
