import {
  BASE_EMPTY_LAND_PRICE,
  BUILDING_SPECS,
  CITY_LEVEL_SPECS,
  computeCityLevel,
  createDefaultPolicies,
  DEFAULT_DAY_TICK_MS,
  evaluateOnboardingProgress,
  EXPANSION_POP_TARGET,
  EXPANSION_TREASURY_TARGET,
  formatVnd,
  generateDeterministicVietnameseDisplayName,
  getDifficultySpec,
  getEffectiveRequiredWorkers,
  getPolicyUnlockRequirementLabel,
  getRegionIdFromKey,
  getRegionName,
  getToolUnlockRequirementLabel,
  hasNeighborOfType,
  HORIZONTAL_REGION_SLOTS,
  INTER_REGION_TRADE_REQUIRED_LEVEL,
  isBuiltStructure,
  isEconomicCitModule,
  isPolicyUnlockedAtLevel,
  isResidentialTile,
  isRoadTile,
  isToolUnlockedAtLevel,
  isWorkplaceTile,
  MAX_DAY_TICK_MS,
  MAX_REGIONS,
  MIN_DAY_TICK_MS,
  PolicyLockKey,
  REGION_BIOME_SPECS,
  REGION_GRID_SIZE,
  RESIDENTIAL_TIER_COMPOSITION,
  TILE_LABELS,
  TRADE_RESOURCE_LABELS,
} from './constants';
import {
  allocateUniversityStudents,
  applyDevModeToMetrics,
  calculateMacroEconomy,
  calculateRegionalTradeSummary,
  computeCityCrisisEvaluation,
  evaluateConcertEligibility,
  evaluateImmediateCrisisClear,
  evaluatePublicInfraAndAdminStatus,
  findLinkedUniversitiesForInstitute,
  getRegionLaborBalance,
  getTileDetailedReport,
  GlobalLedger,
  runEndOfMonthSettlement,
  runJobPathfindingSystem,
} from './economy';
import {
  auctionReservedLand,
  createBiomeGrid,
  recalculateGridLandValues,
} from './gridSnapping';
import {
  AdvisorBriefing,
  AdvisorProblemBuilding,
  AdvisorRecommendation,
  BankDeposit,
  BankLoan,
  CityCrisisEvaluation,
  CityGameState,
  CityLevel,
  CrisisType,
  DevModeConfig,
  DifficultyLevel,
  GameStateMode,
  ImmigrationTierValveDetail,
  InterRegionTradeRoute,
  LaborTierCounts,
  MacroMetrics,
  MacroPolicies,
  MonthlyCitEntry,
  RegionBiome,
  RegionState,
  ResearchShortageAlert,
  RunSnapshot,
  SeasonType,
  TieredImmigrationValves,
  TileData,
  ToolId,
  TradeResourceType,
} from './types';

export const VICTORY_POP_TARGET = 1200;
export const VICTORY_PCI_TARGET = 75;
export const VICTORY_MIN_REGIONS = 2;

export function getRegionTradeGridMap(
  state: Pick<CityGameState, 'activeRegion' | 'grid' | 'regionGrids' | 'regions'>
): Record<string, TileData[][]> {
  const activeKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const result: Record<string, TileData[][]> = {
    ...(state.regionGrids ?? {}),
  };
  if (state.regions) {
    for (const [key, reg] of Object.entries(state.regions)) {
      if (reg && Array.isArray(reg.grid)) {
        result[key] = reg.grid;
      }
    }
  }
  result[activeKey] = state.grid;
  return result;
}

export function evaluateCityCrisisStatus(
  state: CityGameState
): CityCrisisEvaluation {
  return computeCityCrisisEvaluation(state);
}

export function reconcileCityCrisisState(state: CityGameState): CityGameState {
  if (!state.isCrisis) return state;
  const evalRes = evaluateCityCrisisStatus(state);
  if (!evalRes.shouldClearCrisis) {
    return state;
  }

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = {
    ...(state.regionGrids ?? {}),
    [regKey]: state.grid,
  };

  const rawCleanMetrics = calculateMacroEconomy(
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

  const cleanMetrics = aggregateUnlockedRegionsMetrics(
    nextRegionGrids,
    state.unlockedRegions ?? [regKey],
    regKey,
    rawCleanMetrics,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    0,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const clearedState: CityGameState = {
    ...state,
    isCrisis: false,
    crisisType: undefined,
    crisisTimer: 0,
    crisisMonthsElapsed: 0,
    consecutiveNegativeBudgetMonths: state.treasury < 0 ? 1 : 0,
    metrics: cleanMetrics,
    lastEventBanner:
      '✨ ĐÃ GIẢI TRỪ KHỦNG HOẢNG TỨC THÌ: Gỡ bỏ ngay án phạt PCI & Di cư, đô thị ổn định trở lại!',
  };
  clearedState.alerts = computeRegionAlerts(clearedState);
  clearedState.advisors = generateCityAdvisorBriefing(clearedState);
  clearedState.regions = {
    ...(state.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(clearedState, regKey),
  };
  return clearedState;
}

export function computeRegionAlerts(
  state: Pick<
    CityGameState,
    'day' | 'month' | 'season' | 'isCrisis' | 'crisisTimer' | 'metrics' | 'policies'
  >
): string[] {
  const alerts: string[] = [];
  const m = state.metrics;
  if (state.isCrisis) {
    alerts.push(`Khủng hoảng (còn ${state.crisisTimer} tháng)`);
  }
  if (state.day >= 20 && (state.month === 5 || state.month === 9)) {
    const nextLabel = state.month === 5 ? 'Mùa Mưa Bão' : 'Triều Cường';
    alerts.push(`${nextLabel} sau ${30 - state.day}N`);
  }
  if (m.floodedTileCount > 0) {
    alerts.push(`Ngập ${m.floodedTileCount} ô`);
  }
  if (m.isUtilityOverloaded) {
    alerts.push(`Quá tải Điện/Nước (${m.utilityLoadPercent ?? 100}%)`);
  }
  if (m.labor.brainDrainActive) {
    alerts.push('Chảy máu chất xám');
  }
  if (m.socialStability < 45) {
    alerts.push(`An Sinh thấp (${m.socialStability}%)`);
  }
  if (m.staffShortageBuildings > 0) {
    alerts.push(`Thiếu nhân sự (${m.staffShortageBuildings} CT)`);
  }
  return alerts;
}

export function buildRegionStateFromCityState(
  state: CityGameState,
  regionKey?: string
): RegionState {
  const key = regionKey ?? `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const [rxStr, rzStr] = key.split(',');
  const rx = Number(rxStr ?? state.activeRegion.rx);
  const rz = Number(rzStr ?? state.activeRegion.rz);
  const slot = HORIZONTAL_REGION_SLOTS.find((s) => s.rx === rx && s.rz === rz);
  const biome = state.regionBiomes?.[key] ?? slot?.suggestedBiome ?? 'river_delta';
  const name = getRegionName(rx, rz, biome);

  return {
    regionId: getRegionIdFromKey(key),
    regionKey: key,
    rx,
    rz,
    name,
    biome,
    unlocked: state.unlockedRegions.includes(key),
    cityLevel: state.cityLevel ?? 1,
    grid: state.grid,
    policies: { ...state.policies },
    metrics: state.metrics,
    activeConcertMonths: state.activeConcertMonths ?? 0,
    isCrisis: Boolean(state.isCrisis),
    crisisType: state.crisisType,
    crisisTimer: state.crisisTimer ?? 0,
    crisisMonthsElapsed: state.crisisMonthsElapsed ?? 0,
    consecutiveNegativeBudgetMonths: state.consecutiveNegativeBudgetMonths ?? 0,
    lastEmigratedCount: state.lastEmigratedCount ?? 0,
    latestSettlementReport: state.latestSettlementReport ?? null,
    hasUnreadSettlement: Boolean(state.hasUnreadSettlement),
    globalLedger: [...(state.globalLedger ?? [])],
    onboardingStep: state.onboardingStep ?? 1,
    onboardingCompleted: Boolean(state.onboardingCompleted),
    completedQuests: [...(state.completedQuests ?? [])],
    nextInstanceSeq: state.nextInstanceSeq ?? 1,
    lastDisasterGrantYear: state.lastDisasterGrantYear ?? null,
    floodPaidThisMonth: state.floodPaidThisMonth ?? 0,
    advisors: state.advisors ?? null,
    alerts: state.alerts ?? computeRegionAlerts(state),
    researchShortageAlerts: [...(state.researchShortageAlerts ?? [])],
  };
}

export function computeGlobalVictoryTotals(
  regionGrids: Record<string, TileData[][]>,
  unlockedRegions: string[],
  activeRegionKey: string,
  activeMetrics: MacroMetrics,
  regionsMap: Record<string, RegionState> | undefined,
  fallbackPolicies: MacroPolicies,
  season: SeasonType,
  treasury: number,
  difficulty: DifficultyLevel,
  currentMonth?: number,
  currentYear?: number
): {
  totalRegionalPopulation: number;
  totalRegionalJobs: number;
  bestRegionalPci: number;
} {
  let totalRegionalPopulation = activeMetrics.population;
  let totalRegionalJobs = activeMetrics.labor.totalEmployed;
  let bestRegionalPci = activeMetrics.pci;

  for (const key of unlockedRegions) {
    if (key === activeRegionKey) continue;
    const savedReg = regionsMap?.[key];
    if (savedReg?.metrics && savedReg.grid === regionGrids[key]) {
      totalRegionalPopulation += savedReg.metrics.population;
      totalRegionalJobs += savedReg.metrics.labor.totalEmployed;
      bestRegionalPci = Math.max(bestRegionalPci, savedReg.metrics.pci);
      continue;
    }
    const otherGrid = savedReg?.grid ?? regionGrids[key];
    if (!otherGrid) continue;
    const m = calculateMacroEconomy(
      otherGrid,
      savedReg?.policies ?? fallbackPolicies,
      season,
      savedReg?.activeConcertMonths ?? 0,
      treasury,
      savedReg?.crisisMonthsElapsed ?? 0,
      difficulty,
      undefined,
      currentMonth,
      currentYear,
      savedReg?.cityLevel ?? 1
    );
    totalRegionalPopulation += m.population;
    totalRegionalJobs += m.labor.totalEmployed;
    bestRegionalPci = Math.max(bestRegionalPci, m.pci);
  }

  return {
    totalRegionalPopulation,
    totalRegionalJobs,
    bestRegionalPci,
  };
}

/**
 * Đồng bộ chỉ số giao thương liên vùng & tổng dân số mở rộng mà KHÔNG cộng gộp chỉ số kinh tế/dân số giữa các vùng
 */
export function aggregateUnlockedRegionsMetrics(
  regionGrids: Record<string, TileData[][]>,
  unlockedRegions: string[],
  activeRegionKey: string,
  activeMetrics: MacroMetrics,
  policies: MacroPolicies,
  season: SeasonType,
  activeConcertMonths: number,
  treasury: number,
  crisisMonthsElapsed: number,
  difficulty: DifficultyLevel = 'hard',
  tradeRoutes: InterRegionTradeRoute[] = [],
  regionsMap?: Record<string, RegionState>,
  currentMonth?: number,
  currentYear?: number,
  activeCityLevel: CityLevel = 1,
  devMode?: DevModeConfig
): MacroMetrics {
  const tradeSummary =
    unlockedRegions.length > 1 && tradeRoutes && tradeRoutes.length > 0
      ? calculateRegionalTradeSummary(
          regionGrids,
          unlockedRegions,
          tradeRoutes,
          policies,
          season,
          activeConcertMonths,
          treasury,
          crisisMonthsElapsed,
          difficulty
        )
      : null;

  const activeGrid = regionGrids[activeRegionKey];
  const activeTradeBonus = tradeSummary?.perRegionBonuses[activeRegionKey];
  const isolatedActiveMetrics =
    tradeSummary && activeGrid
      ? calculateMacroEconomy(
          activeGrid,
          policies,
          season,
          activeConcertMonths,
          treasury,
          crisisMonthsElapsed,
          difficulty,
          activeTradeBonus,
          currentMonth,
          currentYear,
          activeCityLevel,
          devMode
        )
      : applyDevModeToMetrics(activeMetrics, devMode);

  const totals = computeGlobalVictoryTotals(
    regionGrids,
    unlockedRegions,
    activeRegionKey,
    isolatedActiveMetrics,
    regionsMap,
    policies,
    season,
    treasury,
    difficulty,
    currentMonth,
    currentYear
  );

  const exportRev = activeTradeBonus?.exportRevenueBillion ?? 0;
  const importFee = activeTradeBonus?.transportFeeBillion ?? 0;
  const adjustedRevenue = Number(
    (isolatedActiveMetrics.monthlyRevenue + exportRev).toFixed(2)
  );
  const adjustedExpense = Number(
    (isolatedActiveMetrics.monthlyExpense + importFee).toFixed(2)
  );

  return applyDevModeToMetrics({
    ...isolatedActiveMetrics,
    monthlyRevenue: adjustedRevenue,
    monthlyExpense: adjustedExpense,
    netBalance: Number((adjustedRevenue - adjustedExpense).toFixed(2)),
    totalRegionalPopulation: totals.totalRegionalPopulation,
    totalRegionalJobs: totals.totalRegionalJobs,
    canExpandRegion:
      totals.totalRegionalPopulation >= EXPANSION_POP_TARGET &&
      treasury >= EXPANSION_TREASURY_TARGET,
    tradePowerPopBonus: activeTradeBonus?.importedPowerPop ?? 0,
    tradePowerBuildingsBonus: activeTradeBonus?.importedPowerBuildings ?? 0,
    tradeSupplyChainBonus: activeTradeBonus?.supplyChainBonus ?? 0,
    tradeExportRevenue: exportRev,
    tradeImportFee: importFee,
  }, devMode);
}

/**
 * Kiểm tra điều kiện Chiến thắng: Tổng Dân số >= 1200, PCI >= 75, unlockedRegions.length >= 2
 */
export function evaluateVictoryOutcome(
  metrics: MacroMetrics,
  unlockedRegionsCount: number,
  month: number,
  year: number,
  treasury: number,
  endlessMode?: boolean,
  globalOverride?: { totalPopulation: number; bestPci: number }
): RunSnapshot | null {
  if (endlessMode) return null;
  const effectivePop = globalOverride
    ? globalOverride.totalPopulation
    : Math.max(metrics.population, metrics.totalRegionalPopulation ?? 0);
  const effectivePci = globalOverride ? globalOverride.bestPci : metrics.pci;
  if (
    effectivePop >= VICTORY_POP_TARGET &&
    effectivePci >= VICTORY_PCI_TARGET &&
    unlockedRegionsCount >= VICTORY_MIN_REGIONS
  ) {
    return {
      outcome: 'victory',
      reason: `Đại Đô Thị Thịnh Vượng: Đạt ${effectivePop.toLocaleString(
        'vi-VN'
      )} cư dân liên vùng, chỉ số PCI ${Math.round(
        effectivePci
      )}/100 và mở rộng ${unlockedRegionsCount} vùng đô thị!`,
      month,
      year,
      treasury,
      population: effectivePop,
      pci: effectivePci,
      socialStability: metrics.socialStability,
    };
  }
  return null;
}

/**
 * Cho phép người chơi nhấn "Tiếp Tục Chơi Endless" trên Victory Modal
 */
export function continueEndlessAfterVictory(
  state: CityGameState
): CityGameState {
  return {
    ...state,
    mode: 'playing',
    snapshot: null,
    endlessMode: true,
    lastEventBanner:
      'Chế độ Endless đã kích hoạt! Hãy tiếp tục mở rộng tối đa 5 vùng đô thị & mạng lưới giao thương liên vùng.',
  };
}

/**
 * Thực thi Tổ chức Đại Nhạc Hội Quốc Tế có kiểm tra điều kiện chống hack tiền đầu game
 */
export function triggerShowbizConcert(state: CityGameState): {
  nextState: CityGameState;
  success: boolean;
  revenueAdded: number;
  error?: string;
} {
  const check = evaluateConcertEligibility(
    state.grid,
    state.metrics.population,
    state.activeConcertMonths
  );

  if (!check.canTriggerConcert) {
    return {
      nextState: {
        ...state,
        lastEventBanner: `Không thể tổ chức Concert: ${check.concertBlockReason}`,
      },
      success: false,
      revenueAdded: 0,
      error: check.concertBlockReason ?? 'Chưa đủ điều kiện tổ chức Concert.',
    };
  }

  const baseEventRevenue =
    check.readyStadiumCount * 2.5 +
    Math.min(4.0, state.metrics.population / 250) *
      (state.policies.citShowbiz / 20);
  const revenueAdded = Number(baseEventRevenue.toFixed(2));

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
    }))
  );
  const nextTreasury = Number((state.treasury + revenueAdded).toFixed(4));
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const rawMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    3,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );
  const nextMetrics = aggregateUnlockedRegionsMetrics(
    nextRegionGrids,
    state.unlockedRegions,
    regKey,
    rawMetrics,
    state.policies,
    state.season,
    3,
    nextTreasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const nextConcertState = reconcileCityCrisisState({
    ...state,
    activeConcertMonths: 3,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    lastEventBanner: `ĐẠI NHẠC HỘI SHOWBIZ QUỐC TẾ: Thu +${formatVnd(revenueAdded, true)} thuế sự kiện từ ${check.readyStadiumCount} Tổ hợp Showbiz (kéo dài 3 tháng)!`,
  });

  return {
    nextState: nextConcertState,
    success: true,
    revenueAdded,
  };
}

export function runConstructionSystemDay(grid: TileData[][]): {
  newlyCompletedNames: string[];
} {
  const newlyCompletedNames: string[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (tile.constructionRemainingDays > 0) {
        tile.constructionRemainingDays = Math.max(
          0,
          tile.constructionRemainingDays - 1
        );
        if (tile.constructionRemainingDays === 0) {
          newlyCompletedNames.push(
            `${TILE_LABELS[tile.type]} (${x + 1},${z + 1})`
          );
        }
      }
      if (tile.drainageRemainingDays && tile.drainageRemainingDays > 0) {
        tile.drainageRemainingDays = Math.max(0, tile.drainageRemainingDays - 1);
        if (tile.drainageRemainingDays === 0) {
          tile.hasDrainage = true;
          tile.isFlooded = false;
          newlyCompletedNames.push(`Cống Thoát Nước (${x + 1},${z + 1})`);
        }
      }
    }
  }

  return { newlyCompletedNames };
}

/**
 * FIX-06.1 (Report 01): Điều tiết Van Nhập Cư Độc Lập 3 Tầng (Phổ thông / Trung cấp / Bằng cấp).
 * Hủy bỏ van tổng dựa trên thất nghiệp gộp để không làm nghẽn oan nhóm đang thiếu người.
 */
export interface ImmigrationValveStatus {
  reductionPercent: number;
  jobReductionPercent: number;
  welfareReductionPercent: number;
  reason: string;
}

export function evaluateTieredImmigrationValves(
  state: Pick<CityGameState, 'grid'> & {
    policies?: MacroPolicies;
    metrics?: MacroMetrics;
  }
): TieredImmigrationValves {
  const policies = state.policies ?? createDefaultPolicies();
  const balance = getRegionLaborBalance(state.grid, policies);

  let remHousingU = 0;
  let remHousingS = 0;
  let remHousingE = 0;

  for (let z = 0; z < state.grid.length; z++) {
    for (let x = 0; x < (state.grid[z]?.length ?? 0); x++) {
      const tile = state.grid[z][x];
      if (
        !tile ||
        !isResidentialTile(tile.type) ||
        tile.constructionRemainingDays > 0 ||
        tile.isFlooded
      ) {
        continue;
      }
      const emptySpace = Math.max(0, tile.maxCapacity - tile.currentOccupants);
      if (emptySpace <= 0) continue;
      const comp =
        tile.type === 'res_high'
          ? RESIDENTIAL_TIER_COMPOSITION.res_high
          : tile.type === 'res_mid'
          ? RESIDENTIAL_TIER_COMPOSITION.res_mid
          : RESIDENTIAL_TIER_COMPOSITION.res_low;
      remHousingU += Math.min(emptySpace, Math.max(0, comp.unskilled - tile.occupantsByTier.unskilled));
      remHousingS += Math.min(emptySpace, Math.max(0, comp.skilled - tile.occupantsByTier.skilled));
      remHousingE += Math.min(emptySpace, Math.max(0, comp.educated - tile.occupantsByTier.educated));
    }
  }

  // 1. Nhóm Phổ thông: mở tối đa khi thất nghiệp Phổ thông < 8% và còn chỗ trống res_low / res_mid
  const uSupply = balance.supply.unskilled;
  const uEmployed = balance.filled.unskilled;
  const uIdle = balance.surplus.unskilled;
  const uRate = uSupply > 0 ? uIdle / uSupply : 0;
  const uIdleToDemandPct =
    balance.demand.unskilled > 0
      ? Math.round((uIdle / balance.demand.unskilled) * 100)
      : uIdle > 0
      ? 100
      : 0;
  let unskilledValve: ImmigrationTierValveDetail;
  if (remHousingU <= 0) {
    unskilledValve = {
      tier: 'unskilled',
      label: 'Phổ thông',
      status: 'closed',
      reductionPercent: 100,
      valveFactor: 0,
      supplyCount: uSupply,
      employedCount: uEmployed,
      unemploymentRatePercent: Math.round(uRate * 100),
      idleToDemandPercent: uIdleToDemandPct,
      idleCount: uIdle,
      demandCount: balance.demand.unskilled,
      openHousingSlots: 0,
      reason: 'Đóng 100%: hết chỗ ở Nhà Ống Phố Cổ / Chung Cư Mini.',
    };
  } else if (uRate < 0.08) {
    unskilledValve = {
      tier: 'unskilled',
      label: 'Phổ thông',
      status: 'open',
      reductionPercent: 0,
      valveFactor: 1,
      supplyCount: uSupply,
      employedCount: uEmployed,
      unemploymentRatePercent: Math.round(uRate * 100),
      idleToDemandPercent: uIdleToDemandPct,
      idleCount: uIdle,
      demandCount: balance.demand.unskilled,
      openHousingSlots: remHousingU,
      reason: `Mở 100%: thất nghiệp Phổ thông ${Math.round(uRate * 100)}% (< 8%) & còn ${remHousingU} chỗ.`,
    };
  } else if (uRate >= 0.35) {
    unskilledValve = {
      tier: 'unskilled',
      label: 'Phổ thông',
      status: 'closed',
      reductionPercent: 100,
      valveFactor: 0,
      supplyCount: uSupply,
      employedCount: uEmployed,
      unemploymentRatePercent: Math.round(uRate * 100),
      idleToDemandPercent: uIdleToDemandPct,
      idleCount: uIdle,
      demandCount: balance.demand.unskilled,
      openHousingSlots: remHousingU,
      reason: `Đóng 100%: thất nghiệp Phổ thông ${Math.round(uRate * 100)}% (≥ 35%).`,
    };
  } else {
    const red = Math.max(25, Math.min(95, Math.round(25 + ((uRate - 0.08) / 0.27) * 70)));
    unskilledValve = {
      tier: 'unskilled',
      label: 'Phổ thông',
      status: 'throttled',
      reductionPercent: red,
      valveFactor: Number(((100 - red) / 100).toFixed(2)),
      supplyCount: uSupply,
      employedCount: uEmployed,
      unemploymentRatePercent: Math.round(uRate * 100),
      idleToDemandPercent: uIdleToDemandPct,
      idleCount: uIdle,
      demandCount: balance.demand.unskilled,
      openHousingSlots: remHousingU,
      reason: `Giảm ${red}%: thất nghiệp Phổ thông ${Math.round(uRate * 100)}% (ngưỡng 8%).`,
    };
  }

  // 2 & 3. Nhóm Trung cấp & Bằng cấp: hãm/đóng độc lập khi nhàn rỗi vượt 10% tổng nhu cầu của chính nhóm đó
  const buildSkilledOrEducatedValve = (
    tier: 'skilled' | 'educated',
    label: 'Trung cấp' | 'Bằng cấp',
    supplyCount: number,
    employedCount: number,
    idleCount: number,
    demandCount: number,
    openSlots: number
  ): ImmigrationTierValveDetail => {
    const uPct = supplyCount > 0 ? Math.round((idleCount / supplyCount) * 100) : 0;
    const idleToDemandPct =
      demandCount > 0 ? Math.round((idleCount / demandCount) * 100) : idleCount > 0 ? 100 : 0;
    if (openSlots <= 0) {
      return {
        tier,
        label,
        status: 'closed',
        reductionPercent: 100,
        valveFactor: 0,
        supplyCount,
        employedCount,
        unemploymentRatePercent: uPct,
        idleToDemandPercent: idleToDemandPct,
        idleCount,
        demandCount,
        openHousingSlots: 0,
        reason: `Đóng 100%: hết chỗ ở Chung Cư Mini / CC Cao Cấp cho ${label}.`,
      };
    }
    if (demandCount > 0) {
      if (idleCount <= demandCount * 0.1) {
        return {
          tier,
          label,
          status: 'open',
          reductionPercent: 0,
          valveFactor: 1,
          supplyCount,
          employedCount,
          unemploymentRatePercent: uPct,
          idleToDemandPercent: idleToDemandPct,
          idleCount,
          demandCount,
          openHousingSlots: openSlots,
          reason: `Mở 100%: nhàn rỗi ${idleCount}/${demandCount} (≤ 10% nhu cầu ${label}).`,
        };
      }
      const idleToDemand = idleCount / demandCount;
      if (idleToDemand >= 0.4) {
        return {
          tier,
          label,
          status: 'closed',
          reductionPercent: 100,
          valveFactor: 0,
          supplyCount,
          employedCount,
          unemploymentRatePercent: uPct,
          idleToDemandPercent: idleToDemandPct,
          idleCount,
          demandCount,
          openHousingSlots: openSlots,
          reason: `Đóng 100%: nhàn rỗi ${idleCount} (${Math.round(idleToDemand * 100)}% nhu cầu ${label}).`,
        };
      }
      const red = Math.max(
        30,
        Math.min(95, Math.round(30 + ((idleToDemand - 0.1) / 0.3) * 65))
      );
      return {
        tier,
        label,
        status: 'throttled',
        reductionPercent: red,
        valveFactor: Number(((100 - red) / 100).toFixed(2)),
        supplyCount,
        employedCount,
        unemploymentRatePercent: uPct,
        idleToDemandPercent: idleToDemandPct,
        idleCount,
        demandCount,
        openHousingSlots: openSlots,
        reason: `Giảm ${red}%: nhàn rỗi ${idleCount} vượt 10% nhu cầu ${label} (${demandCount}).`,
      };
    }
    // Chưa có công trình tuyển dụng nhóm này: cho phép lấp nhẹ giai đoạn khởi đầu (< 45 dân) rồi đóng
    if (supplyCount < 45) {
      return {
        tier,
        label,
        status: 'throttled',
        reductionPercent: 50,
        valveFactor: 0.5,
        supplyCount,
        employedCount,
        unemploymentRatePercent: uPct,
        idleToDemandPercent: idleToDemandPct,
        idleCount,
        demandCount: 0,
        openHousingSlots: openSlots,
        reason: `Giảm 50%: chưa có việc làm ${label}, đón cư dân nền ban đầu.`,
      };
    }
    return {
      tier,
      label,
      status: 'closed',
      reductionPercent: 100,
      valveFactor: 0,
      supplyCount,
      employedCount,
      unemploymentRatePercent: uPct,
      idleToDemandPercent: idleToDemandPct,
      idleCount,
      demandCount: 0,
      openHousingSlots: openSlots,
      reason: `Đóng 100%: chưa có nhu cầu tuyển dụng ${label}.`,
    };
  };

  const skilledValve = buildSkilledOrEducatedValve(
    'skilled',
    'Trung cấp',
    balance.supply.skilled,
    balance.filled.skilled,
    balance.surplus.skilled,
    balance.demand.skilled,
    remHousingS
  );
  const educatedValve = buildSkilledOrEducatedValve(
    'educated',
    'Bằng cấp',
    balance.supply.educated,
    balance.filled.educated,
    balance.surplus.educated,
    balance.demand.educated,
    remHousingE
  );

  const activeTiers = [unskilledValve, skilledValve, educatedValve].filter(
    (t) => t.openHousingSlots > 0
  );
  const overallReductionPercent =
    activeTiers.length > 0
      ? Math.round(
          activeTiers.reduce((acc, t) => acc + t.reductionPercent, 0) / activeTiers.length
        )
      : 0;

  const fmtSummary = (v: ImmigrationTierValveDetail): string =>
    v.status === 'open'
      ? `${v.label}: Mở 100%`
      : v.status === 'closed'
      ? `${v.label}: Đóng`
      : `${v.label}: Giảm ${v.reductionPercent}%`;

  const summaryLabel = `${fmtSummary(unskilledValve)} · ${fmtSummary(skilledValve)} · ${fmtSummary(educatedValve)}`;

  return {
    unskilled: unskilledValve,
    skilled: skilledValve,
    educated: educatedValve,
    overallReductionPercent,
    summaryLabel,
  };
}

export function evaluateImmigrationValve(
  grid: TileData[][],
  metrics: MacroMetrics,
  policies?: MacroPolicies
): ImmigrationValveStatus {
  const valves = evaluateTieredImmigrationValves({ grid, policies, metrics });
  const parts = [
    `Phổ thông: ${valves.unskilled.status === 'open' ? 'Mở 100%' : `Giảm ${valves.unskilled.reductionPercent}%`}`,
    `Trung cấp: ${valves.skilled.status === 'open' ? 'Mở 100%' : `Giảm ${valves.skilled.reductionPercent}%`}`,
    `Bằng cấp: ${valves.educated.status === 'open' ? 'Mở 100%' : `Giảm ${valves.educated.reductionPercent}%`}`,
  ];
  return {
    reductionPercent: valves.overallReductionPercent,
    jobReductionPercent: valves.overallReductionPercent,
    welfareReductionPercent: 0,
    reason: `Điều tiết 3 tầng độc lập — ${parts.join(' · ')}.`,
  };
}

function computeDeterministicTargetComposition(
  targetTotal: number,
  comp: LaborTierCounts
): LaborTierCounts {
  const compTotal = comp.unskilled + comp.skilled + comp.educated;
  if (targetTotal <= 0 || compTotal <= 0) {
    return { unskilled: 0, skilled: 0, educated: 0 };
  }
  if (targetTotal >= compTotal) {
    return { ...comp };
  }
  const exactU = (targetTotal * comp.unskilled) / compTotal;
  const exactS = (targetTotal * comp.skilled) / compTotal;
  const exactE = (targetTotal * comp.educated) / compTotal;

  let u = Math.min(comp.unskilled, Math.floor(exactU));
  let s = Math.min(comp.skilled, Math.floor(exactS));
  let e = Math.min(comp.educated, Math.floor(exactE));

  let rem = targetTotal - (u + s + e);
  const remainders: { tier: keyof LaborTierCounts; frac: number }[] = [
    { tier: 'unskilled' as const, frac: exactU - Math.floor(exactU) },
    { tier: 'skilled' as const, frac: exactS - Math.floor(exactS) },
    { tier: 'educated' as const, frac: exactE - Math.floor(exactE) },
  ].sort((a, b) => b.frac - a.frac);

  for (const item of remainders) {
    if (rem <= 0) break;
    if (item.tier === 'unskilled' && u < comp.unskilled) {
      u++;
      rem--;
    } else if (item.tier === 'skilled' && s < comp.skilled) {
      s++;
      rem--;
    } else if (item.tier === 'educated' && e < comp.educated) {
      e++;
      rem--;
    }
  }
  return { unskilled: u, skilled: s, educated: e };
}

/**
 * HỆ THỐNG 2: ImmigrationSystem — Sinh dân tự nhiên 100% tất định & điều tiết độc lập 3 tầng
 */
export function runImmigrationSystemStep(
  grid: TileData[][],
  policies: MacroPolicies,
  happiness: number,
  metrics?: MacroMetrics
): number {
  let totalNewImmigrants = 0;
  const brainDrainActive = policies.pitEducated > 25;
  const valves = evaluateTieredImmigrationValves({ grid, policies, metrics });

  let openUnskilledJobs = 0;
  let openSkilledJobs = 0;
  let openEducatedJobs = 0;

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const t = grid[z][x];
      if (isWorkplaceTile(t.type) && t.constructionRemainingDays === 0) {
        const effectiveReq = getEffectiveRequiredWorkers(t.requiredWorkers);
        openUnskilledJobs += Math.max(
          0,
          effectiveReq.unskilled - Math.min(effectiveReq.unskilled, t.assignedWorkers.unskilled)
        );
        openSkilledJobs += Math.max(
          0,
          effectiveReq.skilled - Math.min(effectiveReq.skilled, t.assignedWorkers.skilled)
        );
        openEducatedJobs += Math.max(
          0,
          effectiveReq.educated - Math.min(effectiveReq.educated, t.assignedWorkers.educated)
        );
      }
    }
  }

  const happinessFactor = Math.max(0.25, happiness / 80);

  const scaleWantByValve = (want: number, factor: number, capRem: number): number => {
    if (want <= 0 || factor <= 0 || capRem <= 0) return 0;
    if (factor >= 1) return Math.min(capRem, want);
    const scaled = Math.floor(want * factor);
    return Math.min(capRem, scaled > 0 ? scaled : factor >= 0.4 ? 1 : 0);
  };

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (!isResidentialTile(tile.type)) continue;
      if (tile.constructionRemainingDays > 0 || tile.isFlooded) continue;

      if (tile.type === 'res_high') {
        tile.occupantsByTier.unskilled = 0;
        tile.currentOccupants =
          tile.occupantsByTier.skilled + tile.occupantsByTier.educated;
      }

      const emptySpace = tile.maxCapacity - tile.currentOccupants;
      if (emptySpace <= 0) continue;

      const nearRoad = hasNeighborOfType(grid, x, z, [
        'road_alley',
        'road_urban',
        'road_ring',
        'road_highway',
      ]);
      if (!nearRoad) continue;

      // FIX-06.2: Khóa cứng tỷ lệ cư dân chung cư 100% tất định (0 random)
      const comp =
        tile.type === 'res_high'
          ? RESIDENTIAL_TIER_COMPOSITION.res_high
          : tile.type === 'res_mid'
          ? RESIDENTIAL_TIER_COMPOSITION.res_mid
          : RESIDENTIAL_TIER_COMPOSITION.res_low;

      let baseStep = 0;
      if (tile.type === 'res_low') {
        const jobBoost = openUnskilledJobs > 0 ? 1 : 0;
        baseStep = Math.min(
          emptySpace,
          Math.max(1, Math.round((1 + jobBoost) * happinessFactor))
        );
      } else if (tile.type === 'res_mid') {
        const jobBoost = openSkilledJobs > 0 ? 4 : 0;
        baseStep = Math.min(
          emptySpace,
          Math.max(4, Math.round((8 + jobBoost) * happinessFactor))
        );
      } else if (tile.type === 'res_high') {
        const jobBoost = openEducatedJobs + openSkilledJobs > 0 ? 12 : 0;
        baseStep = Math.min(
          emptySpace,
          Math.max(15, Math.round((28 + jobBoost) * happinessFactor))
        );
      }

      if (baseStep <= 0) continue;

      const curU = tile.occupantsByTier.unskilled;
      const curS = tile.occupantsByTier.skilled;
      const curE = tile.occupantsByTier.educated;
      const capRemU = Math.max(0, comp.unskilled - curU);
      const capRemS = Math.max(0, comp.skilled - curS);
      const capRemE = Math.max(0, comp.educated - curE);

      const targetTotal = Math.min(tile.maxCapacity, tile.currentOccupants + baseStep);
      const ideal = computeDeterministicTargetComposition(targetTotal, comp);

      let wantU = Math.max(0, Math.min(capRemU, ideal.unskilled - curU));
      let wantS = Math.max(0, Math.min(capRemS, ideal.skilled - curS));
      let wantE = Math.max(0, Math.min(capRemE, ideal.educated - curE));

      // Nếu bước tăng làm tròn khiến tầng có chỗ trống không tăng, bù đúng 1 người theo thâm hụt chuẩn
      if (wantU + wantS + wantE === 0) {
        if (capRemU > 0 && valves.unskilled.valveFactor > 0) wantU = 1;
        else if (capRemS > 0 && valves.skilled.valveFactor > 0) wantS = 1;
        else if (capRemE > 0 && valves.educated.valveFactor > 0) wantE = 1;
      }

      const addUnskilled = scaleWantByValve(wantU, valves.unskilled.valveFactor, capRemU);
      let addSkilled = scaleWantByValve(wantS, valves.skilled.valveFactor, capRemS);
      let addEducated = scaleWantByValve(wantE, valves.educated.valveFactor, capRemE);

      // Brain drain: giảm một nửa lượng Bằng cấp, chuyển phần thừa sang Trung cấp trong trần sức chứa.
      if (brainDrainActive && addEducated > 0) {
        const reducedEducated = Math.floor(addEducated * 0.5);
        const shift = addEducated - reducedEducated;
        addEducated = reducedEducated;
        addSkilled = Math.min(capRemS, addSkilled + shift);
      }

      const actualAdded = addUnskilled + addSkilled + addEducated;
      if (actualAdded <= 0) continue;

      tile.occupantsByTier.unskilled += addUnskilled;
      tile.occupantsByTier.skilled += addSkilled;
      tile.occupantsByTier.educated += addEducated;
      tile.currentOccupants =
        tile.occupantsByTier.unskilled +
        tile.occupantsByTier.skilled +
        tile.occupantsByTier.educated;
      totalNewImmigrants += actualAdded;
    }
  }

  return totalNewImmigrants;
}

/**
 * NU01 & RI01: Đã hủy bỏ hoàn toàn cơ chế tự động nâng bậc cư dân cũ trong nhà ở.
 * Giữ nguyên tỷ lệ cơ cấu cư dân và không vượt trần sức chứa nhà ở.
 */
export function runTrainingUpskillingDay(
  _grid: TileData[][],
  _policies: MacroPolicies
): number {
  return 0;
}

/**
 * Hậu quả lan truyền trong Khủng hoảng (Snowball Emigration)
 */
export function runCrisisEmigrationStep(
  grid: TileData[][],
  emigrationRate: number
): number {
  if (emigrationRate <= 0) return 0;
  let totalEmigrated = 0;
  const clampedRate = Math.min(0.9, Math.max(0, emigrationRate));

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (!isResidentialTile(tile.type) || tile.currentOccupants <= 0) continue;

      const leaveCount = Math.min(
        tile.currentOccupants,
        Math.max(1, Math.round(tile.currentOccupants * clampedRate))
      );

      let remToLeave = leaveCount;
      const leaveEdu = Math.min(
        tile.occupantsByTier.educated,
        Math.round(
          leaveCount * (tile.occupantsByTier.educated / tile.currentOccupants)
        )
      );
      tile.occupantsByTier.educated -= leaveEdu;
      remToLeave -= leaveEdu;

      const leaveSkilled = Math.min(
        tile.occupantsByTier.skilled,
        Math.min(
          remToLeave,
          Math.ceil(
            leaveCount * (tile.occupantsByTier.skilled / tile.currentOccupants)
          )
        )
      );
      tile.occupantsByTier.skilled -= leaveSkilled;
      remToLeave -= leaveSkilled;

      const leaveUnskilled = Math.min(
        tile.occupantsByTier.unskilled,
        remToLeave
      );
      tile.occupantsByTier.unskilled -= leaveUnskilled;
      remToLeave -= leaveUnskilled;

      while (
        remToLeave > 0 &&
        tile.occupantsByTier.educated +
          tile.occupantsByTier.skilled +
          tile.occupantsByTier.unskilled >
          0
      ) {
        if (tile.occupantsByTier.educated > 0) {
          tile.occupantsByTier.educated--;
          remToLeave--;
        } else if (tile.occupantsByTier.skilled > 0) {
          tile.occupantsByTier.skilled--;
          remToLeave--;
        } else if (tile.occupantsByTier.unskilled > 0) {
          tile.occupantsByTier.unskilled--;
          remToLeave--;
        }
      }

      const newTotal =
        tile.occupantsByTier.unskilled +
        tile.occupantsByTier.skilled +
        tile.occupantsByTier.educated;
      totalEmigrated += tile.currentOccupants - newTotal;
      tile.currentOccupants = newTotal;
    }
  }

  return totalEmigrated;
}

const CENTRAL_REGION_KEY = '4,4';

/**
 * REG05.0: Cấp độ của Thành phố Trung tâm (Vùng 1 / '4,4').
 * Tuyệt đối không dùng cấp độ vùng đang điều hành để khóa ngược Giao thương Liên Vùng.
 */
export function getCentralRegionCityLevel(
  state: Pick<CityGameState, 'regions' | 'activeRegion' | 'cityLevel'>
): CityLevel {
  const central = state.regions?.[CENTRAL_REGION_KEY];
  const activeKey = `${state.activeRegion?.rx ?? 4},${state.activeRegion?.rz ?? 4}`;
  if (activeKey === CENTRAL_REGION_KEY) {
    // Đang đứng ở Vùng Trung tâm: dùng cấp cao nhất giữa state và RegionState.
    return Math.max(
      central?.cityLevel ?? 1,
      state.cityLevel ?? 1
    ) as CityLevel;
  }
  // Vùng khác: chỉ tin cậy RegionState của Vùng Trung tâm, không dùng cityLevel vùng đang điều hành.
  return central?.cityLevel ?? 1;
}

/**
 * REG05.0: Giao thương Liên Vùng mở khóa toàn cục khi Thành phố Trung tâm đạt
 * CityLevel >= 5, hoặc save cũ đã mở sẵn vùng 2–5.
 */
export function isInterRegionTradeUnlocked(
  state: Pick<
    CityGameState,
    | 'interRegionTradeUnlocked'
    | 'regions'
    | 'activeRegion'
    | 'cityLevel'
    | 'unlockedRegions'
  >
): boolean {
  if (state.interRegionTradeUnlocked) return true;
  if (
    Array.isArray(state.unlockedRegions) &&
    state.unlockedRegions.length > 1
  ) {
    return true;
  }
  return (
    getCentralRegionCityLevel(state) >= INTER_REGION_TRADE_REQUIRED_LEVEL
  );
}

export function createInitialGameState(
  startPlaying = false,
  difficulty: DifficultyLevel = 'hard'
): CityGameState {  const startKey = '4,4';
  const grid = createBiomeGrid('river_delta', 0);
  const policies = createDefaultPolicies();
  const season: SeasonType = 'dry';
  const diffSpec = getDifficultySpec(difficulty);
  const startingTreasury = diffSpec.startingTreasury;
  const rawMetrics = calculateMacroEconomy(
    grid,
    policies,
    season,
    0,
    startingTreasury,
    0,
    difficulty,
    undefined,
    1,
    2026,
    1
  );

  GlobalLedger.length = 0;

  const storedAutoRoadConnect =
    typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem('thinh_vuong_auto_road_connect_v1')
      : null;

  const initialState: CityGameState = {
    mode: startPlaying ? 'playing' : 'title',
    difficulty,
    endlessMode: false,
    day: 1,
    month: 1,
    year: 2026,
    treasury: startingTreasury,
    sharedTreasury: startingTreasury,
    sharedClock: { day: 1, month: 1, year: 2026, season },
    bestPci: rawMetrics.pci,
    season,
    activeConcertMonths: 0,
    selectedTool: 'road_urban',
    selectedTile: null,
    activeRegion: { rx: 4, rz: 4 },
    activeRegionId: 1,
    unlockedRegions: [startKey],
    regionBiomes: { [startKey]: 'river_delta' },
    regionGrids: { [startKey]: grid },
    regions: {},
    tradeRoutes: [],
    grid,
    policies,
    metrics: rawMetrics,
    lastEventBanner: `Ngân sách khởi điểm ${startingTreasury} Tỷ VNĐ (${diffSpec.label})! Hãy xây Đường [1-3] trước, sau đó phân lô Nhà ở & Công trình sát đường để cư dân di cư vào thành phố.`,
    snapshot: null,
    isCrisis: false,
    crisisTimer: 0,
    crisisMonthsElapsed: 0,
    consecutiveNegativeBudgetMonths: 0,
    lastEmigratedCount: 0,
    nextInstanceSeq: 1,
    globalLedger: [],
    latestSettlementReport: null,
    hasUnreadSettlement: false,
    dayTickIntervalMs: DEFAULT_DAY_TICK_MS,
    autoRoadConnect:
      storedAutoRoadConnect === null ? true : storedAutoRoadConnect === '1',
    interRegionTradeUnlocked: false,
    cityLevel: 1,
    onboardingStep: 1,
    onboardingCompleted: false,
    completedQuests: [],
    loans: [],
    deposits: [],
    lastDisasterGrantYear: null,
    floodPaidThisMonth: 0,
    lastSavedAt: null,
  };
  initialState.alerts = computeRegionAlerts(initialState);
  initialState.advisors = generateCityAdvisorBriefing(initialState);
  initialState.regions = {
    [startKey]: buildRegionStateFromCityState(initialState, startKey),
  };
  return initialState;
}

export const AUTOSAVE_STORAGE_KEY = 'thinh_vuong_city_autosave_v1';

export function formatAutoSaveTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds()
  )} · ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

export function hasPlayerActuallyPlayed(
  state: Partial<CityGameState> | null | undefined
): boolean {
  if (!state || !Array.isArray(state.grid)) return false;
  if (state.mode !== 'playing' && state.mode !== 'paused') return false;

  const hasBuiltOrDrainedTile = state.grid.some(
    (row) =>
      Array.isArray(row) &&
      row.some(
        (cell) =>
          cell && (Boolean(cell.hasDrainage) || isBuiltStructure(cell.type))
      )
  );
  const hasTimeProgressed =
    (typeof state.year === 'number' && state.year > 2026) ||
    (typeof state.month === 'number' && state.month > 1) ||
    (typeof state.day === 'number' && state.day > 1);
  const hasProgressRecords =
    (typeof state.nextInstanceSeq === 'number' && state.nextInstanceSeq > 1) ||
    (Array.isArray(state.globalLedger) && state.globalLedger.length > 0) ||
    (Array.isArray(state.completedQuests) && state.completedQuests.length > 0);

  return hasBuiltOrDrainedTile || hasTimeProgressed || hasProgressRecords;
}

export function saveGameStateToLocalStorage(
  state: CityGameState
): string | null {
  const savedAt = formatAutoSaveTimestamp();
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      hasPlayerActuallyPlayed(state)
    ) {
      const payload: CityGameState = {
        ...state,
        lastSavedAt: savedAt,
      };
      window.localStorage.setItem(
        AUTOSAVE_STORAGE_KEY,
        JSON.stringify(payload)
      );
    }
  } catch {
    // Ignore storage quota or private mode errors silently
  }
  return savedAt;
}

function normalizeGridTilesCompat(grid: TileData[][]): TileData[][] {
  const usedDisplayNames = new Set<string>();
  for (const row of grid) {
    for (const cell of row) {
      if (cell.displayName) {
        usedDisplayNames.add(cell.displayName);
      }
    }
  }

  return grid.map((row) =>
    row.map((cell) => {
      const isUpgraded = Boolean(cell.isUpgraded);
      const isCustomRenamed = Boolean(cell.isCustomRenamed);
      let displayName = cell.displayName;
      if (!displayName && isBuiltStructure(cell.type)) {
        if (isCustomRenamed && cell.customName) {
          displayName = cell.customName;
        } else {
          displayName = generateDeterministicVietnameseDisplayName(
            cell.type,
            cell.x,
            cell.z,
            cell.instanceId,
            cell.elevation,
            isUpgraded,
            usedDisplayNames
          );
        }
        usedDisplayNames.add(displayName);
      }
      return {
        ...cell,
        isUpgraded,
        isDrainageUpgraded: Boolean(cell.isDrainageUpgraded),
        ownershipType:
          cell.ownershipType ??
          (isBuiltStructure(cell.type) ? 'public_ppp' : undefined),
        isSpontaneous: Boolean(cell.isSpontaneous),
        isCustomRenamed,
        isFlagBoulevard: cell.type === 'road_urban' ? Boolean(cell.isFlagBoulevard) : false,
        displayName,
        publicLandAgeDays: cell.isReservedPublicLand
          ? cell.publicLandAgeDays ?? 0
          : undefined,
        auctionRemainingDays: cell.isReservedPublicLand
          ? cell.auctionRemainingDays ?? 0
          : undefined,
        auctionTotalDays: cell.isReservedPublicLand
          ? cell.auctionTotalDays ?? 0
          : undefined,
        occupantsByTier: cell.occupantsByTier
          ? { ...cell.occupantsByTier }
          : { unskilled: 0, skilled: 0, educated: 0 },
        requiredWorkers: cell.requiredWorkers
          ? { ...cell.requiredWorkers }
          : { unskilled: 0, skilled: 0, educated: 0 },
        assignedWorkers: cell.assignedWorkers
          ? { ...cell.assignedWorkers }
          : { unskilled: 0, skilled: 0, educated: 0 },
      };
    })
  );
}

export function loadGameStateFromLocalStorage(): CityGameState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CityGameState>;
    if (
      !parsed ||
      !Array.isArray(parsed.grid) ||
      typeof parsed.treasury !== 'number' ||
      !parsed.policies ||
      !parsed.metrics ||
      !hasPlayerActuallyPlayed(parsed)
    ) {
      return null;
    }
    const base = createInitialGameState(true, parsed.difficulty ?? 'hard');
    const activeReg = parsed.activeRegion ?? { rx: 4, rz: 4 };
    const activeKey = `${activeReg.rx},${activeReg.rz}`;

    // Di trú an toàn save cũ sang kiến trúc 5 Vùng Độc lập (legacy city -> Vùng 1 '4,4')
    const rawUnlocked =
      Array.isArray(parsed.unlockedRegions) && parsed.unlockedRegions.length > 0
        ? parsed.unlockedRegions
        : ['4,4'];
    const prioritized = Array.from(
      new Set(['4,4', activeKey, ...rawUnlocked])
    ).filter((k) => parsed.regionGrids?.[k] || parsed.regions?.[k] || k === activeKey || k === '4,4');
    const normalizedUnlocked = prioritized.slice(0, MAX_REGIONS);
    if (!normalizedUnlocked.includes(activeKey)) {
      normalizedUnlocked[normalizedUnlocked.length - 1] = activeKey;
    }

    const normalizedGrid = normalizeGridTilesCompat(parsed.grid);
    const normalizedRegionGrids: Record<string, TileData[][]> = {};
    const normalizedBiomes: Record<string, RegionBiome> = {};

    for (const key of normalizedUnlocked) {
      const regSourceGrid = parsed.regions?.[key]?.grid ?? parsed.regionGrids?.[key];
      const sourceGrid =
        key === activeKey
          ? normalizedGrid
          : regSourceGrid
          ? normalizeGridTilesCompat(regSourceGrid)
          : createBiomeGrid('river_delta', 0);
      normalizedRegionGrids[key] = sourceGrid;

      const [rxStr, rzStr] = key.split(',');
      const slot = HORIZONTAL_REGION_SLOTS.find(
        (s) => s.rx === Number(rxStr) && s.rz === Number(rzStr)
      );
      normalizedBiomes[key] =
        parsed.regions?.[key]?.biome ??
        parsed.regionBiomes?.[key] ??
        slot?.suggestedBiome ??
        'river_delta';
    }

    const normalizedTradeRoutes: InterRegionTradeRoute[] = Array.isArray(
      parsed.tradeRoutes
    )
      ? parsed.tradeRoutes.filter(
          (r) =>
            r &&
            r.fromRegionKey !== r.toRegionKey &&
            normalizedUnlocked.includes(r.fromRegionKey) &&
            normalizedUnlocked.includes(r.toRegionKey)
        )
      : [];

    const mergedPolicies = {
      ...base.policies,
      ...parsed.policies,
    };
    const season = parsed.season ?? 'dry';
    const currentDay = parsed.day ?? 1;
    const currentMonth = parsed.month ?? 1;
    const currentYear = parsed.year ?? 2026;
    const sharedTreasury = parsed.sharedTreasury ?? parsed.treasury;

    const normalizedRegions: Record<string, RegionState> = {};
    for (const key of normalizedUnlocked) {
      const [rxStr, rzStr] = key.split(',');
      const rx = Number(rxStr ?? 4);
      const rz = Number(rzStr ?? 4);
      const existingReg = parsed.regions?.[key];
      const regGrid = normalizedRegionGrids[key];
      const regPolicies = existingReg?.policies
        ? { ...base.policies, ...existingReg.policies }
        : key === activeKey
        ? mergedPolicies
        : createDefaultPolicies();
      const regCityLevel: CityLevel =
        existingReg?.cityLevel ??
        (key === activeKey ? parsed.cityLevel ?? 1 : 1);
      const regCrisisElapsed =
        existingReg?.crisisMonthsElapsed ??
        (key === activeKey ? parsed.crisisMonthsElapsed ?? 0 : 0);
      const regConcert =
        existingReg?.activeConcertMonths ??
        (key === activeKey ? parsed.activeConcertMonths ?? 0 : 0);

      const regRawMetrics = calculateMacroEconomy(
        regGrid,
        regPolicies,
        season,
        regConcert,
        sharedTreasury,
        regCrisisElapsed,
        parsed.difficulty ?? 'hard',
        undefined,
        currentMonth,
        currentYear,
        regCityLevel
      );

      const tempRegionState: RegionState = {
        regionId: getRegionIdFromKey(key),
        regionKey: key,
        rx,
        rz,
        name: existingReg?.name ?? getRegionName(rx, rz, normalizedBiomes[key]),
        biome: normalizedBiomes[key],
        unlocked: true,
        cityLevel: regCityLevel,
        grid: regGrid,
        policies: regPolicies,
        metrics: regRawMetrics,
        activeConcertMonths: regConcert,
        isCrisis:
          existingReg?.isCrisis ?? (key === activeKey ? Boolean(parsed.isCrisis) : false),
        crisisType:
          existingReg?.crisisType ?? (key === activeKey ? parsed.crisisType : undefined),
        crisisTimer:
          existingReg?.crisisTimer ?? (key === activeKey ? parsed.crisisTimer ?? 0 : 0),
        crisisMonthsElapsed: regCrisisElapsed,
        consecutiveNegativeBudgetMonths:
          existingReg?.consecutiveNegativeBudgetMonths ??
          (key === activeKey ? parsed.consecutiveNegativeBudgetMonths ?? 0 : 0),
        lastEmigratedCount:
          existingReg?.lastEmigratedCount ??
          (key === activeKey ? parsed.lastEmigratedCount ?? 0 : 0),
        latestSettlementReport:
          existingReg?.latestSettlementReport ??
          (key === activeKey ? parsed.latestSettlementReport ?? null : null),
        hasUnreadSettlement:
          existingReg?.hasUnreadSettlement ??
          (key === activeKey ? Boolean(parsed.hasUnreadSettlement) : false),
        globalLedger:
          existingReg?.globalLedger ??
          (key === activeKey && Array.isArray(parsed.globalLedger)
            ? parsed.globalLedger
            : []),
        onboardingStep:
          existingReg?.onboardingStep ??
          (key === activeKey ? parsed.onboardingStep ?? 1 : 1),
        onboardingCompleted:
          existingReg?.onboardingCompleted ??
          (key === activeKey ? Boolean(parsed.onboardingCompleted) : false),
        completedQuests:
          existingReg?.completedQuests ??
          (key === activeKey && Array.isArray(parsed.completedQuests)
            ? parsed.completedQuests
            : []),
        nextInstanceSeq:
          existingReg?.nextInstanceSeq ??
          (key === activeKey ? parsed.nextInstanceSeq ?? 1 : 1),
        lastDisasterGrantYear:
          existingReg?.lastDisasterGrantYear ??
          (key === activeKey ? parsed.lastDisasterGrantYear ?? null : null),
        floodPaidThisMonth:
          existingReg?.floodPaidThisMonth ??
          (key === activeKey ? parsed.floodPaidThisMonth ?? 0 : 0),
        advisors: null,
        alerts: [],
      };
      tempRegionState.alerts = computeRegionAlerts({
        day: currentDay,
        month: currentMonth,
        season,
        isCrisis: tempRegionState.isCrisis,
        crisisTimer: tempRegionState.crisisTimer,
        metrics: tempRegionState.metrics,
        policies: tempRegionState.policies,
      });
      normalizedRegions[key] = tempRegionState;
    }

    const activeRegionState = normalizedRegions[activeKey];
    const activeCityLevel = activeRegionState?.cityLevel ?? parsed.cityLevel ?? 1;
    const rawMetrics = calculateMacroEconomy(
      normalizedGrid,
      mergedPolicies,
      season,
      parsed.activeConcertMonths ?? 0,
      sharedTreasury,
      parsed.crisisMonthsElapsed ?? 0,
      parsed.difficulty ?? 'hard',
      undefined,
      currentMonth,
      currentYear,
      activeCityLevel
    );
    const syncedMetrics = aggregateUnlockedRegionsMetrics(
      normalizedRegionGrids,
      normalizedUnlocked,
      activeKey,
      rawMetrics,
      mergedPolicies,
      season,
      parsed.activeConcertMonths ?? 0,
      sharedTreasury,
      parsed.crisisMonthsElapsed ?? 0,
      parsed.difficulty ?? 'hard',
      normalizedTradeRoutes,
      normalizedRegions,
      currentMonth,
      currentYear,
      activeCityLevel
    );

    const clampedTickMs = Math.max(
      MIN_DAY_TICK_MS,
      Math.min(MAX_DAY_TICK_MS, parsed.dayTickIntervalMs ?? DEFAULT_DAY_TICK_MS)
    );

    const hydratedState: CityGameState = {
      ...base,
      ...parsed,
      difficulty: parsed.difficulty ?? 'hard',
      endlessMode: parsed.endlessMode ?? false,
      treasury: sharedTreasury,
      sharedTreasury,
      sharedClock: { day: currentDay, month: currentMonth, year: currentYear, season },
      dayTickIntervalMs: clampedTickMs,
      activeRegion: activeReg,
      activeRegionId: getRegionIdFromKey(activeKey),
      unlockedRegions: normalizedUnlocked,
      regionBiomes: normalizedBiomes,
      regionGrids: normalizedRegionGrids,
      regions: normalizedRegions,
      tradeRoutes: normalizedTradeRoutes,
      grid: normalizedGrid,
      policies: mergedPolicies,
      metrics: syncedMetrics,
      cityLevel: activeCityLevel,
      onboardingStep: activeRegionState?.onboardingStep ?? parsed.onboardingStep ?? 1,
      onboardingCompleted:
        activeRegionState?.onboardingCompleted ?? parsed.onboardingCompleted ?? false,
      completedQuests: activeRegionState?.completedQuests ?? [],
      loans: Array.isArray(parsed.loans) ? parsed.loans : [],
      deposits: Array.isArray(parsed.deposits) ? parsed.deposits : [],
      autoRoadConnect: parsed.autoRoadConnect ?? true,
      interRegionTradeUnlocked:
        parsed.interRegionTradeUnlocked ??
        (normalizedUnlocked.length > 1 ||
          (normalizedRegions[CENTRAL_REGION_KEY]?.cityLevel ??
            (activeKey === CENTRAL_REGION_KEY ? activeCityLevel : 1)) >=
            INTER_REGION_TRADE_REQUIRED_LEVEL),
      lastSavedAt: parsed.lastSavedAt ?? null,
    };
    hydratedState.alerts = computeRegionAlerts(hydratedState);
    hydratedState.advisors = generateCityAdvisorBriefing(hydratedState);
    if (hydratedState.regions && hydratedState.regions[activeKey]) {
      hydratedState.regions[activeKey].metrics = syncedMetrics;
      hydratedState.regions[activeKey].alerts = hydratedState.alerts;
      hydratedState.regions[activeKey].advisors = hydratedState.advisors;
    }
    return hydratedState;
  } catch {
    return null;
  }
}

export function clearSavedGameState(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(AUTOSAVE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors silently
  }
}

export function setDayTickInterval(
  state: CityGameState,
  intervalMs: number
): CityGameState {
  const clamped = Math.max(
    MIN_DAY_TICK_MS,
    Math.min(MAX_DAY_TICK_MS, Math.round(intervalMs))
  );
  return {
    ...state,
    dayTickIntervalMs: clamped,
  };
}

export function selectOrUnlockRegion(
  state: CityGameState,
  rx: number,
  rz: number,
  biome?: RegionBiome
): { nextState: CityGameState; unlockedNew: boolean; error?: string } {
  if (rx < 0 || rx >= REGION_GRID_SIZE || rz < 0 || rz >= REGION_GRID_SIZE) {
    return {
      nextState: state,
      unlockedNew: false,
      error: 'Tọa độ vùng không hợp lệ.',
    };
  }

  const currentKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const syncedRegionGrids = { ...state.regionGrids, [currentKey]: state.grid };
  const savedCurrentRegion = buildRegionStateFromCityState(state, currentKey);
  const syncedRegions: Record<string, RegionState> = {
    ...(state.regions ?? {}),
    [currentKey]: savedCurrentRegion,
  };

  const targetKey = `${rx},${rz}`;
  const isAlreadyUnlocked = state.unlockedRegions.includes(targetKey);
  const existingBiomes: Record<string, RegionBiome> = {
    '4,4': 'river_delta',
    ...(state.regionBiomes ?? {}),
  };

  const globalTotalsBefore = computeGlobalVictoryTotals(
    syncedRegionGrids,
    state.unlockedRegions,
    currentKey,
    state.metrics,
    syncedRegions,
    state.policies,
    state.season,
    state.treasury,
    state.difficulty,
    state.month,
    state.year
  );

  if (!isAlreadyUnlocked) {
    if (state.unlockedRegions.length >= MAX_REGIONS) {
      return {
        nextState: state,
        unlockedNew: false,
        error: `Đã mở khóa tối đa ${MAX_REGIONS}/${MAX_REGIONS} vùng đô thị liên kết!`,
      };
    }
    const eligiblePop = Math.max(
      state.metrics.population,
      state.metrics.totalRegionalPopulation ?? 0,
      globalTotalsBefore.totalRegionalPopulation
    );
    if (
      eligiblePop < EXPANSION_POP_TARGET ||
      state.treasury < EXPANSION_TREASURY_TARGET
    ) {
      return {
        nextState: state,
        unlockedNew: false,
        error: `Cần đạt tối thiểu ${EXPANSION_POP_TARGET.toLocaleString('vi-VN')} dân (hiện có ${eligiblePop.toLocaleString('vi-VN')}) và ngân sách dương từ ${EXPANSION_TREASURY_TARGET} Tỷ VNĐ trở lên để mở rộng sang thành phố mới!`,
      };
    }

    const slot = HORIZONTAL_REGION_SLOTS.find((s) => s.rx === rx && s.rz === rz);
    const chosenBiome: RegionBiome =
      biome ?? existingBiomes[targetKey] ?? slot?.suggestedBiome ?? 'river_delta';
    const newGrid = createBiomeGrid(chosenBiome, rx * 11 + rz * 7);
    const nextTreasury = Number(
      (state.treasury - EXPANSION_TREASURY_TARGET).toFixed(4)
    );
    const nextUnlocked = [...state.unlockedRegions, targetKey];
    const nextRegionGrids = { ...syncedRegionGrids, [targetKey]: newGrid };
    const nextRegionBiomes = { ...existingBiomes, [targetKey]: chosenBiome };
    const freshPolicies = createDefaultPolicies();
    const freshCityLevel: CityLevel = 1;

    const rawMetrics = calculateMacroEconomy(
      newGrid,
      freshPolicies,
      state.season,
      0,
      nextTreasury,
      0,
      state.difficulty,
      undefined,
      state.month,
      state.year,
      freshCityLevel
    );
    const nextMetrics = aggregateUnlockedRegionsMetrics(
      nextRegionGrids,
      nextUnlocked,
      targetKey,
      rawMetrics,
      freshPolicies,
      state.season,
      0,
      nextTreasury,
      0,
      state.difficulty,
      state.tradeRoutes ?? [],
      syncedRegions,
      state.month,
      state.year,
      freshCityLevel
    );

    const totalsAfter = computeGlobalVictoryTotals(
      nextRegionGrids,
      nextUnlocked,
      targetKey,
      nextMetrics,
      syncedRegions,
      freshPolicies,
      state.season,
      nextTreasury,
      state.difficulty,
      state.month,
      state.year
    );

    const victorySnap = evaluateVictoryOutcome(
      nextMetrics,
      nextUnlocked.length,
      state.month,
      state.year,
      nextTreasury,
      state.endlessMode,
      {
        totalPopulation: totalsAfter.totalRegionalPopulation,
        bestPci: totalsAfter.bestRegionalPci,
      }
    );

    const nextState: CityGameState = {
      ...state,
      mode: victorySnap ? 'gameover' : state.mode,
      snapshot: victorySnap ?? state.snapshot,
      treasury: nextTreasury,
      sharedTreasury: nextTreasury,
      sharedClock: {
        day: state.day,
        month: state.month,
        year: state.year,
        season: state.season,
      },
      activeRegion: { rx, rz },
      activeRegionId: getRegionIdFromKey(targetKey),
      unlockedRegions: nextUnlocked,
      regionBiomes: nextRegionBiomes,
      regionGrids: nextRegionGrids,
      grid: newGrid,
      policies: freshPolicies,
      cityLevel: freshCityLevel,
      activeConcertMonths: 0,
      isCrisis: false,
      crisisType: undefined,
      crisisTimer: 0,
      crisisMonthsElapsed: 0,
      consecutiveNegativeBudgetMonths: 0,
      lastEmigratedCount: 0,
      latestSettlementReport: null,
      hasUnreadSettlement: false,
      globalLedger: [],
      onboardingStep: 1,
      onboardingCompleted: false,
      completedQuests: [],
      nextInstanceSeq: 1,
      lastDisasterGrantYear: null,
      floodPaidThisMonth: 0,
      researchShortageAlerts: [],
      selectedTile: null,
      metrics: nextMetrics,
      lastEventBanner: victorySnap
        ? victorySnap.reason
        : `Đã mở khóa vùng mới (${nextUnlocked.length}/${MAX_REGIONS}): ${getRegionName(rx, rz, chosenBiome)} · Địa hình ${REGION_BIOME_SPECS[chosenBiome].name} (-${EXPANSION_TREASURY_TARGET} Tỷ VNĐ)!`,
    };
    nextState.alerts = computeRegionAlerts(nextState);
    nextState.advisors = generateCityAdvisorBriefing(nextState);
    nextState.regions = {
      ...syncedRegions,
      [targetKey]: buildRegionStateFromCityState(nextState, targetKey),
    };

    return {
      nextState,
      unlockedNew: true,
    };
  }

  const targetSaved = syncedRegions[targetKey];
  const targetBiome: RegionBiome =
    targetSaved?.biome ?? existingBiomes[targetKey] ?? 'river_delta';
  const existingGrid =
    targetSaved?.grid ??
    syncedRegionGrids[targetKey] ??
    createBiomeGrid(targetBiome, rx * 11 + rz * 7);
  const targetPolicies = targetSaved?.policies
    ? { ...targetSaved.policies }
    : createDefaultPolicies();
  const targetCityLevel = targetSaved?.cityLevel ?? 1;
  const targetConcert = targetSaved?.activeConcertMonths ?? 0;
  const targetCrisisElapsed = targetSaved?.crisisMonthsElapsed ?? 0;

  const rawMetrics = calculateMacroEconomy(
    existingGrid,
    targetPolicies,
    state.season,
    targetConcert,
    state.treasury,
    targetCrisisElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    targetCityLevel,
    state.devMode
  );
  const nextMetrics = aggregateUnlockedRegionsMetrics(
    syncedRegionGrids,
    state.unlockedRegions,
    targetKey,
    rawMetrics,
    targetPolicies,
    state.season,
    targetConcert,
    state.treasury,
    targetCrisisElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    syncedRegions,
    state.month,
    state.year,
    targetCityLevel,
    state.devMode
  );

  const switchedState: CityGameState = {
    ...state,
    sharedTreasury: state.treasury,
    sharedClock: {
      day: state.day,
      month: state.month,
      year: state.year,
      season: state.season,
    },
    activeRegion: { rx, rz },
    activeRegionId: getRegionIdFromKey(targetKey),
    regionBiomes: existingBiomes,
    regionGrids: { ...syncedRegionGrids, [targetKey]: existingGrid },
    grid: existingGrid,
    policies: targetPolicies,
    cityLevel: targetCityLevel,
    activeConcertMonths: targetConcert,
    isCrisis: targetSaved?.isCrisis ?? false,
    crisisType: targetSaved?.crisisType,
    crisisTimer: targetSaved?.crisisTimer ?? 0,
    crisisMonthsElapsed: targetCrisisElapsed,
    consecutiveNegativeBudgetMonths:
      targetSaved?.consecutiveNegativeBudgetMonths ?? 0,
    lastEmigratedCount: targetSaved?.lastEmigratedCount ?? 0,
    latestSettlementReport: targetSaved?.latestSettlementReport ?? null,
    hasUnreadSettlement: targetSaved?.hasUnreadSettlement ?? false,
    globalLedger: targetSaved?.globalLedger ?? [],
    onboardingStep: targetSaved?.onboardingStep ?? 1,
    onboardingCompleted: targetSaved?.onboardingCompleted ?? false,
    completedQuests: targetSaved?.completedQuests ?? [],
    nextInstanceSeq: targetSaved?.nextInstanceSeq ?? 1,
    lastDisasterGrantYear: targetSaved?.lastDisasterGrantYear ?? null,
    floodPaidThisMonth: targetSaved?.floodPaidThisMonth ?? 0,
    researchShortageAlerts: [...(targetSaved?.researchShortageAlerts ?? [])],
    selectedTile: null,
    metrics: nextMetrics,
    lastEventBanner: `Đã chuyển sang điều hành vùng: ${getRegionName(rx, rz, targetBiome)} (${REGION_BIOME_SPECS[targetBiome].shortBadge}).`,
  };
  switchedState.alerts = computeRegionAlerts(switchedState);
  switchedState.advisors = generateCityAdvisorBriefing(switchedState);
  switchedState.regions = {
    ...syncedRegions,
    [targetKey]: buildRegionStateFromCityState(switchedState, targetKey),
  };

  return {
    nextState: switchedState,
    unlockedNew: false,
  };
}

export function refreshStateWithTradeMetrics(
  state: CityGameState,
  tradeRoutes: InterRegionTradeRoute[]
): CityGameState {
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const syncedRegionGrids = { ...state.regionGrids, [regKey]: state.grid };
  const rawMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );
  const nextMetrics = aggregateUnlockedRegionsMetrics(
    syncedRegionGrids,
    state.unlockedRegions,
    regKey,
    rawMetrics,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    tradeRoutes,
    state.regions,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );
  const nextState: CityGameState = {
    ...state,
    regionGrids: syncedRegionGrids,
    tradeRoutes,
    metrics: nextMetrics,
  };
  nextState.alerts = computeRegionAlerts(nextState);
  nextState.advisors = generateCityAdvisorBriefing(nextState);
  nextState.regions = {
    ...(state.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(nextState, regKey),
  };
  return reconcileCityCrisisState(nextState);
}

export function addInterRegionTradeRoute(
  state: CityGameState,
  fromRegionKey: string,
  toRegionKey: string,
  resourceType: TradeResourceType,
  laborTier?: keyof LaborTierCounts
): { nextState: CityGameState; success: boolean; message: string } {
  if (fromRegionKey === toRegionKey) {
    return {
      nextState: state,
      success: false,
      message: 'Vùng xuất khẩu và vùng nhập khẩu phải khác nhau.',
    };
  }
  if (
    !state.unlockedRegions.includes(fromRegionKey) ||
    !state.unlockedRegions.includes(toRegionKey)
  ) {
    return {
      nextState: state,
      success: false,
      message: 'Cả hai vùng phải được mở khóa trước khi lập tuyến giao thương.',
    };
  }
  const existing = state.tradeRoutes ?? [];
  const duplicate = existing.some(
    (r) =>
      r.fromRegionKey === fromRegionKey &&
      r.toRegionKey === toRegionKey &&
      r.resourceType === resourceType &&
      (resourceType !== 'labor' || (r.laborTier ?? 'skilled') === (laborTier ?? 'skilled'))
  );
  if (duplicate) {
    return {
      nextState: state,
      success: false,
      message: 'Tuyến giao thương này đã tồn tại.',
    };
  }

  const newRoute: InterRegionTradeRoute = {
    id: `TR-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    fromRegionKey,
    toRegionKey,
    resourceType,
    laborTier: resourceType === 'labor' ? laborTier ?? 'skilled' : undefined,
    active: true,
  };
  const nextRoutes = [...existing, newRoute];
  const updated = refreshStateWithTradeMetrics(state, nextRoutes);
  return {
    nextState: {
      ...updated,
      lastEventBanner: `Đã thiết lập tuyến giao thương ${TRADE_RESOURCE_LABELS[resourceType]} liên vùng.`,
    },
    success: true,
    message: 'Đã thiết lập tuyến giao thương.',
  };
}

export function toggleInterRegionTradeRoute(
  state: CityGameState,
  routeId: string
): CityGameState {
  const nextRoutes = (state.tradeRoutes ?? []).map((r) =>
    r.id === routeId ? { ...r, active: !r.active } : r
  );
  return refreshStateWithTradeMetrics(state, nextRoutes);
}

export function removeInterRegionTradeRoute(
  state: CityGameState,
  routeId: string
): CityGameState {
  const nextRoutes = (state.tradeRoutes ?? []).filter((r) => r.id !== routeId);
  return refreshStateWithTradeMetrics(state, nextRoutes);
}

/**
 * ECON04.0: Cập nhật số ngày nắm giữ quỹ đất công (`publicLandAgeDays`)
 * và đếm ngược phiên đấu giá (`auctionRemainingDays`) mỗi ngày.
 */
export function stepPublicLandAndAuctionsDay(grid: TileData[][]): {
  readyAuctionCoords: { x: number; z: number }[];
} {
  const readyAuctionCoords: { x: number; z: number }[] = [];
  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      if (!tile.isReservedPublicLand) continue;
      tile.publicLandAgeDays = (tile.publicLandAgeDays ?? 0) + 1;
      const currentRem = tile.auctionRemainingDays ?? 0;
      if (currentRem > 0) {
        tile.auctionRemainingDays = Math.max(0, currentRem - 1);
        if (tile.auctionRemainingDays === 0) {
          readyAuctionCoords.push({ x, z });
        }
      }
    }
  }
  return { readyAuctionCoords };
}

function cloneGridForNuRi(grid: TileData[][]): TileData[][] {
  return grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
      universityEnrolledStudents: cell.universityEnrolledStudents
        ? { ...cell.universityEnrolledStudents }
        : undefined,
      riSelectedSubsidyCoords: cell.riSelectedSubsidyCoords
        ? cell.riSelectedSubsidyCoords.map((c) => ({ ...c }))
        : undefined,
      riShortageAlerts: cell.riShortageAlerts
        ? [...cell.riShortageAlerts]
        : undefined,
    }))
  );
}

function syncNuRiGridMutation(
  state: CityGameState,
  nextGrid: TileData[][],
  banner?: string
): CityGameState {
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const rawMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );
  const nextMetrics = aggregateUnlockedRegionsMetrics(
    nextRegionGrids,
    state.unlockedRegions,
    regKey,
    rawMetrics,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const nextState: CityGameState = {
    ...state,
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    lastEventBanner: banner ?? state.lastEventBanner,
  };
  nextState.alerts = computeRegionAlerts(nextState);
  nextState.advisors = generateCityAdvisorBriefing(nextState);
  nextState.regions = {
    ...(state.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(nextState, regKey),
  };
  return reconcileCityCrisisState(nextState);
}

/**
 * RI01: Ngày 25 hàng tháng kiểm tra cảnh báo thiếu sinh viên cho Auto-Renew.
 */
export function checkResearchInstituteDay25Shortages(
  grid: TileData[][],
  pci: number,
  month: number,
  year: number
): ResearchShortageAlert[] {
  const alerts: ResearchShortageAlert[] = [];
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
      if (ri.riAutoRenew === false) continue;

      const linked = findLinkedUniversitiesForInstitute(grid, ri.x, ri.z, pci);
      if (linked.length === 0) continue;

      const unsubPublic = linked.filter(
        (u) => u.ownershipMode === 'public' && !u.isSubsidized
      );
      if (unsubPublic.length === 0) continue;

      const selectedSet = new Set(
        (ri.riSelectedSubsidyCoords ?? []).map((c) => `${c.x},${c.z}`)
      );
      const selectedUnsubCount = unsubPublic.filter((u) =>
        selectedSet.has(`${u.x},${u.z}`)
      ).length;
      const neededSlots =
        selectedUnsubCount > 0 ? selectedUnsubCount : unsubPublic.length;
      const neededStudents = neededSlots * 200;

      const totalLinkedStudents = Math.min(
        3000,
        linked.reduce((sum, u) => sum + u.enrolledStudents, 0)
      );
      const alreadySent = ri.riExchangeSentCountThisCycle ?? 0;
      const availableStudents = Math.max(0, totalLinkedStudents - alreadySent);

      if (availableStudents < neededStudents) {
        const riName =
          ri.displayName ||
          ri.customName ||
          `Viện Nghiên Cứu (${ri.x + 1},${ri.z + 1})`;
        const message = `${riName}: Thiếu sinh viên trao đổi cho Auto-Renew (${availableStudents}/${neededStudents} SV · cần 200 SV/trường công lập).`;
        ri.riShortageAlerts = [...(ri.riShortageAlerts ?? []), message].slice(-5);
        alerts.push({
          id: `ri-shortage-d25-${ri.x}-${ri.z}-${year}-${month}`,
          riX: ri.x,
          riZ: ri.z,
          riName,
          message,
          month,
          year,
        });
      }
    }
  }
  return alerts;
}

/**
 * RI01: Ngày 30 trước khi quyết toán cuối tháng, tự động gia hạn trợ giá 100% Upkeep + R&D
 * cho các Viện Nghiên cứu bật Auto-Renew (200 SV/trường công lập).
 */
export function runResearchInstituteAutoRenewPass(
  grid: TileData[][],
  pci: number,
  settledMonth: number,
  settledYear: number
): ResearchShortageAlert[] {
  const shortageAlerts: ResearchShortageAlert[] = [];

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
      if (ri.riAutoRenew === false) continue;

      const linked = findLinkedUniversitiesForInstitute(grid, ri.x, ri.z, pci);
      if (linked.length === 0) continue;

      const totalLinkedStudents = Math.min(
        3000,
        linked.reduce((sum, u) => sum + u.enrolledStudents, 0)
      );
      let alreadySent = ri.riExchangeSentCountThisCycle ?? 0;
      let availableStudents = Math.max(0, totalLinkedStudents - alreadySent);
      const riName =
        ri.displayName ||
        ri.customName ||
        `Viện Nghiên Cứu (${ri.x + 1},${ri.z + 1})`;

      const unsubPublic = linked.filter(
        (u) =>
          u.ownershipMode === 'public' &&
          !grid[u.z]?.[u.x]?.universitySubsidizedByResearch
      );

      if (unsubPublic.length > 0) {
        const selectedSet = new Set(
          (ri.riSelectedSubsidyCoords ?? []).map((c) => `${c.x},${c.z}`)
        );
        const prioritized = [...unsubPublic].sort((a, b) => {
          const aSel = selectedSet.has(`${a.x},${a.z}`) ? 1 : 0;
          const bSel = selectedSet.has(`${b.x},${b.z}`) ? 1 : 0;
          if (aSel !== bSel) return bSel - aSel;
          return b.upkeep - a.upkeep;
        });

        const slots = Math.floor(availableStudents / 200);
        const toSubsidize = prioritized.slice(0, slots);
        for (const u of toSubsidize) {
          const targetTile = grid[u.z]?.[u.x];
          if (!targetTile) continue;
          targetTile.universitySubsidizedByResearch = true;
          targetTile.universitySubsidizedInstituteName = riName;
          targetTile.subsidyNote = `Auto-Renew ${riName}: Tài trợ 100% Upkeep`;
        }

        if (toSubsidize.length > 0) {
          const consumed = toSubsidize.length * 200;
          alreadySent += consumed;
          availableStudents = Math.max(0, availableStudents - consumed);
          ri.riExchangeSentCountThisCycle = alreadySent;
          ri.riTechTransferActive = true;
        }

        const selectedUnsubCount = unsubPublic.filter((u) =>
          selectedSet.has(`${u.x},${u.z}`)
        ).length;
        const desiredSlots =
          selectedUnsubCount > 0 ? selectedUnsubCount : unsubPublic.length;
        if (toSubsidize.length < desiredSlots) {
          const message = `${riName}: Không đủ sinh viên Auto-Renew cuối tháng (chỉ tài trợ ${toSubsidize.length}/${desiredSlots} ĐHQG công lập).`;
          ri.riShortageAlerts = [...(ri.riShortageAlerts ?? []), message].slice(-5);
          shortageAlerts.push({
            id: `ri-shortage-d30-${ri.x}-${ri.z}-${settledYear}-${settledMonth}`,
            riX: ri.x,
            riZ: ri.z,
            riName,
            message,
            month: settledMonth,
            year: settledYear,
          });
        }
      } else if (!ri.riTechTransferActive && availableStudents >= 200) {
        ri.riExchangeSentCountThisCycle = alreadySent + 200;
        ri.riTechTransferActive = true;
      }
    }
  }

  return shortageAlerts;
}

/**
 * NU01: Chuyển đổi Đại học Quốc gia từ Công lập -> Tư nhân (chỉ 1 lần duy nhất, khóa vĩnh viễn).
 */
export function switchUniversityOwnership(
  state: CityGameState,
  x: number,
  z: number
): { nextState: CityGameState; success: boolean; message?: string } {
  const existing = state.grid[z]?.[x];
  if (!existing || existing.type !== 'national_university') {
    return {
      nextState: state,
      success: false,
      message: 'Ô đất không phải Đại học Quốc gia.',
    };
  }
  if (
    existing.universityOwnershipLocked ||
    existing.universityOwnershipMode === 'private'
  ) {
    return {
      nextState: state,
      success: false,
      message:
        'Đại học đã khóa vĩnh viễn ở chế độ Tư nhân, không thể chuyển ngược lại Công lập!',
    };
  }

  const nextGrid = cloneGridForNuRi(state.grid);
  const tile = nextGrid[z][x];
  tile.universityOwnershipMode = 'private';
  tile.universityOwnershipLocked = true;
  tile.universityTuitionMultiplier = 2.5;
  tile.universitySubsidizedByResearch = false;
  tile.universitySubsidizedInstituteName = undefined;
  tile.subsidyNote = undefined;

  const uniName =
    tile.displayName || tile.customName || `ĐHQG (${x + 1},${z + 1})`;
  const nextState = syncNuRiGridMutation(
    state,
    nextGrid,
    `🎓 ${uniName}: Đã chuyển đổi vĩnh viễn sang chế độ Tư nhân (Học phí 2.5x · 0 Upkeep · Tối đa 350 SV).`
  );
  return {
    nextState,
    success: true,
    message: nextState.lastEventBanner,
  };
}

/**
 * NU01: Điều chỉnh hệ số học phí độc lập cho từng ĐHQG Công lập (0.5x - 2.0x).
 */
export function setUniversityTuitionMultiplier(
  state: CityGameState,
  x: number,
  z: number,
  multiplier: number
): { nextState: CityGameState; success: boolean; message?: string } {
  const existing = state.grid[z]?.[x];
  if (!existing || existing.type !== 'national_university') {
    return {
      nextState: state,
      success: false,
      message: 'Ô đất không phải Đại học Quốc gia.',
    };
  }
  if (
    existing.universityOwnershipMode === 'private' ||
    existing.universityOwnershipLocked
  ) {
    return {
      nextState: state,
      success: false,
      message: 'Trường Tư nhân cố định học phí 2.5x, không thể điều chỉnh!',
    };
  }

  const clamped = Math.round(Math.max(0.5, Math.min(2.0, multiplier)) * 100) / 100;
  const nextGrid = cloneGridForNuRi(state.grid);
  nextGrid[z][x].universityTuitionMultiplier = clamped;

  const nextState = syncNuRiGridMutation(state, nextGrid);
  return {
    nextState,
    success: true,
  };
}

/**
 * RI01: Chọn/bỏ chọn ĐHQG Công lập ưu tiên nhận trợ giá 100% Upkeep từ Viện Nghiên cứu.
 */
export function toggleResearchInstituteTargetUniversity(
  state: CityGameState,
  riX: number,
  riZ: number,
  uniX: number,
  uniZ: number
): { nextState: CityGameState; success: boolean; message?: string } {
  const ri = state.grid[riZ]?.[riX];
  const uni = state.grid[uniZ]?.[uniX];
  if (!ri || ri.type !== 'research_institute') {
    return {
      nextState: state,
      success: false,
      message: 'Ô nguồn không phải Viện Nghiên cứu.',
    };
  }
  if (!uni || uni.type !== 'national_university') {
    return {
      nextState: state,
      success: false,
      message: 'Công trình mục tiêu không phải Đại học Quốc gia.',
    };
  }

  const linked = findLinkedUniversitiesForInstitute(
    state.grid,
    riX,
    riZ,
    state.metrics?.pci ?? 70
  );
  const isLinked = linked.some((u) => u.x === uniX && u.z === uniZ);
  if (!isLinked) {
    return {
      nextState: state,
      success: false,
      message: 'Đại học này không nằm trong danh sách liên kết bán kính 4 ô!',
    };
  }
  if (uni.universityOwnershipMode === 'private') {
    return {
      nextState: state,
      success: false,
      message: 'Trường Tư nhân đã 0 Upkeep, chỉ chọn trường Công lập để trợ giá!',
    };
  }

  const nextGrid = cloneGridForNuRi(state.grid);
  const targetRi = nextGrid[riZ][riX];
  const current = targetRi.riSelectedSubsidyCoords ?? [];
  const existsIdx = current.findIndex((c) => c.x === uniX && c.z === uniZ);
  if (existsIdx >= 0) {
    targetRi.riSelectedSubsidyCoords = current.filter((_, i) => i !== existsIdx);
  } else {
    targetRi.riSelectedSubsidyCoords = [...current, { x: uniX, z: uniZ }].slice(
      0,
      3
    );
  }

  const nextState = syncNuRiGridMutation(state, nextGrid);
  return {
    nextState,
    success: true,
    message:
      existsIdx >= 0
        ? 'Đã bỏ ưu tiên trợ giá ĐHQG này.'
        : 'Đã đặt ưu tiên trợ giá 100% Upkeep cho ĐHQG này.',
  };
}

/**
 * RI01: Bật/Tắt chế độ Auto-Renew trợ giá cuối tháng cho Viện Nghiên cứu.
 */
export function toggleResearchInstituteAutoRenew(
  state: CityGameState,
  riX: number,
  riZ: number
): CityGameState {
  const existing = state.grid[riZ]?.[riX];
  if (!existing || existing.type !== 'research_institute') return state;

  const nextGrid = cloneGridForNuRi(state.grid);
  const currentlyOn = existing.riAutoRenew !== false;
  nextGrid[riZ][riX].riAutoRenew = !currentlyOn;
  return syncNuRiGridMutation(
    state,
    nextGrid,
    !currentlyOn
      ? 'Đã BẬT Auto-Renew trợ giá ĐHQG & R&D cuối tháng.'
      : 'Đã TẮT Auto-Renew trợ giá cuối tháng.'
  );
}

/**
 * RI01: Thực hiện trao đổi sinh viên (bội số 200 SV):
 * - Mỗi 200 SV tài trợ 100% Upkeep tháng này cho 1 ĐHQG Công lập (ưu tiên trường đã chọn hoặc Upkeep cao nhất).
 * - Kích hoạt Chuyển giao Công nghệ R&D (+8% CIT cho ind_factory & ind_fdi, không cộng dồn).
 */
export function executeResearchStudentExchange(
  state: CityGameState,
  riX: number,
  riZ: number,
  studentCount: number
): { nextState: CityGameState; success: boolean; message?: string } {
  const existing = state.grid[riZ]?.[riX];
  if (!existing || existing.type !== 'research_institute') {
    return {
      nextState: state,
      success: false,
      message: 'Công trình không phải Viện Nghiên cứu.',
    };
  }
  if (existing.constructionRemainingDays > 0 || existing.isFlooded) {
    return {
      nextState: state,
      success: false,
      message: 'Viện Nghiên cứu đang thi công hoặc bị ngập, chưa thể trao đổi sinh viên!',
    };
  }
  if (studentCount < 200) {
    return {
      nextState: state,
      success: false,
      message: 'Cần tối thiểu 200 sinh viên cho mỗi đợt trao đổi!',
    };
  }

  const nextGrid = cloneGridForNuRi(state.grid);
  allocateUniversityStudents(nextGrid, state.policies);

  const pci = state.metrics?.pci ?? 70;
  const linked = findLinkedUniversitiesForInstitute(nextGrid, riX, riZ, pci);
  if (linked.length === 0) {
    return {
      nextState: state,
      success: false,
      message: 'Chưa có Đại học Quốc gia hoàn thiện nào trong bán kính 4 ô!',
    };
  }

  const ri = nextGrid[riZ][riX];
  const totalLinkedStudents = Math.min(
    3000,
    linked.reduce((sum, u) => sum + u.enrolledStudents, 0)
  );
  const alreadySent = ri.riExchangeSentCountThisCycle ?? 0;
  const availableStudents = Math.max(0, totalLinkedStudents - alreadySent);
  const requestedBatch = Math.floor(studentCount / 200) * 200;

  if (availableStudents < requestedBatch) {
    return {
      nextState: state,
      success: false,
      message: `Không đủ sinh viên khả dụng (${availableStudents}/${requestedBatch} SV)!`,
    };
  }

  const slots = Math.floor(requestedBatch / 200);
  const riName =
    ri.displayName || ri.customName || `Viện Nghiên Cứu (${riX + 1},${riZ + 1})`;
  const selectedSet = new Set(
    (ri.riSelectedSubsidyCoords ?? []).map((c) => `${c.x},${c.z}`)
  );

  const unsubPublic = linked
    .filter(
      (u) =>
        u.ownershipMode === 'public' &&
        !nextGrid[u.z]?.[u.x]?.universitySubsidizedByResearch
    )
    .sort((a, b) => {
      const aSel = selectedSet.has(`${a.x},${a.z}`) ? 1 : 0;
      const bSel = selectedSet.has(`${b.x},${b.z}`) ? 1 : 0;
      if (aSel !== bSel) return bSel - aSel;
      return b.upkeep - a.upkeep;
    });

  const subsidizedNames: string[] = [];
  for (const target of unsubPublic.slice(0, slots)) {
    const t = nextGrid[target.z]?.[target.x];
    if (!t) continue;
    t.universitySubsidizedByResearch = true;
    t.universitySubsidizedInstituteName = riName;
    t.subsidyNote = `Được ${riName} tài trợ 100% Upkeep tháng này`;
    subsidizedNames.push(target.name);
  }

  ri.riExchangeSentCountThisCycle = alreadySent + requestedBatch;
  ri.riTechTransferActive = true;

  const remainingAlerts = (state.researchShortageAlerts ?? []).filter(
    (a) => !(a.riX === riX && a.riZ === riZ)
  );

  const banner =
    subsidizedNames.length > 0
      ? `🔬 ${riName}: Đã trao đổi ${requestedBatch} SV -> Tài trợ 100% Upkeep cho ${subsidizedNames.join(', ')} & Kích hoạt R&D (+8% CIT CN/FDI)!`
      : `🔬 ${riName}: Đã trao đổi ${requestedBatch} SV & Kích hoạt Chuyển giao Công nghệ R&D (+8% CIT CN/FDI)!`;

  const synced = syncNuRiGridMutation(
    {
      ...state,
      researchShortageAlerts: remainingAlerts,
    },
    nextGrid,
    banner
  );
  return {
    nextState: synced,
    success: true,
    message: banner,
  };
}

/**
 * RI01: Xóa bỏ một cảnh báo thiếu sinh viên khỏi danh sách thông báo.
 */
export function dismissResearchShortageAlert(
  state: CityGameState,
  alertId: string
): CityGameState {
  const nextAlerts = (state.researchShortageAlerts ?? []).filter(
    (a) => a.id !== alertId
  );
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextState: CityGameState = {
    ...state,
    researchShortageAlerts: nextAlerts,
  };
  nextState.regions = {
    ...(state.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(nextState, regKey),
  };
  return nextState;
}

export function stepSimulationDay(state: CityGameState): CityGameState {
  if (state.mode !== 'playing') return state;

  const nextGrid = state.grid.map((row) =>
    row.map((cell) => ({
      ...cell,
      occupantsByTier: { ...cell.occupantsByTier },
      requiredWorkers: { ...cell.requiredWorkers },
      assignedWorkers: { ...cell.assignedWorkers },
      citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
      universityEnrolledStudents: cell.universityEnrolledStudents
        ? { ...cell.universityEnrolledStudents }
        : undefined,
      riSelectedSubsidyCoords: cell.riSelectedSubsidyCoords
        ? cell.riSelectedSubsidyCoords.map((c) => ({ ...c }))
        : undefined,
      riShortageAlerts: cell.riShortageAlerts
        ? [...cell.riShortageAlerts]
        : undefined,
    }))
  );

  const { newlyCompletedNames } = runConstructionSystemDay(nextGrid);
  const { readyAuctionCoords } = stepPublicLandAndAuctionsDay(nextGrid);
  const newImmigrants = state.isCrisis
    ? 0
    : runImmigrationSystemStep(
        nextGrid,
        state.policies,
        state.metrics.happiness,
        state.metrics
      );
  if (!state.isCrisis) {
    runTrainingUpskillingDay(nextGrid, state.policies);
  }

  const nextDay = state.day + 1;
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };

  if (nextDay > 30) {
    let rolloverState: CityGameState = {
      ...state,
      day: 1,
      grid: nextGrid,
      regionGrids: nextRegionGrids,
    };
    for (const coord of readyAuctionCoords) {
      const res = auctionReservedLand(rolloverState, coord.x, coord.z);
      if (res.success) {
        rolloverState = res.nextState;
      }
    }
    return stepSimulationMonth(rolloverState, { fromDayRollover: true });
  }

  const rawMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  // MDP-01: Rải đều chi phí khắc phục ngập úng theo từng ngày (dailyFlood = monthlyFlood / 30)
  const dailyFlood = Number((rawMetrics.dailyFloodDamageCost ?? 0).toFixed(4));
  const nextTreasuryAfterDailyFlood =
    dailyFlood > 0
      ? Number((state.treasury - dailyFlood).toFixed(4))
      : state.treasury;
  const nextFloodPaid = Number(
    ((state.floodPaidThisMonth ?? 0) + dailyFlood).toFixed(4)
  );

  const nextMetrics = aggregateUnlockedRegionsMetrics(
    nextRegionGrids,
    state.unlockedRegions,
    regKey,
    rawMetrics,
    state.policies,
    state.season,
    state.activeConcertMonths,
    nextTreasuryAfterDailyFlood,
    state.crisisMonthsElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const prevLevel = state.cityLevel ?? 1;
  const tieredValves = evaluateTieredImmigrationValves({
    grid: nextGrid,
    policies: state.policies,
    metrics: nextMetrics,
  });
  const immigrationValve = evaluateImmigrationValve(nextGrid, nextMetrics, state.policies);
  nextMetrics.tieredImmigrationValves = tieredValves;
  nextMetrics.immigrationReductionPercent = immigrationValve.reductionPercent;
  nextMetrics.immigrationValveReason = immigrationValve.reason;
  const naturalNextLevel = computeCityLevel(
    nextMetrics.population,
    nextTreasuryAfterDailyFlood,
    prevLevel
  );
  const nextCityLevel =
    state.devMode?.enabled && state.devMode.pinnedCityLevel
      ? state.devMode.pinnedCityLevel
      : naturalNextLevel;
  const obEval = evaluateOnboardingProgress(
    nextGrid,
    nextMetrics.population,
    nextCityLevel,
    state.completedQuests ?? []
  );

  let banner = state.lastEventBanner;
  if (nextCityLevel > prevLevel) {
    const spec = CITY_LEVEL_SPECS[nextCityLevel];
    banner = `🎉 THĂNG CẤP ĐÔ THỊ LEVEL ${nextCityLevel} — ${spec.title.toUpperCase()}: ${spec.unlockSummary}`;
  } else if (obEval.newlyCompletedQuestTitle) {
    banner = `✅ Hoàn thành nhiệm vụ: ${obEval.newlyCompletedQuestTitle}!`;
  } else if (newlyCompletedNames.length > 0) {
    banner = `Hoàn thiện thi công: ${newlyCompletedNames.slice(0, 2).join(', ')}!`;
  } else if (newImmigrants > 0) {
    banner = `Di cư tự nhiên: +${newImmigrants} người dân mới vừa dọn vào thành phố (Tổng dân số: ${nextMetrics.population.toLocaleString('vi-VN')} / ${nextMetrics.housingCapacity.toLocaleString('vi-VN')} chỗ ở).`;
  } else if (
    nextDay === 20 &&
    (state.month === 5 || state.month === 9) &&
    (nextMetrics.unprotectedUrbanTileCount ?? 0) > 0
  ) {
    const nextSeasonText =
      state.month === 5 ? 'Mùa Mưa Bão (T6)' : 'Đỉnh Triều Cường (T10)';
    banner = `⚠️ CẢNH BÁO SỚM 10 NGÀY: Sắp bước vào ${nextSeasonText}! Còn ${nextMetrics.unprotectedUrbanTileCount} ô đô thị chưa có cống bảo vệ — hãy Xây Cống Ngay [V].`;
  }

  // RI01: Kiểm tra ngày 25 hàng tháng -> cảnh báo thiếu sinh viên để Auto-Renew nếu không đủ
  let nextResearchShortageAlerts = [...(state.researchShortageAlerts ?? [])];
  if (nextDay === 25) {
    const day25Alerts = checkResearchInstituteDay25Shortages(
      nextGrid,
      nextMetrics.pci,
      state.month,
      state.year
    );
    if (day25Alerts.length > 0) {
      const existingIds = new Set(nextResearchShortageAlerts.map((a) => a.id));
      for (const a of day25Alerts) {
        if (!existingIds.has(a.id)) {
          nextResearchShortageAlerts.push(a);
          existingIds.add(a.id);
        }
      }
      if (banner === state.lastEventBanner) {
        banner = `⚠️ ${day25Alerts[0].message}`;
      }
    }
  }

  const totals = computeGlobalVictoryTotals(
    nextRegionGrids,
    state.unlockedRegions,
    regKey,
    nextMetrics,
    state.regions,
    state.policies,
    state.season,
    nextTreasuryAfterDailyFlood,
    state.difficulty,
    state.month,
    state.year
  );

  const victorySnap = evaluateVictoryOutcome(
    nextMetrics,
    state.unlockedRegions.length,
    state.month,
    state.year,
    nextTreasuryAfterDailyFlood,
    state.endlessMode,
    {
      totalPopulation: totals.totalRegionalPopulation,
      bestPci: totals.bestRegionalPci,
    }
  );

  let nextState: CityGameState = {
    ...state,
    mode: victorySnap ? 'gameover' : state.mode,
    snapshot: victorySnap ?? state.snapshot,
    day: nextDay,
    treasury: nextTreasuryAfterDailyFlood,
    sharedTreasury: nextTreasuryAfterDailyFlood,
    sharedClock: {
      day: nextDay,
      month: state.month,
      year: state.year,
      season: state.season,
    },
    floodPaidThisMonth: nextFloodPaid,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    cityLevel: nextCityLevel,
    interRegionTradeUnlocked:
      Boolean(state.interRegionTradeUnlocked) ||
      (regKey === CENTRAL_REGION_KEY &&
        nextCityLevel >= INTER_REGION_TRADE_REQUIRED_LEVEL) ||
      state.unlockedRegions.length > 1,
    autoRoadConnect: state.autoRoadConnect ?? true,
    onboardingStep: obEval.onboardingStep,
    onboardingCompleted: obEval.onboardingCompleted,
    completedQuests: obEval.completedQuests,
    researchShortageAlerts: nextResearchShortageAlerts,
    lastEventBanner: victorySnap ? victorySnap.reason : banner,
  };

  // ECON04.0: Chốt các phiên đấu giá đã đếm ngược về 0 ngay trong ngày
  for (const coord of readyAuctionCoords) {
    const auctionRes = auctionReservedLand(nextState, coord.x, coord.z);
    if (auctionRes.success) {
      nextState = auctionRes.nextState;
    }
  }

  // CrU01: Kiểm tra evaluateCityCrisisStatus(state) & giải trừ khủng hoảng tức thì ngay trong nhịp ngày nếu đạt điều kiện
  const crisisEval = evaluateCityCrisisStatus(nextState);
  if (crisisEval.shouldClearCrisis) {
    nextState = reconcileCityCrisisState(nextState);
  } else {
    const crisisRes = evaluateImmediateCrisisClear(nextState);
    nextState = crisisRes.nextState;
  }
  nextState.alerts = computeRegionAlerts(nextState);
  nextState.advisors = generateCityAdvisorBriefing(nextState);
  nextState.regions = {
    ...(state.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(nextState, regKey),
  };

  const savedAt = saveGameStateToLocalStorage(nextState);
  nextState.lastSavedAt = savedAt;
  return nextState;
}

export function stepSimulationMonth(
  state: CityGameState,
  options?: { fromDayRollover?: boolean }
): CityGameState {
  if (state.mode !== 'playing') return state;

  const settledMonth = state.month;
  const settledYear = state.year;

  let nextMonth = state.month + 1;
  let nextYear = state.year;
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }

  const nextSeason: SeasonType =
    nextMonth >= 10 ? 'high_tide' : nextMonth >= 6 ? 'monsoon' : 'dry';

  const nextConcertMonths = Math.max(0, state.activeConcertMonths - 1);
  const maturedMonthAuctions: { x: number; z: number }[] = [];

  let nextGrid = state.grid.map((row) =>
    row.map((cell) => {
      const updated: TileData = {
        ...cell,
        occupantsByTier: { ...cell.occupantsByTier },
        requiredWorkers: { ...cell.requiredWorkers },
        assignedWorkers: { ...cell.assignedWorkers },
        citHistory: cell.citHistory ? [...cell.citHistory] : undefined,
        universityEnrolledStudents: cell.universityEnrolledStudents
          ? { ...cell.universityEnrolledStudents }
          : undefined,
        riSelectedSubsidyCoords: cell.riSelectedSubsidyCoords
          ? cell.riSelectedSubsidyCoords.map((c) => ({ ...c }))
          : undefined,
        riShortageAlerts: cell.riShortageAlerts
          ? [...cell.riShortageAlerts]
          : undefined,
      };
      if (updated.constructionRemainingDays > 0) {
        updated.constructionRemainingDays = 0;
      }
      if (updated.drainageRemainingDays && updated.drainageRemainingDays > 0) {
        updated.drainageRemainingDays = 0;
        updated.hasDrainage = true;
        updated.isFlooded = false;
      }
      if (updated.disputeTurns > 0) {
        updated.disputeTurns -= 1;
      }
      if (!options?.fromDayRollover && updated.isReservedPublicLand) {
        updated.publicLandAgeDays = (updated.publicLandAgeDays ?? 0) + 30;
        if ((updated.auctionRemainingDays ?? 0) > 0) {
          updated.auctionRemainingDays = 0;
          maturedMonthAuctions.push({ x: updated.x, z: updated.z });
        }
      }
      if (isBuiltStructure(updated.type) && !updated.isFlooded) {
        const sidewalkDrag = updated.sidewalkVendors ? -0.02 : 0.05;
        updated.landValue = Number(
          Math.max(
            BASE_EMPTY_LAND_PRICE,
            Math.min(200, updated.landValue + sidewalkDrag)
          ).toFixed(3)
        );
      }
      return updated;
    })
  );

  recalculateGridLandValues(nextGrid);

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  let workingBaseState: CityGameState = {
    ...state,
    grid: nextGrid,
    regionGrids: { ...state.regionGrids, [regKey]: nextGrid },
  };
  for (const coord of maturedMonthAuctions) {
    const auctionRes = auctionReservedLand(workingBaseState, coord.x, coord.z);
    if (auctionRes.success) {
      workingBaseState = auctionRes.nextState;
    }
  }
  nextGrid = workingBaseState.grid;

  if (!state.isCrisis) {
    for (let i = 0; i < 3; i++) {
      runImmigrationSystemStep(
        nextGrid,
        state.policies,
        state.metrics.happiness,
        state.metrics
      );
    }
  }

  // RI01: Cập nhật tuyển sinh ĐH và chạy Auto-Renew trước khi chốt sổ cuối tháng
  runJobPathfindingSystem(nextGrid, state.policies);
  allocateUniversityStudents(nextGrid, state.policies);
  const autoRenewShortageAlerts = runResearchInstituteAutoRenewPass(
    nextGrid,
    state.metrics?.pci ?? 70,
    settledMonth,
    settledYear
  );

  const tempRegionGrids = { ...workingBaseState.regionGrids, [regKey]: nextGrid };

  const rawPreMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    nextSeason,
    nextConcertMonths,
    workingBaseState.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    nextMonth,
    nextYear,
    state.cityLevel ?? 1,
    state.devMode
  );
  const preMetrics = aggregateUnlockedRegionsMetrics(
    tempRegionGrids,
    state.unlockedRegions,
    regKey,
    rawPreMetrics,
    state.policies,
    nextSeason,
    nextConcertMonths,
    workingBaseState.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    nextMonth,
    nextYear,
    state.cityLevel ?? 1,
    state.devMode
  );

  const fdiBonus =
    preMetrics.pci >= 75 && preMetrics.population > 0 && !state.isCrisis
      ? 2.5
      : 0;
  // Đối soát phần phí ngập đã trừ rải theo ngày trong tháng để không trừ đúp khi chốt sổ cuối tháng
  const alreadyDeductedDailyFlood = Math.min(
    preMetrics.monthlyFloodDamageCost ?? 0,
    state.floodPaidThisMonth ?? 0
  );
  let runningTreasury = Number(
    (
      workingBaseState.treasury +
      preMetrics.netBalance +
      alreadyDeductedDailyFlood +
      fdiBonus
    ).toFixed(4)
  );

  // Xử lý Ngân hàng Đô thị cuối tháng: Thu trả góp vay, thanh lý tài sản đảm bảo nếu vỡ nợ đáo hạn, cộng lãi/tất toán sổ tiết kiệm
  let monthlyBankNet = 0;
  const bankEventNotes: string[] = [];
  const nextLoans: BankLoan[] = [];

  for (const loan of state.loans ?? []) {
    const interest = Number(
      (loan.remainingPrincipal * (loan.monthlyRatePercent / 100)).toFixed(4)
    );
    const principalPayment =
      loan.remainingMonths <= 1
        ? loan.remainingPrincipal
        : Number(
            Math.min(
              loan.remainingPrincipal,
              loan.principal / Math.max(1, loan.totalMonths)
            ).toFixed(4)
          );
    const installment = Number((principalPayment + interest).toFixed(4));

    // Nếu khoản vay thế chấp đất đáo hạn mà ngân sách không đủ trả -> thanh lý tài sản đảm bảo
    if (
      loan.collateralTile &&
      loan.remainingMonths <= 1 &&
      runningTreasury < installment
    ) {
      const { x: cx, z: cz } = loan.collateralTile;
      if (
        cz >= 0 &&
        cz < nextGrid.length &&
        cx >= 0 &&
        cx < nextGrid[cz].length
      ) {
        nextGrid[cz][cx].isReservedPublicLand = false;
        nextGrid[cz][cx].reservedCostPaid = undefined;
        nextGrid[cz][cx].publicLandAgeDays = undefined;
        nextGrid[cz][cx].auctionRemainingDays = undefined;
        nextGrid[cz][cx].auctionTotalDays = undefined;
      }
      bankEventNotes.push(
        `Ngân hàng đã thanh lý Quỹ đất công (${cx + 1}, ${cz + 1}) do quá hạn khoản vay thế chấp!`
      );
      continue;
    }

    runningTreasury = Number((runningTreasury - installment).toFixed(4));
    monthlyBankNet = Number((monthlyBankNet - installment).toFixed(4));

    const newRemainingPrincipal = Number(
      Math.max(0, loan.remainingPrincipal - principalPayment).toFixed(4)
    );
    const newRemainingMonths = Math.max(0, loan.remainingMonths - 1);
    if (newRemainingMonths > 0 && newRemainingPrincipal > 0.0001) {
      nextLoans.push({
        ...loan,
        remainingPrincipal: newRemainingPrincipal,
        remainingMonths: newRemainingMonths,
      });
    } else if (loan.collateralTile) {
      bankEventNotes.push(
        `Đã trả xong khoản vay thế chấp ô đất (${loan.collateralTile.x + 1}, ${loan.collateralTile.z + 1}).`
      );
    }
  }

  const nextDeposits: BankDeposit[] = [];
  for (const dep of state.deposits ?? []) {
    const monthlyInterest = Number(
      (dep.amount * (dep.monthlyRatePercent / 100)).toFixed(4)
    );
    const nextAccrued = Number((dep.accruedInterest + monthlyInterest).toFixed(4));
    const nextRemainingMonths = Math.max(0, dep.remainingMonths - 1);
    if (nextRemainingMonths <= 0) {
      const payout = Number((dep.amount + nextAccrued).toFixed(4));
      runningTreasury = Number((runningTreasury + payout).toFixed(4));
      monthlyBankNet = Number((monthlyBankNet + payout).toFixed(4));
      bankEventNotes.push(
        `Sổ tiết kiệm đáo hạn: nhận gốc + lãi +${formatVnd(payout, true)}.`
      );
    } else {
      nextDeposits.push({
        ...dep,
        remainingMonths: nextRemainingMonths,
        accruedInterest: nextAccrued,
      });
    }
  }

  const nextTreasury = runningTreasury;
  const roundedBankNet = Number(monthlyBankNet.toFixed(3));

  // Duy nhất 1 lần chốt sổ chuẩn xác khi chuyển tháng trong stepSimulationMonth
  const settlementEntry = runEndOfMonthSettlement(
    nextGrid,
    state.policies,
    preMetrics,
    settledMonth,
    settledYear,
    state.season,
    nextTreasury,
    fdiBonus,
    state.activeConcertMonths,
    state.difficulty
  );
  settlementEntry.monthlyBankNet = roundedBankNet;
  if (roundedBankNet !== 0) {
    settlementEntry.netIncome = Number(
      (settlementEntry.netIncome + roundedBankNet).toFixed(2)
    );
    settlementEntry.summary += ` · Ngân hàng ${roundedBankNet >= 0 ? '+' : ''}${formatVnd(roundedBankNet)}`;
  }
  const tradeNet = Number(
    ((preMetrics.tradeExportRevenue ?? 0) - (preMetrics.tradeImportFee ?? 0)).toFixed(3)
  );
  if (tradeNet !== 0) {
    settlementEntry.totalRevenue = Number(
      (settlementEntry.totalRevenue + (preMetrics.tradeExportRevenue ?? 0)).toFixed(2)
    );
    settlementEntry.totalMaintenanceCost = Number(
      (settlementEntry.totalMaintenanceCost + (preMetrics.tradeImportFee ?? 0)).toFixed(2)
    );
    settlementEntry.netIncome = Number(
      (settlementEntry.netIncome + tradeNet).toFixed(2)
    );
    settlementEntry.summary += ` · Giao thương ${tradeNet >= 0 ? '+' : ''}${formatVnd(tradeNet)}`;
  }
  const existingLedger = (workingBaseState.globalLedger ?? []).filter(
    (e) => e.id !== settlementEntry.id
  );
  const nextGlobalLedger = [...existingLedger, settlementEntry].slice(-60);
  GlobalLedger.length = 0;
  GlobalLedger.push(...nextGlobalLedger);

  let nextConsecutiveNegBudget =
    nextTreasury < 0 ? state.consecutiveNegativeBudgetMonths + 1 : 0;

  let nextIsCrisis = state.isCrisis;
  let nextCrisisType: CrisisType | undefined = state.crisisType;
  let nextCrisisTimer = state.crisisTimer;
  let nextCrisisMonthsElapsed = state.crisisMonthsElapsed;
  let nextEmigratedCount = 0;
  let nextMode: GameStateMode = state.mode;
  let snapshot = state.snapshot;
  let banner = settlementEntry.summary;

  if (nextSeason === 'high_tide' && state.season !== 'high_tide') {
    banner =
      preMetrics.floodedTileCount > 0
        ? `CẢNH BÁO TRIỀU CƯỜNG: ${preMetrics.floodedTileCount} phân khu ngập nặng! Hãy lắp Ống Thoát Nước [V] (15 Triệu/ô · 1 ngày) để bảo vệ chuỗi cung ứng.`
        : 'Đỉnh triều cường tháng 10-12: Đô thị thoát nước an toàn.';
  } else if (preMetrics.labor.brainDrainActive) {
    banner =
      'CẢNH BÁO CHẢY MÁU CHẤT XÁM: Thuế TNCN lao động có bằng cấp > 25% khiến Bác sĩ & Kỹ sư rời bỏ thành phố!';
  } else if (preMetrics.canExpandRegion && state.unlockedRegions.length === 1) {
    banner = `ĐỦ ĐIỀU KIỆN MỞ RỘNG ĐÔ THỊ: Dân số đạt ${preMetrics.population.toLocaleString('vi-VN')} người & Ngân sách ${formatVnd(nextTreasury)}! Hãy mở Bản Đồ 5 Vùng & Giao Thương [E].`;
  }

  // --- CHU KỲ KIỂM TRA CUỐI THÁNG (END OF MONTH CHECK — NGÀY 30) ---
  if (state.isCrisis) {
    const floodStillBlocking =
      state.crisisType === 'flood' &&
      (preMetrics.floodedTileCount > 0 || preMetrics.drainageCoverage < 80);
    const recovered =
      !floodStillBlocking &&
      preMetrics.happiness > 40 &&
      preMetrics.socialStability >= 20 &&
      nextConsecutiveNegBudget < 2;

    if (recovered) {
      nextIsCrisis = false;
      nextCrisisType = undefined;
      nextCrisisTimer = 0;
      nextCrisisMonthsElapsed = 0;
      nextConsecutiveNegBudget = nextTreasury < 0 ? 1 : 0;
      banner = 'Khủng hoảng đã được xoa dịu';
    } else {
      nextCrisisTimer = Math.max(0, state.crisisTimer - 1);
      nextCrisisMonthsElapsed = state.crisisMonthsElapsed + 1;
      const emigrationRate = nextCrisisMonthsElapsed * 0.1;
      nextEmigratedCount = runCrisisEmigrationStep(nextGrid, emigrationRate);

      if (nextCrisisTimer <= 0) {
        nextMode = 'gameover';
        banner = 'Khủng hoảng An sinh kéo dài, biểu tình vượt tầm kiểm soát';
      } else {
        banner = `KHỦNG HOẢNG TIẾP DIỄN (Còn ${nextCrisisTimer} tháng): PCI bị trừ thêm 5 điểm (tổng -${nextCrisisMonthsElapsed * 5}), Di cư +${nextCrisisMonthsElapsed * 10}% (-${nextEmigratedCount} người dân rời đi)! Hãy tăng Trợ cấp An sinh, giảm Thuế PIT hoặc nâng Đền bù lên Cao 135% để đưa Hạnh phúc > 40%!`;
      }
    }
  } else {
    const shouldTriggerCrisis =
      preMetrics.happiness < 30 ||
      preMetrics.socialStability < 20 ||
      nextConsecutiveNegBudget >= 2;

    if (shouldTriggerCrisis) {
      const initialTimer = getDifficultySpec(
        state.difficulty
      ).initialCrisisTimer;
      nextIsCrisis = true;
      nextCrisisType =
        preMetrics.floodedTileCount > 0 && preMetrics.drainageCoverage < 80
          ? 'flood'
          : nextConsecutiveNegBudget >= 2
          ? 'budget'
          : 'welfare';
      nextCrisisTimer = initialTimer;
      nextCrisisMonthsElapsed = 0;
      banner = `BÁO ĐỘNG KHỦNG HOẢNG (CrisisTimer = ${initialTimer} tháng): Hạnh phúc < 30%, An sinh < 20% hoặc Ngân sách âm 2 tháng liên tiếp! Mỗi tháng tiếp theo PCI -5 điểm & Di cư +10%. Hãy tăng Trợ cấp An sinh, giảm Thuế PIT hoặc chọn Đền bù Cao 135% để đưa Hạnh phúc > 40%!`;
    }
  }

  // RI01: Sau khi chốt sổ tháng cũ xong, đặt lại trạng thái tài trợ & R&D cho chu kỳ tháng mới (chỉ có hiệu lực 1 tháng)
  for (let z = 0; z < nextGrid.length; z++) {
    for (let x = 0; x < (nextGrid[z]?.length ?? 0); x++) {
      const t = nextGrid[z][x];
      if (t.type === 'national_university') {
        t.universitySubsidizedByResearch = false;
        t.universitySubsidizedInstituteName = undefined;
        t.subsidyNote = undefined;
      } else if (t.type === 'research_institute') {
        t.riTechTransferActive = false;
        t.riExchangeSentCountThisCycle = 0;
      }
    }
  }

  const nextRegionGrids = { ...state.regionGrids, [regKey]: nextGrid };
  const prevLevel = state.cityLevel ?? 1;
  const rawNextMetrics = calculateMacroEconomy(
    nextGrid,
    state.policies,
    nextSeason,
    nextConcertMonths,
    nextTreasury,
    nextCrisisMonthsElapsed,
    state.difficulty,
    undefined,
    nextMonth,
    nextYear,
    prevLevel,
    state.devMode
  );
  const nextMetrics = aggregateUnlockedRegionsMetrics(
    nextRegionGrids,
    state.unlockedRegions,
    regKey,
    rawNextMetrics,
    state.policies,
    nextSeason,
    nextConcertMonths,
    nextTreasury,
    nextCrisisMonthsElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    nextMonth,
    nextYear,
    prevLevel,
    state.devMode
  );
  nextMetrics.monthlyBankNet = roundedBankNet;
  const monthTieredValves = evaluateTieredImmigrationValves({
    grid: nextGrid,
    policies: state.policies,
    metrics: nextMetrics,
  });
  const monthValveSummary = evaluateImmigrationValve(
    nextGrid,
    nextMetrics,
    state.policies
  );
  nextMetrics.tieredImmigrationValves = monthTieredValves;
  nextMetrics.immigrationReductionPercent = monthValveSummary.reductionPercent;
  nextMetrics.immigrationValveReason = monthValveSummary.reason;

  const naturalMonthCityLevel = computeCityLevel(
    nextMetrics.population,
    nextTreasury,
    prevLevel
  );
  const nextCityLevel =
    state.devMode?.enabled && state.devMode.pinnedCityLevel
      ? state.devMode.pinnedCityLevel
      : naturalMonthCityLevel;
  const obEval = evaluateOnboardingProgress(
    nextGrid,
    nextMetrics.population,
    nextCityLevel,
    state.completedQuests ?? []
  );

  if (nextCityLevel > prevLevel && !nextIsCrisis) {
    const spec = CITY_LEVEL_SPECS[nextCityLevel];
    banner = `🎉 THĂNG CẤP ĐÔ THỊ LEVEL ${nextCityLevel} — ${spec.title.toUpperCase()}: ${spec.unlockSummary}`;
  }

  const seasonName =
    nextSeason === 'dry'
      ? 'Mùa Khô'
      : nextSeason === 'monsoon'
      ? 'Mùa Mưa Bão'
      : 'Triều Cường';
  for (let z = 0; z < nextGrid.length; z++) {
    for (let x = 0; x < nextGrid[z].length; x++) {
      const tile = nextGrid[z][x];
      const spec = BUILDING_SPECS[tile.type];
      if (!spec || spec.baseGrossOutputBillion <= 0) continue;
      const rep = getTileDetailedReport(
        nextGrid,
        tile,
        state.policies,
        nextMetrics,
        nextMonth,
        nextYear,
        nextConcertMonths,
        state.difficulty
      );
      if (tile.constructionRemainingDays === 0) {
        if (rep.economicEfficiencyPercent < 50) {
          tile.lowEfficiencyMonths = (tile.lowEfficiencyMonths ?? 0) + 1;
        } else {
          tile.lowEfficiencyMonths = 0;
        }
      }
      const entry: MonthlyCitEntry = {
        monthLabel: `T${state.month}/${state.year}`,
        seasonLabel: seasonName,
        grossOutputBillion: rep.grossOutputBillion,
        citRate: rep.corporateTaxRate,
        citRevenueBillion: rep.corporateTaxRevenue,
        efficiencyPercent: rep.economicEfficiencyPercent,
        isHistorical: true,
      };
      const prevHist = tile.citHistory ? [...tile.citHistory] : [];
      prevHist.push(entry);
      tile.citHistory = prevHist.slice(-6);
    }
  }

  if (nextMode === 'gameover') {
    snapshot = {
      outcome: 'defeat',
      reason: 'Khủng hoảng An sinh kéo dài, biểu tình vượt tầm kiểm soát',
      month: nextMonth,
      year: nextYear,
      treasury: nextTreasury,
      population: nextMetrics.population,
      pci: nextMetrics.pci,
      socialStability: nextMetrics.socialStability,
    };
  } else {
    const totals = computeGlobalVictoryTotals(
      nextRegionGrids,
      state.unlockedRegions,
      regKey,
      nextMetrics,
      state.regions,
      state.policies,
      nextSeason,
      nextTreasury,
      state.difficulty,
      nextMonth,
      nextYear
    );
    const victorySnap = evaluateVictoryOutcome(
      nextMetrics,
      state.unlockedRegions.length,
      nextMonth,
      nextYear,
      nextTreasury,
      state.endlessMode,
      {
        totalPopulation: totals.totalRegionalPopulation,
        bestPci: totals.bestRegionalPci,
      }
    );
    if (victorySnap) {
      nextMode = 'gameover';
      snapshot = victorySnap;
      banner = victorySnap.reason;
    }
  }

  const nextBestPci = Math.max(state.bestPci, nextMetrics.pci);

  const nextState: CityGameState = {
    ...state,
    mode: nextMode,
    day: 1,
    month: nextMonth,
    year: nextYear,
    treasury: nextTreasury,
    sharedTreasury: nextTreasury,
    sharedClock: {
      day: 1,
      month: nextMonth,
      year: nextYear,
      season: nextSeason,
    },
    floodPaidThisMonth: 0,
    bestPci: nextBestPci,
    season: nextSeason,
    activeConcertMonths: nextConcertMonths,
    grid: nextGrid,
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    nextInstanceSeq: workingBaseState.nextInstanceSeq,
    globalLedger: nextGlobalLedger,
    latestSettlementReport: settlementEntry,
    hasUnreadSettlement: true,
    lastEventBanner: banner,
    snapshot,
    isCrisis: nextIsCrisis,
    crisisType: nextCrisisType,
    crisisTimer: nextCrisisTimer,
    crisisMonthsElapsed: nextCrisisMonthsElapsed,
    consecutiveNegativeBudgetMonths: nextConsecutiveNegBudget,
    lastEmigratedCount: nextEmigratedCount,
    cityLevel: nextCityLevel,
    interRegionTradeUnlocked:
      Boolean(state.interRegionTradeUnlocked) ||
      state.unlockedRegions.length > 1,
    autoRoadConnect: state.autoRoadConnect ?? true,
    onboardingStep: obEval.onboardingStep,
    onboardingCompleted: obEval.onboardingCompleted,
    completedQuests: obEval.completedQuests,
    loans: nextLoans,
    deposits: nextDeposits,
    researchShortageAlerts: (() => {
      const merged = [...(state.researchShortageAlerts ?? [])];
      const existingIds = new Set(merged.map((a) => a.id));
      for (const a of autoRenewShortageAlerts) {
        if (!existingIds.has(a.id)) {
          merged.push(a);
          existingIds.add(a.id);
        }
      }
      return merged;
    })(),
  };

  if (bankEventNotes.length > 0 && !nextIsCrisis) {
    nextState.lastEventBanner = `${bankEventNotes[0]} · ${nextState.lastEventBanner}`;
  }

  nextState.alerts = computeRegionAlerts(nextState);
  nextState.advisors = generateCityAdvisorBriefing(nextState);
  nextState.regions = {
    ...(state.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(nextState, regKey),
  };

  const savedAt = saveGameStateToLocalStorage(nextState);
  nextState.lastSavedAt = savedAt;
  return nextState;
}

function applyLevelGateToRecommendation(
  rec: AdvisorRecommendation,
  cityLevel: CityLevel
): AdvisorRecommendation {
  if (rec.actionType === 'select_tool' && rec.toolId) {
    if (!isToolUnlockedAtLevel(rec.toolId, cityLevel)) {
      return {
        ...rec,
        locked: true,
        requiredUnlockLabel: getToolUnlockRequirementLabel(rec.toolId),
      };
    }
  }
  if (rec.actionType === 'adjust_policy' && rec.policyKey) {
    const policyKey = rec.policyKey as PolicyLockKey;
    if (!isPolicyUnlockedAtLevel(policyKey, cityLevel)) {
      return {
        ...rec,
        locked: true,
        requiredUnlockLabel: getPolicyUnlockRequirementLabel(policyKey),
      };
    }
  }
  return rec;
}

/**
 * ADV-FLOOD-01: Gom các ô ngập liền kề (BFS 8 hướng) thành từng phân khu ngập.
 * - Loại trừ ô đã được cống nâng cấp phủ 7/7 (`drainageCoveredBy`) hoặc chính ô cống nâng cấp.
 * - Sắp xếp theo số công trình/nhà ở bị ảnh hưởng giảm dần, lấy tối đa 3 phân khu lớn nhất.
 * - Ô đại diện ưu tiên ô có công trình/nhà ở và gần tâm cụm nhất; gắn `targetTile`.
 */
function buildFloodClusterProblems(
  grid: CityGameState['grid']
): AdvisorProblemBuilding[] {
  const rows = grid.length;
  const cols = rows > 0 ? grid[0].length : 0;
  if (rows === 0 || cols === 0) return [];

  const isCandidate = (x: number, z: number): boolean => {
    const tile = grid[z]?.[x];
    if (!tile || !tile.isFlooded) return false;
    if (tile.drainageCoveredBy) return false;
    if (tile.hasDrainage && tile.isDrainageUpgraded) return false;
    return true;
  };

  const visited = Array.from({ length: rows }, () =>
    new Array<boolean>(cols).fill(false)
  );
  const dirs = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];

  const clusters: {
    tiles: { x: number; z: number }[];
    affectedBuildings: number;
    representative: { x: number; z: number };
  }[] = [];

  for (let z = 0; z < rows; z++) {
    for (let x = 0; x < cols; x++) {
      if (visited[z][x] || !isCandidate(x, z)) continue;
      const queue: { x: number; z: number }[] = [{ x, z }];
      visited[z][x] = true;
      const tiles: { x: number; z: number }[] = [];

      while (queue.length > 0) {
        const cur = queue.pop()!;
        tiles.push(cur);
        for (const [dx, dz] of dirs) {
          const nx = cur.x + dx;
          const nz = cur.z + dz;
          if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
          if (visited[nz][nx] || !isCandidate(nx, nz)) continue;
          visited[nz][nx] = true;
          queue.push({ x: nx, z: nz });
        }
      }

      let affectedBuildings = 0;
      let sumX = 0;
      let sumZ = 0;
      for (const t of tiles) {
        sumX += t.x;
        sumZ += t.z;
        const tile = grid[t.z][t.x];
        if (isBuiltStructure(tile.type) && !isRoadTile(tile.type)) {
          affectedBuildings++;
        }
      }
      const centerX = sumX / tiles.length;
      const centerZ = sumZ / tiles.length;

      let representative = tiles[0];
      let bestScore = Number.POSITIVE_INFINITY;
      for (const t of tiles) {
        const tile = grid[t.z][t.x];
        const isBuilding =
          isBuiltStructure(tile.type) && !isRoadTile(tile.type);
        const dist = (t.x - centerX) ** 2 + (t.z - centerZ) ** 2;
        const score = dist + (isBuilding ? 0 : 1000);
        if (score < bestScore) {
          bestScore = score;
          representative = t;
        }
      }

      clusters.push({ tiles, affectedBuildings, representative });
    }
  }

  clusters.sort(
    (a, b) =>
      b.affectedBuildings - a.affectedBuildings ||
      b.tiles.length - a.tiles.length
  );

  return clusters.slice(0, 3).map((cluster, idx) => {
    const rep = cluster.representative;
    const repTile = grid[rep.z][rep.x];
    return {
      instanceId: `FLOOD-ZONE-${rep.x}-${rep.z}-${idx}`,
      customName: `Ngập úng phân khu (${rep.x}, ${rep.z})`,
      tileType: repTile.type,
      x: rep.x,
      z: rep.z,
      category: 'flood' as const,
      issueSummary: `${cluster.tiles.length} ô ngập · ${cluster.affectedBuildings} công trình/nhà ở bị ảnh hưởng — khuyến nghị lắp hoặc nâng cấp Cống thoát nước.`,
      targetTile: { x: rep.x, z: rep.z },
      quickFixToolId: 'sub_drainage' as const,
      quickFixLabel: 'Lắp/Nâng cấp Cống [V]',
    };
  });
}

/**
 * Hệ thống Trợ Lý Cố Vấn Kinh Tế Vĩ Mô (City Economic Advisor) — EA01
 */
export function generateCityAdvisorBriefing(
  state: CityGameState
): AdvisorBriefing {
  const report = state.latestSettlementReport;
  const { metrics, policies, grid, treasury } = state;
  const cityLevel: CityLevel = state.cityLevel ?? 1;

  const reportMonth = report ? report.month : state.month;
  const reportYear = report ? report.year : state.year;
  const reportSeason = report ? report.season : state.season;
  const seasonLabel =
    reportSeason === 'dry'
      ? 'Mùa Khô'
      : reportSeason === 'monsoon'
      ? 'Mùa Mưa Bão'
      : 'Đỉnh Triều Cường';

  const netIncome = report ? report.netIncome : metrics.netBalance;
  const totalCIT = report ? report.totalTaxCIT : metrics.monthlyRevenue * 0.55;
  const totalPIT = report ? report.totalTaxPIT : metrics.monthlyRevenue * 0.45;
  const totalUpkeep = report
    ? report.totalMaintenanceCost + report.welfareAndFloodCost
    : metrics.monthlyExpense;

  let topTaxContributor: string | null = null;
  let heaviestUpkeepEntity: string | null = null;

  if (report && report.entityBreakdown.length > 0) {
    const sortedByTax = [...report.entityBreakdown].sort(
      (a, b) => b.taxCIT + b.taxPIT - (a.taxCIT + a.taxPIT)
    );
    if (sortedByTax[0] && sortedByTax[0].taxCIT + sortedByTax[0].taxPIT > 0) {
      topTaxContributor = `${sortedByTax[0].customName} (+${formatVnd(
        sortedByTax[0].taxCIT + sortedByTax[0].taxPIT
      )})`;
    }

    const sortedByUpkeep = [...report.entityBreakdown].sort(
      (a, b) => b.maintenanceCost - a.maintenanceCost
    );
    if (sortedByUpkeep[0] && sortedByUpkeep[0].maintenanceCost > 0) {
      heaviestUpkeepEntity = `${sortedByUpkeep[0].customName} (-${formatVnd(
        sortedByUpkeep[0].maintenanceCost
      )})`;
    }
  }

  let roadCount = 0;
  let resCount = 0;
  let resHighCount = 0;
  let comCount = 0;
  let indCount = 0;
  let pubWelfareCount = 0;
  let privServiceCount = 0;
  let unUpgradedUtilCount = 0;
  const chronicLowEfficiencyBuildings: string[] = [];
  const problemBuildings: AdvisorProblemBuilding[] = [];

  for (let z = 0; z < grid.length; z++) {
    for (let x = 0; x < grid[z].length; x++) {
      const tile = grid[z][x];
      const t = tile.type;
      if (isRoadTile(t)) roadCount++;
      else if (isResidentialTile(t)) {
        resCount++;
        if (t === 'res_high') resHighCount++;
      } else if (
        t === 'com_market' ||
        t === 'com_mall' ||
        t === 'com_street' ||
        t === 'com_office'
      ) {
        comCount++;
      } else if (
        t === 'ind_factory' ||
        t === 'ind_food' ||
        t === 'ind_fdi' ||
        t === 'agr_farm'
      ) {
        indCount++;
      } else if (
        t === 'pub_hospital' ||
        t === 'pub_school' ||
        t === 'pub_edu_med'
      ) {
        pubWelfareCount++;
      } else if (t === 'priv_hospital' || t === 'priv_school') {
        privServiceCount++;
      }

      if (
        t === 'util_power_water' &&
        tile.constructionRemainingDays === 0 &&
        !tile.isUpgraded
      ) {
        unUpgradedUtilCount++;
      }

      const spec = BUILDING_SPECS[t];
      const isChronicLowEff = Boolean(
        spec &&
          spec.baseGrossOutputBillion > 0 &&
          (tile.lowEfficiencyMonths ?? 0) >= 2
      );
      if (isChronicLowEff) {
        const label =
          tile.displayName ?? tile.customName ?? `${TILE_LABELS[t]} (${x + 1},${z + 1})`;
        chronicLowEfficiencyBuildings.push(
          `${label} (${tile.lowEfficiencyMonths} tháng <50%)`
        );
      }

      if (isBuiltStructure(t) && !isRoadTile(t)) {
        const rawInstanceId =
          tile.instanceId ?? `BLD-${String(z * grid[0].length + x + 1).padStart(4, '0')}`;
        const displayName =
          tile.displayName ?? tile.customName ?? `${TILE_LABELS[t]} #${rawInstanceId}`;
        const effReq = getEffectiveRequiredWorkers(
          tile.requiredWorkers ?? { unskilled: 0, skilled: 0, educated: 0 }
        );
        const reqU = effReq.unskilled;
        const reqS = effReq.skilled;
        const reqE = effReq.educated;
        const assU = Math.min(reqU, tile.assignedWorkers?.unskilled ?? 0);
        const assS = Math.min(reqS, tile.assignedWorkers?.skilled ?? 0);
        const assE = Math.min(reqE, tile.assignedWorkers?.educated ?? 0);
        const missU = Math.max(0, reqU - assU);
        const missS = Math.max(0, reqS - assS);
        const missE = Math.max(0, reqE - assE);
        const totalMissingStaff = missU + missS + missE;

        if (tile.isFlooded) {
          // ADV-FLOOD-01: các ô ngập được gom cụm theo phân khu sau vòng quét,
          // không tạo cảnh báo riêng lẻ cho từng công trình.
        } else if (tile.constructionRemainingDays === 0 && totalMissingStaff > 0) {
          const tierParts: string[] = [];
          if (missU > 0) tierParts.push(`${missU} Phổ thông`);
          if (missS > 0) tierParts.push(`${missS} Trung cấp`);
          if (missE > 0) tierParts.push(`${missE} Bằng cấp`);

          const fixHousing: ToolId =
            missE > 0 && isToolUnlockedAtLevel('res_high', cityLevel)
              ? 'res_high'
              : (missS > 0 || missE > 0) &&
                isToolUnlockedAtLevel('res_mid', cityLevel)
              ? 'res_mid'
              : 'res_low';
          const fixLabel =
            fixHousing === 'res_high'
              ? 'Xây Chung Cư Cao Cấp [6]'
              : fixHousing === 'res_mid'
              ? 'Xây Chung Cư Mini [5]'
              : 'Xây Nhà Ống [4]';

          problemBuildings.push({
            instanceId: rawInstanceId,
            customName: displayName,
            tileType: t,
            x,
            z,
            category: 'staff',
            issueSummary: `Thiếu nhân sự (${totalMissingStaff} người): ${tierParts.join(', ')}`,
            quickFixToolId: fixHousing,
            quickFixLabel: fixLabel,
          });
        } else if (
          tile.constructionRemainingDays === 0 &&
          isEconomicCitModule(t) &&
          ((tile.localSupplyIndex ?? 100) < 70 || metrics.supplyChainIndex < 65)
        ) {
          const localIdx = tile.localSupplyIndex ?? 100;
          const fixTool: ToolId =
            t === 'ind_food' || t === 'com_market'
              ? 'agr_farm'
              : isToolUnlockedAtLevel('road_ring', cityLevel)
              ? 'road_ring'
              : 'road_urban';
          const fixLabel =
            fixTool === 'agr_farm'
              ? 'Xây Nông-Thủy Sản [7]'
              : fixTool === 'road_ring'
              ? 'Mở Vành Đai [K]'
              : 'Mở Đường Nhựa [2]';

          problemBuildings.push({
            instanceId: rawInstanceId,
            customName: displayName,
            tileType: t,
            x,
            z,
            category: 'supply',
            issueSummary: `Thiếu nguồn cung cục bộ (Nội khu ${localIdx}% · Chuỗi cung ứng ${Math.round(metrics.supplyChainIndex)}%)`,
            quickFixToolId: fixTool,
            quickFixLabel: fixLabel,
          });
        } else if (isChronicLowEff) {
          const fixHousing: ToolId = isToolUnlockedAtLevel('res_mid', cityLevel)
            ? 'res_mid'
            : 'res_low';
          problemBuildings.push({
            instanceId: rawInstanceId,
            customName: displayName,
            tileType: t,
            x,
            z,
            category: 'efficiency',
            issueSummary: `Hiệu suất thấp kéo dài (${tile.lowEfficiencyMonths} tháng liên tiếp <50%)`,
            quickFixToolId: fixHousing,
            quickFixLabel:
              fixHousing === 'res_mid' ? 'Xây Chung Cư Mini [5]' : 'Xây Nhà Ống [4]',
          });
        }
      }
    }
  }

  // ADV-FLOOD-01: Thêm tối đa 3 cảnh báo phân khu ngập lớn nhất (đã gom cụm).
  problemBuildings.push(...buildFloodClusterProblems(grid));

  let healthGrade: AdvisorBriefing['healthGrade'] = 'B';
  if (state.isCrisis) {
    healthGrade = 'Crisis';
  } else if (
    netIncome >= 0.5 &&
    metrics.happiness >= 75 &&
    metrics.pci >= 65 &&
    chronicLowEfficiencyBuildings.length === 0
  ) {
    healthGrade = 'A';
  } else if (netIncome < 0 || treasury < 5 || metrics.happiness < 45) {
    healthGrade = 'D';
  } else if (
    netIncome < 0.1 ||
    metrics.staffShortageBuildings > 0 ||
    chronicLowEfficiencyBuildings.length > 0
  ) {
    healthGrade = 'C';
  }

  const financialSummary = `Quyết toán T${reportMonth}/${reportYear}: Thu ròng ${
    netIncome >= 0 ? '+' : ''
  }${formatVnd(netIncome)}/tháng (CIT: +${formatVnd(
    totalCIT
  )} · PIT: +${formatVnd(totalPIT)} · Chi vận hành & An sinh: -${formatVnd(
    totalUpkeep
  )}). Quỹ kho bạc hiện đạt ${formatVnd(treasury)}.`;

  const diagnostics: string[] = [];
  const recommendations: AdvisorRecommendation[] = [];

  const laborSnapshot = getRegionLaborBalance(grid, policies);
  const tieredValves = evaluateTieredImmigrationValves({ grid, policies, metrics });
  const fmtStream = (v: ImmigrationTierValveDetail): string =>
    v.status === 'open'
      ? `${v.label}: Mở 100%`
      : v.status === 'closed'
      ? `${v.label}: Đóng (${v.reason.includes('hết chỗ') ? 'hết nhà' : 'thừa LĐ'})`
      : `${v.label}: Giảm ${v.reductionPercent}%`;
  diagnostics.push(
    `Điều tiết nhập cư 3 tầng: ${fmtStream(tieredValves.unskilled)} · ${fmtStream(
      tieredValves.skilled
    )} · ${fmtStream(tieredValves.educated)}.`
  );
  if (metrics.hasActivePublicAdmin) {
    diagnostics.push(
      `Thống kê nhân lực UBND (Chưa có việc): Phổ thông ${laborSnapshot.surplus.unskilled} · Trung cấp ${laborSnapshot.surplus.skilled} · Bằng cấp ${laborSnapshot.surplus.educated} người.`
    );
  }

  // MDP-01: Cảnh báo dự báo sớm 10 ngày trước mùa mưa bão / triều cường (N20/30 tháng 5 & tháng 9)
  const isEarlyFloodWarningWindow =
    state.day >= 20 && (state.month === 5 || state.month === 9);
  if (
    isEarlyFloodWarningWindow &&
    ((metrics.unprotectedUrbanTileCount ?? 0) > 0 || metrics.drainageCoverage < 100)
  ) {
    const daysLeft = Math.max(0, 30 - state.day);
    const nextWaterSeason =
      state.month === 5 ? 'Mùa Mưa Bão (Tháng 6)' : 'Đỉnh Triều Cường (Tháng 10)';
    diagnostics.push(
      `Dự báo sớm (${daysLeft} ngày tới ${nextWaterSeason}): Có ${metrics.unprotectedUrbanTileCount ?? 0} phân khu chưa có cống bảo vệ (Độ phủ cống ${metrics.drainageCoverage}%).`
    );
    recommendations.push({
      id: 'rec_early_flood_warning_n20',
      priority: 'urgent',
      title: `Cảnh Báo Sớm ${nextWaterSeason}: Còn ${daysLeft} Ngày`,
      analysis: `Còn ${metrics.unprotectedUrbanTileCount ?? 0} ô đô thị có nguy cơ ngập. Hãy lắp Cống Cấp 1 (15 Triệu) hoặc nâng cấp Cống Cấp 2 (30 Triệu, phủ 1+6 ô).`,
      actionLabel: 'Xây Cống Ngay',
      actionType: 'select_tool',
      toolId: 'sub_drainage',
    });
  }

  // EA01 — 1. Chẩn đoán chính xác Quá tải Điện/Nước & định mức IE01 / trạm mới
  const infra = evaluatePublicInfraAndAdminStatus(
    grid,
    metrics.tradePowerPopBonus ?? 0,
    metrics.tradePowerBuildingsBonus ?? 0
  );
  const utilityLoad = metrics.utilityLoadPercent ?? infra.utilityLoadPercent;
  if (utilityLoad > 100 || metrics.isUtilityOverloaded) {
    const popShortfall = Math.max(
      0,
      (metrics.utilityDemandPop ?? infra.utilityDemandPop) -
        (metrics.utilityCapacityPop ?? infra.utilityCapacityPop)
    );
    const bldgShortfall = Math.max(
      0,
      (metrics.utilityDemandBuildings ?? infra.utilityDemandBuildings) -
        (metrics.utilityCapacityBuildings ?? infra.utilityCapacityBuildings)
    );
    const upgradesNeeded = Math.max(
      1,
      Math.ceil(popShortfall / 750),
      Math.ceil(bldgShortfall / 40)
    );
    const newStationsNeeded = Math.max(
      1,
      Math.ceil(popShortfall / 250),
      Math.ceil(bldgShortfall / 20)
    );
    const planText =
      unUpgradedUtilCount > 0
        ? `Nâng cấp ${Math.min(
            unUpgradedUtilCount,
            upgradesNeeded
          )} Nhà máy Điện Nước IE01 (+750 hộ/+40 CT mỗi trạm) hoặc xây thêm ${newStationsNeeded} trạm mới.`
        : `Xây thêm ${newStationsNeeded} Trạm Thủy Lợi & Điện [I] (+250 hộ/+20 CT mỗi trạm).`;

    diagnostics.push(
      `Quá tải Điện/Nước (${utilityLoad}%): Thiếu công suất cho ${popShortfall} dân và ${bldgShortfall} công trình. ${planText}`
    );
    recommendations.push({
      id: 'rec_utility_overload_ie01',
      priority: 'urgent',
      title:
        unUpgradedUtilCount > 0
          ? `Xử Lý Quá Tải Điện/Nước (${utilityLoad}%): Nâng Cấp ${Math.min(
              unUpgradedUtilCount,
              upgradesNeeded
            )} Trạm IE01`
          : `Xử Lý Quá Tải Điện/Nước (${utilityLoad}%): Xây ${newStationsNeeded} Trạm Mới`,
      analysis: `Hiện thiếu ${popShortfall} suất dân cư và ${bldgShortfall} suất công trình. ${planText}`,
      actionLabel:
        unUpgradedUtilCount > 0
          ? 'Chọn Trạm Điện Nước Để Nâng Cấp'
          : 'Xây Trạm Điện Nước [I]',
      actionType: 'select_tool',
      toolId: unUpgradedUtilCount > 0 ? 'inspect' : 'util_power_water',
    });
  }

  const activeTransitLevel =
    policies.transitLevel ?? (policies.subsidizeBusTransit ? 1 : 0);
  const highValueResLowCount = metrics.highLandValueResLowWithoutTransit ?? 0;
  if (
    cityLevel >= 3 &&
    highValueResLowCount > 0 &&
    activeTransitLevel === 0
  ) {
    diagnostics.push(
      `Áp lực giãn dân: Có ${highValueResLowCount} khu Nhà Ống nằm tại vùng giá đất > 8 Tỷ VNĐ nhưng chưa có Bus/BRT, làm giảm Hạnh phúc cư dân.`
    );
    recommendations.push({
      id: 'rec_gentrification_bus_brt',
      priority: 'high',
      title: 'Bật Tuyến Xe Bus / BRT Hỗ Trợ Giãn Dân Vùng Giá Đất Cao',
      analysis:
        'Kích hoạt Bus Trợ Giá hoặc BRT Nhanh giúp người dân vùng giá đất cao đi làm thuận tiện và xóa điểm trừ Hạnh phúc giãn dân.',
      actionLabel: 'Bật Bus Trợ Giá',
      actionType: 'adjust_policy',
      policyKey: 'transitLevel',
      policyValue: 1,
    });
  }

  // EA01 — 2. Chẩn đoán chính xác nguyên nhân Hạnh phúc < 40% & KHÔNG khuyên tăng An sinh khi welfareLevel >= 75
  if (state.isCrisis || metrics.happiness < 40 || metrics.socialStability < 30) {
    const driverPenalties: {
      key:
        | 'flood'
        | 'welfare'
        | 'staff'
        | 'pollution'
        | 'utility'
        | 'gentrification'
        | 'pit'
        | 'compensation';
      label: string;
      penalty: number;
    }[] = [
      {
        key: 'flood',
        label: `Ngập lụt tại ${metrics.floodedTileCount} phân khu`,
        penalty: metrics.floodedTileCount * 5,
      },
      {
        key: 'welfare',
        label: `An sinh xã hội đang thấp (${policies.welfareLevel}%)`,
        penalty: policies.welfareLevel < 40 ? (40 - policies.welfareLevel) * 0.35 : 0,
      },
      {
        key: 'staff',
        label: `Thiếu nhân sự tại ${metrics.staffShortageBuildings} công trình`,
        penalty: Math.min(25, metrics.staffShortageBuildings * 2.5),
      },
      {
        key: 'pollution',
        label: 'Ô nhiễm công nghiệp gần khu dân cư',
        penalty: metrics.pollutionPenaltyHappiness ?? 0,
      },
      {
        key: 'utility',
        label: `Quá tải Điện/Nước (${utilityLoad}%)`,
        penalty: metrics.isUtilityOverloaded ? 8 : 0,
      },
      {
        key: 'gentrification',
        label: `Giãn dân thiếu Bus/BRT (${highValueResLowCount} khu)`,
        penalty: Math.min(12, highValueResLowCount * 2),
      },
      {
        key: 'pit',
        label: `Thuế PIT cao (${policies.pitLow}%/${policies.pitMid}%/${policies.pitEducated}%)`,
        penalty:
          Math.max(0, (policies.pitLow - 10) * 0.8) +
          Math.max(0, (policies.pitMid - 12) * 0.6) +
          Math.max(0, (policies.pitEducated - 18) * 0.5),
      },
      {
        key: 'compensation',
        label: 'Mức đền bù giải tỏa Thấp (65%)',
        penalty: policies.compensationLevel === 'low' ? 8 : 0,
      },
    ];

    driverPenalties.sort((a, b) => b.penalty - a.penalty);
    const topDriver = driverPenalties[0];

    diagnostics.push(
      `Báo động Hạnh phúc (${Math.round(
        metrics.happiness
      )}%) / An sinh (${Math.round(
        metrics.socialStability
      )}%): Tác nhân kéo giảm lớn nhất là ${
        topDriver.penalty > 0
          ? `${topDriver.label} (-${Math.round(topDriver.penalty)} điểm)`
          : 'áp lực khủng hoảng kéo dài'
      }, nguy cơ di cư ${metrics.emigrationRatePercent}%/tháng.`
    );

    if (policies.welfareLevel < 75) {
      if (isPolicyUnlockedAtLevel('welfareLevel', cityLevel)) {
        recommendations.push({
          id: 'rec_crisis_welfare',
          priority: 'urgent',
          title: 'Tăng Trợ Cấp An Sinh Lên 75% Kéo Hạnh Phúc Vượt Ngưỡng',
          analysis: `Mức trợ cấp hiện tại (${policies.welfareLevel}%) chưa đủ bù đắp áp lực dân sinh. Đưa lên 75% để phục hồi Hạnh phúc > 40%.`,
          actionLabel: 'Nâng An Sinh Lên 75%',
          actionType: 'adjust_policy',
          policyKey: 'welfareLevel',
          policyValue: 75,
        });
      } else {
        recommendations.push({
          id: 'rec_crisis_market_relief',
          priority: 'urgent',
          title: 'Xây Chợ / Lắp Cống Thoát Nước Kéo Hạnh Phúc Cư Dân',
          analysis: `${topDriver.label} đang kéo tụt Hạnh phúc trong khi Trợ cấp An sinh chưa mở khóa ở cấp độ hiện tại.`,
          actionLabel:
            metrics.floodedTileCount > 0
              ? 'Lắp Cống Thoát Nước [V]'
              : 'Xây Chợ Truyền Thống [7]',
          actionType: 'select_tool',
          toolId: metrics.floodedTileCount > 0 ? 'sub_drainage' : 'com_market',
        });
      }
    } else {
      // Tuyệt đối KHÔNG khuyên tăng An sinh khi welfareLevel >= 75 — xử lý đúng tác nhân gốc rễ
      if (topDriver.key === 'flood') {
        recommendations.push({
          id: 'rec_happiness_fix_flood',
          priority: 'urgent',
          title: 'Xử Lý Ngập Lụt Đang Kéo Tụt Hạnh Phúc Cư Dân',
          analysis: `An sinh đã ở mức cao (${policies.welfareLevel}%), nguyên nhân chính khiến Hạnh phúc thấp là ${topDriver.label}. Hãy lắp Cống Ngầm ngay.`,
          actionLabel: 'Lắp Cống Thoát Nước [V]',
          actionType: 'select_tool',
          toolId: 'sub_drainage',
        });
      } else if (topDriver.key === 'staff') {
        const housingTool = isToolUnlockedAtLevel('res_mid', cityLevel)
          ? 'res_mid'
          : 'res_low';
        recommendations.push({
          id: 'rec_happiness_fix_staff',
          priority: 'urgent',
          title: 'Bổ Sung Nhà Ở Thu Hút Nhân Lực Cho Công Trình Thiếu Người',
          analysis: `An sinh đã đạt ${policies.welfareLevel}%. Nguyên nhân chính kéo tụt Hạnh phúc là ${topDriver.label}.`,
          actionLabel:
            housingTool === 'res_mid'
              ? 'Xây Chung Cư Mini [5]'
              : 'Xây Nhà Ống [4]',
          actionType: 'select_tool',
          toolId: housingTool,
        });
      } else if (topDriver.key === 'pit') {
        recommendations.push({
          id: 'rec_happiness_lower_pit',
          priority: 'urgent',
          title: 'Giảm Thuế TNCN (PIT) Phổ Thông Xuống 6% Để Cứu Hạnh Phúc',
          analysis: `Trợ cấp An sinh đã đạt ${policies.welfareLevel}%, cần giảm gánh nặng thuế PIT trực tiếp lên người lao động.`,
          actionLabel: 'Hạ PIT Phổ Thông Còn 6%',
          actionType: 'adjust_policy',
          policyKey: 'pitLow',
          policyValue: 6,
        });
      } else if (topDriver.key === 'compensation') {
        recommendations.push({
          id: 'rec_happiness_fair_comp',
          priority: 'urgent',
          title: 'Nâng Mức Đền Bù Giải Tỏa Lên Hợp Lý (100%)',
          analysis: `Trợ cấp An sinh đã đạt ${policies.welfareLevel}%, chính sách đền bù Thấp (65%) đang gây bất mãn xã hội.`,
          actionLabel: 'Đặt Đền Bù Hợp Lý',
          actionType: 'adjust_policy',
          policyKey: 'compensationLevel',
          policyValue: 'fair',
        });
      } else {
        recommendations.push({
          id: 'rec_happiness_civic_boost',
          priority: 'urgent',
          title: 'Mở Chợ / Dịch Vụ Cộng Đồng Cải Thiện Đời Sống Đô Thị',
          analysis: `An sinh đã ở mức cao (${policies.welfareLevel}%), cần giải quyết nút thắt "${topDriver.label}" và tăng tiện ích dân sinh.`,
          actionLabel: 'Chọn Chợ Truyền Thống [7]',
          actionType: 'select_tool',
          toolId: 'com_market',
        });
      }
    }
  }

  if (chronicLowEfficiencyBuildings.length > 0) {
    diagnostics.push(
      `Cảnh báo Hiệu suất thấp (<50% từ 2 tháng liên tiếp): ${chronicLowEfficiencyBuildings
        .slice(0, 2)
        .join(', ')}. Đang gây thất thu CIT và gánh nặng phí duy trì!`
    );
    const unlockedHousing = isToolUnlockedAtLevel('res_mid', cityLevel)
      ? 'res_mid'
      : 'res_low';
    const unlockedRoad = isToolUnlockedAtLevel('road_ring', cityLevel)
      ? 'road_ring'
      : 'road_urban';
    const chooseHousing = resHighCount === 0;
    const chosenTool = chooseHousing ? unlockedHousing : unlockedRoad;
    recommendations.push({
      id: 'rec_low_efficiency_alert',
      priority: 'urgent',
      title: `Khắc Phục ${chronicLowEfficiencyBuildings.length} Công Trình Dưới 50% Công Suất`,
      analysis: `Các cơ sở (${chronicLowEfficiencyBuildings
        .slice(0, 2)
        .join(
          ', '
        )}) thiếu nhân sự hoặc kẹt chuỗi cung ứng ≥ 2 tháng. Hãy bổ sung nhà ở phù hợp hoặc nâng cấp giao thông.`,
      actionLabel:
        chosenTool === 'res_mid'
          ? 'Xây Chung Cư Mini [5]'
          : chosenTool === 'res_low'
          ? 'Xây Nhà Ống [4]'
          : chosenTool === 'road_ring'
          ? 'Mở Vành Đai [K]'
          : 'Mở Đường Đô Thị [2]',
      actionType: 'select_tool',
      toolId: chosenTool,
    });
  }

  if (roadCount === 0 || resCount === 0) {
    diagnostics.push(
      'Đô thị đang ở giai đoạn khởi nguyên: Cần mạng lưới Đường giao thông và Khu dân cư để thu hút dân nhập cư.'
    );
    recommendations.push({
      id: 'rec_starter_road_res',
      priority: 'high',
      title:
        roadCount === 0
          ? 'Mở Trục Đường Nhựa Đô Thị Đầu Tiên'
          : 'Phân Lô Nhà Ống Sát Đường',
      analysis:
        roadCount === 0
          ? 'Mọi công trình dân cư và thương mại đều yêu cầu đặt sát đường giao thông để hoạt động.'
          : 'Cần xây khu nhà ở sát đường để cư dân dọn vào ở, tạo nguồn thu thuế TNCN (PIT) và lực lượng lao động.',
      actionLabel:
        roadCount === 0 ? 'Chọn Đường Nhựa [2]' : 'Chọn Nhà Ống [4]',
      actionType: 'select_tool',
      toolId: roadCount === 0 ? 'road_urban' : 'res_low',
    });
  }

  if (netIncome < 0 || (resCount > 0 && comCount + indCount === 0)) {
    diagnostics.push(
      netIncome < 0
        ? `Ngân sách đang thâm hụt ${formatVnd(
            Math.abs(netIncome)
          )}/tháng do chi phí duy trì hạ tầng lớn hơn nguồn thu thuế.`
        : 'Thành phố đã có cư dân nhưng thiếu Chợ / Khu thương mại để tạo nguồn thu Thuế TNDN (CIT) và việc làm.'
    );
    recommendations.push({
      id: 'rec_boost_cit_market',
      priority: netIncome < 0 ? 'urgent' : 'high',
      title: 'Phát Triển Chợ Truyền Thống / Thương Mại Tăng Thu CIT',
      analysis:
        'Chợ Truyền Thống thu hút tiểu thương và đóng góp trực tiếp Thuế TNDN (CIT) hàng tháng giúp cân bằng thu chi.',
      actionLabel: 'Chọn Xây Chợ [7]',
      actionType: 'select_tool',
      toolId: 'com_market',
    });
  }

  if (pubWelfareCount >= 2 && privServiceCount === 0 && netIncome < 0.25) {
    diagnostics.push(
      `Đang vận hành ${pubWelfareCount} cơ sở Y tế/Giáo dục Công lập gây áp lực phí duy trì (Upkeep) lên ngân sách nhà nước.`
    );
    recommendations.push({
      id: 'rec_private_service_balance',
      priority: 'high',
      title: 'Xã Hội Hóa: Đầu Tư Bệnh Viện / Trường Học Tư Thục',
      analysis:
        'Khối Tư nhân không tốn phí duy trì ngân sách (Upkeep = 0) mà còn nộp Thuế TNDN (CIT) khi thành phố có tầng lớp trung lưu & trí thức.',
      actionLabel: 'Chọn Bệnh Viện Tư [O]',
      actionType: 'select_tool',
      toolId: 'priv_hospital',
    });
  }

  if (metrics.labor.brainDrainActive) {
    diagnostics.push(
      `Chảy máu chất xám đang kích hoạt do Thuế TNCN Trí thức (${policies.pitEducated}%) vượt ngưỡng 25%!`
    );
    recommendations.push({
      id: 'rec_stop_brain_drain',
      priority: 'urgent',
      title: 'Hạ Thuế TNCN Trí Thức Xuống 18% Giữ Chân Chuyên Gia',
      analysis:
        'Giảm thuế PIT trí thức xuống <= 20% sẽ chấm dứt tình trạng chảy máu chất xám và phục hồi năng suất FDI / Bệnh viện.',
      actionLabel: 'Hạ PIT Trí Thức Còn 18%',
      actionType: 'adjust_policy',
      policyKey: 'pitEducated',
      policyValue: 18,
    });
  } else if (metrics.staffShortageBuildings > 0 && resHighCount === 0) {
    diagnostics.push(
      `Có ${metrics.staffShortageBuildings} công trình thiếu hụt nhân sự chuyên môn (Bác sĩ, Kỹ sư, Giáo viên).`
    );
    const unlockedRes = isToolUnlockedAtLevel('res_high', cityLevel)
      ? 'res_high'
      : isToolUnlockedAtLevel('res_mid', cityLevel)
      ? 'res_mid'
      : 'res_low';
    recommendations.push({
      id: 'rec_build_high_res',
      priority: 'high',
      title:
        unlockedRes === 'res_high'
          ? 'Xây Chung Cư Cao Cấp Thu Hút Tầng Lớp Trí Thức'
          : unlockedRes === 'res_mid'
          ? 'Xây Chung Cư Mini Bổ Sung Nguồn Nhân Lực'
          : 'Mở Rộng Khu Nhà Ống Bổ Sung Lao Động Phổ Thông',
      analysis:
        unlockedRes === 'res_high'
          ? 'Chung cư cao cấp (sát Đường Nhựa/Cao Tốc) cung cấp chỗ ở cho lao động có bằng cấp để lấp đầy vị trí Bác sĩ & Kỹ sư.'
          : 'Bổ sung nhà ở đã mở khóa để kéo thêm dân nhập cư, chuẩn bị nhân sự và tiến tới mở khóa Chung cư cao tầng.',
      actionLabel:
        unlockedRes === 'res_high'
          ? 'Chọn Chung Cư Cao Cấp [6]'
          : unlockedRes === 'res_mid'
          ? 'Chọn Chung Cư Mini [5]'
          : 'Chọn Nhà Ống [4]',
      actionType: 'select_tool',
      toolId: unlockedRes,
    });
  }

  if (metrics.floodedTileCount > 0) {
    diagnostics.push(
      `Có ${metrics.floodedTileCount} phân khu đang bị ngập nước (Độ phủ cống ngầm: ${metrics.drainageCoverage}%), làm giảm hiệu suất kinh tế.`
    );
    recommendations.push({
      id: 'rec_install_drainage',
      priority: 'high',
      title: 'Lắp Đặt Cống Ngầm Thoát Nước Chống Ngập',
      analysis:
        'Chỉ tốn 15 Triệu VNĐ/ô (1 ngày thi công) để bảo vệ các phân khu thương mại khỏi thiệt hại mùa mưa bão & triều cường.',
      actionLabel: 'Chọn Ống Thoát Nước [V]',
      actionType: 'select_tool',
      toolId: 'sub_drainage',
    });
  }

  if (recommendations.length < 2) {
    diagnostics.push(
      `Chỉ số năng lực cạnh tranh PCI đạt ${Math.round(
        metrics.pci
      )}/100, tốc độ lưu thông giao thông đạt ${Math.round(
        metrics.trafficSpeedIndex
      )}%.`
    );
    if (policies.citFdi > 10 && isPolicyUnlockedAtLevel('citFdi', cityLevel)) {
      recommendations.push({
        id: 'rec_optimize_fdi_tax',
        priority: 'opportunity',
        title: 'Ưu Đãi Thuế CIT Khu Công Nghệ Cao FDI (10%)',
        analysis:
          'Giảm nhẹ thuế CIT khối FDI xuống 10% sẽ đẩy mạnh điểm PCI và thu hút thêm dòng vốn đầu tư chất lượng cao.',
        actionLabel: 'Đặt Thuế FDI = 10%',
        actionType: 'adjust_policy',
        policyKey: 'citFdi',
        policyValue: 10,
      });
    } else if (isToolUnlockedAtLevel('ind_fdi', cityLevel)) {
      recommendations.push({
        id: 'rec_expand_fdi_zone',
        priority: 'opportunity',
        title: 'Mở Rộng Tổ Hợp Công Nghệ Cao FDI / TT Thương Mại',
        analysis:
          'Ngân sách đang vững vàng, thích hợp đầu tư công trình quy mô lớn để bứt phá doanh thu thuế CIT tháng tới.',
        actionLabel: 'Chọn Tổ Hợp FDI [F]',
        actionType: 'select_tool',
        toolId: 'ind_fdi',
      });
    } else {
      const unlockedGrowthTool = isToolUnlockedAtLevel('ind_factory', cityLevel)
        ? 'ind_factory'
        : isToolUnlockedAtLevel('ind_food', cityLevel)
        ? 'ind_food'
        : 'com_market';
      recommendations.push({
        id: 'rec_expand_unlocked_growth',
        priority: 'opportunity',
        title:
          unlockedGrowthTool === 'ind_factory'
            ? 'Mở Rộng Nhà Máy Sản Xuất Tăng Thuế CIT'
            : unlockedGrowthTool === 'ind_food'
            ? 'Xây Xưởng Chế Biến Thực Phẩm Liên Kết Nông Trại'
            : 'Mở Rộng Chợ & Nông-Thủy Sản Tăng Tích Lũy Ngân Sách',
        analysis:
          'Tăng cường sản xuất & thương mại phù hợp cấp độ đô thị hiện tại để đẩy dân số lên mốc thăng cấp tiếp theo.',
        actionLabel:
          unlockedGrowthTool === 'ind_factory'
            ? 'Chọn Nhà Máy SX [8]'
            : unlockedGrowthTool === 'ind_food'
            ? 'Chọn Xưởng Thực Phẩm'
            : 'Chọn Chợ Truyền Thống [7]',
        actionType: 'select_tool',
        toolId: unlockedGrowthTool,
      });
    }
  }

  const gatedRecommendations = recommendations
    .slice(0, 3)
    .map((rec) => applyLevelGateToRecommendation(rec, cityLevel));

  const headline =
    healthGrade === 'Crisis'
      ? 'Báo Động Khủng Hoảng: Cần Cứu Trợ An Sinh & Ngân Sách Ngay!'
      : healthGrade === 'A'
      ? 'Tài Chính Thịnh Vượng: Thặng Dư Tốt & Tăng Trưởng Bền Vững'
      : healthGrade === 'D'
      ? 'Cảnh Báo Thâm Hụt: Cần Bổ Sung Nguồn Thu Thuế CIT & Cắt Giảm Lỗ'
      : 'Phân Tích Quyết Toán: Cần Cân Đối Nhân Sự & Mở Rộng Nguồn Thu';

  return {
    month: reportMonth,
    year: reportYear,
    seasonLabel,
    healthGrade,
    headline,
    financialSummary,
    topTaxContributor,
    heaviestUpkeepEntity,
    diagnostics: diagnostics.slice(0, 5),
    problemBuildings,
    recommendations: gatedRecommendations,
  };
}

// ============================================================================
// DEV MODE: CÔNG CỤ TÙY CHỈNH PHÁT TRIỂN (TRUY CẬP ẨN TRONG HƯỚNG DẪN CHƠI)
// ============================================================================

export function reconcileDevModeState(state: CityGameState): CityGameState {
  if (!state.devMode?.enabled) return state;

  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextCityLevel =
    state.devMode.pinnedCityLevel ?? state.cityLevel ?? 1;
  const nextMetrics = applyDevModeToMetrics(state.metrics, state.devMode);
  const interRegionTradeUnlocked =
    Boolean(state.interRegionTradeUnlocked) ||
    nextCityLevel >= INTER_REGION_TRADE_REQUIRED_LEVEL ||
    state.unlockedRegions.length > 1;

  let nextState: CityGameState = {
    ...state,
    cityLevel: nextCityLevel,
    interRegionTradeUnlocked,
    metrics: nextMetrics,
  };

  if (evaluateCityCrisisStatus(nextState).shouldClearCrisis) {
    nextState = reconcileCityCrisisState(nextState);
  }
  nextState.alerts = computeRegionAlerts(nextState);
  nextState.advisors = generateCityAdvisorBriefing(nextState);
  nextState.regions = {
    ...(nextState.regions ?? {}),
    [regKey]: buildRegionStateFromCityState(nextState, regKey),
  };
  return nextState;
}

function recomputeStateWithDevMode(
  state: CityGameState,
  banner?: string
): CityGameState {
  const regKey = `${state.activeRegion.rx},${state.activeRegion.rz}`;
  const nextRegionGrids = {
    ...(state.regionGrids ?? {}),
    [regKey]: state.grid,
  };
  const rawMetrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    undefined,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );
  const nextMetrics = aggregateUnlockedRegionsMetrics(
    nextRegionGrids,
    state.unlockedRegions ?? [regKey],
    regKey,
    rawMetrics,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed,
    state.difficulty,
    state.tradeRoutes ?? [],
    state.regions,
    state.month,
    state.year,
    state.cityLevel ?? 1,
    state.devMode
  );

  const obEval = evaluateOnboardingProgress(
    state.grid,
    nextMetrics.population,
    state.cityLevel ?? 1,
    state.completedQuests ?? []
  );

  const nextState: CityGameState = {
    ...state,
    bestPci: Math.max(state.bestPci, nextMetrics.pci),
    regionGrids: nextRegionGrids,
    metrics: nextMetrics,
    onboardingStep: obEval.onboardingStep,
    onboardingCompleted: obEval.onboardingCompleted,
    completedQuests: obEval.completedQuests,
    lastEventBanner: banner ?? state.lastEventBanner,
  };
  return reconcileDevModeState(nextState);
}

export function updateDevModeConfig(
  state: CityGameState,
  patch: Partial<DevModeConfig>
): CityGameState {
  const prevDev: DevModeConfig = state.devMode ?? {
    enabled: false,
    forceFullWelfare: false,
    forceFullUtilities: false,
    pinnedCityLevel: null,
  };
  const nextDev: DevModeConfig = {
    ...prevDev,
    ...patch,
    enabled: patch.enabled ?? true,
  };

  if (!nextDev.enabled) {
    const disabledState: CityGameState = {
      ...state,
      devMode: {
        ...nextDev,
        enabled: false,
        forceFullWelfare: false,
        forceFullUtilities: false,
        pinnedCityLevel: null,
      },
      lastEventBanner: '🛠️ Đã tắt Dev Mode — chỉ số trở lại tính toán mô phỏng chuẩn.',
    };
    const regKey = `${disabledState.activeRegion.rx},${disabledState.activeRegion.rz}`;
    const nextRegionGrids = {
      ...(disabledState.regionGrids ?? {}),
      [regKey]: disabledState.grid,
    };
    const rawMetrics = calculateMacroEconomy(
      disabledState.grid,
      disabledState.policies,
      disabledState.season,
      disabledState.activeConcertMonths,
      disabledState.treasury,
      disabledState.crisisMonthsElapsed,
      disabledState.difficulty,
      undefined,
      disabledState.month,
      disabledState.year,
      disabledState.cityLevel ?? 1,
      disabledState.devMode
    );
    const cleanMetrics = aggregateUnlockedRegionsMetrics(
      nextRegionGrids,
      disabledState.unlockedRegions ?? [regKey],
      regKey,
      rawMetrics,
      disabledState.policies,
      disabledState.season,
      disabledState.activeConcertMonths,
      disabledState.treasury,
      disabledState.crisisMonthsElapsed,
      disabledState.difficulty,
      disabledState.tradeRoutes ?? [],
      disabledState.regions,
      disabledState.month,
      disabledState.year,
      disabledState.cityLevel ?? 1,
      disabledState.devMode
    );
    const finalState: CityGameState = {
      ...disabledState,
      regionGrids: nextRegionGrids,
      metrics: cleanMetrics,
    };
    finalState.alerts = computeRegionAlerts(finalState);
    finalState.advisors = generateCityAdvisorBriefing(finalState);
    finalState.regions = {
      ...(finalState.regions ?? {}),
      [regKey]: buildRegionStateFromCityState(finalState, regKey),
    };
    return finalState;
  }

  const activeLabels: string[] = [];
  if (nextDev.forceFullWelfare) activeLabels.push('100% An sinh');
  if (nextDev.forceFullUtilities) activeLabels.push('100% Điện/Nước');
  const banner =
    activeLabels.length > 0
      ? `🛠️ Dev Mode: Đã kích hoạt ${activeLabels.join(' & ')}!`
      : '🛠️ Dev Mode đã sẵn sàng.';

  return recomputeStateWithDevMode(
    {
      ...state,
      devMode: nextDev,
    },
    banner
  );
}

export function applyDevAddTreasury(
  state: CityGameState,
  amountBillion = 5000
): CityGameState {
  const delta = Number(amountBillion);
  if (!Number.isFinite(delta) || delta === 0) return state;

  const nextTreasury = Number((state.treasury + delta).toFixed(4));
  const prevDev: DevModeConfig = state.devMode ?? {
    enabled: true,
    forceFullWelfare: false,
    forceFullUtilities: false,
    pinnedCityLevel: null,
  };
  const nextDev: DevModeConfig = {
    ...prevDev,
    enabled: true,
  };

  const entry: LedgerEntry = {
    id: `DEV-CASH-Y${state.year}-M${state.month}-D${state.day}-${Date.now().toString(36).slice(-4)}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: `🛠️ Dev Mode: Bơm ngân sách ${delta >= 0 ? '+' : ''}${formatVnd(delta, true)}`,
    totalRevenue: delta > 0 ? delta : 0,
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
    netIncome: delta,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 0,
    entityBreakdown: [],
  };
  GlobalLedger.push(entry);

  return recomputeStateWithDevMode(
    {
      ...state,
      devMode: nextDev,
      treasury: nextTreasury,
      sharedTreasury: nextTreasury,
      globalLedger: [...state.globalLedger, entry],
    },
    `🛠️ Dev Mode: Đã cộng ${delta >= 0 ? '+' : ''}${formatVnd(delta, true)} vào ngân sách (Tổng: ${formatVnd(nextTreasury, true)}).`
  );
}

export function applyDevSetCityLevel(
  state: CityGameState,
  targetLevel: CityLevel
): CityGameState {
  const clampedLevel = Math.max(1, Math.min(5, Math.round(targetLevel))) as CityLevel;
  const naturalLevel = computeCityLevel(
    state.metrics.population,
    state.treasury,
    1
  );
  const prevDev: DevModeConfig = state.devMode ?? {
    enabled: true,
    forceFullWelfare: false,
    forceFullUtilities: false,
    pinnedCityLevel: null,
  };
  const nextDev: DevModeConfig = {
    ...prevDev,
    enabled: true,
    pinnedCityLevel: clampedLevel < naturalLevel ? clampedLevel : null,
  };
  const spec = CITY_LEVEL_SPECS[clampedLevel];
  const interRegionTradeUnlocked =
    Boolean(state.interRegionTradeUnlocked) ||
    clampedLevel >= INTER_REGION_TRADE_REQUIRED_LEVEL ||
    state.unlockedRegions.length > 1;

  return recomputeStateWithDevMode(
    {
      ...state,
      devMode: nextDev,
      cityLevel: clampedLevel,
      interRegionTradeUnlocked,
    },
    `🛠️ Dev Mode: Đã chuyển Đô Thị sang Level ${clampedLevel} (${spec.title})!`
  );
}

export function applyDevFullBoost(state: CityGameState): CityGameState {
  const nextTreasury = Number((state.treasury + 5000).toFixed(4));
  const prevDev: DevModeConfig = state.devMode ?? {
    enabled: true,
    forceFullWelfare: true,
    forceFullUtilities: true,
    pinnedCityLevel: null,
  };
  const nextDev: DevModeConfig = {
    ...prevDev,
    enabled: true,
    forceFullWelfare: true,
    forceFullUtilities: true,
    pinnedCityLevel: null,
  };

  const entry: LedgerEntry = {
    id: `DEV-BOOST-Y${state.year}-M${state.month}-D${state.day}-${Date.now().toString(36).slice(-4)}`,
    day: state.day,
    month: state.month,
    year: state.year,
    season: state.season,
    entryType: 'daily_build',
    summary: '🛠️ Dev Mode Full Boost: Level 5 · +5.000 Tỷ · 100% An sinh & Điện/Nước',
    totalRevenue: 5000,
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
    netIncome: 5000,
    treasuryAfter: nextTreasury,
    roadAndDrainageTileCount: 0,
    activeEntityCount: 0,
    entityBreakdown: [],
  };
  GlobalLedger.push(entry);

  return recomputeStateWithDevMode(
    {
      ...state,
      devMode: nextDev,
      cityLevel: 5,
      interRegionTradeUnlocked: true,
      treasury: nextTreasury,
      sharedTreasury: nextTreasury,
      globalLedger: [...state.globalLedger, entry],
    },
    '🛠️ Dev Mode Full Boost: Đã nâng City Level 5, +5.000 Tỷ VNĐ, ghim 100% An sinh & 100% Điện/Nước!'
  );
}

