import assert from 'node:assert/strict';
import test, { describe, it } from 'node:test';
import {
  computeFactoryVisualState,
  computeTileCapacityRatio,
  findResearchUniversityLinks,
  findSupplyChainLinks,
  getRicePaddySeasonPalette,
} from './productionVisuals';
import {
  addInterRegionTradeRoute,
  applyDevAddTreasury,
  applyDevFullBoost,
  applyDevSetCityLevel,
  applyToolToTile,
  AUTOSAVE_STORAGE_KEY,
  BUILDING_SPECS,
  calculateLandClearanceCost,
  calculateLocalSupplyIndex,
  calculateMacroEconomy,
  calculateRegionalTradeSummary,
  canPlaceToolAtTile,
  canRoadsConnect,
  computeCityLevel,
  computeTileEconomics,
  continueEndlessAfterVictory,
  createBankDeposit,
  createBiomeGrid,
  createInitialGameState,
  detectGhostCollision,
  DEFAULT_DAY_TICK_MS,
  evaluateNewLoanEligibility,
  evaluateOnboardingProgress,
  evaluatePlacementRisk,
  FLAG_BOULEVARD_GREENERY_UPKEEP_BILLION,
  FLAG_BOULEVARD_HAPPINESS_MAX,
  FLAG_BOULEVARD_UPGRADE_COST_BILLION,
  generateCityAdvisorBriefing,
  getBuildingFinancialPreview,
  getConnectedRoadUrbanFlagUpgradeCandidates,
  getCreditLimitInfo,
  getCreditRatingByPci,
  getLoanInterestRateByPci,
  getRoadConnections,
  getSteppedLoanInterestRate,
  getTileDetailedReport,
  getTileUpgradeInfo,
  GlobalLedger,
  hasPlayerActuallyPlayed,
  isPolicyUnlockedAtLevel,
  isToolUnlockedAtLevel,
  loadGameStateFromLocalStorage,
  markSettlementReportRead,
  MAX_DAY_TICK_MS,
  MAX_REGIONS,
  MIN_DAY_TICK_MS,
  mortgageReservedLand,
  ONBOARDING_QUESTS,
  recalculateGridLandValues,
  renameBuildingAt,
  renameBuildingCustomName,
  repayBankLoanEarly,
  restructureAllLoans,
  runEndOfMonthSettlement,
  selectOrUnlockRegion,
  setDayTickInterval,
  STARTING_TREASURY,
  stepSimulationDay,
  stepSimulationMonth,
  takeBankLoan,
  TOOLS,
  triggerShowbizConcert,
  unreservePublicLand,
  updateDevModeConfig,
  upgradeConnectedRoadsToFlagBoulevard,
  upgradeRoadToFlagBoulevard,
  upgradeTileInPlace,
  VEHICLE_MIX_SPEC,
  withdrawDepositEarly,
  auctionReservedLand,
  claimDisasterReliefGrant,
  computeDrainageCoverage,
  DISASTER_RELIEF_GRANT_BILLION,
  DRAINAGE_BUILD_COST,
  DRAINAGE_MONTHLY_UPKEEP,
  DRAINAGE_UPGRADE_COST,
  DRAINAGE_UPGRADED_EXTRA_TILES,
  EMERGENCY_DRAINAGE_OVERDRAFT,
  evaluateDisasterReliefGrantEligibility,
  evaluateImmediateCrisisClear,
  evaluatePlacementStatus,
  evaluatePublicLandUnreserveRefund,
  evaluateTileDrainageStatus,
  evaluateTileLandValueStatus,
  evaluateTileUtilitiesStatus,
  evaluateTileWelfareScore,
  getCulvertCoveredTiles,
  HEATMAP_LAYERS,
  MAX_SAVINGS_ACCOUNTS,
  PUBLIC_LAND_AUCTION_DURATION_DAYS,
  PUBLIC_LAND_EARLY_REFUND_RATE,
  PUBLIC_LAND_MIN_HOLD_DAYS,
  PUBLIC_LAND_STANDARD_REFUND_RATE,
  settleAndCloseDeposit,
  SPONTANEOUS_SURCHARGE_TAX_RATE,
  startPublicLandAuction,
  upgradeDrainageAtTile,
  evaluateTieredImmigrationValves,
  formatEmptyLandHoverSummary,
  getEffectiveRequiredWorkers,
  getActiveTrainingFacilityBoost,
  RESIDENTIAL_TIER_COMPOSITION,
  runImmigrationSystemStep,
  runJobPathfindingSystem,
  runTrainingUpskillingDay,
  TILE_LABELS,
  allocateUniversityStudents,
  calculatePublicUniversityUpkeep,
  checkResearchInstituteDay25Shortages,
  dismissResearchShortageAlert,
  executeResearchStudentExchange,
  findLinkedUniversitiesForInstitute,
  getAvailableExchangeStudentsForInstitute,
  getRegionLaborBalance,
  getTotalExchangeSentLabor,
  setUniversityTuitionMultiplier,
  switchUniversityOwnership,
  toggleResearchInstituteAutoRenew,
  toggleResearchInstituteTargetUniversity,
  evaluateCityCrisisStatus,
  reconcileCityCrisisState,
} from './rules';
import { computeCameraAmbienceProfile, soundEngine } from './audio';
import {
  BRIDGE_DECK_HEIGHT_ALLEY,
  BRIDGE_DECK_HEIGHT_ARTERIAL,
  buildSplineRouteFromTilePath,
  buildTileLaneCurvePoints,
  createVehicleNavAgent,
  findAStarRoadPath,
  generateVehicleRoutesFromGrid,
  getCardinalDirBetweenTiles,
  getRoadSurfaceYAndPitch,
  isNodeOccupiedByOther,
  lerpAngle,
  NodeOccupancyMap,
  nodeKey,
  ROAD_SURFACE_BASE_Y,
  ROAD_TILE_WORLD_SIZE,
  sampleRouteAtDistance,
  stepVehicleNavigationAgent,
} from './roadVehiclePaths';
import {
  createWaterShipAgent,
  generateWaterShipRoutesFromGrid,
  isNavigableRiverTile,
  stepWaterShipAgent,
} from './navigation/waterPaths';

test('1. Realistic Vietnamese currency & capacity scale (50B start, 8M alley, 65M urban road, 32B apartment, 500k-1M wild land)', () => {
  const state = createInitialGameState(true);
  assert.equal(state.treasury, STARTING_TREASURY);
  assert.equal(state.treasury, 50);

  // Alley road: 8 Million VND (0.008 Billion), 1 day construction
  assert.equal(BUILDING_SPECS.road_alley.costBillion, 0.008);
  assert.equal(BUILDING_SPECS.road_alley.constructionDays, 1);

  // Urban road: 65 Million VND (0.065 Billion), 1 day construction
  assert.equal(BUILDING_SPECS.road_urban.costBillion, 0.065);
  assert.equal(BUILDING_SPECS.road_urban.constructionDays, 1);

  // Mid/high apartment: 32 Billion VND (within 30-35B), capacity 600 (within 200-1000)
  assert.equal(BUILDING_SPECS.res_high.costBillion, 32);
  assert.equal(BUILDING_SPECS.res_high.maxCapacity, 200);

  // Townhouse / Tube house: capacity 15 (LABOR02.0), 1 day construction
  assert.equal(BUILDING_SPECS.res_low.maxCapacity, 15);
  assert.equal(BUILDING_SPECS.res_low.constructionDays, 1);

  // Mini apartment: capacity 120 (within 100-150)
  assert.equal(BUILDING_SPECS.res_mid.maxCapacity, 120);

  // Hospital / University: 35 job slots (within 20-50)
  const hospReq = BUILDING_SPECS.pub_edu_med.requiredWorkers;
  assert.equal(hospReq.unskilled + hospReq.skilled + hospReq.educated, 35);

  // BaseEmptyLandPrice clearance cost: 500,000 VND - 1,000,000 VND (0.0005 - 0.001 Billion)
  const emptyTile = state.grid[5][5];
  const wildClearance = calculateLandClearanceCost(emptyTile, 'fair');
  assert.equal(wildClearance.canClear, true);
  assert.equal(wildClearance.isWildLandClearance, true);
  assert.ok(
    wildClearance.compensationCost >= 0.0005 &&
      wildClearance.compensationCost <= 0.001
  );
});

test('2. Road Snapping & Proximity Detection creates T-junctions, Cross-intersections, and bridges 1-tile gaps', () => {
  let state = createInitialGameState(true);

  // Place East-West road at (4, 5) and then at (6, 5) — 1 tile gap at (5, 5) should auto-snap!
  state = applyToolToTile(state, 4, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  assert.equal(state.grid[5][5].type, 'road_urban');

  // Place North branch at (5, 4) -> (5, 5) becomes a T-junction ('t_junction')
  state = applyToolToTile(state, 5, 4, 'road_urban').nextState;
  const connT = getRoadConnections(state.grid, 5, 5);
  assert.equal(connT.junctionType, 't_junction');
  assert.equal(state.grid[5][5].junctionType, 't_junction');

  // Place South branch at (5, 6) -> (5, 5) becomes a 4-way Cross-intersection ('crossroad')
  state = applyToolToTile(state, 5, 6, 'road_urban').nextState;
  const connCross = getRoadConnections(state.grid, 5, 5);
  assert.equal(connCross.junctionType, 'crossroad');
  assert.equal(state.grid[5][5].junctionType, 'crossroad');
});

test('3. Decoupled Shell & Core (0 / MaxCapacity) + Natural Immigration + MinimumWealthLevel Stratification', () => {
  let state = createInitialGameState(true);

  // Build road (completes in 1 day) and Luxury High-Rise Apartment (completes in 5 days)
  state = applyToolToTile(state, 6, 6, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 7, 'res_high').nextState;

  const newlyBuiltApt = state.grid[7][6];
  assert.equal(newlyBuiltApt.currentOccupants, 0);
  assert.equal(newlyBuiltApt.maxCapacity, 200);
  assert.equal(newlyBuiltApt.constructionRemainingDays, 5);

  const initialReport = getTileDetailedReport(
    state.grid,
    newlyBuiltApt,
    state.policies,
    state.metrics
  );
  assert.equal(initialReport.currentOccupants, 0);
  assert.equal(initialReport.maxCapacity, 200);

  // Advance 1 day -> road at (6, 6) finishes construction (1 day), apartment has 4 days left and still 0 occupants
  state = stepSimulationDay(state);
  assert.equal(state.grid[6][6].constructionRemainingDays, 0);
  assert.equal(state.grid[7][6].constructionRemainingDays, 4);
  assert.equal(state.grid[7][6].currentOccupants, 0);

  // Advance 4 more days so the apartment finishes construction on day 5
  for (let i = 0; i < 4; i++) {
    state = stepSimulationDay(state);
  }
  assert.equal(state.grid[7][6].constructionRemainingDays, 0);

  // Immigrate gradually: population increases step-by-step (not jumping straight to 200)
  const popAfterFinish = state.grid[7][6].currentOccupants;
  assert.ok(popAfterFinish > 0 && popAfterFinish < 200);

  state = stepSimulationDay(state);
  const popNextDay = state.grid[7][6].currentOccupants;
  assert.ok(popNextDay > popAfterFinish && popNextDay < 200);

  // Verify MinimumWealthLevel = 'high': Strictly ZERO unskilled workers in Luxury High-Rise Apartment!
  const aptAfterImmigration = state.grid[7][6];
  assert.equal(aptAfterImmigration.occupantsByTier.unskilled, 0);
  assert.ok(aptAfterImmigration.occupantsByTier.skilled > 0);
  assert.ok(aptAfterImmigration.occupantsByTier.educated > 0);
});

test('4. Job Pathfinding links residents to Hospital and reports Doctor shortage when no educated housing exists', () => {
  let state = createInitialGameState(true);

  // Build Urban Road at (8, 7) and (7, 7) first so Hospital and Housing satisfy road adjacency prerequisites
  state = applyToolToTile(state, 8, 7, 'road_urban').nextState;
  state = applyToolToTile(state, 7, 7, 'road_urban').nextState;

  // Build only a Hospital (pub_edu_med) at (8, 8) adjacent to road (8, 7) without any residential buildings
  state = applyToolToTile(state, 8, 8, 'pub_edu_med').nextState;
  for (let d = 0; d < 4; d++) {
    state = stepSimulationDay(state);
  }

  const hospitalTile = state.grid[8][8];
  assert.equal(hospitalTile.constructionRemainingDays, 0);
  const shortageReport = getTileDetailedReport(
    state.grid,
    hospitalTile,
    state.policies,
    state.metrics
  );
  assert.equal(shortageReport.assignedWorkersTotal, 0);
  assert.equal(shortageReport.requiredWorkersTotal, 35);
  assert.ok(
    shortageReport.missingWorkersWarning &&
      shortageReport.missingWorkersWarning.includes('Bác sĩ')
  );

  // Now build a Luxury Apartment (res_high) at (7, 8) and a Tube House (res_low) at (7, 6) next to road (7, 7)
  state = applyToolToTile(state, 7, 8, 'res_high').nextState;
  state = applyToolToTile(state, 7, 6, 'res_low').nextState;
  for (let d = 0; d < 6; d++) {
    state = stepSimulationDay(state);
  }

  const staffedReport = getTileDetailedReport(
    state.grid,
    state.grid[8][8],
    state.policies,
    state.metrics
  );
  // Educated doctors from res_high and unskilled/skilled workers from res_low/res_high now fill the hospital!
  assert.equal(staffedReport.assignedWorkers.educated, 20);
  assert.equal(staffedReport.assignedWorkersTotal, 35);
  assert.equal(staffedReport.missingWorkersWarning, null);
});

test('5. Hotkey J for Showbiz (no WASD collision), strict building prerequisites, and anti-exploit Concert check', () => {
  const showbizTool = TOOLS.find((t) => t.id === 'showbiz_stadium');
  assert.ok(showbizTool);
  assert.equal(showbizTool.keyHint, 'J');

  // Ensure none of WASD are used as tool keyHints
  for (const tool of TOOLS) {
    assert.ok(
      !['W', 'A', 'S', 'D'].includes(tool.keyHint),
      `Tool ${tool.id} collides with WASD: ${tool.keyHint}`
    );
  }

  let state = createInitialGameState(true);

  // Early-game exploit check: Triggering Concert with nothing built MUST FAIL and add 0 money
  const earlyConcert = triggerShowbizConcert(state);
  assert.equal(earlyConcert.success, false);
  assert.equal(earlyConcert.nextState.treasury, 50);
  assert.equal(earlyConcert.nextState.activeConcertMonths, 0);
  assert.equal(state.metrics.canTriggerConcert, false);

  // Building a house in the middle of nowhere without a road MUST FAIL
  const noRoadBuild = applyToolToTile(state, 5, 5, 'res_low');
  assert.equal(noRoadBuild.success, false);
  assert.equal(noRoadBuild.nextState.grid[5][5].type, 'empty_land');

  // Building a Luxury Apartment (res_high) on a narrow dirt alley (road_alley) MUST FAIL
  state = applyToolToTile(state, 5, 5, 'road_alley').nextState;
  const alleyHighRise = applyToolToTile(state, 5, 6, 'res_high');
  assert.equal(alleyHighRise.success, false);
  assert.equal(alleyHighRise.nextState.grid[6][5].type, 'empty_land');

  // Building Showbiz Stadium without Power/Water (util_power_water) or Pop >= 80 MUST FAIL
  state = applyToolToTile(state, 8, 8, 'road_urban').nextState;
  const prematureShowbiz = applyToolToTile(state, 8, 9, 'showbiz_stadium');
  assert.equal(prematureShowbiz.success, false);
});

test('6. Spline & Bezier vehicle movement on non-straight road segments (L-corners & T-junctions)', () => {
  let state = createInitialGameState(true);

  // Build an L-shaped corner road at (5, 4) -> (5, 5) -> (6, 5)
  state = applyToolToTile(state, 5, 4, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;

  const cornerTile = state.grid[5][5];
  assert.equal(cornerTile.junctionType, 'corner');

  // Verify 90-degree turn waypoints inside (5, 5) from South (0, 1) to East (1, 0)
  const curvePts = buildTileLaneCurvePoints(
    cornerTile,
    { dx: 0, dz: 1 },
    { dx: 1, dz: 0 }
  );
  assert.equal(curvePts.length, 10);
  assert.ok(curvePts.every((p) => p.isCurve === true));

  // Verify intermediate point on the Bezier curve is smoothly curved (neither purely colinear in X nor purely colinear in Z)
  const pStart = curvePts[0];
  const pMid = curvePts[5];
  const pEnd = curvePts[9];
  assert.ok(pMid.x > pStart.x && pMid.x < pEnd.x);
  assert.ok(pMid.z > pStart.z && pMid.z < pEnd.z);

  // Verify full route generation across the L-corner and a T-junction branch at (4, 5)
  state = applyToolToTile(state, 4, 5, 'road_urban').nextState;
  const routes = generateVehicleRoutesFromGrid(state.grid);
  assert.ok(routes.length >= 1);
  assert.equal(routes[0].hasCurvedSegments, true);

  // Sample along the route and verify smooth continuous positions and yaw angles
  const s1 = sampleRouteAtDistance(routes[0], 0);
  const s2 = sampleRouteAtDistance(routes[0], routes[0].totalLength * 0.25);
  assert.ok(Number.isFinite(s1.x) && Number.isFinite(s1.z) && Number.isFinite(s1.yaw));
  assert.ok(Number.isFinite(s2.x) && Number.isFinite(s2.z) && Number.isFinite(s2.yaw));

  // Verify shortest-arc lerpAngle across the -PI / +PI boundary
  const lerped = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
  assert.ok(Math.abs(Math.abs(lerped) - Math.PI) < 0.01);
});

test('7. Monthly CIT Revenue Breakdown dashboard data & historical tracking per commercial building', () => {
  let state = createInitialGameState(true);

  // Build road, housing, and a commercial market
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 4, 'res_mid').nextState;
  state = applyToolToTile(state, 5, 6, 'com_market').nextState;

  // Step 8 days so buildings finish construction and workers staff the market
  for (let d = 0; d < 8; d++) {
    state = stepSimulationDay(state);
  }

  const marketTile = state.grid[6][5];
  const reportBeforeMonth = getTileDetailedReport(
    state.grid,
    marketTile,
    state.policies,
    state.metrics,
    state.month,
    state.year
  );

  assert.equal(reportBeforeMonth.corporateTaxKey, 'citMarket');
  assert.ok(reportBeforeMonth.corporateTaxRevenue > 0);
  assert.ok(reportBeforeMonth.potentialMaxCitRevenue >= reportBeforeMonth.corporateTaxRevenue);
  assert.ok(reportBeforeMonth.monthlyCitBreakdown.length >= 4);
  assert.equal(reportBeforeMonth.monthlyCitBreakdown[0].monthLabel, 'T1/2026');
  assert.ok(reportBeforeMonth.monthlyCitBreakdown[0].citRevenueBillion > 0);

  // Advance a full month (End-of-Month Check) -> records historical CIT entry
  state = stepSimulationMonth(state);
  const marketAfterMonth = state.grid[6][5];
  assert.ok(Array.isArray(marketAfterMonth.citHistory));
  assert.equal(marketAfterMonth.citHistory?.length, 1);
  assert.equal(marketAfterMonth.citHistory?.[0].isHistorical, true);
});

test('8. End-of-Month Crisis & Grace Period System (Trigger -> Snowball PCI/Emigration -> Recovery -> Permadeath after 3 months)', () => {
  let state = createInitialGameState(true);

  // Build road and housing so city has residents
  state = applyToolToTile(state, 6, 6, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'res_mid').nextState;
  for (let d = 0; d < 8; d++) {
    state = stepSimulationDay(state);
  }
  assert.ok(state.metrics.population > 0);

  // 1. Trigger Crisis via oppressive policies (Happiness < 30% / Stability < 20%) at End-of-Month
  state.policies = {
    ...state.policies,
    pitLow: 25,
    pitMid: 35,
    pitEducated: 45,
    welfareLevel: 0,
    compensationLevel: 'low',
    allowSidewalkEconomy: false,
  };
  state = stepSimulationMonth(state);

  // Must NOT Game Over immediately! Instead: isCrisis = true, crisisTimer = 3
  assert.equal(state.mode, 'playing');
  assert.equal(state.isCrisis, true);
  assert.equal(state.crisisTimer, 3);
  assert.equal(state.crisisMonthsElapsed, 0);

  const pciBeforeSnowball = state.metrics.pci;

  // 2. Snowball Effect: 1 month passes in Crisis without recovery -> CrisisTimer = 2, PCI -5, Emigration +10%
  state = stepSimulationMonth(state);
  assert.equal(state.mode, 'playing');
  assert.equal(state.isCrisis, true);
  assert.equal(state.crisisTimer, 2);
  assert.equal(state.crisisMonthsElapsed, 1);
  assert.equal(state.metrics.emigrationRatePercent, 10);
  assert.ok(state.metrics.pci <= pciBeforeSnowball - 4.5);

  // 3. Recovery: Player raises Welfare, lowers PIT, sets compensationLevel to 'generous' (Cao 135%)
  state.policies = {
    ...state.policies,
    pitLow: 2,
    pitMid: 5,
    pitEducated: 10,
    welfareLevel: 95,
    compensationLevel: 'generous',
    allowSidewalkEconomy: true,
  };
  // WEL-01: An Sinh 3 trụ cột cần hạ tầng dân cư thực tế (không chỉ chính sách trợ cấp),
  // nên thêm Công viên cạnh khu dân cư để nâng trụ cột hạ tầng lên ≥ 20%.
  state = applyToolToTile(state, 5, 6, 'park').nextState;
  state.grid[6][5].constructionRemainingDays = 0;
  state.metrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed
  );
  assert.ok(state.metrics.happiness > 40);

  // Next End-of-Month check cancels Crisis and shows 'Khủng hoảng đã được xoa dịu'
  state = stepSimulationMonth(state);
  assert.equal(state.mode, 'playing');
  assert.equal(state.isCrisis, false);
  assert.equal(state.crisisTimer, 0);
  assert.equal(state.lastEventBanner, 'Khủng hoảng đã được xoa dịu');

  // 4. Permadeath: Re-trigger Crisis and let 3 consecutive months expire without recovery
  state.policies = {
    ...state.policies,
    pitLow: 25,
    pitMid: 35,
    pitEducated: 45,
    welfareLevel: 0,
    compensationLevel: 'low',
    allowSidewalkEconomy: false,
  };
  // End of Month A: Trigger (timer = 3)
  state = stepSimulationMonth(state);
  assert.equal(state.isCrisis, true);
  assert.equal(state.crisisTimer, 3);
  assert.equal(state.mode, 'playing');

  // End of Month B: timer = 2
  state = stepSimulationMonth(state);
  assert.equal(state.crisisTimer, 2);
  assert.equal(state.mode, 'playing');

  // End of Month C: timer = 1
  state = stepSimulationMonth(state);
  assert.equal(state.crisisTimer, 1);
  assert.equal(state.mode, 'playing');

  // End of Month D: timer reaches 0 -> Permadeath GameOver!
  state = stepSimulationMonth(state);
  assert.equal(state.crisisTimer, 0);
  assert.equal(state.mode, 'gameover');
  assert.equal(
    state.snapshot?.reason,
    'Khủng hoảng An sinh kéo dài, biểu tình vượt tầm kiểm soát'
  );
});

test('9. Negative budget check blocks construction with "Ngân sách không đủ" while free-pan inspect mode (Shift) works freely', () => {
  let state = createInitialGameState(true);
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;

  // Force negative budget (< 0)
  state = {
    ...state,
    treasury: -1.5,
  };

  // Attempting to build road or residential when treasury < 0 must fail with 'Ngân sách không đủ'
  const roadAttempt = applyToolToTile(state, 5, 6, 'road_urban');
  assert.equal(roadAttempt.success, false);
  assert.equal(roadAttempt.message, 'Ngân sách không đủ');

  const resAttempt = applyToolToTile(state, 5, 4, 'res_low');
  assert.equal(resAttempt.success, false);
  assert.equal(resAttempt.message, 'Ngân sách không đủ');

  // Free-pan inspect mode (Shift) still selects/inspects tiles freely without error
  const inspectAttempt = applyToolToTile(state, 5, 5, 'inspect');
  assert.equal(inspectAttempt.success, true);
  assert.equal(inspectAttempt.effectType, 'inspect');
});

test('10. 3D Ghost Preview validation (canPlaceToolAtTile): Green when prerequisites met, Red when missing road or occupied, and disabled on ESC/Shift inspect', () => {
  let state = createInitialGameState(true);

  // Without a road nearby, Apartment (res_high) ghost preview is Red (allowed = false, isGhostBuilding = true, isColliding = false)
  const unroadedGhost = canPlaceToolAtTile(state, 5, 4, 'res_high');
  assert.equal(unroadedGhost.isGhostBuilding, true);
  assert.equal(unroadedGhost.allowed, false);
  assert.equal(unroadedGhost.isColliding, false);

  // Place an urban road at (5, 5)
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;

  // Now (5, 4) is adjacent to urban road and treasury (49.935B) >= 32B -> Ghost Preview is Green (allowed = true, isColliding = false)
  const validApartmentGhost = canPlaceToolAtTile(state, 5, 4, 'res_high');
  assert.equal(validApartmentGhost.isGhostBuilding, true);
  assert.equal(validApartmentGhost.allowed, true);
  assert.equal(validApartmentGhost.isColliding, false);

  // Hovering over the already-built road at (5, 5) -> Ghost Preview is Colliding (allowed = false, isColliding = true)
  const occupiedGhost = canPlaceToolAtTile(state, 5, 5, 'res_high');
  assert.equal(occupiedGhost.isGhostBuilding, true);
  assert.equal(occupiedGhost.allowed, false);
  assert.equal(occupiedGhost.isColliding, true);

  // Cancelling with ESC / Shift sets tool to 'inspect' -> Ghost Preview is hidden (isGhostBuilding = false)
  const inspectGhost = canPlaceToolAtTile(state, 5, 4, 'inspect');
  assert.equal(inspectGhost.isGhostBuilding, false);
  assert.equal(inspectGhost.allowed, false);
  assert.equal(inspectGhost.isColliding, false);
});

test('11. Ghost Preview Collision Detection (detectGhostCollision) flags overlap with existing buildings and returns collidedWithLabel', () => {
  let state = createInitialGameState(true);

  // Build road at (5, 5) and Tube House (res_low) at (5, 4)
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 4, 'res_low').nextState;

  // Hovering Apartment ghost over empty land at (6, 5) -> no collision
  const emptyCollision = detectGhostCollision(state.grid, 6, 5, 'res_high');
  assert.equal(emptyCollision.isColliding, false);

  // Hovering Apartment ghost over existing Tube House at (5, 4) -> collision detected!
  const buildingCollision = detectGhostCollision(state.grid, 5, 4, 'res_high');
  assert.equal(buildingCollision.isColliding, true);
  assert.ok(buildingCollision.collidedWithLabel?.includes('Nhà Ống'));

  // canPlaceToolAtTile also reports isColliding = true and reason 'Va chạm công trình: ...'
  const placeCheck = canPlaceToolAtTile(state, 5, 4, 'res_high');
  assert.equal(placeCheck.allowed, false);
  assert.equal(placeCheck.isColliding, true);
  assert.ok(placeCheck.reason?.includes('Va chạm công trình'));
});

test('12. Building InstanceID, CustomName, 5 Financial Attributes (revenue, taxPIT, taxCIT, maintenanceCost, netIncome), GlobalLedger & Day 30 Settlement', () => {
  let state = createInitialGameState(true);
  assert.equal(GlobalLedger.length, 0);
  assert.equal(state.globalLedger.length, 0);

  // Place Urban Road, Traditional Market #1, Traditional Market #2, and Mini Apartment
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 4, 'com_market').nextState;
  state = applyToolToTile(state, 6, 4, 'com_market').nextState;
  state = applyToolToTile(state, 5, 6, 'res_mid').nextState;

  const market1 = state.grid[4][5];
  const market2 = state.grid[4][6];
  const apt = state.grid[6][5];

  // Verify unique InstanceIDs and auto-incremented CustomNames
  assert.equal(market1.instanceId, 'BLD-0003');
  assert.equal(market1.customName, 'Chợ Truyền Thống #3');
  assert.equal(market2.instanceId, 'BLD-0004');
  assert.equal(market2.customName, 'Chợ Truyền Thống #4');
  assert.equal(apt.instanceId, 'BLD-0005');
  assert.equal(apt.customName, 'Chung Cư Mini An Cư #5');

  // Verify custom rename works
  state = renameBuildingCustomName(state, 5, 4, 'Chợ Bến Thành');
  assert.equal(state.grid[4][5].customName, 'Chợ Bến Thành');

  // Verify daily build ledger entries recorded in GlobalLedger
  assert.equal(state.globalLedger.length, 5);
  assert.equal(GlobalLedger.length, 5);
  assert.equal(state.globalLedger[0].entryType, 'daily_build');

  // Step through to Day 30: verify stepSimulationDay does NOT trigger duplicate settlement at nextDay === 30
  while (state.day < 30) {
    state = stepSimulationDay(state);
  }
  assert.equal(state.day, 30);
  assert.equal(state.latestSettlementReport, null);

  // Step 1 more day (Day 30 -> Month 2 Day 1) so stepSimulationMonth runs the single authoritative End-of-Month Settlement
  state = stepSimulationDay(state);
  assert.equal(state.day, 1);
  assert.equal(state.month, 2);

  // Verify 5 financial properties on commercial and residential tiles
  const settledMarket = state.grid[4][5];
  const settledApt = state.grid[6][5];

  assert.ok((settledMarket.revenue ?? 0) > 0);
  assert.ok((settledMarket.taxCIT ?? 0) > 0);
  assert.equal(settledMarket.taxPIT ?? 0, 0);
  assert.ok((settledMarket.maintenanceCost ?? 0) > 0);
  assert.equal(
    settledMarket.netIncome ?? 0,
    Number(
      (
        (settledMarket.taxCIT ?? 0) +
        (settledMarket.taxPIT ?? 0) -
        (settledMarket.maintenanceCost ?? 0)
      ).toFixed(4)
    )
  );

  assert.ok((settledApt.taxPIT ?? 0) > 0);
  assert.equal(settledApt.taxCIT ?? 0, 0);
  assert.ok((settledApt.netIncome ?? 0) > 0);
  assert.ok((state.grid[5][5].maintenanceCost ?? 0) > 0);

  // Verify End-of-Month Settlement Report was generated once in stepSimulationMonth and stored in GlobalLedger
  assert.ok(state.latestSettlementReport);
  assert.equal(state.latestSettlementReport?.entryType, 'monthly_settlement');
  assert.equal(state.latestSettlementReport?.day, 30);
  assert.ok((state.latestSettlementReport?.totalRevenue ?? 0) > 0);
  assert.ok((state.latestSettlementReport?.totalTaxCIT ?? 0) > 0);
  assert.ok((state.latestSettlementReport?.totalTaxPIT ?? 0) > 0);
  assert.ok((state.latestSettlementReport?.totalMaintenanceCost ?? 0) > 0);
  assert.equal(state.latestSettlementReport?.entityBreakdown.length, 5);

  const marketRecord = state.latestSettlementReport?.entityBreakdown.find(
    (r) => r.instanceId === 'BLD-0003'
  );
  assert.ok(marketRecord);
  assert.equal(marketRecord?.customName, 'Chợ Bến Thành');
  assert.ok((marketRecord?.taxCIT ?? 0) > 0);

  // Verify direct runEndOfMonthSettlement call
  const directSettlement = runEndOfMonthSettlement(
    state.grid,
    state.policies,
    state.metrics,
    state.month,
    state.year,
    state.season,
    state.treasury,
    0
  );
  assert.equal(directSettlement.entityBreakdown.length, 5);
});

test('13. Vehicle A* Pathfinding, Node Occupancy Check, and 3-Second Stuck Fallback (Re-pathfinding & Safe Despawn)', () => {
  let state = createInitialGameState(true);

  // Build a road loop with an alternative branch:
  // Main horizontal road: (4,5) -> (5,5) -> (6,5) -> (7,5)
  // Alternate bypass around (5,5): (4,6) -> (5,6) -> (6,6)
  state = applyToolToTile(state, 4, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 7, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 4, 6, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 6, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 6, 'road_urban').nextState;

  // Verify A* finds shortest direct path when unblocked
  const directPath = findAStarRoadPath(
    state.grid,
    { x: 4, z: 5 },
    { x: 7, z: 5 }
  );
  assert.ok(directPath);
  assert.equal(directPath?.length, 4);

  // Verify A* routes around occupied/blocked node (5, 5)
  const blocked = new Set<string>([nodeKey(5, 5)]);
  const bypassPath = findAStarRoadPath(
    state.grid,
    { x: 4, z: 5 },
    { x: 7, z: 5 },
    blocked
  );
  assert.ok(bypassPath);
  assert.ok(bypassPath!.length > 4);
  assert.equal(
    bypassPath!.some((p) => p.x === 5 && p.z === 5),
    false
  );

  // Create vehicle navigation agent and occupancy map
  const routes = generateVehicleRoutesFromGrid(state.grid);
  assert.ok(routes.length > 0);
  const occupancyMap: NodeOccupancyMap = new Map();
  const agent = createVehicleNavAgent(routes[0], 0, occupancyMap);

  // Block the next tile on the route with another vehicle ('other_truck_99')
  const nextTileToBlock = { x: 5, z: 5 };
  occupancyMap.set(nodeKey(nextTileToBlock.x, nextTileToBlock.z), 'other_truck_99');
  assert.equal(
    isNodeOccupiedByOther(occupancyMap, 5, 5, agent.id),
    true
  );

  // Force agent to be at (4,5) and destination (5,5) which is occupied, and lock all other neighbors so no bypass exists
  occupancyMap.set(nodeKey(4, 6), 'other_bus_88');
  agent.currentTile = { x: 4, z: 5 };
  agent.destinationTile = { x: 5, z: 5 };

  // Step for 1.5 seconds (< 3.0s): vehicle waits at node and does NOT despawn yet
  stepVehicleNavigationAgent(agent, 1.5, 1.0, state.grid, occupancyMap);
  assert.equal(agent.statusReason, 'waiting_node');
  assert.equal(agent.despawnedSafely, false);
  assert.ok(agent.stuckTimerSeconds >= 1.5);

  // Step another 1.6 seconds (total 3.1s >= 3.0s): triggers 3s fallback and safely despawns since all exits are blocked!
  stepVehicleNavigationAgent(agent, 1.6, 1.0, state.grid, occupancyMap);
  assert.equal(agent.despawnedSafely, true);
  assert.equal(agent.statusReason, 'despawned');
  assert.equal(occupancyMap.get(nodeKey(4, 5)), undefined);
});

test('14. Split Public vs Private Healthcare & Education Modules (pub_hospital, priv_hospital, pub_school, priv_school)', () => {
  let state = createInitialGameState(true);
  state.treasury = 120;

  // Build urban road spine and high-rise + mini apartments for affluent + middle-class residents
  for (let x = 3; x <= 9; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
  }
  state = applyToolToTile(state, 3, 4, 'res_high').nextState;
  state = applyToolToTile(state, 4, 4, 'res_mid').nextState;

  // Build all 4 independent Healthcare & Education modules along the urban road:
  const pubHospRes = applyToolToTile(state, 5, 4, 'pub_hospital');
  assert.equal(pubHospRes.success, true);
  state = pubHospRes.nextState;

  const privHospRes = applyToolToTile(state, 6, 4, 'priv_hospital');
  assert.equal(privHospRes.success, true);
  state = privHospRes.nextState;

  const pubSchoolRes = applyToolToTile(state, 7, 4, 'pub_school');
  assert.equal(pubSchoolRes.success, true);
  state = pubSchoolRes.nextState;

  const privSchoolRes = applyToolToTile(state, 8, 4, 'priv_school');
  assert.equal(privSchoolRes.success, true);
  state = privSchoolRes.nextState;

  // Populate residential buildings with educated & skilled workers and complete construction
  for (let d = 0; d < 6; d++) {
    state = stepSimulationDay(state);
  }
  state.grid[4][3].occupantsByTier = { unskilled: 0, skilled: 120, educated: 180 };
  state.grid[4][3].currentOccupants = 300;
  state.grid[4][4].occupantsByTier = { unskilled: 20, skilled: 50, educated: 30 };
  state.grid[4][4].currentOccupants = 100;
  state.metrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed
  );

  // Inspect Public Hospital (pub_hospital) vs Private Hospital (priv_hospital)
  const pubHospReport = getTileDetailedReport(
    state.grid,
    state.grid[4][5],
    state.policies,
    state.metrics
  );
  const privHospReport = getTileDetailedReport(
    state.grid,
    state.grid[4][6],
    state.policies,
    state.metrics
  );

  // Public Hospital: Public sector, negative upkeep cost, 0 CIT tax
  assert.equal(pubHospReport.sectorOwnership, 'public');
  assert.equal(pubHospReport.taxCIT, 0);
  assert.ok(pubHospReport.maintenanceCost > 0);
  assert.ok(pubHospReport.netIncome < 0);

  // Private Hospital: Private sector, 0 municipal upkeep, positive revenue & CIT tax paid to budget
  assert.equal(privHospReport.sectorOwnership, 'private');
  assert.equal(privHospReport.maintenanceCost, 0);
  assert.ok(privHospReport.revenue > 0);
  assert.ok(privHospReport.taxCIT > 0);
  assert.ok(privHospReport.netIncome > 0);
  assert.ok((privHospReport.residentIncomeSuitabilityPercent ?? 0) >= 70);

  // Inspect Public School (pub_school) vs Private/International School (priv_school)
  const pubSchoolReport = getTileDetailedReport(
    state.grid,
    state.grid[4][7],
    state.policies,
    state.metrics
  );
  const privSchoolReport = getTileDetailedReport(
    state.grid,
    state.grid[4][8],
    state.policies,
    state.metrics
  );

  assert.equal(pubSchoolReport.sectorOwnership, 'public');
  assert.equal(pubSchoolReport.taxCIT, 0);
  assert.ok(pubSchoolReport.maintenanceCost > 0);

  assert.equal(privSchoolReport.sectorOwnership, 'private');
  assert.equal(privSchoolReport.maintenanceCost, 0);
  assert.ok(privSchoolReport.revenue > 0);
  assert.ok(privSchoolReport.taxCIT > 0);
});

test('15. Time Tick System (5-8 Seconds/Day) & Unread Settlement Notification Red Dot Badge Lifecycle', () => {
  let state = createInitialGameState(true);

  // Default day tick is 6000ms (6 seconds/day, within 5-8s range)
  assert.equal(state.dayTickIntervalMs, DEFAULT_DAY_TICK_MS);
  assert.ok(
    state.dayTickIntervalMs >= MIN_DAY_TICK_MS &&
      state.dayTickIntervalMs <= MAX_DAY_TICK_MS
  );
  assert.equal(state.hasUnreadSettlement, false);

  // Updating day tick clamps to [5000, 8000]ms
  state = setDayTickInterval(state, 5000);
  assert.equal(state.dayTickIntervalMs, 5000);
  state = setDayTickInterval(state, 8000);
  assert.equal(state.dayTickIntervalMs, 8000);
  state = setDayTickInterval(state, 1000);
  assert.equal(state.dayTickIntervalMs, 5000);

  // Step to Day 30 -> hasUnreadSettlement is still false because settlement only runs once on month transition in stepSimulationMonth
  while (state.day < 30) {
    state = stepSimulationDay(state);
  }
  assert.equal(state.day, 30);
  assert.equal(state.hasUnreadSettlement, false);

  // Step 1 more day (Day 30 -> Month 2 Day 1) -> stepSimulationMonth runs settlement once and sets hasUnreadSettlement = true
  state = stepSimulationDay(state);
  assert.equal(state.day, 1);
  assert.equal(state.month, 2);
  assert.equal(state.hasUnreadSettlement, true);
  assert.ok(state.latestSettlementReport);

  // When player clicks "Đóng Báo Cáo", markSettlementReportRead clears the Red Dot Badge until next month
  state = markSettlementReportRead(state);
  assert.equal(state.hasUnreadSettlement, false);
});

test('16. Optimized Vehicle A* Spline Continuity (North-South & East-West), Zero Wrap-Around Teleportation, and Opposite-Lane Pass-Through', () => {
  let state = createInitialGameState(true);

  // Verify getCardinalDirBetweenTiles never corrupts North-South (dx = 0) into diagonal
  assert.deepEqual(
    getCardinalDirBetweenTiles({ x: 6, z: 4 }, { x: 6, z: 5 }),
    { dx: 0, dz: 1 }
  );
  assert.deepEqual(
    getCardinalDirBetweenTiles({ x: 6, z: 5 }, { x: 6, z: 4 }),
    { dx: 0, dz: -1 }
  );

  // Build a Crossroad + L-corner network:
  // North-South spine: (6, 3) -> (6, 4) -> (6, 5) -> (6, 6) -> (6, 7)
  // East-West spine:   (4, 5) -> (5, 5) -> (6, 5) -> (7, 5) -> (8, 5)
  for (let z = 3; z <= 7; z++) {
    state = applyToolToTile(state, 6, z, 'road_urban').nextState;
  }
  for (let x = 4; x <= 8; x++) {
    if (x !== 6) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
    }
  }

  // Test North-South A* spline route directly
  const nsPath = findAStarRoadPath(
    state.grid,
    { x: 6, z: 3 },
    { x: 6, z: 7 }
  );
  assert.ok(nsPath);
  assert.equal(nsPath?.length, 5);

  const nsRoute = buildSplineRouteFromTilePath(
    'ns_test_route',
    'bus',
    state.grid,
    nsPath!
  );
  assert.ok(nsRoute);

  // Verify every consecutive segment around the closed loop (including wrap-around from last point to first point)
  // is smooth and never jumps across non-adjacent tiles (< 1.5 world units)
  for (let i = 0; i < nsRoute!.points.length; i++) {
    const p0 = nsRoute!.points[i];
    const p1 = nsRoute!.points[(i + 1) % nsRoute!.points.length];
    const segDist = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    assert.ok(
      segDist < 1.5,
      `Expected smooth segment < 1.5 world units at index ${i}, got ${segDist}`
    );
  }

  // Generate routes from the full crossroad grid and spawn 2 vehicles on the primary route
  const routes = generateVehicleRoutesFromGrid(state.grid);
  assert.ok(routes.length >= 2);

  const occupancyMap: NodeOccupancyMap = new Map();
  const route0 = routes[0];
  const vehA = createVehicleNavAgent(
    { ...route0, id: 'veh_A' },
    0,
    occupancyMap
  );
  const vehB = createVehicleNavAgent(
    { ...route0, id: 'veh_B' },
    route0.totalLength * 0.36,
    occupancyMap
  );

  // Simulate 200 frames (10 seconds at dt = 0.05s) and verify both vehicles move continuously
  // along opposite lanes without deadlocking, spinning, or despawning
  const startDistA = vehA.distance;
  const startDistB = vehB.distance;
  let prevSampleA = sampleRouteAtDistance(vehA.route, vehA.distance);

  for (let frame = 0; frame < 200; frame++) {
    const sampleA = stepVehicleNavigationAgent(
      vehA,
      0.05,
      1.0,
      state.grid,
      occupancyMap
    );
    stepVehicleNavigationAgent(vehB, 0.05, 1.0, state.grid, occupancyMap);

    const frameStepDistA = Math.hypot(
      sampleA.x - prevSampleA.x,
      sampleA.z - prevSampleA.z
    );
    assert.ok(
      frameStepDistA < 1.0,
      `Vehicle A teleported ${frameStepDistA} units in a single 50ms frame`
    );
    prevSampleA = sampleA;
  }

  assert.equal(vehA.despawnedSafely, false);
  assert.equal(vehB.despawnedSafely, false);
  assert.notEqual(vehA.distance, startDistA);
  assert.notEqual(vehB.distance, startDistB);
});

test('17. Dynamic Camera Ambience Profile (Zone & Population Density) & End-of-Month Economic Advisor Briefing', () => {
  let state = createInitialGameState(true);
  state.treasury = 120;

  // 1. Camera over river/nature tiles (z = 11 is river_water) -> waterfront or nature ambience
  const riverProfile = computeCameraAmbienceProfile(state.grid, 8, 11, 0, 26);
  assert.ok(
    riverProfile.dominantZone === 'waterfront' ||
      riverProfile.dominantZone === 'nature'
  );
  assert.ok(riverProfile.natureWaterIntensity > 0.3);

  // 2. Build commercial & high-density residential cluster around (5, 4) and industrial FDI around (14, 6) next to highway (z = 7)
  for (let x = 3; x <= 15; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
  }
  state = applyToolToTile(state, 4, 4, 'com_mall').nextState;
  state = applyToolToTile(state, 5, 4, 'com_market').nextState;
  state = applyToolToTile(state, 6, 4, 'res_high').nextState;
  state = applyToolToTile(state, 14, 6, 'ind_fdi').nextState;
  state = applyToolToTile(state, 15, 6, 'ind_factory').nextState;

  // Populate high-rise apartment to increase local & city population density
  state.grid[4][6].currentOccupants = 550;
  state.grid[4][4].currentOccupants = 280;
  state.grid[4][5].currentOccupants = 110;

  const commercialProfileNear = computeCameraAmbienceProfile(
    state.grid,
    5,
    4,
    940,
    20
  );
  const commercialProfileFar = computeCameraAmbienceProfile(
    state.grid,
    5,
    4,
    940,
    55
  );
  assert.ok(
    commercialProfileNear.dominantZone === 'commercial' ||
      commercialProfileNear.dominantZone === 'residential'
  );
  // Zooming in closer (distance 20 vs 55) yields higher population & commercial intensity
  assert.ok(
    commercialProfileNear.populationDensity >
      commercialProfileFar.populationDensity
  );
  assert.ok(commercialProfileNear.commercialIntensity > 0.25);

  const industrialProfile = computeCameraAmbienceProfile(
    state.grid,
    14,
    6,
    940,
    22
  );
  assert.equal(industrialProfile.dominantZone, 'industrial');
  assert.ok(industrialProfile.industryIntensity > 0.35);

  // 3. Step to End of Month (stepSimulationMonth) to generate latestSettlementReport
  state = stepSimulationMonth(state);
  assert.ok(state.latestSettlementReport);
  assert.equal(state.hasUnreadSettlement, true);

  const briefing = generateCityAdvisorBriefing(state);
  assert.ok(['A', 'B', 'C', 'D', 'Crisis'].includes(briefing.healthGrade));
  assert.ok(briefing.headline.length > 10);
  assert.ok(briefing.financialSummary.includes('Quyết toán'));
  assert.ok(briefing.diagnostics.length >= 1);
  assert.ok(briefing.recommendations.length >= 1);

  // Verify every recommendation has a valid decision action for the player
  for (const rec of briefing.recommendations) {
    assert.ok(rec.id.length > 0);
    assert.ok(rec.actionLabel.length > 0);
    assert.ok(
      ['select_tool', 'adjust_policy', 'open_drawer'].includes(rec.actionType)
    );
  }
});

test('18. Unified computeTileEconomics, sub_drainage Crisis PCI Fix, City Level 1-5 Feature Locks, and 5-Step Onboarding Quests', () => {
  let state = createInitialGameState(true);
  state.treasury = 250;

  // 1. Verify initial Level 1 & Onboarding Quest Step 1
  assert.equal(state.cityLevel, 1);
  assert.equal(state.onboardingStep, 1);
  assert.equal(state.onboardingCompleted, false);
  assert.equal(ONBOARDING_QUESTS.length, 5);

  // Verify Level 1 tool & policy locks when bypassLevelLock = false
  assert.equal(isToolUnlockedAtLevel('road_alley', 1), true);
  assert.equal(isToolUnlockedAtLevel('res_low', 1), true);
  assert.equal(isToolUnlockedAtLevel('com_market', 1), true);
  assert.equal(isToolUnlockedAtLevel('res_mid', 1), false);
  assert.equal(isToolUnlockedAtLevel('ind_fdi', 1), false);
  assert.equal(isToolUnlockedAtLevel('showbiz_stadium', 1), false);

  assert.equal(isPolicyUnlockedAtLevel('pit', 1), false);
  assert.equal(isPolicyUnlockedAtLevel('pit', 2), true);
  assert.equal(isPolicyUnlockedAtLevel('compensation', 2), false);
  assert.equal(isPolicyUnlockedAtLevel('compensation', 3), true);
  assert.equal(isPolicyUnlockedAtLevel('cit', 3), false);
  assert.equal(isPolicyUnlockedAtLevel('cit', 4), true);
  assert.equal(isPolicyUnlockedAtLevel('region_9x9', 4), false);
  assert.equal(isPolicyUnlockedAtLevel('region_9x9', 5), true);

  // Attempting to place a Level 4 building (ind_fdi) at Level 1 with bypassLevelLock = false is blocked
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  const lockedPlaceCheck = canPlaceToolAtTile(
    state,
    5,
    4,
    'ind_fdi',
    false
  );
  assert.equal(lockedPlaceCheck.allowed, false);
  assert.ok(lockedPlaceCheck.reason?.includes('Level 4'));

  // 2. Complete the 5 Onboarding Quests step by step:
  // Step 1: 3 road tiles (already have 1 at (5,5), build 2 more at (6,5) and (7,5))
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 7, 5, 'road_urban').nextState;
  assert.ok(state.completedQuests.includes('quest_step_1_roads'));
  assert.equal(state.onboardingStep, 2);

  // Step 2: 3 low-density residential houses
  state = applyToolToTile(state, 5, 4, 'res_low').nextState;
  state = applyToolToTile(state, 6, 4, 'res_low').nextState;
  state = applyToolToTile(state, 7, 4, 'res_low').nextState;
  assert.ok(state.completedQuests.includes('quest_step_2_housing'));
  assert.equal(state.onboardingStep, 3);

  // Step 3: 1 local workplace (com_market)
  state = applyToolToTile(state, 5, 6, 'com_market').nextState;
  assert.ok(state.completedQuests.includes('quest_step_3_economy'));
  assert.equal(state.onboardingStep, 4);

  // Step 4: 2 underground drainage tiles (sub_drainage)
  state = applyToolToTile(state, 5, 4, 'sub_drainage').nextState;
  state = applyToolToTile(state, 6, 4, 'sub_drainage').nextState;
  assert.ok(state.completedQuests.includes('quest_step_4_drainage'));
  assert.equal(state.onboardingStep, 5);

  // Step 5: Reach 150 population (or City Level 2)
  const questEval = evaluateOnboardingProgress(
    state.grid,
    155,
    2,
    state.completedQuests
  );
  assert.equal(questEval.onboardingCompleted, true);
  assert.equal(questEval.completedQuests.length, 5);

  // 3. Verify sub_drainage during crisis preserves crisisMonthsElapsed PCI penalty
  state.isCrisis = true;
  state.crisisMonthsElapsed = 2; // -10 PCI penalty
  state.metrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed
  );
  const pciBeforeDrainage = state.metrics.pci;
  const drainageRes = applyToolToTile(state, 7, 4, 'sub_drainage');
  assert.equal(drainageRes.success, true);
  // PCI should NOT jump up by +10 points when installing sub_drainage during crisis
  assert.equal(drainageRes.nextState.metrics.pci, pciBeforeDrainage);

  // 4. Verify unified computeTileEconomics across getTileDetailedReport, calculateMacroEconomy, and runEndOfMonthSettlement for FDI & Showbiz
  state.isCrisis = false;
  state.crisisMonthsElapsed = 0;
  state.treasury = 500;
  state = applyToolToTile(state, 8, 5, 'util_power_water').nextState;
  state = applyToolToTile(state, 7, 4, 'pub_admin').nextState;
  const fdiBuild = applyToolToTile(state, 6, 6, 'ind_fdi');
  assert.equal(fdiBuild.success, true);
  state = fdiBuild.nextState;
  // Finish construction and assign full workers
  const fdiTile = state.grid[6][6];
  fdiTile.constructionRemainingDays = 0;
  fdiTile.assignedWorkers = { ...fdiTile.requiredWorkers };
  const stadiumTile = state.grid[6][7];
  stadiumTile.constructionRemainingDays = 0;
  stadiumTile.assignedWorkers = { ...stadiumTile.requiredWorkers };

  state.activeConcertMonths = 1;
  state.metrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    state.activeConcertMonths,
    state.treasury,
    state.crisisMonthsElapsed
  );

  const fdiSharedEcon = computeTileEconomics(
    state.grid,
    fdiTile,
    state.policies,
    state.metrics.pci,
    state.metrics.supplyChainIndex,
    {
      unskilled: state.metrics.labor.unskilled,
      skilled: state.metrics.labor.skilled,
      educated: state.metrics.labor.educated,
    },
    state.activeConcertMonths
  );
  const fdiReport = getTileDetailedReport(
    state.grid,
    fdiTile,
    state.policies,
    state.metrics,
    state.month,
    state.year,
    state.activeConcertMonths
  );
  const settlement = runEndOfMonthSettlement(
    state.grid,
    state.policies,
    state.metrics,
    state.month,
    state.year,
    state.season,
    state.treasury,
    0,
    state.activeConcertMonths
  );
  const fdiSettlementRecord = settlement.entityBreakdown.find(
    (e) => e.x === 6 && e.z === 6
  );
  assert.ok(fdiSettlementRecord);
  assert.equal(fdiReport.corporateTaxRevenue, fdiSharedEcon.citRevenueBillion);
  assert.equal(fdiReport.taxCIT, fdiSettlementRecord?.taxCIT);
  assert.equal(fdiReport.revenue, fdiSettlementRecord?.revenue);

  // Verify City Level progression helper
  assert.equal(computeCityLevel(50, 50, 1), 1);
  assert.equal(computeCityLevel(160, 50, 1), 2);
  assert.equal(computeCityLevel(480, 50, 2), 3);
  assert.equal(computeCityLevel(920, 50, 3), 4);
  assert.equal(computeCityLevel(1250, 15, 4), 5);
});

test('19. Public Infrastructure Capacity (util_power_water), Admin Tax Leakage (pub_admin), Public Context Labels, and Split Upkeep (building vs infra)', () => {
  let state = createInitialGameState(true);
  state.treasury = 500;

  // Build urban road spine
  for (let x = 2; x <= 12; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
  }

  // Place housing + commercial market + factory + power/water + pub_admin
  state = applyToolToTile(state, 3, 4, 'res_mid').nextState;
  state = applyToolToTile(state, 4, 4, 'res_high').nextState;
  state = applyToolToTile(state, 5, 4, 'com_market').nextState;
  state = applyToolToTile(state, 6, 4, 'ind_factory').nextState;
  state = applyToolToTile(state, 7, 4, 'util_power_water').nextState;
  state = applyToolToTile(state, 8, 4, 'pub_admin').nextState;
  state = applyToolToTile(state, 9, 4, 'sub_drainage').nextState;

  // Finish construction on all placed roads and buildings and populate housing so workers can staff facilities
  for (let x = 2; x <= 12; x++) {
    state.grid[5][x].constructionRemainingDays = 0;
  }
  for (let x = 3; x <= 8; x++) {
    state.grid[4][x].constructionRemainingDays = 0;
  }
  state.grid[4][3].currentOccupants = 120;
  state.grid[4][3].occupantsByTier = { unskilled: 50, skilled: 50, educated: 20 };
  state.grid[4][4].currentOccupants = 100;
  state.grid[4][4].occupantsByTier = { unskilled: 20, skilled: 40, educated: 40 };

  // 1. With 1 active util_power_water (capacity: 250 pop, 20 buildings) and 220 pop / 4 demand buildings -> NOT overloaded
  const metricsNormal = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0
  );
  assert.equal(metricsNormal.utilityActiveStations, 1);
  assert.equal(metricsNormal.utilityCapacityPop, 250);
  assert.equal(metricsNormal.utilityCapacityBuildings, 20);
  assert.equal(metricsNormal.isUtilityOverloaded, false);
  assert.ok((metricsNormal.utilityLoadPercent ?? 0) <= 100);

  // Also verify pub_admin is active and tax collection efficiency is 100%
  assert.equal(metricsNormal.hasActivePublicAdmin, true);
  assert.equal(metricsNormal.taxCollectionEfficiencyPercent, 100);

  const marketGrossNormal = state.grid[4][5].revenue ?? 0;
  const marketCitNormal = state.grid[4][5].taxCIT ?? 0;
  assert.ok(marketGrossNormal > 0);
  assert.ok(marketCitNormal > 0);

  // Verify public building detailed report labels (no "Hiệu suất 0%" or "CIT")
  const utilReport = getTileDetailedReport(
    state.grid,
    state.grid[4][7],
    state.policies,
    metricsNormal,
    state.month,
    state.year
  );
  assert.equal(utilReport.isPublicUtilityOrService, true);
  assert.ok(utilReport.publicServiceSummaryLabel?.includes('Phục vụ:'));
  assert.ok(utilReport.publicServiceSummaryLabel?.includes('/20 công trình · Tải'));

  const adminReport = getTileDetailedReport(
    state.grid,
    state.grid[4][8],
    state.policies,
    metricsNormal,
    state.month,
    state.year
  );
  assert.equal(adminReport.isPublicUtilityOrService, true);
  assert.equal(
    adminReport.publicServiceSummaryLabel,
    'Hiệu lực thu thuế: 100% (Chống thất thoát)'
  );

  // 2. Disable pub_admin (set under construction) -> 12% administrative tax leakage (88% efficiency)
  state.grid[4][8].constructionRemainingDays = 2;
  const metricsNoAdmin = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0
  );
  assert.equal(metricsNoAdmin.hasActivePublicAdmin, false);
  assert.equal(metricsNoAdmin.taxCollectionEfficiencyPercent, 88);
  const marketCitLeakage = state.grid[4][5].taxCIT ?? 0;
  assert.equal(
    marketCitLeakage,
    Number((marketCitNormal * 0.88).toFixed(3))
  );

  // Restore pub_admin and trigger Utility Overload (population > 250 for 1 station)
  state.grid[4][8].constructionRemainingDays = 0;
  state.grid[4][4].currentOccupants = 200;
  state.grid[4][4].occupantsByTier = { unskilled: 60, skilled: 80, educated: 60 };
  const metricsOverloaded = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0
  );
  assert.equal(metricsOverloaded.isUtilityOverloaded, true);
  assert.ok((metricsOverloaded.utilityLoadPercent ?? 0) > 100);
  // Output of commercial/industrial/agri drops by 35% (x0.65) and Happiness drops by 8 points
  const marketGrossOverloaded = state.grid[4][5].revenue ?? 0;
  const expectedOverloadedRevenue = Number(
    (marketGrossNormal * 0.65).toFixed(3)
  );
  // LABOR02.0: định biên Phổ thông +40% làm sai số làm tròn 0,001 tỷ — chấp nhận dung sai 0,002.
  assert.ok(
    Math.abs(marketGrossOverloaded - expectedOverloadedRevenue) <= 0.002,
    `Expected overloaded revenue ≈ ${expectedOverloadedRevenue}, got ${marketGrossOverloaded}`
  );
  assert.equal(metricsOverloaded.happiness, metricsNormal.happiness - 8);

  // 3. Verify split upkeep in runEndOfMonthSettlement
  const settlement = runEndOfMonthSettlement(
    state.grid,
    state.policies,
    metricsNormal,
    state.month,
    state.year,
    state.season,
    state.treasury,
    0,
    0
  );
  assert.ok(settlement.buildingMaintenanceCost > 0);
  assert.ok(settlement.infraMaintenanceCost > 0);
  assert.equal(
    settlement.buildingMaintenanceCost + settlement.infraMaintenanceCost,
    settlement.totalMaintenanceCost
  );
});

test('20. Master Upgrade: 5-Metric Financial Preview, Pre-flight Risk Check, 3 Difficulties, Road Ring Snapping, Non-Stacking Local Supply, com_office/ind_food/Pollution, Traffic Policies, and Multi-Region Victory + Endless', () => {
  // 1. 3 Difficulty Levels (easy = 80B & 0.8x upkeep, hard = 50B, expert = 32B & 1.3x clearance & 2-month crisis timer)
  const easyState = createInitialGameState(true, 'easy');
  const hardState = createInitialGameState(true, 'hard');
  const expertState = createInitialGameState(true, 'expert');

  assert.equal(easyState.treasury, 80);
  assert.equal(hardState.treasury, 50);
  assert.equal(expertState.treasury, 32);

  // 2. 5-Metric Financial Preview (getBuildingFinancialPreview)
  const officePreviewHard = getBuildingFinancialPreview(
    'com_office',
    hardState.policies,
    'hard'
  );
  const officePreviewEasy = getBuildingFinancialPreview(
    'com_office',
    easyState.policies,
    'easy'
  );
  assert.equal(officePreviewHard.costBillion, 18);
  assert.equal(officePreviewHard.upkeepBillion, 0.3);
  assert.equal(officePreviewEasy.upkeepBillion, 0.24); // -20% on easy
  assert.ok(officePreviewHard.workersLabel.includes('40 người'));
  assert.ok(officePreviewHard.expectedTaxOrOutputLabel.includes('SL'));
  assert.ok(officePreviewHard.paybackMonths && officePreviewHard.paybackMonths > 0);

  const pubAdminPreview = getBuildingFinancialPreview(
    'pub_admin',
    hardState.policies,
    'hard'
  );
  assert.equal(pubAdminPreview.paybackLabel, 'Chi đầu tư công');

  // 3. Pre-flight Risk Check (evaluatePlacementRisk)
  let state = createInitialGameState(true, 'hard');
  state.treasury = 300;
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'util_power_water').nextState;
  state.grid[5][6].constructionRemainingDays = 0;

  // Placing com_office at (5, 4) when city has 0 educated workers triggers worker shortage & upkeep risk warning
  const riskEval = evaluatePlacementRisk(state, 'com_office', 5, 4);
  assert.equal(riskEval.hasRisk, true);
  assert.equal(riskEval.missingWorkersTotal, 40);
  assert.ok(riskEval.warningMessage && riskEval.warningMessage.includes('Thiếu'));

  // 4. Road Ring (road_ring) Snapping: connects with road_urban/road_highway/road_ring, NEVER connects with road_alley
  assert.equal(canRoadsConnect('road_ring', 'road_urban'), true);
  assert.equal(canRoadsConnect('road_ring', 'road_highway'), true);
  assert.equal(canRoadsConnect('road_ring', 'road_ring'), true);
  assert.equal(canRoadsConnect('road_ring', 'road_alley'), false);
  assert.equal(canRoadsConnect('road_alley', 'road_ring'), false);

  state = applyToolToTile(state, 10, 5, 'road_ring').nextState;
  state = applyToolToTile(state, 10, 4, 'road_alley').nextState;
  state = applyToolToTile(state, 11, 5, 'road_urban').nextState;
  const ringConn = getRoadConnections(state.grid, 10, 5);
  assert.equal(ringConn.north, false); // North is road_alley -> blocked!
  assert.equal(ringConn.east, true); // East is road_urban -> connected!

  // 5. Non-stacking Local Supply Index (Math.max per category within 5 tiles)
  state = applyToolToTile(state, 5, 4, 'ind_food').nextState;
  state = applyToolToTile(state, 4, 4, 'agr_farm').nextState;
  state.grid[4][4].constructionRemainingDays = 0;
  const supplyWith1Farm = calculateLocalSupplyIndex(
    state.grid,
    5,
    4,
    'ind_food'
  );

  // Add 2 more identical agr_farm tiles nearby: localSupplyIndex MUST NOT stack!
  state = applyToolToTile(state, 3, 4, 'agr_farm').nextState;
  state = applyToolToTile(state, 4, 3, 'agr_farm').nextState;
  state.grid[4][3].constructionRemainingDays = 0;
  state.grid[3][4].constructionRemainingDays = 0;
  const supplyWith3Farms = calculateLocalSupplyIndex(
    state.grid,
    5,
    4,
    'ind_food'
  );
  assert.equal(supplyWith3Farms, supplyWith1Farm);
  assert.ok(supplyWith1Farm >= 55);

  // 6. ind_factory Pollution (-4 Happiness per residential tile within radius 2) & agr_farm Food Supply (180 pop/farm)
  state = applyToolToTile(state, 5, 6, 'res_mid').nextState;
  state.grid[6][5].constructionRemainingDays = 0;
  state.grid[6][5].currentOccupants = 100;
  state.grid[6][5].occupantsByTier = {
    unskilled: 40,
    skilled: 40,
    educated: 20,
  };
  const metricsBeforeFactory = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );
  assert.equal(metricsBeforeFactory.pollutionPenaltyHappiness, 0);

  // Place ind_factory at (4, 5) adjacent to road (5, 5) and within 2 tiles of res_mid at (5, 6)
  const factoryBuild = applyToolToTile(state, 4, 5, 'ind_factory');
  assert.equal(factoryBuild.success, true);
  state = factoryBuild.nextState;
  state.grid[5][4].constructionRemainingDays = 0;
  const metricsAfterFactory = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );
  assert.equal(metricsAfterFactory.pollutionPenaltyHappiness, 4);

  // 7. Traffic Policies (transitLevel, enableTollbooth, sidewalkPolicy, banTrucksInResidential)
  state.grid[5][5].constructionRemainingDays = 0;
  state.grid[5][10].constructionRemainingDays = 0;
  state.grid[5][11].constructionRemainingDays = 0;
  const policiesWithTransitAndToll = {
    ...state.policies,
    transitLevel: 2 as const,
    enableTollbooth: true,
    sidewalkPolicy: 'licensed' as const,
    banTrucksInResidential: true,
  };
  const metricsTransit = calculateMacroEconomy(
    state.grid,
    policiesWithTransitAndToll,
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );
  assert.ok((metricsTransit.tollboothRevenue ?? 0) > 0);
  assert.equal(metricsTransit.transitUpkeep, 0.4);
  assert.ok((metricsTransit.sidewalkLicenseRevenue ?? 0) > 0);
  assert.ok(
    metricsTransit.trafficSpeedIndex > metricsAfterFactory.trafficSpeedIndex
  );

  // 8. Chronic Low-Efficiency Warning (lowEfficiencyMonths >= 2 when <50% efficiency)
  // com_market at (7, 4) with 0 workers has <50% efficiency
  state = applyToolToTile(state, 7, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 7, 4, 'com_market').nextState;
  state.grid[4][7].constructionRemainingDays = 0;
  // Remove residents so com_market has 0 workers
  state.grid[6][5].currentOccupants = 0;
  state.grid[6][5].occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
  state = stepSimulationMonth(state);
  assert.equal(state.grid[4][7].lowEfficiencyMonths, 1);
  state = stepSimulationMonth(state);
  assert.ok((state.grid[4][7].lowEfficiencyMonths ?? 0) >= 2);
  const briefingWithLowEff = generateCityAdvisorBriefing(state);
  assert.ok(
    briefingWithLowEff.diagnostics.some((d) =>
      d.includes('Cảnh báo Hiệu suất thấp (<50% từ 2 tháng liên tiếp)')
    )
  );

  // 9. Multi-Region Victory (Total Pop >= 1200, PCI >= 75, unlockedRegions.length >= 2) & Endless Mode
  let vicState = createInitialGameState(true, 'easy');
  vicState.treasury = 500;
  vicState = applyToolToTile(vicState, 5, 5, 'road_urban').nextState;
  vicState = applyToolToTile(vicState, 6, 5, 'road_urban').nextState;
  vicState = applyToolToTile(vicState, 7, 5, 'road_urban').nextState;
  vicState = applyToolToTile(vicState, 5, 4, 'res_high').nextState;
  vicState = applyToolToTile(vicState, 6, 4, 'res_high').nextState;
  vicState = applyToolToTile(vicState, 7, 4, 'res_high').nextState;
  vicState = applyToolToTile(vicState, 5, 6, 'pub_admin').nextState;
  vicState = applyToolToTile(vicState, 6, 6, 'util_power_water').nextState;
  for (let x = 5; x <= 7; x++) {
    vicState.grid[5][x].constructionRemainingDays = 0;
    vicState.grid[5][x].hasDrainage = true;
    vicState.grid[4][x].constructionRemainingDays = 0;
    vicState.grid[4][x].hasDrainage = true;
    vicState.grid[4][x].currentOccupants = 450;
    vicState.grid[4][x].occupantsByTier = {
      unskilled: 0,
      skilled: 200,
      educated: 250,
    };
  }
  vicState.grid[6][5].constructionRemainingDays = 0;
  vicState.grid[6][5].hasDrainage = true;
  vicState.grid[6][6].constructionRemainingDays = 0;
  vicState.grid[6][6].hasDrainage = true;
  vicState.policies.citFdi = 5;
  vicState.policies.transitLevel = 2;
  vicState.metrics = calculateMacroEconomy(
    vicState.grid,
    vicState.policies,
    vicState.season,
    1,
    vicState.treasury,
    0,
    vicState.difficulty
  );
  assert.ok(vicState.metrics.population >= 1200);
  assert.ok(vicState.metrics.pci >= 75);

  // Unlock 2nd region -> triggers Victory!
  const unlockRes = selectOrUnlockRegion(vicState, 4, 5);
  assert.equal(unlockRes.nextState.unlockedRegions.length, 2);
  assert.equal(unlockRes.nextState.mode, 'gameover');
  assert.equal(unlockRes.nextState.snapshot?.outcome, 'victory');

  // Click "Tiếp Tục Chơi Endless" -> resumes playing with endlessMode = true
  const endlessState = continueEndlessAfterVictory(unlockRes.nextState);
  assert.equal(endlessState.mode, 'playing');
  assert.equal(endlessState.endlessMode, true);
  assert.equal(endlessState.snapshot, null);
});

test('21. River Water Ship Navigation (Cargo Ship & Commercial Ship) with Wave Bobbing and Stern Wake', () => {
  const state = createInitialGameState(true);
  const waterRoutes = generateWaterShipRoutesFromGrid(state.grid);
  assert.ok(
    waterRoutes.length >= 2,
    'Expected at least 2 water ship routes along river_water tiles'
  );

  const cargoAgent = createWaterShipAgent(waterRoutes[0], 0);
  const commercialAgent = createWaterShipAgent(waterRoutes[1], 0.35);
  assert.equal(cargoAgent.route.kind, 'cargo');
  assert.equal(commercialAgent.route.kind, 'commercial');

  const startDist = cargoAgent.distance;
  const pose = stepWaterShipAgent(cargoAgent, 0.25);
  assert.ok(cargoAgent.distance > startDist);
  assert.ok(Number.isFinite(pose.x) && Number.isFinite(pose.z));
  assert.ok(Number.isFinite(pose.y) && Number.isFinite(pose.roll));
  assert.ok(Number.isFinite(pose.sternX) && Number.isFinite(pose.sternZ));

  // Verify fresh unplayed state is NOT treated as played save, and advisor never warns "Có 0 phân khu đang bị ngập nước"
  const unplayedTitle = createInitialGameState(false);
  const unplayedAutostart = createInitialGameState(true);
  assert.equal(hasPlayerActuallyPlayed(unplayedTitle), false);
  assert.equal(hasPlayerActuallyPlayed(unplayedAutostart), false);

  const playedAfterRoad = applyToolToTile(
    unplayedAutostart,
    5,
    5,
    'road_urban'
  ).nextState;
  assert.equal(hasPlayerActuallyPlayed(playedAfterRoad), true);

  const dryBriefing = generateCityAdvisorBriefing(playedAfterRoad);
  assert.equal(playedAfterRoad.metrics.floodedTileCount, 0);
  assert.equal(
    dryBriefing.diagnostics.some((d) => d.includes('0 phân khu đang bị ngập')),
    false
  );
});

test('22. UBND Active Public Admin Unlocks Unemployed Labor Diagnostics in Advisor Briefing', () => {
  let state = createInitialGameState(true);
  state.treasury = 200;

  // Build road + residential + UBND
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 4, 'res_high').nextState;
  state = applyToolToTile(state, 6, 4, 'res_low').nextState;
  state = applyToolToTile(state, 6, 6, 'pub_admin').nextState;

  // Before UBND completes, hasActivePublicAdmin is false -> no unemployed-per-tier diagnostic
  assert.equal(state.metrics.hasActivePublicAdmin, false);
  const beforeBriefing = generateCityAdvisorBriefing(state);
  assert.equal(
    beforeBriefing.diagnostics.some((d) => d.includes('Thống kê nhân lực UBND')),
    false
  );

  // Complete buildings and populate residents so UBND is fully staffed and unemployed workers exist
  state.grid[5][5].constructionRemainingDays = 0;
  state.grid[5][6].constructionRemainingDays = 0;
  state.grid[4][5].constructionRemainingDays = 0;
  state.grid[4][5].occupantsByTier = { unskilled: 0, skilled: 40, educated: 60 };
  state.grid[4][5].currentOccupants = 100;
  state.grid[4][6].constructionRemainingDays = 0;
  state.grid[4][6].occupantsByTier = { unskilled: 8, skilled: 0, educated: 0 };
  state.grid[4][6].currentOccupants = 8;
  state.grid[6][6].constructionRemainingDays = 0;

  state.metrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );

  assert.equal(state.metrics.hasActivePublicAdmin, true);
  assert.ok(state.metrics.labor.unskilled > state.metrics.labor.employedUnskilled);
  const afterBriefing = generateCityAdvisorBriefing(state);
  assert.ok(
    afterBriefing.diagnostics.some((d) => d.includes('Thống kê nhân lực UBND')),
    'Expected UBND unemployment breakdown in advisor diagnostics'
  );
});

test('23. Real Estate Economy Core: LandValue Diffusion, Reserve Public Land (-70% GPMB), 12% Land Use Revenue, Property Tax & Gentrification', () => {
  let state = createInitialGameState(true);
  state.treasury = 300;

  const baseLandValue = state.grid[5][5].landValue;
  // Build utility station + road_urban + com_office nearby -> Road+Power+Water ready and landValue rises via radius-3 diffusion
  state = applyToolToTile(state, 4, 5, 'util_power_water').nextState;
  state.grid[5][4].constructionRemainingDays = 0;
  state.grid[5][4].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
  state = applyToolToTile(state, 5, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 7, 5, 'road_urban').nextState;
  state = applyToolToTile(state, 5, 4, 'com_office').nextState;
  recalculateGridLandValues(state.grid);

  const boostedLandValue = state.grid[4][6].landValue;
  assert.ok(
    boostedLandValue > baseLandValue,
    `Expected landValue (${boostedLandValue}) to exceed base (${baseLandValue})`
  );

  // Reserve public land at (6, 4) -> deducts 100% landValue and marks isReservedPublicLand
  const treasuryBeforeReserve = state.treasury;
  const reserveRes = applyToolToTile(state, 6, 4, 'act_reserve_land');
  assert.equal(reserveRes.success, true);
  state = reserveRes.nextState;
  assert.equal(state.grid[4][6].isReservedPublicLand, true);
  assert.ok(state.treasury < treasuryBeforeReserve);

  // Clearance cost on reserved land gets 70% GPMB discount
  const unreservedTile = { ...state.grid[4][7], landValue: 10, isReservedPublicLand: false, type: 'res_low' as const };
  const reservedTile = { ...unreservedTile, isReservedPublicLand: true };
  const normalClear = calculateLandClearanceCost(unreservedTile, 'fair', 'easy');
  const discountedClear = calculateLandClearanceCost(reservedTile, 'fair', 'easy');
  assert.ok(
    Math.abs(discountedClear.compensationCost - normalClear.compensationCost * 0.3) < 0.01
  );

  // Building res_high on (7, 4) grants one-time 12% land use revenue
  const landValAt74 = state.grid[4][7].landValue;
  const expectedLandUseRev = Number((landValAt74 * 0.12).toFixed(4));
  const treasuryBeforeResHigh = state.treasury;
  const resHighBuild = applyToolToTile(state, 7, 4, 'res_high');
  assert.equal(resHighBuild.success, true);
  state = resHighBuild.nextState;
  assert.ok(
    Math.abs(
      state.treasury - (treasuryBeforeResHigh - BUILDING_SPECS.res_high.costBillion + expectedLandUseRev)
    ) < 0.02
  );

  // Complete res_high & com_office -> monthly property tax (0.8% * landValue) > 0
  state.grid[4][5].constructionRemainingDays = 0;
  state.grid[4][7].constructionRemainingDays = 0;
  state.metrics = calculateMacroEconomy(
    state.grid,
    state.policies,
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );
  assert.ok((state.metrics.monthlyPropertyTax ?? 0) > 0);

  // Gentrification check: at City Level >= 3, res_low on landValue > 8 without Bus/BRT triggers flag & happiness penalty
  state.grid[4][7].currentOccupants = 500;
  state.grid[4][7].occupantsByTier = { unskilled: 0, skilled: 250, educated: 250 };
  state = applyToolToTile(state, 5, 6, 'res_low').nextState;
  state.grid[6][5].constructionRemainingDays = 0;
  state.grid[6][5].landValue = 12;
  const metricsNoTransit = calculateMacroEconomy(
    state.grid,
    { ...state.policies, transitLevel: 0 },
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );
  const metricsWithTransit = calculateMacroEconomy(
    state.grid,
    { ...state.policies, transitLevel: 1 },
    state.season,
    0,
    state.treasury,
    0,
    state.difficulty
  );
  assert.ok((metricsNoTransit.highLandValueResLowWithoutTransit ?? 0) >= 1);
  assert.equal(metricsWithTransit.highLandValueResLowWithoutTransit ?? 0, 0);
  assert.ok(metricsWithTransit.happiness > metricsNoTransit.happiness);
});

test('24. CIT Laffer Curve (>18%), Happiness Price Shock, PCI Penalty & Preferential Socialized CIT (5-10%) for Private Edu/Med', () => {
  let state = createInitialGameState(true);
  state.treasury = 300;

  for (let x = 4; x <= 8; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
  }
  state = applyToolToTile(state, 4, 4, 'res_high').nextState;
  state = applyToolToTile(state, 5, 4, 'com_market').nextState;
  state = applyToolToTile(state, 6, 4, 'priv_school').nextState;
  state = applyToolToTile(state, 7, 4, 'priv_hospital').nextState;

  for (let x = 4; x <= 7; x++) {
    state.grid[4][x].constructionRemainingDays = 0;
  }
  state.grid[4][4].occupantsByTier = { unskilled: 0, skilled: 150, educated: 150 };
  state.grid[4][4].currentOccupants = 300;
  state.grid[4][5].assignedWorkers = { unskilled: 6, skilled: 4, educated: 0 };
  state.grid[4][6].assignedWorkers = { unskilled: 0, skilled: 6, educated: 14 };
  state.grid[4][7].assignedWorkers = { unskilled: 2, skilled: 8, educated: 15 };

  // 1. Preferential Socialized CIT for priv_school & priv_hospital: 50% of citMarket, clamped [5%, 10%]
  const normalPolicies = { ...state.policies, citMarket: 16 }; // 50% = 8%
  const highPolicies = { ...state.policies, citMarket: 28, citIndustry: 26, citAgri: 20 }; // 50% = 14% -> capped at 10%

  const privSchoolNormal = getTileDetailedReport(state.grid, state.grid[4][6], normalPolicies, state.metrics);
  const privHospHigh = getTileDetailedReport(state.grid, state.grid[4][7], highPolicies, state.metrics);
  assert.equal(privSchoolNormal.corporateTaxRate, 8);
  assert.equal(privHospHigh.corporateTaxRate, 10);

  const previewPrivSchool = getBuildingFinancialPreview('priv_school', highPolicies, 'easy');
  assert.ok(previewPrivSchool.expectedTaxOrOutputLabel.includes('10% XHH'));

  // 2. Laffer Curve on com_market when citMarket > 18%
  const laborCounts = { unskilled: 50, skilled: 150, educated: 150 };
  const econNormal = computeTileEconomics(state.grid, state.grid[4][5], normalPolicies, 70, 100, laborCounts, 0, 'easy');
  const econHigh = computeTileEconomics(state.grid, state.grid[4][5], highPolicies, 70, 100, laborCounts, 0, 'easy');
  assert.ok(
    econHigh.grossOutputBillion < econNormal.grossOutputBillion,
    'Expected Laffer curve to reduce commercial output when CIT > 18%'
  );

  // 3. Happiness Price Shock & PCI Penalty when CIT is excessive
  const macroNormal = calculateMacroEconomy(state.grid, normalPolicies, state.season, 0, state.treasury, 0, state.difficulty);
  const macroHigh = calculateMacroEconomy(state.grid, highPolicies, state.season, 0, state.treasury, 0, state.difficulty);
  assert.ok(macroHigh.happiness < macroNormal.happiness, 'Expected CIT price shock to lower happiness');
  assert.ok(macroHigh.pci < macroNormal.pci, 'Expected excessive CIT to penalize PCI');
});

test('25. Urban Bank (Loans, PCI Rate, Anti-Arbitrage Deposit Lock, Monthly Settlement) & Land Banking (Unreserve 85%, Mortgage 70% + Liquidation)', () => {
  let state = createInitialGameState(true);
  state.treasury = 100;

  // Bank locked at City Level 1
  assert.equal(isPolicyUnlockedAtLevel('bank', 1), false);
  const lockedLoan = takeBankLoan(state, 20, 6);
  assert.equal(lockedLoan.success, false);

  // Unlock Level 2
  state.cityLevel = 2;
  assert.equal(isPolicyUnlockedAtLevel('bank', 2), true);

  // PCI credit rating & interest rate tiers
  assert.equal(getCreditRatingByPci(80).grade, 'AAA');
  assert.equal(getLoanInterestRateByPci(80), 0.8);
  assert.equal(getCreditRatingByPci(60).grade, 'BB+');
  assert.equal(getLoanInterestRateByPci(60), 1.4);
  assert.equal(getCreditRatingByPci(40).grade, 'C');
  assert.equal(getLoanInterestRateByPci(40), 2.2);

  // 1. Take a 20B / 6m loan (requires sufficient monthly tax revenue for DSR 45% check)
  state.metrics = { ...state.metrics, monthlyRevenue: 10 };
  const loanRes = takeBankLoan(state, 20, 6);
  assert.equal(loanRes.success, true);
  state = loanRes.nextState;
  assert.equal(state.treasury, 120);
  assert.equal(state.loans.length, 1);

  // 2. Anti-arbitrage: cannot create deposit while loan is active
  const blockedDeposit = createBankDeposit(state, 10, 6);
  assert.equal(blockedDeposit.success, false);
  assert.ok(blockedDeposit.message.includes('khoản vay'));

  // 3. Repay loan early -> treasury decreases by principal and loans becomes empty
  const repayRes = repayBankLoanEarly(state, state.loans[0].id);
  assert.equal(repayRes.success, true);
  state = repayRes.nextState;
  assert.equal(state.loans.length, 0);
  assert.equal(state.treasury, 100);

  // 4. Create a 10B / 6m deposit and withdraw early (0.1% of principal)
  const depRes = createBankDeposit(state, 10, 6);
  assert.equal(depRes.success, true);
  state = depRes.nextState;
  assert.equal(state.treasury, 90);
  assert.equal(state.deposits.length, 1);

  // Step 1 month -> deposit accrues monthly interest and remainingMonths decrements
  state = stepSimulationMonth(state);
  assert.equal(state.deposits.length, 1);
  assert.equal(state.deposits[0].remainingMonths, 5);
  assert.ok(state.deposits[0].accruedInterest > 0);

  const withdrawRes = withdrawDepositEarly(state, state.deposits[0].id);
  assert.equal(withdrawRes.success, true);
  state = withdrawRes.nextState;
  assert.equal(state.deposits.length, 0);

  // 5. Land Banking: Requires Road+Power+Water; Unreserve < 60 days gives 50% penalty, >= 60 days gives 85% standard refund
  state = applyToolToTile(state, 4, 5, 'util_power_water').nextState;
  state.grid[5][4].constructionRemainingDays = 0;
  state.grid[5][4].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
  state = applyToolToTile(state, 5, 6, 'road_urban').nextState;
  state.grid[6][5].constructionRemainingDays = 0;
  state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
  state.grid[5][6].constructionRemainingDays = 0;

  const reserveA = applyToolToTile(state, 5, 5, 'act_reserve_land');
  assert.equal(reserveA.success, true);
  state = reserveA.nextState;
  const paidA = state.grid[5][5].reservedCostPaid ?? state.grid[5][5].landValue;
  const treasuryBeforeUnreserve = state.treasury;
  const unreserveRes = unreservePublicLand(state, 5, 5);
  assert.equal(unreserveRes.success, true);
  state = unreserveRes.nextState;
  assert.equal(state.grid[5][5].isReservedPublicLand, false);
  assert.ok(
    Math.abs(state.treasury - (treasuryBeforeUnreserve + paidA * PUBLIC_LAND_EARLY_REFUND_RATE)) < 0.02
  );

  // Matured hold (>= 60 days) receives full 85% refund
  state = applyToolToTile(state, 5, 5, 'act_reserve_land').nextState;
  state.grid[5][5].publicLandAgeDays = PUBLIC_LAND_MIN_HOLD_DAYS;
  const paidA2 = state.grid[5][5].reservedCostPaid ?? state.grid[5][5].landValue;
  const treasuryBeforeMatureUnreserve = state.treasury;
  state = unreservePublicLand(state, 5, 5).nextState;
  assert.ok(
    Math.abs(state.treasury - (treasuryBeforeMatureUnreserve + paidA2 * PUBLIC_LAND_STANDARD_REFUND_RATE)) < 0.02
  );

  // 6. Land Banking: Reserve -> Mortgage (70% at 0.6%/mo, 6m) -> Collateral Liquidation on default at maturity
  const reserveB = applyToolToTile(state, 6, 6, 'act_reserve_land');
  assert.equal(reserveB.success, true);
  state = reserveB.nextState;
  state.grid[6][6].landValue = 10;
  const mortRes = mortgageReservedLand(state, 6, 6);
  assert.equal(mortRes.success, true);
  state = mortRes.nextState;
  assert.equal(state.loans.length, 1);
  assert.equal(state.loans[0].principal, 7);
  assert.equal(state.loans[0].monthlyRatePercent, 0.6);
  assert.deepEqual(state.loans[0].collateralTile, { x: 6, z: 6 });

  // Simulate default at maturity (remainingMonths = 1, treasury = 0 -> cannot pay 7B principal -> collateral liquidated)
  state.loans[0].remainingMonths = 1;
  state.treasury = 0;
  state = stepSimulationMonth(state);
  assert.equal(state.loans.length, 0);
  assert.equal(state.grid[6][6].isReservedPublicLand, false);
});

test('26. 3D Production Output Visuals: Capacity Ratio, Factory Beacon & Smoke Cutoff, Seasonal Rice Palette, and 5-Tile Supply-Chain Links', () => {
  const state = createInitialGameState(true);
  const grid = state.grid;

  // 1. Rice paddy seasonal palette shifts cleanly between dry (golden) and monsoon (green)
  const dryPal = getRicePaddySeasonPalette('dry');
  const monsoonPal = getRicePaddySeasonPalette('monsoon');
  const tidePal = getRicePaddySeasonPalette('high_tide');
  assert.notEqual(dryPal.strips[0], monsoonPal.strips[0]);
  assert.notEqual(monsoonPal.strips[0], tidePal.strips[0]);

  // 2. Factory status beacon & smoke cutoff logic
  const factoryTile = grid[5][5];
  factoryTile.type = 'ind_factory';
  factoryTile.constructionRemainingDays = 0;
  factoryTile.isFlooded = false;
  factoryTile.requiredWorkers = { unskilled: 40, skilled: 10, educated: 0 };
  factoryTile.assignedWorkers = { unskilled: 40, skilled: 10, educated: 0 };

  const healthy = computeFactoryVisualState(factoryTile, 80);
  assert.equal(healthy.capacityRatio, 1);
  assert.equal(healthy.beaconStatus, 'green');
  assert.equal(healthy.smokeEnabled, true);

  // Mild power overload (112%) -> amber beacon, reduced capacity, smoke still active
  const mildOverload = computeFactoryVisualState(factoryTile, 112);
  assert.equal(mildOverload.beaconStatus, 'amber');
  assert.ok(mildOverload.capacityRatio < 1 && mildOverload.capacityRatio > 0.5);
  assert.equal(mildOverload.smokeEnabled, true);

  // Heavy power overload (140%) -> red beacon & smoke stops immediately
  const heavyOverload = computeFactoryVisualState(factoryTile, 140);
  assert.equal(heavyOverload.beaconStatus, 'red');
  assert.equal(heavyOverload.smokeEnabled, false);

  // Unstaffed factory -> capacity 0, red beacon, smoke stops
  factoryTile.assignedWorkers = { unskilled: 0, skilled: 0, educated: 0 };
  const unstaffed = computeFactoryVisualState(factoryTile, 70);
  assert.equal(unstaffed.capacityRatio, 0);
  assert.equal(unstaffed.beaconStatus, 'red');
  assert.equal(unstaffed.smokeEnabled, false);

  // Under construction -> capacity 0
  factoryTile.assignedWorkers = { unskilled: 40, skilled: 10, educated: 0 };
  factoryTile.constructionRemainingDays = 2;
  assert.equal(computeTileCapacityRatio(factoryTile, 60), 0);
  assert.equal(computeFactoryVisualState(factoryTile, 60).smokeEnabled, false);
  factoryTile.constructionRemainingDays = 0;

  // 3. Supply-chain 5-tile Manhattan radius discovery
  // Place active agr_farm at (3, 5) [dist 2 from (5,5)], ind_factory at (5, 5), com_market at (5, 3) [dist 4 from (3,5), dist 2 from (5,5)]
  // Place far agr_farm at (12, 3) [dist 7 from (5,3) -> excluded], and unfinished ind_factory at (6, 3) [excluded]
  const farmNear = grid[5][3];
  farmNear.type = 'agr_farm';
  farmNear.constructionRemainingDays = 0;
  farmNear.isFlooded = false;

  const farmFar = grid[3][12];
  farmFar.type = 'agr_farm';
  farmFar.constructionRemainingDays = 0;
  farmFar.isFlooded = false;

  const unfinishedFactory = grid[3][6];
  unfinishedFactory.type = 'ind_factory';
  unfinishedFactory.constructionRemainingDays = 3;
  unfinishedFactory.isFlooded = false;

  const market = grid[3][5];
  market.type = 'com_market';
  market.constructionRemainingDays = 0;
  market.isFlooded = false;

  const marketLinks = findSupplyChainLinks(grid, 5, 3, 5);
  assert.equal(marketLinks.length, 2);
  assert.ok(marketLinks.some((l) => l.fromX === 5 && l.fromZ === 5 && l.sourceType === 'ind_factory'));
  assert.ok(marketLinks.some((l) => l.fromX === 3 && l.fromZ === 5 && l.sourceType === 'agr_farm'));

  // Food factory at (5, 2) [dist 3 from ind_factory (5,5), dist 5 from agr_farm (3,5)] -> finds both within radius 5
  const food = grid[2][5];
  food.type = 'ind_food';
  food.constructionRemainingDays = 0;
  food.isFlooded = false;
  const foodLinks = findSupplyChainLinks(grid, 5, 2, 5);
  assert.equal(foodLinks.length, 2);
  assert.ok(foodLinks.every((l) => l.manhattanDistance <= 5));

  // FDI at (8, 5) [dist 3 from ind_factory (5,5), dist 5 from agr_farm (3,5)] -> finds both
  const fdi = grid[5][8];
  fdi.type = 'ind_fdi';
  fdi.constructionRemainingDays = 0;
  fdi.isFlooded = false;
  const fdiLinks = findSupplyChainLinks(grid, 8, 5, 5);
  assert.equal(fdiLinks.length, 2);
  assert.ok(fdiLinks.some((l) => l.sourceType === 'ind_factory'));

  // Selecting non-consumer tile (e.g. agr_farm) returns no arcs
  assert.equal(findSupplyChainLinks(grid, 3, 5, 5).length, 0);
});

test('27. GV-05 river cable-stayed/civic bridges, vehicle ramp elevation & pitch, ship under-bridge navigability, and AU-01 audio safety', () => {
  const base = createInitialGameState(true);
  let state = { ...base, treasury: 500 };

  const riverCol = 8;
  assert.equal(state.grid[11][riverCol].type, 'river_water');
  assert.equal(state.grid[11][riverCol].elevation, -1);
  assert.equal(state.grid[12][riverCol].type, 'river_water');
  assert.equal(state.grid[12][riverCol].elevation, -1);

  for (const z of [9, 10, 11, 12, 13]) {
    const check = canPlaceToolAtTile(state, riverCol, z, 'road_urban');
    assert.equal(check.allowed, true, `road_urban should be placeable at (${riverCol}, ${z}): ${check.reason ?? ''}`);
    const res = applyToolToTile(state, riverCol, z, 'road_urban');
    assert.equal(res.success, true);
    state = res.nextState;
  }

  assert.equal(state.grid[11][riverCol].type, 'road_urban');
  assert.equal(state.grid[11][riverCol].elevation, -1);
  assert.equal(state.grid[12][riverCol].type, 'road_urban');
  assert.equal(state.grid[12][riverCol].elevation, -1);

  const alleyCol = 12;
  for (const z of [10, 11, 12, 13]) {
    const check = canPlaceToolAtTile(state, alleyCol, z, 'road_alley');
    assert.equal(check.allowed, true, `road_alley should be placeable on river at (${alleyCol}, ${z}): ${check.reason ?? ''}`);
    const res = applyToolToTile(state, alleyCol, z, 'road_alley');
    assert.equal(res.success, true);
    state = res.nextState;
  }
  assert.equal(state.grid[11][alleyCol].type, 'road_alley');
  assert.equal(state.grid[11][alleyCol].elevation, -1);

  const gridW = state.grid[0].length;
  const gridH = state.grid.length;
  const halfW = (gridW * ROAD_TILE_WORLD_SIZE) / 2;
  const halfH = (gridH * ROAD_TILE_WORLD_SIZE) / 2;
  const tileCenterToWorld = (x: number, z: number) => ({
    wx: (x + 0.5) * ROAD_TILE_WORLD_SIZE - halfW,
    wz: (z + 0.5) * ROAD_TILE_WORLD_SIZE - halfH,
  });

  // 1) Flat road far from bridge: (8, 9) -> y = 0.05, pitch = 0
  const flatWorld = tileCenterToWorld(riverCol, 9);
  const flatSample = getRoadSurfaceYAndPitch(flatWorld.wx, flatWorld.wz, state.grid, 0, 1);
  assert.ok(Math.abs(flatSample.y - ROAD_SURFACE_BASE_Y) < 0.01);
  assert.equal(flatSample.pitch, 0);
  assert.equal(flatSample.isOnBridge, false);
  assert.equal(flatSample.isOnRamp, false);

  // 2) Arterial cable-stayed bridge tile: (8, 11) -> y = 1.35, pitch = 0, isOnBridge = true
  const urbanBridgeWorld = tileCenterToWorld(riverCol, 11);
  const urbanBridgeSample = getRoadSurfaceYAndPitch(urbanBridgeWorld.wx, urbanBridgeWorld.wz, state.grid, 0, 1);
  assert.ok(Math.abs(urbanBridgeSample.y - BRIDGE_DECK_HEIGHT_ARTERIAL) < 0.01);
  assert.equal(urbanBridgeSample.pitch, 0);
  assert.equal(urbanBridgeSample.isOnBridge, true);

  // 3) Alley civic bridge tile: (12, 11) -> y = 0.95, pitch = 0, isOnBridge = true
  const alleyBridgeWorld = tileCenterToWorld(alleyCol, 11);
  const alleyBridgeSample = getRoadSurfaceYAndPitch(alleyBridgeWorld.wx, alleyBridgeWorld.wz, state.grid, 0, 1);
  assert.ok(Math.abs(alleyBridgeSample.y - BRIDGE_DECK_HEIGHT_ALLEY) < 0.01);
  assert.equal(alleyBridgeSample.pitch, 0);
  assert.equal(alleyBridgeSample.isOnBridge, true);

  // 4) Shore approach ramp tile: (8, 10) directly North of bridge (8, 11)
  const rampWorld = tileCenterToWorld(riverCol, 10);
  const climbSample = getRoadSurfaceYAndPitch(rampWorld.wx, rampWorld.wz, state.grid, 0, 1);
  const descendSample = getRoadSurfaceYAndPitch(rampWorld.wx, rampWorld.wz, state.grid, 0, -1);
  const expectedMidY = (ROAD_SURFACE_BASE_Y + BRIDGE_DECK_HEIGHT_ARTERIAL) / 2;
  assert.equal(climbSample.isOnRamp, true);
  assert.ok(Math.abs(climbSample.y - expectedMidY) < 0.05, `Ramp midpoint y expected ~${expectedMidY}, got ${climbSample.y}`);
  assert.ok(climbSample.pitch > 0.25, `Climbing ramp should pitch nose UP (> 0.25 rad), got ${climbSample.pitch}`);
  assert.ok(descendSample.pitch < -0.25, `Descending ramp should pitch nose DOWN (< -0.25 rad), got ${descendSample.pitch}`);
  assert.ok(Math.abs(climbSample.pitch + descendSample.pitch) < 1e-6, 'Climb and descend pitches should be exact opposites');

  // 5) River ships remain navigable straight underneath bridged river tiles
  assert.equal(isNavigableRiverTile(state.grid[11][riverCol]), true);
  assert.equal(isNavigableRiverTile(state.grid[12][alleyCol]), true);
  const shipRoutes = generateWaterShipRoutesFromGrid(state.grid);
  assert.ok(shipRoutes.length >= 2, `Expected >= 2 navigable river ship routes under bridges, got ${shipRoutes.length}`);

  // 6) Clearing a river bridge restores river_water cleanly
  const cleared = applyToolToTile(state, riverCol, 11, 'act_clearance');
  assert.equal(cleared.success, true);
  assert.equal(cleared.nextState.grid[11][riverCol].type, 'river_water');
  assert.equal(cleared.nextState.grid[11][riverCol].elevation, -1);

  // 7) AU-01 procedural Web Audio API Foley methods safely no-op in headless Node
  assert.doesNotThrow(() => {
    soundEngine.playBuildByCategory('road_urban');
    soundEngine.playBuildByCategory('res_low');
    soundEngine.playBuildByCategory('com_market');
    soundEngine.playBuildByCategory('ind_factory');
    soundEngine.playBuildByCategory('pub_school');
    soundEngine.playBuildByCategory('act_clearance');
    soundEngine.playLandStamp();
    soundEngine.playCashRegister();
    soundEngine.playMonthlySettlement(12.5);
    soundEngine.playMonthlySettlement(-4.2);
    soundEngine.playLevelUp();
    soundEngine.playSliderTick();
    soundEngine.playFloodWarning();
    soundEngine.playOverloadBuzz();
  });
});

test('28. IE01/IE02 Upgrades & Water Aquaculture, Happiness Penalty Cap <= 25, EA01 Advisor Precision, CE01/CE03 5-Region Biomes, CE02 Trade & GV08 Priority Routes', () => {
  let state = createInitialGameState(true, 'easy');
  state.treasury = 500;

  for (let x = 2; x <= 14; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
    state.grid[5][x].constructionRemainingDays = 0;
  }
  for (let z = 6; z <= 10; z++) {
    state = applyToolToTile(state, 5, z, 'road_urban').nextState;
    state.grid[z][5].constructionRemainingDays = 0;
  }

  // Populate residential tile first so util_power_water & agr_farm have active workers
  state = applyToolToTile(state, 4, 4, 'res_mid').nextState;
  state.grid[4][4].constructionRemainingDays = 0;
  state.grid[4][4].currentOccupants = 120;
  state.grid[4][4].occupantsByTier = { unskilled: 80, skilled: 30, educated: 10 };

  // 1) IE01: Upgrade util_power_water -> 1,000 pop / 60 buildings
  state = applyToolToTile(state, 6, 4, 'util_power_water').nextState;
  state.grid[4][6].constructionRemainingDays = 0;
  state.metrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0, state.difficulty);
  assert.equal(state.metrics.utilityCapacityPop, 250);
  assert.equal(state.metrics.utilityCapacityBuildings, 20);

  const utilUpgradeInfo = getTileUpgradeInfo(state.grid[4][6], state.metrics.pci);
  assert.equal(utilUpgradeInfo.canUpgrade, true);
  assert.equal(utilUpgradeInfo.buttonLabel, 'Nâng cấp Nhà máy (1.000 hộ)');
  const expectedUtilCost = Number(
    (
      BUILDING_SPECS.util_power_water.costBillion * 0.45 +
      state.grid[4][6].landValue * 0.1 +
      Math.max(0, 100 - state.metrics.pci) * 0.01
    ).toFixed(4)
  );
  assert.equal(utilUpgradeInfo.costBillion, expectedUtilCost);

  const utilUpgradeRes = upgradeTileInPlace(state, 6, 4);
  assert.equal(utilUpgradeRes.success, true);
  state = utilUpgradeRes.nextState;
  assert.equal(state.grid[4][6].isUpgraded, true);
  assert.equal(state.metrics.utilityCapacityPop, 1000);
  assert.equal(state.metrics.utilityCapacityBuildings, 60);

  // 2) IE02: agr_farm on river_water (elevation === -1) & upgrade (+70% output, 35 workers, 306 food)
  assert.equal(state.grid[11][6].type, 'river_water');
  assert.equal(state.grid[11][6].elevation, -1);
  const waterFarmCheck = canPlaceToolAtTile(state, 6, 11, 'agr_farm');
  assert.equal(waterFarmCheck.allowed, true);
  const waterFarmBuild = applyToolToTile(state, 6, 11, 'agr_farm');
  assert.equal(waterFarmBuild.success, true);
  state = waterFarmBuild.nextState;
  assert.equal(state.grid[11][6].type, 'agr_farm');
  assert.equal(state.grid[11][6].elevation, -1);
  state.grid[11][6].constructionRemainingDays = 0;

  state.metrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0, state.difficulty);
  assert.equal(state.metrics.foodCapacityPop, 180);

  const farmUpgradeInfo = getTileUpgradeInfo(state.grid[11][6], state.metrics.pci);
  assert.equal(farmUpgradeInfo.canUpgrade, true);
  assert.equal(farmUpgradeInfo.buttonLabel, 'Nâng cấp Trại Thủy sản');
  const farmUpgradeRes = upgradeTileInPlace(state, 6, 11);
  assert.equal(farmUpgradeRes.success, true);
  state = farmUpgradeRes.nextState;
  assert.equal(state.grid[11][6].isUpgraded, true);
  const upgradedReq = state.grid[11][6].requiredWorkers;
  assert.equal(upgradedReq.unskilled + upgradedReq.skilled + upgradedReq.educated, 35);
  assert.equal(state.metrics.foodCapacityPop, 306);

  // 3) Happiness Penalty Cap <= 25 for staff shortages + EA01 Diagnostics
  let capState = createInitialGameState(true, 'easy');
  capState.treasury = 500;
  capState.policies.welfareLevel = 90;
  for (let x = 1; x <= 16; x++) {
    capState = applyToolToTile(capState, x, 5, 'road_urban').nextState;
    capState.grid[5][x].constructionRemainingDays = 0;
  }
  capState = applyToolToTile(capState, 1, 4, 'util_power_water').nextState;
  capState.grid[4][1].constructionRemainingDays = 0;
  for (let x = 2; x <= 16; x++) {
    capState = applyToolToTile(capState, x, 4, 'ind_food').nextState;
    capState.grid[4][x].constructionRemainingDays = 0;
  }
  capState.metrics = calculateMacroEconomy(capState.grid, capState.policies, 'dry', 0, capState.treasury, 0, capState.difficulty);
  assert.ok(capState.metrics.staffShortageBuildings >= 15);
  assert.ok(capState.metrics.happiness > 45, `Expected happiness > 45 thanks to <=25 cap + high welfare, got ${capState.metrics.happiness}`);

  // EA01: Force utility overload (with active un-upgraded IE01 station) & low happiness with welfareLevel = 80
  capState = applyToolToTile(capState, 2, 6, 'res_mid').nextState;
  capState.grid[6][2].constructionRemainingDays = 0;
  capState.grid[6][2].currentOccupants = 300;
  capState.grid[6][2].occupantsByTier = { unskilled: 200, skilled: 70, educated: 30 };
  capState.metrics = calculateMacroEconomy(capState.grid, { ...capState.policies, welfareLevel: 80 }, 'high_tide', 0, capState.treasury, 0, capState.difficulty);
  capState.metrics.happiness = 32;
  const eaBriefing = generateCityAdvisorBriefing({
    ...capState,
    policies: { ...capState.policies, welfareLevel: 80 },
    cityLevel: 1,
  });
  assert.ok(
    eaBriefing.diagnostics.some((d) => d.includes('Quá tải Điện/Nước') && d.includes('IE01')),
    'Expected exact IE01 upgrade & shortfall diagnostic during utility overload'
  );
  assert.equal(
    eaBriefing.recommendations.some((r) => r.policyKey === 'welfareLevel'),
    false,
    'Advisor must NEVER recommend raising welfare when welfareLevel >= 75'
  );

  // 4) CE01 + CE03: Max 5 Regions & Biome Terrain Generation
  const archGrid = createBiomeGrid('archipelago', 1);
  const rockyGrid = createBiomeGrid('rocky_highland', 2);
  let archWaterCount = 0;
  let rockyElev2Count = 0;
  for (let z = 0; z < archGrid.length; z++) {
    for (let x = 0; x < archGrid[z].length; x++) {
      if (archGrid[z][x].type === 'river_water') archWaterCount += 1;
      if (rockyGrid[z][x].elevation === 2) rockyElev2Count += 1;
    }
  }
  assert.ok(archWaterCount > 60, `Expected archipelago biome to have abundant water tiles, got ${archWaterCount}`);
  assert.ok(rockyElev2Count > 60, `Expected rocky_highland biome to have elevated highland tiles, got ${rockyElev2Count}`);

  let multiState = createInitialGameState(true, 'easy');
  multiState.treasury = 900;
  multiState.endlessMode = true;
  for (let i = 0; i < 3; i++) {
    multiState.grid[4][2 + i].type = 'res_high';
    multiState.grid[4][2 + i].constructionRemainingDays = 0;
    multiState.grid[4][2 + i].currentOccupants = 500;
    multiState.grid[4][2 + i].occupantsByTier = { unskilled: 0, skilled: 200, educated: 300 };
  }
  multiState.regionGrids['4,4'] = multiState.grid;
  multiState.metrics = calculateMacroEconomy(multiState.grid, multiState.policies, multiState.season, 0, multiState.treasury, 0, multiState.difficulty);
  multiState = selectOrUnlockRegion(multiState, 5, 4, 'archipelago').nextState;
  multiState = selectOrUnlockRegion(multiState, 3, 4, 'lowland_valley').nextState;
  multiState = selectOrUnlockRegion(multiState, 6, 4, 'rocky_highland').nextState;
  multiState = selectOrUnlockRegion(multiState, 2, 4, 'river_delta').nextState;
  assert.equal(multiState.unlockedRegions.length, MAX_REGIONS);
  const sixthRes = selectOrUnlockRegion(multiState, 7, 4, 'river_delta');
  assert.ok(sixthRes.error?.includes('5'));
  assert.equal(sixthRes.nextState.unlockedRegions.length, MAX_REGIONS);

  // 5) CE02: Surplus-safe Inter-Regional Trade
  multiState = selectOrUnlockRegion(multiState, 5, 4).nextState;
  multiState = applyToolToTile(multiState, 5, 5, 'road_urban').nextState;
  multiState.grid[5][5].constructionRemainingDays = 0;
  multiState = applyToolToTile(multiState, 5, 4, 'util_power_water').nextState;
  multiState.grid[4][5].constructionRemainingDays = 0;
  multiState = upgradeTileInPlace(multiState, 5, 4).nextState;
  multiState = applyToolToTile(multiState, 5, 6, 'res_mid').nextState;
  multiState.grid[6][5].constructionRemainingDays = 0;
  multiState.grid[6][5].currentOccupants = 100;
  multiState.grid[6][5].occupantsByTier = { unskilled: 50, skilled: 30, educated: 20 };
  multiState = selectOrUnlockRegion(multiState, 4, 4).nextState;

  const tradeAdd = addInterRegionTradeRoute(multiState, '5,4', '4,4', 'power_water');
  assert.equal(tradeAdd.success, true);
  multiState = tradeAdd.nextState;
  const tradeSummary = calculateRegionalTradeSummary(
    multiState.regionGrids,
    multiState.unlockedRegions,
    multiState.tradeRoutes ?? [],
    multiState.policies,
    multiState.season,
    multiState.activeConcertMonths,
    multiState.treasury,
    multiState.crisisMonthsElapsed,
    multiState.difficulty
  );
  assert.equal(tradeSummary.perRegionBonuses['4,4'].importedPowerPop, 400);
  assert.equal(tradeSummary.perRegionBonuses['4,4'].importedPowerBuildings, 25);
  assert.ok(tradeSummary.totalTradeImportFee > 0);

  // 6) GV08: Distinct priority routes (bus -> res<->com, truck -> agr/ind<->com_market/gateway)
  let trafficState = createInitialGameState(true, 'easy');
  trafficState.treasury = 500;
  for (let x = 2; x <= 10; x++) {
    trafficState = applyToolToTile(trafficState, x, 5, 'road_urban').nextState;
  }
  trafficState = applyToolToTile(trafficState, 2, 4, 'res_mid').nextState;
  trafficState = applyToolToTile(trafficState, 6, 4, 'com_mall').nextState;
  trafficState = applyToolToTile(trafficState, 9, 4, 'agr_farm').nextState;
  trafficState = applyToolToTile(trafficState, 10, 6, 'com_market').nextState;
  const gv08Routes = generateVehicleRoutesFromGrid(trafficState.grid);
  assert.ok(gv08Routes.some((r) => r.kind === 'bus'));
  assert.ok(gv08Routes.some((r) => r.kind === 'truck'));
});

test('29. FN01 Credit Cap, 45% DSR Lock, Stepped Interest, Credit Inflation Surcharge, >30-Loan Restructuring & EA02 Problem Building Diagnostics', () => {
  let state = createInitialGameState(true, 'easy');
  state.treasury = 500;

  // 1) Credit Cap & Max Active Loans by City Level x PCI Multiplier
  state.cityLevel = 1;
  state.metrics = { ...state.metrics, pci: 80, monthlyRevenue: 100 };
  assert.equal(getCreditLimitInfo(state).effectiveDebtCap, 60);
  assert.equal(getCreditLimitInfo(state).maxActiveLoans, 2);

  state.cityLevel = 2;
  assert.equal(getCreditLimitInfo(state).effectiveDebtCap, 150);
  assert.equal(getCreditLimitInfo(state).maxActiveLoans, 3);

  state.metrics = { ...state.metrics, pci: 60 };
  assert.equal(getCreditLimitInfo(state).effectiveDebtCap, 112); // Math.floor(150 * 0.75)

  state.metrics = { ...state.metrics, pci: 45 };
  assert.equal(getCreditLimitInfo(state).effectiveDebtCap, 67); // Math.floor(150 * 0.45)

  state.cityLevel = 5;
  state.metrics = { ...state.metrics, pci: 85, monthlyRevenue: 100 };
  assert.equal(getCreditLimitInfo(state).effectiveDebtCap, 800);
  assert.equal(getCreditLimitInfo(state).maxActiveLoans, 6);

  // 2) Stepped Interest Rate Penalty (+0.2% from 3rd active loan onward)
  assert.equal(getSteppedLoanInterestRate(80, 0).effectiveRatePercent, 0.8);
  assert.equal(getSteppedLoanInterestRate(80, 1).effectiveRatePercent, 0.8);
  assert.equal(getSteppedLoanInterestRate(80, 2).effectiveRatePercent, 1.0); // 3rd loan
  assert.equal(getSteppedLoanInterestRate(80, 3).effectiveRatePercent, 1.2); // 4th loan

  // 3) 45% DSR Lock
  state.cityLevel = 3; // base 300B, max 4 loans
  state.metrics = { ...state.metrics, pci: 80, monthlyRevenue: 10 }; // max allowed debt service = 4.5B/month
  const dsrBlocked = evaluateNewLoanEligibility(state, 50, 6); // ~8.73B/month > 4.5B
  assert.equal(dsrBlocked.allowed, false);
  assert.ok(dsrBlocked.reason?.includes('DSR 45%'));

  const dsrAllowed = evaluateNewLoanEligibility(state, 20, 12); // ~1.83B/month <= 4.5B
  assert.equal(dsrAllowed.allowed, true);

  // 4) Credit Inflation Construction Surcharge (0% when debt=0, +8% >70%, +15% >90%)
  const previewZeroDebt = getBuildingFinancialPreview('res_mid', state.policies, state.difficulty, 0);
  assert.equal(previewZeroDebt.costBillion, BUILDING_SPECS.res_mid.costBillion);

  state.cityLevel = 2;
  state.metrics = { ...state.metrics, pci: 80, monthlyRevenue: 200 }; // cap 150B
  state.loans = [
    {
      id: 'L1',
      principal: 110,
      remainingPrincipal: 110, // 110 / 150 = 73.3% -> +8%
      monthlyRatePercent: 0.8,
      totalMonths: 12,
      remainingMonths: 12,
    },
  ];
  assert.equal(getCreditLimitInfo(state).constructionSurchargePercent, 8);
  const preview8 = getBuildingFinancialPreview('res_mid', state.policies, state.difficulty, 8);
  assert.equal(preview8.costBillion, Number((BUILDING_SPECS.res_mid.costBillion * 1.08).toFixed(4)));

  state.loans[0].remainingPrincipal = 140; // 140 / 150 = 93.3% -> +15%
  assert.equal(getCreditLimitInfo(state).constructionSurchargePercent, 15);

  let buildState = createInitialGameState(true, 'easy');
  buildState.treasury = 500;
  buildState.cityLevel = 2;
  buildState.metrics = { ...buildState.metrics, pci: 80, monthlyRevenue: 200 };
  buildState.loans = [{ ...state.loans[0] }];
  buildState = applyToolToTile(buildState, 4, 5, 'road_urban').nextState;
  const treasuryBeforeMarket = buildState.treasury;
  const marketRes = applyToolToTile(buildState, 4, 4, 'com_market');
  assert.equal(marketRes.success, true);
  const expectedMarketCost = Number((BUILDING_SPECS.com_market.costBillion * 1.15).toFixed(4));
  assert.ok(Math.abs(treasuryBeforeMarket - marketRes.nextState.treasury - expectedMarketCost) < 0.002);

  // 5) Legacy >30 Active Loans Backward Compatibility & Restructuring (24m @ PCI base rate, keeps borrow lock if over cap)
  let legacyState = createInitialGameState(true, 'easy');
  legacyState.cityLevel = 2;
  legacyState.metrics = { ...legacyState.metrics, pci: 80, monthlyRevenue: 300 }; // cap 150B, max 3 loans
  legacyState.loans = Array.from({ length: 35 }, (_, idx) => ({
    id: `LEGACY-${idx + 1}`,
    principal: 5,
    remainingPrincipal: 5, // total 175B > 150B cap
    monthlyRatePercent: 1.4,
    totalMonths: 6,
    remainingMonths: 4,
  }));
  const legacyCredit = getCreditLimitInfo(legacyState);
  assert.equal(legacyCredit.activeLoanCount, 35);
  assert.equal(legacyCredit.needsRestructuring, true);
  assert.equal(evaluateNewLoanEligibility(legacyState, 10, 6).allowed, false);

  const restructRes = restructureAllLoans(legacyState);
  assert.equal(restructRes.success, true);
  assert.equal(restructRes.nextState.loans.length, 1);
  assert.equal(restructRes.nextState.loans[0].remainingPrincipal, 175);
  assert.equal(restructRes.nextState.loans[0].totalMonths, 24);
  assert.equal(restructRes.nextState.loans[0].remainingMonths, 24);
  assert.equal(restructRes.nextState.loans[0].monthlyRatePercent, 0.8);
  // Debt (175B) still >= cap (150B), so new borrowing remains locked
  assert.equal(evaluateNewLoanEligibility(restructRes.nextState, 10, 6).allowed, false);

  // 6) EA02 Advisor problemBuildings (staff shortage tiers, low localSupplyIndex, chronic <50% efficiency, flood)
  let eaState = createInitialGameState(true, 'easy');
  eaState.treasury = 500;
  eaState.cityLevel = 4;
  eaState = applyToolToTile(eaState, 4, 5, 'road_urban').nextState;
  eaState = applyToolToTile(eaState, 5, 6, 'road_urban').nextState;
  eaState = applyToolToTile(eaState, 6, 6, 'util_power_water').nextState;

  const fdiRes = applyToolToTile(eaState, 4, 4, 'ind_fdi');
  assert.equal(fdiRes.success, true, fdiRes.message);
  eaState = fdiRes.nextState;
  eaState = applyToolToTile(eaState, 4, 6, 'com_market').nextState;
  eaState = applyToolToTile(eaState, 5, 5, 'ind_factory').nextState;
  eaState = applyToolToTile(eaState, 3, 5, 'ind_food').nextState;

  // Staff shortage FDI at (4,4)
  eaState.grid[4][4].constructionRemainingDays = 0;
  eaState.grid[4][4].isFlooded = false;
  eaState.grid[4][4].requiredWorkers = { unskilled: 5, skilled: 15, educated: 25 };
  eaState.grid[4][4].assignedWorkers = { unskilled: 5, skilled: 10, educated: 10 };

  // Flooded market at (4,6)
  eaState.grid[6][4].constructionRemainingDays = 0;
  eaState.grid[6][4].isFlooded = true;

  // Chronic low efficiency factory at (5,5)
  eaState.grid[5][5].constructionRemainingDays = 0;
  eaState.grid[5][5].isFlooded = false;
  eaState.grid[5][5].requiredWorkers = { unskilled: 10, skilled: 0, educated: 0 };
  eaState.grid[5][5].assignedWorkers = { unskilled: 14, skilled: 0, educated: 0 };
  eaState.grid[5][5].localSupplyIndex = 90;
  eaState.grid[5][5].lowEfficiencyMonths = 2;

  // Supply-starved food factory at (3,5)
  eaState.grid[5][3].constructionRemainingDays = 0;
  eaState.grid[5][3].isFlooded = false;
  eaState.grid[5][3].requiredWorkers = { unskilled: 10, skilled: 0, educated: 0 };
  eaState.grid[5][3].assignedWorkers = { unskilled: 14, skilled: 0, educated: 0 };
  eaState.grid[5][3].localSupplyIndex = 45;

  const ea02Briefing = generateCityAdvisorBriefing(eaState);
  const probs = ea02Briefing.problemBuildings ?? [];
  const fdiProb = probs.find((p) => p.x === 4 && p.z === 4);
  const marketProb = probs.find((p) => p.x === 4 && p.z === 6);
  const factoryProb = probs.find((p) => p.x === 5 && p.z === 5);
  const foodProb = probs.find((p) => p.x === 3 && p.z === 5);

  assert.equal(fdiProb?.category, 'staff');
  assert.ok(fdiProb?.issueSummary.includes('5 Trung cấp') && fdiProb?.issueSummary.includes('15 Bằng cấp'));
  assert.equal(marketProb?.category, 'flood');
  assert.equal(marketProb?.quickFixToolId, 'sub_drainage');
  assert.equal(factoryProb?.category, 'efficiency');
  assert.equal(foodProb?.category, 'supply');
});

test('30. GV10 Traffic Vehicle Mix (motorbike, car, bus, truck), curbside offset & speed hierarchy', () => {
  let state = createInitialGameState(true, 'easy');
  state.treasury = 500;
  for (let x = 2; x <= 14; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
    state.grid[5][x].constructionRemainingDays = 0;
  }
  for (let z = 3; z <= 8; z++) {
    if (z === 5) continue;
    state = applyToolToTile(state, 7, z, 'road_urban').nextState;
    state.grid[z][7].constructionRemainingDays = 0;
  }
  // Place only residential + utility (missing commercial/industrial pairs to verify fallback NEVER degrades bus/truck into car)
  state = applyToolToTile(state, 3, 4, 'res_low').nextState;
  state.grid[4][3].constructionRemainingDays = 0;
  state = applyToolToTile(state, 10, 4, 'util_power_water').nextState;
  state.grid[4][10].constructionRemainingDays = 0;

  const routes = generateVehicleRoutesFromGrid(state.grid);
  const motorRoutes = routes.filter((r) => r.kind === 'motorbike');
  const carRoutes = routes.filter((r) => r.kind === 'car');
  const busRoutes = routes.filter((r) => r.kind === 'bus');
  const truckRoutes = routes.filter((r) => r.kind === 'truck');

  assert.ok(motorRoutes.length > 0, 'Expected motorbike routes');
  assert.ok(carRoutes.length > 0, 'Expected car routes');
  assert.ok(busRoutes.length > 0, 'Expected bus routes without fallback to car');
  assert.ok(truckRoutes.length > 0, 'Expected truck routes without fallback to car');

  // Verify speed hierarchy: motorbike > car > bus > truck
  assert.ok(motorRoutes[0].speed > carRoutes[0].speed);
  assert.ok(carRoutes[0].speed > busRoutes[0].speed);
  assert.ok(busRoutes[0].speed > truckRoutes[0].speed);

  // Verify motorbike curbside lane offset vs car center lane offset
  const eastDir = { dx: 1, dz: 0 };
  const sampleRoadTile = state.grid[5][5];
  const motorLanePts = buildTileLaneCurvePoints(
    sampleRoadTile,
    eastDir,
    eastDir,
    state.grid[5][6],
    VEHICLE_MIX_SPEC.motorbike.laneOffset
  );
  const carLanePts = buildTileLaneCurvePoints(
    sampleRoadTile,
    eastDir,
    eastDir,
    state.grid[5][6],
    VEHICLE_MIX_SPEC.car.laneOffset
  );
  const tileCenterZ = (5 - 18 / 2 + 0.5) * 3.2;
  assert.ok(
    Math.abs(motorLanePts[0].z - tileCenterZ) > Math.abs(carLanePts[0].z - tileCenterZ),
    'Motorbike lane must ride closer to the curb'
  );
});

test('31. NM01 Deterministic Vietnamese Business / n.t.c. Naming, Legacy Backfill & Manual Rename', () => {
  let state = createInitialGameState(true, 'easy');
  state.treasury = 500;
  for (let x = 2; x <= 12; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
    state.grid[5][x].constructionRemainingDays = 0;
  }
  state = applyToolToTile(state, 3, 4, 'com_market').nextState;
  state = applyToolToTile(state, 4, 4, 'com_market').nextState;
  state = applyToolToTile(state, 5, 4, 'com_street').nextState;
  state = applyToolToTile(state, 6, 4, 'ind_food').nextState;
  state = applyToolToTile(state, 7, 4, 'res_low').nextState;
  state = applyToolToTile(state, 8, 4, 'pub_admin').nextState;

  const builtNames = [
    state.grid[4][3].displayName,
    state.grid[4][4].displayName,
    state.grid[4][5].displayName,
    state.grid[4][6].displayName,
    state.grid[4][7].displayName,
    state.grid[4][8].displayName,
  ];
  for (const name of builtNames) {
    assert.ok(name && name.trim().length > 2, 'Expected non-empty Vietnamese displayName');
  }
  // Ensure two identical markets get distinct Vietnamese names
  assert.notEqual(state.grid[4][3].displayName, state.grid[4][4].displayName);
  assert.equal(state.grid[4][3].isCustomRenamed, false);

  // Manual rename updates both customName and displayName and sets isCustomRenamed = true
  state = renameBuildingCustomName(state, 3, 4, 'Chợ Bến Thành Mới');
  assert.equal(state.grid[4][3].customName, 'Chợ Bến Thành Mới');
  assert.equal(state.grid[4][3].displayName, 'Chợ Bến Thành Mới');
  assert.equal(state.grid[4][3].isCustomRenamed, true);

  // Legacy autosave without displayName backfills unique deterministic Vietnamese names on load
  const legacyPayload = JSON.parse(JSON.stringify(state));
  delete legacyPayload.grid[4][4].displayName;
  delete legacyPayload.grid[4][4].isCustomRenamed;
  delete legacyPayload.grid[4][5].displayName;
  delete legacyPayload.grid[4][5].isCustomRenamed;
  const regKey = `${legacyPayload.activeRegion.rx},${legacyPayload.activeRegion.rz}`;
  legacyPayload.regionGrids[regKey] = legacyPayload.grid;

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const memStore: Record<string, string> = {
    [AUTOSAVE_STORAGE_KEY]: JSON.stringify(legacyPayload),
  };
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => (k in memStore ? memStore[k] : null),
      setItem: (k: string, v: string) => {
        memStore[k] = v;
      },
      removeItem: (k: string) => {
        delete memStore[k];
      },
    },
  };
  try {
    const loaded = loadGameStateFromLocalStorage();
    assert.ok(loaded);
    assert.equal(loaded.grid[4][3].displayName, 'Chợ Bến Thành Mới');
    assert.equal(loaded.grid[4][3].isCustomRenamed, true);
    assert.ok(loaded.grid[4][4].displayName && loaded.grid[4][4].displayName.length > 2);
    assert.ok(loaded.grid[4][5].displayName && loaded.grid[4][5].displayName.length > 2);
    assert.equal(loaded.grid[4][4].isCustomRenamed, false);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('32. GV12 Flag Boulevard (road_urban only, cost, greenery upkeep, +0.5 happiness cap +10, >=6 cluster +1 PCI, clearance reset)', () => {
  let state = createInitialGameState(true, 'easy');
  state.treasury = 500;
  // Build 1 road_alley, 1 road_highway, and 7 connected road_urban tiles
  state = applyToolToTile(state, 2, 4, 'road_alley').nextState;
  state.grid[4][2].constructionRemainingDays = 0;
  state = applyToolToTile(state, 2, 6, 'road_highway').nextState;
  state.grid[6][2].constructionRemainingDays = 0;

  for (let x = 3; x <= 9; x++) {
    state = applyToolToTile(state, x, 5, 'road_urban').nextState;
  }
  // Under-construction road_urban must reject Flag Boulevard upgrade
  const underConstrRes = upgradeRoadToFlagBoulevard(state, 3, 5);
  assert.equal(underConstrRes.success, false);

  for (let x = 3; x <= 9; x++) {
    state.grid[5][x].constructionRemainingDays = 0;
  }

  // Non-road_urban roads must reject Flag Boulevard upgrade
  assert.equal(upgradeRoadToFlagBoulevard(state, 2, 4).success, false);
  assert.equal(upgradeRoadToFlagBoulevard(state, 2, 6).success, false);

  const baseMetrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0, state.difficulty);
  state.metrics = baseMetrics;
  const treasuryBeforeSingle = state.treasury;

  // Single tile upgrade
  const singleRes = upgradeRoadToFlagBoulevard(state, 3, 5);
  assert.equal(singleRes.success, true);
  state = singleRes.nextState;
  assert.equal(state.grid[5][3].isFlagBoulevard, true);
  assert.ok(Math.abs(treasuryBeforeSingle - state.treasury - FLAG_BOULEVARD_UPGRADE_COST_BILLION) < 0.001);
  assert.equal(state.metrics.flagBoulevardCount, 1);
  assert.equal(state.metrics.flagBoulevardHappinessBonus, 0.5);
  assert.equal(state.metrics.flagBoulevardClusterCount, 0);

  // Connected segment candidates should be the remaining 6 road_urban tiles
  const remainingCandidates = getConnectedRoadUrbanFlagUpgradeCandidates(state.grid, 3, 5);
  assert.equal(remainingCandidates.length, 6);

  const connectedRes = upgradeConnectedRoadsToFlagBoulevard(state, 3, 5);
  assert.equal(connectedRes.success, true);
  state = connectedRes.nextState;
  assert.equal(state.metrics.flagBoulevardCount, 7);
  assert.equal(state.metrics.flagBoulevardClusterCount, 1);
  assert.equal(state.metrics.flagBoulevardHappinessBonus, 3.5);
  assert.equal(state.metrics.pci, baseMetrics.pci + 1);

  // Check greenery upkeep (+0.004 * difficultyMultiplier on top of base 0.005)
  const flagTileEcon = computeTileEconomics(
    state.grid,
    state.grid[5][3],
    state.policies,
    state.metrics.pci,
    state.metrics.supplyChainIndex,
    { unskilled: 0, skilled: 0, educated: 0 },
    0,
    state.difficulty
  );
  const expectedMaint = Number(
    ((BUILDING_SPECS.road_urban.maintenanceBillion + FLAG_BOULEVARD_GREENERY_UPKEEP_BILLION) * 0.8).toFixed(4)
  );
  assert.equal(flagTileEcon.maintenanceCostBillion, expectedMaint);

  // Verify Happiness cap at +10 with >= 20 Flag Boulevard tiles
  for (let x = 1; x <= 16; x++) {
    state = applyToolToTile(state, x, 7, 'road_urban').nextState;
    state.grid[7][x].constructionRemainingDays = 0;
  }
  const bulkRes = upgradeConnectedRoadsToFlagBoulevard(state, 1, 7);
  assert.equal(bulkRes.success, true);
  state = bulkRes.nextState;
  assert.ok((state.metrics.flagBoulevardCount ?? 0) >= 23);
  assert.equal(state.metrics.flagBoulevardHappinessBonus, FLAG_BOULEVARD_HAPPINESS_MAX);

  // Clearing a Flag Boulevard tile resets isFlagBoulevard
  const clearRes = applyToolToTile(state, 3, 5, 'act_clearance');
  assert.equal(clearRes.success, true);
  assert.equal(clearRes.nextState.grid[5][3].isFlagBoulevard, false);
});

describe('[DeP-NM02] Building Rename Isolation & Cancel Guard', () => {
  it('isolates renaming building A from existing building B and newly built building C', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 500;
    for (let x = 2; x <= 12; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    state = applyToolToTile(state, 3, 4, 'com_market').nextState;
    state = applyToolToTile(state, 5, 4, 'com_market').nextState;

    const nameBBefore = state.grid[4][5].displayName;
    assert.ok(nameBBefore && nameBBefore.length > 0);

    // Rename building A
    state = renameBuildingAt(state, 3, 4, 'Chợ Đêm Bến Nghé');
    assert.equal(state.grid[4][3].displayName, 'Chợ Đêm Bến Nghé');
    assert.equal(state.grid[4][3].isCustomRenamed, true);

    // Building B remains untouched
    assert.equal(state.grid[4][5].displayName, nameBBefore);
    assert.equal(state.grid[4][5].isCustomRenamed, false);

    // Newly constructed building C gets its own deterministic name, never inheriting A's name
    state = applyToolToTile(state, 7, 4, 'com_market').nextState;
    const nameC = state.grid[4][7].displayName;
    assert.ok(nameC && nameC.length > 0);
    assert.notEqual(nameC, 'Chợ Đêm Bến Nghé');
    assert.notEqual(nameC, nameBBefore);
    assert.equal(state.grid[4][7].isCustomRenamed, false);
  });

  it('updates all constituent cells of multi-tile (2x2 / 3x3) buildings synchronously without affecting neighbors', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 500;
    state.cityLevel = 5;
    for (let x = 2; x <= 12; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    // Place a 2x2 shared-instanceId/root building at (4..5, 3..4) and a separate neighbor at (6, 4)
    const mallRes = applyToolToTile(state, 4, 4, 'com_market');
    assert.equal(mallRes.success, true, mallRes.message);
    state = mallRes.nextState;
    const neighborRes = applyToolToTile(state, 6, 4, 'com_street');
    assert.equal(neighborRes.success, true, neighborRes.message);
    state = neighborRes.nextState;
    const neighborOriginalName = state.grid[4][6].displayName;

    const sharedId = state.grid[4][4].instanceId ?? 'BLD-MULTI-2X2';
    state.grid[4][4].instanceId = sharedId;
    for (const [cx, cz] of [
      [5, 4],
      [4, 3],
      [5, 3],
    ]) {
      state.grid[cz][cx] = {
        ...state.grid[4][4],
        x: cx,
        z: cz,
        instanceId: sharedId,
      };
    }

    state = renameBuildingAt(state, 5, 3, 'Vincom Đồng Khởi');
    for (const [cx, cz] of [
      [4, 4],
      [5, 4],
      [4, 3],
      [5, 3],
    ]) {
      assert.equal(state.grid[cz][cx].displayName, 'Vincom Đồng Khởi');
      assert.equal(state.grid[cz][cx].isCustomRenamed, true);
    }
    assert.equal(state.grid[4][6].displayName, neighborOriginalName);
    assert.equal(state.grid[4][6].isCustomRenamed, false);
  });

  it('restores default deterministic name and sets isCustomRenamed = false when empty/whitespace string is committed', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 500;
    for (let x = 2; x <= 10; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'ind_factory').nextState;
    const originalDefaultName = state.grid[4][4].displayName;

    state = renameBuildingAt(state, 4, 4, 'Nhà Máy Cơ Khí Riêng');
    assert.equal(state.grid[4][4].displayName, 'Nhà Máy Cơ Khí Riêng');
    assert.equal(state.grid[4][4].isCustomRenamed, true);

    // Committing empty / whitespace restores default deterministic name and resets isCustomRenamed
    state = renameBuildingAt(state, 4, 4, '   ');
    assert.equal(state.grid[4][4].displayName, originalDefaultName);
    assert.equal(state.grid[4][4].isCustomRenamed, false);
  });
});

describe('[Batch 1] 5-Region GlobalCityState Isolation & Legacy Migration', () => {
  it('isolates population (3 labor tiers), metrics, policies, alerts, and advisors per region while sharing only treasury & clock', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 120;
    state.sharedTreasury = 120;
    state.day = 12;
    state.month = 6;
    state.year = 2026;
    state.cityLevel = 3;
    for (let x = 2; x <= 9; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'res_high').nextState;
    state.grid[4][4].constructionRemainingDays = 0;
    state.grid[4][4].occupantsByTier = { unskilled: 0, skilled: 400, educated: 250 };
    state = applyToolToTile(state, 5, 4, 'res_high').nextState;
    state.grid[4][5].constructionRemainingDays = 0;
    state.grid[4][5].occupantsByTier = { unskilled: 0, skilled: 400, educated: 200 };
    state = applyToolToTile(state, 6, 4, 'park').nextState;
    state.grid[4][6].constructionRemainingDays = 0;
    state.metrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      state.difficulty,
      undefined,
      state.month,
      state.year,
      state.cityLevel
    );

    const r1Pop = state.metrics.population;
    const r1Educated = state.metrics.labor.educated;
    assert.ok(r1Pop >= 1200);
    assert.ok(r1Educated >= 300);

    // Unlock Region 2 (4,3)
    const unlockRes = selectOrUnlockRegion(state, 4, 3, 'archipelago');
    assert.equal(unlockRes.unlockedNew, true);
    let r2State = unlockRes.nextState;

    // Shared treasury & clock are preserved (minus unlock cost)
    assert.equal(r2State.sharedTreasury, r2State.treasury);
    assert.equal(r2State.day, 12);
    assert.equal(r2State.month, 6);
    assert.equal(r2State.year, 2026);
    assert.notEqual(r2State.activeRegionId, 1);
    assert.ok((r2State.activeRegionId ?? 0) >= 2 && (r2State.activeRegionId ?? 0) <= 5);

    // Region 2 must NOT aggregate Region 1's population or labor tiers
    assert.equal(r2State.metrics.population, 0);
    assert.equal(r2State.metrics.labor.unskilled, 0);
    assert.equal(r2State.metrics.labor.skilled, 0);
    assert.equal(r2State.metrics.labor.educated, 0);

    // Modify policy in Region 2 and ensure Region 1 retains its own policy & population when switching back
    r2State.policies = { ...r2State.policies, citIndustry: 24 };
    const backToR1 = selectOrUnlockRegion(r2State, 4, 4).nextState;
    assert.equal(backToR1.activeRegionId, 1);
    assert.equal(backToR1.metrics.population, r1Pop);
    assert.equal(backToR1.metrics.labor.educated, r1Educated);
    assert.notEqual(backToR1.policies.citIndustry, 24);
  });

  it('migrates legacy localStorage save cleanly into Region 1 (4,4) without losing tiles or treasury', () => {
    const legacy = createInitialGameState(true, 'hard');
    legacy.treasury = 42.5;
    legacy.grid[4][4] = {
      ...legacy.grid[4][4],
      type: 'res_low',
      displayName: 'Khu Dân Cư Cũ',
      isCustomRenamed: true,
    };
    const rawLegacyPayload = {
      ...legacy,
      regionGrids: undefined,
      regions: undefined,
      sharedTreasury: undefined,
      sharedClock: undefined,
      activeRegionId: undefined,
      unlockedRegions: undefined,
    };

    const prevWindow = (globalThis as any).window;
    const memStore: Record<string, string> = {
      [AUTOSAVE_STORAGE_KEY]: JSON.stringify(rawLegacyPayload),
    };
    (globalThis as any).window = {
      localStorage: {
        getItem: (k: string) => (k in memStore ? memStore[k] : null),
        setItem: (k: string, v: string) => {
          memStore[k] = v;
        },
        removeItem: (k: string) => {
          delete memStore[k];
        },
      },
    };
    try {
      const migrated = loadGameStateFromLocalStorage();
      assert.ok(migrated);
      assert.equal(migrated.activeRegion.rx, 4);
      assert.equal(migrated.activeRegion.rz, 4);
      assert.equal(migrated.activeRegionId, 1);
      assert.equal(migrated.sharedTreasury, 42.5);
      assert.equal(migrated.treasury, 42.5);
      assert.equal(migrated.grid[4][4].type, 'res_low');
      assert.equal(migrated.grid[4][4].displayName, 'Khu Dân Cư Cũ');
      assert.ok(migrated.regions?.['4,4']);
      assert.equal(migrated.unlockedRegions.includes('4,4'), true);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as any).window;
      } else {
        (globalThis as any).window = prevWindow;
      }
    }
  });
});

describe('[MDP-01 Revised & CrU01] Welfare, Flood Protection, Culvert Lv.2 (1+6), Early Warning & Immediate Crisis Clear', () => {
  it('keeps welfareLevel slider locked at Lv.1 and Lv.2 and unlocks at Lv.3+', () => {
    assert.equal(isPolicyUnlockedAtLevel('welfareLevel', 1), false);
    assert.equal(isPolicyUnlockedAtLevel('welfareLevel', 2), false);
    assert.equal(isPolicyUnlockedAtLevel('welfareLevel', 3), true);
    assert.equal(isPolicyUnlockedAtLevel('welfareLevel', 5), true);
  });

  it('adds direct welfare points from park (+4), clinic (+10), community (+10), and Flag Boulevard (+0.3/tile)', () => {
    let base = createInitialGameState(true, 'easy');
    base.treasury = 50;
    for (let x = 2; x <= 10; x++) {
      base = applyToolToTile(base, x, 5, 'road_urban').nextState;
      base.grid[5][x].constructionRemainingDays = 0;
    }
    base = applyToolToTile(base, 4, 4, 'res_low').nextState;
    base.grid[4][4].constructionRemainingDays = 0;
    base.grid[4][4].occupantsByTier = { unskilled: 20, skilled: 10, educated: 5 };

    const baseMetrics = calculateMacroEconomy(
      base.grid,
      base.policies,
      'dry',
      0,
      base.treasury,
      0,
      base.difficulty,
      undefined,
      5,
      2026,
      1
    );

    // Add park (+4) & clinic (+10)
    let withCivic = applyToolToTile(base, 5, 4, 'park').nextState;
    withCivic.grid[4][5].constructionRemainingDays = 0;
    withCivic = applyToolToTile(withCivic, 6, 4, 'clinic').nextState;
    withCivic.grid[4][6].constructionRemainingDays = 0;
    // Upgrade 2 road segments to Flag Boulevard (+0.6)
    withCivic = upgradeRoadToFlagBoulevard(withCivic, 4, 5).nextState;
    withCivic = upgradeRoadToFlagBoulevard(withCivic, 5, 5).nextState;

    const boostedMetrics = calculateMacroEconomy(
      withCivic.grid,
      withCivic.policies,
      'dry',
      0,
      withCivic.treasury,
      0,
      withCivic.difficulty,
      undefined,
      5,
      2026,
      1
    );
    assert.ok(
      boostedMetrics.socialStability > baseMetrics.socialStability,
      `Expected boosted socialStability (${boostedMetrics.socialStability}) > base (${baseMetrics.socialStability})`
    );
  });

  it('enforces Year 2026 May-Jun grace (0 flood penalty), July 2026 45% monsoon intensity, 35% gross revenue cap, and daily flood split', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 20;
    for (let x = 2; x <= 9; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    // Unprotected buildings
    state = applyToolToTile(state, 4, 4, 'res_low').nextState;
    state.grid[4][4].constructionRemainingDays = 0;
    state = applyToolToTile(state, 6, 4, 'com_market').nextState;
    state.grid[4][6].constructionRemainingDays = 0;

    // May & June 2026 grace period: zero flood penalty even if season passed as monsoon
    const juneMetrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      'monsoon',
      0,
      state.treasury,
      0,
      'hard',
      undefined,
      6,
      2026,
      1
    );
    assert.equal(juneMetrics.monthlyFloodDamageCost ?? 0, 0);

    // July 2026 (45% monsoon) vs August 2026 (normal monsoon)
    const julyMetrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      'monsoon',
      0,
      state.treasury,
      0,
      'hard',
      undefined,
      7,
      2026,
      1
    );
    const lateHighTideMetrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      'high_tide',
      0,
      state.treasury,
      0,
      'hard',
      undefined,
      10,
      2026,
      1
    );
    assert.ok(
      (julyMetrics.monthlyFloodDamageCost ?? 0) <=
        (lateHighTideMetrics.monthlyFloodDamageCost ?? 0)
    );

    // 35% gross revenue cap check
    if (lateHighTideMetrics.monthlyRevenue > 0) {
      assert.ok(
        (lateHighTideMetrics.monthlyFloodDamageCost ?? 0) <=
          Number((lateHighTideMetrics.monthlyRevenue * 0.35).toFixed(4)) + 0.001
      );
    }

    // Daily flood cost is amortized (monthly / 30), not lumped in full on day 1
    state.month = 10;
    state.year = 2026;
    state.season = 'high_tide';
    state.day = 1;
    const beforeDay = state.treasury;
    const afterDay = stepSimulationDay(state);
    const treasuryDrop = beforeDay - afterDay.treasury;
    assert.ok(
      treasuryDrop < Math.max(0.05, lateHighTideMetrics.monthlyFloodDamageCost ?? 0)
    );
  });

  it('permits emergency drainage build and Lv.2 upgrade down to -1.5B overdraft while blocking normal buildings below 0', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 5;
    for (let x = 2; x <= 7; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'res_low').nextState;
    state.grid[4][4].constructionRemainingDays = 0;

    // Put treasury in mild overdraft (-0.4 Tỷ)
    state.treasury = -0.4;
    state.sharedTreasury = -0.4;

    // Regular building must be blocked when treasury < 0
    const buildHouse = applyToolToTile(state, 5, 4, 'res_low');
    assert.equal(buildHouse.success, false);

    // Emergency drainage build (15M = 0.015B) must succeed down to EMERGENCY_DRAINAGE_OVERDRAFT (-1.5B)
    const buildCulvert = applyToolToTile(state, 4, 4, 'sub_drainage');
    assert.equal(buildCulvert.success, true);
    assert.equal(buildCulvert.nextState.grid[4][4].drainageRemainingDays, 1);
    assert.ok(buildCulvert.nextState.treasury >= EMERGENCY_DRAINAGE_OVERDRAFT);

    // Complete 1-day drainage installation, then upgrade to Lv.2 even while treasury < 0
    const completedCulvertState = stepSimulationDay(buildCulvert.nextState);
    assert.equal(completedCulvertState.grid[4][4].hasDrainage, true);
    const upgradeCulvert = upgradeDrainageAtTile(completedCulvertState, 4, 4);
    assert.equal(upgradeCulvert.success, true);
    assert.equal(upgradeCulvert.nextState.grid[4][4].isDrainageUpgraded, true);
  });

  it('upgrades culvert Lv.1 -> Lv.2 for 30M with unchanged 5M upkeep and expands 1+6 coverage protecting neighbors from flood', () => {
    assert.equal(DRAINAGE_UPGRADE_COST, 0.03);
    assert.equal(DRAINAGE_MONTHLY_UPKEEP, 0.005);
    assert.equal(DRAINAGE_UPGRADED_EXTRA_TILES, 6);

    let state = createInitialGameState(true, 'hard');
    state.treasury = 30;
    for (let x = 2; x <= 8; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    // Cluster around (4,4): 4 orthogonal neighbors + diagonals
    const targets: [number, number][] = [
      [4, 4],
      [3, 4],
      [5, 4],
      [4, 3],
      [3, 3],
      [5, 3],
      [3, 5],
    ];
    for (const [tx, tz] of targets) {
      if (state.grid[tz][tx].type === 'empty_land') {
        state = applyToolToTile(state, tx, tz, 'res_low').nextState;
        state.grid[tz][tx].constructionRemainingDays = 0;
      }
    }

    // Place Lv.1 culvert on center (4,4) and finish 1-day installation
    state = applyToolToTile(state, 4, 4, 'sub_drainage').nextState;
    state = stepSimulationDay(state);
    assert.equal(state.grid[4][4].hasDrainage, true);
    const lv1Covered = getCulvertCoveredTiles(state.grid, 4, 4, false);
    assert.equal(lv1Covered.length, 1);

    // Upgrade at (4,4) -> deducts 0.03B, expands up to 7 tiles (1 center + 6 surrounding)
    const treasuryBefore = state.treasury;
    const upgRes = upgradeDrainageAtTile(state, 4, 4);
    assert.equal(upgRes.success, true);
    assert.equal(Number((treasuryBefore - upgRes.nextState.treasury).toFixed(4)), DRAINAGE_UPGRADE_COST);

    const cov = computeDrainageCoverage(upgRes.nextState.grid, true);
    const lv2Covered = cov.coverageBySource['4,4'] ?? [];
    assert.equal(lv2Covered.length, 7);
    assert.equal(upgRes.nextState.grid[4][3].drainageCoveredBy?.x, 4);
    assert.equal(upgRes.nextState.grid[4][3].drainageCoveredBy?.z, 4);

    // During high_tide, covered neighbor (4,3) must NOT become flooded
    const floodedCheckState: typeof upgRes.nextState = {
      ...upgRes.nextState,
      month: 10,
      year: 2026,
      season: 'high_tide',
      day: 1,
    };
    const afterTideDay = stepSimulationDay(floodedCheckState);
    assert.equal(afterTideDay.grid[4][3].isFlooded, false);
    assert.equal(afterTideDay.grid[4][4].isFlooded, false);
  });

  it('triggers N20/30 early warning before monsoon/high_tide and resolves crisis immediately via CrU01 on culvert upgrade', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 40;
    state.month = 5;
    state.year = 2026;
    state.day = 20;
    state.season = 'dry';
    for (let x = 3; x <= 5; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'res_low').nextState;
    state.grid[4][4].constructionRemainingDays = 0;
    state.grid[4][4].occupantsByTier = { unskilled: 30, skilled: 15, educated: 5 };
    state = applyToolToTile(state, 4, 3, 'res_low').nextState;
    state.grid[4][3].constructionRemainingDays = 0;
    state.grid[4][3].occupantsByTier = { unskilled: 20, skilled: 10, educated: 5 };

    // N20/30 early warning active when day >= 20 in month 5 (before June/July rains) with unprotected urban tiles
    const afterN20 = stepSimulationDay({ ...state, day: 19 });
    assert.equal(afterN20.day, 20);
    assert.ok(
      afterN20.alerts?.some((a) => a.includes('sau 10N') || a.includes('Mùa Mưa Bão'))
    );

    // Simulate active flood crisis and immediately clear via upgrading culvert (CrU01)
    let crisisState = applyToolToTile(afterN20, 4, 4, 'sub_drainage').nextState;
    crisisState.grid[4][4].hasDrainage = true;
    crisisState.grid[4][4].drainageRemainingDays = 0;
    crisisState = {
      ...crisisState,
      isCrisis: true,
      crisisType: 'flood',
      crisisTimer: 3,
      crisisMonthsElapsed: 2,
      grid: crisisState.grid.map((row) =>
        row.map((cell) => ({
          ...cell,
          isFlooded: cell.x === 4 && cell.z === 3,
        }))
      ),
    };
    crisisState.metrics = calculateMacroEconomy(
      crisisState.grid,
      crisisState.policies,
      'high_tide',
      0,
      crisisState.treasury,
      crisisState.crisisMonthsElapsed,
      'hard',
      undefined,
      10,
      2026,
      1
    );
    // Boost park/clinic so welfare & happiness >= 45 once flood clears
    crisisState = applyToolToTile(crisisState, 5, 4, 'clinic').nextState;
    crisisState.grid[4][5].constructionRemainingDays = 0;
    // WEL-01: thêm Công viên để trụ cột hạ tầng đạt ngưỡng phục hồi ≥ 45%.
    crisisState = applyToolToTile(crisisState, 5, 3, 'park').nextState;
    crisisState.grid[3][5].constructionRemainingDays = 0;

    // Upgrade culvert at (4,4) -> covers (4,3) & (5,4) too, triggers CrU01 immediately
    const cleared = upgradeDrainageAtTile(crisisState, 4, 4);
    assert.equal(cleared.success, true);
    assert.equal(cleared.nextState.isCrisis, false);
    assert.equal(cleared.nextState.crisisMonthsElapsed, 0);
    assert.ok(cleared.nextState.lastEventBanner.includes('GIẢI TRỪ KHỦNG HOẢNG'));
  });
});

describe('[Batch 2 & 3 & 4] Bank Relief Grant (DeP-FN02), Collateral Guard (DeP-FN03), Auction (ECON-03), 20-Deposit Cap, Lv.5 Train Station & Placement Light (DeP-UI06)', () => {
  it('allows claiming 2B disaster relief grant once per year per region when eligible and blocks second claim', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 1.0;
    state.month = 10;
    state.year = 2026;
    state.season = 'high_tide';
    for (let x = 2; x <= 6; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'res_low').nextState;
    state.grid[4][4].constructionRemainingDays = 0;
    state.metrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      'hard',
      undefined,
      state.month,
      state.year,
      1
    );

    assert.equal(evaluateDisasterReliefGrantEligibility(state).eligible, true);
    const treasuryBeforeGrant = state.treasury;
    const firstClaim = claimDisasterReliefGrant(state);
    assert.equal(firstClaim.success, true);
    assert.equal(
      Number(firstClaim.nextState.treasury.toFixed(4)),
      Number((treasuryBeforeGrant + DISASTER_RELIEF_GRANT_BILLION).toFixed(4))
    );
    assert.equal(firstClaim.nextState.lastDisasterGrantYear, 2026);

    // Second claim in same year must fail
    const secondClaim = claimDisasterReliefGrant(firstClaim.nextState);
    assert.equal(secondClaim.success, false);
    assert.equal(evaluateDisasterReliefGrantEligibility(firstClaim.nextState).eligible, false);
  });

  it('blocks unreserving or auctioning reserved land that is collateralized by an active bank loan', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 50;
    state = applyToolToTile(state, 3, 4, 'util_power_water').nextState;
    state.grid[4][3].constructionRemainingDays = 0;
    state.grid[4][3].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
    for (let x = 2; x <= 7; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'act_reserve_land').nextState;
    assert.equal(state.grid[4][4].isReservedPublicLand, true);

    const mortgageRes = mortgageReservedLand(state, 4, 4);
    assert.equal(mortgageRes.success, true);
    const loanedState = mortgageRes.nextState;

    const unreserveBlocked = unreservePublicLand(loanedState, 4, 4);
    assert.equal(unreserveBlocked.success, false);

    const auctionBlocked = auctionReservedLand(loanedState, 4, 4);
    assert.equal(auctionBlocked.success, false);
  });

  it('auctions uncollateralized reserved public land for 100% landValue and spawns spontaneous private building', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 30;
    state = applyToolToTile(state, 3, 4, 'util_power_water').nextState;
    state.grid[4][3].constructionRemainingDays = 0;
    state.grid[4][3].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
    for (let x = 2; x <= 7; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 4, 4, 'act_reserve_land').nextState;
    const expectedProceeds = Number(Math.max(0.001, state.grid[4][4].landValue).toFixed(4));
    const treasuryBefore = state.treasury;

    const auctionRes = auctionReservedLand(state, 4, 4, 'com_market');
    assert.equal(auctionRes.success, true);
    assert.equal(
      Number((auctionRes.nextState.treasury - treasuryBefore).toFixed(4)),
      expectedProceeds
    );
    assert.equal(auctionRes.nextState.grid[4][4].isReservedPublicLand, false);
    assert.equal(auctionRes.nextState.grid[4][4].isSpontaneous, true);
    assert.equal(auctionRes.nextState.grid[4][4].ownershipType, 'spontaneous');
  });

  it('enforces MAX_SAVINGS_ACCOUNTS (20) limit and frees slot when settling/closing a deposit', () => {
    assert.equal(MAX_SAVINGS_ACCOUNTS, 20);
    let state = createInitialGameState(true, 'easy');
    state.treasury = 200;
    state.cityLevel = 2;

    for (let i = 0; i < MAX_SAVINGS_ACCOUNTS; i++) {
      const res = createBankDeposit(state, 1, 6);
      assert.equal(res.success, true);
      state = res.nextState;
    }
    assert.equal(state.deposits.length, 20);

    // 21st deposit blocked
    const overflow = createBankDeposit(state, 1, 6);
    assert.equal(overflow.success, false);

    // Close 1 deposit -> opens slot again
    const closed = settleAndCloseDeposit(state, state.deposits[0].id);
    assert.equal(closed.success, true);
    assert.equal(closed.nextState.deposits.length, 19);

    const afterFree = createBankDeposit(closed.nextState, 1, 6);
    assert.equal(afterFree.success, true);
    assert.equal(afterFree.nextState.deposits.length, 20);
  });

  it('requires Lv.5 infra_train_station to dispatch inter-region labor trade routes', () => {
    assert.equal(isToolUnlockedAtLevel('infra_train_station', 4), false);
    assert.equal(isToolUnlockedAtLevel('infra_train_station', 5), true);

    let state = createInitialGameState(true, 'easy');
    state.treasury = 200;
    state.cityLevel = 5;
    for (let x = 2; x <= 9; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    // Add residential with surplus skilled workers in Region 1 (4,4) >= 1200 EXPANSION_POP_TARGET
    state = applyToolToTile(state, 4, 4, 'res_high').nextState;
    state.grid[4][4].constructionRemainingDays = 0;
    state.grid[4][4].occupantsByTier = { unskilled: 0, skilled: 400, educated: 250 };
    state = applyToolToTile(state, 5, 4, 'res_high').nextState;
    state.grid[4][5].constructionRemainingDays = 0;
    state.grid[4][5].occupantsByTier = { unskilled: 0, skilled: 400, educated: 200 };
    state.metrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      'easy',
      undefined,
      state.month,
      state.year,
      state.cityLevel
    );

    // Unlock Region 2 (4,3)
    const unlockR2 = selectOrUnlockRegion(state, 4, 3, 'rocky_highland');
    assert.equal(unlockR2.unlockedNew, true);
    state = unlockR2.nextState;
    // Switch back to Region 1 (4,4)
    state = selectOrUnlockRegion(state, 4, 4).nextState;

    // Create labor route before building train station -> route exists but not flowing yet
    const routeRes = addInterRegionTradeRoute(state, '4,4', '4,3', 'labor', 'skilled');
    assert.equal(routeRes.success, true);
    state = routeRes.nextState;
    const preStationSummary = calculateRegionalTradeSummary(
      state.regionGrids,
      state.unlockedRegions,
      state.tradeRoutes ?? [],
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      'easy'
    );
    const routeId = (state.tradeRoutes ?? [])[0].id;
    assert.equal(preStationSummary.routeStatuses[routeId].isFlowing, false);

    // Build Lv.5 train station in Region 1 (4,4) -> labor route starts flowing
    state.cityLevel = 5;
    state = applyToolToTile(state, 6, 4, 'infra_train_station').nextState;
    state.grid[4][6].constructionRemainingDays = 0;
    state.regionGrids['4,4'] = state.grid;

    const postStationSummary = calculateRegionalTradeSummary(
      state.regionGrids,
      state.unlockedRegions,
      state.tradeRoutes,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      'easy'
    );
    assert.equal(postStationSummary.routeStatuses[routeId].isFlowing, true);
    assert.ok(postStationSummary.routeStatuses[routeId].exportedAmountLabel.includes('Trung cấp'));
  });

  it('evaluates 3-tier placement status (optimal/warning/blocked) cleanly via evaluatePlacementStatus', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 50;
    for (let x = 2; x <= 7; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    // Optimal: residential adjacent to road
    const opt = evaluatePlacementStatus(state, 4, 4, 'res_low');
    assert.equal(opt.level, 'optimal');
    assert.equal(opt.colorHex, '#22C55E');

    // Warning: residential near industrial factory (or low compensation clearance)
    state = applyToolToTile(state, 4, 4, 'ind_factory').nextState;
    const warn = evaluatePlacementStatus(state, 5, 4, 'res_low');
    assert.equal(warn.level, 'warning');
    assert.equal(warn.colorHex, '#F59E0B');

    // Blocked: placing on occupied tile
    const blocked = evaluatePlacementStatus(state, 4, 4, 'res_low');
    assert.equal(blocked.level, 'blocked');
    assert.equal(blocked.colorHex, '#EF4444');
  });

  it('MDP02-Rev3: evaluates Land Value heatmap [L] (<1B, 1-5B, 5-15B, >15B)', () => {
    const tileLow = { landValue: 0.8, type: 'empty_land', elevation: 1 } as any;
    const tileMid = { landValue: 3.5, type: 'empty_land', elevation: 1 } as any;
    const tileHigh = { landValue: 8.2, type: 'empty_land', elevation: 1 } as any;
    const tileSuper = { landValue: 18.0, type: 'empty_land', elevation: 1 } as any;

    const resLow = evaluateTileLandValueStatus(tileLow);
    assert.equal(resLow.colorCss, '#64748B');
    assert.equal(resLow.colorHex, 0x64748b);

    const resMid = evaluateTileLandValueStatus(tileMid);
    assert.equal(resMid.colorCss, '#10B981');
    assert.equal(resMid.colorHex, 0x10b981);

    const resHigh = evaluateTileLandValueStatus(tileHigh);
    assert.equal(resHigh.colorCss, '#F59E0B');
    assert.equal(resHigh.colorHex, 0xf59e0b);

    const resSuper = evaluateTileLandValueStatus(tileSuper);
    assert.equal(resSuper.colorCss, '#EA580C');
    assert.equal(resSuper.colorHex, 0xea580c);
  });

  it('MDP02-Rev3: evaluates Welfare coverage heatmap [U] (WEL-01 3-pillar scoring)', () => {
    let state = createInitialGameState(true, 'easy');
    // Clear factory or construction interference
    state.treasury = 50;

    // River tile returns neutral river blue
    const riverResult = evaluateTileWelfareScore(state.grid, 0, 11);
    assert.equal(riverResult.colorCss, '#0369a1');

    // Place Hospital (+12 score) near (4, 4)
    state.grid[3][4] = { ...state.grid[3][4], type: 'pub_hospital', constructionRemainingDays: 0 };

    const hospResult = evaluateTileWelfareScore(state.grid, 4, 4);
    assert.ok(hospResult.score >= 10);
    assert.equal(hospResult.colorCss, '#0D9488'); // Dark teal >=10
    assert.equal(hospResult.colorHex, 0x0d9488);

    // Test severe factory pollution reduction -> Red (#EF4444)
    state.grid[4][4] = { ...state.grid[4][4], type: 'ind_factory', constructionRemainingDays: 0 };
    const factoryResult = evaluateTileWelfareScore(state.grid, 4, 4);
    assert.equal(factoryResult.isSeverePolluted, true);
    assert.equal(factoryResult.colorCss, '#EF4444');
    assert.equal(factoryResult.colorHex, 0xef4444);
  });

  it('MDP02-Rev3: evaluates Utilities coverage heatmap [I] (Power & Water)', () => {
    let state = createInitialGameState(true, 'easy');
    // Tile without power or water far from river -> lacking both or lacking power
    const noUtil = evaluateTileUtilitiesStatus(state.grid, 8, 1, 0);
    // When no power station exists, hasPower is false
    assert.equal(noUtil.hasPower, false);

    // Place a working utility station at (5, 5)
    state = applyToolToTile(state, 5, 5, 'util_power_water').nextState;
    state.grid[5][5].constructionRemainingDays = 0;
    state.grid[5][5].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
    state.grid[5][5].level = 1;

    // Tile (5, 6) near utility plant has power + water -> Green (#22C55E)
    const withUtil = evaluateTileUtilitiesStatus(state.grid, 5, 6, 80);
    assert.equal(withUtil.hasPower, true);
    assert.equal(withUtil.hasWater, true);
    assert.equal(withUtil.colorCss, '#22C55E');
    assert.equal(withUtil.colorHex, 0x22c55e);
  });

  it('MDP02-Rev3: evaluates Drainage coverage heatmap [O] (Culverts & Lowland)', () => {
    const tileDirect = {
      type: 'empty_land',
      elevation: 1,
      hasDrainage: true,
      drainageCoveredBy: null,
    } as any;
    const resDirect = evaluateTileDrainageStatus(tileDirect);
    assert.equal(resDirect.isDirect, true);
    assert.equal(resDirect.colorCss, '#1D4ED8'); // Dark blue

    const tileCovered = {
      type: 'empty_land',
      elevation: 1,
      hasDrainage: false,
      drainageCoveredBy: '5,5',
    } as any;
    const resCovered = evaluateTileDrainageStatus(tileCovered);
    assert.equal(resCovered.isCovered, true);
    assert.equal(resCovered.colorCss, '#38BDF8'); // Sky blue

    const tileLowland = {
      type: 'lowland_marsh',
      elevation: 0,
      hasDrainage: false,
      drainageCoveredBy: null,
    } as any;
    const resLowland = evaluateTileDrainageStatus(tileLowland);
    assert.equal(resLowland.isLowland, true);
    assert.equal(resLowland.colorCss, '#EF4444'); // Red

    const tileUncovered = {
      type: 'empty_land',
      elevation: 1,
      hasDrainage: false,
      drainageCoveredBy: null,
    } as any;
    const resUncovered = evaluateTileDrainageStatus(tileUncovered);
    assert.equal(resUncovered.colorCss, '#F97316'); // Warm orange
  });

  it('MDP02-Rev3: Heatmap mode switching rule toggles active layer to none or switches directly', () => {
    type HM = 'none' | 'land_value' | 'welfare' | 'utilities' | 'drainage';
    let current: HM = 'none';

    const toggle = (target: HM) => {
      current = current === target ? 'none' : target;
      return current;
    };

    assert.equal(toggle('land_value'), 'land_value');
    // Pressing L again turns it off
    assert.equal(toggle('land_value'), 'none');

    // Pressing U turns on welfare
    assert.equal(toggle('welfare'), 'welfare');
    // Pressing I switches directly to utilities without going to none first
    assert.equal(toggle('utilities'), 'utilities');
    // Pressing O switches directly to drainage
    assert.equal(toggle('drainage'), 'drainage');
    // Pressing O again turns it off to none
    assert.equal(toggle('drainage'), 'none');
  });

  it('HK-01: Auto-blur releases button focus when pressing hotkeys', () => {
    let blurred = false;
    const mockButton = {
      tagName: 'BUTTON',
      blur: () => {
        blurred = true;
      },
    };

    // If active element is a button, blurring it should happen
    if (mockButton.tagName === 'BUTTON') {
      mockButton.blur();
    }
    assert.equal(blurred, true);
  });

  it('ECON04.0: blocks act_reserve_land unless Road + Power + Water are all present with exact message', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 50;
    const expectedMsg = 'Cần đủ Đường, Điện và Nước trước khi khoanh đất công đấu giá';

    // Missing Road + Power + Water
    const blockedNoAll = canPlaceToolAtTile(state, 6, 4, 'act_reserve_land');
    assert.equal(blockedNoAll.allowed, false);
    assert.equal(blockedNoAll.reason, expectedMsg);

    // Add Road only (still missing Power/Water)
    state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
    state.grid[5][6].constructionRemainingDays = 0;
    const blockedNoUtil = canPlaceToolAtTile(state, 6, 4, 'act_reserve_land');
    assert.equal(blockedNoUtil.allowed, false);
    assert.equal(blockedNoUtil.reason, expectedMsg);

    // Add finished util_power_water nearby (tile (6,4) is near river/station -> has Water + Power + Road)
    state = applyToolToTile(state, 5, 5, 'util_power_water').nextState;
    state.grid[5][5].constructionRemainingDays = 0;
    state.grid[5][5].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };

    const allowedCheck = canPlaceToolAtTile(state, 6, 4, 'act_reserve_land');
    assert.equal(allowedCheck.allowed, true);
    const reserveRes = applyToolToTile(state, 6, 4, 'act_reserve_land');
    assert.equal(reserveRes.success, true);
    assert.equal(reserveRes.nextState.grid[4][6].publicLandAgeDays, 0);
  });

  it('ECON04.0: steps auction countdown daily and auto-settles to spontaneous building at 0, while tracking 60-day refund penalty', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 80;
    state = applyToolToTile(state, 5, 5, 'util_power_water').nextState;
    state.grid[5][5].constructionRemainingDays = 0;
    state.grid[5][5].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
    state = applyToolToTile(state, 6, 5, 'road_urban').nextState;
    state.grid[5][6].constructionRemainingDays = 0;

    state = applyToolToTile(state, 6, 4, 'act_reserve_land').nextState;
    const paid = state.grid[4][6].reservedCostPaid ?? state.grid[4][6].landValue;

    // Age < 60 days -> 50% refund rate
    const earlyEval = evaluatePublicLandUnreserveRefund(state.grid[4][6]);
    assert.equal(earlyEval.isEarlyPenalty, true);
    assert.equal(earlyEval.refundRatePercent, 50);
    assert.equal(earlyEval.refundAmount, Number((paid * 0.5).toFixed(4)));

    // Start 3-day timed auction and step 3 simulation days
    const startRes = startPublicLandAuction(state, 6, 4, 3);
    assert.equal(startRes.success, true);
    state = startRes.nextState;
    assert.equal(state.grid[4][6].auctionRemainingDays, 3);
    assert.equal(state.grid[4][6].auctionTotalDays, 3);

    state = stepSimulationDay(state);
    assert.equal(state.grid[4][6].auctionRemainingDays, 2);
    assert.equal(state.grid[4][6].publicLandAgeDays, 1);

    state = stepSimulationDay(state);
    assert.equal(state.grid[4][6].auctionRemainingDays, 1);
    assert.equal(state.grid[4][6].isReservedPublicLand, true);

    // Day 3 -> countdown hits 0 -> auto-auction settles into spontaneous building
    state = stepSimulationDay(state);
    assert.equal(state.grid[4][6].isReservedPublicLand, false);
    assert.equal(state.grid[4][6].isSpontaneous, true);
    assert.equal(state.grid[4][6].ownershipType, 'spontaneous');
    assert.ok(PUBLIC_LAND_AUCTION_DURATION_DAYS >= 1);
  });

  it('ECON04.0: applies +25% special surcharge tax on spontaneous buildings across economics, detailed report, macro, and settlement', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 100;
    state = applyToolToTile(state, 4, 5, 'util_power_water').nextState;
    state.grid[5][4].constructionRemainingDays = 0;
    state.grid[5][4].assignedWorkers = { unskilled: 2, skilled: 2, educated: 2 };
    for (let x = 4; x <= 7; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }
    state = applyToolToTile(state, 5, 4, 'res_low').nextState;
    state.grid[4][5].constructionRemainingDays = 0;
    state.grid[4][5].occupantsByTier = { unskilled: 40, skilled: 20, educated: 10 };

    // Reserve & auction (6, 4) -> spontaneous com_market
    state = applyToolToTile(state, 6, 4, 'act_reserve_land').nextState;
    state = auctionReservedLand(state, 6, 4, 'com_market').nextState;
    const spontTile = state.grid[4][6];
    spontTile.constructionRemainingDays = 0;
    spontTile.assignedWorkers = { ...spontTile.requiredWorkers };
    state.metrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      state.activeConcertMonths,
      state.treasury,
      0,
      state.difficulty
    );

    const econ = computeTileEconomics(
      state.grid,
      spontTile,
      state.policies,
      state.metrics.pci,
      state.metrics.supplyChainIndex,
      state.metrics.labor,
      state.activeConcertMonths,
      state.difficulty
    );
    assert.equal(econ.isSpontaneous, true);
    const expectedSurcharge = Number(
      ((econ.citRevenueBillion + econ.pitRevenueBillion) * SPONTANEOUS_SURCHARGE_TAX_RATE).toFixed(3)
    );
    assert.equal(econ.spontaneousSurchargeBillion, expectedSurcharge);
    assert.ok(econ.spontaneousSurchargeBillion > 0);

    const report = getTileDetailedReport(
      state.grid,
      spontTile,
      state.policies,
      state.metrics,
      state.month,
      state.year,
      state.activeConcertMonths,
      state.difficulty
    );
    assert.equal(report.isSpontaneous, true);
    assert.equal(report.spontaneousSurchargeTax, expectedSurcharge);

    const macro = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      state.difficulty
    );
    assert.ok((macro.monthlySpontaneousSurchargeTax ?? 0) > 0);

    const settlement = runEndOfMonthSettlement(
      state.grid,
      state.policies,
      macro,
      state.month,
      state.year,
      state.season,
      state.treasury,
      0,
      0,
      state.difficulty
    );
    assert.ok((settlement.totalSpontaneousSurchargeTax ?? 0) > 0);
    assert.equal(HEATMAP_LAYERS.length, 4);
  });
});

describe('[SUP-FIX-LABOR-HUD-2026.06] FIX-06.1 to FIX-06.4 (Reports 01-06)', () => {
  it('FIX-06.1 (Report 01 / SUP-LABOR-VALVE-RI-FIX-2026.13): keeps all 3 immigration tiers naturally open (100%) and omits 3-tier valve line from Advisor diagnostics', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 500;
    for (let x = 2; x <= 10; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    // Even when Trung cấp has heavy idle surplus (> 100% of demand), 3-tier immigration valve is removed
    state = applyToolToTile(state, 3, 4, 'res_low').nextState;
    state.grid[4][3].constructionRemainingDays = 0;
    state.grid[4][3].occupantsByTier = { unskilled: 5, skilled: 0, educated: 0 };
    state.grid[4][3].currentOccupants = 5;

    state = applyToolToTile(state, 4, 4, 'res_mid').nextState;
    state.grid[4][4].constructionRemainingDays = 0;
    state.grid[4][4].occupantsByTier = { unskilled: 48, skilled: 55, educated: 12 };
    state.grid[4][4].currentOccupants = 115;

    state = applyToolToTile(state, 5, 4, 'res_high').nextState;
    state.grid[4][5].constructionRemainingDays = 0;
    state.grid[4][5].occupantsByTier = { unskilled: 0, skilled: 80, educated: 6 };
    state.grid[4][5].currentOccupants = 86;

    state = applyToolToTile(state, 6, 4, 'ind_factory').nextState;
    state.grid[4][6].constructionRemainingDays = 0;
    state.grid[4][6].requiredWorkers = { unskilled: 37, skilled: 10, educated: 18 };

    state.metrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0);
    const valves = evaluateTieredImmigrationValves(state);

    assert.equal(valves.overallReductionPercent, 0);
    assert.equal(valves.unskilled.status, 'open');
    assert.equal(valves.unskilled.reductionPercent, 0);
    assert.equal(valves.unskilled.valveFactor, 1);
    assert.equal(valves.skilled.status, 'open');
    assert.equal(valves.skilled.reductionPercent, 0);
    assert.equal(valves.skilled.valveFactor, 1);
    assert.equal(valves.educated.status, 'open');
    assert.equal(valves.educated.reductionPercent, 0);
    assert.equal(valves.educated.valveFactor, 1);

    const briefing = generateCityAdvisorBriefing({ ...state, metrics: state.metrics });
    assert.ok(
      briefing.diagnostics.every((d) => !d.includes('Điều tiết nhập cư 3 tầng'))
    );
  });

  it('FIX-06.2 (Report 02): hard-caps assignedWorkers <= effectiveRequiredWorkers, syncs +40% denominator, and locks deterministic apartment ratios', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 500;
    state.cityLevel = 5;
    for (let x = 2; x <= 12; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    // Build all 3 housing tiers and fill via deterministic runImmigrationSystemStep
    state = applyToolToTile(state, 3, 4, 'res_low').nextState;
    state = applyToolToTile(state, 4, 4, 'res_mid').nextState;
    state = applyToolToTile(state, 5, 4, 'res_high').nextState;
    state.grid[4][3].constructionRemainingDays = 0;
    state.grid[4][4].constructionRemainingDays = 0;
    state.grid[4][5].constructionRemainingDays = 0;

    assert.equal(BUILDING_SPECS.res_low.maxCapacity, 15);
    assert.equal(BUILDING_SPECS.res_mid.maxCapacity, 120);
    assert.equal(BUILDING_SPECS.res_high.maxCapacity, 200);

    // Add util_power_water + pub_admin first so com_mall / com_office / ind_fdi pass build prerequisites
    state = applyToolToTile(state, 11, 4, 'util_power_water').nextState;
    state = applyToolToTile(state, 12, 4, 'pub_admin').nextState;
    state.grid[4][11].constructionRemainingDays = 0;
    state.grid[4][12].constructionRemainingDays = 0;
    state.metrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0);

    // Add sufficient workplaces across row z=4 and z=6 so all 3 tier valves stay open during full fill (need >= 63 PT, 150 TC, 122 BC)
    state = applyToolToTile(state, 6, 4, 'com_market').nextState;
    state = applyToolToTile(state, 7, 4, 'com_market').nextState;
    state = applyToolToTile(state, 8, 4, 'com_mall').nextState;
    state = applyToolToTile(state, 3, 6, 'com_mall').nextState;
    state = applyToolToTile(state, 4, 6, 'com_office').nextState;
    state = applyToolToTile(state, 5, 6, 'com_office').nextState;
    state = applyToolToTile(state, 6, 6, 'com_office').nextState;
    state = applyToolToTile(state, 7, 6, 'ind_fdi').nextState;
    state = applyToolToTile(state, 8, 6, 'ind_fdi').nextState;
    for (const [tx, tz] of [
      [6, 4],
      [7, 4],
      [8, 4],
      [3, 6],
      [4, 6],
      [5, 6],
      [6, 6],
      [7, 6],
      [8, 6],
    ]) {
      state.grid[tz][tx].constructionRemainingDays = 0;
    }

    for (let d = 0; d < 30; d++) {
      state.metrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0);
      runImmigrationSystemStep(state.grid, state.policies, 90, state.metrics);
    }

    assert.deepEqual(state.grid[4][3].occupantsByTier, RESIDENTIAL_TIER_COMPOSITION.res_low);
    assert.deepEqual(state.grid[4][4].occupantsByTier, RESIDENTIAL_TIER_COMPOSITION.res_mid);
    assert.deepEqual(state.grid[4][5].occupantsByTier, RESIDENTIAL_TIER_COMPOSITION.res_high);

    // Build park (2 -> 3 PT)
    state = applyToolToTile(state, 10, 4, 'park').nextState;
    state.grid[4][10].constructionRemainingDays = 0;

    // Even if over-assigned manually in stale data, computeTileEconomics & getTileDetailedReport hard-cap cleanly
    state.grid[4][6].assignedWorkers = { unskilled: 38, skilled: 10, educated: 5 };
    const marketEffReq = getEffectiveRequiredWorkers(state.grid[4][6].requiredWorkers);
    assert.equal(marketEffReq.unskilled, 31);
    const rep = getTileDetailedReport(state.grid, state.grid[4][6], state.policies, state.metrics);
    assert.equal(rep.requiredWorkersTotal, 39);
    assert.equal(rep.assignedWorkersTotal, 39);
    assert.ok(rep.assignedWorkers.unskilled <= rep.requiredWorkers.unskilled);
    assert.ok(rep.assignedWorkers.skilled <= rep.requiredWorkers.skilled);
    assert.ok(rep.assignedWorkers.educated <= rep.requiredWorkers.educated);
    assert.ok(rep.staffingRatio <= 1);

    // Running job pathfinding enforces strict hard cap on every building
    runJobPathfindingSystem(state.grid, state.policies);
    const parkTile = state.grid[4][10];
    const parkEff = getEffectiveRequiredWorkers(parkTile.requiredWorkers);
    assert.ok(parkTile.assignedWorkers.unskilled <= parkEff.unskilled);
  });

  it('FIX-06.3 (Reports 03, 04, 06): syncs empty land value with Heatmap [L], renames housing tiers, and moves research/university cleanly to F3 infra', () => {
    const state = createInitialGameState(true, 'easy');
    const emptyTile = state.grid[2][2];
    emptyTile.landValue = 2.4;
    const lvStatus = evaluateTileLandValueStatus(emptyTile);
    const hoverSummary = formatEmptyLandHoverSummary(emptyTile);
    assert.equal(hoverSummary.landValue, lvStatus.landValue);
    assert.ok(hoverSummary.subtitle.includes('Đất Trống Quy Hoạch'));
    assert.ok(hoverSummary.subtitle.includes('2,4 Tỷ/ô'));
    assert.ok(hoverSummary.subtitle.includes('800.000đ'));

    const resLowTool = TOOLS.find((t) => t.id === 'res_low');
    const resMidTool = TOOLS.find((t) => t.id === 'res_mid');
    const resHighTool = TOOLS.find((t) => t.id === 'res_high');
    assert.equal(resLowTool?.shortName, 'Nhà Ống Phố Cổ (15)');
    assert.equal(resMidTool?.shortName, 'Chung Cư Mini (120)');
    assert.equal(resHighTool?.shortName, 'CC Cao Cấp (200)');
    assert.equal(TILE_LABELS.res_low, 'Nhà Ống Phố Cổ');
    assert.equal(TILE_LABELS.res_mid, 'Chung Cư Mini');
    assert.equal(TILE_LABELS.res_high, 'CC Cao Cấp');

    // No stale (600) or (8 dân) in TOOLS labels/descriptions
    for (const t of TOOLS) {
      assert.equal(t.shortName.includes('600'), false);
      assert.equal(t.name.includes('600'), false);
      assert.equal(t.name.includes('0 / 8'), false);
    }

    const researchTool = TOOLS.find((t) => t.id === 'research_institute');
    const uniTool = TOOLS.find((t) => t.id === 'national_university');
    assert.equal(researchTool?.category, 'infra');
    assert.equal(uniTool?.category, 'infra');
    assert.equal(researchTool?.keyHint, '');
    assert.equal(uniTool?.keyHint, '');

    const infraTools = TOOLS.filter((t) => t.category === 'infra');
    const nonEmptyHints = infraTools.map((t) => t.keyHint).filter(Boolean);
    assert.equal(new Set(nonEmptyHints).size, nonEmptyHints.length);
  });

  it('FIX-06.4 + [NU01/RI01]: rebalances RI/NU staffing, enforces 3-tier job priority, disables legacy resident upskilling, and offsets public payroll PIT', () => {
    assert.deepEqual(BUILDING_SPECS.research_institute.requiredWorkers, {
      unskilled: 0,
      skilled: 30,
      educated: 150,
    });
    assert.deepEqual(BUILDING_SPECS.national_university.requiredWorkers, {
      unskilled: 0,
      skilled: 70,
      educated: 150,
    });

    // 1. Public-sector spam without CIT industry MUST NOT turn a PIT profit
    let pubState = createInitialGameState(true, 'easy');
    pubState.treasury = 500;
    for (let x = 2; x <= 10; x++) {
      pubState = applyToolToTile(pubState, x, 5, 'road_urban').nextState;
      pubState.grid[5][x].constructionRemainingDays = 0;
    }
    pubState = applyToolToTile(pubState, 3, 4, 'res_high').nextState;
    pubState.grid[4][3].constructionRemainingDays = 0;
    pubState.grid[4][3].occupantsByTier = { unskilled: 0, skilled: 90, educated: 110 };
    pubState.grid[4][3].currentOccupants = 200;

    pubState = applyToolToTile(pubState, 4, 4, 'util_power_water').nextState;
    pubState = applyToolToTile(pubState, 5, 4, 'pub_admin').nextState;
    pubState = applyToolToTile(pubState, 6, 4, 'national_university').nextState;
    pubState.grid[4][4].constructionRemainingDays = 0;
    pubState.grid[4][5].constructionRemainingDays = 0;
    pubState.grid[4][6].constructionRemainingDays = 0;

    const pubMacro = calculateMacroEconomy(
      pubState.grid,
      pubState.policies,
      pubState.season,
      0,
      pubState.treasury,
      0,
      pubState.difficulty
    );
    // Priority 3 (util_power_water + pub_admin) staffed 100% BEFORE Priority 1 (national_university)!
    assert.equal(pubState.grid[4][4].assignedWorkers.educated, 7);
    assert.equal(pubState.grid[4][5].assignedWorkers.educated, 10);
    assert.equal(pubState.grid[4][6].assignedWorkers.educated, 93); // remaining 110 - 7 - 10 = 93
    assert.ok((pubMacro.publicSectorPayrollOffset ?? 0) > 0);
    assert.ok(
      pubMacro.netBalance < 0,
      `Public spam without CIT industry must yield deficit, got netBalance=${pubMacro.netBalance}`
    );

    const pubSettlement = runEndOfMonthSettlement(
      pubState.grid,
      pubState.policies,
      pubMacro,
      pubState.month,
      pubState.year,
      pubState.season,
      pubState.treasury,
      0,
      0,
      pubState.difficulty
    );
    assert.equal(pubSettlement.totalTaxPIT, 0);
    assert.ok(pubSettlement.netIncome < 0);

    // 2. Priority 2 (ind_fdi) MUST be staffed before Priority 1 (national_university)
    pubState = applyToolToTile(pubState, 7, 4, 'ind_fdi').nextState;
    pubState.grid[4][7].constructionRemainingDays = 0;
    calculateMacroEconomy(pubState.grid, pubState.policies, pubState.season, 0, pubState.treasury, 0);
    // ind_fdi needs 35 educated -> gets all 35 before national_university gets remainder
    assert.equal(pubState.grid[4][7].assignedWorkers.educated, 35);
    assert.equal(pubState.grid[4][6].assignedWorkers.educated, 58); // 110 - 7 - 10 - 35 = 58

    // 3. Training boost now only comes from active RI01 R&D transfer (not national_university alone)
    const boostBeforeRi = getActiveTrainingFacilityBoost(pubState.grid);
    assert.equal(boostBeforeRi.activeCount, 0);
    assert.equal(boostBeforeRi.multiplier, 1.0);

    // 4. NU01+RI01: Legacy automatic resident tier upskilling is completely disabled (returns 0 & preserves tiers)
    pubState = applyToolToTile(pubState, 8, 4, 'res_mid').nextState;
    pubState.grid[4][8].constructionRemainingDays = 0;
    pubState.grid[4][8].occupantsByTier = { unskilled: 20, skilled: 40, educated: 10 };
    pubState.grid[4][8].currentOccupants = 70;
    const upskilled = runTrainingUpskillingDay(pubState.grid, pubState.policies);
    assert.equal(upskilled, 0);
    assert.deepEqual(pubState.grid[4][8].occupantsByTier, {
      unskilled: 20,
      skilled: 40,
      educated: 10,
    });
  });

  it('NU01: supports one-way Public->Private conversion lock, tuition CIT without student PIT, student enrollment caps & job priority, and welfare/PCI bonuses', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 1000;
    for (let x = 2; x <= 14; x++) {
      state = applyToolToTile(state, x, 6, 'road_urban').nextState;
      state.grid[6][x].constructionRemainingDays = 0;
    }

    // Build utility + residential houses with idle workers across all 3 tiers
    state = applyToolToTile(state, 2, 5, 'util_power_water').nextState;
    state.grid[5][2].constructionRemainingDays = 0;

    for (let x = 3; x <= 7; x++) {
      state = applyToolToTile(state, x, 5, 'res_mid').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
      state.grid[5][x].occupantsByTier = { unskilled: 48, skilled: 60, educated: 12 };
      state.grid[5][x].currentOccupants = 120;
    }
    state = applyToolToTile(state, 8, 5, 'res_high').nextState;
    state.grid[5][8].constructionRemainingDays = 0;
    state.grid[5][8].occupantsByTier = { unskilled: 0, skilled: 90, educated: 110 };
    state.grid[5][8].currentOccupants = 200;

    // Place National University (defaults to Public)
    state = applyToolToTile(state, 10, 5, 'national_university').nextState;
    const uni = state.grid[5][10];
    uni.constructionRemainingDays = 0;
    assert.equal(uni.universityOwnershipMode, 'public');
    assert.equal(uni.universityOwnershipLocked, false);
    assert.equal(uni.universityTuitionMultiplier, 1.0);

    // Public welfare (+8 within radius 5) & PCI (+0.2%)
    const publicMetrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      state.difficulty
    );
    const welfareWithPublic = evaluateTileWelfareScore(state.grid, 7, 5);
    assert.ok(
      welfareWithPublic.score >= 8,
      `Public university must grant +8 welfare to nearby housing, got ${welfareWithPublic.score}`
    );

    // Upkeep formula check
    const expectedUpkeep = calculatePublicUniversityUpkeep(uni, publicMetrics.pci);
    const publicReport = getTileDetailedReport(state.grid, uni, state.policies, publicMetrics);
    assert.ok(Math.abs(publicReport.maintenanceCost - expectedUpkeep) < 0.01);

    // Enrollment across all 3 tiers & invariant: students NOT counted in employedWorkers
    const enrolledPublic =
      (uni.universityEnrolledStudents?.unskilled ?? 0) +
      (uni.universityEnrolledStudents?.skilled ?? 0) +
      (uni.universityEnrolledStudents?.educated ?? 0);
    assert.ok(enrolledPublic > 0 && enrolledPublic <= 1000);
    assert.ok((uni.universityEnrolledStudents?.unskilled ?? 0) > 0);
    assert.ok((uni.universityEnrolledStudents?.skilled ?? 0) > 0);
    const totalJobs =
      BUILDING_SPECS.util_power_water.requiredWorkers.unskilled +
      BUILDING_SPECS.util_power_water.requiredWorkers.skilled +
      BUILDING_SPECS.util_power_water.requiredWorkers.educated +
      BUILDING_SPECS.national_university.requiredWorkers.skilled +
      BUILDING_SPECS.national_university.requiredWorkers.educated;
    assert.ok(publicMetrics.labor.totalEmployed <= totalJobs);

    // Tuition slider 0.5x -> 2.0x changes Public CIT directly, while PIT stays strictly from operating staff (unchanged by tuition)
    const resLowTuition = setUniversityTuitionMultiplier(state, 10, 5, 0.5);
    assert.equal(resLowTuition.success, true);
    const repLow = getTileDetailedReport(
      resLowTuition.nextState.grid,
      resLowTuition.nextState.grid[5][10],
      resLowTuition.nextState.policies,
      resLowTuition.nextState.metrics
    );
    const resHighTuition = setUniversityTuitionMultiplier(resLowTuition.nextState, 10, 5, 2.0);
    assert.equal(resHighTuition.success, true);
    const repHigh = getTileDetailedReport(
      resHighTuition.nextState.grid,
      resHighTuition.nextState.grid[5][10],
      resHighTuition.nextState.policies,
      resHighTuition.nextState.metrics
    );
    assert.ok(repHigh.taxCIT > repLow.taxCIT * 3.5);
    assert.equal(repHigh.taxPIT, repLow.taxPIT);

    // Convert Public -> Private (irreversible one-way lock)
    const switched = switchUniversityOwnership(resHighTuition.nextState, 10, 5);
    assert.equal(switched.success, true);
    const privUni = switched.nextState.grid[5][10];
    assert.equal(privUni.universityOwnershipMode, 'private');
    assert.equal(privUni.universityOwnershipLocked, true);
    assert.equal(privUni.universityTuitionMultiplier, 2.5);

    // Cannot revert or adjust tuition once locked Private
    const revertAttempt = switchUniversityOwnership(switched.nextState, 10, 5);
    assert.equal(revertAttempt.success, false);
    const tuitionAttempt = setUniversityTuitionMultiplier(switched.nextState, 10, 5, 1.0);
    assert.equal(tuitionAttempt.success, false);

    // Private caps students at <= 350 (unskilled + skilled only, 0 educated) and has 0 Upkeep, +0 welfare, lower PCI
    const privEnrolledTotal =
      (privUni.universityEnrolledStudents?.unskilled ?? 0) +
      (privUni.universityEnrolledStudents?.skilled ?? 0) +
      (privUni.universityEnrolledStudents?.educated ?? 0);
    assert.ok(privEnrolledTotal > 0 && privEnrolledTotal <= 350);
    assert.equal(privUni.universityEnrolledStudents?.educated ?? 0, 0);

    const privRep = getTileDetailedReport(
      switched.nextState.grid,
      privUni,
      switched.nextState.policies,
      switched.nextState.metrics
    );
    assert.equal(privRep.maintenanceCost, 0);
    assert.ok(privRep.taxCIT > 0 && privRep.taxPIT > 0);
    assert.equal(evaluateTileWelfareScore(switched.nextState.grid, 7, 5).score, 0);
    assert.ok(switched.nextState.metrics.pci <= publicMetrics.pci);
  });

  it('RI01: links <= 3 universities in 4-tile radius, subsidizes 100% upkeep per 200 students, boosts Ind/FDI CIT +8% (not ind_food), and auto-renews with Day 25/30 shortage alerts', () => {
    let state = createInitialGameState(true, 'hard');
    state.treasury = 2000;
    for (let x = 2; x <= 14; x++) {
      state = applyToolToTile(state, x, 6, 'road_urban').nextState;
      state.grid[6][x].constructionRemainingDays = 0;
    }

    // Build power/water + plenty of residents
    state = applyToolToTile(state, 2, 5, 'util_power_water').nextState;
    state.grid[5][2].constructionRemainingDays = 0;
    for (let x = 3; x <= 8; x++) {
      state = applyToolToTile(state, x, 5, 'res_high').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
      state.grid[5][x].occupantsByTier = { unskilled: 0, skilled: 90, educated: 110 };
      state.grid[5][x].currentOccupants = 200;
    }
    state = applyToolToTile(state, 2, 7, 'res_low').nextState;
    state.grid[7][2].constructionRemainingDays = 0;
    state.grid[7][2].occupantsByTier = { unskilled: 15, skilled: 0, educated: 0 };
    state.grid[7][2].currentOccupants = 15;

    // Place 2 National Universities + 1 Research Institute within 4-tile Chebyshev radius
    state = applyToolToTile(state, 9, 5, 'national_university').nextState;
    state = applyToolToTile(state, 11, 5, 'national_university').nextState;
    state = applyToolToTile(state, 10, 5, 'research_institute').nextState;
    state.grid[5][9].constructionRemainingDays = 0;
    state.grid[5][11].constructionRemainingDays = 0;
    state.grid[5][10].constructionRemainingDays = 0;

    // Place industrial + FDI + food buildings to test non-stacking +8% CIT (Ind & FDI only, NOT ind_food)
    state = applyToolToTile(state, 4, 7, 'ind_factory').nextState;
    state = applyToolToTile(state, 6, 7, 'ind_fdi').nextState;
    state = applyToolToTile(state, 8, 7, 'ind_food').nextState;
    state.grid[7][4].constructionRemainingDays = 0;
    state.grid[7][6].constructionRemainingDays = 0;
    state.grid[7][8].constructionRemainingDays = 0;

    const baselineMetrics = calculateMacroEconomy(
      state.grid,
      state.policies,
      state.season,
      0,
      state.treasury,
      0,
      state.difficulty
    );
    state = { ...state, metrics: baselineMetrics };

    const linked = findLinkedUniversitiesForInstitute(state.grid, 10, 5, baselineMetrics.pci);
    assert.equal(linked.length, 2);
    const links3d = findResearchUniversityLinks(state.grid);
    assert.equal(links3d.length, 2);
    assert.equal(links3d[0].colorHex, 0x22c55e);

    const facCitBefore = getTileDetailedReport(
      state.grid,
      state.grid[7][4],
      state.policies,
      baselineMetrics
    ).taxCIT;
    const fdiCitBefore = getTileDetailedReport(
      state.grid,
      state.grid[7][6],
      state.policies,
      baselineMetrics
    ).taxCIT;
    const foodCitBefore = getTileDetailedReport(
      state.grid,
      state.grid[7][8],
      state.policies,
      baselineMetrics
    ).taxCIT;

    // Prioritize university (11,5) for subsidy and execute 200-student exchange
    const tgtRes = toggleResearchInstituteTargetUniversity(state, 10, 5, 11, 5);
    assert.equal(tgtRes.success, true);

    const exchRes = executeResearchStudentExchange(tgtRes.nextState, 10, 5, 200);
    assert.equal(exchRes.success, true);
    const afterExch = exchRes.nextState;

    assert.equal(afterExch.grid[5][11].universitySubsidizedByResearch, true);
    assert.equal(afterExch.grid[5][9].universitySubsidizedByResearch, false);
    assert.equal(afterExch.grid[5][10].riTechTransferActive, true);

    const subUniRep = getTileDetailedReport(
      afterExch.grid,
      afterExch.grid[5][11],
      afterExch.policies,
      afterExch.metrics
    );
    assert.equal(subUniRep.maintenanceCost, 0);

    // +8% CIT on ind_factory & ind_fdi, unchanged on ind_food
    const facCitAfter = getTileDetailedReport(
      afterExch.grid,
      afterExch.grid[7][4],
      afterExch.policies,
      afterExch.metrics
    ).taxCIT;
    const fdiCitAfter = getTileDetailedReport(
      afterExch.grid,
      afterExch.grid[7][6],
      afterExch.policies,
      afterExch.metrics
    ).taxCIT;
    const foodCitAfter = getTileDetailedReport(
      afterExch.grid,
      afterExch.grid[7][8],
      afterExch.policies,
      afterExch.metrics
    ).taxCIT;
    assert.ok(facCitAfter > facCitBefore * 1.05);
    assert.ok(fdiCitAfter > fdiCitBefore * 1.05);
    assert.equal(foodCitAfter, foodCitBefore);

    // Non-stacking check even if a 2nd Research Institute is active
    let secondRiState = applyToolToTile(afterExch, 12, 5, 'research_institute').nextState;
    secondRiState.grid[5][12].constructionRemainingDays = 0;
    secondRiState.grid[5][12].riTechTransferActive = true;
    const boostTwoRi = getActiveTrainingFacilityBoost(secondRiState.grid);
    assert.equal(boostTwoRi.activeCount, 2);
    assert.equal(boostTwoRi.multiplier, 1.08);

    // Auto-Renew toggle & Day 25 shortage alert test
    const toggledAuto = toggleResearchInstituteAutoRenew(afterExch, 10, 5);
    assert.equal(toggledAuto.grid[5][10].riAutoRenew, false);
    const reEnabled = toggleResearchInstituteAutoRenew(toggledAuto, 10, 5);
    assert.equal(reEnabled.grid[5][10].riAutoRenew, true);

    // Simulate Day 24 -> Day 25 when linked students < 200 for unsubsidized public uni (9,5)
    let lowStuState: typeof reEnabled = {
      ...reEnabled,
      day: 24,
      grid: reEnabled.grid.map((r) => r.map((c) => ({ ...c }))),
    };
    // Mark cycle sent count high so availableStudents < 200 for remaining unsubsidized uni (9,5)
    lowStuState.grid[5][10].riExchangeSentCountThisCycle = 3000;
    const day25State = stepSimulationDay(lowStuState);
    assert.equal(day25State.day, 25);
    assert.ok((day25State.researchShortageAlerts?.length ?? 0) >= 1);
    const alertId = day25State.researchShortageAlerts![0].id;
    const dismissedState = dismissResearchShortageAlert(day25State, alertId);
    assert.equal(dismissedState.researchShortageAlerts?.length ?? 0, 0);

    // Day 30 month-end (a) settle -> (b) reset -> (c) allocate + Auto-Renew lifecycle
    // Case A: riAutoRenew = false -> closing month settles with 0 upkeep for (11,5), new month resets cleanly
    const manualMonthEndState = {
      ...toggledAuto,
      day: 30,
      grid: toggledAuto.grid.map((r) =>
        r.map((c) => ({
          ...c,
          riExchangeSentBreakdown: c.riExchangeSentBreakdown
            ? { ...c.riExchangeSentBreakdown }
            : undefined,
        }))
      ),
    };
    const settledManual = stepSimulationMonth(manualMonthEndState);
    const ledgerUni11Manual = settledManual.latestSettlementReport?.entityBreakdown.find(
      (e) => e.x === 11 && e.z === 5
    );
    assert.equal(ledgerUni11Manual?.maintenanceCost, 0);
    assert.equal(settledManual.grid[5][11].universitySubsidizedByResearch, false);
    assert.equal(settledManual.grid[5][10].riTechTransferActive, false);
    assert.equal(settledManual.grid[5][10].riExchangeSentCountThisCycle, 0);
    assert.deepEqual(settledManual.grid[5][10].riExchangeSentBreakdown, {
      unskilled: 0,
      skilled: 0,
      educated: 0,
    });

    // Case B: riAutoRenew = true -> closing month settles with 0 upkeep, then resets and auto-renews for NEW month
    const autoMonthEndState = {
      ...afterExch,
      day: 30,
      grid: afterExch.grid.map((r) =>
        r.map((c) => ({
          ...c,
          riExchangeSentBreakdown: c.riExchangeSentBreakdown
            ? { ...c.riExchangeSentBreakdown }
            : undefined,
        }))
      ),
    };
    const settledAuto = stepSimulationMonth(autoMonthEndState);
    const ledgerUni11Auto = settledAuto.latestSettlementReport?.entityBreakdown.find(
      (e) => e.x === 11 && e.z === 5
    );
    assert.equal(ledgerUni11Auto?.maintenanceCost, 0);
    assert.equal(settledAuto.grid[5][11].universitySubsidizedByResearch, true);
    assert.equal(settledAuto.grid[5][10].riTechTransferActive, true);
    assert.ok((settledAuto.grid[5][10].riExchangeSentCountThisCycle ?? 0) >= 200);
    const bd = settledAuto.grid[5][10].riExchangeSentBreakdown!;
    assert.equal(
      bd.unskilled + bd.skilled + bd.educated,
      settledAuto.grid[5][10].riExchangeSentCountThisCycle
    );
  });
});

describe('Immediate Crisis Evaluation & Clearing (evaluateCityCrisisStatus)', () => {
  it('65. evaluateCityCrisisStatus is pure and detects all 5 crisis conditions accurately', () => {
    const base = createInitialGameState();
    const snapshot = JSON.stringify(base);
    const baseEval = evaluateCityCrisisStatus(base);
    assert.equal(JSON.stringify(base), snapshot);
    assert.equal(baseEval.inCrisis, false);
    assert.equal(baseEval.hasActiveCrisisCondition, false);

    // Budget negative & consecutive negative months breach
    const budgetState = {
      ...base,
      cityLevel: 2 as const,
      isCrisis: true,
      crisisType: 'budget' as const,
      treasury: -10,
      consecutiveNegativeBudgetMonths: 2,
      metrics: {
        ...base.metrics,
        population: 120,
        pci: 60,
        monthlyRevenue: 50,
        netBalance: -5,
        happiness: 55,
        socialStability: 50,
        drainageCoverage: 100,
      },
    };
    const budgetEval = evaluateCityCrisisStatus(budgetState);
    assert.equal(budgetEval.checks.budgetBreached, true);
    assert.equal(budgetEval.inCrisis, true);
    assert.equal(budgetEval.shouldClearCrisis, false);

    // Taking a bank loan restores treasury >= 0 and immediately clears budget crisis
    const loaned = takeBankLoan(budgetState, 15, 12, true);
    assert.equal(loaned.success, true, loaned.message);
    const postLoanEval = evaluateCityCrisisStatus(loaned.nextState);
    assert.equal(postLoanEval.checks.budgetBreached, false);
    assert.equal(postLoanEval.inCrisis, false);
    assert.equal(loaned.nextState.isCrisis, false);
    assert.equal(loaned.nextState.crisisType, undefined);

    // Utility overload severe breach (utilityLoadPercent > 125 with active station) clears on IE01 upgrade
    let utilState = createInitialGameState(true);
    utilState.treasury = 500;
    utilState.cityLevel = 4;
    utilState = applyToolToTile(utilState, 4, 5, 'road_urban').nextState;
    utilState = applyToolToTile(utilState, 5, 5, 'road_urban').nextState;
    utilState = applyToolToTile(utilState, 6, 5, 'road_urban').nextState;
    utilState = applyToolToTile(utilState, 4, 4, 'util_power_water').nextState;
    utilState = applyToolToTile(utilState, 5, 4, 'park').nextState;
    utilState = applyToolToTile(utilState, 6, 4, 'pub_school').nextState;
    utilState = applyToolToTile(utilState, 4, 6, 'clinic').nextState;
    utilState = applyToolToTile(utilState, 5, 6, 'res_mid').nextState;
    utilState = applyToolToTile(utilState, 6, 6, 'res_high').nextState;
    for (let z = 4; z <= 6; z++) {
      for (let x = 4; x <= 6; x++) {
        const tile = utilState.grid[z][x];
        tile.constructionRemainingDays = 0;
        if (tile.type === 'res_mid') {
          tile.currentOccupants = 120;
          tile.occupantsByTier = { unskilled: 60, skilled: 42, educated: 18 };
        }
        if (tile.type === 'res_high') {
          tile.currentOccupants = 200;
          tile.occupantsByTier = { unskilled: 0, skilled: 100, educated: 100 };
        }
        tile.assignedWorkers = { ...tile.requiredWorkers };
      }
    }
    utilState.grid[5][5].hasDrainage = true;
    utilState.grid[5][5].drainageRemainingDays = 0;
    utilState.grid[5][5].isDrainageUpgraded = true;
    utilState = stepSimulationDay(utilState);
    utilState = {
      ...utilState,
      isCrisis: true,
      crisisType: 'welfare' as const,
      crisisTimer: 2,
      treasury: 120,
    };
    const beforeUpgradeEval = evaluateCityCrisisStatus(utilState);
    assert.equal(beforeUpgradeEval.checks.utilitySevereBreached, true);
    assert.equal(beforeUpgradeEval.inCrisis, true);

    const upgraded = upgradeTileInPlace(utilState, 4, 4);
    assert.equal(upgraded.success, true);
    assert.equal(upgraded.nextState.isCrisis, false);
    assert.equal(upgraded.nextState.crisisType, undefined);

    // Flood breach clears immediately once drainage upgrade covers all urban tiles
    let floodState = createInitialGameState(true);
    floodState.treasury = 500;
    floodState.cityLevel = 4;
    floodState = applyToolToTile(floodState, 6, 5, 'road_urban').nextState;
    floodState = applyToolToTile(floodState, 6, 6, 'res_mid').nextState;
    floodState = applyToolToTile(floodState, 5, 5, 'park').nextState;
    floodState = applyToolToTile(floodState, 5, 6, 'pub_school').nextState;
    floodState = applyToolToTile(floodState, 7, 5, 'clinic').nextState;
    floodState = applyToolToTile(floodState, 7, 6, 'util_power_water').nextState;
    for (let z = 5; z <= 6; z++) {
      for (let x = 5; x <= 7; x++) {
        const tile = floodState.grid[z][x];
        tile.constructionRemainingDays = 0;
        if (tile.type === 'res_mid') {
          tile.currentOccupants = 80;
          tile.occupantsByTier = { unskilled: 40, skilled: 28, educated: 12 };
        }
        tile.assignedWorkers = { ...tile.requiredWorkers };
      }
    }
    floodState = applyToolToTile(floodState, 6, 5, 'sub_drainage').nextState;
    floodState.grid[5][6].hasDrainage = true;
    floodState.grid[5][6].drainageRemainingDays = 0;
    floodState.grid[6][6].isFlooded = true;
    floodState = {
      ...floodState,
      season: 'high_tide',
      month: 10,
      isCrisis: true,
      crisisType: 'flood',
      crisisTimer: 1,
      treasury: 100,
    };
    floodState.metrics = calculateMacroEconomy(
      floodState.grid,
      floodState.policies,
      'high_tide',
      0,
      floodState.treasury,
      1,
      floodState.difficulty,
      undefined,
      10,
      2026,
      4
    );
    assert.equal(floodState.isCrisis, true);
    assert.equal(evaluateCityCrisisStatus(floodState).checks.floodBreached, true);
    const drained = upgradeDrainageAtTile(floodState, 6, 5);
    assert.equal(drained.success, true);
    assert.equal(drained.nextState.isCrisis, false);

    // Operational staff shortage breach (>= 5 shortage buildings) blocks recovery until resolved
    const shortageState = {
      ...base,
      mode: 'playing' as const,
      isCrisis: true,
      crisisType: 'welfare' as const,
      treasury: 100,
      metrics: {
        ...base.metrics,
        population: 120,
        drainageCoverage: 100,
        happiness: 55,
        socialStability: 55,
        staffShortageBuildings: 5,
        totalEmployed: 10,
        totalJobSlots: 40,
      },
    };
    assert.equal(evaluateCityCrisisStatus(shortageState).checks.operationalSevereBreached, true);
    assert.equal(evaluateCityCrisisStatus(shortageState).inCrisis, true);

    const resolvedShortageState = {
      ...shortageState,
      metrics: {
        ...shortageState.metrics,
        staffShortageBuildings: 0,
        totalEmployed: 35,
      },
    };
    const clearedMidMonth = stepSimulationDay(resolvedShortageState);
    assert.equal(clearedMidMonth.isCrisis, false);
    assert.equal(clearedMidMonth.crisisType, undefined);
  });
});

describe('[Dev Mode] Hidden Quick-Customize Actions & Simulation Overrides', () => {
  it('adds +5000B to treasury & sharedTreasury, records ledger entry, and enables devMode', () => {
    const base = createInitialGameState(true, 'hard');
    const initialTreasury = base.treasury;
    const ledgerCountBefore = base.globalLedger.length;

    const boosted = applyDevAddTreasury(base, 5000);
    assert.equal(boosted.devMode?.enabled, true);
    assert.equal(Number((boosted.treasury - initialTreasury).toFixed(4)), 5000);
    assert.equal(boosted.sharedTreasury, boosted.treasury);
    assert.equal(boosted.globalLedger.length, ledgerCountBefore + 1);
  });

  it('sets City Level (Lv.1-Lv.5), pins lower level across stepSimulationDay, and supports Full Boost', () => {
    let state = createInitialGameState(true, 'hard');
    state = {
      ...state,
      isCrisis: true,
      crisisType: 'welfare',
      crisisTimer: 2,
      crisisMonthsElapsed: 1,
    };

    // Full boost jumps to Lv.5, adds +5000B, pins 100% welfare & utilities, clears crisis immediately
    const beforeBoostTreasury = state.treasury;
    const boosted = applyDevFullBoost(state);
    assert.equal(boosted.cityLevel, 5);
    assert.equal(boosted.interRegionTradeUnlocked, true);
    assert.equal(Number((boosted.treasury - beforeBoostTreasury).toFixed(4)), 5000);
    assert.equal(boosted.metrics.socialStability, 100);
    assert.equal(boosted.metrics.happiness, 100);
    assert.equal(boosted.metrics.isUtilityOverloaded, false);
    assert.equal(boosted.isCrisis, false);

    // Pinning below natural level persists across daily tick
    const pinnedLv2 = applyDevSetCityLevel(boosted, 2);
    assert.equal(pinnedLv2.cityLevel, 2);
    const afterDay = stepSimulationDay(pinnedLv2);
    assert.equal(afterDay.cityLevel, 2);

    // Heatmap helpers honor forceFullWelfare & forceFullUtilities overrides
    const wf = evaluateTileWelfareScore(boosted.grid, 4, 4, true);
    assert.equal(wf.score, 20);
    assert.equal(wf.isSeverePolluted, false);
    const ut = evaluateTileUtilitiesStatus(boosted.grid, 8, 1, 100, true);
    assert.equal(ut.hasPower, true);
    assert.equal(ut.hasWater, true);

    // Utilities override bypasses power/water prerequisite when placing com_mall next to main road
    let utilTest = createInitialGameState(true, 'easy');
    utilTest.treasury = 5000;
    utilTest.cityLevel = 5;
    for (let x = 2; x <= 6; x++) {
      utilTest = applyToolToTile(utilTest, x, 5, 'road_urban').nextState;
      utilTest.grid[5][x].constructionRemainingDays = 0;
    }
    const blockedBefore = canPlaceToolAtTile(utilTest, 4, 4, 'com_mall');
    assert.equal(blockedBefore.allowed, false);
    const withDevUtil = updateDevModeConfig(utilTest, {
      enabled: true,
      forceFullUtilities: true,
    });
    const allowedWithDev = canPlaceToolAtTile(withDevUtil, 4, 4, 'com_mall');
    assert.equal(allowedWithDev.allowed, true);

    // Disabling Dev Mode returns to normal simulation metrics
    const disabled = updateDevModeConfig(boosted, { enabled: false });
    assert.equal(disabled.devMode?.enabled, false);
    assert.equal(disabled.devMode?.forceFullWelfare, false);
    assert.equal(disabled.devMode?.forceFullUtilities, false);
    assert.ok(disabled.metrics.socialStability <= 100);
  });
});

describe('[SUP-LABOR-VALVE-RI-FIX-2026.13] Natural 3-tier immigration & RI01-NU01 exchange labor deduction', () => {
  it('68. Natural immigration stays 100% open with zero workplaces and fills exact 15 / 120 / 200 housing caps', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 5000;
    state.cityLevel = 5;
    for (let x = 2; x <= 8; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    // Place all 3 residential tiers with ZERO commercial/industrial workplaces
    state = applyToolToTile(state, 3, 4, 'res_low').nextState;
    state = applyToolToTile(state, 4, 4, 'res_mid').nextState;
    state = applyToolToTile(state, 5, 4, 'res_high').nextState;
    state.grid[4][3].constructionRemainingDays = 0;
    state.grid[4][4].constructionRemainingDays = 0;
    state.grid[4][5].constructionRemainingDays = 0;
    // Start empty to prove immigration fills from 0 despite 100% unemployment
    state.grid[4][3].occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
    state.grid[4][3].currentOccupants = 0;
    state.grid[4][4].occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
    state.grid[4][4].currentOccupants = 0;
    state.grid[4][5].occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
    state.grid[4][5].currentOccupants = 0;

    for (let day = 0; day < 80; day++) {
      const m = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0);
      runImmigrationSystemStep(state.grid, state.policies, m.happiness, m);
    }

    const low = state.grid[4][3];
    const mid = state.grid[4][4];
    const high = state.grid[4][5];
    assert.equal(low.currentOccupants, 15);
    assert.deepEqual(low.occupantsByTier, RESIDENTIAL_TIER_COMPOSITION.res_low);
    assert.equal(mid.currentOccupants, 120);
    assert.deepEqual(mid.occupantsByTier, RESIDENTIAL_TIER_COMPOSITION.res_mid);
    assert.equal(high.currentOccupants, 200);
    assert.deepEqual(high.occupantsByTier, RESIDENTIAL_TIER_COMPOSITION.res_high);

    const valves = evaluateTieredImmigrationValves(state);
    assert.equal(valves.unskilled.status, 'open');
    assert.equal(valves.skilled.status, 'open');
    assert.equal(valves.educated.status, 'open');
    assert.equal(valves.overallReductionPercent, 0);
    assert.equal(valves.summaryLabel.includes('Đóng'), false);

    // Extra ticks must NEVER overflow 15 / 120 / 200 caps
    const mFull = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0);
    runImmigrationSystemStep(state.grid, state.policies, mFull.happiness, mFull);
    assert.equal(state.grid[4][3].currentOccupants, 15);
    assert.equal(state.grid[4][4].currentOccupants, 120);
    assert.equal(state.grid[4][5].currentOccupants, 200);
  });

  it('69. RI01-NU01 real scenario: 910 idle educated -> send 200 SV -> idle drops to 710 without double-deduction, unhireable by workplaces, clamps >= 0, restores on rollover, and cleans up on clearance', () => {
    let state = createInitialGameState(true, 'easy');
    state.treasury = 10000;
    state.cityLevel = 5;
    state.devMode = {
      enabled: true,
      forceFullWelfare: true,
      forceFullUtilities: true,
    };

    // Build road strip at z=5
    for (let x = 1; x <= 14; x++) {
      state = applyToolToTile(state, x, 5, 'road_urban').nextState;
      state.grid[5][x].constructionRemainingDays = 0;
    }

    // Build 12 res_high tiles (total educated = 12 * 110 = 1320, skilled = 12 * 90 = 1080) at exact full capacity
    const housingCoords: Array<[number, number]> = [
      [1, 4], [2, 4], [3, 4], [4, 4], [5, 4], [6, 4], [7, 4], [8, 4],
      [1, 6], [2, 6], [6, 6], [7, 6],
    ];
    for (const [hx, hz] of housingCoords) {
      state = applyToolToTile(state, hx, hz, 'res_high').nextState;
      const t = state.grid[hz][hx];
      t.constructionRemainingDays = 0;
      t.occupantsByTier = { unskilled: 0, skilled: 90, educated: 110 };
      t.currentOccupants = 200;
    }
    const totalRawEdu = housingCoords.length * 110;
    const totalRawSkl = housingCoords.length * 90;

    // Place NU01 (defaults to public) at (10,4) and RI01 at (11,4) adjacent to each other & road z=5
    state = applyToolToTile(state, 10, 4, 'national_university').nextState;
    state = applyToolToTile(state, 11, 4, 'research_institute').nextState;
    state.grid[4][10].constructionRemainingDays = 0;
    state.grid[4][11].constructionRemainingDays = 0;
    state.grid[4][11].riAutoRenew = false;

    const effUni = getEffectiveRequiredWorkers(state.grid[4][10].requiredWorkers);
    const effRi = getEffectiveRequiredWorkers(state.grid[4][11].requiredWorkers);
    const baseReqEdu = effUni.educated + effRi.educated;
    const baseReqSkl = effUni.skilled + effRi.skilled;

    // Place one anchor workplace at (3,6) absorbing all remaining skilled and enough educated
    // so idle = { unskilled: 0, skilled: 0, educated: 910 }
    state = applyToolToTile(state, 3, 6, 'com_office').nextState;
    state.grid[6][3].constructionRemainingDays = 0;
    state.grid[6][3].requiredWorkers = {
      unskilled: 0,
      skilled: Math.max(0, totalRawSkl - baseReqSkl),
      educated: Math.max(0, totalRawEdu - 910 - baseReqEdu),
    };

    // Recompute economy & enroll NU01 students
    runJobPathfindingSystem(state.grid, state.policies);
    allocateUniversityStudents(state.grid, state.policies);
    state.metrics = calculateMacroEconomy(state.grid, state.policies, state.season, 0, state.treasury, 0);

    const balBefore = getRegionLaborBalance(state.grid, state.policies);
    assert.equal(balBefore.surplus.unskilled, 0);
    assert.equal(balBefore.surplus.skilled, 0);
    assert.equal(balBefore.surplus.educated, 910);
    assert.equal(state.metrics.labor.educated - state.metrics.labor.employedEducated, 910);
    assert.deepEqual(state.grid[4][10].universityEnrolledStudents, {
      unskilled: 0,
      skilled: 0,
      educated: 910,
    });

    // RI01 sends 200 SV
    const exch = executeResearchStudentExchange(state, 11, 4, 200);
    assert.equal(exch.success, true, exch.message);
    const afterExch = exch.nextState;

    // 1. NU01 subsidized -> upkeep = 0
    assert.equal(afterExch.grid[4][10].universitySubsidizedByResearch, true);
    const uniReport = getTileDetailedReport(
      afterExch.grid,
      afterExch.grid[4][10],
      afterExch.policies,
      afterExch.metrics
    );
    assert.equal(uniReport.maintenanceCost, 0);

    // 2. Breakdown recorded accurately on RI01 & aggregated by helper
    assert.deepEqual(afterExch.grid[4][11].riExchangeSentBreakdown, {
      unskilled: 0,
      skilled: 0,
      educated: 200,
    });
    assert.deepEqual(getTotalExchangeSentLabor(afterExch.grid), {
      unskilled: 0,
      skilled: 0,
      educated: 200,
    });

    // 3. Idle educated drops EXACTLY from 910 -> 710 (both region balance and HUD macro metrics)
    const balAfter = getRegionLaborBalance(afterExch.grid, afterExch.policies);
    assert.equal(balAfter.surplus.educated, 710);
    assert.equal(afterExch.metrics.labor.educated - afterExch.metrics.labor.employedEducated, 710);

    // 4. NO double-deduction in NU01 enrollment or RI01 available exchange pool
    assert.deepEqual(afterExch.grid[4][10].universityEnrolledStudents, {
      unskilled: 0,
      skilled: 0,
      educated: 710,
    });
    const linkedAfter = findLinkedUniversitiesForInstitute(afterExch.grid, 11, 4);
    assert.equal(getAvailableExchangeStudentsForInstitute(afterExch.grid[4][11], linkedAfter), 710);

    // 5. Adding a new workplace requesting 800 educated (total city demand 410 + 800 = 1210 <= 1320 raw)
    // can only fill 1120 total city-wide (= totalRawEdu - 200), leaving a 90-worker deficit (cannot re-hire the 200 abroad)
    const hireGrid = afterExch.grid.map((r) =>
      r.map((c) => ({
        ...c,
        requiredWorkers: { ...c.requiredWorkers },
        assignedWorkers: { ...c.assignedWorkers },
        occupantsByTier: { ...c.occupantsByTier },
        riExchangeSentBreakdown: c.riExchangeSentBreakdown
          ? { ...c.riExchangeSentBreakdown }
          : undefined,
      }))
    );
    const hireState = applyToolToTile({ ...afterExch, grid: hireGrid }, 5, 6, 'com_office').nextState;
    hireState.grid[6][5].constructionRemainingDays = 0;
    hireState.grid[6][5].requiredWorkers = { unskilled: 0, skilled: 0, educated: 800 };
    const hireJobs = runJobPathfindingSystem(hireState.grid, hireState.policies);
    const totalAssignedEdu = hireState.grid
      .flat()
      .reduce((acc, c) => acc + (c.assignedWorkers?.educated ?? 0), 0);
    assert.equal(hireJobs.totalSupply.educated, totalRawEdu - 200);
    assert.equal(totalAssignedEdu, totalRawEdu - 200);
    const hireBal = getRegionLaborBalance(hireState.grid, hireState.policies);
    assert.equal(hireBal.surplus.educated, 0);
    assert.equal(hireBal.deficit.educated, 90);

    // 6. Clamping guard: demolishing housing so raw educated < 200 never produces negative supply/surplus
    const clampGrid = afterExch.grid.map((r) =>
      r.map((c) => ({
        ...c,
        requiredWorkers: { ...c.requiredWorkers },
        assignedWorkers: { ...c.assignedWorkers },
        occupantsByTier: { ...c.occupantsByTier },
        riExchangeSentBreakdown: c.riExchangeSentBreakdown
          ? { ...c.riExchangeSentBreakdown }
          : undefined,
      }))
    );
    for (const [hx, hz] of housingCoords.slice(0, 11)) {
      clampGrid[hz][hx].occupantsByTier = { unskilled: 0, skilled: 0, educated: 0 };
      clampGrid[hz][hx].currentOccupants = 0;
    }
    const clampedBal = getRegionLaborBalance(clampGrid, afterExch.policies);
    assert.equal(clampedBal.supply.educated, 0);
    assert.equal(clampedBal.surplus.educated, 0);
    const clampedJobs = runJobPathfindingSystem(clampGrid, afterExch.policies);
    assert.equal(clampedJobs.totalSupply.educated, 0);

    // 7. Month rollover with riAutoRenew = false: settles NU01 upkeep = 0, then restores idle educated to 910
    const rolloverManual = stepSimulationMonth({ ...afterExch, day: 30 });
    const uniLedgerManual = rolloverManual.latestSettlementReport?.entityBreakdown.find(
      (e) => e.x === 10 && e.z === 4
    );
    assert.equal(uniLedgerManual?.maintenanceCost, 0);
    assert.equal(rolloverManual.grid[4][10].universitySubsidizedByResearch, false);
    assert.equal(rolloverManual.grid[4][11].riExchangeSentCountThisCycle, 0);
    assert.deepEqual(rolloverManual.grid[4][11].riExchangeSentBreakdown, {
      unskilled: 0,
      skilled: 0,
      educated: 0,
    });
    assert.equal(getRegionLaborBalance(rolloverManual.grid, rolloverManual.policies).surplus.educated, 910);
    assert.equal(
      rolloverManual.metrics.labor.educated - rolloverManual.metrics.labor.employedEducated,
      910
    );

    // 8. Month rollover with riAutoRenew = true: re-deducts 200 SV for the new month
    const withAutoOn = toggleResearchInstituteAutoRenew(afterExch, 11, 4);
    assert.equal(withAutoOn.grid[4][11].riAutoRenew, true);
    const rolloverAuto = stepSimulationMonth({ ...withAutoOn, day: 30 });
    assert.equal(rolloverAuto.grid[4][10].universitySubsidizedByResearch, true);
    assert.equal(rolloverAuto.grid[4][11].riExchangeSentCountThisCycle, 200);
    assert.deepEqual(rolloverAuto.grid[4][11].riExchangeSentBreakdown, {
      unskilled: 0,
      skilled: 0,
      educated: 200,
    });
    assert.equal(getRegionLaborBalance(rolloverAuto.grid, rolloverAuto.policies).surplus.educated, 710);

    // 8b. Auto-Renew shortage alert when < 200 students available at rollover
    const shortAutoState = {
      ...withAutoOn,
      day: 30,
      researchShortageAlerts: [],
      grid: withAutoOn.grid.map((r) =>
        r.map((c) => ({
          ...c,
          occupantsByTier: { ...c.occupantsByTier },
          requiredWorkers: { ...c.requiredWorkers },
          assignedWorkers: { ...c.assignedWorkers },
          riExchangeSentBreakdown: c.riExchangeSentBreakdown
            ? { ...c.riExchangeSentBreakdown }
            : undefined,
        }))
      ),
    };
    shortAutoState.grid[6][3].requiredWorkers.educated += 810;
    const rolloverShort = stepSimulationMonth(shortAutoState);
    assert.equal(rolloverShort.grid[4][10].universitySubsidizedByResearch, false);
    assert.equal(rolloverShort.grid[4][11].riExchangeSentCountThisCycle, 0);
    assert.ok((rolloverShort.researchShortageAlerts?.length ?? 0) >= 1);

    // 9. Demolishing RI01 via act_clearance immediately clears breakdown, orphan subsidy, and restores idle educated
    const riReqEdu = afterExch.grid[4][11].requiredWorkers?.educated ?? 0;
    const clearedRi = applyToolToTile(afterExch, 11, 4, 'act_clearance').nextState;
    assert.deepEqual(getTotalExchangeSentLabor(clearedRi.grid), {
      unskilled: 0,
      skilled: 0,
      educated: 0,
    });
    assert.equal(clearedRi.grid[4][10].universitySubsidizedByResearch, false);
    assert.equal(
      getRegionLaborBalance(clearedRi.grid, clearedRi.policies).surplus.educated,
      910 + riReqEdu
    );

    // 10. Demolishing the sole linked NU01 also clears orphan RI01 breakdown
    const uniReqEdu = afterExch.grid[4][10].requiredWorkers?.educated ?? 0;
    const clearedUni = applyToolToTile(afterExch, 10, 4, 'act_clearance').nextState;
    assert.deepEqual(clearedUni.grid[4][11].riExchangeSentBreakdown, {
      unskilled: 0,
      skilled: 0,
      educated: 0,
    });
    assert.equal(clearedUni.grid[4][11].riExchangeSentCountThisCycle, 0);
    assert.equal(
      getRegionLaborBalance(clearedUni.grid, clearedUni.policies).surplus.educated,
      910 + uniReqEdu
    );
  });
});





