import { formatVnd } from './constants';
import { computeDrainageCoverage, evaluatePublicInfraAndAdminStatus } from './economy';
import { HeatmapMode, TileData } from './types';

export interface HeatmapLegendSwatch {
  colorHex: string;
  label: string;
}

export interface HeatmapLayerMetadata {
  mode: Exclude<HeatmapMode, 'none'>;
  hotkey: 'L' | 'U' | 'I' | 'O';
  shortLabel: string;
  title: string;
  accentBorderClass: string;
  accentTextClass: string;
  activeBtnClass: string;
  legend: HeatmapLegendSwatch[];
}

export const HEATMAP_LAYERS: HeatmapLayerMetadata[] = [
  {
    mode: 'land_value',
    hotkey: 'L',
    shortLabel: 'Đất',
    title: 'Giá trị Đất',
    accentBorderClass: 'border-orange-400/60',
    accentTextClass: 'text-orange-300',
    activeBtnClass: 'bg-orange-400 text-slate-950 border-white',
    legend: [
      { colorHex: '#64748B', label: '<1 Tỷ' },
      { colorHex: '#10B981', label: '1–5 Tỷ' },
      { colorHex: '#F59E0B', label: '5–15 Tỷ' },
      { colorHex: '#EA580C', label: '>15 Tỷ' },
    ],
  },
  {
    mode: 'welfare',
    hotkey: 'U',
    shortLabel: 'An sinh',
    title: 'Phủ An Sinh (WEL-01)',
    accentBorderClass: 'border-teal-400/60',
    accentTextClass: 'text-teal-300',
    activeBtnClass: 'bg-teal-400 text-slate-950 border-white',
    legend: [
      { colorHex: '#0D9488', label: 'Bão hòa (≥10đ)' },
      { colorHex: '#22C55E', label: 'Tốt (6–9đ)' },
      { colorHex: '#EAB308', label: 'Cơ bản (1–5đ)' },
      { colorHex: '#F97316', label: 'Chưa phủ (0đ)' },
      { colorHex: '#EF4444', label: 'Ô nhiễm CN (-5đ)' },
    ],
  },
  {
    mode: 'utilities',
    hotkey: 'I',
    shortLabel: 'Điện/Nước',
    title: 'Phủ Điện – Nước',
    accentBorderClass: 'border-emerald-400/60',
    accentTextClass: 'text-emerald-300',
    activeBtnClass: 'bg-emerald-400 text-slate-950 border-white',
    legend: [
      { colorHex: '#22C55E', label: 'Đủ cả 2' },
      { colorHex: '#EAB308', label: 'Thiếu Điện' },
      { colorHex: '#06B6D4', label: 'Thiếu Nước' },
      { colorHex: '#EF4444', label: 'Thiếu cả 2' },
    ],
  },
  {
    mode: 'drainage',
    hotkey: 'O',
    shortLabel: 'Cống',
    title: 'Độ phủ Cống Thoát Nước',
    accentBorderClass: 'border-sky-400/60',
    accentTextClass: 'text-sky-300',
    activeBtnClass: 'bg-sky-400 text-slate-950 border-white',
    legend: [
      { colorHex: '#1D4ED8', label: 'Ô đặt cống' },
      { colorHex: '#38BDF8', label: 'Phủ 7/7 ô' },
      { colorHex: '#F97316', label: 'Đất cao chưa phủ' },
      { colorHex: '#EF4444', label: 'Vùng trũng / Ngập' },
    ],
  },
];

export interface HeatmapTileSample {
  x: number;
  z: number;
  colorHex: string;
}

/**
 * Tính điểm hạ tầng an sinh WEL-01 tại từng ô đất theo đúng bán kính và trọng số:
 * - Bưu Điện & DVC (`clinic`): +6 (bán kính <= 4)
 * - Bệnh viện / Trường học (`pub_hospital`, `pub_school`, `pub_edu_med`, `priv_hospital`, `priv_school`): +12 (bán kính <= 5)
 * - Công viên (`park`): +4 (bán kính <= 3)
 * - Đường Cờ Tổ Quốc (`road_urban` + `isFlagBoulevard`): +0.3 (bán kính <= 2)
 * - Nhà máy CN nặng (`ind_factory`): -5 (bán kính <= 1)
 */
export function computeTileWelfareInfraScore(
  grid: TileData[][],
  x: number,
  z: number
): { score: number; hasHeavyPollution: boolean } {
  let hasClinic = false;
  let hasMajorEduMed = false;
  let hasPark = false;
  let hasFlagBoulevard = false;
  let hasHeavyPollution = false;

  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;

  for (let nz = Math.max(0, z - 5); nz <= Math.min(rows - 1, z + 5); nz++) {
    for (let nx = Math.max(0, x - 5); nx <= Math.min(cols - 1, x + 5); nx++) {
      const nb = grid[nz][nx];
      if (!nb || nb.constructionRemainingDays > 0) continue;
      const dist = Math.max(Math.abs(nx - x), Math.abs(nz - z));

      if (nb.type === 'clinic' && dist <= 4) {
        hasClinic = true;
      } else if (
        (nb.type === 'pub_hospital' ||
          nb.type === 'pub_school' ||
          nb.type === 'pub_edu_med' ||
          nb.type === 'priv_hospital' ||
          nb.type === 'priv_school') &&
        dist <= 5
      ) {
        hasMajorEduMed = true;
      } else if (nb.type === 'park' && dist <= 3) {
        hasPark = true;
      } else if (
        nb.type === 'road_urban' &&
        nb.isFlagBoulevard &&
        dist <= 2
      ) {
        hasFlagBoulevard = true;
      } else if (nb.type === 'ind_factory' && dist <= 1) {
        hasHeavyPollution = true;
      }
    }
  }

  let score = 0;
  if (hasClinic) score += 6;
  if (hasMajorEduMed) score += 12;
  if (hasPark) score += 4;
  if (hasFlagBoulevard) score += 0.3;
  if (hasHeavyPollution) score -= 5;

  return { score: Number(score.toFixed(1)), hasHeavyPollution };
}

export function getWelfareHeatmapColorHex(
  score: number,
  hasHeavyPollution: boolean
): string {
  if (score < 0 || (hasHeavyPollution && score <= 0)) {
    return '#EF4444';
  }
  if (score >= 10) return '#0D9488';
  if (score >= 6) return '#22C55E';
  if (score >= 1) return '#EAB308';
  return '#F97316';
}

/**
 * Lớp [U] - Phủ An sinh (welfare):
 * Tô màu từng ô theo điểm phúc lợi 3 trụ cột WEL-01:
 * - #0D9488 Xanh ngọc đậm (≥10đ)
 * - #22C55E Xanh lá (6–9đ)
 * - #EAB308 Vàng (1–5đ)
 * - #F97316 / #EF4444 Cam/Đỏ (0đ hoặc ô nhiễm nặng)
 */
export function evaluateTileWelfareScore(
  grid: TileData[][],
  x: number,
  z: number,
  forceFullWelfare = false
): {
  score: number;
  colorHex: number;
  colorCss: string;
  isSeverePolluted: boolean;
} {
  const tile = grid[z]?.[x];
  if (!tile || tile.type === 'river_water' || tile.elevation === -1) {
    return {
      score: 0,
      colorHex: 0x0369a1,
      colorCss: '#0369a1',
      isSeverePolluted: false,
    };
  }
  if (forceFullWelfare) {
    return {
      score: 20,
      colorHex: 0x0d9488,
      colorCss: '#0D9488',
      isSeverePolluted: false,
    };
  }

  let score = 0;
  let hasHospitalOrSchool = false;
  let hasPublicUniversity = false;
  let hasCommunity = false;
  let hasClinic = false;
  let hasPark = false;
  let hasFlagBoulevard = false;
  let hasDirectFactoryPollution = false;
  let hasNearbyFactoryPollution = false;

  if (tile.type === 'ind_factory') {
    hasDirectFactoryPollution = true;
  }

  for (let rz = 0; rz < grid.length; rz++) {
    for (let rx = 0; rx < grid[rz].length; rx++) {
      const other = grid[rz][rx];
      if (!other) continue;
      const d = Math.max(Math.abs(rx - x), Math.abs(rz - z));
      if (d === 0 && other.type === 'ind_factory') {
        hasDirectFactoryPollution = true;
      }
      if (other.constructionRemainingDays > 0) continue;

      if (
        other.type === 'pub_hospital' ||
        other.type === 'priv_hospital' ||
        other.type === 'pub_school' ||
        other.type === 'priv_school' ||
        other.type === 'pub_edu_med' ||
        other.type === 'research_institute'
      ) {
        if (d <= 5) hasHospitalOrSchool = true;
      } else if (other.type === 'national_university') {
        if (other.universityOwnershipMode !== 'private' && !other.isFlooded && d <= 5) {
          hasPublicUniversity = true;
        }
      } else if (other.type === 'community') {
        if (d <= 4) hasCommunity = true;
      } else if (other.type === 'clinic') {
        if (d <= 4) hasClinic = true;
      } else if (other.type === 'park') {
        if (d <= 3) hasPark = true;
      } else if (other.type === 'ind_factory') {
        if (d <= 1) hasDirectFactoryPollution = true;
        else if (d <= 2) hasNearbyFactoryPollution = true;
      }

      if (other.type === 'road_urban' && other.isFlagBoulevard) {
        if (d <= 2) hasFlagBoulevard = true;
      }
    }
  }

  if (hasHospitalOrSchool) score += 12;
  if (hasPublicUniversity) score += 8;
  if (hasCommunity) score += 10;
  if (hasClinic) score += 6;
  if (hasPark) score += 4;
  if (hasFlagBoulevard) score += 0.3;
  if (hasDirectFactoryPollution) score -= 5;
  else if (hasNearbyFactoryPollution) score -= 4;

  const isSeverePolluted = hasDirectFactoryPollution;

  let colorHex: number;
  let colorCss: string;

  if (isSeverePolluted || score < 0) {
    colorHex = 0xef4444;
    colorCss = '#EF4444';
  } else if (score >= 10) {
    colorHex = 0x0d9488;
    colorCss = '#0D9488';
  } else if (score >= 6) {
    colorHex = 0x22c55e;
    colorCss = '#22C55E';
  } else if (score >= 1) {
    colorHex = 0xeab308;
    colorCss = '#EAB308';
  } else {
    colorHex = 0xf97316;
    colorCss = '#F97316';
  }

  return { score: Number(score.toFixed(1)), colorHex, colorCss, isSeverePolluted };
}

/**
 * Lớp [I] - Phủ Điện – Nước (utilities):
 * - #22C55E Xanh lá (đủ Điện + Nước)
 * - #EAB308 Vàng (thiếu Điện)
 * - #06B6D4 Xanh lơ (thiếu Nước)
 * - #EF4444 Đỏ (thiếu cả hai)
 */
export function evaluateTileUtilitiesStatus(
  grid: TileData[][],
  x: number,
  z: number,
  utilityLoadPercent = 0,
  forceFullUtilities = false
): {
  hasPower: boolean;
  hasWater: boolean;
  colorHex: number;
  colorCss: string;
} {
  const tile = grid[z]?.[x];
  if (!tile || tile.type === 'river_water' || tile.elevation === -1) {
    return {
      hasPower: false,
      hasWater: true,
      colorHex: 0x0369a1,
      colorCss: '#0369a1',
    };
  }
  if (forceFullUtilities) {
    return {
      hasPower: true,
      hasWater: true,
      colorHex: 0x22c55e,
      colorCss: '#22C55E',
    };
  }

  let hasPowerStation = false;
  let minPowerDist = 999;
  let minWaterStationDist = 999;
  let minRiverDist = 999;

  for (let rz = 0; rz < grid.length; rz++) {
    for (let rx = 0; rx < grid[rz].length; rx++) {
      const other = grid[rz][rx];
      if (!other) continue;
      const d = Math.max(Math.abs(rx - x), Math.abs(rz - z));
      if (
        other.type === 'river_water' ||
        other.elevation === -1 ||
        other.type === 'lowland_marsh'
      ) {
        if (d < minRiverDist) minRiverDist = d;
      }
      if (other.type === 'util_power_water' && other.constructionRemainingDays === 0) {
        const assigned =
          other.assignedWorkers.unskilled +
          other.assignedWorkers.skilled +
          other.assignedWorkers.educated;
        if (assigned > 0 || other.level > 0) {
          hasPowerStation = true;
          const powerRadius = other.isUpgraded ? 16 : 8;
          if (d <= powerRadius && d < minPowerDist) {
            minPowerDist = d;
          }
          const waterRadius = other.isUpgraded ? 12 : 6;
          if (d <= waterRadius && d < minWaterStationDist) {
            minWaterStationDist = d;
          }
        }
      }
    }
  }

  let hasPower = false;
  if (hasPowerStation && minPowerDist <= 16) {
    if (utilityLoadPercent > 100) {
      hasPower = minPowerDist <= 4;
    } else {
      hasPower = true;
    }
  }

  const hasWater =
    minRiverDist <= 3 ||
    minWaterStationDist <= 12 ||
    tile.hasDrainage ||
    Boolean(tile.drainageCoveredBy);

  let colorHex: number;
  let colorCss: string;

  if (hasPower && hasWater) {
    colorHex = 0x22c55e;
    colorCss = '#22C55E';
  } else if (!hasPower && hasWater) {
    colorHex = 0xeab308;
    colorCss = '#EAB308';
  } else if (hasPower && !hasWater) {
    colorHex = 0x06b6d4;
    colorCss = '#06B6D4';
  } else {
    colorHex = 0xef4444;
    colorCss = '#EF4444';
  }

  return { hasPower, hasWater, colorHex, colorCss };
}

/**
 * Lớp [O] - Độ phủ Cống (drainage):
 * - #1D4ED8 Xanh dương đậm (ô đặt cống trực tiếp hasDrainage)
 * - #38BDF8 Xanh dương nhạt (ô được bảo vệ gián tiếp trong vùng phủ 1+6 ô qua drainageCoveredBy)
 * - #F97316 / #EF4444 Cam/Đỏ (vùng trũng / ô chưa có thoát nước)
 */
export function evaluateTileDrainageStatus(
  tile: TileData
): {
  isDirect: boolean;
  isCovered: boolean;
  isLowland: boolean;
  colorHex: number;
  colorCss: string;
} {
  if (tile.type === 'river_water' || tile.elevation === -1) {
    return {
      isDirect: false,
      isCovered: false,
      isLowland: false,
      colorHex: 0x0369a1,
      colorCss: '#0369a1',
    };
  }

  const isDirect = Boolean(tile.hasDrainage);
  const isCovered = Boolean(tile.drainageCoveredBy);
  const isLowland = tile.elevation === 0 || tile.type === 'lowland_marsh';

  let colorHex: number;
  let colorCss: string;

  if (isDirect) {
    colorHex = 0x1d4ed8;
    colorCss = '#1D4ED8';
  } else if (isCovered) {
    colorHex = 0x38bdf8;
    colorCss = '#38BDF8';
  } else if (isLowland) {
    colorHex = 0xef4444;
    colorCss = '#EF4444';
  } else {
    colorHex = 0xf97316;
    colorCss = '#F97316';
  }

  return { isDirect, isCovered, isLowland, colorHex, colorCss };
}

/**
 * Lớp [L] - Giá trị đất (land_value):
 * - <1 Tỷ: #64748B (Xám)
 * - 1–5 Tỷ: #10B981 (Xanh lá)
 * - 5–15 Tỷ: #F59E0B (Vàng)
 * - >15 Tỷ: #EA580C (Đỏ cam)
 */
export function evaluateTileLandValueStatus(tile: TileData): {
  landValue: number;
  colorHex: number;
  colorCss: string;
} {
  const lv = tile.landValue;
  if (lv > 15) {
    return { landValue: lv, colorHex: 0xea580c, colorCss: '#EA580C' };
  }
  if (lv >= 5) {
    return { landValue: lv, colorHex: 0xf59e0b, colorCss: '#F59E0B' };
  }
  if (lv >= 1) {
    return { landValue: lv, colorHex: 0x10b981, colorCss: '#10B981' };
  }
  return { landValue: lv, colorHex: 0x64748b, colorCss: '#64748B' };
}

/**
 * FIX-06.3 (Report 03): Nguồn dữ liệu duy nhất cho Tooltip đất trống / đất trũng,
 * đọc trực tiếp từ evaluateTileLandValueStatus(tile).landValue đồng bộ với Heatmap [L].
 */
export function formatEmptyLandHoverSummary(tile: TileData): {
  title: string;
  subtitle: string;
  landValue: number;
  planningFeeLabel: string;
} {
  const { landValue } = evaluateTileLandValueStatus(tile);
  const isMarsh = tile.type === 'lowland_marsh';
  const title = isMarsh ? 'Đất Trũng Nông Nghiệp' : 'Đất Trống Quy Hoạch';
  const planningFeeLabel = isMarsh ? '500.000đ' : '800.000đ';
  return {
    title,
    subtitle: `${title} · Giá trị đất: ${formatVnd(landValue)}/ô (Phí quy hoạch: ${planningFeeLabel})`,
    landValue,
    planningFeeLabel,
  };
}

export function computeGridHeatmapColors(
  grid: TileData[][],
  mode: HeatmapMode,
  importedPowerPop = 0,
  importedPowerBuildings = 0
): (string | null)[][] {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const result: (string | null)[][] = Array.from({ length: rows }, () =>
    Array(cols).fill(null)
  );

  if (mode === 'none') {
    return result;
  }

  const drainageCoverage =
    mode === 'drainage' ? computeDrainageCoverage(grid, false) : null;
  const infraStatus =
    mode === 'utilities'
      ? evaluatePublicInfraAndAdminStatus(
          grid,
          importedPowerPop,
          importedPowerBuildings
        )
      : null;

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = grid[z][x];
      if (!tile || tile.type === 'river_water' || tile.elevation === -1) {
        continue;
      }

      if (mode === 'land_value') {
        result[z][x] = evaluateTileLandValueStatus(tile).colorCss;
      } else if (mode === 'welfare') {
        result[z][x] = evaluateTileWelfareScore(grid, x, z).colorCss;
      } else if (mode === 'utilities') {
        result[z][x] = evaluateTileUtilitiesStatus(
          grid,
          x,
          z,
          infraStatus?.utilityLoadPercent ?? 0
        ).colorCss;
      } else if (mode === 'drainage') {
        const coveredTile =
          !tile.hasDrainage &&
          !tile.drainageCoveredBy &&
          drainageCoverage?.coveredKeys.has(`${x},${z}`)
            ? { ...tile, drainageCoveredBy: { x, z } }
            : tile;
        result[z][x] = evaluateTileDrainageStatus(coveredTile).colorCss;
      }
    }
  }

  return result;
}
