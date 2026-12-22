import { calculateLandClearanceCost, canPlaceToolAtTile, countOnboardingGridStats, detectRoadProximitySnap,
  isBuiltStructure, isRoadTile, TILE_LABELS } from './rules';
import type { CityGameState, TileData } from './types';

export type GuideTool = 'road_alley' | 'road_urban' | 'res_low' | 'com_market'
  | 'agr_farm' | 'park' | 'util_power_water' | 'sub_drainage';
export type Plot = { x: number; z: number };
export interface BuildGuide {
  step: number;
  title: string;
  hint: string;
  count: number;
  goal: number;
  choices: GuideTool[];
  tool?: GuideTool;
  target?: Plot;
  problem?: string;
}

const distance = (a: Plot, b: Plot) => Math.abs(a.x-b.x) + Math.abs(a.z-b.z);
// Welfare reaches three tiles. Prefer the inner two for the happiness bonus.
const nearHome = (a: Plot, b: Plot, radius=2) => Math.max(Math.abs(a.x-b.x), Math.abs(a.z-b.z)) <= radius;
const dryPlot = (t: TileData) => t.type === 'empty_land' && !t.isFlooded &&
  !t.isReservedPublicLand && !t.disputeTurns && t.elevation >= 1;
const homes = (t: TileData) => t.type === 'res_low' || t.type === 'res_mid' || t.type === 'res_high';

// Rank first, then ask the actual placement rules. Never simulate a purchase,
// bypass unlocks, or mark suggestions as quests in the save.
export function findGuidePlot(state: CityGameState, tool: GuideTool): Pick<BuildGuide,'target'|'problem'> {
  const cells = state.grid.flat();
  const roads = cells.filter(t=>isRoadTile(t.type));
  const houses = cells.filter(homes);
  const centre = { x:(state.grid[0].length-1)/2, z:(state.grid.length-1)/2 };
  const frontage = (t: Plot) => roads.some(r=>distance(t,r)===1);
  // Prefer side plots. Keep one straight extension free before filling the end caps.
  const ends = cells.filter(t=>dryPlot(t) && roads.some(r=>
    distance(r,t)===1 && isRoadTile(state.grid[2*r.z-t.z]?.[2*r.x-t.x]?.type)));
  const candidates: {tile: TileData; score: number}[] = [];
  const road = tool==='road_alley' || tool==='road_urban';
  for (const tile of cells) {
    const {x,z} = tile;
    let score = distance(tile,centre);
    if (!road && ends.includes(tile)) score += 80;
    if (tool==='sub_drainage') {
      if (!isBuiltStructure(tile.type) || tile.hasDrainage || tile.drainageRemainingDays ||
          tile.drainageCoveredBy || tile.elevation < 0) continue;
      score += tile.isFlooded ? -80 : homes(tile) ? -50 :
        tile.type==='com_market' || tile.type==='agr_farm' ? -35 : 0;
      if (tile.elevation===0) score -= 8;
    } else {
      if (!dryPlot(tile)) continue;
      if (road) {
        // Start in a clear patch and extend the road straight, leaving frontage.
        const adjacent = roads.filter(r=>distance(tile,r)===1);
        if (roads.length && !adjacent.length) continue;
        for (const r of adjacent) {
          if (r.z===z) score-=3;
          if (isRoadTile(state.grid[2*r.z-z]?.[2*r.x-x]?.type)) score-=30;
        }
        for (let dz=-1;dz<=1;dz++) for (let dx=-1;dx<=1;dx++) {
          const n = state.grid[z+dz]?.[x+dx];
          if (!n || (!dryPlot(n) && !isRoadTile(n.type))) score+=4;
        }
      } else if (tool==='res_low' || tool==='com_market') {
        if (!frontage(tile)) continue;
        if (houses.length) score+=3*Math.min(...houses.map(h=>distance(h,tile)));
      } else {
        // Reserve roadside plots for buildings that actually need road access.
        if (frontage(tile)) score+=12;
        const nearby = houses.filter(h=>nearHome(h,tile)).length;
        if (tool==='park') {
          if (houses.length && !nearby && !houses.some(h=>nearHome(h,tile,3))) continue;
          score-=nearby*6;
        } else if (tool==='agr_farm' && nearby) score-=3;
      }
    }
    candidates.push({tile,score});
  }
  candidates.sort((a,b)=>a.score-b.score || a.tile.z-b.tile.z || a.tile.x-b.tile.x);
  let problem: string | undefined;
  for (const {tile:{x,z}} of candidates) {
    // A beginner's single click must not auto-purchase an extra road segment.
    if (road && detectRoadProximitySnap(state.grid,x,z,tool).snappedGapTiles.length) continue;
    const check = canPlaceToolAtTile(state,x,z,tool,false);
    if (check.allowed) return {target:{x,z}};
    problem = check.reason;
  }
  if (problem) return {problem};
  if (tool==='sub_drainage') return {problem:'Các ô đã xây đều được phủ cống. Hãy mở rộng khu dân cư.'};
  if (tool==='park') return {problem:'Không còn đất khô gần nhà. Thử chọn trạm điện nước.'};
  return {problem: road ? 'Hết chỗ nối đường trên đất khô. Chọn một đoạn đường mới.'
    : 'Chưa có ô đất khô phù hợp. Hãy mở thêm đường cạnh đất trống.'};
}

export function getBuildGuide(state: CityGameState, skipService = false): BuildGuide {
  const cells = state.grid.flat();
  const stats = countOnboardingGridStats(state.grid);
  const has = (type: TileData['type']) => cells.some(t=>t.type===type);
  const load = Math.round(state.metrics.utilityLoadPercent ?? 0);
  const powerFirst = load > 100 || state.metrics.isUtilityOverloaded || (!state.metrics.utilityCapacityPop && stats.resLowTiles >= 3);
  const dwellings = cells.filter(homes);
  const capacity = dwellings.reduce((sum,h)=>sum+h.maxCapacity,0);
  const serviceBuilt = has('util_power_water') ||
    cells.some(t=>t.type==='park' && dwellings.some(h=>nearHome(t,h,3)));
  function plan(step: number, title: string, count: number, goal: number,
    choices: GuideTool[], hint: string): BuildGuide {
    let tool = choices.find(t=>t===state.selectedTool) ?? choices[0];
    let location: Pick<BuildGuide,'target'|'problem'> = tool ? findGuidePlot(state,tool) : {};
    if (location.problem && tool !== 'road_alley' && tool !== 'road_urban' &&
        !location.problem.includes('Ngân sách') && tool !== 'park') {
      choices = [...choices,'road_alley'];
      if (state.selectedTool==='road_alley') {
        tool='road_alley';
        location=findGuidePlot(state,tool);
        hint='Nối đường tới đất trống để tạo thêm mặt tiền.';
      }
    }
    return { step,title,count,goal,choices,hint,tool,...location };
  }

  if (stats.playerRoadTiles < 3) return plan(1,'Nối đường',stats.playerRoadTiles,3,
    ['road_urban','road_alley'],stats.playerRoadTiles
      ? 'Nối thêm một ô vào đầu đường. Chừa hai bên để xây nhà.'
      : 'Đặt ô đường đầu tiên trên đất khô. Đường hẻm tiết kiệm hơn.');
  if (stats.resLowTiles < 3) return plan(2,'Đón cư dân',stats.resLowTiles,3,
    ['res_low'],'Đặt nhà áp cạnh đường, không đặt chéo. Mỗi nhà ống có 15 chỗ.');
  if (!stats.marketOrFarmTiles) return plan(3,'Tạo sinh kế',0,1,
    ['com_market','agr_farm'],'Chợ sát đường tạo việc làm. Nông trại cung cấp thực phẩm và ít tốn vốn hơn.');
  if (!serviceBuilt && !skipService) return plan(4,'Cân bằng khu phố',0,1,
    powerFirst ? ['util_power_water','park'] : ['park','util_power_water'],
    powerFirst ? (load>100 ? `Tải điện nước ${load}%. Ưu tiên xây trạm. Công viên giúp tăng an sinh.`
      : 'Xây trạm để cấp điện nước cho 250 dân và 20 công trình. Hoặc đặt công viên gần nhà.')
      : 'Ưu tiên công viên trong 2 ô quanh nhà để tăng an sinh. Trạm điện nước cấp cho 250 dân và 20 công trình.');
  if (stats.drainedBuiltTiles < 2) return plan(5,'Chống ngập',stats.drainedBuiltTiles,2,
    ['sub_drainage'],'Chạm ngay lên ô nhà hoặc chợ để lắp cống. Công trình phía trên vẫn được giữ lại.');

  const population = state.metrics.population;
  const grow = (choices: GuideTool[], hint: string) => plan(6,'Đạt 150 dân',population,150,choices,hint);
  if (powerFirst && !has('util_power_water'))
    return grow(['util_power_water'],'Bổ sung trạm điện nước trước khi mở rộng khu dân cư.');
  if (!has('agr_farm') && !state.metrics.foodCapacityPop)
    return grow(['agr_farm'],'Thêm một nông trại để cấp thực phẩm cho khu dân cư.');
  // One market for an all-farm start when jobs and the monthly balance are low.
  // The rest of the dock stays available. Do not keep suggesting markets.
  if (!has('com_market') && population >= 45 && state.metrics.netBalance < 0 &&
      state.metrics.labor.totalJobSlots < population && findGuidePlot(state,'com_market').target) {
    return grow(['com_market'],'Thu chưa đủ chi và việc làm còn ít. Chợ có thể tạo việc làm và thêm nguồn thuế.');
  }
  const labor = state.metrics.labor;
  const extraWorkers = labor.unskilled - labor.employedUnskilled;
  if (population >= 70 && extraWorkers >= 15 && state.metrics.netBalance < 0 &&
      stats.marketOrFarmTiles < 3) {
    const businesses = (['com_market','agr_farm'] as const)
      .filter(t=>findGuidePlot(state,t).target);
    if (businesses.length) return grow(businesses,
      `Đang bội chi, còn ${extraWorkers} lao động phổ thông. Cân nhắc thêm chợ hoặc nông trại.`);
  }
  if (capacity < 150) {
    const roads = cells.filter(t=>isRoadTile(t.type));
    const frontage = cells.filter(t=>dryPlot(t) && roads.some(r=>distance(t,r)===1));
    if (frontage.length <= 2 && frontage.length > 0 && capacity + frontage.length * 15 < 150)
      return grow(['road_alley','road_urban'],'Nối thêm một ô trước khi xây kín hai đầu đường.');

    const housing = grow(['res_low'],`Mới có ${capacity} chỗ ở. Xây thêm nhà dọc đường, theo dõi ngân sách.`);
    if (housing.target || housing.problem?.includes('Ngân sách')) return housing;
    return grow(['road_alley','road_urban'],'Kéo dài đường để có thêm mặt tiền cho nhà mới.');
  }
  return grow([],'Đã có đủ chỗ ở. Cho thời gian chạy để dân đến, theo dõi việc làm và điện nước.');
}

export function clearanceQuote(state: CityGameState, {x,z}: Plot) {
  const tile = state.grid[z]?.[x];
  if (!tile) return null;
  const cost = calculateLandClearanceCost(tile,state.policies.compensationLevel,state.difficulty);
  if (!cost.canClear) return null;
  return { x,z,region: `${state.activeRegion.rx},${state.activeRegion.rz}`,
    type:tile.type, instance:tile.instanceId, name:tile.customName || TILE_LABELS[tile.type],
    amount:cost.compensationCost, delay:cost.protestDelayTurns,
    wild:cost.isWildLandClearance, reserved:!!tile.isReservedPublicLand };
}

export type ClearanceQuote = NonNullable<ReturnType<typeof clearanceQuote>>;
export function clearanceStillValid(state: CityGameState, quote: ClearanceQuote) {
  const live = clearanceQuote(state,quote);
  return state.mode==='playing' && live !== null && live.amount <= state.treasury &&
    live.type===quote.type && live.instance===quote.instance && live.region===quote.region && live.name===quote.name &&
    live.amount===quote.amount && live.delay===quote.delay && live.reserved===quote.reserved;
}
