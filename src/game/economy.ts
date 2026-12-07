import {
  BUILDING_SPECS,
  calculatePrivateServiceIncomeSuitability,
  canRoadsConnect,
  classifyRoadJunction,
  DISASTER_RELIEF_GRANT_BILLION,
  DRAINAGE_MONTHLY_UPKEEP,
  DRAINAGE_UPGRADED_EXTRA_TILES,
  EXPANSION_POP_TARGET,
  EXPANSION_TREASURY_TARGET,
  FLAG_BOULEVARD_GREENERY_UPKEEP_BILLION,
  FLAG_BOULEVARD_HAPPINESS_MAX,
  FLAG_BOULEVARD_HAPPINESS_PER_TILE,
  FLAG_BOULEVARD_MIN_CLUSTER_FOR_PCI,
  formatVnd,
  generateDefaultBuildingIdentity,
  generateDeterministicVietnameseDisplayName,
  getDifficultySpec,
  getEffectiveRequiredWorkers,
  GRID_SIZE,
  hasNeighborOfType,
  isBuiltStructure,
  isEconomicCitModule,
  isMainArterialRoad,
  isPrivateServiceModule,
  isPublicServiceModule,
  isResidentialTile,
  isRoadTile,
  isWorkplaceTile,
  MAX_SAVINGS_ACCOUNTS,
  PUBLIC_LAND_EARLY_REFUND_RATE,
  PUBLIC_LAND_MIN_HOLD_DAYS,
  PUBLIC_LAND_STANDARD_REFUND_RATE,
  SPONTANEOUS_SURCHARGE_TAX_PERCENT,
  SPONTANEOUS_SURCHARGE_TAX_RATE,
  STARTING_TREASURY,
  TILE_LABELS,
} from './constants';
import {
  AgroClusterPool,
  BankDeposit,
  BankLoan,
  CityCrisisEvaluation,
  CityGameState,
  CityLevel,
  CreditLimitInfo,
  DevModeConfig,
  DifficultyLevel,
  EntityLedgerRecord,
  InterRegionTradeRoute,
  LaborTierCounts,
  LedgerEntry,
  LoanEligibilityResult,
  MacroMetrics,
  MacroPolicies,
  MonthlyCitEntry,
  SeasonType,
  SidewalkPolicy,
  TileData,
  TileDetailedReport,
  TileType,
  TransitLevel,
  WelfareBreakdown,
  WelfareSourceBreakdownItem,
} from './types';

// Hệ thống Sổ cái Toàn cục (GlobalLedger) ghi lại lịch sử dòng tiền của từng ngày/tháng
export const GlobalLedger: LedgerEntry[] = [];

function getLocalRoadJunctionType(grid: TileData[][], x: number, z: number) {
  const selfType =
    z >= 0 && z < grid.length && x >= 0 && x < grid[0].length
      ? grid[z][x].type
      : 'road_urban';
  const check = (nx: number, nz: number): boolean => {
    if (nz < 0 || nz >= grid.length || nx < 0 || nx >= grid[0].length) {
      return false;
    }
    return canRoadsConnect(selfType, grid[nz][nx].type);
  };
  return classifyRoadJunction(
    check(x, z - 1),
    check(x, z + 1),
    check(x - 1, z),
    check(x + 1, z)
  );
}

/**
 * Tính chỉ số Cung ứng Cục bộ (`localSupplyIndex`: 0 - 100%) trong bán kính 5 ô
 * tới nguồn cung và đường trục (`road_ring`, `road_highway`), dùng `Math.max` theo từng nhóm
 * (KHÔNG cộng dồn khi đặt nhiều công trình cùng loại cạnh nhau).
 */
export function calculateLocalSupplyIndex(
  grid: TileData[][],
  x: number,
  z: number,
  tileType: TileType
): number {
  const connectedToRoad = hasNeighborOfType(grid, x, z, [
    'road_alley',
    'road_urban',
    'road_ring',
    'road_highway',
  ]);
  const baseScore = connectedToRoad ? 65 : 45;

  let maxArterialBonus = 0;
  let maxGatewayBonus = 0;
  let maxAgriBonus = 0;
  let maxIndustrialSupplyBonus = 0;

  for (let rz = Math.max(0, z - 5); rz <= Math.min(grid.length - 1, z + 5); rz++) {
    for (
      let rx = Math.max(0, x - 5);
      rx <= Math.min(grid[rz].length - 1, x + 5);
      rx++
    ) {
      const dist = Math.abs(rx - x) + Math.abs(rz - z);
      if (dist > 5) continue;

      const neighbor = grid[rz][rx];
      if (neighbor.constructionRemainingDays > 0 || neighbor.isFlooded) {
        continue;
      }

      // Nhóm 1: Đường trục vận tải (Vành đai / Cao tốc / Đường đô thị) - dùng Math.max không cộng dồn
      if (neighbor.type === 'road_highway') {
        maxArterialBonus = Math.max(maxArterialBonus, 18);
      } else if (neighbor.type === 'road_ring') {
        maxArterialBonus = Math.max(maxArterialBonus, 15);
      } else if (neighbor.type === 'road_urban') {
        maxArterialBonus = Math.max(maxArterialBonus, 6);
      }

      // Nhóm 2: Cửa ngõ Cảng / Ga liên vùng - dùng Math.max
      if (
        neighbor.type === 'gateway_port' ||
        neighbor.type === 'gateway_station'
      ) {
        maxGatewayBonus = Math.max(maxGatewayBonus, 12);
      }

      // Không tự tính chính ô đó làm nguồn cung cho mình
      if (rx === x && rz === z) continue;

      // Nhóm 3: Nguồn cung Nông trại (agr_farm) - dùng Math.max (đặt nhiều nông trại cạnh nhau không cộng dồn)
      if (neighbor.type === 'agr_farm') {
        const bonus =
          tileType === 'ind_food' || tileType === 'com_market' ? 20 : 10;
        maxAgriBonus = Math.max(maxAgriBonus, bonus);
      }

      // Nhóm 4: Nguồn cung Chế biến / Sản xuất (ind_food, ind_factory) - dùng Math.max
      if (neighbor.type === 'ind_food' || neighbor.type === 'ind_factory') {
        const bonus =
          tileType === 'com_market' ||
          tileType === 'com_mall' ||
          tileType === 'com_street'
            ? 12
            : 8;
        maxIndustrialSupplyBonus = Math.max(maxIndustrialSupplyBonus, bonus);
      }
    }
  }

  return Math.max(
    40,
    Math.min(
      100,
      baseScore +
        maxArterialBonus +
        maxGatewayBonus +
        maxAgriBonus +
        maxIndustrialSupplyBonus
    )
  );
}

export interface DrainageCoverageResult {
  coveredKeys: Set<string>;
  coverageBySource: Record<string, { x: number; z: number }[]>;
}

/**
 * MDP-01: Thuật toán phủ sóng thoát nước 2 lượt (computeDrainageCoverage):
 * - Lượt 1: Toàn bộ cống (Cấp 1 & Cấp 2) bảo vệ chính ô đặt cống (1 ô).
 * - Lượt 2: Chỉ các cống đã nâng cấp (isDrainageUpgraded === true) mở rộng bảo vệ
 *   cho tối đa 6 ô đô thị/đất xung quanh gần nhất trong vùng 3x3
 *   (ưu tiên 4 ô kề cạnh trước, sau đó 4 ô chéo), đạt tổng tối đa 7 ô/cống nâng cấp.
 */
export function computeDrainageCoverage(
  grid: TileData[][],
  mutateTiles = false
): DrainageCoverageResult {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const coveredKeys = new Set<string>();
  const coverageBySource: Record<string, { x: number; z: number }[]> = {};

  if (mutateTiles) {
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        grid[z][x].drainageCoveredBy = null;
      }
    }
  }

  const upgradedSources: { x: number; z: number }[] = [];

  // Lượt 1: Chính ô đặt cống
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = grid[z][x];
      if (!tile || !tile.hasDrainage || tile.type === 'river_water') continue;
      const key = `${x},${z}`;
      coveredKeys.add(key);
      coverageBySource[key] = [{ x, z }];
      if (mutateTiles) {
        tile.drainageCoveredBy = { x, z };
      }
      if (tile.isDrainageUpgraded) {
        upgradedSources.push({ x, z });
      }
    }
  }

  // Lượt 2: Mở rộng tối đa 6 ô trong vùng 3x3 cho các cống đã nâng cấp Cấp 2
  const orthoOffsets: [number, number][] = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];
  const diagOffsets: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];

  for (const src of upgradedSources) {
    const srcKey = `${src.x},${src.z}`;
    const list = coverageBySource[srcKey] ?? [{ x: src.x, z: src.z }];

    const collectTier = (offsets: [number, number][]) => {
      const candidates: { x: number; z: number; builtPriority: number; uncoveredPriority: number }[] = [];
      for (const [dx, dz] of offsets) {
        const nx = src.x + dx;
        const nz = src.z + dz;
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const nb = grid[nz][nx];
        if (!nb || nb.type === 'river_water') continue;
        if (nx === src.x && nz === src.z) continue;
        const nbKey = `${nx},${nz}`;
        if (list.some((c) => c.x === nx && c.z === nz)) continue;
        candidates.push({
          x: nx,
          z: nz,
          builtPriority: isBuiltStructure(nb.type) ? 1 : 0,
          uncoveredPriority: coveredKeys.has(nbKey) ? 0 : 1,
        });
      }
      candidates.sort(
        (a, b) =>
          b.uncoveredPriority - a.uncoveredPriority ||
          b.builtPriority - a.builtPriority
      );
      return candidates;
    };

    const orderedCandidates = [
      ...collectTier(orthoOffsets),
      ...collectTier(diagOffsets),
    ];

    let added = 0;
    for (const cand of orderedCandidates) {
      if (added >= DRAINAGE_UPGRADED_EXTRA_TILES) break;
      const nbKey = `${cand.x},${cand.z}`;
      coveredKeys.add(nbKey);
      list.push({ x: cand.x, z: cand.z });
      if (mutateTiles && !grid[cand.z][cand.x].drainageCoveredBy) {
        grid[cand.z][cand.x].drainageCoveredBy = { x: src.x, z: src.z };
      }
      added++;
    }
    coverageBySource[srcKey] = list;
  }

  return { coveredKeys, coverageBySource };
}

/**
 * SUP-ECON-AGRO-001: Liên kết cụm nông trại / thủy sản liền kề (AgroClusterPool).
 * - Nông trại đơn lẻ giữ nguyên foodCapacityPop (180 hoặc 306) & bán kính 5.
 * - Cụm liên kết >= 2 nông trại mở rộng bán kính cung ứng +25% (6 ô) và tạo kho đệm cục bộ.
 */
export function computeAgroClusterPools(grid: TileData[][]): {
  clusters: AgroClusterPool[];
  farmRadiusMap: Record<string, number>;
} {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const visited = new Set<string>();
  const clusters: AgroClusterPool[] = [];
  const farmRadiusMap: Record<string, number> = {};
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  let clusterSeq = 1;
  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = grid[z][x];
      const key = `${x},${z}`;
      if (
        !tile ||
        tile.type !== 'agr_farm' ||
        tile.constructionRemainingDays > 0 ||
        tile.isFlooded ||
        visited.has(key)
      ) {
        continue;
      }

      visited.add(key);
      const queue: { x: number; z: number }[] = [{ x, z }];
      const farmCoords: { x: number; z: number }[] = [];
      let upgradedCount = 0;
      let totalFoodCapacityPop = 0;

      while (queue.length > 0) {
        const curr = queue.shift()!;
        const cTile = grid[curr.z][curr.x];
        farmCoords.push(curr);
        if (cTile.isUpgraded) {
          upgradedCount++;
          totalFoodCapacityPop += 306;
        } else {
          totalFoodCapacityPop += 180;
        }

        for (const [dx, dz] of dirs) {
          const nx = curr.x + dx;
          const nz = curr.z + dz;
          const nKey = `${nx},${nz}`;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || visited.has(nKey)) {
            continue;
          }
          const nb = grid[nz][nx];
          if (
            nb &&
            nb.type === 'agr_farm' &&
            nb.constructionRemainingDays === 0 &&
            !nb.isFlooded
          ) {
            visited.add(nKey);
            queue.push({ x: nx, z: nz });
          }
        }
      }

      const farmCount = farmCoords.length;
      const supplyRadius = farmCount >= 2 ? 6 : 5;
      const localBufferCapacity =
        farmCount >= 2 ? Math.round(totalFoodCapacityPop * 0.25) : 0;

      for (const coord of farmCoords) {
        farmRadiusMap[`${coord.x},${coord.z}`] = supplyRadius;
      }

      clusters.push({
        id: `AGRO-${clusterSeq++}`,
        farmCoords,
        farmCount,
        upgradedCount,
        totalFoodCapacityPop,
        localBufferCapacity,
        supplyRadius,
      });
    }
  }

  return { clusters, farmRadiusMap };
}

/**
 * RI01: Tổng hợp cơ cấu bậc lao động đang đi trao đổi sinh viên quốc tế
 * từ tất cả các Viện Nghiên Cứu (research_institute) đang hoạt động (hoàn thiện, không ngập).
 */
export function getTotalExchangeSentLabor(grid: TileData[][]): LaborTierCounts {
  const sent: LaborTierCounts = { unskilled: 0, skilled: 0, educated: 0 };
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const tile = grid[z][x];
      if (
        !tile ||
        tile.type !== 'research_institute' ||
        tile.constructionRemainingDays > 0 ||
        tile.isFlooded
      ) {
        continue;
      }
      const bd = tile.riExchangeSentBreakdown;
      if (!bd) continue;
      sent.unskilled += Math.max(0, Math.round(bd.unskilled ?? 0));
      sent.skilled += Math.max(0, Math.round(bd.skilled ?? 0));
      sent.educated += Math.max(0, Math.round(bd.educated ?? 0));
    }
  }
  return sent;
}

/**
 * MDP02-ECON: Nguồn đọc nhân lực & nhu cầu việc làm duy nhất (READ-ONLY, không ghi đè assignedWorkers).
 * Đã khấu trừ trực tiếp nhân sự đang đi trao đổi quốc tế tại các Viện Nghiên Cứu (RI01).
 */
export function getRegionLaborBalance(
  grid: TileData[][],
  policies: MacroPolicies
): {
  supply: LaborTierCounts;
  demand: LaborTierCounts;
  filled: LaborTierCounts;
  surplus: LaborTierCounts;
  deficit: LaborTierCounts;
  totalSupply: number;
  totalDemand: number;
  totalFilled: number;
} {
  const brainDrainFactor =
    policies.pitEducated > 25
      ? Math.max(0.4, 1 - (policies.pitEducated - 25) * 0.05)
      : 1.0;

  const supply: LaborTierCounts = { unskilled: 0, skilled: 0, educated: 0 };
  const demand: LaborTierCounts = { unskilled: 0, skilled: 0, educated: 0 };
  const filled: LaborTierCounts = { unskilled: 0, skilled: 0, educated: 0 };

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const tile = grid[z][x];
      if (!tile) continue;
      if (isResidentialTile(tile.type) && tile.constructionRemainingDays === 0) {
        supply.unskilled +=
          tile.type === 'res_high' ? 0 : tile.occupantsByTier?.unskilled ?? 0;
        supply.skilled += tile.occupantsByTier?.skilled ?? 0;
        supply.educated += Math.round(
          (tile.occupantsByTier?.educated ?? 0) * brainDrainFactor
        );
      }
      if (isWorkplaceTile(tile.type) && tile.constructionRemainingDays === 0) {
        const effReq = getEffectiveRequiredWorkers(
          tile.requiredWorkers ?? { unskilled: 0, skilled: 0, educated: 0 }
        );
        demand.unskilled += effReq.unskilled;
        demand.skilled += effReq.skilled;
        demand.educated += effReq.educated;
        filled.unskilled += Math.max(
          0,
          Math.min(effReq.unskilled, tile.assignedWorkers?.unskilled ?? 0)
        );
        filled.skilled += Math.max(
          0,
          Math.min(effReq.skilled, tile.assignedWorkers?.skilled ?? 0)
        );
        filled.educated += Math.max(
          0,
          Math.min(effReq.educated, tile.assignedWorkers?.educated ?? 0)
        );
      }
    }
  }

  // Khấu trừ nhân lực đang đi trao đổi quốc tế (kẹp >= 0 nếu phá dỡ nhà ở giữa tháng)
  const exchangeSent = getTotalExchangeSentLabor(grid);
  supply.unskilled = Math.max(0, supply.unskilled - exchangeSent.unskilled);
  supply.skilled = Math.max(0, supply.skilled - exchangeSent.skilled);
  supply.educated = Math.max(0, supply.educated - exchangeSent.educated);

  const surplus: LaborTierCounts = {
    unskilled: Math.max(0, supply.unskilled - filled.unskilled),
    skilled: Math.max(0, supply.skilled - filled.skilled),
    educated: Math.max(0, supply.educated - filled.educated),
  };
  const deficit: LaborTierCounts = {
    unskilled: Math.max(0, demand.unskilled - filled.unskilled),
    skilled: Math.max(0, demand.skilled - filled.skilled),
    educated: Math.max(0, demand.educated - filled.educated),
  };

  return {
    supply,
    demand,
    filled,
    surplus,
    deficit,
    totalSupply: supply.unskilled + supply.skilled + supply.educated,
    totalDemand: demand.unskilled + demand.skilled + demand.educated,
    totalFilled: filled.unskilled + filled.skilled + filled.educated,
  };
}

function hasActiveAgriFarmInRadius(
  grid: TileData[][],
  x: number,
  z: number,
  radius = 5,
  farmRadiusMap?: Record<string, number>
): boolean {
  const maxScan = Math.max(radius, 6);
  for (
    let rz = Math.max(0, z - maxScan);
    rz <= Math.min(grid.length - 1, z + maxScan);
    rz++
  ) {
    for (
      let rx = Math.max(0, x - maxScan);
      rx <= Math.min(grid[rz].length - 1, x + maxScan);
      rx++
    ) {
      const dist = Math.abs(rx - x) + Math.abs(rz - z);
      const t = grid[rz][rx];
      if (
        t.type === 'agr_farm' &&
        t.constructionRemainingDays === 0 &&
        !t.isFlooded
      ) {
        const effectiveRadius = farmRadiusMap?.[`${rx},${rz}`] ?? radius;
        if (dist <= effectiveRadius) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Kiểm tra điều kiện nghiêm ngặt để Tổ chức Đại Nhạc Hội Showbiz (Chống lỗi hack tiền đầu game khi chưa xây gì!):
 * 1. Không được đang có Đại nhạc hội diễn ra (activeConcertMonths === 0).
 * 2. Phải có ít nhất 1 Tổ Hợp Sân Vận Động & Showbiz [J] ĐÃ XÂY XONG (constructionRemainingDays === 0) và KHÔNG BỊ NGẬP.
 * 3. Sân vận động đó phải kết nối với Đường Nhựa/Vành Đai/Cao Tốc và có tối thiểu 20/40 nhân sự đang làm việc (assignedWorkersTotal >= 20).
 * 4. Thành phố phải có quy mô dân số tối thiểu 100 người.
 */
export function evaluateConcertEligibility(
  grid: TileData[][],
  population: number,
  activeConcertMonths: number
): {
  canTriggerConcert: boolean;
  concertBlockReason: string | null;
  readyStadiumCount: number;
  totalShowbizWorkers: number;
} {
  if (activeConcertMonths > 0) {
    return {
      canTriggerConcert: false,
      concertBlockReason: `Đại nhạc hội đang diễn ra (còn ${activeConcertMonths} tháng). Không thể bấm liên tục!`,
      readyStadiumCount: 0,
      totalShowbizWorkers: 0,
    };
  }

  let builtStadiums = 0;
  let completedStadiums = 0;
  let readyStadiumCount = 0;
  let totalShowbizWorkers = 0;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      if (t.type === 'showbiz_stadium') {
        builtStadiums++;
        if (t.constructionRemainingDays === 0 && !t.isFlooded) {
          completedStadiums++;
          const workers =
            t.assignedWorkers.unskilled +
            t.assignedWorkers.skilled +
            t.assignedWorkers.educated;
          totalShowbizWorkers += workers;
          const nearMainRoad = hasNeighborOfType(grid, x, z, [
            'road_urban',
            'road_ring',
            'road_highway',
          ]);
          if (nearMainRoad && workers >= 20) {
            readyStadiumCount++;
          }
        }
      }
    }
  }

  if (builtStadiums === 0) {
    return {
      canTriggerConcert: false,
      concertBlockReason:
        'Chưa xây dựng Tổ Hợp Sân Vận Động & Showbiz [J]! Không thể tổ chức Đại nhạc hội khi chưa có sân vận động.',
      readyStadiumCount: 0,
      totalShowbizWorkers: 0,
    };
  }

  if (completedStadiums === 0) {
    return {
      canTriggerConcert: false,
      concertBlockReason:
        'Tổ Hợp Sân Vận Động & Showbiz [J] đang thi công hoặc đang bị ngập lụt, chưa thể đón khán giả!',
      readyStadiumCount: 0,
      totalShowbizWorkers: 0,
    };
  }

  if (readyStadiumCount === 0) {
    return {
      canTriggerConcert: false,
      concertBlockReason: `Tổ Hợp Showbiz chưa đủ nhân sự vận hành (Hiện có ${totalShowbizWorkers}/40 người, cần tối thiểu 20 nhân sự từ các khu dân cư)!`,
      readyStadiumCount: 0,
      totalShowbizWorkers,
    };
  }

  if (population < 100) {
    return {
      canTriggerConcert: false,
      concertBlockReason: `Dân số thành phố (${population} người) chưa đạt tối thiểu 100 người để lấp đầy khán đài Đại nhạc hội!`,
      readyStadiumCount,
      totalShowbizWorkers,
    };
  }

  return {
    canTriggerConcert: true,
    concertBlockReason: null,
    readyStadiumCount,
    totalShowbizWorkers,
  };
}

export function runJobPathfindingSystem(
  grid: TileData[][],
  policies: MacroPolicies
): {
  totalSupply: LaborTierCounts;
  rawPopulation: number;
  totalDemand: LaborTierCounts;
  totalEmployed: LaborTierCounts;
  staffShortageBuildings: number;
} {
  const brainDrainFactor =
    policies.pitEducated > 25
      ? Math.max(0.4, 1 - (policies.pitEducated - 25) * 0.05)
      : 1.0;

  const transitLevel: TransitLevel =
    policies.transitLevel ?? (policies.subsidizeBusTransit ? 1 : 0);

  let rawSupplyUnskilled = 0;
  let rawSupplySkilled = 0;
  let rawSupplyEducated = 0;
  const resPositions: { x: number; z: number }[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (isResidentialTile(tile.type) && tile.constructionRemainingDays === 0) {
        if (tile.type === 'res_high') {
          tile.occupantsByTier.unskilled = 0;
          tile.currentOccupants =
            tile.occupantsByTier.skilled + tile.occupantsByTier.educated;
        }
        if (tile.currentOccupants > 0) {
          resPositions.push({ x, z });
        }
        rawSupplyUnskilled += tile.occupantsByTier.unskilled;
        rawSupplySkilled += tile.occupantsByTier.skilled;
        rawSupplyEducated += Math.round(
          tile.occupantsByTier.educated * brainDrainFactor
        );
      }
    }
  }

  const exchangeSent = getTotalExchangeSentLabor(grid);
  const supplyUnskilled = Math.max(0, rawSupplyUnskilled - exchangeSent.unskilled);
  const supplySkilled = Math.max(0, rawSupplySkilled - exchangeSent.skilled);
  const supplyEducated = Math.max(0, rawSupplyEducated - exchangeSent.educated);

  let remUnskilled = supplyUnskilled;
  let remSkilled = supplySkilled;
  let remEducated = supplyEducated;

  let demandUnskilled = 0;
  let demandSkilled = 0;
  let demandEducated = 0;
  let staffShortageBuildings = 0;

  // Phạm vi tìm việc mở rộng theo cấp độ Giao thông công cộng (0: 8 ô, 1: 14 ô, 2: toàn thành phố 36 ô)
  const maxCommuteRange = transitLevel === 2 ? 36 : transitLevel === 1 ? 14 : 8;

  const workplaces: TileData[] = [];
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (isWorkplaceTile(tile.type)) {
        if (tile.constructionRemainingDays > 0) {
          tile.assignedWorkers = { unskilled: 0, skilled: 0, educated: 0 };
        } else {
          workplaces.push(tile);
        }
      }
    }
  }

  const isWithinTransitRange = (wp: TileData): number => {
    if (resPositions.length === 0) return 1;
    let minDist = Infinity;
    for (const rp of resPositions) {
      const d = Math.abs(wp.x - rp.x) + Math.abs(wp.z - rp.z);
      if (d < minDist) minDist = d;
    }
    return minDist <= maxCommuteRange ? 1 : 0;
  };

  const getJobPriorityTier = (type: TileType): number => {
    // FIX-06.4: Phân tầng 3 cấp tuyển dụng nghiêm ngặt:
    // Nhóm 1 (tier=3): Hạ tầng thiết yếu (Điện/Nước, Hành chính, Y tế/Giáo dục công, PCCC/An ninh, Bưu điện, Công viên, Nhà VH)
    if (
      type === 'util_power_water' ||
      type === 'pub_admin' ||
      type === 'pub_hospital' ||
      type === 'pub_school' ||
      type === 'pub_edu_med' ||
      type === 'pub_security' ||
      type === 'clinic' ||
      type === 'community' ||
      type === 'park'
    ) {
      return 3;
    }
    // Nhóm 3 (tier=1): Khối Đào tạo & Nghiên cứu (chỉ tuyển sau khi Nhóm 1 & Nhóm 2 đã bố trí xong)
    if (type === 'research_institute' || type === 'national_university') {
      return 1;
    }
    // Nhóm 2 (tier=2): Sản xuất, Nông nghiệp, Thương mại, Dịch vụ tư nhân, FDI, Showbiz, Ga tàu
    return 2;
  };

  workplaces.sort((a, b) => {
    const aPriority = getJobPriorityTier(a.type);
    const bPriority = getJobPriorityTier(b.type);
    if (bPriority !== aPriority) return bPriority - aPriority;

    const aInRange = isWithinTransitRange(a);
    const bInRange = isWithinTransitRange(b);
    if (bInRange !== aInRange) return bInRange - aInRange;

    const aRoad = hasNeighborOfType(grid, a.x, a.z, [
      'road_alley',
      'road_urban',
      'road_ring',
      'road_highway',
    ])
      ? 1
      : 0;
    const bRoad = hasNeighborOfType(grid, b.x, b.z, [
      'road_alley',
      'road_urban',
      'road_ring',
      'road_highway',
    ])
      ? 1
      : 0;
    return bRoad - aRoad;
  });

  for (const wp of workplaces) {
    const req = getEffectiveRequiredWorkers(wp.requiredWorkers);
    demandUnskilled += req.unskilled;
    demandSkilled += req.skilled;
    demandEducated += req.educated;

    // FIX-06.2: Khóa cứng bất biến assignedWorkers[tier] <= effectiveRequiredWorkers[tier]
    const fillU = Math.max(0, Math.min(req.unskilled, remUnskilled));
    const fillS = Math.max(0, Math.min(req.skilled, remSkilled));
    const fillE = Math.max(0, Math.min(req.educated, remEducated));

    remUnskilled -= fillU;
    remSkilled -= fillS;
    remEducated -= fillE;

    wp.assignedWorkers = {
      unskilled: fillU,
      skilled: fillS,
      educated: fillE,
    };

    if (
      fillU < req.unskilled ||
      fillS < req.skilled ||
      fillE < req.educated
    ) {
      staffShortageBuildings++;
    }
  }

  return {
    totalSupply: {
      unskilled: supplyUnskilled,
      skilled: supplySkilled,
      educated: supplyEducated,
    },
    rawPopulation: rawSupplyUnskilled + rawSupplySkilled + rawSupplyEducated,
    totalDemand: {
      unskilled: demandUnskilled,
      skilled: demandSkilled,
      educated: demandEducated,
    },
    totalEmployed: {
      unskilled: supplyUnskilled - remUnskilled,
      skilled: supplySkilled - remSkilled,
      educated: supplyEducated - remEducated,
    },
    staffShortageBuildings,
  };
}

export interface PublicInfraAndAdminStatus {
  utilityActiveStations: number;
  utilityUpgradedStations: number;
  utilityCapacityPop: number;
  utilityCapacityBuildings: number;
  utilityDemandPop: number;
  utilityDemandBuildings: number;
  utilityLoadPercent: number;
  isUtilityOverloaded: boolean;
  utilityOverloadOutputMultiplier: number; // 0.65 (-35% sản lượng) khi utilityLoadPercent > 100%, 1.0 bình thường
  hasActivePublicAdmin: boolean;
  taxCollectionEfficiencyPercent: number;  // 100% khi có UBND đủ nhân sự, 88% khi thất thoát hành chính 12%
  taxCollectionMultiplier: number;         // 1.0 khi có UBND đủ nhân sự, 0.88 khi thất thoát 12%
}

/**
 * Đánh giá Công suất Nhà máy Thủy lợi & Điện:
 * - Trạm chưa nâng cấp: 250 dân & 20 công trình / trạm
 * - Nhà máy Điện Nước đã nâng cấp (IE01, isUpgraded === true): 1.000 hộ dân & 60 công trình / trạm
 * - Cộng thêm công suất nhập khẩu từ giao thương liên vùng (CE02) nếu có
 * và Hiệu lực thu thuế của UBND (pub_admin: chống thất thoát hành chính 12% CIT/PIT).
 */
export function evaluatePublicInfraAndAdminStatus(
  grid: TileData[][],
  importedPowerPop = 0,
  importedPowerBuildings = 0
): PublicInfraAndAdminStatus {
  let utilityActiveStations = 0;
  let utilityBaseStations = 0;
  let utilityUpgradedStations = 0;
  let utilityDemandPop = 0;
  let utilityDemandBuildings = 0;
  let hasActivePublicAdmin = false;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      if (!isBuiltStructure(t.type) || t.constructionRemainingDays > 0) {
        continue;
      }

      if (isResidentialTile(t.type)) {
        utilityDemandPop += t.currentOccupants;
      }

      if (
        !isRoadTile(t.type) &&
        t.type !== 'util_power_water' &&
        t.type !== 'gateway_port' &&
        t.type !== 'gateway_station'
      ) {
        utilityDemandBuildings += 1;
      }

      if (t.type === 'util_power_water') {
        const assigned =
          t.assignedWorkers.unskilled +
          t.assignedWorkers.skilled +
          t.assignedWorkers.educated;
        if (assigned > 0) {
          utilityActiveStations += 1;
          if (t.isUpgraded) {
            utilityUpgradedStations += 1;
          } else {
            utilityBaseStations += 1;
          }
        }
      }

      if (t.type === 'pub_admin') {
        const req =
          t.requiredWorkers.unskilled +
          t.requiredWorkers.skilled +
          t.requiredWorkers.educated;
        const assigned =
          t.assignedWorkers.unskilled +
          t.assignedWorkers.skilled +
          t.assignedWorkers.educated;
        if (req > 0 && assigned >= req) {
          hasActivePublicAdmin = true;
        }
      }
    }
  }

  const utilityCapacityPop =
    utilityBaseStations * 250 +
    utilityUpgradedStations * 1000 +
    Math.max(0, importedPowerPop);
  const utilityCapacityBuildings =
    utilityBaseStations * 20 +
    utilityUpgradedStations * 60 +
    Math.max(0, importedPowerBuildings);

  let utilityLoadPercent = 0;
  let isUtilityOverloaded = false;

  if (utilityDemandPop === 0 && utilityDemandBuildings === 0) {
    utilityLoadPercent = 0;
    isUtilityOverloaded = false;
  } else if (utilityCapacityPop === 0 && utilityCapacityBuildings === 0) {
    const rawUnpoweredLoad = Math.round(
      Math.max(
        (utilityDemandPop / 250) * 100,
        (utilityDemandBuildings / 20) * 100
      ) + 100
    );
    utilityLoadPercent = Math.max(105, rawUnpoweredLoad);
    isUtilityOverloaded = true;
  } else {
    const popLoad =
      utilityCapacityPop > 0
        ? (utilityDemandPop / utilityCapacityPop) * 100
        : utilityDemandPop > 0
        ? 105
        : 0;
    const bldgLoad =
      utilityCapacityBuildings > 0
        ? (utilityDemandBuildings / utilityCapacityBuildings) * 100
        : utilityDemandBuildings > 0
        ? 105
        : 0;
    utilityLoadPercent = Math.round(Math.max(popLoad, bldgLoad));
    isUtilityOverloaded =
      utilityLoadPercent > 100 ||
      utilityDemandPop > utilityCapacityPop ||
      utilityDemandBuildings > utilityCapacityBuildings;
    if (isUtilityOverloaded && utilityLoadPercent <= 100) {
      utilityLoadPercent = 101;
    }
  }

  const utilityOverloadOutputMultiplier = isUtilityOverloaded ? 0.65 : 1.0;
  const taxCollectionEfficiencyPercent = hasActivePublicAdmin ? 100 : 88;
  const taxCollectionMultiplier = hasActivePublicAdmin ? 1.0 : 0.88;

  return {
    utilityActiveStations,
    utilityUpgradedStations,
    utilityCapacityPop,
    utilityCapacityBuildings,
    utilityDemandPop,
    utilityDemandBuildings,
    utilityLoadPercent,
    isUtilityOverloaded,
    utilityOverloadOutputMultiplier,
    hasActivePublicAdmin,
    taxCollectionEfficiencyPercent,
    taxCollectionMultiplier,
  };
}

export interface TileEconomicsResult {
  built: boolean;
  isComplete: boolean;
  connectedToRoad: boolean;
  reqWorkersTotal: number;
  assignedWorkersTotal: number;
  staffingRatio: number;
  supplyFactor: number;
  localSupplyIndex: number;
  roadBonus: number;
  citRate: number;
  fdiPciFactor: number;
  concertMultiplier: number;
  privateSuitabilityMultiplier: number;
  privateSuitabilityPercent: number;
  extraMultiplier: number;
  utilityOverloadOutputMultiplier: number;
  taxCollectionMultiplier: number;
  grossOutputBillion: number;
  citRevenueBillion: number;
  pitRevenueBillion: number;
  isSpontaneous: boolean;
  spontaneousSurchargeBillion: number;
  spontaneousSurchargeRatePercent: number;
  maintenanceCostBillion: number;
  netIncomeBillion: number;
}

/**
 * RI01: Kích hoạt Chuyển giao Công nghệ R&D (+8% sản lượng/thuế CIT cho Công nghiệp & FDI,
 * KHÔNG cộng dồn dù có nhiều Viện hoặc nhiều lượt trao đổi, KHÔNG áp dụng cho ind_food).
 */
export function getActiveTrainingFacilityBoost(grid: TileData[][]): {
  activeCount: number;
  multiplier: number;
} {
  let activeCount = 0;
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const t = grid[z][x];
      if (
        t.type === 'research_institute' &&
        t.constructionRemainingDays === 0 &&
        !t.isFlooded &&
        t.riTechTransferActive
      ) {
        activeCount++;
      }
    }
  }
  const multiplier = activeCount > 0 ? 1.08 : 1.0;
  return { activeCount, multiplier };
}

/**
 * NU01: Tính phí duy trì hàng tháng của Đại học Quốc gia Công lập:
 * Upkeep = 4.5 * (1 + 0.05 * (PCI / 100)) + 0.10 * BuildingLandValue
 * Trường Tư nhân: 0 VNĐ.
 * Trường được Viện Nghiên cứu trợ giá: 0 VNĐ.
 */
export function calculatePublicUniversityUpkeep(
  tile: TileData,
  pci: number = 70
): number {
  if (tile.universityOwnershipMode === 'private') {
    return 0;
  }
  if (tile.universitySubsidizedByResearch) {
    return 0;
  }
  const landVal = tile.landValue ?? 0;
  const upkeep = 4.5 * (1 + 0.05 * (pci / 100)) + 0.1 * landVal;
  return Number(upkeep.toFixed(4));
}

export interface LinkedUniversityInfo {
  x: number;
  z: number;
  name: string;
  ownershipMode: 'public' | 'private';
  enrolledStudents: number;
  upkeep: number;
  isSubsidized: boolean;
}

/**
 * RI01: Quét tối đa 3 trường Đại học trong bán kính 4 ô tính từ Viện Nghiên Cứu.
 */
export function findLinkedUniversitiesForInstitute(
  grid: TileData[][],
  instituteX: number,
  instituteZ: number,
  pci: number = 70
): LinkedUniversityInfo[] {
  const linked: LinkedUniversityInfo[] = [];
  const maxChebyshevRadius = 4;
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      if (Math.max(Math.abs(x - instituteX), Math.abs(z - instituteZ)) > maxChebyshevRadius) {
        continue;
      }
      const t = grid[z][x];
      if (
        t &&
        t.type === 'national_university' &&
        t.constructionRemainingDays === 0 &&
        !t.isFlooded
      ) {
        const ownership = t.universityOwnershipMode || 'public';
        const enrolled =
          (t.universityEnrolledStudents?.unskilled ?? 0) +
          (t.universityEnrolledStudents?.skilled ?? 0) +
          (t.universityEnrolledStudents?.educated ?? 0);
        const upkeep = calculatePublicUniversityUpkeep(t, pci);
        linked.push({
          x,
          z,
          name: t.displayName || t.customName || `Đại Học (${x},${z})`,
          ownershipMode: ownership,
          enrolledStudents: enrolled,
          upkeep,
          isSubsidized: Boolean(t.universitySubsidizedByResearch),
        });
        if (linked.length >= 3) break;
      }
    }
    if (linked.length >= 3) break;
  }
  return linked;
}

/**
 * RI01: Tính số sinh viên khả dụng thực tế cho đợt trao đổi tiếp theo mà KHÔNG trừ trùng 2 lần.
 * Vì `riExchangeSentBreakdown` đã được khấu trừ khỏi `getRegionLaborBalance().surplus`
 * trước khi `allocateUniversityStudents` chạy, `u.enrolledStudents` hiện tại đã phản ánh số SV còn lại.
 */
export function getAvailableExchangeStudentsForInstitute(
  ri: TileData,
  linked: LinkedUniversityInfo[]
): number {
  const totalLinkedStudents = Math.min(
    3000,
    linked.reduce((sum, u) => sum + u.enrolledStudents, 0)
  );
  const alreadySent = Math.max(0, ri.riExchangeSentCountThisCycle ?? 0);
  const bd = ri.riExchangeSentBreakdown;
  const accountedInBreakdown =
    Math.max(0, Math.round(bd?.unskilled ?? 0)) +
    Math.max(0, Math.round(bd?.skilled ?? 0)) +
    Math.max(0, Math.round(bd?.educated ?? 0));
  const legacyUnaccountedSent = Math.max(0, alreadySent - accountedInBreakdown);
  const cycleCapRemaining = Math.max(0, 3000 - alreadySent);
  return Math.max(
    0,
    Math.min(cycleCapRemaining, totalLinkedStudents - legacyUnaccountedSent)
  );
}

/**
 * RI01/NU01: Dọn sạch `riExchangeSentBreakdown` và trạng thái trợ giá mồ côi
 * khi phá hủy, ngập úng hoặc ngắt liên kết Viện Nghiên Cứu / Đại Học Quốc Gia.
 */
export function sanitizeOrphanNuRiLinks(grid: TileData[][]): void {
  const activeRiCoords: { x: number; z: number }[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const t = grid[z][x];
      if (!t) continue;
      if (t.type !== 'research_institute') {
        if (
          t.riExchangeSentBreakdown ||
          t.riExchangeSentCountThisCycle ||
          t.riTechTransferActive
        ) {
          t.riExchangeSentBreakdown = undefined;
          t.riExchangeSentCountThisCycle = undefined;
          t.riTechTransferActive = undefined;
        }
        continue;
      }

      const linked = findLinkedUniversitiesForInstitute(grid, x, z);
      if (t.constructionRemainingDays > 0 || t.isFlooded || linked.length === 0) {
        t.riExchangeSentBreakdown = { unskilled: 0, skilled: 0, educated: 0 };
        t.riExchangeSentCountThisCycle = 0;
        t.riTechTransferActive = false;
      } else {
        activeRiCoords.push({ x, z });
      }
    }
  }

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const t = grid[z][x];
      if (!t || t.type !== 'national_university') continue;
      if (t.universityOwnershipMode === 'private') {
        t.universitySubsidizedByResearch = false;
        t.universitySubsidizedInstituteName = undefined;
        t.subsidyNote = undefined;
        continue;
      }
      if (t.universitySubsidizedByResearch) {
        const hasNearbyActiveRi = activeRiCoords.some(
          (ri) => Math.max(Math.abs(ri.x - x), Math.abs(ri.z - z)) <= 4
        );
        if (!hasNearbyActiveRi) {
          t.universitySubsidizedByResearch = false;
          t.universitySubsidizedInstituteName = undefined;
          t.subsidyNote = undefined;
        }
      }
    }
  }
}

/**
 * NU01: Tuyển sinh viên từ nguồn lao động nhàn rỗi khả dụng trong khu vực:
 * - Công lập: tối đa 1.000 SV, thu hút ở cả 3 tầng (Phổ thông, Trung cấp, Bằng cấp)
 * - Tư nhân: tối đa 350 SV, chỉ thu hút Phổ thông và Trung cấp (không tuyển Bằng cấp)
 * Lưu ý: `laborBalance.surplus` đã khấu trừ sẵn lượng SV đang đi trao đổi quốc tế (`riExchangeSentBreakdown`),
 * tuyệt đối không trừ thêm `riExchangeSentCountThisCycle` lần thứ hai.
 * Bất biến: Sinh viên KHÔNG tính vào employedWorkers.
 */
export function allocateUniversityStudents(
  grid: TileData[][],
  policies: MacroPolicies
): void {
  const laborBalance = getRegionLaborBalance(grid, policies);
  let idleU = laborBalance.surplus.unskilled;
  let idleS = laborBalance.surplus.skilled;
  let idleE = laborBalance.surplus.educated;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const t = grid[z][x];
      if (
        !t ||
        t.type !== 'national_university' ||
        t.constructionRemainingDays > 0 ||
        t.isFlooded
      ) {
        continue;
      }
      const isPrivate = t.universityOwnershipMode === 'private';
      if (isPrivate) {
        const maxCap = 350;
        const availUS = idleU + idleS;
        if (availUS <= 0) {
          t.universityEnrolledStudents = { unskilled: 0, skilled: 0, educated: 0 };
          continue;
        }
        const totalToEnroll = Math.min(maxCap, availUS);
        const ratioU = idleU / Math.max(1, availUS);
        const enrollU = Math.round(totalToEnroll * ratioU);
        const enrollS = totalToEnroll - enrollU;
        t.universityEnrolledStudents = {
          unskilled: enrollU,
          skilled: enrollS,
          educated: 0,
        };
        idleU = Math.max(0, idleU - enrollU);
        idleS = Math.max(0, idleS - enrollS);
      } else {
        const maxCap = 1000;
        const availUSE = idleU + idleS + idleE;
        if (availUSE <= 0) {
          t.universityEnrolledStudents = { unskilled: 0, skilled: 0, educated: 0 };
          continue;
        }
        const totalToEnroll = Math.min(maxCap, availUSE);
        const enrollU = Math.round(totalToEnroll * (idleU / Math.max(1, availUSE)));
        const enrollS = Math.round(totalToEnroll * (idleS / Math.max(1, availUSE)));
        const enrollE = Math.max(0, totalToEnroll - enrollU - enrollS);
        t.universityEnrolledStudents = {
          unskilled: enrollU,
          skilled: enrollS,
          educated: enrollE,
        };
        idleU = Math.max(0, idleU - enrollU);
        idleS = Math.max(0, idleS - enrollS);
        idleE = Math.max(0, idleE - enrollE);
      }
    }
  }
}

/**
 * FIX-06.4: Xác định các công trình hưởng lương ngân sách công để khấu trừ khoản PIT tự thu – tự chi.
 */
export function isPublicPayrollFacility(
  type: TileType,
  ownershipMode?: 'public' | 'private'
): boolean {
  if (type === 'national_university' && ownershipMode === 'private') {
    return false;
  }
  return (
    type === 'util_power_water' ||
    type === 'pub_admin' ||
    type === 'pub_hospital' ||
    type === 'pub_school' ||
    type === 'pub_edu_med' ||
    type === 'pub_security' ||
    type === 'park' ||
    type === 'clinic' ||
    type === 'community' ||
    type === 'research_institute' ||
    type === 'national_university'
  );
}

/**
 * FIX-06.4: Tính PIT thực ròng sau khi khấu trừ quỹ lương công chức/hạ tầng công
 * và không tính PIT ảo từ lao động thất nghiệp.
 */
export function computeMacroPitSummary(
  grid: TileData[][],
  policies: MacroPolicies,
  taxCollectionMultiplier: number,
  pci: number,
  employedCounts?: LaborTierCounts
): {
  grossEmployedPit: number;
  officeExtraPit: number;
  publicSectorPayrollOffset: number;
  netPitRevenue: number;
} {
  const emp: LaborTierCounts = employedCounts ?? { unskilled: 0, skilled: 0, educated: 0 };
  let sumEmployedU = employedCounts ? emp.unskilled : 0;
  let sumEmployedS = employedCounts ? emp.skilled : 0;
  let sumEmployedE = employedCounts ? emp.educated : 0;
  let pubU = 0;
  let pubS = 0;
  let pubE = 0;
  let officeExtraPit = 0;

  const officePitBoost = pci >= 65 ? 1.35 : 0.75;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const t = grid[z][x];
      if (!isWorkplaceTile(t.type) || t.constructionRemainingDays > 0) continue;
      const effReq = getEffectiveRequiredWorkers(t.requiredWorkers);
      const assU = Math.max(0, Math.min(effReq.unskilled, t.assignedWorkers.unskilled));
      const assS = Math.max(0, Math.min(effReq.skilled, t.assignedWorkers.skilled));
      const assE = Math.max(0, Math.min(effReq.educated, t.assignedWorkers.educated));

      if (!employedCounts) {
        sumEmployedU += assU;
        sumEmployedS += assS;
        sumEmployedE += assE;
      }

      if (isPublicPayrollFacility(t.type, t.universityOwnershipMode)) {
        pubU += assU;
        pubS += assS;
        pubE += assE;
      }

      if (t.type === 'com_office') {
        officeExtraPit += Number(
          (
            (assS * 0.035 * (policies.pitMid / 100) +
              assE * 0.085 * (policies.pitEducated / 100)) *
            officePitBoost *
            taxCollectionMultiplier
          ).toFixed(3)
        );
      }
    }
  }

  const grossEmployedPit = Number(
    (
      (sumEmployedU * 0.012 * (policies.pitLow / 100) +
        sumEmployedS * 0.028 * (policies.pitMid / 100) +
        sumEmployedE * 0.065 * (policies.pitEducated / 100)) *
      taxCollectionMultiplier
    ).toFixed(3)
  );

  const publicSectorPayrollOffset = Number(
    (
      (pubU * 0.012 * (policies.pitLow / 100) +
        pubS * 0.028 * (policies.pitMid / 100) +
        pubE * 0.065 * (policies.pitEducated / 100)) *
      taxCollectionMultiplier
    ).toFixed(3)
  );

  const netPitRevenue = Math.max(
    0,
    Number((grossEmployedPit + officeExtraPit - publicSectorPayrollOffset).toFixed(3))
  );

  return {
    grossEmployedPit,
    officeExtraPit: Number(officeExtraPit.toFixed(3)),
    publicSectorPayrollOffset,
    netPitRevenue,
  };
}

/**
 * Hàm tính toán kinh tế ô đất dùng chung duy nhất (Single Source of Truth)
 * cho cả 3 nơi:
 * 1. Báo cáo chi tiết ô (`getTileDetailedReport`)
 * 2. HUD tổng hợp (`calculateMacroEconomy`)
 * 3. Quyết toán cuối tháng (`runEndOfMonthSettlement`)
 */
export function computeTileEconomics(
  grid: TileData[][],
  tile: TileData,
  policies: MacroPolicies,
  pci: number,
  supplyChainIndex: number,
  laborSupply: LaborTierCounts,
  activeConcertMonths = 0,
  difficulty: DifficultyLevel = 'hard'
): TileEconomicsResult {
  const built = isBuiltStructure(tile.type);
  const isComplete = tile.constructionRemainingDays === 0;
  const connectedToRoad = hasNeighborOfType(grid, tile.x, tile.z, [
    'road_alley',
    'road_urban',
    'road_ring',
    'road_highway',
  ]);
  const spec = BUILDING_SPECS[tile.type] ?? BUILDING_SPECS.empty_land;
  const infraStatus = evaluatePublicInfraAndAdminStatus(grid);

  const effectiveReq = getEffectiveRequiredWorkers(tile.requiredWorkers);
  const clampedAssignedU = Math.max(
    0,
    Math.min(effectiveReq.unskilled, tile.assignedWorkers.unskilled)
  );
  const clampedAssignedS = Math.max(
    0,
    Math.min(effectiveReq.skilled, tile.assignedWorkers.skilled)
  );
  const clampedAssignedE = Math.max(
    0,
    Math.min(effectiveReq.educated, tile.assignedWorkers.educated)
  );

  const reqWorkersTotal =
    effectiveReq.unskilled + effectiveReq.skilled + effectiveReq.educated;
  const assignedWorkersTotal =
    clampedAssignedU + clampedAssignedS + clampedAssignedE;

  const staffingRatio =
    reqWorkersTotal > 0
      ? Math.min(1, assignedWorkersTotal / reqWorkersTotal)
      : isComplete
      ? 1
      : 0;

  const localSupplyIndex = isEconomicCitModule(tile.type)
    ? calculateLocalSupplyIndex(grid, tile.x, tile.z, tile.type)
    : 100;
  tile.localSupplyIndex = localSupplyIndex;

  const supplyFactor = tile.isFlooded ? 0.25 : supplyChainIndex / 100;
  const roadBonus = connectedToRoad ? 1.15 : 0.75;

  const brainDrainActive = policies.pitEducated > 25;
  const brainDrainFactor = brainDrainActive
    ? Math.max(0.4, 1 - (policies.pitEducated - 25) * 0.05)
    : 1.0;

  const privateSuitability = calculatePrivateServiceIncomeSuitability(
    tile.type,
    laborSupply.unskilled,
    laborSupply.skilled,
    laborSupply.educated
  );

  const fdiPciFactor =
    tile.type === 'ind_fdi'
      ? (0.6 + (pci / 100) * 0.85) * (brainDrainActive ? 0.65 : 1.0)
      : 1.0;

  const concertMultiplier =
    tile.type === 'showbiz_stadium' && activeConcertMonths > 0 ? 2.5 : 1.0;

  // Quá tải Điện/Nước (utilityLoadPercent > 100%): giảm 35% sản lượng của các công trình kinh tế/thương mại (agr_farm, ind_*, com_*)
  const isEconomicOrCommercialTile =
    tile.type === 'agr_farm' ||
    tile.type === 'ind_food' ||
    tile.type === 'ind_factory' ||
    tile.type === 'ind_fdi' ||
    tile.type === 'com_street' ||
    tile.type === 'com_market' ||
    tile.type === 'com_mall' ||
    tile.type === 'com_office';
  const utilityOverloadOutputMultiplier = isEconomicOrCommercialTile
    ? infraStatus.utilityOverloadOutputMultiplier
    : 1.0;
  const taxCollectionMultiplier = infraStatus.taxCollectionMultiplier;

  const agroClusters = computeAgroClusterPools(grid);

  // MDP02-ECON: Aura +5% thuế CIT từ Cao ốc Văn phòng Tài chính (tối đa +15%) cho các ô thương mại bán kính 3 ô
  let officeCitAuraMultiplier = 1.0;
  if (
    tile.type === 'com_street' ||
    tile.type === 'com_market' ||
    tile.type === 'com_mall' ||
    tile.type === 'com_office'
  ) {
    let nearbyOffices = 0;
    for (
      let rz = Math.max(0, tile.z - 3);
      rz <= Math.min(grid.length - 1, tile.z + 3);
      rz++
    ) {
      for (
        let rx = Math.max(0, tile.x - 3);
        rx <= Math.min((grid[rz]?.length ?? 0) - 1, tile.x + 3);
        rx++
      ) {
        if (rx === tile.x && rz === tile.z) continue;
        const nb = grid[rz][rx];
        if (
          nb &&
          nb.type === 'com_office' &&
          nb.constructionRemainingDays === 0 &&
          !nb.isFlooded
        ) {
          nearbyOffices++;
        }
      }
    }
    officeCitAuraMultiplier = 1 + Math.min(0.15, nearbyOffices * 0.05);
  }

  const trainingBoost = getActiveTrainingFacilityBoost(grid);

  let citRate = 0;
  let extraMultiplier = 1.0;

  if (tile.type === 'agr_farm') {
    citRate = policies.citAgri;
    // IE02: Nông trường / Trang trại Thủy sản nâng cấp tăng +70% sản lượng cơ bản
    extraMultiplier = tile.isUpgraded ? 1.7 : 1.0;
  } else if (tile.type === 'ind_food') {
    citRate = policies.citIndustry;
    // Nhận bonus sản lượng +25% từ agr_farm trong bán kính cung ứng (5 ô đơn lẻ / 6 ô cụm liên kết)
    const hasAgriBonus = hasActiveAgriFarmInRadius(
      grid,
      tile.x,
      tile.z,
      5,
      agroClusters.farmRadiusMap
    );
    extraMultiplier =
      (hasAgriBonus ? 1.25 : 0.9) *
      (0.85 + (localSupplyIndex / 100) * 0.15);
  } else if (tile.type === 'ind_factory') {
    citRate = policies.citIndustry;
    extraMultiplier = trainingBoost.multiplier;
  } else if (
    tile.type === 'com_market' ||
    tile.type === 'com_street' ||
    tile.type === 'com_mall'
  ) {
    citRate = policies.citMarket;
    extraMultiplier = officeCitAuraMultiplier;
  } else if (tile.type === 'com_office') {
    citRate = policies.citMarket;
    // Văn phòng Tài chính sinh CIT/PIT lớn khi PCI >= 65
    const officePciFactor =
      pci >= 65 ? 1.25 + (pci - 65) * 0.015 : 0.65;
    extraMultiplier =
      officePciFactor *
      officeCitAuraMultiplier *
      (brainDrainActive ? 0.7 : 1.0) *
      (0.85 + (localSupplyIndex / 100) * 0.15);
  } else if (tile.type === 'infra_train_station') {
    citRate = policies.citMarket;
  } else if (tile.type === 'priv_hospital' || tile.type === 'priv_school') {
    // Ưu đãi thuế Xã hội hóa Y tế & Giáo dục: bằng 50% thuế Thương mại, tối đa 10% (tối thiểu 5%)
    const eduMedCitRate = Math.min(
      10,
      Math.max(5, Math.round(policies.citMarket * 0.5))
    );
    citRate = eduMedCitRate;
    extraMultiplier = privateSuitability.multiplier;
  } else if (tile.type === 'ind_fdi') {
    citRate = policies.citFdi;
    extraMultiplier = fdiPciFactor * trainingBoost.multiplier;
  } else if (tile.type === 'showbiz_stadium') {
    citRate = policies.citShowbiz;
    extraMultiplier = concertMultiplier;
  }

  // Đường cong Laffer: khi citRate > 18% (citMarket, citIndustry, citAgri, citShowbiz), doanh nghiệp thu hẹp sản lượng
  const isLafferAffectedType =
    tile.type === 'agr_farm' ||
    tile.type === 'ind_food' ||
    tile.type === 'ind_factory' ||
    tile.type === 'com_market' ||
    tile.type === 'com_street' ||
    tile.type === 'com_mall' ||
    tile.type === 'com_office' ||
    tile.type === 'showbiz_stadium';
  const lafferMultiplier =
    isLafferAffectedType && citRate > 18
      ? Math.max(0.45, 1 - (citRate - 18) * 0.035)
      : 1.0;

  let grossOutputBillion = 0;
  let citRevenueBillion = 0;

  if (built && isComplete && spec.baseGrossOutputBillion > 0) {
    grossOutputBillion = Number(
      (
        spec.baseGrossOutputBillion *
        staffingRatio *
        supplyFactor *
        roadBonus *
        extraMultiplier *
        utilityOverloadOutputMultiplier *
        lafferMultiplier
      ).toFixed(3)
    );
    citRevenueBillion = Number(
      (((grossOutputBillion * citRate) / 100) * taxCollectionMultiplier).toFixed(3)
    );
  }

  let pitRevenueBillion = 0;
  if (built && isComplete && isResidentialTile(tile.type)) {
    const effEdu = Math.round(tile.occupantsByTier.educated * brainDrainFactor);
    pitRevenueBillion = Number(
      (
        (tile.occupantsByTier.unskilled * 0.012 * (policies.pitLow / 100) +
          tile.occupantsByTier.skilled * 0.028 * (policies.pitMid / 100) +
          effEdu * 0.065 * (policies.pitEducated / 100)) *
        taxCollectionMultiplier
      ).toFixed(3)
    );
  } else if (built && isComplete && tile.type === 'com_office') {
    // Văn phòng Tài chính tạo thêm nguồn thu PIT chuyên gia tài chính cao cấp khi PCI >= 65
    const officePitBoost = pci >= 65 ? 1.35 : 0.75;
    pitRevenueBillion = Number(
      (
        (clampedAssignedS * 0.035 * (policies.pitMid / 100) +
          clampedAssignedE * 0.085 * (policies.pitEducated / 100)) *
        officePitBoost *
        taxCollectionMultiplier
      ).toFixed(3)
    );
  } else if (built && isComplete && tile.type === 'national_university') {
    const isPrivate = tile.universityOwnershipMode === 'private';
    const enrolledU = tile.universityEnrolledStudents?.unskilled ?? 0;
    const enrolledS = tile.universityEnrolledStudents?.skilled ?? 0;
    const enrolledE = tile.universityEnrolledStudents?.educated ?? 0;
    const totalEnrolled = enrolledU + enrolledS + enrolledE;

    if (isPrivate) {
      // Chế độ Tư nhân: Học phí cố định 2.5x, sinh thuế CIT và PIT cực cao so với trường Công lập
      const privateTuitionPerStudent = 0.005;
      grossOutputBillion = Number((totalEnrolled * privateTuitionPerStudent * 2.5).toFixed(3));
      citRevenueBillion = Number(
        (grossOutputBillion * (Math.max(20, policies.citMarket) / 100) * taxCollectionMultiplier).toFixed(3)
      );
      if (citRevenueBillion < 0.6 && totalEnrolled > 0) {
        citRevenueBillion = Number((totalEnrolled * 0.0035 * taxCollectionMultiplier).toFixed(3));
      }
      const privateStaffPit =
        (clampedAssignedS * 0.038 * (policies.pitMid / 100) +
          clampedAssignedE * 0.09 * (policies.pitEducated / 100)) *
        taxCollectionMultiplier;
      pitRevenueBillion = Number(privateStaffPit.toFixed(3));
    } else {
      // Chế độ Công lập: Học phí 0.5x - 2.0x, Doanh thu học phí đóng trực tiếp thành thuế CIT.
      // PIT chỉ thu từ biên chế nhân sự vận hành trường, KHÔNG thu PIT từ sinh viên.
      const publicTuitionMult = tile.universityTuitionMultiplier ?? 1.0;
      const basePublicTuition = 0.0025;
      const tuitionRevenue = totalEnrolled * basePublicTuition * publicTuitionMult;
      grossOutputBillion = Number(tuitionRevenue.toFixed(3));
      citRevenueBillion = Number((tuitionRevenue * taxCollectionMultiplier).toFixed(3));

      const publicStaffPit =
        (clampedAssignedS * 0.028 * (policies.pitMid / 100) +
          clampedAssignedE * 0.065 * (policies.pitEducated / 100)) *
        taxCollectionMultiplier;
      pitRevenueBillion = Number(publicStaffPit.toFixed(3));
    }
  }

  const diffUpkeepMult = getDifficultySpec(difficulty).upkeepMultiplier;
  // MDP-01: Phí duy trì cống thoát nước là 5 Triệu VNĐ/tháng (0.005 Tỷ), giữ nguyên trước và sau nâng cấp Cấp 2
  const hasBuiltinDrainageOnly =
    tile.type === 'road_highway' ||
    tile.type === 'road_ring' ||
    tile.type === 'ind_fdi';
  const culvertUpkeep =
    tile.hasDrainage && !hasBuiltinDrainageOnly ? DRAINAGE_MONTHLY_UPKEEP : 0;
  const upgradeMaintMult =
    tile.isUpgraded && tile.type === 'agr_farm'
      ? 1.7
      : tile.isUpgraded && tile.type === 'util_power_water'
      ? 1.5
      : 1.0;
  const flagBoulevardUpkeep =
    tile.type === 'road_urban' && tile.isFlagBoulevard && isComplete
      ? FLAG_BOULEVARD_GREENERY_UPKEEP_BILLION
      : 0;

  let baseMaintenance = spec.maintenanceBillion;
  if (built && isComplete && tile.type === 'national_university') {
    if (tile.universityOwnershipMode === 'private') {
      baseMaintenance = 0;
    } else if (tile.universitySubsidizedByResearch) {
      baseMaintenance = 0;
    } else {
      const landVal = tile.landValue ?? 0;
      baseMaintenance = 4.5 * (1 + 0.05 * (pci / 100)) + 0.1 * landVal;
    }
  }

  const maintenanceCostBillion = Number(
    (
      ((built && isComplete
        ? baseMaintenance * upgradeMaintMult + flagBoulevardUpkeep
        : 0) +
        culvertUpkeep) *
      diffUpkeepMult
    ).toFixed(4)
  );

  const isSpontaneous = Boolean(
    tile.isSpontaneous || tile.ownershipType === 'spontaneous'
  );
  const spontaneousSurchargeRatePercent = isSpontaneous
    ? SPONTANEOUS_SURCHARGE_TAX_PERCENT
    : 0;
  const spontaneousSurchargeBillion =
    built && isComplete && isSpontaneous
      ? Number(
          (
            (citRevenueBillion + pitRevenueBillion) *
            SPONTANEOUS_SURCHARGE_TAX_RATE
          ).toFixed(3)
        )
      : 0;

  const netIncomeBillion = Number(
    (
      citRevenueBillion +
      pitRevenueBillion +
      spontaneousSurchargeBillion -
      maintenanceCostBillion
    ).toFixed(4)
  );

  return {
    built,
    isComplete,
    connectedToRoad,
    reqWorkersTotal,
    assignedWorkersTotal,
    staffingRatio,
    supplyFactor,
    localSupplyIndex,
    roadBonus,
    citRate,
    fdiPciFactor,
    concertMultiplier,
    privateSuitabilityMultiplier: privateSuitability.multiplier,
    privateSuitabilityPercent: privateSuitability.suitabilityPercent,
    extraMultiplier,
    utilityOverloadOutputMultiplier,
    taxCollectionMultiplier,
    grossOutputBillion,
    citRevenueBillion,
    pitRevenueBillion,
    isSpontaneous,
    spontaneousSurchargeBillion,
    spontaneousSurchargeRatePercent,
    maintenanceCostBillion,
    netIncomeBillion,
  };
}

export function getTileDetailedReport(
  grid: TileData[][],
  tile: TileData,
  policies: MacroPolicies,
  metrics: MacroMetrics,
  currentMonth = 1,
  currentYear = 2026,
  activeConcertMonths = 0,
  difficulty: DifficultyLevel = 'hard'
): TileDetailedReport {
  const title = TILE_LABELS[tile.type];
  const isUnderConstruction = tile.constructionRemainingDays > 0;
  const spec = BUILDING_SPECS[tile.type] ?? BUILDING_SPECS.empty_land;

  const econ = computeTileEconomics(
    grid,
    tile,
    policies,
    metrics.pci,
    metrics.supplyChainIndex,
    {
      unskilled: metrics.labor.unskilled,
      skilled: metrics.labor.skilled,
      educated: metrics.labor.educated,
    },
    activeConcertMonths,
    difficulty
  );

  const effectiveReq = getEffectiveRequiredWorkers(tile.requiredWorkers);
  const clampedAssigned: LaborTierCounts = {
    unskilled: Math.max(0, Math.min(effectiveReq.unskilled, tile.assignedWorkers.unskilled)),
    skilled: Math.max(0, Math.min(effectiveReq.skilled, tile.assignedWorkers.skilled)),
    educated: Math.max(0, Math.min(effectiveReq.educated, tile.assignedWorkers.educated)),
  };

  const reqTotal = econ.reqWorkersTotal;
  const assignedTotal = econ.assignedWorkersTotal;
  const staffingRatio = econ.staffingRatio;
  const connectedToRoad = econ.connectedToRoad;
  const supplyFactor = econ.supplyFactor;
  const roadBonus = econ.roadBonus;

  let missingWorkersWarning: string | null = null;
  if (isUnderConstruction) {
    missingWorkersWarning = `Đang thi công xây dựng: Còn ${tile.constructionRemainingDays}/${tile.constructionTotalDays} ngày để hoàn thiện.`;
  } else if (reqTotal > 0 && assignedTotal < reqTotal) {
    const missingEdu = Math.max(0, effectiveReq.educated - clampedAssigned.educated);
    const missingSkilled = Math.max(0, effectiveReq.skilled - clampedAssigned.skilled);
    const missingUnskilled = Math.max(0, effectiveReq.unskilled - clampedAssigned.unskilled);

    if (
      (tile.type === 'pub_edu_med' ||
        tile.type === 'pub_hospital' ||
        tile.type === 'priv_hospital') &&
      missingEdu > 0
    ) {
      missingWorkersWarning = `Thiếu ${missingEdu} Bác sĩ chuyên khoa có bằng cấp! Hãy xây Chung Cư Cao Cấp hoặc Chung Cư Mini để thu hút đội ngũ y bác sĩ.`;
    } else if (
      (tile.type === 'pub_school' || tile.type === 'priv_school') &&
      missingEdu > 0
    ) {
      missingWorkersWarning = `Thiếu ${missingEdu} Giáo viên / Giảng viên có bằng cấp! Hãy xây Chung Cư Cao Cấp hoặc Chung Cư Mini để thu hút nhân lực sư phạm.`;
    } else if (missingEdu > 0) {
      missingWorkersWarning = `Thiếu ${missingEdu} Kỹ sư / Chuyên gia có bằng cấp (Cần xây Chung Cư Cao Cấp).`;
    } else if (missingSkilled > 0) {
      missingWorkersWarning = `Thiếu ${missingSkilled} Lao động trung cấp (Cần xây Chung Cư Mini / Cao Cấp).`;
    } else if (missingUnskilled > 0) {
      missingWorkersWarning = `Thiếu ${missingUnskilled} Lao động phổ thông (Cần xây Nhà Ống Phố Cổ [F2 · 1]).`;
    }
  }

  let categoryLabel = 'Địa hình tự nhiên';
  let unskilledCount = 0;
  let skilledCount = 0;
  let educatedCount = 0;
  let dominantLaborLabel = 'Chưa có người ở / làm việc';
  let corporateTaxKey: keyof MacroPolicies | null = null;
  let corporateTaxLabel = 'Không áp thuế TNDN';
  let corporateTaxRate = econ.citRate;

  if (isResidentialTile(tile.type)) {
    unskilledCount = tile.occupantsByTier.unskilled;
    skilledCount = tile.occupantsByTier.skilled;
    educatedCount = tile.occupantsByTier.educated;

    if (tile.type === 'res_low') {
      categoryLabel = 'Nhà Ống Phố Cổ (Sức chứa 15 người)';
      dominantLaborLabel =
        'Phân tầng Thấp (100% Phổ thông · 15 PT · 0 TC · 0 BC)';
    } else if (tile.type === 'res_mid') {
      categoryLabel = 'Chung Cư Mini (Sức chứa 120 người)';
      dominantLaborLabel =
        'Phân tầng Trung cấp (40% PT · 50% TC · 10% BC -> 48 PT · 60 TC · 12 BC)';
    } else {
      categoryLabel = 'CC Cao Cấp (Sức chứa 200 người · Thu nhập Cao)';
      dominantLaborLabel =
        'Cấm Lao động phổ thông (0% PT · 45% TC · 55% BC -> 0 PT · 90 TC · 110 BC)';
    }
  } else if (isWorkplaceTile(tile.type)) {
    unskilledCount = clampedAssigned.unskilled;
    skilledCount = clampedAssigned.skilled;
    educatedCount = clampedAssigned.educated;

    switch (tile.type) {
      case 'com_market':
      case 'com_street':
        categoryLabel = 'Thương Mại & Tiểu Thương Bản Địa';
        dominantLaborLabel = 'Cần Lao động phổ thông & tiểu thương sạp chợ';
        corporateTaxKey = 'citMarket';
        corporateTaxLabel = 'Thuế TNDN Chợ & Bán lẻ';
        corporateTaxRate = policies.citMarket;
        break;
      case 'com_mall':
        categoryLabel = 'Thương Mại Dịch Vụ Hiện Đại';
        dominantLaborLabel = 'Cần Nhân viên dịch vụ trung cấp & Quản lý bán lẻ';
        corporateTaxKey = 'citMarket';
        corporateTaxLabel = 'Thuế TNDN Thương mại & Siêu thị';
        corporateTaxRate = policies.citMarket;
        break;
      case 'com_office':
        categoryLabel = 'Văn Phòng Tài Chính & Ngân Hàng';
        dominantLaborLabel =
          'Cần Chuyên gia tài chính có bằng cấp · Đột phá CIT/PIT khi PCI ≥ 65';
        corporateTaxKey = 'citMarket';
        corporateTaxLabel = 'Thuế TNDN Dịch vụ Tài chính (CIT)';
        corporateTaxRate = policies.citMarket;
        break;
      case 'agr_farm':
        categoryLabel = tile.isUpgraded
          ? tile.elevation === -1
            ? 'Trang Trại Thủy Sản [Đã nâng cấp] (Nuôi 306 dân · +70% sản lượng)'
            : 'Nông Trường Tập Trung [Đã nâng cấp] (Nuôi 306 dân · +70% sản lượng)'
          : 'Nông Lâm & Thủy Hải Sản (Nuôi 180 dân/trại)';
        dominantLaborLabel = tile.isUpgraded
          ? 'Quy mô Nông trường / Thủy sản nâng cấp (+70% sản lượng & nhân lực)'
          : 'Cần Nông dân & Lao động phổ thông';
        corporateTaxKey = 'citAgri';
        corporateTaxLabel = 'Thuế TNDN Nông lâm thủy sản';
        corporateTaxRate = policies.citAgri;
        break;
      case 'ind_food':
        categoryLabel = 'Xưởng Chế Biến Thực Phẩm Sạch';
        dominantLaborLabel =
          'Cần Công nhân chế biến · +25% sản lượng khi gần Nông Trại [9]';
        corporateTaxKey = 'citIndustry';
        corporateTaxLabel = 'Thuế TNDN Chế biến thực phẩm';
        corporateTaxRate = policies.citIndustry;
        break;
      case 'ind_factory':
        categoryLabel = 'Công Nghiệp Sản Xuất Nặng (Ô nhiễm bán kính 2 ô)';
        dominantLaborLabel = 'Cần Công nhân nhà máy & Kỹ thuật viên trung cấp';
        corporateTaxKey = 'citIndustry';
        corporateTaxLabel = 'Thuế TNDN Công nghiệp sản xuất';
        corporateTaxRate = policies.citIndustry;
        break;
      case 'ind_fdi':
        categoryLabel = 'Tổ Hợp Công Nghệ Cao FDI';
        dominantLaborLabel = 'Cần Kỹ sư bán dẫn có bằng cấp & Kỹ thuật viên';
        corporateTaxKey = 'citFdi';
        corporateTaxLabel = 'Thuế TNDN FDI Công nghệ cao (Trọng số 30% PCI)';
        corporateTaxRate = policies.citFdi;
        break;
      case 'showbiz_stadium':
        categoryLabel = 'Ngành Giải Trí & Sự Kiện Showbiz';
        dominantLaborLabel = 'Cần Nhân sự Showbiz, truyền thông & nghệ sĩ';
        corporateTaxKey = 'citShowbiz';
        corporateTaxLabel = 'Thuế Sự kiện & Doanh nghiệp Giải trí';
        corporateTaxRate = policies.citShowbiz;
        break;
      case 'pub_edu_med':
        categoryLabel = 'Y Tế & Giáo Dục Công Lập';
        dominantLaborLabel =
          'Yêu cầu Bác sĩ, Giảng viên có bằng cấp, Điều dưỡng & Lao công';
        break;
      case 'pub_hospital':
        categoryLabel = 'Nhóm Y Tế · Khối Công Lập (Ngân sách nhà nước bù lỗ)';
        dominantLaborLabel =
          'Yêu cầu Bác sĩ công lập, Điều dưỡng & Hộ lý · Tối đa hóa An sinh xã hội';
        break;
      case 'priv_hospital': {
        const eduMedCitRate = Math.min(
          10,
          Math.max(5, Math.round(policies.citMarket * 0.5))
        );
        categoryLabel = 'Nhóm Y Tế · Khối Tư Nhân (Doanh nghiệp Y tế Tự chủ)';
        dominantLaborLabel =
          'Thu viện phí thương mại & đóng thuế CIT ưu đãi XHH · Đòi hỏi cư dân có thu nhập tương xứng';
        corporateTaxKey = 'citMarket';
        corporateTaxLabel = 'Thuế TNDN Xã hội hóa (50% Thương mại, tối đa 10%)';
        corporateTaxRate = eduMedCitRate;
        break;
      }
      case 'pub_school':
        categoryLabel = 'Nhóm Giáo Dục · Khối Công Lập (Ngân sách vận hành)';
        dominantLaborLabel =
          'Yêu cầu Giáo viên biên chế & Nhân viên trường học · Tăng mạnh Hạnh phúc';
        break;
      case 'priv_school': {
        const eduMedCitRate = Math.min(
          10,
          Math.max(5, Math.round(policies.citMarket * 0.5))
        );
        categoryLabel = 'Nhóm Giáo Dục · Khối Tư Nhân (Trường Quốc tế / Tư thục)';
        dominantLaborLabel =
          'Học phí cao, tự chủ tài chính & đóng thuế CIT ưu đãi XHH · Đòi hỏi cư dân thu nhập cao';
        corporateTaxKey = 'citMarket';
        corporateTaxLabel = 'Thuế TNDN Xã hội hóa (50% Thương mại, tối đa 10%)';
        corporateTaxRate = eduMedCitRate;
        break;
      }
      case 'research_institute':
        categoryLabel = 'Nhóm Nghiên Cứu · Viện Nghiên Cứu Công Lập';
        dominantLaborLabel =
          'Cần 150 Bằng cấp & 30 Trung cấp · 0 Phổ thông · Trao đổi sinh viên & Tài trợ 100% Upkeep ĐHQG';
        break;
      case 'national_university':
        categoryLabel =
          tile.universityOwnershipMode === 'private'
            ? 'Nhóm Đào Tạo · Đại Học Quốc Gia (Tư Nhân)'
            : 'Nhóm Đào Tạo · Đại Học Quốc Gia (Công Lập)';
        dominantLaborLabel =
          tile.universityOwnershipMode === 'private'
            ? 'Cần 150 Bằng cấp & 70 Trung cấp · Sức chứa 350 SV · Học phí 2.5x · 0 Upkeep'
            : 'Cần 150 Bằng cấp & 70 Trung cấp · Sức chứa 1.000 SV · +8 An Sinh, +0.2% PCI';
        corporateTaxKey = null;
        corporateTaxLabel = tile.universityOwnershipMode === 'private' ? 'Thuế TNDN Đại học Tư nhân' : 'Thuế TNDN từ Học phí Đại học';
        corporateTaxRate = tile.universityOwnershipMode === 'private' ? Math.max(20, policies.citMarket) : 100;
        break;
      default:
        categoryLabel = 'Hạ Tầng Công Cộng & An Sinh';
        dominantLaborLabel = 'Cán bộ hành chính, kỹ sư điện nước & chiến sĩ PCCC';
        break;
    }
  } else if (isRoadTile(tile.type)) {
    const junctionType = getLocalRoadJunctionType(grid, tile.x, tile.z);
    categoryLabel =
      tile.type === 'road_ring'
        ? 'Hạ Tầng Đại Lộ Vành Đai (Không đấu nối Đường Hẻm)'
        : 'Hạ Tầng Giao Thông Đường Bộ';
    dominantLaborLabel = `Kết nối tự động: ${
      junctionType === 'crossroad'
        ? 'Ngã Tư (Cross-Intersection)'
        : junctionType === 't_junction'
        ? 'Ngã Ba Chữ T (T-Junction)'
        : junctionType === 'corner'
        ? 'Góc Cua Chữ L'
        : 'Đoạn Đường Thẳng'
    }`;
  }

  const totalStaffOrPop = unskilledCount + skilledCount + educatedCount;
  const sectorOwnership: 'public' | 'private' | undefined =
    tile.type === 'national_university'
      ? tile.universityOwnershipMode === 'private'
        ? 'private'
        : 'public'
      : isPublicServiceModule(tile.type)
      ? 'public'
      : isPrivateServiceModule(tile.type)
      ? 'private'
      : undefined;

  const infraStatus = evaluatePublicInfraAndAdminStatus(grid);
  const isPublicUtilityOrService =
    tile.type === 'util_power_water' ||
    tile.type === 'pub_admin' ||
    tile.type === 'pub_hospital' ||
    tile.type === 'pub_school' ||
    tile.type === 'pub_security' ||
    tile.type === 'pub_edu_med';

  let publicServiceBadgeLabel: string | undefined;
  let publicServiceSummaryLabel: string | undefined;
  let publicServiceDetailLabel: string | undefined;

  if (tile.type === 'util_power_water') {
    publicServiceBadgeLabel = `Tải ${infraStatus.utilityLoadPercent}%`;
    publicServiceSummaryLabel = `Phục vụ: ${infraStatus.utilityDemandBuildings}/${infraStatus.utilityCapacityBuildings} công trình · Tải ${infraStatus.utilityLoadPercent}%`;
    publicServiceDetailLabel = `Công suất dân cư: ${infraStatus.utilityDemandPop}/${infraStatus.utilityCapacityPop} dân (${infraStatus.utilityActiveStations} trạm · ${infraStatus.utilityUpgradedStations} Nhà máy 1.000 hộ)`;
    if (!missingWorkersWarning && !isUnderConstruction && infraStatus.isUtilityOverloaded) {
      missingWorkersWarning = `Cảnh báo Quá tải Điện/Nước (${infraStatus.utilityLoadPercent}%): Đang giảm 35% sản lượng Nông nghiệp/Công nghiệp/Thương mại và -8 Hạnh phúc. Hãy nâng cấp Nhà máy Điện Nước (1.000 hộ) hoặc xây thêm trạm mới!`;
    }
  } else if (tile.type === 'pub_admin') {
    publicServiceBadgeLabel = infraStatus.hasActivePublicAdmin
      ? 'Thu thuế 100%'
      : 'Thu thuế 88%';
    publicServiceSummaryLabel = infraStatus.hasActivePublicAdmin
      ? 'Hiệu lực thu thuế: 100% (Chống thất thoát)'
      : 'Hiệu lực thu thuế: 88% (Thất thoát hành chính 12%)';
    publicServiceDetailLabel = infraStatus.hasActivePublicAdmin
      ? 'Đủ nhân sự vận hành · Xóa bỏ 12% thất thoát thuế CIT & PIT toàn đô thị'
      : 'Chưa đủ nhân sự vận hành · Ngân sách đang chịu 12% thất thoát hành chính trên tổng CIT/PIT';
  } else if (
    tile.type === 'pub_hospital' ||
    tile.type === 'pub_school' ||
    tile.type === 'pub_security' ||
    tile.type === 'pub_edu_med' ||
    tile.type === 'research_institute' ||
    tile.type === 'national_university'
  ) {
    const serviceCapPct = isUnderConstruction
      ? 0
      : Math.min(100, Math.round(staffingRatio * (connectedToRoad ? 100 : 65)));
    publicServiceBadgeLabel = `Phục vụ ${serviceCapPct}%`;
    publicServiceSummaryLabel = `Công suất phục vụ: ${serviceCapPct}% · Nhân sự ${assignedTotal}/${reqTotal}`;
    publicServiceDetailLabel =
      tile.type === 'pub_security'
        ? 'Bảo đảm an ninh trật tự & tiếp cận PCCC khu vực'
        : 'Cung cấp dịch vụ công ích thiết yếu cho cư dân đô thị';
  }

  if (
    !missingWorkersWarning &&
    !isUnderConstruction &&
    isPrivateServiceModule(tile.type) &&
    econ.privateSuitabilityPercent < 65
  ) {
    missingWorkersWarning = `Cảnh báo Sức mua: Thu nhập bình quân cư dân hiện tại mới đáp ứng ${econ.privateSuitabilityPercent}% mức viện phí/học phí của ${TILE_LABELS[tile.type]}. Hãy quy hoạch thêm Chung Cư Mini [5] hoặc Chung Cư Cao Cấp [6]!`;
  }

  const grossOutputBillion = econ.grossOutputBillion;
  const corporateTaxRevenue = econ.citRevenueBillion;

  const potentialMaxGross =
    spec.baseGrossOutputBillion *
    1.15 *
    econ.extraMultiplier *
    econ.utilityOverloadOutputMultiplier;
  const potentialMaxCitRevenue = Number(
    (
      ((potentialMaxGross * corporateTaxRate) / 100) *
      econ.taxCollectionMultiplier
    ).toFixed(3)
  );

  const economicEfficiencyPercent =
    tile.type === 'national_university' && !isUnderConstruction
      ? Math.min(
          100,
          Math.round(
            (((tile.universityEnrolledStudents?.unskilled ?? 0) +
              (tile.universityEnrolledStudents?.skilled ?? 0) +
              (tile.universityEnrolledStudents?.educated ?? 0)) /
              (tile.universityOwnershipMode === 'private' ? 350 : 1000)) *
              100
          )
        )
      : spec.baseGrossOutputBillion <= 0 || isUnderConstruction
      ? 0
      : Math.min(
          100,
          Math.round(
            staffingRatio *
              supplyFactor *
              (connectedToRoad ? 1.0 : 0.65) *
              econ.utilityOverloadOutputMultiplier *
              100
          )
        );

  const pitTaxRevenue = econ.pitRevenueBillion;
  const maintenanceCost = econ.maintenanceCostBillion;
  const netIncome = econ.netIncomeBillion;
  const netEconomicContribution = econ.netIncomeBillion;

  // Xây dựng bảng chi tiết doanh thu Thuế TNDN (CIT) theo từng tháng (Lịch sử + Dự báo theo mùa)
  const monthlyCitBreakdown: MonthlyCitEntry[] = [];
  if (tile.citHistory && tile.citHistory.length > 0) {
    monthlyCitBreakdown.push(...tile.citHistory.slice(-3));
  }

  const evalStaffRatio = staffingRatio > 0 ? staffingRatio : 1.0;
  const seasonalForecasts: {
    monthLabel: string;
    seasonLabel: string;
    seasonSupply: number;
    staffRatioUsed: number;
  }[] = [
    {
      monthLabel: `T${currentMonth}/${currentYear}`,
      seasonLabel: isUnderConstruction
        ? 'Đang xây'
        : tile.isFlooded
        ? 'Ngập lụt'
        : 'Hiện tại',
      seasonSupply: isUnderConstruction ? 0 : supplyFactor,
      staffRatioUsed: isUnderConstruction ? 0 : staffingRatio,
    },
    {
      monthLabel: 'T+1 (Mùa Khô)',
      seasonLabel: 'Mùa Khô',
      seasonSupply: metrics.supplyChainIndex / 100,
      staffRatioUsed: evalStaffRatio,
    },
    {
      monthLabel: 'T+2 (Mưa Bão)',
      seasonLabel: 'Mùa Mưa Bão',
      seasonSupply:
        !tile.hasDrainage && tile.elevation === 0
          ? 0.25
          : (metrics.supplyChainIndex / 100) * 0.92,
      staffRatioUsed: evalStaffRatio,
    },
    {
      monthLabel: 'T+3 (Triều Cường)',
      seasonLabel: 'Đỉnh Triều Cường',
      seasonSupply:
        !tile.hasDrainage && tile.elevation <= 1
          ? 0.25
          : (metrics.supplyChainIndex / 100) * 0.88,
      staffRatioUsed: evalStaffRatio,
    },
  ];

  for (const fc of seasonalForecasts) {
    const mGross = Number(
      (
        spec.baseGrossOutputBillion *
        fc.staffRatioUsed *
        fc.seasonSupply *
        roadBonus *
        econ.extraMultiplier *
        econ.utilityOverloadOutputMultiplier
      ).toFixed(3)
    );
    const mCit = Number(
      (((mGross * corporateTaxRate) / 100) * econ.taxCollectionMultiplier).toFixed(3)
    );
    const mEff =
      spec.baseGrossOutputBillion <= 0
        ? 0
        : Math.min(
            100,
            Math.round(
              fc.staffRatioUsed *
                fc.seasonSupply *
                (connectedToRoad ? 1.0 : 0.65) *
                econ.utilityOverloadOutputMultiplier *
                100
            )
          );
    monthlyCitBreakdown.push({
      monthLabel: fc.monthLabel,
      seasonLabel: fc.seasonLabel,
      grossOutputBillion: mGross,
      citRate: corporateTaxRate,
      citRevenueBillion: mCit,
      efficiencyPercent: mEff,
      isHistorical: false,
    });
  }

  const instanceId =
    tile.instanceId ??
    (isBuiltStructure(tile.type)
      ? `BLD-${String(tile.z * GRID_SIZE + tile.x + 1).padStart(4, '0')}`
      : `LOT-${tile.x + 1}-${tile.z + 1}`);
  const customName =
    tile.customName ?? `${TILE_LABELS[tile.type]} (${tile.x + 1},${tile.z + 1})`;
  const displayName = tile.displayName ?? customName;

  return {
    instanceId,
    customName,
    displayName,
    isCustomRenamed: Boolean(tile.isCustomRenamed),
    isFlagBoulevard: Boolean(tile.isFlagBoulevard),
    title,
    categoryLabel,
    connectedToRoad,
    isUnderConstruction,
    constructionRemainingDays: tile.constructionRemainingDays,
    constructionTotalDays: tile.constructionTotalDays,
    maxCapacity: tile.maxCapacity,
    currentOccupants: tile.currentOccupants,
    minimumWealthLevel: tile.minimumWealthLevel,
    requiredWorkersTotal: reqTotal,
    assignedWorkersTotal: assignedTotal,
    requiredWorkers: effectiveReq,
    assignedWorkers: clampedAssigned,
    staffingRatio,
    missingWorkersWarning,
    totalStaffOrPop,
    unskilledCount,
    skilledCount,
    educatedCount,
    dominantLaborLabel,
    corporateTaxKey,
    corporateTaxLabel,
    corporateTaxRate,
    revenue: grossOutputBillion,
    grossOutputBillion,
    taxCIT: corporateTaxRevenue,
    corporateTaxRevenue,
    potentialMaxCitRevenue,
    economicEfficiencyPercent,
    taxPIT: pitTaxRevenue,
    pitTaxRevenue,
    isSpontaneous: econ.isSpontaneous,
    spontaneousSurchargeTax: econ.spontaneousSurchargeBillion,
    spontaneousSurchargeRatePercent: econ.spontaneousSurchargeRatePercent,
    maintenanceCost,
    netIncome,
    netEconomicContribution,
    monthlyCitBreakdown,
    junctionType: tile.junctionType,
    sectorOwnership,
    residentIncomeSuitabilityPercent: isPrivateServiceModule(tile.type)
      ? econ.privateSuitabilityPercent
      : undefined,
    isPublicUtilityOrService,
    publicServiceBadgeLabel,
    publicServiceSummaryLabel,
    publicServiceDetailLabel,
    localSupplyIndex: econ.localSupplyIndex,
    universityOwnershipMode: tile.universityOwnershipMode,
    universityOwnershipLocked: tile.universityOwnershipLocked,
    universityTuitionMultiplier: tile.universityTuitionMultiplier,
    universityEnrolledStudents: tile.universityEnrolledStudents,
    universitySubsidizedByResearch: tile.universitySubsidizedByResearch,
    universitySubsidizedInstituteName: tile.universitySubsidizedInstituteName,
    riSelectedSubsidyCoords: tile.riSelectedSubsidyCoords,
    riAutoRenew: tile.riAutoRenew,
    riTechTransferActive: tile.riTechTransferActive,
    riExchangeSentCountThisCycle: tile.riExchangeSentCountThisCycle,
    riExchangeSentBreakdown: tile.riExchangeSentBreakdown
      ? { ...tile.riExchangeSentBreakdown }
      : undefined,
    riShortageAlerts: tile.riShortageAlerts,
    totalLinkedStudents:
      tile.type === 'research_institute'
        ? findLinkedUniversitiesForInstitute(grid, tile.x, tile.z, metrics.pci).reduce(
            (sum, u) => sum + u.enrolledStudents,
            0
          )
        : undefined,
    linkedUniversitiesCount:
      tile.type === 'research_institute'
        ? findLinkedUniversitiesForInstitute(grid, tile.x, tile.z, metrics.pci).length
        : undefined,
  };
}

export function countFlagBoulevardStats(grid: TileData[][]): {
  count: number;
  clusterCount: number;
} {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  let count = 0;
  let clusterCount = 0;
  const visited = new Set<string>();
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const t = grid[z][x];
      if (
        !t ||
        t.type !== 'road_urban' ||
        t.constructionRemainingDays > 0 ||
        !t.isFlagBoulevard
      ) {
        continue;
      }
      count++;
      const startKey = `${x},${z}`;
      if (visited.has(startKey)) continue;

      visited.add(startKey);
      const queue: { x: number; z: number }[] = [{ x, z }];
      let clusterSize = 0;
      while (queue.length > 0) {
        const curr = queue.shift()!;
        clusterSize++;
        for (const [dx, dz] of dirs) {
          const nx = curr.x + dx;
          const nz = curr.z + dz;
          const nbKey = `${nx},${nz}`;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows || visited.has(nbKey)) {
            continue;
          }
          const nb = grid[nz][nx];
          if (
            nb &&
            nb.type === 'road_urban' &&
            nb.constructionRemainingDays === 0 &&
            nb.isFlagBoulevard
          ) {
            visited.add(nbKey);
            queue.push({ x: nx, z: nz });
          }
        }
      }
      if (clusterSize >= FLAG_BOULEVARD_MIN_CLUSTER_FOR_PCI) {
        clusterCount++;
      }
    }
  }

  return { count, clusterCount };
}

export function calculatePCI(
  grid: TileData[][],
  policies: MacroPolicies,
  crisisPciPenalty = 0
): {
  pci: number;
  pciInfraScore: number;
  pciAdminScore: number;
  pciTaxScore: number;
} {
  let urbanRoads = 0;
  let ringRoads = 0;
  let highways = 0;
  let powerWaterCount = 0;
  let adminCount = 0;
  let eduMedCount = 0;
  let drainageCount = 0;
  let builtCount = 0;
  let floodedCount = 0;
  const postOfficeTiles: { x: number; z: number }[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      if (isBuiltStructure(t.type) && t.constructionRemainingDays === 0) {
        builtCount++;
        if (t.hasDrainage) drainageCount++;
        if (t.isFlooded) floodedCount++;
        if (t.type === 'road_urban') urbanRoads++;
        if (t.type === 'road_ring') ringRoads++;
        if (t.type === 'road_highway') highways++;
        if (t.type === 'util_power_water') powerWaterCount++;
        if (t.type === 'pub_admin') adminCount++;
        if (t.type === 'clinic') postOfficeTiles.push({ x, z });
        if (
          t.type === 'pub_edu_med' ||
          t.type === 'pub_hospital' ||
          t.type === 'priv_hospital' ||
          t.type === 'pub_school' ||
          t.type === 'priv_school' ||
          (t.type === 'national_university' && t.universityOwnershipMode !== 'private')
        ) {
          eduMedCount++;
        }
      }
    }
  }

  let publicUniCount = 0;
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      if (
        t.type === 'national_university' &&
        t.constructionRemainingDays === 0 &&
        !t.isFlooded &&
        t.universityOwnershipMode !== 'private'
      ) {
        publicUniCount++;
      }
    }
  }
  const publicUniPciBonus = Number((publicUniCount * 0.2).toFixed(2));

  // BLD01: Bưu Điện & Dịch Vụ Công cộng +2% PCI cho cửa hàng thương mại trong bán kính 4 ô.
  let postOfficePciBonus = 0;
  for (const po of postOfficeTiles) {
    let hasNearbyShop = false;
    for (let z = Math.max(0, po.z - 4); z <= Math.min(grid.length - 1, po.z + 4); z++) {
      for (let x = Math.max(0, po.x - 4); x <= Math.min(grid[z].length - 1, po.x + 4); x++) {
        const t = grid[z][x];
        if (
          t.constructionRemainingDays === 0 &&
          (t.type === 'com_street' ||
            t.type === 'com_market' ||
            t.type === 'com_mall' ||
            t.type === 'com_office')
        ) {
          hasNearbyShop = true;
          break;
        }
      }
      if (hasNearbyShop) break;
    }
    if (hasNearbyShop) postOfficePciBonus += 2;
  }
  postOfficePciBonus = Math.min(10, postOfficePciBonus);

  const flagStats = countFlagBoulevardStats(grid);

  const drainageRatio = builtCount > 0 ? drainageCount / builtCount : 0.6;
  const rawInfra =
    45 +
    Math.min(25, urbanRoads * 1.5 + ringRoads * 2.0 + highways * 2.5) +
    Math.min(20, powerWaterCount * 12) +
    Math.round(drainageRatio * 15) -
    floodedCount * 5;
  const pciInfraScore = Math.max(10, Math.min(100, Math.round(rawInfra)));

  const rawAdmin =
    50 +
    Math.min(35, adminCount * 22) +
    Math.min(15, eduMedCount * 10) -
    (policies.compensationLevel === 'low' ? 12 : 0);
  const pciAdminScore = Math.max(15, Math.min(100, Math.round(rawAdmin)));

  const rawTax =
    100 -
    Math.max(0, policies.citFdi - 5) * 3.2 -
    Math.max(0, policies.citIndustry - 18) * 0.8 -
    Math.max(0, policies.citMarket - 18) * 0.6;
  const pciTaxScore = Math.max(10, Math.min(100, Math.round(rawTax)));

  const basePci = Math.round(
    pciInfraScore * 0.4 + pciAdminScore * 0.3 + pciTaxScore * 0.3
  );
  const pci = Math.max(
    0,
    Math.min(
      100,
      basePci +
        flagStats.clusterCount +
        postOfficePciBonus +
        publicUniPciBonus -
        crisisPciPenalty
    )
  );

  return {
    pci,
    pciInfraScore,
    pciAdminScore,
    pciTaxScore,
  };
}

export interface RegionTradeBonusInput {
  importedPowerPop?: number;
  importedPowerBuildings?: number;
  supplyChainBonus?: number;
  foodBonusPop?: number;
}

export function applyDevModeToMetrics(
  metrics: MacroMetrics,
  devMode?: DevModeConfig
): MacroMetrics {
  if (!devMode?.enabled) return metrics;
  let next = metrics;
  if (devMode.forceFullUtilities) {
    const utilityCapacityPop = Math.max(
      next.utilityCapacityPop ?? 0,
      next.utilityDemandPop ?? 0,
      10000
    );
    const utilityCapacityBuildings = Math.max(
      next.utilityCapacityBuildings ?? 0,
      next.utilityDemandBuildings ?? 0,
      500
    );
    const utilityActiveStations = Math.max(1, next.utilityActiveStations ?? 0);
    const popLoad =
      (next.utilityDemandPop ?? 0) > 0
        ? ((next.utilityDemandPop ?? 0) / Math.max(1, utilityCapacityPop)) * 100
        : 0;
    const bldgLoad =
      (next.utilityDemandBuildings ?? 0) > 0
        ? ((next.utilityDemandBuildings ?? 0) / Math.max(1, utilityCapacityBuildings)) * 100
        : 0;
    const utilityLoadPercent = Math.min(
      100,
      Math.max(0, Math.round(Math.max(popLoad, bldgLoad)))
    );
    next = {
      ...next,
      utilityActiveStations,
      utilityCapacityPop,
      utilityCapacityBuildings,
      utilityLoadPercent,
      isUtilityOverloaded: false,
    };
  }
  if (devMode.forceFullWelfare) {
    next = {
      ...next,
      socialStability: 100,
      happiness: 100,
      welfareBreakdown: {
        ...(next.welfareBreakdown ?? { items: [], availableActions: [] }),
        score: 100,
        infraScore: 60,
        utilityJobScore: 25,
        subsidyScore: 15,
        items: [
          {
            id: 'welfare_pillar_infra',
            label: 'Phủ hạ tầng dân cư: 60.0/60',
            delta: 60,
            category: 'bonus',
            availableAtCurrentLevel: true,
          },
          {
            id: 'welfare_pillar_utility_job',
            label: 'Việc làm & Điện/Nước: 25.0/25',
            delta: 25,
            category: 'bonus',
            availableAtCurrentLevel: true,
          },
          {
            id: 'welfare_pillar_subsidy',
            label: 'Chính sách trợ cấp: 15.0/15',
            delta: 15,
            category: 'policy',
            availableAtCurrentLevel: true,
          },
        ],
        availableActions: next.welfareBreakdown?.availableActions ?? [],
      } as NonNullable<MacroMetrics['welfareBreakdown']> & {
        infraScore: number;
        utilityJobScore: number;
        subsidyScore: number;
      },
    };
  }
  return next;
}

export function calculateMacroEconomy(
  grid: TileData[][],
  policies: MacroPolicies,
  season: SeasonType,
  activeConcertMonths: number,
  treasury = STARTING_TREASURY,
  crisisMonthsElapsed = 0,
  difficulty: DifficultyLevel = 'hard',
  tradeBonuses?: RegionTradeBonusInput,
  currentMonth?: number,
  currentYear?: number,
  cityLevel: CityLevel = 1,
  devMode?: DevModeConfig
): MacroMetrics {
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (isRoadTile(tile.type)) {
        tile.junctionType = getLocalRoadJunctionType(grid, x, z);
      } else {
        tile.junctionType = undefined;
      }
    }
  }

  const drainageCoverageMap = computeDrainageCoverage(grid, true);
  const jobResult = runJobPathfindingSystem(grid, policies);
  allocateUniversityStudents(grid, policies);
  const rawInfraStatus = evaluatePublicInfraAndAdminStatus(
    grid,
    tradeBonuses?.importedPowerPop ?? 0,
    tradeBonuses?.importedPowerBuildings ?? 0
  );
  const infraStatus =
    devMode?.enabled && devMode.forceFullUtilities
      ? (() => {
          const utilityCapacityPop = Math.max(
            rawInfraStatus.utilityCapacityPop,
            rawInfraStatus.utilityDemandPop,
            10000
          );
          const utilityCapacityBuildings = Math.max(
            rawInfraStatus.utilityCapacityBuildings,
            rawInfraStatus.utilityDemandBuildings,
            500
          );
          const popLoad =
            rawInfraStatus.utilityDemandPop > 0
              ? (rawInfraStatus.utilityDemandPop / utilityCapacityPop) * 100
              : 0;
          const bldgLoad =
            rawInfraStatus.utilityDemandBuildings > 0
              ? (rawInfraStatus.utilityDemandBuildings / utilityCapacityBuildings) * 100
              : 0;
          return {
            ...rawInfraStatus,
            utilityActiveStations: Math.max(1, rawInfraStatus.utilityActiveStations),
            utilityCapacityPop,
            utilityCapacityBuildings,
            utilityLoadPercent: Math.min(100, Math.round(Math.max(popLoad, bldgLoad))),
            isUtilityOverloaded: false,
            utilityOverloadOutputMultiplier: 1.0,
          };
        })()
      : rawInfraStatus;

  // MDP-01: Bảo hộ năm đầu 2026 (T1-T6/2026 ổn định quy hoạch, T7/2026 mưa đầu mùa 45%)
  const isYear1Grace =
    currentYear === 2026 && currentMonth !== undefined && currentMonth < 7;
  const seasonIntensity = isYear1Grace
    ? 0
    : currentYear === 2026 && currentMonth === 7 && season === 'monsoon'
    ? 0.45
    : 1.0;

  // Đồng bộ chính sách giao thông mới (Tab [G]) và giữ tương thích ngược
  const transitLevel: TransitLevel =
    policies.transitLevel ?? (policies.subsidizeBusTransit ? 1 : 0);
  const sidewalkPolicy: SidewalkPolicy = !policies.allowSidewalkEconomy
    ? 'ban'
    : policies.sidewalkPolicy ?? 'informal';
  const banTrucksInResidential = Boolean(
    policies.banTrucksInResidential ?? policies.banPeakHeavyTrucks
  );
  const enableTollbooth = Boolean(policies.enableTollbooth);

  let housingCapacity = 0;
  let resLowCount = 0;
  let resMidCount = 0;
  let resHighCount = 0;
  let marketCount = 0;
  let mallCount = 0;
  let officeCount = 0;
  let agriCount = 0;
  let activeAgriCount = 0;
  let activeAgriFoodCapacity = 0;
  let foodFactoryCount = 0;
  let factoryCount = 0;
  let fdiCount = 0;
  let adminCount = 0;
  let eduMedCount = 0;
  let securityCount = 0;
  let utilCount = 0;
  let showbizCount = 0;
  let alleyCount = 0;
  let urbanRoadCount = 0;
  let ringRoadCount = 0;
  let highwayCount = 0;
  let sidewalkVendorTiles = 0;
  let builtCount = 0;
  let drainageCount = 0;
  let floodedTileCount = 0;
  let unprotectedUrbanTileCount = 0;
  let disputeTiles = 0;
  let housesOnlyOnAlley = 0;
  let underConstructionCount = 0;

  const activeFactories: { x: number; z: number }[] = [];
  const completedResidentialTiles: { x: number; z: number }[] = [];
  const completedParks: { x: number; z: number }[] = [];
  const completedClinics: { x: number; z: number }[] = [];
  const completedCommunities: { x: number; z: number }[] = [];
  const completedHospitalsAndSchools: { x: number; z: number }[] = [];
  const completedPublicUniversities: { x: number; z: number }[] = [];
  const completedFlagBoulevards: { x: number; z: number }[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];

      if (
        tile.constructionRemainingDays > 0 ||
        (tile.drainageRemainingDays && tile.drainageRemainingDays > 0)
      ) {
        underConstructionCount++;
      }

      const nearUrbanRoad = hasNeighborOfType(grid, x, z, ['road_urban']);
      tile.sidewalkVendors =
        sidewalkPolicy !== 'ban' &&
        nearUrbanRoad &&
        tile.constructionRemainingDays === 0 &&
        (tile.type === 'res_low' ||
          tile.type === 'res_mid' ||
          tile.type === 'com_street' ||
          tile.type === 'com_market');

      if (tile.sidewalkVendors) sidewalkVendorTiles++;

      const isCoveredByDrainage =
        tile.hasDrainage || drainageCoverageMap.coveredKeys.has(`${x},${z}`);
      const concreteDensity =
        isBuiltStructure(tile.type) && tile.type !== 'agr_farm';
      if (isYear1Grace) {
        tile.isFlooded = false;
      } else if (season === 'high_tide') {
        tile.isFlooded =
          !isCoveredByDrainage &&
          concreteDensity &&
          (tile.elevation === 0 || tile.elevation <= 1);
      } else if (season === 'monsoon') {
        tile.isFlooded =
          !isCoveredByDrainage && tile.elevation === 0 && concreteDensity;
      } else {
        tile.isFlooded = false;
      }

      if (tile.isFlooded) floodedTileCount++;
      if (concreteDensity && tile.elevation <= 1 && !isCoveredByDrainage) {
        unprotectedUrbanTileCount++;
      }
      if (tile.disputeTurns > 0) disputeTiles++;

      if (isBuiltStructure(tile.type)) {
        builtCount++;
        if (isCoveredByDrainage) drainageCount++;
      }

      if (tile.constructionRemainingDays === 0) {
        if (isResidentialTile(tile.type)) {
          housingCapacity += tile.maxCapacity;
          completedResidentialTiles.push({ x, z });
        }
        if (
          tile.type === 'pub_hospital' ||
          tile.type === 'priv_hospital' ||
          tile.type === 'pub_school' ||
          tile.type === 'priv_school' ||
          tile.type === 'pub_edu_med'
        ) {
          completedHospitalsAndSchools.push({ x, z });
        }
        if (
          tile.type === 'national_university' &&
          tile.universityOwnershipMode !== 'private' &&
          !tile.isFlooded
        ) {
          completedPublicUniversities.push({ x, z });
        }
        if (tile.type === 'road_urban' && tile.isFlagBoulevard) {
          completedFlagBoulevards.push({ x, z });
        }
        switch (tile.type) {
          case 'res_low':
            resLowCount++;
            if (
              !hasNeighborOfType(grid, x, z, [
                'road_urban',
                'road_ring',
                'road_highway',
              ])
            ) {
              housesOnlyOnAlley++;
            }
            break;
          case 'res_mid':
            resMidCount++;
            break;
          case 'res_high':
            resHighCount++;
            break;
          case 'com_market':
            marketCount++;
            break;
          case 'com_mall':
            mallCount++;
            break;
          case 'com_office':
            officeCount++;
            break;
          case 'agr_farm': {
            agriCount++;
            const farmWorkers =
              tile.assignedWorkers.unskilled +
              tile.assignedWorkers.skilled +
              tile.assignedWorkers.educated;
            if (farmWorkers > 0 || !tile.isFlooded) {
              activeAgriCount++;
              activeAgriFoodCapacity += tile.isUpgraded ? 306 : 180;
            }
            break;
          }
          case 'ind_food':
            foodFactoryCount++;
            break;
          case 'ind_factory':
            factoryCount++;
            activeFactories.push({ x, z });
            break;
          case 'ind_fdi':
            fdiCount++;
            break;
          case 'pub_admin':
            adminCount++;
            break;
          case 'pub_edu_med':
            eduMedCount++;
            break;
          case 'pub_hospital':
            eduMedCount += 1.5;
            break;
          case 'priv_hospital':
            eduMedCount += 0.65;
            break;
          case 'pub_school':
            eduMedCount += 1.35;
            break;
          case 'priv_school':
            eduMedCount += 0.55;
            break;
          case 'research_institute':
            eduMedCount += 2.5;
            break;
          case 'national_university':
            if (tile.universityOwnershipMode !== 'private') {
              eduMedCount += 3.0;
            }
            break;
          case 'pub_security':
            securityCount++;
            break;
          case 'util_power_water':
            utilCount++;
            break;
          case 'showbiz_stadium':
            showbizCount++;
            break;
          case 'park':
            completedParks.push({ x, z });
            break;
          case 'clinic':
            completedClinics.push({ x, z });
            break;
          case 'community':
            completedCommunities.push({ x, z });
            break;
          case 'road_alley':
            alleyCount++;
            break;
          case 'road_urban':
            urbanRoadCount++;
            break;
          case 'road_ring':
            ringRoadCount++;
            break;
          case 'road_highway':
            highwayCount++;
            break;
        }
      }
    }
  }

  // Ô nhiễm công nghiệp nặng (`ind_factory`): giảm -4 Hạnh phúc mỗi ô dân cư trong bán kính 2 ô
  let pollutedResidentialCount = 0;
  if (activeFactories.length > 0 && completedResidentialTiles.length > 0) {
    for (const res of completedResidentialTiles) {
      const nearFactory = activeFactories.some(
        (fac) => Math.abs(fac.x - res.x) <= 2 && Math.abs(fac.z - res.z) <= 2
      );
      if (nearFactory) {
        pollutedResidentialCount++;
      }
    }
  }
  const pollutionPenaltyHappiness = pollutedResidentialCount * 4;

  const brainDrainActive = policies.pitEducated > 25;
  const unskilled = jobResult.totalSupply.unskilled;
  const skilled = jobResult.totalSupply.skilled;
  const educated = jobResult.totalSupply.educated;
  const population = jobResult.rawPopulation;

  // An ninh Lương thực (`agr_farm`): mỗi nông trại nuôi 180 dân (Nông trường nâng cấp nuôi 306 dân)
  const foodCapacityPop = activeAgriFoodCapacity + (tradeBonuses?.foodBonusPop ?? 0);
  const foodSupplyPercent =
    population <= 0
      ? 100
      : Math.min(200, Math.round((foodCapacityPop / population) * 100));

  const totalJobSlots =
    jobResult.totalDemand.unskilled +
    jobResult.totalDemand.skilled +
    jobResult.totalDemand.educated;
  const totalEmployed =
    jobResult.totalEmployed.unskilled +
    jobResult.totalEmployed.skilled +
    jobResult.totalEmployed.educated;

  const crisisPciPenalty = Math.max(0, crisisMonthsElapsed * 5);
  const { pci, pciInfraScore, pciAdminScore, pciTaxScore } = calculatePCI(
    grid,
    policies,
    crisisPciPenalty
  );

  const hasMainRoads =
    urbanRoadCount > 0 || ringRoadCount > 0 || highwayCount > 0;
  const transitRelief =
    !hasMainRoads
      ? 0
      : transitLevel === 2
      ? 11.5
      : transitLevel === 1
      ? 5.5
      : 0;

  const roadCapacity =
    urbanRoadCount * 4.5 +
    ringRoadCount * 6.5 +
    highwayCount * 8.5 +
    alleyCount * 1.5;
  const vehicleDemand =
    population / 180 +
    marketCount * 4.5 +
    officeCount * 2.5 +
    (sidewalkPolicy === 'informal'
      ? sidewalkVendorTiles * 1.5
      : sidewalkPolicy === 'licensed'
      ? sidewalkVendorTiles * 0.6
      : 0) +
    (activeConcertMonths > 0 ? showbizCount * 10 : 0) -
    transitRelief -
    (banTrucksInResidential && hasMainRoads ? 3.5 : 0);

  const floodTrafficPenalty = floodedTileCount * 5.0;

  // Đã loại bỏ công thức Math.abs(greenLightMainRatio - 58) * 0.3 theo thiết kế mới
  const rawTrafficSpeed =
    builtCount === 0
      ? 100
      : 84 +
        Math.min(16, roadCapacity - vehicleDemand) -
        floodTrafficPenalty;
  const trafficSpeedIndex = Math.max(
    15,
    Math.min(100, Math.round(rawTrafficSpeed))
  );

  const supplySources =
    agriCount * 25 + foodFactoryCount * 18 + factoryCount * 15 + 35;
  const logisticsPenaltyFromTruckBan =
    banTrucksInResidential && ringRoadCount === 0 && highwayCount === 0 ? 5 : 0;
  const rawSupplyChain =
    builtCount === 0
      ? 100
      : Math.min(
          100,
          55 +
            supplySources * 0.5 +
            (urbanRoadCount + ringRoadCount * 1.6 + highwayCount * 2) * 1.8
        ) *
          (0.5 + (trafficSpeedIndex / 100) * 0.5) -
        floodedTileCount * 5 -
        logisticsPenaltyFromTruckBan;

  const supplyChainIndex = Math.max(
    20,
    Math.min(100, Math.round(rawSupplyChain + (tradeBonuses?.supplyChainBonus ?? 0)))
  );

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      t.supplyRatio = t.isFlooded
        ? 0.25
        : Number((supplyChainIndex / 100).toFixed(2));
    }
  }

  const totalRes = resLowCount + resMidCount + resHighCount;
  const emergencyAccessCoverage =
    sidewalkPolicy === 'licensed'
      ? 100
      : totalRes === 0
      ? 100
      : Math.max(
          25,
          Math.min(
            100,
            Math.round(
              ((totalRes - housesOnlyOnAlley * 0.6) / totalRes) * 80 +
                Math.min(20, securityCount * 15)
            )
          )
        );

  const laborSupplyForEcon: LaborTierCounts = {
    unskilled,
    skilled,
    educated,
  };

  let totalCitRevenue = 0;
  let totalResidentPitRevenue = 0;
  let totalSpontaneousSurchargeTax = 0;
  let totalMaintenance = 0;
  let rawPropertyTax = 0;
  let highLandValueResLowCount = 0;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      const built = isBuiltStructure(t.type);
      if (!built && !t.hasDrainage) {
        t.revenue = 0;
        t.taxCIT = 0;
        t.taxPIT = 0;
        t.maintenanceCost = 0;
        t.netIncome = 0;
        continue;
      }

      if (t.constructionRemainingDays === 0) {
        if (
          t.type === 'res_high' ||
          t.type === 'com_street' ||
          t.type === 'com_market' ||
          t.type === 'com_mall' ||
          t.type === 'com_office'
        ) {
          rawPropertyTax += 0.008 * t.landValue;
        }
        if (t.type === 'res_low' && t.landValue > 8) {
          highLandValueResLowCount++;
        }
      }

      const econ = computeTileEconomics(
        grid,
        t,
        policies,
        pci,
        supplyChainIndex,
        laborSupplyForEcon,
        activeConcertMonths,
        difficulty
      );

      totalMaintenance += econ.maintenanceCostBillion;
      totalResidentPitRevenue += econ.pitRevenueBillion;
      totalCitRevenue += econ.citRevenueBillion;
      totalSpontaneousSurchargeTax += econ.spontaneousSurchargeBillion;

      t.revenue = econ.grossOutputBillion;
      t.taxCIT = econ.citRevenueBillion;
      t.taxPIT = econ.pitRevenueBillion;
      t.maintenanceCost = econ.maintenanceCostBillion;
      t.netIncome = econ.netIncomeBillion;
    }
  }

  const monthlyPropertyTax = Number(
    (rawPropertyTax * infraStatus.taxCollectionMultiplier).toFixed(3)
  );
  const monthlySpontaneousSurchargeTax = Number(
    totalSpontaneousSurchargeTax.toFixed(3)
  );
  const highLandValueResLowWithoutTransit =
    population >= 450 && transitLevel === 0 ? highLandValueResLowCount : 0;

  const pitSummary = computeMacroPitSummary(
    grid,
    policies,
    infraStatus.taxCollectionMultiplier,
    pci,
    jobResult.totalEmployed
  );
  const pitRevenue = pitSummary.netPitRevenue;

  // Thu phí BOT 30.000 VNĐ/lượt (0.00003 Tỷ/lượt) bù đắp bảo trì đường bộ
  const arterialRoadUnits =
    urbanRoadCount + ringRoadCount * 1.6 + highwayCount * 2.2;
  const monthlyTollTrips =
    enableTollbooth && arterialRoadUnits > 0
      ? Math.round(
          arterialRoadUnits * 280 +
            population * 4.5 +
            (factoryCount + foodFactoryCount + fdiCount) * 650
        )
      : 0;
  const tollboothRevenue = enableTollbooth
    ? Number((monthlyTollTrips * 0.00003).toFixed(3))
    : 0;

  // Thu phí cấp phép vỉa hè ('licensed')
  const sidewalkLicenseRevenue =
    sidewalkPolicy === 'licensed'
      ? Number((sidewalkVendorTiles * 0.035).toFixed(3))
      : 0;

  const monthlyRevenue = Number(
    (
      pitRevenue +
      totalCitRevenue +
      monthlyPropertyTax +
      monthlySpontaneousSurchargeTax +
      tollboothRevenue +
      sidewalkLicenseRevenue
    ).toFixed(2)
  );

  // Chi phí trợ giá Bus / BRT (0: 0 Tỷ, 1: 0.15 Tỷ/tháng khi có BRT/Bus nâng cấp, 2: 0.40 Tỷ/tháng)
  // Lưu ý: giữ transitUpkeep chỉ tính khi người chơi chọn BRT Nhanh (2) hoặc bật tường minh transitLevel trên mạng lưới có dân cư,
  // hoặc tính chuẩn theo transitLevel:
  const diffUpkeepMult = getDifficultySpec(difficulty).upkeepMultiplier;
  const transitUpkeep =
    builtCount === 0 || population === 0
      ? 0
      : transitLevel === 2
      ? Number((0.4 * diffUpkeepMult).toFixed(2))
      : transitLevel === 1 && policies.transitLevel !== undefined
      ? Number((0.15 * diffUpkeepMult).toFixed(2))
      : 0;

  const welfareCost =
    population === 0
      ? 0
      : Number(
          ((policies.welfareLevel / 100) * (0.15 + population / 1500)).toFixed(2)
        );
  // MDP-01: Khóa trần thiệt hại ngập úng <= 35% Doanh thu Gộp tháng & tính chi phí rải theo ngày
  const rawMonthlyFloodCost = Number(
    (floodedTileCount * 0.35 * seasonIntensity).toFixed(4)
  );
  const maxAllowedFloodCost =
    monthlyRevenue > 0 ? Number((monthlyRevenue * 0.35).toFixed(4)) : 0;
  const floodDamageCost = Number(
    Math.min(rawMonthlyFloodCost, maxAllowedFloodCost).toFixed(2)
  );
  const dailyFloodDamageCost = Number((floodDamageCost / 30).toFixed(4));

  const monthlyExpense =
    builtCount === 0
      ? 0
      : Number(
          (
            totalMaintenance +
            transitUpkeep +
            welfareCost +
            floodDamageCost
          ).toFixed(2)
        );
  const netBalance = Number((monthlyRevenue - monthlyExpense).toFixed(2));

  const compCrimeBonus =
    policies.compensationLevel === 'generous'
      ? -6
      : policies.compensationLevel === 'low'
      ? 6
      : 0;

  const rawCrime =
    builtCount === 0
      ? 5
      : 26 -
        policies.welfareLevel * 0.25 -
        securityCount * 10 +
        disputeTiles * 9 +
        compCrimeBonus +
        (sidewalkPolicy === 'ban' ? 6 : sidewalkPolicy === 'licensed' ? -2 : 0) +
        (policies.pitLow > 15 ? (policies.pitLow - 15) * 1.2 : 0);
  const crimeRisk = Math.max(2, Math.min(100, Math.round(rawCrime)));

  const pitHappinessRelief =
    (10 - policies.pitLow) * 0.8 +
    (12 - policies.pitMid) * 0.6 +
    (18 - policies.pitEducated) * 0.5;
  const compensationHappinessBonus =
    policies.compensationLevel === 'generous'
      ? 10
      : policies.compensationLevel === 'low'
      ? -8
      : 0;

  const sidewalkHappinessBonus =
    sidewalkPolicy === 'licensed'
      ? 6
      : sidewalkPolicy === 'informal'
      ? 5
      : -4;

  // Phạt thiếu lương thực khi có agr_farm nhưng không đủ nuôi dân (foodSupplyPercent < 100%)
  const foodShortagePenalty =
    agriCount > 0 && population > 0 && foodSupplyPercent < 100 ? 6 : 0;

  // Lạm phát giá tiêu dùng khi thuế CIT Chợ/Bán lẻ (>14%) hoặc Nông sản (>12%) quá cao
  const citPriceShock =
    Math.max(0, policies.citMarket - 14) * 1.2 +
    Math.max(0, policies.citAgri - 12) * 1.0;

  // Áp lực giãn dân ở City Level >= 3: nhà ống res_low ở vùng giá đất > 8 Tỷ nhưng chưa bật Bus/BRT
  const gentrificationPenalty = Math.min(12, highLandValueResLowWithoutTransit * 2);

  // GV12: Đường Cờ Tổ Quốc (+0.5 Hạnh phúc/ô, tối đa +10 toàn thành phố; +0.3 An Sinh/đoạn)
  const flagStats = countFlagBoulevardStats(grid);
  const flagBoulevardHappinessBonus = Math.min(
    FLAG_BOULEVARD_HAPPINESS_MAX,
    Number((flagStats.count * FLAG_BOULEVARD_HAPPINESS_PER_TILE).toFixed(2))
  );

  // MDP-01: Cộng điểm An Sinh trực tiếp từ các công trình công cộng cơ bản Lv.1-Lv.2
  let parkCoveringClusterCount = 0;
  for (const p of completedParks) {
    const nearRes = completedResidentialTiles.some(
      (r) => Math.max(Math.abs(r.x - p.x), Math.abs(r.z - p.z)) <= 2
    );
    if (nearRes || completedResidentialTiles.length === 0) {
      parkCoveringClusterCount++;
    }
  }
  const parkWelfareBonus = Math.min(20, parkCoveringClusterCount * 4);

  let clinicServingCount = 0;
  for (const c of completedClinics) {
    const nearRes = completedResidentialTiles.some(
      (r) => Math.max(Math.abs(r.x - c.x), Math.abs(r.z - c.z)) <= 4
    );
    if (nearRes || completedResidentialTiles.length === 0) {
      clinicServingCount++;
    }
  }
  const clinicWelfareBonus = Math.min(20, clinicServingCount * 10);

  let communityServingCount = 0;
  for (const cm of completedCommunities) {
    const nearRes = completedResidentialTiles.some(
      (r) => Math.max(Math.abs(r.x - cm.x), Math.abs(r.z - cm.z)) <= 4
    );
    if (nearRes || completedResidentialTiles.length === 0) {
      communityServingCount++;
    }
  }
  const communityWelfareBonus = Math.min(20, communityServingCount * 10);

  const rawHappiness =
    builtCount === 0
      ? 85 +
        (policies.welfareLevel - 50) * 0.35 +
        pitHappinessRelief +
        compensationHappinessBonus -
        citPriceShock
      : 70 +
        sidewalkHappinessBonus +
        marketCount * 3 +
        eduMedCount * 6 +
        parkWelfareBonus * 0.4 +
        clinicWelfareBonus * 0.3 +
        communityWelfareBonus * 0.3 +
        showbizCount * (activeConcertMonths > 0 ? 9 : 4) +
        flagBoulevardHappinessBonus +
        (policies.welfareLevel - 40) * 0.35 +
        pitHappinessRelief +
        compensationHappinessBonus -
        citPriceShock -
        gentrificationPenalty -
        floodedTileCount * 5 * seasonIntensity -
        disputeTiles * 8 -
        Math.min(25, jobResult.staffShortageBuildings * 2.5) -
        (100 - trafficSpeedIndex) * 0.15 -
        (brainDrainActive ? 9 : 0) -
        (infraStatus.isUtilityOverloaded ? 8 : 0) -
        pollutionPenaltyHappiness -
        foodShortagePenalty -
        (enableTollbooth ? 2 : 0);
  const happiness = Math.max(5, Math.min(100, Math.round(rawHappiness)));

  // WEL-01: An Sinh 3 trụ cột gia quyền theo dân số thực tế.
  // `clinic` là key lưu cũ của Bưu Điện & Dịch Vụ Công (giữ tương thích save cũ).
  const occupiedResidentialTiles = completedResidentialTiles
    .map(({ x, z }) => ({ x, z, tile: grid[z]?.[x] }))
    .filter(
      (entry): entry is { x: number; z: number; tile: TileData } =>
        Boolean(entry.tile && entry.tile.currentOccupants > 0)
    );

  let weightedInfraScore = 0;
  let weightedInfraPopulation = 0;
  for (const { x, z, tile } of occupiedResidentialTiles) {
    const occupants = Math.max(0, tile.currentOccupants);
    if (occupants <= 0) continue;

    let tileWelfareScore = 0;
    if (
      completedClinics.some(
        (c) => Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) <= 4
      )
    ) {
      tileWelfareScore += 6;
    }
    if (
      completedHospitalsAndSchools.some(
        (h) => Math.max(Math.abs(h.x - x), Math.abs(h.z - z)) <= 5
      )
    ) {
      tileWelfareScore += 12;
    }
    if (
      completedPublicUniversities.some(
        (u) => Math.max(Math.abs(u.x - x), Math.abs(u.z - z)) <= 5
      )
    ) {
      tileWelfareScore += 8;
    }
    if (
      completedParks.some(
        (p) => Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) <= 3
      )
    ) {
      tileWelfareScore += 4;
    }
    if (
      completedFlagBoulevards.some(
        (f) => Math.max(Math.abs(f.x - x), Math.abs(f.z - z)) <= 2
      )
    ) {
      tileWelfareScore += 0.3;
    }
    if (
      activeFactories.some(
        (fac) => Math.max(Math.abs(fac.x - x), Math.abs(fac.z - z)) <= 1
      )
    ) {
      tileWelfareScore -= 5;
    }

    const normalizedTileScore =
      Math.min(12, Math.max(0, tileWelfareScore)) / 12;
    weightedInfraScore += normalizedTileScore * occupants;
    weightedInfraPopulation += occupants;
  }

  const infraScore =
    weightedInfraPopulation > 0
      ? (weightedInfraScore / weightedInfraPopulation) * 60
      : 45;

  const totalLaborForce = population;
  const employmentRatio =
    totalLaborForce > 0
      ? Math.min(1, Math.max(0, totalEmployed / totalLaborForce))
      : 1;
  const employmentPoints = 15 * employmentRatio;

  let occupiedResidentialPopulation = 0;
  let nonFloodedResidentialPopulation = 0;
  for (const { tile } of occupiedResidentialTiles) {
    const occupants = Math.max(0, tile.currentOccupants);
    occupiedResidentialPopulation += occupants;
    if (!tile.isFlooded) {
      nonFloodedResidentialPopulation += occupants;
    }
  }
  const nonFloodedRatio =
    occupiedResidentialPopulation > 0
      ? nonFloodedResidentialPopulation / occupiedResidentialPopulation
      : 1;

  const utilityServedRatio =
    infraStatus.utilityDemandPop > 0
      ? Math.min(
          1,
          infraStatus.utilityCapacityPop / infraStatus.utilityDemandPop
        )
      : 1;
  const utilityJobScore =
    employmentPoints + 10 * utilityServedRatio * nonFloodedRatio;

  const subsidyScore =
    cityLevel <= 2
      ? 10
      : 15 * Math.min(1, Math.max(0, policies.welfareLevel / 100));

  const socialStability = Math.round(
    Math.min(100, Math.max(0, infraScore + utilityJobScore + subsidyScore))
  );

  const welfareItems: WelfareSourceBreakdownItem[] = [
    {
      id: 'welfare_pillar_infra',
      label: `Phủ hạ tầng dân cư: ${infraScore.toFixed(1)}/60`,
      delta: Number(infraScore.toFixed(1)),
      category: 'bonus',
      availableAtCurrentLevel: true,
    },
    {
      id: 'welfare_pillar_utility_job',
      label: `Việc làm & Điện/Nước: ${utilityJobScore.toFixed(1)}/25`,
      delta: Number(utilityJobScore.toFixed(1)),
      category: 'bonus',
      availableAtCurrentLevel: true,
    },
    {
      id: 'welfare_pillar_subsidy',
      label: `Chính sách trợ cấp: ${subsidyScore.toFixed(1)}/15`,
      delta: Number(subsidyScore.toFixed(1)),
      category: 'policy',
      availableAtCurrentLevel: cityLevel >= 3,
    },
  ];

  const availableWelfareActions: string[] = [
    'Xây Bưu Điện & Dịch Vụ Công [F3] (+6 An Sinh trong bán kính 4 ô, +2% PCI cho cửa hàng lân cận)',
    'Xây Bệnh viện / Trường học [F3] (+12 An Sinh trong bán kính 5 ô)',
    'Xây Công viên / Cây xanh [F3] (+4 An Sinh trong bán kính 3 ô)',
    'Trang trí Đường Cờ Tổ Quốc trên Đường Nhựa (+0,3 An Sinh mỗi đoạn trong bán kính 2 ô)',
    'Lắp Cống thoát nước [V] hoặc nâng cấp Cống Cấp 2 chống ngập',
  ];
  if (cityLevel >= 3) {
    availableWelfareActions.push(
      'Điều chỉnh thanh Trợ cấp An sinh & Đền bù Giải tỏa trong Chính sách [P]'
    );
  }
  const welfareBreakdown: WelfareBreakdown & {
    infraScore: number;
    utilityJobScore: number;
    subsidyScore: number;
  } = {
    score: socialStability,
    infraScore: Number(infraScore.toFixed(1)),
    utilityJobScore: Number(utilityJobScore.toFixed(1)),
    subsidyScore: Number(subsidyScore.toFixed(1)),
    items: welfareItems,
    availableActions: availableWelfareActions,
  };

  const drainageCoverage =
    builtCount > 0 ? Math.min(100, Math.round((drainageCount / builtCount) * 100)) : 100;

  const concertEligibility = evaluateConcertEligibility(
    grid,
    population,
    activeConcertMonths
  );

  const canExpandRegion =
    population >= EXPANSION_POP_TARGET && treasury >= EXPANSION_TREASURY_TARGET;

  const agroClusters = computeAgroClusterPools(grid);

  return applyDevModeToMetrics({
    population,
    housingCapacity,
    labor: {
      unskilled,
      skilled,
      educated,
      employedUnskilled: jobResult.totalEmployed.unskilled,
      employedSkilled: jobResult.totalEmployed.skilled,
      employedEducated: jobResult.totalEmployed.educated,
      totalJobSlots,
      totalEmployed,
      housingCapacity,
      brainDrainActive,
    },
    pci,
    pciInfraScore,
    pciAdminScore,
    pciTaxScore,
    trafficSpeedIndex,
    supplyChainIndex,
    floodedTileCount,
    drainageCoverage,
    socialStability,
    happiness,
    monthlyRevenue,
    monthlyExpense,
    netBalance,
    crimeRisk,
    emergencyAccessCoverage,
    underConstructionCount,
    staffShortageBuildings: jobResult.staffShortageBuildings,
    canTriggerConcert: concertEligibility.canTriggerConcert,
    concertBlockReason: concertEligibility.concertBlockReason,
    canExpandRegion,
    emigrationRatePercent: Math.max(0, crisisMonthsElapsed * 10),
    utilityActiveStations: infraStatus.utilityActiveStations,
    utilityCapacityPop: infraStatus.utilityCapacityPop,
    utilityCapacityBuildings: infraStatus.utilityCapacityBuildings,
    utilityDemandPop: infraStatus.utilityDemandPop,
    utilityDemandBuildings: infraStatus.utilityDemandBuildings,
    utilityLoadPercent: infraStatus.utilityLoadPercent,
    isUtilityOverloaded: infraStatus.isUtilityOverloaded,
    hasActivePublicAdmin: infraStatus.hasActivePublicAdmin,
    taxCollectionEfficiencyPercent: infraStatus.taxCollectionEfficiencyPercent,
    foodSupplyPercent,
    foodCapacityPop,
    tollboothRevenue,
    transitUpkeep,
    sidewalkLicenseRevenue,
    pollutionPenaltyHappiness,
    totalRegionalPopulation: population,
    totalRegionalJobs: totalEmployed,
    monthlyPropertyTax,
    monthlySpontaneousSurchargeTax,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: 0,
    highLandValueResLowWithoutTransit,
    flagBoulevardCount: flagStats.count,
    flagBoulevardClusterCount: flagStats.clusterCount,
    flagBoulevardHappinessBonus,
    welfareBreakdown,
    dailyFloodDamageCost,
    monthlyFloodDamageCost: floodDamageCost,
    agroClusters: agroClusters.clusters,
    unprotectedUrbanTileCount,
    publicSectorPayrollOffset: pitSummary.publicSectorPayrollOffset,
  }, devMode);
}

export function renameBuildingCustomName(
  state: CityGameState,
  x: number,
  z: number,
  newCustomName: string
): CityGameState {
  if (
    z < 0 ||
    z >= state.grid.length ||
    x < 0 ||
    x >= (state.grid[0]?.length ?? 0)
  ) {
    return state;
  }
  const targetTile = state.grid[z]?.[x];
  if (!targetTile || !isBuiltStructure(targetTile.type)) {
    return state;
  }

  const targetMeta = targetTile as TileData & {
    buildingId?: string;
    rootX?: number;
    rootZ?: number;
  };

  const isSameBuildingCell = (cell: TileData, rx: number, rz: number): boolean => {
    if (rx === x && rz === z) return true;
    if (!isBuiltStructure(cell.type)) return false;
    if (targetTile.instanceId && cell.instanceId === targetTile.instanceId) {
      return true;
    }
    const cellMeta = cell as TileData & {
      buildingId?: string;
      rootX?: number;
      rootZ?: number;
    };
    if (targetMeta.buildingId && cellMeta.buildingId === targetMeta.buildingId) {
      return true;
    }
    if (
      targetMeta.rootX !== undefined &&
      targetMeta.rootZ !== undefined &&
      cellMeta.rootX === targetMeta.rootX &&
      cellMeta.rootZ === targetMeta.rootZ
    ) {
      return true;
    }
    return false;
  };

  const trimmed = newCustomName.trim();

  let restoredCustomName = targetTile.customName;
  let restoredDisplayName = targetTile.displayName;
  if (trimmed.length === 0) {
    const existingNames = new Set<string>();
    for (let rz = 0; rz < state.grid.length; rz++) {
      for (let rx = 0; rx < state.grid[rz].length; rx++) {
        if (isSameBuildingCell(state.grid[rz][rx], rx, rz)) continue;
        const n = state.grid[rz][rx].displayName;
        if (n) existingNames.add(n);
      }
    }
    const seqMatch = targetTile.instanceId?.match(/(\d+)/);
    const seq = seqMatch
      ? Math.max(1, Number(seqMatch[1]))
      : z * GRID_SIZE + x + 1;
    const baseIdentity = generateDefaultBuildingIdentity(targetTile.type, seq);
    restoredCustomName =
      targetTile.type === 'agr_farm' && targetTile.elevation === -1
        ? `Nuôi Trồng Thủy Sản #${seq}`
        : baseIdentity.customName;
    restoredDisplayName = generateDeterministicVietnameseDisplayName(
      targetTile.type,
      targetTile.x,
      targetTile.z,
      targetTile.instanceId ?? seq,
      targetTile.elevation,
      Boolean(targetTile.isUpgraded),
      existingNames
    );
  }

  const nextGrid = state.grid.map((row, rz) =>
    row.map((cell, rx) => {
      if (!isSameBuildingCell(cell, rx, rz)) {
        return cell;
      }
      if (trimmed.length === 0) {
        return {
          ...cell,
          customName: restoredCustomName,
          displayName: restoredDisplayName,
          isCustomRenamed: false,
        };
      }
      return {
        ...cell,
        customName: trimmed,
        displayName: trimmed,
        isCustomRenamed: true,
      };
    })
  );
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  return {
    ...state,
    grid: nextGrid,
    regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
  };
}

export function markSettlementReportRead(state: CityGameState): CityGameState {
  if (!state.hasUnreadSettlement) return state;
  return {
    ...state,
    hasUnreadSettlement: false,
  };
}

/**
 * LÔ-GIC QUYẾT TOÁN CUỐI THÁNG (End-of-Month Settlement Logic — Day == 30)
 */
export function runEndOfMonthSettlement(
  grid: TileData[][],
  policies: MacroPolicies,
  metrics: MacroMetrics,
  month: number,
  year: number,
  season: SeasonType,
  treasuryAfter: number,
  fdiBonus = 0,
  activeConcertMonths = 0,
  difficulty: DifficultyLevel = 'hard'
): LedgerEntry {
  const laborSupplyForEcon: LaborTierCounts = {
    unskilled: metrics.labor.unskilled,
    skilled: metrics.labor.skilled,
    educated: metrics.labor.educated,
  };
  const infraStatus = evaluatePublicInfraAndAdminStatus(grid);

  let totalRevenue = 0;
  let totalTaxCIT = 0;
  let totalTaxPIT = 0;
  let totalSpontaneousSurchargeTax = 0;
  let rawBuildingMaint = 0;
  let rawInfraMaint = 0;
  let roadAndDrainageTileCount = 0;
  let activeEntityCount = 0;
  const entityBreakdown: EntityLedgerRecord[] = [];

  let fallbackSeq = 1;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      const built = isBuiltStructure(tile.type);
      if (!built && !tile.hasDrainage) continue;

      if (!tile.instanceId || !tile.customName) {
        const gen = generateDefaultBuildingIdentity(tile.type, fallbackSeq++);
        tile.instanceId = tile.instanceId ?? gen.instanceId;
        tile.customName = tile.customName ?? gen.customName;
      } else {
        fallbackSeq++;
      }

      if (isRoadTile(tile.type) || tile.hasDrainage) {
        roadAndDrainageTileCount++;
      }

      const econ = computeTileEconomics(
        grid,
        tile,
        policies,
        metrics.pci,
        metrics.supplyChainIndex,
        laborSupplyForEcon,
        activeConcertMonths,
        difficulty
      );

      const entityRevenue = econ.grossOutputBillion;
      const entityCit = econ.citRevenueBillion;
      const entityPit = econ.pitRevenueBillion;
      const entitySurcharge = econ.spontaneousSurchargeBillion;
      const entityMaint = econ.maintenanceCostBillion;
      const entityNet = econ.netIncomeBillion;

      tile.revenue = entityRevenue;
      tile.taxCIT = entityCit;
      tile.taxPIT = entityPit;
      tile.maintenanceCost = entityMaint;
      tile.netIncome = entityNet;

      totalRevenue += entityRevenue;
      totalTaxCIT += entityCit;
      totalTaxPIT += entityPit;
      totalSpontaneousSurchargeTax += entitySurcharge;

      if (built && !isRoadTile(tile.type)) {
        rawBuildingMaint += entityMaint;
      } else {
        rawInfraMaint += entityMaint;
      }

      activeEntityCount++;

      const reqWorkers = econ.reqWorkersTotal;
      const assWorkers = econ.assignedWorkersTotal;

      const occupantsOrWorkers = isResidentialTile(tile.type)
        ? `${tile.currentOccupants}/${tile.maxCapacity} dân`
        : reqWorkers > 0
        ? `${assWorkers}/${reqWorkers} nhân sự`
        : isRoadTile(tile.type)
        ? 'Hạ tầng đường'
        : 'Cống thoát nước';

      entityBreakdown.push({
        instanceId: tile.instanceId,
        customName: tile.customName,
        tileType: tile.type,
        x,
        z,
        occupantsOrWorkers,
        revenue: entityRevenue,
        taxCIT: entityCit,
        taxPIT: entityPit,
        maintenanceCost: entityMaint,
        spontaneousSurchargeTax: entitySurcharge,
        isSpontaneous: econ.isSpontaneous,
        netIncome: entityNet,
      });
    }
  }

  const tollAndSidewalkRev = Number(
    ((metrics.tollboothRevenue ?? 0) + (metrics.sidewalkLicenseRevenue ?? 0)).toFixed(3)
  );
  const monthlyPropertyTax = Number((metrics.monthlyPropertyTax ?? 0).toFixed(3));
  const roundedSurcharge = Number(totalSpontaneousSurchargeTax.toFixed(3));
  const transitCost = Number((metrics.transitUpkeep ?? 0).toFixed(3));

  const welfareCost =
    metrics.population === 0
      ? 0
      : Number(
          (
            (policies.welfareLevel / 100) *
            (0.15 + metrics.population / 1500)
          ).toFixed(2)
        );
  const floodDamageCost = Number(
    (metrics.monthlyFloodDamageCost ?? metrics.floodedTileCount * 0.35).toFixed(2)
  );
  const welfareAndFloodCost = Number(
    (welfareCost + floodDamageCost).toFixed(2)
  );

  const pitSummary = computeMacroPitSummary(
    grid,
    policies,
    infraStatus.taxCollectionMultiplier,
    metrics.pci
  );
  const roundedRev = Number(
    (
      totalRevenue +
      tollAndSidewalkRev +
      monthlyPropertyTax +
      roundedSurcharge
    ).toFixed(2)
  );
  const roundedCit = Number((totalTaxCIT + tollAndSidewalkRev).toFixed(2));
  const roundedPit = Number(pitSummary.netPitRevenue.toFixed(2));
  const buildingMaintenanceCost = Number(rawBuildingMaint.toFixed(3));
  const infraMaintenanceCost = Number((rawInfraMaint + transitCost).toFixed(3));
  const roundedMaint = Number(
    (buildingMaintenanceCost + infraMaintenanceCost).toFixed(3)
  );
  const netIncome = Number(
    (
      roundedCit +
      roundedPit +
      monthlyPropertyTax +
      roundedSurcharge +
      fdiBonus -
      roundedMaint -
      welfareAndFloodCost
    ).toFixed(2)
  );

  const adminTaxNote = infraStatus.hasActivePublicAdmin
    ? 'Hiệu lực thu thuế 100% (UBND chống thất thoát)'
    : 'Thất thoát hành chính 12% (Thiếu UBND vận hành)';
  const propertyTaxNote =
    monthlyPropertyTax > 0
      ? `, Thuế BĐS +${formatVnd(monthlyPropertyTax)}`
      : '';
  const surchargeNote =
    roundedSurcharge > 0
      ? `, Phụ thu Tự phát +${formatVnd(roundedSurcharge)}`
      : '';

  return {
    id: `SETTLE-Y${year}-M${month}`,
    day: 30,
    month,
    year,
    season,
    entryType: 'monthly_settlement',
    summary: `Quyết toán cuối tháng T${month}/${year} (Ngày 30): Thu CIT +${formatVnd(roundedCit)}, Thu PIT +${formatVnd(roundedPit)}${propertyTaxNote}${surchargeNote} (${adminTaxNote}), Phí duy trì -${formatVnd(roundedMaint + welfareAndFloodCost)} · Ròng ${netIncome >= 0 ? '+' : ''}${formatVnd(netIncome)}`,
    totalRevenue: roundedRev,
    totalTaxCIT: roundedCit,
    totalTaxPIT: roundedPit,
    totalSpontaneousSurchargeTax: roundedSurcharge,
    totalMaintenanceCost: roundedMaint,
    buildingMaintenanceCost,
    infraMaintenanceCost,
    welfareAndFloodCost,
    fdiBonus,
    monthlyPropertyTax,
    monthlyLandUseRevenue: Number((metrics.monthlyLandUseRevenue ?? 0).toFixed(3)),
    monthlyBankNet: 0,
    netIncome,
    treasuryAfter,
    roadAndDrainageTileCount,
    activeEntityCount,
    entityBreakdown,
  };
}

// ============================================================================
// HỆ THỐNG NGÂN HÀNG ĐÔ THỊ (URBAN BANK: VAY VỐN ĐẦU TƯ & GỬI TIẾT KIỆM)
// ============================================================================

export function getLoanInterestRateByPci(pci: number): number {
  if (pci >= 75) return 0.8;
  if (pci >= 55) return 1.4;
  return 2.2;
}

export function getCreditRatingByPci(pci: number): {
  grade: string;
  label: string;
  ratePercent: number;
} {
  if (pci >= 75) {
    return { grade: 'AAA', label: 'Tín nhiệm Vàng (Ưu đãi thấp nhất)', ratePercent: 0.8 };
  }
  if (pci >= 55) {
    return { grade: 'BB+', label: 'Tín nhiệm Trung bình', ratePercent: 1.4 };
  }
  return { grade: 'C', label: 'Rủi ro cao (Lãi suất phạt)', ratePercent: 2.2 };
}

export function getDebtCapSpecByCityLevel(level: CityLevel | number): {
  baseDebtCap: number;
  maxActiveLoans: number;
} {
  switch (level) {
    case 1:
      return { baseDebtCap: 60, maxActiveLoans: 2 };
    case 2:
      return { baseDebtCap: 150, maxActiveLoans: 3 };
    case 3:
      return { baseDebtCap: 300, maxActiveLoans: 4 };
    case 4:
      return { baseDebtCap: 500, maxActiveLoans: 5 };
    case 5:
    default:
      return level >= 5
        ? { baseDebtCap: 800, maxActiveLoans: 6 }
        : { baseDebtCap: 60, maxActiveLoans: 2 };
  }
}

export function getPciDebtMultiplier(pci: number): number {
  if (pci >= 75) return 1.0;
  if (pci >= 55) return 0.75;
  return 0.45;
}

export function calculateMonthlyDebtService(loans: BankLoan[]): number {
  let total = 0;
  for (const loan of loans) {
    if (!loan || loan.remainingPrincipal <= 0) continue;
    const interest = loan.remainingPrincipal * (loan.monthlyRatePercent / 100);
    const principalPayment =
      loan.remainingMonths <= 1
        ? loan.remainingPrincipal
        : Math.min(
            loan.remainingPrincipal,
            loan.principal / Math.max(1, loan.totalMonths)
          );
    total += principalPayment + interest;
  }
  return Number(total.toFixed(4));
}

export function getConstructionSurchargePercent(
  totalDebt: number,
  effectiveDebtCap: number
): number {
  if (totalDebt <= 0) return 0;
  const ratio = totalDebt / Math.max(1, effectiveDebtCap);
  if (ratio > 0.9) return 15;
  if (ratio > 0.7) return 8;
  return 0;
}

export function getSteppedLoanInterestRate(
  pci: number,
  activeLoanCount: number
): {
  baseRatePercent: number;
  steppedPenaltyPercent: number;
  effectiveRatePercent: number;
} {
  const baseRatePercent = getLoanInterestRateByPci(pci);
  const steppedPenaltyPercent =
    activeLoanCount >= 2
      ? Number(((activeLoanCount - 1) * 0.2).toFixed(2))
      : 0;
  return {
    baseRatePercent,
    steppedPenaltyPercent,
    effectiveRatePercent: Number(
      (baseRatePercent + steppedPenaltyPercent).toFixed(2)
    ),
  };
}

export function getCreditLimitInfo(state: CityGameState): CreditLimitInfo {
  const cityLevel = (state.cityLevel ?? 1) as CityLevel;
  const pci = state.metrics?.pci ?? 50;
  const { baseDebtCap, maxActiveLoans } = getDebtCapSpecByCityLevel(cityLevel);
  const pciMultiplier = getPciDebtMultiplier(pci);
  const effectiveDebtCap = Math.floor(baseDebtCap * pciMultiplier);
  const loans = state.loans ?? [];
  const activeLoanCount = loans.length;
  const totalDebt = Number(
    loans.reduce((sum, l) => sum + Math.max(0, l.remainingPrincipal ?? 0), 0).toFixed(4)
  );
  const remainingBorrowCapacity = Number(
    Math.max(0, effectiveDebtCap - totalDebt).toFixed(4)
  );
  const debtRatio = Number(
    (totalDebt / Math.max(1, effectiveDebtCap)).toFixed(4)
  );
  const grossMonthlyTaxRevenue = Number(
    Math.max(0, state.metrics?.monthlyRevenue ?? 0).toFixed(4)
  );
  const monthlyDebtService = calculateMonthlyDebtService(loans);
  const maxAllowedDebtService = Number(
    (grossMonthlyTaxRevenue * 0.45).toFixed(4)
  );
  const dsrRatioPercent =
    grossMonthlyTaxRevenue > 0
      ? Number(((monthlyDebtService / grossMonthlyTaxRevenue) * 100).toFixed(1))
      : monthlyDebtService > 0
      ? 999
      : 0;

  const rateInfo = getSteppedLoanInterestRate(pci, activeLoanCount);
  const constructionSurchargePercent = getConstructionSurchargePercent(
    totalDebt,
    effectiveDebtCap
  );

  return {
    cityLevel,
    pci,
    baseDebtCap,
    pciMultiplier,
    effectiveDebtCap,
    maxActiveLoans,
    totalDebt,
    activeLoanCount,
    remainingBorrowCapacity,
    debtRatio,
    grossMonthlyTaxRevenue,
    monthlyDebtService,
    maxAllowedDebtService,
    dsrRatioPercent,
    baseMonthlyRatePercent: rateInfo.baseRatePercent,
    nextLoanRatePercent: rateInfo.effectiveRatePercent,
    steppedRatePenaltyPercent: rateInfo.steppedPenaltyPercent,
    constructionSurchargePercent,
    needsRestructuring: activeLoanCount > maxActiveLoans,
  };
}

export function evaluateNewLoanEligibility(
  state: CityGameState,
  amount: number,
  months: 6 | 12,
  bypassLevelLock = false
): LoanEligibilityResult {
  const credit = getCreditLimitInfo(state);
  const newMonthlyPayment =
    amount > 0
      ? Number(
          (
            amount / months +
            amount * (credit.nextLoanRatePercent / 100)
          ).toFixed(4)
        )
      : 0;
  const projectedDebtService = Number(
    (credit.monthlyDebtService + newMonthlyPayment).toFixed(4)
  );

  if (!bypassLevelLock && credit.cityLevel < 2) {
    return {
      allowed: false,
      reason: 'Ngân hàng Đô thị mở khóa từ City Level 2 (150 dân).',
      effectiveRatePercent: credit.nextLoanRatePercent,
      newMonthlyPayment,
      projectedDebtService,
    };
  }
  if (amount <= 0) {
    return {
      allowed: false,
      reason: 'Số tiền vay không hợp lệ.',
      effectiveRatePercent: credit.nextLoanRatePercent,
      newMonthlyPayment,
      projectedDebtService,
    };
  }
  if (credit.activeLoanCount >= credit.maxActiveLoans) {
    return {
      allowed: false,
      reason: credit.needsRestructuring
        ? `Đang có ${credit.activeLoanCount}/${credit.maxActiveLoans} khoản vay (save cũ) — Vui lòng Tái cơ cấu & Giãn nợ trước.`
        : `Đã đạt trần ${credit.activeLoanCount}/${credit.maxActiveLoans} khoản vay tối đa của Level ${credit.cityLevel}.`,
      effectiveRatePercent: credit.nextLoanRatePercent,
      newMonthlyPayment,
      projectedDebtService,
    };
  }
  if (
    credit.totalDebt >= credit.effectiveDebtCap ||
    credit.totalDebt + amount > credit.effectiveDebtCap + 0.0001
  ) {
    return {
      allowed: false,
      reason: `Vượt trần nợ hiệu lực ${formatVnd(credit.effectiveDebtCap, true)} (Dư nợ hiện tại: ${formatVnd(credit.totalDebt, true)}).`,
      effectiveRatePercent: credit.nextLoanRatePercent,
      newMonthlyPayment,
      projectedDebtService,
    };
  }
  if (projectedDebtService > credit.maxAllowedDebtService + 0.0001) {
    return {
      allowed: false,
      reason: `Khóa DSR 45%: Trả nợ (${formatVnd(projectedDebtService, true)}/th) vượt ngưỡng 45% thu ngân sách (${formatVnd(credit.maxAllowedDebtService, true)}/th).`,
      effectiveRatePercent: credit.nextLoanRatePercent,
      newMonthlyPayment,
      projectedDebtService,
    };
  }

  return {
    allowed: true,
    reason: null,
    effectiveRatePercent: credit.nextLoanRatePercent,
    newMonthlyPayment,
    projectedDebtService,
  };
}

export interface BankOperationResult {
  nextState: CityGameState;
  success: boolean;
  message: string;
}

export function takeBankLoan(
  state: CityGameState,
  amount: number,
  months: 6 | 12,
  bypassLevelLock = false
): BankOperationResult {
  const eligibility = evaluateNewLoanEligibility(
    state,
    amount,
    months,
    bypassLevelLock
  );
  if (!eligibility.allowed) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `🔒 Không thể giải ngân khoản vay: ${eligibility.reason}`,
      },
      success: false,
      message: eligibility.reason ?? 'Không đủ điều kiện vay vốn.',
    };
  }

  const ratePercent = eligibility.effectiveRatePercent;
  const newLoan: BankLoan = {
    id: `LOAN-Y${state.year}-M${state.month}-D${state.day}-${((state.loans?.length ?? 0) + 1)}-${Date.now().toString(36).slice(-3)}`,
    principal: amount,
    remainingPrincipal: amount,
    monthlyRatePercent: ratePercent,
    totalMonths: months,
    remainingMonths: months,
  };

  const nextTreasury = Number((state.treasury + amount).toFixed(4));
  const nextLoans = [...(state.loans ?? []), newLoan];
  const nextMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty
  );

  const entry: LedgerEntry = {
    id: `BANK-LOAN-${newLoan.id}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Ngân hàng Đô thị: Giải ngân vay +${formatVnd(amount, true)} (kỳ hạn ${months} tháng · ${ratePercent}%/tháng)`,
    totalRevenue: amount,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: 0,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: amount,
    netIncome: amount,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), entry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const loanGrantedState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    loans: nextLoans,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `🏦 Ngân hàng Đô thị giải ngân gói vay +${formatVnd(amount, true)} (${months} tháng, lãi suất ${ratePercent}%/tháng theo PCI ${state.metrics.pci}).`,
  };
  const crisisRes = evaluateImmediateCrisisClear(loanGrantedState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Đã vay +${formatVnd(amount, true)} thành công`,
  };
}

export function restructureAllLoans(
  state: CityGameState
): BankOperationResult {
  const existingLoans = state.loans ?? [];
  const creditInfo = getCreditLimitInfo(state);
  if (existingLoans.length <= creditInfo.maxActiveLoans) {
    return {
      nextState: state,
      success: false,
      message: 'Số khoản vay hiện tại chưa vượt quá giới hạn tối đa để tái cơ cấu.',
    };
  }

  const consolidatedPrincipal = Number(
    existingLoans
      .reduce((sum, l) => sum + Math.max(0, l.remainingPrincipal ?? 0), 0)
      .toFixed(4)
  );
  if (consolidatedPrincipal <= 0) {
    return {
      nextState: {
        ...state,
        loans: [],
      },
      success: true,
      message: 'Đã xóa các khoản vay có dư nợ bằng 0.',
    };
  }

  const baseRate = getLoanInterestRateByPci(state.metrics.pci);
  const consolidatedLoan: BankLoan = {
    id: `LOAN-RESTRUCT-Y${state.year}-M${state.month}-D${state.day}-${Date.now().toString(36).slice(-3)}`,
    principal: consolidatedPrincipal,
    remainingPrincipal: consolidatedPrincipal,
    monthlyRatePercent: baseRate,
    totalMonths: 24,
    remainingMonths: 24,
  };

  const entry: LedgerEntry = {
    id: `BANK-RESTRUCT-${consolidatedLoan.id}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Ngân hàng Đô thị: Tái cơ cấu & giãn nợ ${existingLoans.length} khoản vay thành 1 khoản 24 tháng (${formatVnd(consolidatedPrincipal, true)} · ${baseRate}%/tháng)`,
    totalRevenue: 0,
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
    netIncome: 0,
    treasuryAfter: state.treasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), entry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const nextState: CityGameState = {
    ...state,
    loans: [consolidatedLoan],
    globalLedger: nextGlobalLedger,
    lastEventBanner: `🏦 Đã Tái Cơ Cấu & Giãn Nợ ${existingLoans.length} khoản vay thành 1 hợp đồng 24 tháng (${formatVnd(consolidatedPrincipal, true)} · ${baseRate}%/tháng)${consolidatedPrincipal >= creditInfo.effectiveDebtCap ? ' · Khóa vay mới do dư nợ vẫn chạm trần tín dụng.' : '.'}`,
  };

  return {
    nextState,
    success: true,
    message: `Đã gộp ${existingLoans.length} khoản vay thành 1 khoản 24 tháng`,
  };
}

export function repayBankLoanEarly(
  state: CityGameState,
  loanId: string
): BankOperationResult {
  const existingLoans = state.loans ?? [];
  const target = existingLoans.find((l) => l.id === loanId);
  if (!target) {
    return {
      nextState: state,
      success: false,
      message: 'Không tìm thấy khoản vay cần tất toán.',
    };
  }

  const payoff = Number(target.remainingPrincipal.toFixed(4));
  if (state.treasury < payoff) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Ngân sách không đủ để tất toán sớm! Cần ${formatVnd(payoff, true)} nhưng hiện chỉ có ${formatVnd(state.treasury, true)}.`,
      },
      success: false,
      message: 'Ngân sách không đủ để tất toán sớm.',
    };
  }

  const nextTreasury = Number((state.treasury - payoff).toFixed(4));
  const nextLoans = existingLoans.filter((l) => l.id !== loanId);
  const nextMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty
  );

  const entry: LedgerEntry = {
    id: `BANK-REPAY-${loanId}-${state.day}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Ngân hàng Đô thị: Tất toán sớm khoản vay ${loanId} (-${formatVnd(payoff, true)})`,
    totalRevenue: 0,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: payoff,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: -payoff,
    netIncome: -payoff,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), entry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const repaidState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    loans: nextLoans,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `🏦 Đã tất toán sớm khoản vay (-${formatVnd(payoff, true)})${target.collateralTile ? ` · Giải chấp ô đất (${target.collateralTile.x + 1}, ${target.collateralTile.z + 1})` : ''}.`,
  };
  const crisisRes = evaluateImmediateCrisisClear(repaidState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Tất toán sớm thành công (-${formatVnd(payoff, true)})`,
  };
}

export function createBankDeposit(
  state: CityGameState,
  amount: number,
  months: 6 | 12,
  bypassLevelLock = false
): BankOperationResult {
  if (!bypassLevelLock && (state.cityLevel ?? 1) < 2) {
    return {
      nextState: state,
      success: false,
      message: 'Ngân hàng Đô thị mở khóa từ City Level 2 (150 dân).',
    };
  }
  if ((state.loans ?? []).length > 0) {
    return {
      nextState: {
        ...state,
        lastEventBanner:
          '🔒 Không thể mở sổ tiết kiệm mới khi thành phố đang còn khoản vay chưa tất toán (chống chênh lệch lãi suất)!',
      },
      success: false,
      message: 'Không thể gửi tiết kiệm khi đang có khoản vay chưa trả.',
    };
  }
  if ((state.deposits ?? []).length >= MAX_SAVINGS_ACCOUNTS) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `🔒 Đã đạt giới hạn tối đa ${MAX_SAVINGS_ACCOUNTS}/${MAX_SAVINGS_ACCOUNTS} sổ tiết kiệm! Hãy Tất toán & Đóng bớt sổ cũ trước khi mở sổ mới.`,
      },
      success: false,
      message: `Đã đạt trần tối đa ${MAX_SAVINGS_ACCOUNTS} sổ tiết kiệm.`,
    };
  }
  if (amount <= 0 || state.treasury < amount) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Ngân sách không đủ! Cần ${formatVnd(amount, true)} để gửi tiết kiệm nhưng hiện chỉ có ${formatVnd(state.treasury, true)}.`,
      },
      success: false,
      message: 'Ngân sách không đủ để gửi tiết kiệm.',
    };
  }

  // BK02: Lãi suất trọn kỳ 5,1% (6 tháng) / 8,1% (12 tháng), quy đổi theo tháng.
  const termRatePercent = months === 12 ? 8.1 : 5.1;
  const monthlyRatePercent = Number((termRatePercent / months).toFixed(4));
  const newDeposit: BankDeposit = {
    id: `DEP-Y${state.year}-M${state.month}-D${state.day}-${((state.deposits?.length ?? 0) + 1)}-${Date.now().toString(36).slice(-3)}`,
    amount,
    monthlyRatePercent,
    totalMonths: months,
    remainingMonths: months,
    accruedInterest: 0,
  };

  const nextTreasury = Number((state.treasury - amount).toFixed(4));
  const nextDeposits = [...(state.deposits ?? []), newDeposit];
  const nextMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty
  );

  const entry: LedgerEntry = {
    id: `BANK-DEP-${newDeposit.id}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Ngân hàng Đô thị: Mở sổ tiết kiệm ${formatVnd(amount, true)} (${months} tháng · lãi trọn kỳ ${termRatePercent}%)`,
    totalRevenue: 0,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: amount,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: -amount,
    netIncome: -amount,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), entry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  return {
    nextState: {
      ...state,
      treasury: nextTreasury,
      deposits: nextDeposits,
      metrics: nextMetrics,
      globalLedger: nextGlobalLedger,
      lastEventBanner: `🏦 Đã gửi tiết kiệm ${formatVnd(amount, true)} kỳ hạn ${months} tháng (lãi trọn kỳ ${termRatePercent}%).`,
    },
    success: true,
    message: `Đã gửi tiết kiệm ${formatVnd(amount, true)}`,
  };
}

export function withdrawDepositEarly(
  state: CityGameState,
  depositId: string
): BankOperationResult {
  const existingDeposits = state.deposits ?? [];
  const target = existingDeposits.find((d) => d.id === depositId);
  if (!target) {
    return {
      nextState: state,
      success: false,
      message: 'Không tìm thấy sổ tiết kiệm cần rút.',
    };
  }

  // BK02: Rút trước hạn chỉ nhận 0,1% của số vốn, mất toàn bộ lãi kỳ hạn.
  const earlyInterest = Number((target.amount * 0.001).toFixed(4));
  const totalPayout = Number((target.amount + earlyInterest).toFixed(4));

  const nextTreasury = Number((state.treasury + totalPayout).toFixed(4));
  const nextDeposits = existingDeposits.filter((d) => d.id !== depositId);
  const nextMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty
  );

  const entry: LedgerEntry = {
    id: `BANK-WDR-${depositId}-${state.day}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Ngân hàng Đô thị: Rút tiết kiệm trước hạn (+${formatVnd(totalPayout, true)} · chỉ nhận 0,1% vốn)`,
    totalRevenue: totalPayout,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: 0,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: totalPayout,
    netIncome: totalPayout,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), entry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const withdrawnState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    deposits: nextDeposits,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `🏦 Đã rút sổ tiết kiệm trước hạn: nhận về +${formatVnd(totalPayout, true)} (gốc ${formatVnd(target.amount, true)} + 0,1% vốn ${formatVnd(earlyInterest, true)}).`,
  };
  const crisisRes = evaluateImmediateCrisisClear(withdrawnState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Rút tiết kiệm thành công (+${formatVnd(totalPayout, true)})`,
  };
}

/**
 * MUP01-TRADE: Tất toán và đóng sổ tiết kiệm ngay (hoặc đáo hạn) để giải phóng slot trong giới hạn 20 sổ.
 */
export function settleAndCloseDeposit(
  state: CityGameState,
  depositId: string
): BankOperationResult {
  return withdrawDepositEarly(state, depositId);
}

/**
 * DeP-FN02: Gói Trợ cấp Cứu trợ Thiên tai Trung ương (2 Tỷ VNĐ không hoàn lại, tối đa 1 lần/năm/vùng).
 */
export function evaluateDisasterReliefGrantEligibility(state: CityGameState): {
  eligible: boolean;
  reason: string | null;
} {
  if (state.lastDisasterGrantYear === state.year) {
    return {
      eligible: false,
      reason: `Vùng này đã nhận Gói Cứu trợ Thiên tai Trung ương trong năm ${state.year} (tối đa 1 lần/năm/vùng).`,
    };
  }
  const isNextMonthFlood =
    state.day >= 20 && (state.month === 5 || state.month === 9);
  const isDangerSeason =
    state.season === 'monsoon' || state.season === 'high_tide' || isNextMonthFlood;
  const hasUnprotected =
    (state.metrics.unprotectedUrbanTileCount ?? 0) >= 1 ||
    (state.metrics.floodedTileCount ?? 0) >= 1;

  if (!isDangerSeason && !hasUnprotected) {
    return {
      eligible: false,
      reason:
        'Chỉ mở khóa khi bước vào Mùa Mưa Bão / Triều Cường, cảnh báo sớm N20/30 hoặc có ít nhất 1 ô đô thị chưa có cống bảo vệ.',
    };
  }
  return { eligible: true, reason: null };
}

export function claimDisasterReliefGrant(
  state: CityGameState
): BankOperationResult {
  const check = evaluateDisasterReliefGrantEligibility(state);
  if (!check.eligible) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `🔒 Chưa đủ điều kiện nhận Trợ cấp Thiên tai: ${check.reason}`,
      },
      success: false,
      message: check.reason ?? 'Chưa đủ điều kiện nhận gói cứu trợ.',
    };
  }

  const grantAmount = DISASTER_RELIEF_GRANT_BILLION;
  const nextTreasury = Number((state.treasury + grantAmount).toFixed(4));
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
    state.cityLevel ?? 1
  );

  const entry: LedgerEntry = {
    id: `GRANT-Y${state.year}-M${state.month}-D${state.day}-${state.activeRegion.rx}x${state.activeRegion.rz}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `Trợ cấp Cứu trợ Thiên tai Trung ương: +${formatVnd(grantAmount, true)} (Không hoàn lại · Năm ${state.year})`,
    totalRevenue: grantAmount,
    totalTaxCIT: 0,
    totalTaxPIT: 0,
    totalMaintenanceCost: 0,
    buildingMaintenanceCost: 0,
    infraMaintenanceCost: 0,
    welfareAndFloodCost: 0,
    fdiBonus: 0,
    monthlyPropertyTax: 0,
    monthlyLandUseRevenue: 0,
    monthlyBankNet: grantAmount,
    netIncome: grantAmount,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 1,
    entityBreakdown: [],
  };
  const nextGlobalLedger = [...(state.globalLedger ?? []), entry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  const rawNextState: CityGameState = {
    ...state,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    lastDisasterGrantYear: state.year,
    metrics: nextMetrics,
    globalLedger: nextGlobalLedger,
    lastEventBanner: `🛡️ ĐÃ GIẢI NGÂN GÓI CỨU TRỢ THIÊN TAI TRUNG ƯƠNG: +${formatVnd(grantAmount, true)} (không hoàn lại) vào Ngân sách!`,
  };
  const crisisRes = evaluateImmediateCrisisClear(rawNextState);

  return {
    nextState: crisisRes.nextState,
    success: true,
    message: `Đã nhận +${formatVnd(grantAmount, true)} Trợ cấp Thiên tai Trung ương`,
  };
}

/**
 * Hàm thuần túy kiểm tra toàn bộ ngưỡng khủng hoảng hiện hành:
 * 1) Ngân sách, 2) An sinh & Hạnh phúc, 3) Quá tải Điện/Nước, 4) Ngập úng, 5) Thiếu hụt vận hành.
 */
export function computeCityCrisisEvaluation(
  state: CityGameState
): CityCrisisEvaluation {
  const m = state.metrics;
  const consecutiveNegBudget = state.consecutiveNegativeBudgetMonths ?? 0;
  const isCashflowReady = m.netBalance >= 0 || state.treasury >= 0;
  const budgetBreached = consecutiveNegBudget >= 2 && !isCashflowReady;

  const welfareBreached = m.socialStability < 20;
  const happinessBreached = m.happiness < 30;
  const isWelfareHappyReady = m.happiness >= 45 && m.socialStability >= 45;
  const isBudgetWelfareReady =
    m.happiness >= 45 && m.socialStability >= 30;

  const isFloodCleared = m.drainageCoverage >= 80 && m.floodedTileCount === 0;
  const floodBreached = m.floodedTileCount > 0 && m.drainageCoverage < 80;

  const utilityLoad = m.utilityLoadPercent ?? 0;
  const utilityOverloaded = Boolean(m.isUtilityOverloaded) || utilityLoad > 100;
  const utilitySevereBreached =
    ((m.utilityActiveStations ?? 0) > 0 && utilityLoad > 125) ||
    ((m.utilityDemandPop ?? 0) >= 250 && utilityOverloaded) ||
    utilityLoad > 150;
  const isUtilitySafe = !utilitySevereBreached;

  const totalJobSlots = m.labor?.totalJobSlots ?? 0;
  const totalEmployed = m.labor?.totalEmployed ?? 0;
  const staffShortageBuildings = m.staffShortageBuildings ?? 0;
  const operationalShortage = staffShortageBuildings > 0;
  const operationalSevereBreached =
    staffShortageBuildings >= 5 ||
    (totalJobSlots >= 20 && totalEmployed / Math.max(1, totalJobSlots) < 0.5);
  const isOperationalSafe = !operationalSevereBreached;

  const emptyCityDrainageGuard =
    m.population === 0 && m.drainageCoverage < 80;

  const activeBreaches: string[] = [];
  if (budgetBreached) {
    activeBreaches.push('Ngân sách âm 2+ tháng và dòng tiền chưa dương');
  }
  if (welfareBreached) {
    activeBreaches.push(`An sinh thấp (${Math.round(m.socialStability)}% < 20%)`);
  }
  if (happinessBreached) {
    activeBreaches.push(`Hạnh phúc thấp (${Math.round(m.happiness)}% < 30%)`);
  }
  if (floodBreached) {
    activeBreaches.push(`Ngập úng ${m.floodedTileCount} phân khu (Phủ cống ${m.drainageCoverage}%)`);
  }
  if (utilitySevereBreached) {
    activeBreaches.push(`Quá tải Điện/Nước nghiêm trọng (${Math.round(utilityLoad)}%)`);
  }
  if (operationalSevereBreached) {
    activeBreaches.push(`Thiếu hụt nhân sự vận hành (${staffShortageBuildings} công trình)`);
  }

  const hasActiveCrisisCondition = activeBreaches.length > 0;

  const blockingReasons: string[] = [];
  if (state.isCrisis) {
    if (emptyCityDrainageGuard) {
      blockingReasons.push('Đô thị trống chưa đạt 80% độ phủ cống thoát nước');
    }
    if (budgetBreached || (state.crisisType === 'budget' && !isCashflowReady)) {
      blockingReasons.push('Ngân sách âm và dòng tiền tháng chưa dương');
    }
    if (state.crisisType === 'flood') {
      if (!isFloodCleared) {
        blockingReasons.push('Chưa giải quyết hết ngập úng hoặc phủ cống < 80%');
      }
      if (m.population > 0 && !isWelfareHappyReady) {
        blockingReasons.push('An sinh & Hạnh phúc chưa đạt ngưỡng phục hồi (≥ 45%)');
      }
    } else if (state.crisisType === 'budget') {
      if (!isBudgetWelfareReady) {
        blockingReasons.push('An sinh (≥ 30%) hoặc Hạnh phúc (≥ 45%) chưa phục hồi');
      }
      if (m.floodedTileCount > 0 && !isFloodCleared) {
        blockingReasons.push('Còn khu vực ngập úng chưa khắc phục');
      }
    } else {
      if (!isWelfareHappyReady) {
        blockingReasons.push('An sinh & Hạnh phúc chưa đạt ngưỡng phục hồi (≥ 45%)');
      }
      if (m.floodedTileCount > 0 && !isFloodCleared) {
        blockingReasons.push('Còn khu vực ngập úng chưa khắc phục');
      }
      if (!isFloodCleared && !isCashflowReady) {
        blockingReasons.push('Chưa đạt phủ cống ≥ 80% hoặc cân bằng ngân sách dương');
      }
    }
    if (!isUtilitySafe) {
      blockingReasons.push(`Quá tải Điện/Nước nghiêm trọng (${Math.round(utilityLoad)}%)`);
    }
    if (!isOperationalSafe) {
      blockingReasons.push(`Thiếu hụt vận hành nghiêm trọng (${staffShortageBuildings} công trình)`);
    }
  }

  const shouldClearCrisis = Boolean(state.isCrisis) && blockingReasons.length === 0;
  const inCrisis = Boolean(state.isCrisis) && !shouldClearCrisis;
  const resolvedCrisisType = inCrisis
    ? state.crisisType ??
      (floodBreached
        ? 'flood'
        : budgetBreached
        ? 'budget'
        : 'welfare')
    : undefined;

  return {
    inCrisis,
    hasActiveCrisisCondition,
    shouldClearCrisis,
    crisisType: resolvedCrisisType,
    checks: {
      budgetBreached,
      welfareBreached,
      happinessBreached,
      utilityOverloaded,
      utilitySevereBreached,
      floodBreached,
      operationalShortage,
      operationalSevereBreached,
      emptyCityDrainageGuard,
    },
    recoveryChecks: {
      isWelfareHappyReady,
      isCashflowReady,
      isFloodCleared,
      isUtilitySafe,
      isOperationalSafe,
    },
    blockingReasons,
    activeBreaches,
  };
}

/**
 * CrU01: Kiểm tra giải trừ Khủng hoảng tức thì (không chờ ngày 30 cuối tháng).
 * Gỡ ngay IsCrisis, xóa án phạt PCI & Di cư khi đạt ngưỡng phục hồi.
 */
export function evaluateImmediateCrisisClear(state: CityGameState): {
  nextState: CityGameState;
  cleared: boolean;
} {
  if (!state.isCrisis) {
    return { nextState: state, cleared: false };
  }

  const evalRes = computeCityCrisisEvaluation(state);
  if (!evalRes.shouldClearCrisis) {
    return { nextState: state, cleared: false };
  }

  const cleanMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    0,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  return {
    nextState: {
      ...state,
      isCrisis: false,
      crisisType: undefined,
      crisisTimer: 0,
      crisisMonthsElapsed: 0,
      consecutiveNegativeBudgetMonths: state.treasury < 0 ? 1 : 0,
      metrics: cleanMetrics,
      lastEventBanner:
        '✨ ĐÃ GIẢI TRỪ KHỦNG HOẢNG TỨC THÌ: Gỡ bỏ ngay án phạt PCI & Di cư, đô thị ổn định trở lại!',
    },
    cleared: true,
  };
}

// ============================================================================
// CE02: GIAO THƯƠNG LIÊN VÙNG (INTER-REGIONAL TRADE ROUTES)
// ============================================================================

export interface EvaluatedTradeRouteStatus {
  routeId: string;
  isFlowing: boolean;
  reason: string;
  exportedAmountLabel: string;
  exportRevenueBillion: number;
  transportFeeBillion: number;
}

export interface RegionalTradeSummary {
  routeStatuses: Record<string, EvaluatedTradeRouteStatus>;
  perRegionBonuses: Record<
    string,
    RegionTradeBonusInput & {
      exportRevenueBillion: number;
      transportFeeBillion: number;
    }
  >;
  totalTradeExportRevenue: number;
  totalTradeImportFee: number;
  netTradeBalance: number;
}

export function calculateRegionalTradeSummary(
  regionGrids: Record<string, TileData[][]>,
  unlockedRegions: string[],
  tradeRoutes: InterRegionTradeRoute[] = [],
  policies: MacroPolicies,
  season: SeasonType,
  activeConcertMonths: number,
  treasury: number,
  crisisMonthsElapsed: number,
  difficulty: DifficultyLevel = 'hard'
): RegionalTradeSummary {
  const perRegionBonuses: RegionalTradeSummary['perRegionBonuses'] = {};
  for (const key of unlockedRegions) {
    perRegionBonuses[key] = {
      importedPowerPop: 0,
      importedPowerBuildings: 0,
      supplyChainBonus: 0,
      foodBonusPop: 0,
      exportRevenueBillion: 0,
      transportFeeBillion: 0,
    };
  }

  const routeStatuses: Record<string, EvaluatedTradeRouteStatus> = {};
  if (!tradeRoutes || tradeRoutes.length === 0 || unlockedRegions.length < 2) {
    return {
      routeStatuses,
      perRegionBonuses,
      totalTradeExportRevenue: 0,
      totalTradeImportFee: 0,
      netTradeBalance: 0,
    };
  }

  // Tính thặng dư an toàn của từng vùng trước khi phân phối xuất khẩu
  const regionPools: Record<
    string,
    {
      safePopSurplus: number;
      safeBldgSurplus: number;
      safeFoodSurplus: number;
      hasIndustrySurplus: boolean;
      industryExportPotential: number;
    }
  > = {};

  for (const key of unlockedRegions) {
    const grid = regionGrids[key];
    if (!grid) continue;
    const baseMetrics = calculateMacroEconomy(
      grid,
      policies,
      season,
      activeConcertMonths,
      treasury,
      crisisMonthsElapsed,
      difficulty
    );

    // Giữ lại tối thiểu 15% biên an toàn để vùng xuất khẩu KHÔNG BAO GIỜ bị đẩy vào quá tải/thiếu hụt
    const safePopSurplus = Math.max(
      0,
      (baseMetrics.utilityCapacityPop ?? 0) -
        Math.ceil((baseMetrics.utilityDemandPop ?? 0) * 1.15)
    );
    const safeBldgSurplus = Math.max(
      0,
      (baseMetrics.utilityCapacityBuildings ?? 0) -
        Math.ceil((baseMetrics.utilityDemandBuildings ?? 0) * 1.15)
    );
    const safeFoodSurplus = Math.max(
      0,
      (baseMetrics.foodCapacityPop ?? 0) - Math.ceil(baseMetrics.population * 1.1)
    );

    let activeIndustryOutput = 0;
    for (let z = 0; z < grid.length; z++) {
      for (let x = 0; x < grid[z].length; x++) {
        const t = grid[z][x];
        if (
          (t.type === 'ind_food' || t.type === 'ind_factory' || t.type === 'ind_fdi') &&
          t.constructionRemainingDays === 0 &&
          !t.isFlooded
        ) {
          const req =
            t.requiredWorkers.unskilled +
            t.requiredWorkers.skilled +
            t.requiredWorkers.educated;
          const ass =
            t.assignedWorkers.unskilled +
            t.assignedWorkers.skilled +
            t.assignedWorkers.educated;
          if (req === 0 || ass / req >= 0.5) {
            activeIndustryOutput += t.revenue ?? 0;
          }
        }
      }
    }

    regionPools[key] = {
      safePopSurplus,
      safeBldgSurplus,
      safeFoodSurplus,
      hasIndustrySurplus:
        activeIndustryOutput > 0 && !baseMetrics.isUtilityOverloaded,
      industryExportPotential: activeIndustryOutput,
    };
  }

  let totalTradeExportRevenue = 0;
  let totalTradeImportFee = 0;

  for (const route of tradeRoutes) {
    if (!route.active) {
      routeStatuses[route.id] = {
        routeId: route.id,
        isFlowing: false,
        reason: 'Tuyến đang tạm dừng',
        exportedAmountLabel: '0',
        exportRevenueBillion: 0,
        transportFeeBillion: 0,
      };
      continue;
    }

    if (
      route.fromRegionKey === route.toRegionKey ||
      !unlockedRegions.includes(route.fromRegionKey) ||
      !unlockedRegions.includes(route.toRegionKey) ||
      !regionPools[route.fromRegionKey]
    ) {
      routeStatuses[route.id] = {
        routeId: route.id,
        isFlowing: false,
        reason: 'Vùng nguồn hoặc đích chưa hợp lệ',
        exportedAmountLabel: '0',
        exportRevenueBillion: 0,
        transportFeeBillion: 0,
      };
      continue;
    }

    const pool = regionPools[route.fromRegionKey];
    const fromBonus = perRegionBonuses[route.fromRegionKey];
    const toBonus = perRegionBonuses[route.toRegionKey];

    if (route.resourceType === 'power_water') {
      const xferPop = Math.min(400, pool.safePopSurplus);
      const xferBldg = Math.min(25, pool.safeBldgSurplus);
      if (xferPop < 50 && xferBldg < 5) {
        routeStatuses[route.id] = {
          routeId: route.id,
          isFlowing: false,
          reason: 'Vùng xuất chưa đủ thặng dư Điện/Nước an toàn',
          exportedAmountLabel: '0',
          exportRevenueBillion: 0,
          transportFeeBillion: 0,
        };
        continue;
      }

      pool.safePopSurplus -= xferPop;
      pool.safeBldgSurplus -= xferBldg;
      toBonus.importedPowerPop = (toBonus.importedPowerPop ?? 0) + xferPop;
      toBonus.importedPowerBuildings =
        (toBonus.importedPowerBuildings ?? 0) + xferBldg;

      const exportRev = 0.16;
      const transportFee = 0.04;
      fromBonus.exportRevenueBillion += exportRev;
      toBonus.transportFeeBillion += transportFee;
      totalTradeExportRevenue += exportRev;
      totalTradeImportFee += transportFee;

      routeStatuses[route.id] = {
        routeId: route.id,
        isFlowing: true,
        reason: 'Đang truyền tải Điện/Nước thặng dư',
        exportedAmountLabel: `+${xferPop} dân / +${xferBldg} CT`,
        exportRevenueBillion: exportRev,
        transportFeeBillion: transportFee,
      };
    } else if (route.resourceType === 'agri') {
      const xferFood = Math.min(180, pool.safeFoodSurplus);
      if (xferFood < 60) {
        routeStatuses[route.id] = {
          routeId: route.id,
          isFlowing: false,
          reason: 'Vùng xuất chưa đủ thặng dư Nông/Thủy sản',
          exportedAmountLabel: '0',
          exportRevenueBillion: 0,
          transportFeeBillion: 0,
        };
        continue;
      }

      pool.safeFoodSurplus -= xferFood;
      toBonus.foodBonusPop = (toBonus.foodBonusPop ?? 0) + xferFood;
      toBonus.supplyChainBonus = Math.min(
        25,
        (toBonus.supplyChainBonus ?? 0) + 10
      );

      const exportRev = Number(
        (0.14 + 0.8 * (policies.citAgri / 100)).toFixed(3)
      );
      const transportFee = 0.03;
      fromBonus.exportRevenueBillion += exportRev;
      toBonus.transportFeeBillion += transportFee;
      totalTradeExportRevenue += exportRev;
      totalTradeImportFee += transportFee;

      routeStatuses[route.id] = {
        routeId: route.id,
        isFlowing: true,
        reason: 'Đang xuất khẩu Nông/Thủy sản',
        exportedAmountLabel: `+${xferFood} suất ăn · +10% Chuỗi cung`,
        exportRevenueBillion: exportRev,
        transportFeeBillion: transportFee,
      };
    } else if (route.resourceType === 'industry') {
      if (!pool.hasIndustrySurplus) {
        routeStatuses[route.id] = {
          routeId: route.id,
          isFlowing: false,
          reason: 'Vùng xuất chưa có nhà máy CN đủ nhân sự & điện',
          exportedAmountLabel: '0',
          exportRevenueBillion: 0,
          transportFeeBillion: 0,
        };
        continue;
      }

      toBonus.supplyChainBonus = Math.min(
        25,
        (toBonus.supplyChainBonus ?? 0) + 12
      );
      const exportRev = Number(
        (
          0.18 +
          Math.min(1.5, pool.industryExportPotential * 0.04) *
            (policies.citIndustry / 100)
        ).toFixed(3)
      );
      const transportFee = 0.05;
      fromBonus.exportRevenueBillion += exportRev;
      toBonus.transportFeeBillion += transportFee;
      totalTradeExportRevenue += exportRev;
      totalTradeImportFee += transportFee;

      routeStatuses[route.id] = {
        routeId: route.id,
        isFlowing: true,
        reason: 'Đang cung ứng Hàng Công Nghiệp',
        exportedAmountLabel: '+12% Chuỗi cung ứng',
        exportRevenueBillion: exportRev,
        transportFeeBillion: transportFee,
      };
    } else if (route.resourceType === 'labor') {
      const fromGrid = regionGrids[route.fromRegionKey];
      const hasStation = Boolean(
        fromGrid?.some((row) =>
          row.some(
            (t) =>
              t.type === 'infra_train_station' &&
              t.constructionRemainingDays === 0 &&
              !t.isFlooded
          )
        )
      );
      if (!hasStation) {
        routeStatuses[route.id] = {
          routeId: route.id,
          isFlowing: false,
          reason: 'Cần xây Ga Tàu Liên Vùng (Lv.5) tại vùng xuất để điều phối nhân lực',
          exportedAmountLabel: '0',
          exportRevenueBillion: 0,
          transportFeeBillion: 0,
        };
        continue;
      }

      const laborBal = fromGrid ? getRegionLaborBalance(fromGrid, policies) : null;
      const tier = route.laborTier ?? 'skilled';
      const availSurplus = laborBal ? laborBal.surplus[tier] : 0;
      const dispatchCount = Math.min(35, availSurplus);
      if (dispatchCount < 5) {
        routeStatuses[route.id] = {
          routeId: route.id,
          isFlowing: false,
          reason: 'Vùng xuất chưa có nhân lực thặng dư để điều phối qua Ga Tàu',
          exportedAmountLabel: '0',
          exportRevenueBillion: 0,
          transportFeeBillion: 0,
        };
        continue;
      }

      toBonus.supplyChainBonus = Math.min(
        25,
        (toBonus.supplyChainBonus ?? 0) + 8
      );
      const exportRev = Number((0.12 + dispatchCount * 0.005).toFixed(3));
      const transportFee = 0.04;
      fromBonus.exportRevenueBillion += exportRev;
      toBonus.transportFeeBillion += transportFee;
      totalTradeExportRevenue += exportRev;
      totalTradeImportFee += transportFee;

      const tierName =
        tier === 'educated'
          ? 'Bằng cấp'
          : tier === 'skilled'
          ? 'Trung cấp'
          : 'Phổ thông';
      routeStatuses[route.id] = {
        routeId: route.id,
        isFlowing: true,
        reason: `Đang điều phối ${dispatchCount} nhân lực ${tierName} qua Ga Tàu`,
        exportedAmountLabel: `+${dispatchCount} ${tierName}`,
        exportRevenueBillion: exportRev,
        transportFeeBillion: transportFee,
      };
    }
  }

  const roundedRev = Number(totalTradeExportRevenue.toFixed(3));
  const roundedFee = Number(totalTradeImportFee.toFixed(3));
  return {
    routeStatuses,
    perRegionBonuses,
    totalTradeExportRevenue: roundedRev,
    totalTradeImportFee: roundedFee,
    netTradeBalance: Number((roundedRev - roundedFee).toFixed(3)),
  };
}

/**
 * ECON04.0: Tính tỷ lệ & số tiền hoàn cọc khi hủy khoanh Quỹ đất công.
 * Nếu giữ đất < 60 ngày (dưới 2 tháng), áp dụng chế tài giảm tỷ lệ vốn hoàn về (50% thay vì 85%).
 */
export function evaluatePublicLandUnreserveRefund(tile: TileData): {
  ageDays: number;
  isEarlyPenalty: boolean;
  refundRate: number;
  refundRatePercent: number;
  refundAmount: number;
} {
  const ageDays = Math.max(0, tile.publicLandAgeDays ?? 0);
  const isEarlyPenalty = ageDays < PUBLIC_LAND_MIN_HOLD_DAYS;
  const refundRate = isEarlyPenalty
    ? PUBLIC_LAND_EARLY_REFUND_RATE
    : PUBLIC_LAND_STANDARD_REFUND_RATE;
  const refundRatePercent = Math.round(refundRate * 100);
  const basePaid = tile.reservedCostPaid ?? tile.landValue;
  const refundAmount = Number((refundRate * basePaid).toFixed(4));
  return {
    ageDays,
    isEarlyPenalty,
    refundRate,
    refundRatePercent,
    refundAmount,
  };
}

export interface FloodCluster {
  id: string;
  centerX: number;
  centerZ: number;
  floodedTileCount: number;
  affectedBuildingCount: number;
  affectedResidentialCount: number;
  tiles: { x: number; z: number }[];
}

export function findFloodClusters(
  grid: TileData[][],
  isCoveredFn: (grid: TileData[][], x: number, z: number) => boolean
): FloodCluster[] {
  const visited = new Set<string>();
  const clusters: FloodCluster[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      const key = `${x},${z}`;
      if (
        tile &&
        tile.isFlooded &&
        !isCoveredFn(grid, x, z) &&
        !visited.has(key)
      ) {
        const queue: { x: number; z: number }[] = [{ x, z }];
        visited.add(key);
        const clusterTiles: { x: number; z: number }[] = [];

        while (queue.length > 0) {
          const curr = queue.shift()!;
          clusterTiles.push(curr);

          const neighbors = [
            { x: curr.x + 1, z: curr.z },
            { x: curr.x - 1, z: curr.z },
            { x: curr.x, z: curr.z + 1 },
            { x: curr.x, z: curr.z - 1 },
          ];

          for (const nb of neighbors) {
            if (
              nb.x >= 0 &&
              nb.x < grid[0].length &&
              nb.z >= 0 &&
              nb.z < grid.length
            ) {
              const nbKey = `${nb.x},${nb.z}`;
              const nbTile = grid[nb.z]?.[nb.x];
              if (
                nbTile &&
                nbTile.isFlooded &&
                !isCoveredFn(grid, nb.x, nb.z) &&
                !visited.has(nbKey)
              ) {
                visited.add(nbKey);
                queue.push(nb);
              }
            }
          }
        }

        let affectedBuildingCount = 0;
        let affectedResidentialCount = 0;
        for (const ct of clusterTiles) {
          const t = grid[ct.z]?.[ct.x];
          if (
            t &&
            t.type !== 'empty_land' &&
            t.type !== 'river_water' &&
            t.type !== 'lowland_marsh'
          ) {
            affectedBuildingCount++;
            if (t.type.startsWith('res_')) {
              affectedResidentialCount++;
            }
          }
        }

        const centerX = clusterTiles[Math.floor(clusterTiles.length / 2)].x;
        const centerZ = clusterTiles[Math.floor(clusterTiles.length / 2)].z;

        clusters.push({
          id: `cluster_${centerX}_${centerZ}`,
          centerX,
          centerZ,
          floodedTileCount: clusterTiles.length,
          affectedBuildingCount,
          affectedResidentialCount,
          tiles: clusterTiles,
        });
      }
    }
  }

  return clusters.sort((a, b) => b.floodedTileCount - a.floodedTileCount);
}


