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

  const activePowerStations: { x: number; z: number }[] = [];
  if (mode === 'utilities') {
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const t = grid[z][x];
        if (t?.type === 'util_power_water' && t.constructionRemainingDays === 0) {
          const assigned =
            t.assignedWorkers.unskilled +
            t.assignedWorkers.skilled +
            t.assignedWorkers.educated;
          if (assigned > 0) {
            activePowerStations.push({ x, z });
          }
        }
      }
    }
  }

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      const tile = grid[z][x];
      if (!tile || tile.type === 'river_water' || tile.elevation === -1) {
        continue;
      }

      if (mode === 'land_value') {
        const lv = tile.landValue;
        result[z][x] =
          lv > 15
            ? '#EA580C'
            : lv >= 5
            ? '#F59E0B'
            : lv >= 1
            ? '#10B981'
            : '#64748B';
      } else if (mode === 'welfare') {
        const { score, hasHeavyPollution } = computeTileWelfareInfraScore(
          grid,
          x,
          z
        );
        result[z][x] = getWelfareHeatmapColorHex(score, hasHeavyPollution);
      } else if (mode === 'utilities' && infraStatus) {
        if (tile.type === 'util_power_water') {
          const assigned =
            tile.assignedWorkers.unskilled +
            tile.assignedWorkers.skilled +
            tile.assignedWorkers.educated;
          result[z][x] =
            tile.constructionRemainingDays === 0 && assigned > 0
              ? '#22C55E'
              : '#EAB308';
        } else if (
          infraStatus.utilityCapacityPop === 0 &&
          infraStatus.utilityCapacityBuildings === 0
        ) {
          result[z][x] = '#EF4444';
        } else if (!infraStatus.isUtilityOverloaded) {
          result[z][x] = tile.isFlooded ? '#06B6D4' : '#22C55E';
        } else {
          let minDist = Infinity;
          for (const st of activePowerStations) {
            const d = Math.max(Math.abs(st.x - x), Math.abs(st.z - z));
            if (d < minDist) minDist = d;
          }
          const load = infraStatus.utilityLoadPercent ?? 105;
          if (minDist <= 4 && !tile.isFlooded && load <= 160) {
            result[z][x] = '#22C55E';
          } else if (tile.isFlooded) {
            result[z][x] = '#06B6D4';
          } else if (load > 135 && minDist > 7) {
            result[z][x] = '#EF4444';
          } else {
            result[z][x] = '#EAB308';
          }
        }
      } else if (mode === 'drainage' && drainageCoverage) {
        if (tile.hasDrainage) {
          result[z][x] = '#1D4ED8';
        } else if (drainageCoverage.coveredKeys.has(`${x},${z}`)) {
          result[z][x] = '#38BDF8';
        } else if (
          tile.isFlooded ||
          tile.elevation === 0 ||
          tile.type === 'lowland_marsh'
        ) {
          result[z][x] = '#EF4444';
        } else {
          result[z][x] = '#F97316';
        }
      }
    }
  }

  return result;
}
