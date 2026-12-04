import { SeasonType, TileData, TileType } from './types';

export interface ProductionVisualContext {
  season: SeasonType;
  utilityLoadPercent: number;
  /** Item 6: true khi đang ở chế độ Tả thực (high) để bật chi tiết kiến trúc theo cấp đô thị. */
  detailed?: boolean;
}

export type FactoryBeaconStatus = 'green' | 'amber' | 'red';

export interface FactoryVisualState {
  capacityRatio: number;
  beaconStatus: FactoryBeaconStatus;
  smokeEnabled: boolean;
}

export interface RicePaddySeasonPalette {
  strips: [number, number, number];
  bundHex: number;
  waterHex: number;
}

export type SupplySourceType = 'agr_farm' | 'ind_factory' | 'ind_food';
export type SupplyConsumerType = 'com_market' | 'ind_food' | 'ind_fdi';

export interface SupplyChainLink {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  sourceType: SupplySourceType;
  targetType: SupplyConsumerType;
  manhattanDistance: number;
  colorHex: number;
  deliveredUnits: number;
  demandUnits: number;
  fulfillmentRatio: number;
  statusLevel: 'good' | 'warn' | 'bad';
}

export const DEFAULT_PRODUCTION_VISUAL_CONTEXT: ProductionVisualContext = {
  season: 'dry',
  utilityLoadPercent: 50,
};

export const SUPPLY_CHAIN_RADIUS = 5;

export function isProductionStructureType(type: TileType): boolean {
  return (
    type === 'agr_farm' ||
    type === 'ind_food' ||
    type === 'ind_factory' ||
    type === 'ind_fdi'
  );
}

export function isSupplyConsumerType(type: TileType): type is SupplyConsumerType {
  return type === 'com_market' || type === 'ind_food' || type === 'ind_fdi';
}

/**
 * Tính tỷ lệ công suất vận hành thực tế (0..1) của một ô công trình sản xuất
 * dựa trên tiến độ xây dựng, trạng thái ngập lụt, tỷ lệ nhân sự và tải điện.
 */
export function computeTileCapacityRatio(
  tile: TileData,
  utilityLoadPercent: number
): number {
  if (tile.constructionRemainingDays > 0 || tile.isFlooded) {
    return 0;
  }

  const reqTotal =
    tile.requiredWorkers.unskilled +
    tile.requiredWorkers.skilled +
    tile.requiredWorkers.educated;
  const assignedTotal =
    tile.assignedWorkers.unskilled +
    tile.assignedWorkers.skilled +
    tile.assignedWorkers.educated;

  const staffRatio = reqTotal > 0 ? Math.min(1, assignedTotal / reqTotal) : 1;

  let powerMultiplier = 1;
  if (utilityLoadPercent > 125) {
    powerMultiplier = 0.35;
  } else if (utilityLoadPercent > 100) {
    powerMultiplier = 0.65;
  }

  return Math.max(0, Math.min(1, staffRatio * powerMultiplier));
}

/**
 * Phân loại trạng thái đèn cổng xưởng (Xanh / Vàng / Đỏ) và điều kiện nhả khói
 * cho Nhà Máy Sản Xuất (`ind_factory`).
 */
export function computeFactoryVisualState(
  tile: TileData,
  utilityLoadPercent: number
): FactoryVisualState {
  const capacityRatio = computeTileCapacityRatio(tile, utilityLoadPercent);

  const reqTotal =
    tile.requiredWorkers.unskilled +
    tile.requiredWorkers.skilled +
    tile.requiredWorkers.educated;
  const assignedTotal =
    tile.assignedWorkers.unskilled +
    tile.assignedWorkers.skilled +
    tile.assignedWorkers.educated;
  const staffRatio = reqTotal > 0 ? Math.min(1, assignedTotal / reqTotal) : 1;

  const heavyPowerOverload = utilityLoadPercent > 125;
  const mildPowerOverload = utilityLoadPercent > 100;

  let beaconStatus: FactoryBeaconStatus = 'green';
  if (
    tile.constructionRemainingDays > 0 ||
    tile.isFlooded ||
    heavyPowerOverload ||
    staffRatio < 0.35
  ) {
    beaconStatus = 'red';
  } else if (mildPowerOverload || staffRatio < 0.75) {
    beaconStatus = 'amber';
  }

  const smokeEnabled =
    tile.type === 'ind_factory' &&
    tile.constructionRemainingDays <= 0 &&
    !tile.isFlooded &&
    !heavyPowerOverload &&
    capacityRatio >= 0.2;

  return {
    capacityRatio,
    beaconStatus,
    smokeEnabled,
  };
}

/**
 * Bảng màu bậc ruộng lúa nông thủy sản thay đổi theo mùa vụ:
 * - dry: Lúa chín vàng rực rỡ
 * - monsoon: Lúa xanh non tươi tốt
 * - high_tide: Ruộng ngập phù sa xanh đậm
 */
export function getRicePaddySeasonPalette(
  season: SeasonType
): RicePaddySeasonPalette {
  if (season === 'monsoon') {
    return {
      strips: [0x22c55e, 0x4ade80, 0x16a34a],
      bundHex: 0x78716c,
      waterHex: 0x0284c7,
    };
  }
  if (season === 'high_tide') {
    return {
      strips: [0x15803d, 0x10b981, 0x0f766e],
      bundHex: 0x57534e,
      waterHex: 0x0369a1,
    };
  }
  // Mùa khô: mùa thu hoạch lúa chín vàng bậc màu
  return {
    strips: [0xeab308, 0xfacc15, 0xca8a04],
    bundHex: 0x92400e,
    waterHex: 0x0ea5e9,
  };
}

/**
 * Tìm tất cả nguồn cung nguyên liệu (`agr_farm`, `ind_factory`, và `ind_food` cho Chợ)
 * đang hoạt động trong bán kính Manhattan `radius` (mặc định 5 ô) khi chọn Chợ, Xưởng Thực Phẩm hoặc FDI.
 */
export function findSupplyChainLinks(
  grid: TileData[][],
  targetX: number,
  targetZ: number,
  radius = SUPPLY_CHAIN_RADIUS,
  maxLinks = 14,
  utilityLoadPercent = 50
): SupplyChainLink[] {
  const target = grid[targetZ]?.[targetX];
  if (!target || !isSupplyConsumerType(target.type)) {
    return [];
  }

  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  const links: SupplyChainLink[] = [];

  const demandUnits =
    target.type === 'ind_fdi' ? 24 : target.type === 'ind_food' ? 18 : 14;

  const minZ = Math.max(0, targetZ - radius);
  const maxZ = Math.min(rows - 1, targetZ + radius);
  const minX = Math.max(0, targetX - radius);
  const maxX = Math.min(cols - 1, targetX + radius);

  for (let z = minZ; z <= maxZ; z++) {
    for (let x = minX; x <= maxX; x++) {
      if (x === targetX && z === targetZ) continue;
      const dist = Math.abs(x - targetX) + Math.abs(z - targetZ);
      if (dist > radius) continue;

      const src = grid[z][x];
      if (!src || src.constructionRemainingDays > 0 || src.isFlooded) {
        continue;
      }

      let accepted = false;
      let colorHex = 0x4ade80;

      if (src.type === 'agr_farm') {
        accepted = true;
        colorHex = 0x4ade80; // Xanh ngọc nông sản
      } else if (src.type === 'ind_factory') {
        accepted = true;
        colorHex = 0x38bdf8; // Xanh lam công nghiệp
      } else if (src.type === 'ind_food' && target.type === 'com_market') {
        accepted = true;
        colorHex = 0xfbbf24; // Vàng hổ phách thực phẩm chế biến
      }

      if (accepted) {
        const srcRatio = computeTileCapacityRatio(src, utilityLoadPercent);
        const upgradeBoost = src.isUpgraded ? 1.5 : 1.0;
        const baseSupplyPower =
          src.type === 'ind_factory'
            ? 24
            : src.type === 'ind_food'
            ? 18
            : 16;
        const distanceEfficiency = Math.max(0.7, 1 - Math.max(0, dist - 1) * 0.05);
        const deliveredUnits = Math.max(
          0,
          Math.min(
            demandUnits,
            Math.round(baseSupplyPower * upgradeBoost * srcRatio * distanceEfficiency)
          )
        );
        const fulfillmentRatio = Number(
          Math.min(1, deliveredUnits / Math.max(1, demandUnits)).toFixed(2)
        );
        const statusLevel: SupplyChainLink['statusLevel'] =
          fulfillmentRatio >= 0.9
            ? 'good'
            : fulfillmentRatio >= 0.5
            ? 'warn'
            : 'bad';
        const statusColorHex =
          statusLevel === 'good'
            ? colorHex
            : statusLevel === 'warn'
            ? 0xf59e0b
            : 0xef4444;

        links.push({
          fromX: x,
          fromZ: z,
          toX: targetX,
          toZ: targetZ,
          sourceType: src.type as SupplySourceType,
          targetType: target.type,
          manhattanDistance: dist,
          colorHex: statusColorHex,
          deliveredUnits,
          demandUnits,
          fulfillmentRatio,
          statusLevel,
        });
      }
    }
  }

  links.sort((a, b) => a.manhattanDistance - b.manhattanDistance);
  return links.slice(0, maxLinks);
}

export interface ResearchUniversityLink {
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  isSubsidized: boolean;
  colorHex: number;
  label: string;
}

/**
 * RI01: Tìm các liên kết giữa Viện Nghiên Cứu và tối đa 3 trường Đại học trong bán kính 4 ô
 * để vẽ đường cong liên kết 3D màu xanh lá (0x22c55e).
 */
export function findResearchUniversityLinks(
  grid: TileData[][]
): ResearchUniversityLink[] {
  const links: ResearchUniversityLink[] = [];
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < (grid[z]?.length ?? 0); x++) {
      const ri = grid[z][x];
      if (
        !ri ||
        ri.type !== 'research_institute' ||
        ri.constructionRemainingDays > 0 ||
        ri.isFlooded
      ) {
        continue;
      }
      for (let tz = Math.max(0, z - 4); tz <= Math.min(grid.length - 1, z + 4); tz++) {
        for (let tx = Math.max(0, x - 4); tx <= Math.min((grid[tz]?.length ?? 0) - 1, x + 4); tx++) {
          const uni = grid[tz][tx];
          if (
            uni &&
            uni.type === 'national_university' &&
            uni.constructionRemainingDays === 0 &&
            !uni.isFlooded
          ) {
            const isSubsidized = Boolean(uni.universitySubsidizedByResearch);
            links.push({
              fromX: x,
              fromZ: z,
              toX: tx,
              toZ: tz,
              isSubsidized,
              colorHex: 0x22c55e,
              label: isSubsidized ? 'Tài trợ 100% Upkeep' : 'Liên kết Đào tạo R&D',
            });
            if (links.length >= 24) break;
          }
        }
      }
    }
  }
  return links;
}

