import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CityViewport3D,
  GraphicQuality,
  HeatmapMode,
  HoverTileInfo,
} from './components/CityViewport3D';
import { BankModal } from './components/BankModal';
import { BottomBuildDock, DockTooltipInfo } from './components/BottomBuildDock';
import { GameModals } from './components/GameModals';
import { MacroPolicyDrawer } from './components/MacroPolicyDrawer';
import {
  BuildingContextMenu,
  BuildingHoverTooltip,
  CityAdvisorPanel,
  HowToPlayModal,
  MonthlySettlementModal,
  RegionMap9x9Modal,
} from './components/OverlaysAndGuides';
import { TopHudBar } from './components/TopHudBar';
import { soundEngine } from './game/soundEngine';
import {
  addInterRegionTradeRoute,
  applyDevAddTreasury,
  applyDevFullBoost,
  applyDevSetCityLevel,
  applyToolToTile,
  auctionReservedLand,
  calculateLandClearanceCost,
  calculateMacroEconomy,
  canPlaceToolAtTile,
  CITY_LEVEL_SPECS,
  claimDisasterReliefGrant,
  clearSavedGameState,
  continueEndlessAfterVictory,
  createBankDeposit,
  createInitialGameState,
  dismissResearchShortageAlert,
  DRAINAGE_BUILD_COST,
  EMERGENCY_DRAINAGE_OVERDRAFT,
  evaluateCityCrisisStatus,
  evaluateOnboardingProgress,
  evaluatePlacementRisk,
  executeResearchStudentExchange,
  formatVnd,
  generateCityAdvisorBriefing,
  getBuildingFinancialPreview,
  getCreditLimitInfo,
  getPolicyUnlockRequirementLabel,
  GRAPHICS_QUALITY_STORAGE_KEY,
  hasPlayerActuallyPlayed,
  isBuiltStructure,
  isInterRegionTradeUnlocked,
  isPolicyUnlockedAtLevel,
  loadGameStateFromLocalStorage,
  markSettlementReportRead,
  mortgageReservedLand,
  ONBOARDING_QUESTS,
  reconcileCityCrisisState,
  reconcileDevModeState,
  refreshStateWithTradeMetrics,
  removeInterRegionTradeRoute,
  renameBuildingAt,
  repayBankLoanEarly,
  restructureAllLoans,
  saveGameStateToLocalStorage,
  selectOrUnlockRegion,
  setAutoRoadConnectEnabled,
  setDayTickInterval,
  setUniversityTuitionMultiplier,
  settleAndCloseDeposit,
  startPublicLandAuction,
  stepSimulationDay,
  stepSimulationMonth,
  switchUniversityOwnership,
  takeBankLoan,
  toggleInterRegionTradeRoute,
  toggleResearchInstituteAutoRenew,
  toggleResearchInstituteTargetUniversity,
  TOOLS,
  triggerShowbizConcert,
  unreservePublicLand,
  updateDevModeConfig,
  upgradeConnectedRoadsToFlagBoulevard,
  upgradeDrainageAtTile,
  upgradeRoadToFlagBoulevard,
  upgradeTileInPlace,
  withdrawDepositEarly,
} from './game/rules';
import {
  AdvisorProblemBuilding,
  AdvisorProblemCategory,
  AdvisorRecommendation,
  AudioSettings,
  BuildingFinancialPreview,
  CityGameState,
  CityLevel,
  DevModeConfig,
  DifficultyLevel,
  GraphicsQualityTier,
  LaborTierCounts,
  MacroPolicies,
  PlacementRiskEvaluation,
  RegionBiome,
  SeasonType,
  ToolId,
  TradeResourceType,
} from './game/types';
import { DockCategory, useGameHotkeys } from './hooks/useGameHotkeys';

function detectTouchPointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: coarse)').matches
  );
}

function detectCompactOrTouch(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 900 || detectTouchPointer();
}

export default function App() {
  const [gameState, setGameState] = useState<CityGameState>(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const fresh = params.get('fresh') === '1';
    if (fresh) {
      clearSavedGameState();
    } else if (!autostart) {
      const saved = loadGameStateFromLocalStorage();
      if (saved && hasPlayerActuallyPlayed(saved)) {
        return saved;
      }
    }
    return createInitialGameState(autostart);
  });

  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(detectTouchPointer);
  const [isCompactViewport, setIsCompactViewport] =
    useState<boolean>(detectCompactOrTouch);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarseMq = window.matchMedia('(pointer: coarse)');
    const syncViewportFlags = () => {
      const touch = coarseMq.matches;
      setIsTouchDevice(touch);
      setIsCompactViewport(window.innerWidth < 900 || touch);
    };
    syncViewportFlags();
    window.addEventListener('resize', syncViewportFlags);
    const mqCompat = coarseMq as MediaQueryList & {
      addListener?: (cb: () => void) => void;
      removeListener?: (cb: () => void) => void;
    };
    if (typeof coarseMq.addEventListener === 'function') {
      coarseMq.addEventListener('change', syncViewportFlags);
    } else if (typeof mqCompat.addListener === 'function') {
      mqCompat.addListener(syncViewportFlags);
    }
    return () => {
      window.removeEventListener('resize', syncViewportFlags);
      if (typeof coarseMq.removeEventListener === 'function') {
        coarseMq.removeEventListener('change', syncViewportFlags);
      } else if (typeof mqCompat.removeListener === 'function') {
        mqCompat.removeListener(syncViewportFlags);
      }
    };
  }, []);

  // Mặc định mở tab 'road' đầu tiên để người chơi dễ dàng xây đường nối liền ngay từ đầu
  const [dockCategory, setDockCategory] = useState<DockCategory>('road');
  const [activePolicyDrawer, setActivePolicyDrawer] = useState<
    'economy' | 'traffic' | null
  >(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  // Trên Mobile (<900px) hoặc thiết bị cảm ứng: mặc định thu gọn Onboarding & đóng Cố vấn để giải phóng >75% màn hình 3D
  const [onboardingCollapsed, setOnboardingCollapsed] = useState<boolean>(
    detectCompactOrTouch
  );
  const [hoveredDockTooltip, setHoveredDockTooltip] =
    useState<DockTooltipInfo | null>(null);
  const [mobileDockPreviewVisible, setMobileDockPreviewVisible] =
    useState(false);
  const mobileDockPreviewTimerRef = React.useRef<number | null>(null);
  const prevCityLevelRef = React.useRef(gameState.cityLevel);
  const prevFloodCountRef = React.useRef(gameState.metrics.floodedTileCount);
  const prevUtilityLoadRef = React.useRef(
    gameState.metrics.utilityLoadPercent ?? 0
  );

  const handleShowMobileDockPreview = useCallback(
    (tooltip: DockTooltipInfo) => {
      setHoveredDockTooltip(tooltip);
      setMobileDockPreviewVisible(true);
      if (mobileDockPreviewTimerRef.current !== null) {
        window.clearTimeout(mobileDockPreviewTimerRef.current);
      }
      mobileDockPreviewTimerRef.current = window.setTimeout(() => {
        setMobileDockPreviewVisible(false);
        setHoveredDockTooltip(null);
        mobileDockPreviewTimerRef.current = null;
      }, 4500);
    },
    []
  );

  const handleDismissDockPreview = useCallback(() => {
    if (mobileDockPreviewTimerRef.current !== null) {
      window.clearTimeout(mobileDockPreviewTimerRef.current);
      mobileDockPreviewTimerRef.current = null;
    }
    setMobileDockPreviewVisible(false);
    setHoveredDockTooltip(null);
  }, []);

  useEffect(() => {
    return () => {
      if (mobileDockPreviewTimerRef.current !== null) {
        window.clearTimeout(mobileDockPreviewTimerRef.current);
      }
    };
  }, []);

  const [pendingPlacementRisk, setPendingPlacementRisk] = useState<{
    x: number;
    z: number;
    toolId: ToolId;
    risk: PlacementRiskEvaluation;
  } | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverTileInfo | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    z: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [howToPlayOpen, setHowToPlayOpen] = useState(false);
  const [regionMapOpen, setRegionMapOpen] = useState(false);
  const [settlementModalOpen, setSettlementModalOpen] = useState(false);
  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [heatmapMode, setHeatmapMode] = useState<HeatmapMode>('none');
  const [advisorHudOpen, setAdvisorHudOpen] = useState(false);
  const [focusedBuildingId, setFocusedBuildingId] = useState<string | null>(
    null
  );
  const [focusedTileCoords, setFocusedTileCoords] = useState<{
    x: number;
    z: number;
  } | null>(null);
  const [lastAutoAdvisorReportId, setLastAutoAdvisorReportId] = useState<
    string | null
  >(null);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    soundEngine.getAudioSettings()
  );
  const isMuted = audioSettings.muted;
  const [ultra, setUltra] = useState(false);
  const [viewingCity, setViewingCity] = useState(false);
  const [graphicQuality, setGraphicQuality] = useState<GraphicQuality>(() => {
    try {
      const saved =
        typeof window !== 'undefined'
          ? window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY)
          : null;
      if (saved === 'low' || saved === 'medium' || saved === 'high') {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return detectTouchPointer() ? 'medium' : 'high';
  });
  const [hasManualQualityOverride, setHasManualQualityOverride] = useState(
    () => {
      try {
        const saved =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(GRAPHICS_QUALITY_STORAGE_KEY)
            : null;
        return saved === 'low' || saved === 'medium' || saved === 'high';
      } catch {
        return false;
      }
    }
  );
  const [cameraPresetTrigger, setCameraPresetTrigger] = useState(0);
  const [pulseEventCount, setPulseEventCount] = useState(0);
  const [budgetToast, setBudgetToast] = useState<string | null>(null);
  const [budgetToastClosing, setBudgetToastClosing] = useState(false);
  const [isTreasuryShaking, setIsTreasuryShaking] = useState(false);
  const [isTreasuryFlashing, setIsTreasuryFlashing] = useState(false);
  const prevShortageAlertCountRef = useRef(
    gameState.researchShortageAlerts?.length ?? 0
  );

  // UI-01 / MB-01c / MDP-01: Menu gọn trên Top HUD (tự đóng lẫn nhau, Esc hoặc chạm ra ngoài)
  const [macroPopoverOpen, setMacroPopoverOpen] = useState(false);
  const [welfarePopoverOpen, setWelfarePopoverOpen] = useState(false);
  const [timeMenuOpen, setTimeMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);

  // UX01: Hệ thống Toast hợp nhất — Tối đa 1 toast hiển thị, tự ẩn sau 2000ms, gom nhóm xây liên tiếp 3000ms
  const [eventBannerToast, setEventBannerToast] = useState<string | null>(null);
  const [eventBannerTone, setEventBannerTone] = useState<'amber' | 'emerald'>('amber');
  const eventBannerTimerRef = useRef<number | null>(null);
  const suppressNextBannerToastRef = useRef(false);
  const prevOnboardingCompletedRef = useRef(gameState.onboardingCompleted);
  const buildToastBatchRef = useRef<{
    baseName: string;
    count: number;
    timestamp: number;
  } | null>(null);

  const handleDetectSoftwareGl = useCallback(
    (isSoftwareGl: boolean) => {
      if (isSoftwareGl && !hasManualQualityOverride) {
        setGraphicQuality('medium');
      }
    },
    [hasManualQualityOverride]
  );

  const handleSelectGraphicQuality = useCallback(
    (nextTier: GraphicsQualityTier) => {
      soundEngine.playClick();
      setHasManualQualityOverride(true);
      setGraphicQuality(nextTier);
      try {
        window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, nextTier);
      } catch {
        // Ignore storage write errors
      }
    },
    []
  );

  const handleToggleGraphicQuality = useCallback(() => {
    soundEngine.playClick();
    setHasManualQualityOverride(true);
    setGraphicQuality((prev) => {
      const next: GraphicsQualityTier =
        prev === 'high' ? 'medium' : prev === 'medium' ? 'low' : 'high';
      try {
        window.localStorage.setItem(GRAPHICS_QUALITY_STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  // Mỗi cuối tháng khi có Báo Cáo Quyết Toán mới, phát chuông ngân khố / cảnh báo thâm hụt (AU-01)
  // và tự động mở Trợ Lý Cố Vấn trên Desktop; trên Mobile giữ đóng để giải phóng >75% màn hình 3D.
  useEffect(() => {
    const report = gameState.latestSettlementReport;
    const reportId = report?.id ?? null;
    if (reportId && reportId !== lastAutoAdvisorReportId) {
      setLastAutoAdvisorReportId(reportId);
      if (!isCompactViewport) {
        setAdvisorHudOpen(true);
      }
      soundEngine.playMonthlySettlement(report?.netIncome ?? 0);
    }
  }, [
    gameState.latestSettlementReport,
    lastAutoAdvisorReportId,
    isCompactViewport,
  ]);

  // AU-01: Hợp âm chuông/kèn đồng khi thăng cấp Hạng Đô Thị
  useEffect(() => {
    if (
      gameState.mode === 'playing' &&
      gameState.cityLevel > prevCityLevelRef.current
    ) {
      soundEngine.playLevelUp();
    }
    prevCityLevelRef.current = gameState.cityLevel;
  }, [gameState.mode, gameState.cityLevel]);

  // AU-01: Cảnh báo ngập lụt & rè điện quá tải Điện/Nước
  useEffect(() => {
    const currFloods = gameState.metrics.floodedTileCount;
    if (
      gameState.mode === 'playing' &&
      currFloods > 0 &&
      currFloods > prevFloodCountRef.current
    ) {
      soundEngine.playFloodWarning();
    }
    prevFloodCountRef.current = currFloods;
  }, [gameState.mode, gameState.metrics.floodedTileCount]);

  useEffect(() => {
    const currLoad = gameState.metrics.utilityLoadPercent ?? 0;
    if (
      gameState.mode === 'playing' &&
      currLoad > 100 &&
      prevUtilityLoadRef.current <= 100
    ) {
      soundEngine.playOverloadBuzz();
    }
    prevUtilityLoadRef.current = currLoad;
  }, [gameState.mode, gameState.metrics.utilityLoadPercent]);

  // [SFX-AUDIO-2026.15] Tín hiệu cảnh báo khi phát sinh thông báo thiếu hụt Viện Nghiên Cứu mới
  useEffect(() => {
    const currCount = gameState.researchShortageAlerts?.length ?? 0;
    if (
      gameState.mode === 'playing' &&
      currCount > prevShortageAlertCountRef.current
    ) {
      soundEngine.playAlertSignal();
    }
    prevShortageAlertCountRef.current = currCount;
  }, [gameState.mode, gameState.researchShortageAlerts]);

  const handleToggleAdvisorHud = useCallback(() => {
    soundEngine.playClick();
    setAdvisorHudOpen((prev) => {
      const next = !prev;
      if (
        next &&
        (isTouchDevice ||
          (typeof window !== 'undefined' && window.innerWidth < 1024))
      ) {
        setOnboardingCollapsed(true);
        setActivePolicyDrawer(null);
      }
      return next;
    });
  }, [isTouchDevice]);

  const handleToggleOnboarding = useCallback(() => {
    soundEngine.playClick();
    setOnboardingCollapsed((prev) => {
      const nextCollapsed = !prev;
      if (
        !nextCollapsed &&
        (isTouchDevice ||
          (typeof window !== 'undefined' && window.innerWidth < 1024))
      ) {
        setAdvisorHudOpen(false);
      }
      return nextCollapsed;
    });
  }, [isTouchDevice]);

  const handleSelectBuildTool = useCallback(
    (toolId: ToolId) => {
      setGameState((prev) => ({
        ...prev,
        selectedTool: toolId,
      }));
      if (toolId !== 'inspect') {
        setOnboardingCollapsed(true);
        if (
          isTouchDevice ||
          (typeof window !== 'undefined' && window.innerWidth < 1024)
        ) {
          setAdvisorHudOpen(false);
        }
      }
    },
    [isTouchDevice]
  );

  const clearBuildingFocus = useCallback(() => {
    setFocusedBuildingId(null);
    setFocusedTileCoords(null);
  }, []);

  const handleOpenSettlementModal = useCallback(() => {
    soundEngine.playClick();
    setSettlementModalOpen(true);
  }, []);

  const handleCloseSettlementModal = useCallback(() => {
    soundEngine.playClick();
    setSettlementModalOpen(false);
    // Khi người chơi bấm "Đóng Báo Cáo", chấm đỏ cảnh báo (!) biến mất cho đến kỳ quyết toán tháng tiếp theo
    setGameState((prev) => markSettlementReportRead(prev));
  }, []);

  const handleChangeDayTickInterval = useCallback((intervalMs: number) => {
    soundEngine.playClick();
    setGameState((prev) => setDayTickInterval(prev, intervalMs));
  }, []);

  // ROAD01.2: Bật/tắt công tắc "Nối đường" trong tab Tiện Ích.
  const handleToggleAutoRoadConnect = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => {
      const nextEnabled = !(prev.autoRoadConnect ?? true);
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(
            'thinh_vuong_auto_road_connect_v1',
            nextEnabled ? '1' : '0'
          );
        }
      } catch {
        // Bỏ qua lỗi storage (private mode / hết quota)
      }
      return {
        ...prev,
        autoRoadConnect: nextEnabled,
        lastEventBanner: `🛣 Nối đường tự động: ${
          nextEnabled ? 'BẬT' : 'TẮT'
        } — ${nextEnabled ? 'giữ nguyên snap hiện có' : 'chỉ nối theo trục cho thao tác mới'}.`,
      };
    });
  }, []);

  // Đồng bộ cờ toàn cục cho gridSnapping mỗi khi trạng thái đổi (kể cả tải save).
  useEffect(() => {
    setAutoRoadConnectEnabled(gameState.autoRoadConnect ?? true);
  }, [gameState.autoRoadConnect]);

  const triggerBudgetInsufficientFeedback = useCallback(() => {
    soundEngine.playBudgetInsufficient();
    suppressNextBannerToastRef.current = true;
    if (eventBannerTimerRef.current !== null) {
      window.clearTimeout(eventBannerTimerRef.current);
      eventBannerTimerRef.current = null;
    }
    setEventBannerToast(null);
    setBudgetToastClosing(false);
    setBudgetToast('Ngân sách không đủ');
    setIsTreasuryShaking(false);
    setIsTreasuryFlashing(false);
    setGameState((prev) => ({
      ...prev,
      budgetInsufficientNonce: (prev.budgetInsufficientNonce ?? 0) + 1,
    }));
    window.requestAnimationFrame(() => {
      setIsTreasuryShaking(true);
      setIsTreasuryFlashing(true);
    });
  }, []);

  useEffect(() => {
    if (!budgetToast) return;
    const fadeOutTimer = window.setTimeout(() => {
      setBudgetToastClosing(true);
    }, 1700);
    const removeTimer = window.setTimeout(() => {
      setBudgetToast(null);
      setBudgetToastClosing(false);
    }, 2000);
    return () => {
      window.clearTimeout(fadeOutTimer);
      window.clearTimeout(removeTimer);
    };
  }, [budgetToast]);

  useEffect(() => {
    if (!isTreasuryShaking) return;
    const timer = window.setTimeout(() => {
      setIsTreasuryShaking(false);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [isTreasuryShaking]);

  useEffect(() => {
    if (!isTreasuryFlashing) return;
    const timer = window.setTimeout(() => {
      setIsTreasuryFlashing(false);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isTreasuryFlashing]);

  // Hoàn tất 5 bước Nhiệm vụ Tân thủ -> tự thu gọn widget và phát Toast xanh ngọc chúc mừng
  useEffect(() => {
    if (
      gameState.mode === 'playing' &&
      !prevOnboardingCompletedRef.current &&
      gameState.onboardingCompleted
    ) {
      soundEngine.playLevelUp();
      setGameState((prev) => ({
        ...prev,
        lastEventBanner:
          '🎉 ĐÃ HOÀN THÀNH 5 BƯỚC KHỞI NGHIỆP! Bảng nhiệm vụ đã tự thu gọn để mở rộng không gian quy hoạch.',
      }));
    }
    prevOnboardingCompletedRef.current = gameState.onboardingCompleted;
  }, [gameState.mode, gameState.onboardingCompleted]);

  // Hiển thị toast hợp nhất (tối đa 1 toast tại một thời điểm, tự ẩn sau 2000ms, gom nhóm xây liên tiếp 3000ms).
  const showEventBanner = useCallback((text: string) => {
    if (eventBannerTimerRef.current !== null) {
      window.clearTimeout(eventBannerTimerRef.current);
    }
    setBudgetToast(null);
    setBudgetToastClosing(false);

    let displayText = text;
    const isPositiveEmerald =
      text.includes('GIẢI TRỪ KHỦNG HOẢNG') ||
      text.includes('HOÀN THÀNH 5 BƯỚC') ||
      text.includes('GÓI CỨU TRỢ THIÊN TAI');
    setEventBannerTone(isPositiveEmerald ? 'emerald' : 'amber');

    const buildMatch = text.match(
      /^Khởi công (.+?)\s*(?:\[[^\]]+\])?\s*tại\s*\(/
    );
    if (buildMatch) {
      const rawBase = buildMatch[1].replace(/\s*#\d+\s*$/, '').trim();
      const now = Date.now();
      const prevBatch = buildToastBatchRef.current;
      if (
        prevBatch &&
        prevBatch.baseName === rawBase &&
        now - prevBatch.timestamp <= 3000
      ) {
        const nextCount = prevBatch.count + 1;
        buildToastBatchRef.current = {
          baseName: rawBase,
          count: nextCount,
          timestamp: now,
        };
        displayText = `Hoàn thiện ${nextCount} ${rawBase}!`;
      } else {
        buildToastBatchRef.current = {
          baseName: rawBase,
          count: 1,
          timestamp: now,
        };
      }
    } else {
      buildToastBatchRef.current = null;
    }

    setEventBannerToast(displayText);
    eventBannerTimerRef.current = window.setTimeout(() => {
      setEventBannerToast(null);
      eventBannerTimerRef.current = null;
    }, isPositiveEmerald ? 3200 : 2000);
  }, []);

  useEffect(() => {
    if (suppressNextBannerToastRef.current) {
      suppressNextBannerToastRef.current = false;
      return;
    }
    const text = gameState.lastEventBanner?.trim();
    if (!text) {
      setEventBannerToast(null);
      return;
    }
    showEventBanner(text);
  }, [gameState.lastEventBanner, showEventBanner]);

  useEffect(
    () => () => {
      if (eventBannerTimerRef.current !== null) {
        window.clearTimeout(eventBannerTimerRef.current);
      }
    },
    []
  );

  const closeHudMenus = useCallback(() => {
    setMacroPopoverOpen(false);
    setWelfarePopoverOpen(false);
    setTimeMenuOpen(false);
    setToolsMenuOpen(false);
  }, []);

  const toggleMacroPopover = useCallback(() => {
    soundEngine.playClick();
    setMacroPopoverOpen((prev) => {
      const next = !prev;
      setWelfarePopoverOpen(false);
      setTimeMenuOpen(false);
      setToolsMenuOpen(false);
      return next;
    });
  }, []);

  const toggleWelfarePopover = useCallback(() => {
    soundEngine.playClick();
    setWelfarePopoverOpen((prev) => {
      const next = !prev;
      setMacroPopoverOpen(false);
      setTimeMenuOpen(false);
      setToolsMenuOpen(false);
      return next;
    });
  }, []);

  const toggleTimeMenu = useCallback(() => {
    soundEngine.playClick();
    setTimeMenuOpen((prev) => {
      const next = !prev;
      setMacroPopoverOpen(false);
      setWelfarePopoverOpen(false);
      setToolsMenuOpen(false);
      return next;
    });
  }, []);

  const toggleToolsMenu = useCallback(() => {
    soundEngine.playClick();
    setToolsMenuOpen((prev) => {
      const next = !prev;
      setMacroPopoverOpen(false);
      setWelfarePopoverOpen(false);
      setTimeMenuOpen(false);
      return next;
    });
  }, []);

  // Chạm/click ra ngoài cụm menu HUD -> tự đóng tất cả menu gọn
  useEffect(() => {
    if (!macroPopoverOpen && !welfarePopoverOpen && !timeMenuOpen && !toolsMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('[data-hud-menu-root]')) return;
      closeHudMenus();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [macroPopoverOpen, welfarePopoverOpen, timeMenuOpen, toolsMenuOpen, closeHudMenus]);

  // Khi thua cuộc (gameover) tự đóng toàn bộ modal/drawer/menu phụ để lộ màn hình Game Over.
  useEffect(() => {
    if (gameState.mode !== 'gameover') return;
    setBankModalOpen(false);
    setSettlementModalOpen(false);
    setActivePolicyDrawer(null);
    setContextMenu(null);
    setHowToPlayOpen(false);
    setRegionMapOpen(false);
    setMacroPopoverOpen(false);
    setWelfarePopoverOpen(false);
    setTimeMenuOpen(false);
    setToolsMenuOpen(false);
  }, [gameState.mode]);

  useEffect(() => {
    document.body.dataset.state = gameState.mode;
  }, [gameState.mode]);

  // Vòng lặp requestAnimationFrame Accumulator (accumulator += Math.min(dt, 100)), tự động đóng băng khi document.visibilityState === 'hidden'
  useEffect(() => {
    if (gameState.mode !== 'playing') return;
    const intervalMs = gameState.dayTickIntervalMs || 6000;
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    const loop = (now: number) => {
      if (document.visibilityState === 'hidden') {
        lastTime = now;
      } else {
        const dt = Math.max(0, now - lastTime);
        lastTime = now;
        accumulator += Math.min(dt, 100);
        if (accumulator >= intervalMs) {
          accumulator -= intervalMs;
          setGameState((prev) => stepSimulationDay(prev));
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [gameState.mode, gameState.dayTickIntervalMs]);

  const handleSelectDifficulty = useCallback((diff: DifficultyLevel) => {
    soundEngine.playClick();
    setGameState((prev) => ({
      ...createInitialGameState(false, diff),
      lastSavedAt: prev.lastSavedAt,
    }));
  }, []);

  const handleContinueEndless = useCallback(() => {
    soundEngine.playBuild();
    setGameState((prev) => {
      const next = continueEndlessAfterVictory(prev);
      const ts = saveGameStateToLocalStorage(next);
      return ts ? { ...next, lastSavedAt: ts } : next;
    });
  }, []);

  const handleStartGame = useCallback(() => {
    soundEngine.playBuild();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setGameState((prev) => {
      const next = createInitialGameState(true, prev.difficulty);
      return next;
    });
  }, []);

  const handleContinueSavedSession = useCallback(() => {
    soundEngine.playBuild();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const saved = loadGameStateFromLocalStorage();
    if (saved && hasPlayerActuallyPlayed(saved)) {
      const reconciled = reconcileCityCrisisState({
        ...saved,
        mode: 'playing',
        snapshot: null,
      });
      setGameState(reconciled);
    } else {
      setGameState((prev) =>
        reconcileCityCrisisState({ ...prev, mode: 'playing', snapshot: null })
      );
    }
  }, []);

  const handleRestartGame = useCallback(() => {
    soundEngine.playBuild();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setActivePolicyDrawer(null);
    setContextMenu(null);
    setPendingPlacementRisk(null);
    setRegionMapOpen(false);
    setSettlementModalOpen(false);
    setBankModalOpen(false);
    setHeatmapMode('none');
    setAdvisorHudOpen(false);
    clearBuildingFocus();
    setLastAutoAdvisorReportId(null);
    setBudgetToast(null);
    setBudgetToastClosing(false);
    setIsTreasuryFlashing(false);
    closeHudMenus();
    clearSavedGameState();
    setGameState((prev) => createInitialGameState(true, prev.difficulty));
  }, [closeHudMenus, clearBuildingFocus]);

  const handleReturnTitle = useCallback(() => {
    soundEngine.playClick();
    setActivePolicyDrawer(null);
    setContextMenu(null);
    setPendingPlacementRisk(null);
    setRegionMapOpen(false);
    setSettlementModalOpen(false);
    setBankModalOpen(false);
    setHeatmapMode('none');
    setAdvisorHudOpen(false);
    clearBuildingFocus();
    setLastAutoAdvisorReportId(null);
    setBudgetToast(null);
    setBudgetToastClosing(false);
    setIsTreasuryFlashing(false);
    closeHudMenus();
    setGameState((prev) => ({
      ...prev,
      mode: 'title',
    }));
  }, [closeHudMenus, clearBuildingFocus]);

  const handleClearAutoSave = useCallback(() => {
    soundEngine.playClick();
    clearSavedGameState();
    setGameState((prev) => ({
      ...prev,
      lastSavedAt: null,
    }));
  }, []);

  const handleTogglePause = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => {
      if (prev.mode === 'playing') return { ...prev, mode: 'paused' };
      if (prev.mode === 'paused') return { ...prev, mode: 'playing' };
      return prev;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    soundEngine.toggleMute();
    setAudioSettings(soundEngine.getAudioSettings());
  }, []);

  const handleChangeSfxVolume = useCallback((volume: number) => {
    const next = soundEngine.setSfxVolume(volume);
    setAudioSettings(next);
  }, []);

  const handleChangeAmbientVolume = useCallback((volume: number) => {
    const next = soundEngine.setAmbientVolume(volume);
    setAudioSettings(next);
  }, []);

  const handleReleaseToolToFreePan = useCallback(() => {
    soundEngine.playClick();
    setHoverInfo(null);
    setGameState((prev) => ({
      ...prev,
      selectedTool: 'inspect',
      lastEventBanner:
        'Chế độ Khảo Sát / Lia Tự Do [ESC · Shift] — Chạm vào công trình đã xây để xem Nhân Sự & Thuế CIT.',
    }));
  }, []);

  const handleRenameBuilding = useCallback(
    (x: number, z: number, customName: string) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const next = renameBuildingAt(prev, x, z, customName);
        const savedAt = saveGameStateToLocalStorage(next);
        return savedAt ? { ...next, lastSavedAt: savedAt } : next;
      });
    },
    []
  );

  const applyPlayerCrisisCheck = useCallback(
    (prevState: CityGameState, candidateState: CityGameState): CityGameState => {
      const withDev = reconcileDevModeState(candidateState);
      const crisisStatus = evaluateCityCrisisStatus(withDev);
      const nextState = crisisStatus.shouldClearCrisis
        ? reconcileCityCrisisState(withDev)
        : withDev;
      if (prevState.isCrisis && !nextState.isCrisis) {
        soundEngine.playLevelUp();
      }
      return nextState;
    },
    []
  );

  const executeToolOnTile = useCallback(
    (x: number, z: number, customTool?: ToolId) => {
      setContextMenu(null);
      setGameState((prev) => {
        const activeTool = customTool ?? prev.selectedTool;

        // MDP-01: Cho phép thấu chi khẩn cấp tới -1,5 Tỷ VNĐ riêng cho Cống thoát nước; các công trình khác khóa khi < 0
        if (activeTool !== 'inspect') {
          if (activeTool === 'sub_drainage') {
            if (prev.treasury - DRAINAGE_BUILD_COST < EMERGENCY_DRAINAGE_OVERDRAFT) {
              triggerBudgetInsufficientFeedback();
              return {
                ...prev,
                selectedTile: { x, z },
                lastEventBanner: `Vượt hạn mức thấu chi chống ngập (${EMERGENCY_DRAINAGE_OVERDRAFT} Tỷ VNĐ)!`,
              };
            }
          } else if (prev.treasury < 0) {
            triggerBudgetInsufficientFeedback();
            return {
              ...prev,
              selectedTile: { x, z },
              lastEventBanner:
                'Ngân sách không đủ! Không thể xây công trình khi ngân sách < 0 (chỉ Cống thoát nước được dùng thấu chi tới -1,5 Tỷ).',
            };
          }
        }

        const res = applyToolToTile(prev, x, z, customTool, false);
        if (res.success) {
          if (activeTool === 'act_reserve_land') {
            soundEngine.playLandStamp();
            setPulseEventCount((c) => c + 1);
          } else if (res.effectType === 'clearance') {
            soundEngine.playClearance();
            setPulseEventCount((c) => c + 1);
            clearBuildingFocus();
          } else if (res.effectType === 'drainage') {
            soundEngine.playDrainage();
            setPulseEventCount((c) => c + 1);
          } else if (res.effectType === 'build') {
            soundEngine.playBuildByCategory(activeTool);
            setPulseEventCount((c) => c + 1);
          } else {
            soundEngine.playClick();
          }
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          if (savedAt) {
            return { ...resolved, lastSavedAt: savedAt };
          }
          return resolved;
        } else {
          if (
            res.message.includes('Ngân sách') ||
            (activeTool !== 'sub_drainage' && prev.treasury < 0)
          ) {
            triggerBudgetInsufficientFeedback();
          } else {
            soundEngine.playError();
            if (res.nextState.lastEventBanner) {
              showEventBanner(res.nextState.lastEventBanner);
            }
          }
        }
        return res.nextState;
      });
    },
    [
      applyPlayerCrisisCheck,
      triggerBudgetInsufficientFeedback,
      showEventBanner,
      clearBuildingFocus,
    ]
  );

  const handleTileClick = useCallback(
    (x: number, z: number) => {
      // MB-01b: Khi người chơi chạm lên bản đồ 3D trên Mobile -> tự động ẩn thanh xem nhanh công trình
      if (mobileDockPreviewVisible) {
        handleDismissDockPreview();
      }
      // Ở chế độ Khảo Sát / Lia Tự Do (inspect), nếu chạm/click vào công trình đã xây thì mở bảng Chi Tiết Nhân Sự & Thuế CIT
      const clickedTile = gameState.grid[z]?.[x];
      if (
        gameState.selectedTool === 'inspect' &&
        clickedTile &&
        (isBuiltStructure(clickedTile.type) || clickedTile.isReservedPublicLand)
      ) {
        soundEngine.playClick();
        setHoverInfo(null);
        setContextMenu({
          x,
          z,
          clientX: Math.max(16, Math.round(window.innerWidth / 2 - 186)),
          clientY: 88,
        });
        setGameState((prev) => ({
          ...prev,
          selectedTile: { x, z },
        }));
        return;
      }

      if (
        focusedBuildingId ||
        focusedTileCoords
      ) {
        if (
          !clickedTile ||
          (!isBuiltStructure(clickedTile.type) && !clickedTile.isReservedPublicLand) ||
          focusedTileCoords?.x !== x ||
          focusedTileCoords?.z !== z
        ) {
          clearBuildingFocus();
        }
      }

      // Pre-flight Check (evaluatePlacementRisk): Kiểm tra thiếu nhân sự hoặc Upkeep > 15% thu nhập dự kiến trước khi trừ tiền
      if (
        gameState.selectedTool !== 'inspect' &&
        gameState.selectedTool !== 'act_clearance' &&
        gameState.selectedTool !== 'act_reserve_land' &&
        gameState.selectedTool !== 'sub_drainage' &&
        gameState.treasury >= 0
      ) {
        const placeCheck = canPlaceToolAtTile(
          gameState,
          x,
          z,
          gameState.selectedTool,
          false
        );
        if (!placeCheck.allowed) {
          const reason =
            placeCheck.reason ||
            'Không thể đặt công trình tại ô đất này. Hãy kiểm tra đường giao thông, va chạm hoặc ngân sách.';
          soundEngine.playError();
          showEventBanner(reason);
          setGameState((prev) => ({
            ...prev,
            selectedTile: { x, z },
            lastEventBanner: reason,
          }));
          return;
        }
        const riskEval = evaluatePlacementRisk(
          gameState,
          gameState.selectedTool,
          x,
          z
        );
        if (riskEval.hasRisk) {
          soundEngine.playClick();
          setPendingPlacementRisk({
            x,
            z,
            toolId: gameState.selectedTool,
            risk: riskEval,
          });
          return;
        }
      }

      executeToolOnTile(x, z);
    },
    [
      executeToolOnTile,
      gameState,
      mobileDockPreviewVisible,
      handleDismissDockPreview,
      showEventBanner,
      focusedBuildingId,
      focusedTileCoords,
      clearBuildingFocus,
    ]
  );

  const handleTileRightClick = useCallback(
    (x: number, z: number, clientX: number, clientY: number) => {
      soundEngine.playClick();
      setHoverInfo(null);
      setContextMenu({ x, z, clientX, clientY });
      setGameState((prev) => ({
        ...prev,
        selectedTool: 'inspect',
        selectedTile: { x, z },
      }));
    },
    []
  );

  const handleUpgradeTile = useCallback(
    (x: number, z: number) => {
      setContextMenu(null);
      setGameState((prev) => {
        const res = upgradeTileInPlace(prev, x, z);
        if (res.success) {
          soundEngine.playUpgrade();
          setPulseEventCount((c) => c + 1);
          clearBuildingFocus();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        if (res.message.includes('Ngân sách') || prev.treasury < 0) {
          triggerBudgetInsufficientFeedback();
        } else {
          soundEngine.playError();
          if (res.message) {
            showEventBanner(res.message);
          }
        }
        return res.nextState;
      });
    },
    [
      applyPlayerCrisisCheck,
      showEventBanner,
      triggerBudgetInsufficientFeedback,
      clearBuildingFocus,
    ]
  );

  const handleUpgradeFlagBoulevard = useCallback(
    (x: number, z: number) => {
      setContextMenu(null);
      setGameState((prev) => {
        const res = upgradeRoadToFlagBoulevard(prev, x, z);
        if (res.success) {
          soundEngine.playBuild();
          setPulseEventCount((c) => c + 1);
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message.includes('Ngân sách') || prev.treasury < 0) {
          triggerBudgetInsufficientFeedback();
        } else if (res.message) {
          showEventBanner(res.message);
        }
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner, triggerBudgetInsufficientFeedback]
  );

  const handleUpgradeConnectedFlagBoulevard = useCallback(
    (x: number, z: number) => {
      setContextMenu(null);
      setGameState((prev) => {
        const res = upgradeConnectedRoadsToFlagBoulevard(prev, x, z);
        if (res.success) {
          soundEngine.playBuild();
          setPulseEventCount((c) => c + 1);
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message.includes('Ngân sách') || prev.treasury < 0) {
          triggerBudgetInsufficientFeedback();
        } else if (res.message) {
          showEventBanner(res.message);
        }
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner, triggerBudgetInsufficientFeedback]
  );

  const handleUpgradeDrainage = useCallback(
    (x: number, z: number) => {
      setGameState((prev) => {
        const res = upgradeDrainageAtTile(prev, x, z);
        if (res.success) {
          soundEngine.playDrainage();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          setPulseEventCount((c) => c + 1);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message.includes('Ngân sách') || res.message.includes('thấu chi')) {
          triggerBudgetInsufficientFeedback();
        } else if (res.nextState.lastEventBanner) {
          showEventBanner(res.nextState.lastEventBanner);
        }
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner, triggerBudgetInsufficientFeedback]
  );

  const handleStartPublicLandAuction = useCallback(
    (x: number, z: number) => {
      setGameState((prev) => {
        const res = startPublicLandAuction(prev, x, z);
        if (res.success) {
          soundEngine.playClick();
          setPulseEventCount((c) => c + 1);
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message) {
          showEventBanner(res.message);
        }
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleAuctionReservedLand = useCallback(
    (x: number, z: number) => {
      setContextMenu(null);
      setGameState((prev) => {
        const res = auctionReservedLand(prev, x, z);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          setPulseEventCount((c) => c + 1);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message) {
          showEventBanner(res.message);
        }
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleQuickSelectDrainage = useCallback(() => {
    soundEngine.playClick();
    closeHudMenus();
    setDockCategory('special');
    setDockCollapsed(false);
    setOnboardingCollapsed(true);
    setGameState((prev) => ({
      ...prev,
      selectedTool: 'sub_drainage',
      lastEventBanner:
        'Đã chọn Cống Ngầm Thoát Nước — Chạm lên ô đất/công trình để lắp đặt (hỗ trợ thấu chi tới -1,5 Tỷ VNĐ).',
    }));
  }, [closeHudMenus]);

  const handleUpdatePolicy = useCallback(
    <K extends keyof MacroPolicies>(key: K, value: MacroPolicies[K]) => {
      const isSliderPolicy =
        key === 'pitLow' ||
        key === 'pitMid' ||
        key === 'pitEducated' ||
        key === 'citFdi' ||
        key === 'citMarket' ||
        key === 'citAgri' ||
        key === 'citIndustry' ||
        key === 'citShowbiz' ||
        key === 'welfareLevel';
      if (isSliderPolicy) {
        soundEngine.playSliderTick();
      } else {
        soundEngine.playPolicyApprove();
      }
      setGameState((prev) => {
        const nextPolicies = { ...prev.policies, [key]: value };
        const nextGrid = prev.grid.map((row) =>
          row.map((cell) => ({
            ...cell,
            occupantsByTier: { ...cell.occupantsByTier },
            requiredWorkers: { ...cell.requiredWorkers },
            assignedWorkers: { ...cell.assignedWorkers },
          }))
        );
        const nextMetrics = calculateMacroEconomy(
          nextGrid,
          nextPolicies,
          prev.season,
          prev.activeConcertMonths,
          prev.treasury,
          prev.crisisMonthsElapsed,
          prev.difficulty,
          undefined,
          prev.month,
          prev.year,
          prev.cityLevel ?? 1
        );
        const refreshed = refreshStateWithTradeMetrics(
          {
            ...prev,
            grid: nextGrid,
            policies: nextPolicies,
            metrics: nextMetrics,
            bestPci: Math.max(prev.bestPci, nextMetrics.pci),
          },
          prev.tradeRoutes ?? []
        );
        return applyPlayerCrisisCheck(prev, refreshed);
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleExecuteAdvisorAction = useCallback(
    (rec: AdvisorRecommendation) => {
      if (rec.locked) {
        soundEngine.playError();
        const lockText = `🔒 ${rec.requiredUnlockLabel || 'Đề xuất chưa mở khóa ở cấp độ hiện tại.'}`;
        showEventBanner(lockText);
        setGameState((prev) => ({
          ...prev,
          lastEventBanner: lockText,
        }));
        return;
      }
      soundEngine.playClick();
      if (rec.actionType === 'select_tool' && rec.toolId) {
        const matched = TOOLS.find((t) => t.id === rec.toolId);
        if (matched) {
          setDockCategory(matched.category);
          setDockCollapsed(false);
        }
        setOnboardingCollapsed(true);
        if (
          isTouchDevice ||
          (typeof window !== 'undefined' && window.innerWidth < 1024)
        ) {
          setAdvisorHudOpen(false);
        }
        setGameState((prev) => ({
          ...prev,
          selectedTool: rec.toolId!,
          lastEventBanner: `Trợ Lý Cố Vấn: Đã chọn công cụ "${rec.actionLabel}" — Hãy nhấp vào ô đất hợp lệ trên bản đồ 3D để thi công.`,
        }));
      } else if (
        rec.actionType === 'adjust_policy' &&
        rec.policyKey !== undefined &&
        rec.policyValue !== undefined
      ) {
        handleUpdatePolicy(rec.policyKey, rec.policyValue as never);
        setGameState((prev) => {
          const bannerCleared = prev.lastEventBanner?.includes('GIẢI TRỪ KHỦNG HOẢNG');
          return bannerCleared
            ? prev
            : {
                ...prev,
                lastEventBanner: `Trợ Lý Cố Vấn: Đã áp dụng quyết định "${rec.actionLabel}".`,
              };
        });
      } else if (rec.actionType === 'open_drawer' && rec.drawerTab) {
        setActivePolicyDrawer(rec.drawerTab);
      }
    },
    [handleUpdatePolicy, showEventBanner, isTouchDevice]
  );

  const handleFocusProblemBuilding = useCallback(
    (building: AdvisorProblemBuilding) => {
      soundEngine.playClick();
      const target = building.targetTile ?? { x: building.x, z: building.z };
      setContextMenu(null);
      setFocusedBuildingId(building.instanceId);
      setFocusedTileCoords({ x: target.x, z: target.z });
      setGameState((prev) => ({
        ...prev,
        selectedTile: { x: target.x, z: target.z },
        lastEventBanner: `📍 Đã định vị 3D tới ${building.customName} (${target.x + 1},${target.z + 1}) — Bấm Esc để thoát theo dõi.`,
      }));
    },
    []
  );

  const handleSwitchUniversityOwnership = useCallback(
    (x: number, z: number) => {
      setGameState((prev) => {
        const res = switchUniversityOwnership(prev, x, z);
        if (res.success) {
          soundEngine.playUpgrade();
          setPulseEventCount((c) => c + 1);
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const bannerMsg =
            prev.isCrisis && !resolved.isCrisis
              ? resolved.lastEventBanner
              : res.message;
          if (bannerMsg) showEventBanner(bannerMsg);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message) showEventBanner(res.message);
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleSetUniversityTuition = useCallback(
    (x: number, z: number, multiplier: number) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const res = setUniversityTuitionMultiplier(prev, x, z, multiplier);
        const resolved = applyPlayerCrisisCheck(prev, res.nextState);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleToggleResearchTarget = useCallback(
    (riX: number, riZ: number, uniX: number, uniZ: number) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const res = toggleResearchInstituteTargetUniversity(
          prev,
          riX,
          riZ,
          uniX,
          uniZ
        );
        if (res.success) {
          soundEngine.playUpgrade();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          if (res.message) showEventBanner(res.message);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message) showEventBanner(res.message);
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleToggleResearchAutoRenew = useCallback(
    (riX: number, riZ: number) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const nextState = toggleResearchInstituteAutoRenew(prev, riX, riZ);
        const resolved = applyPlayerCrisisCheck(prev, nextState);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleExecuteResearchExchange = useCallback(
    (riX: number, riZ: number, studentCount: number) => {
      setGameState((prev) => {
        const res = executeResearchStudentExchange(
          prev,
          riX,
          riZ,
          studentCount
        );
        if (res.success) {
          soundEngine.playUpgrade();
          setPulseEventCount((c) => c + 1);
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const bannerMsg =
            prev.isCrisis && !resolved.isCrisis
              ? resolved.lastEventBanner
              : res.message;
          if (bannerMsg) showEventBanner(bannerMsg);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        if (res.message) showEventBanner(res.message);
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleDismissResearchShortageAlert = useCallback((alertId: string) => {
    soundEngine.playClick();
    setGameState((prev) => {
      const nextState = dismissResearchShortageAlert(prev, alertId);
      const savedAt = saveGameStateToLocalStorage(nextState);
      return savedAt ? { ...nextState, lastSavedAt: savedAt } : nextState;
    });
  }, []);

  const handleLocateTileCoords = useCallback(
    (coords: { x: number; z: number }) => {
      soundEngine.playClick();
      setFocusedBuildingId(null);
      setFocusedTileCoords({ x: coords.x, z: coords.z });
      setContextMenu({ x: coords.x, z: coords.z, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
      setGameState((prev) => ({
        ...prev,
        selectedTile: { x: coords.x, z: coords.z },
      }));
    },
    []
  );

  const handleLocateResearchAlert = useCallback((x: number, z: number) => {
    soundEngine.playClick();
    setFocusedBuildingId(null);
    setFocusedTileCoords({ x, z });
    setContextMenu({ x, z, clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 });
    setGameState((prev) => ({
      ...prev,
      selectedTile: { x, z },
      lastEventBanner: `📍 Đã định vị Viện Nghiên Cứu (${x + 1},${z + 1}) để xử lý thiếu sinh viên trao đổi.`,
    }));
  }, []);

  const handleBatchFixAdvisorCategory = useCallback(
    (category: AdvisorProblemCategory, toolId: ToolId) => {
      soundEngine.playClick();
      const matched = TOOLS.find((t) => t.id === toolId);
      if (matched) {
        setDockCategory(matched.category);
        setDockCollapsed(false);
      }
      setOnboardingCollapsed(true);
      if (
        isTouchDevice ||
        (typeof window !== 'undefined' && window.innerWidth < 1024)
      ) {
        setAdvisorHudOpen(false);
      }
      const catHint =
        category === 'flood'
          ? 'Đã chọn Cống Ngầm Thoát Nước — Hãy bấm vào các công trình bị ngập trên bản đồ để lắp cống.'
          : category === 'staff'
          ? 'Đã chọn Nhà ở — Hãy bổ sung khu dân cư để cấp đủ nhân sự cho công trình.'
          : 'Đã chọn công cụ khắc phục — Hãy đặt lên bản đồ 3D.';
      setGameState((prev) => ({
        ...prev,
        selectedTool: toolId,
        lastEventBanner: `Trợ Lý Cố Vấn: ${catHint}`,
      }));
    },
    [isTouchDevice]
  );

  const handleTriggerConcert = useCallback(() => {
    setGameState((prev) => {
      const res = triggerShowbizConcert(prev);
      if (res.success) {
        soundEngine.playConcert();
        setPulseEventCount((c) => c + 1);
        return applyPlayerCrisisCheck(prev, res.nextState);
      } else {
        soundEngine.playError();
      }
      return res.nextState;
    });
  }, [applyPlayerCrisisCheck]);

  const handleAdvanceDayManual = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => stepSimulationDay(prev));
  }, []);

  const handleAdvanceMonthManual = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => stepSimulationMonth(prev));
  }, []);

  const handleSwitchSeason = useCallback(
    (season: SeasonType) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const nextGrid = prev.grid.map((row) =>
          row.map((cell) => ({
            ...cell,
            occupantsByTier: { ...cell.occupantsByTier },
            requiredWorkers: { ...cell.requiredWorkers },
            assignedWorkers: { ...cell.assignedWorkers },
          }))
        );
        const nextMetrics = calculateMacroEconomy(
          nextGrid,
          prev.policies,
          season,
          prev.activeConcertMonths,
          prev.treasury,
          prev.crisisMonthsElapsed,
          prev.difficulty,
          undefined,
          prev.month,
          prev.year,
          prev.cityLevel ?? 1
        );
        const updated = refreshStateWithTradeMetrics(
          {
            ...prev,
            season,
            grid: nextGrid,
            metrics: nextMetrics,
            lastEventBanner:
              season === 'high_tide'
                ? `Đang mô phỏng Đỉnh Triều Cường: ${nextMetrics.floodedTileCount} phân khu ngập nước!`
                : season === 'monsoon'
                ? `Đang mô phỏng Mùa Mưa Bão: Kiểm tra hệ thống ống thoát nước ngầm.`
                : 'Thời tiết chuyển sang Mùa Khô nắng ráo.',
          },
          prev.tradeRoutes ?? []
        );
        return applyPlayerCrisisCheck(prev, updated);
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleSelectRegion = useCallback(
    (rx: number, rz: number, biome?: RegionBiome) => {
      setGameState((prev) => {
        const res = selectOrUnlockRegion(prev, rx, rz, biome);
        if (res.error) {
          soundEngine.playError();
          return {
            ...prev,
            lastEventBanner: res.error,
          };
        }
        soundEngine.playBuild();
        setRegionMapOpen(false);
        clearBuildingFocus();
        const resolved = applyPlayerCrisisCheck(prev, res.nextState);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck, clearBuildingFocus]
  );

  const handleAddTradeRoute = useCallback(
    (
      fromRegionKey: string,
      toRegionKey: string,
      commodity: TradeResourceType,
      laborTier?: keyof LaborTierCounts
    ) => {
      setGameState((prev) => {
        const res = addInterRegionTradeRoute(
          prev,
          fromRegionKey,
          toRegionKey,
          commodity,
          laborTier
        );
        if (!res.success) {
          soundEngine.playError();
          return res.nextState;
        }
        soundEngine.playBuild();
        const resolved = applyPlayerCrisisCheck(prev, res.nextState);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleToggleTradeRoute = useCallback(
    (routeId: string) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const next = toggleInterRegionTradeRoute(prev, routeId);
        const resolved = applyPlayerCrisisCheck(prev, next);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleRemoveTradeRoute = useCallback(
    (routeId: string) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const next = removeInterRegionTradeRoute(prev, routeId);
        const resolved = applyPlayerCrisisCheck(prev, next);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleTakeLoan = useCallback(
    (principal: number, termMonths: 6 | 12) => {
      setGameState((prev) => {
        const res = takeBankLoan(prev, principal, termMonths);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleRepayLoanEarly = useCallback(
    (loanId: string) => {
      setGameState((prev) => {
        const res = repayBankLoanEarly(prev, loanId);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleRestructureAllLoans = useCallback(() => {
    setGameState((prev) => {
      const res = restructureAllLoans(prev);
      if (res.success) {
        soundEngine.playCashRegister();
        const resolved = applyPlayerCrisisCheck(prev, res.nextState);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      }
      soundEngine.playError();
      return res.nextState;
    });
  }, [applyPlayerCrisisCheck]);

  const handleCreateDeposit = useCallback(
    (principal: number, termMonths: 6 | 12) => {
      setGameState((prev) => {
        const res = createBankDeposit(prev, principal, termMonths);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleWithdrawDepositEarly = useCallback(
    (depositId: string) => {
      setGameState((prev) => {
        const res = withdrawDepositEarly(prev, depositId);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleSettleAndCloseDeposit = useCallback(
    (depositId: string) => {
      setGameState((prev) => {
        const res = settleAndCloseDeposit(prev, depositId);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleClaimDisasterReliefGrant = useCallback(() => {
    setGameState((prev) => {
      const res = claimDisasterReliefGrant(prev);
      if (res.success) {
        soundEngine.playCashRegister();
        const resolved = applyPlayerCrisisCheck(prev, res.nextState);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      }
      soundEngine.playError();
      return res.nextState;
    });
  }, [applyPlayerCrisisCheck]);

  const handleUnreservePublicLand = useCallback(
    (x: number, z: number) => {
      setGameState((prev) => {
        const res = unreservePublicLand(prev, x, z);
        if (res.success) {
          soundEngine.playLandStamp();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleMortgageReservedLand = useCallback(
    (x: number, z: number) => {
      setGameState((prev) => {
        const res = mortgageReservedLand(prev, x, z);
        if (res.success) {
          soundEngine.playCashRegister();
          const resolved = applyPlayerCrisisCheck(prev, res.nextState);
          const savedAt = saveGameStateToLocalStorage(resolved);
          return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
        }
        soundEngine.playError();
        return res.nextState;
      });
    },
    [applyPlayerCrisisCheck]
  );

  const handleDevUpdateConfig = useCallback(
    (patch: Partial<DevModeConfig>) => {
      soundEngine.playClick();
      setGameState((prev) => {
        const updated = updateDevModeConfig(prev, patch);
        const resolved = applyPlayerCrisisCheck(prev, updated);
        showEventBanner(resolved.lastEventBanner);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleDevAddTreasury = useCallback(
    (amountBillion = 5000) => {
      soundEngine.playCashRegister();
      setGameState((prev) => {
        const updated = applyDevAddTreasury(prev, amountBillion);
        const resolved = applyPlayerCrisisCheck(prev, updated);
        showEventBanner(resolved.lastEventBanner);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleDevSetCityLevel = useCallback(
    (targetLevel: CityLevel) => {
      soundEngine.playLevelUp();
      setGameState((prev) => {
        const updated = applyDevSetCityLevel(prev, targetLevel);
        const resolved = applyPlayerCrisisCheck(prev, updated);
        showEventBanner(resolved.lastEventBanner);
        const savedAt = saveGameStateToLocalStorage(resolved);
        return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
      });
    },
    [applyPlayerCrisisCheck, showEventBanner]
  );

  const handleDevFullBoost = useCallback(() => {
    soundEngine.playLevelUp();
    setGameState((prev) => {
      const updated = applyDevFullBoost(prev);
      const resolved = applyPlayerCrisisCheck(prev, updated);
      showEventBanner(resolved.lastEventBanner);
      const savedAt = saveGameStateToLocalStorage(resolved);
      return savedAt ? { ...resolved, lastSavedAt: savedAt } : resolved;
    });
  }, [applyPlayerCrisisCheck, showEventBanner]);

  // Chặn lan truyền sự kiện chuột trên thanh HUD để không bị truyền ngược xuống lớp Three.js canvas phía sau
  const stopHudPropagation = useCallback((e: React.SyntheticEvent) => {
    e.stopPropagation();
    setHoverInfo(null);
  }, []);

  // HK-01: Toàn bộ phím tắt được quản lý tập trung tại useGameHotkeys (nguồn duy nhất).
  useGameHotkeys({
    gameState,
    setGameState,
    dockCategory,
    isBuildDockOpen: !dockCollapsed,
    setDockCategory,
    setDockCollapsed,
    onToggleOnboarding: handleToggleOnboarding,
    pendingPlacementRisk,
    setPendingPlacementRisk,
    bankModalOpen,
    setBankModalOpen,
    settlementModalOpen,
    howToPlayOpen,
    setHowToPlayOpen,
    regionMapOpen,
    setRegionMapOpen,
    contextMenu,
    setContextMenu,
    activePolicyDrawer,
    setActivePolicyDrawer,
    hudMenusOpen:
      macroPopoverOpen || welfarePopoverOpen || timeMenuOpen || toolsMenuOpen,
    onCloseHudMenus: closeHudMenus,
    hasBuildingFocus: Boolean(focusedBuildingId || focusedTileCoords),
    onClearBuildingFocus: clearBuildingFocus,
    setHeatmapMode,
    onSelectBuildTool: handleSelectBuildTool,
    onSetDayTickInterval: handleChangeDayTickInterval,
    handleStartGame,
    handleRestartGame,
    handleTogglePause,
    handleToggleMute,
    handleReleaseToolToFreePan,
    handleToggleAdvisorHud,
    handleOpenSettlementModal,
    handleCloseSettlementModal,
    handleTriggerConcert,
  });

  const advisorBriefing = generateCityAdvisorBriefing(gameState);
  const currentLevelSpec =
    CITY_LEVEL_SPECS[gameState.cityLevel] ?? CITY_LEVEL_SPECS[1];
  const nextLevelSpec =
    gameState.cityLevel < 5
      ? CITY_LEVEL_SPECS[(gameState.cityLevel + 1) as 2 | 3 | 4 | 5]
      : null;
  const onboardingProgress = evaluateOnboardingProgress(
    gameState.grid,
    gameState.metrics.population,
    gameState.cityLevel,
    gameState.completedQuests
  );
  const activeOnboardingQuest =
    ONBOARDING_QUESTS.find((q) => q.step === onboardingProgress.onboardingStep) ??
    ONBOARDING_QUESTS[ONBOARDING_QUESTS.length - 1];
  // REG05.0: Mở khóa Giao thương Liên Vùng theo Thành phố Trung tâm (toàn cục),
  // không dùng cityLevel của vùng đang điều hành.
  const region9x9Unlocked = isInterRegionTradeUnlocked(gameState);

  const activeCoords = hoverInfo ?? gameState.selectedTile;
  const activeTile =
    activeCoords &&
    gameState.grid[activeCoords.z] &&
    gameState.grid[activeCoords.z][activeCoords.x]
      ? gameState.grid[activeCoords.z][activeCoords.x]
      : null;

  const activeClearanceInfo = activeTile
    ? calculateLandClearanceCost(
        activeTile,
        gameState.policies.compensationLevel,
        gameState.difficulty
      )
    : null;

  const creditInfo = getCreditLimitInfo(gameState);

  const selectedToolFinancialPreview: BuildingFinancialPreview | null =
    gameState.selectedTool !== 'inspect' &&
    gameState.selectedTool !== 'act_clearance' &&
    gameState.selectedTool !== 'sub_drainage'
      ? getBuildingFinancialPreview(
          gameState.selectedTool,
          gameState.policies,
          gameState.difficulty,
          creditInfo.constructionSurchargePercent
        )
      : null;

  const seasonLabel =
    gameState.season === 'dry'
      ? 'Mùa Khô'
      : gameState.season === 'monsoon'
      ? 'Mùa Mưa Bão'
      : 'Đỉnh Triều Cường';

  const pendingPlacementFinancialPreview =
    pendingPlacementRisk &&
    pendingPlacementRisk.toolId !== 'inspect' &&
    pendingPlacementRisk.toolId !== 'act_clearance' &&
    pendingPlacementRisk.toolId !== 'sub_drainage'
      ? getBuildingFinancialPreview(
          pendingPlacementRisk.toolId,
          gameState.policies,
          gameState.difficulty,
          creditInfo.constructionSurchargePercent
        )
      : null;

  return (
    <main className="relative w-screen h-screen overflow-hidden select-none bg-[#0c141d]">
      {/* Isolated 3D WebGL Canvas */}
      <CityViewport3D
        viewingCity={viewingCity}
        gameState={gameState}
        graphicQuality={ultra ? 'ultra' : graphicQuality}
        heatmapMode={heatmapMode}
        focusedTileCoords={focusedTileCoords}
        onDetectSoftwareGl={handleDetectSoftwareGl}
        onTileClick={handleTileClick}
        onTileRightClick={handleTileRightClick}
        onTileHover={setHoverInfo}
        cameraPresetTrigger={cameraPresetTrigger}
        pulseEventCount={pulseEventCount}
      />

      {/* Lightweight Hover Name Badge (tự ẩn trên thiết bị cảm ứng để không cản trở thao tác vuốt) */}
      {gameState.mode === 'playing' && !isTouchDevice && (
        <BuildingHoverTooltip
          hoverInfo={hoverInfo}
          grid={gameState.grid}
          selectedTool={gameState.selectedTool}
          hasContextMenuOpen={Boolean(contextMenu)}
        />
      )}

      {/* Right-Click / Mobile Tap Building Context Menu (Thanh ngang 3 cột Zero-Scroll) */}
      {gameState.mode === 'playing' && (
        <BuildingContextMenu
          contextMenu={contextMenu}
          gameState={gameState}
          onUpdatePolicy={handleUpdatePolicy}
          onApplyToolOnTile={executeToolOnTile}
          onUpgradeTile={handleUpgradeTile}
          onUpgradeDrainage={handleUpgradeDrainage}
          onUpgradeFlagBoulevard={handleUpgradeFlagBoulevard}
          onUpgradeConnectedFlagBoulevard={handleUpgradeConnectedFlagBoulevard}
          onRenameBuilding={handleRenameBuilding}
          onUnreservePublicLand={handleUnreservePublicLand}
          onMortgageReservedLand={handleMortgageReservedLand}
          onStartLandAuction={handleStartPublicLandAuction}
          onAuctionReservedLand={handleAuctionReservedLand}
          onSwitchUniversityOwnership={handleSwitchUniversityOwnership}
          onSetUniversityTuition={handleSetUniversityTuition}
          onToggleResearchTarget={handleToggleResearchTarget}
          onToggleResearchAutoRenew={handleToggleResearchAutoRenew}
          onExecuteResearchExchange={handleExecuteResearchExchange}
          onLocateTileCoords={handleLocateTileCoords}
          onReleaseToPan={handleReleaseToolToFreePan}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Toast thông báo Ngân sách không đủ — Góc dưới bên phải màn hình kèm hiệu ứng fade-in / fade-out */}
      {budgetToast && (
        <div
          role="alert"
          data-testid="budget-toast"
          data-fade-state={budgetToastClosing ? 'out' : 'in'}
          onMouseMove={stopHudPropagation}
          onMouseOver={stopHudPropagation}
          onClick={stopHudPropagation}
          className={`fixed bottom-4 right-4 z-[1100] hud-container rounded-xl border border-rose-400 bg-rose-600/95 px-3.5 py-2 text-xs font-extrabold text-white shadow-2xl flex items-center gap-2 ${
            budgetToastClosing ? 'toast-fade-out' : 'toast-fade-in'
          }`}
        >
          <span>⚠️ {budgetToast}</span>
        </div>
      )}

      {/* Hộp thoại Xác Nhận Rủi Ro Trước Khi Đặt Công Trình (Pre-flight Check — evaluatePlacementRisk) */}
      {gameState.mode === 'playing' && pendingPlacementRisk && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="placement-risk-dialog"
          onMouseMove={stopHudPropagation}
          onMouseOver={stopHudPropagation}
          onClick={stopHudPropagation}
          onPointerDown={stopHudPropagation}
          className="fixed inset-0 z-[1150] flex items-center justify-center bg-[#060c13]/75 p-4 pointer-events-auto"
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-amber-400 bg-[#1a1608]/98 p-4 text-amber-100 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-amber-500/40 pb-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                ⚠️ Cảnh Báo Rủi Ro Vận Hành Trước Khi Xây
              </div>
              <span className="font-mono text-[11px] font-bold text-amber-200">
                Ô ({pendingPlacementRisk.x + 1},{pendingPlacementRisk.z + 1})
              </span>
            </div>

            <p
              data-testid="placement-risk-message"
              className="text-xs text-amber-100 leading-relaxed font-medium"
            >
              {pendingPlacementRisk.risk.warningMessage}
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs bg-black/35 rounded-xl p-2.5 border border-amber-500/30">
              <div>
                <div className="text-amber-300/80 text-xs">Nhân sự thiếu hụt:</div>
                <div
                  data-testid="placement-risk-missing-workers"
                  className="font-mono font-extrabold text-amber-200"
                >
                  {pendingPlacementRisk.risk.missingWorkersTotal > 0
                    ? `Thiếu ${pendingPlacementRisk.risk.missingWorkersTotal} người`
                    : 'Đủ nhân sự'}
                </div>
              </div>
              <div>
                <div className="text-amber-300/80 text-xs">Thâm hụt dự kiến/tháng:</div>
                <div
                  data-testid="placement-risk-deficit"
                  className="font-mono font-extrabold text-rose-300"
                >
                  -{formatVnd(pendingPlacementRisk.risk.expectedMonthlyNetDeficit, true)}/tháng
                </div>
              </div>
            </div>

            {pendingPlacementFinancialPreview && (
              <div
                data-testid="placement-risk-5-metrics"
                className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-xs font-mono bg-[#0b1520]/85 rounded-xl p-2.5 border border-amber-400/30"
              >
                <div>
                  <span className="text-slate-400 font-sans">1. Vốn: </span>
                  <span className="text-amber-300 font-bold">
                    {pendingPlacementFinancialPreview.costLabel}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-sans">2. Upkeep: </span>
                  <span className="text-rose-300 font-bold">
                    {pendingPlacementFinancialPreview.upkeepLabel}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-sans">3. Nhân sự: </span>
                  <span className="text-sky-300 font-bold">
                    {pendingPlacementFinancialPreview.workersLabel}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-sans">4. Kỳ vọng: </span>
                  <span className="text-emerald-300 font-bold">
                    {pendingPlacementFinancialPreview.expectedTaxOrOutputLabel}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <span className="text-slate-400 font-sans">5. Hoàn vốn: </span>
                  <span className="text-cyan-300 font-bold">
                    {pendingPlacementFinancialPreview.paybackLabel}
                  </span>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                data-testid="cancel-risky-build-btn"
                onClick={() => {
                  soundEngine.playClick();
                  setPendingPlacementRisk(null);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                data-testid="confirm-risky-build-btn"
                onClick={() => {
                  const target = pendingPlacementRisk;
                  setPendingPlacementRisk(null);
                  executeToolOnTile(target.x, target.z, target.toolId);
                }}
                className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold cursor-pointer shadow-lg"
              >
                Vẫn Xây
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Playing HUD Overlay (z-index: 1000) — Thích nghi & tự co giãn trên cả Desktop lẫn Mobile */}
      {gameState.mode === 'playing' && (
        <div className="fixed inset-0 hud-overlay-layer z-[1000] pointer-events-none flex flex-col justify-between p-1.5 sm:p-2">
          <div className="w-full flex flex-col gap-1.5 pointer-events-none">
            <TopHudBar
              viewingCity={viewingCity}
              onToggleView={() => setViewingCity(v => !v)}
              gameState={gameState}
              currentLevelSpec={currentLevelSpec}
              nextLevelSpec={nextLevelSpec}
              seasonLabel={seasonLabel}
              isTreasuryShaking={isTreasuryShaking}
              isTreasuryFlashing={isTreasuryFlashing}
              region9x9Unlocked={region9x9Unlocked}
              autoRoadConnect={gameState.autoRoadConnect ?? true}
              heatmapMode={heatmapMode}
              advisorBriefing={advisorBriefing}
              advisorHudOpen={advisorHudOpen}
              graphicQuality={ultra ? 'ultra' : graphicQuality}
              isMuted={isMuted}
              audioSettings={audioSettings}
              isTouchDevice={isTouchDevice || isCompactViewport}
              macroPopoverOpen={macroPopoverOpen}
              welfarePopoverOpen={welfarePopoverOpen}
              timeMenuOpen={timeMenuOpen}
              toolsMenuOpen={toolsMenuOpen}
              stopHudPropagation={stopHudPropagation}
              onSwitchSeason={handleSwitchSeason}
              onOpenRegionMap={() => setRegionMapOpen(true)}
              onLockedRegionClick={() => {
                setGameState((prev) => ({
                  ...prev,
                  lastEventBanner: `🔒 ${getPolicyUnlockRequirementLabel('region_9x9')}`,
                }));
              }}
              onToggleHeatmap={(mode) =>
                setHeatmapMode((prev) => (prev === mode ? 'none' : mode))
              }
              onSetDayTickInterval={handleChangeDayTickInterval}
              onToggleAutoRoadConnect={handleToggleAutoRoadConnect}
              onOpenSettlementModal={handleOpenSettlementModal}
              onToggleAdvisorHud={handleToggleAdvisorHud}
              onToggleGraphicQuality={handleToggleGraphicQuality}
              onSelectGraphicQuality={tier => {
                setUltra(tier === 'ultra');
                if (tier !== 'ultra') handleSelectGraphicQuality(tier);
              }}
              onChangeSfxVolume={handleChangeSfxVolume}
              onChangeAmbientVolume={handleChangeAmbientVolume}
              onOpenHowToPlay={() => setHowToPlayOpen(true)}
              onAdvanceDayManual={handleAdvanceDayManual}
              onAdvanceMonthManual={handleAdvanceMonthManual}
              onResetCamera={() => setCameraPresetTrigger((c) => c + 1)}
              onToggleMute={handleToggleMute}
              onTogglePause={handleTogglePause}
              onToggleMacroPopover={toggleMacroPopover}
              onToggleWelfarePopover={toggleWelfarePopover}
              onQuickSelectDrainage={handleQuickSelectDrainage}
              onToggleTimeMenu={toggleTimeMenu}
              onToggleToolsMenu={toggleToolsMenu}
              onCloseHudMenus={closeHudMenus}
            />

            <div className="w-full flex items-start justify-between gap-2 pointer-events-none">
              {/* Widget Nhiệm Vụ Tân Thủ 5 Bước (Onboarding Quests) — Tự ẩn hoàn toàn sau khi hoàn tất 5 bước */}
              {!gameState.onboardingCompleted && !contextMenu && !activePolicyDrawer ? (
                <aside
                  data-testid="onboarding-quest-widget"
                  data-collapsed={onboardingCollapsed ? 'true' : 'false'}
                  onMouseMove={stopHudPropagation}
                  onMouseOver={stopHudPropagation}
                  onClick={stopHudPropagation}
                  onPointerDown={stopHudPropagation}
                  onPointerMove={stopHudPropagation}
                  onPointerUp={stopHudPropagation}
                  className={`z-[1002] ml-1.5 sm:ml-1 hud-container pointer-events-auto rounded-xl border border-amber-400/55 bg-[#0b1520]/94 text-slate-100 shadow-2xl break-words ${
                    onboardingCollapsed
                      ? 'w-auto max-w-[calc(100vw-24px)] px-2 py-1'
                      : 'w-[276px] max-w-[calc(100vw-24px)] p-2.5'
                  }`}
                >
              <div
                className={`flex items-center justify-between gap-2 ${
                  onboardingCollapsed
                    ? ''
                    : 'border-b border-slate-700/80 pb-1.5'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs lg:text-[10px] font-extrabold uppercase tracking-wider text-amber-300 truncate">
                    Nhiệm Vụ ({gameState.completedQuests.length}/
                    {ONBOARDING_QUESTS.length})
                  </div>
                  {!onboardingCollapsed && (
                    <div className="text-xs lg:text-[10px] text-slate-400 truncate">
                      Lv.{gameState.cityLevel} {currentLevelSpec.title}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  data-testid="onboarding-toggle-btn"
                  title="Thu gọn / Mở Nhiệm vụ [Q]"
                  onClick={handleToggleOnboarding}
                  className="min-h-[40px] lg:min-h-0 px-2.5 lg:px-1.5 py-1 lg:py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs lg:text-[10px] font-bold text-slate-200 cursor-pointer shrink-0"
                >
                  {onboardingCollapsed ? (
                    <>
                      Mở{!(isTouchDevice || isCompactViewport) && <span className="hidden lg:inline"> [Q]</span>}
                    </>
                  ) : (
                    <>
                      Thu gọn{!(isTouchDevice || isCompactViewport) && <span className="hidden lg:inline"> [Q]</span>}
                    </>
                  )}
                </button>
              </div>

              {!onboardingCollapsed && (
                <div className="mt-2 space-y-1.5 text-[11px]">
                  {/* Thanh tiến trình 5 bước */}
                  <div className="grid grid-cols-5 gap-1">
                    {ONBOARDING_QUESTS.map((q) => {
                      const done = gameState.completedQuests.includes(q.id);
                      const isCurrent =
                        !gameState.onboardingCompleted &&
                        q.step === onboardingProgress.onboardingStep;
                      return (
                        <div
                          key={q.id}
                          data-testid={`quest-step-pill-${q.step}`}
                          className={`rounded py-0.5 text-center font-mono text-[9px] font-bold border ${
                            done
                              ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                              : isCurrent
                              ? 'bg-amber-400 text-slate-950 border-white'
                              : 'bg-slate-900/80 border-slate-700 text-slate-500'
                          }`}
                        >
                          {done ? `✓ B${q.step}` : `B${q.step}`}
                        </div>
                      );
                    })}
                  </div>

                  {gameState.onboardingCompleted ? (
                    <div
                      data-testid="onboarding-complete-banner"
                      className="rounded-lg bg-emerald-500/15 border border-emerald-400/50 p-2 text-[11px] text-emerald-200 space-y-1"
                    >
                      <div className="font-extrabold text-emerald-300">
                        🎉 Đã Hoàn Thành 5 Bước Khởi Nghiệp!
                      </div>
                      <p className="text-[10px] text-slate-200 leading-snug">
                        {nextLevelSpec
                          ? `Mục tiêu tiếp theo: Đạt ${nextLevelSpec.minPopulation} dân để thăng cấp Level ${nextLevelSpec.level} (${nextLevelSpec.title}) — Mở khóa: ${nextLevelSpec.unlockSummary}.`
                          : 'Đại đô thị của bạn đã mở khóa toàn bộ công trình và chính sách cấp cao nhất!'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-1">
                        <span
                          data-testid="active-quest-title"
                          className="font-extrabold text-amber-200 truncate"
                        >
                          {activeOnboardingQuest.title}
                        </span>
                        <span
                          data-testid="active-quest-progress"
                          className="font-mono text-[10px] font-bold text-emerald-300 shrink-0"
                        >
                          {onboardingProgress.currentQuestProgress.current}/
                          {onboardingProgress.currentQuestProgress.target}
                        </span>
                      </div>

                      <p className="text-[10px] text-slate-200 leading-snug">
                        {activeOnboardingQuest.objective}
                      </p>

                      <div className="rounded bg-[#132334] border border-cyan-500/35 px-2 py-1 text-[10px] text-cyan-200 leading-snug">
                        💡 {activeOnboardingQuest.mechanicExplanation}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-0.5">
                        <span className="text-[10px] font-mono text-amber-300 truncate">
                          🎯 Mục tiêu: {onboardingProgress.currentQuestProgress.target}
                        </span>
                        <button
                          type="button"
                          data-testid="onboarding-select-tool-btn"
                          onClick={() => {
                            soundEngine.playClick();
                            if (activeOnboardingQuest.recommendedTool) {
                              const tool = TOOLS.find(
                                (t) => t.id === activeOnboardingQuest.recommendedTool
                              );
                              if (tool) {
                                setDockCategory(tool.category);
                                setGameState((prev) => ({
                                  ...prev,
                                  selectedTool: tool.id,
                                }));
                              }
                            } else {
                              handleAdvanceDayManual();
                            }
                          }}
                          className="px-2 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[10px] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {activeOnboardingQuest.recommendedTool
                            ? 'Chọn Công Cụ'
                            : '+1 Ngày Chờ Dân'}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
              </aside>
              ) : (
                <div />
              )}

              {/* Cảnh báo thiếu sinh viên trao đổi Viện Nghiên cứu (Ngày 25 / Auto-Renew Ngày 30) */}
              {!activePolicyDrawer &&
                (gameState.researchShortageAlerts?.length ?? 0) > 0 && (
                  <div
                    data-testid="ri-shortage-alert-stack"
                    onMouseMove={stopHudPropagation}
                    onMouseOver={stopHudPropagation}
                    onClick={stopHudPropagation}
                    className="pointer-events-auto flex flex-col gap-1.5 max-w-sm ml-auto mr-1"
                  >
                    {gameState.researchShortageAlerts!.slice(0, 3).map((alert) => (
                      <div
                        key={alert.id}
                        data-testid={`ri-shortage-alert-${alert.id}`}
                        className="rounded-xl border border-amber-400/80 bg-[#1e1507]/95 px-3 py-2 text-[11px] text-amber-100 shadow-2xl flex items-start justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => handleLocateResearchAlert(alert.riX, alert.riZ)}
                          className="text-left leading-snug hover:text-amber-300 cursor-pointer flex-1"
                        >
                          <span className="font-extrabold text-amber-300">
                            ⚠️ Cảnh báo Viện NC:
                          </span>{' '}
                          {alert.message}
                        </button>
                        <button
                          type="button"
                          aria-label="Đóng cảnh báo Viện Nghiên cứu"
                          data-testid={`ri-shortage-dismiss-${alert.id}`}
                          onClick={() => handleDismissResearchShortageAlert(alert.id)}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold cursor-pointer shrink-0"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}

              {/* Bảng Trợ Lý Cố Vấn Kinh Tế tích hợp trực tiếp trên HUD (EA02: Điều hướng 3D & Chẩn đoán tại chỗ) */}
              {advisorHudOpen && !activePolicyDrawer && (
                <CityAdvisorPanel
                  advisorBriefing={advisorBriefing}
                  focusedBuildingId={focusedBuildingId}
                  onFocusBuilding={handleFocusProblemBuilding}
                  onBatchFixCategory={handleBatchFixAdvisorCategory}
                  onExecuteAction={handleExecuteAdvisorAction}
                  onClose={handleToggleAdvisorHud}
                  stopHudPropagation={stopHudPropagation}
                />
              )}
            </div>
          </div>

          {/* Macro Policy Drawer (nằm phía trên thanh Icon Dock khi được bật bằng [T] hoặc [G]) */}
          <div
            className={`fixed bottom-[64px] inset-x-0 z-[1050] pointer-events-none flex flex-col items-center gap-4 px-3 ${
              advisorHudOpen ? 'lg:pr-[370px]' : ''
            }`}
          >
            {eventBannerToast && activePolicyDrawer && (
              <div
                role="status"
                aria-live="polite"
                data-testid="last-event-banner"
                data-tone={eventBannerTone}
                className={`w-fit max-w-[calc(100vw-24px)] lg:max-w-[min(720px,calc(100vw-390px))] pointer-events-none hud-container rounded-xl border px-3.5 py-2 text-xs font-bold shadow-2xl flex items-center gap-2 toast-fade-in break-words ${
                  eventBannerTone === 'emerald'
                    ? 'border-emerald-400/80 bg-[#07201a]/96 text-emerald-100'
                    : 'border-amber-400/70 bg-[#0b1520]/96 text-amber-100'
                }`}
              >
                <span aria-hidden="true" className="shrink-0">
                  {eventBannerTone === 'emerald' ? '✨' : '📣'}
                </span>
                <span className="leading-snug break-words">{eventBannerToast}</span>
              </div>
            )}
            <div className="w-full max-w-[min(820px,calc(100vw-24px))] flex flex-col items-center">
              <MacroPolicyDrawer
                activeTab={activePolicyDrawer}
                policies={gameState.policies}
                metrics={gameState.metrics}
                activeConcertMonths={gameState.activeConcertMonths}
                cityLevel={gameState.cityLevel}
                onUpdatePolicy={handleUpdatePolicy}
                onTriggerConcert={handleTriggerConcert}
                onClose={() => setActivePolicyDrawer(null)}
              />
            </div>
          </div>

          <BottomBuildDock
            gameState={gameState}
            dockCategory={dockCategory}
            setDockCategory={setDockCategory}
            dockCollapsed={dockCollapsed}
            setDockCollapsed={setDockCollapsed}
            activePolicyDrawer={activePolicyDrawer}
            setActivePolicyDrawer={setActivePolicyDrawer}
            heatmapMode={heatmapMode}
            setHeatmapMode={setHeatmapMode}
            advisorHudOpen={advisorHudOpen}
            advisorBriefing={advisorBriefing}
            bankModalOpen={bankModalOpen}
            setBankModalOpen={setBankModalOpen}
            settlementModalOpen={settlementModalOpen}
            hoveredDockTooltip={hoveredDockTooltip}
            setHoveredDockTooltip={setHoveredDockTooltip}
            selectedToolFinancialPreview={selectedToolFinancialPreview}
            activeClearanceInfo={activeClearanceInfo}
            isTouchDevice={isTouchDevice || isCompactViewport}
            mobileDockPreviewVisible={mobileDockPreviewVisible}
            eventBannerToast={eventBannerToast}
            eventBannerTone={eventBannerTone}
            onShowMobileDockPreview={handleShowMobileDockPreview}
            onDismissDockPreview={handleDismissDockPreview}
            stopHudPropagation={stopHudPropagation}
            onSelectTool={handleSelectBuildTool}
            onLockedToolClick={(lockMessage) =>
              setGameState((prev) => ({
                ...prev,
                lastEventBanner: lockMessage,
              }))
            }
            onOpenSettlementModal={handleOpenSettlementModal}
            onCloseSettlementModal={handleCloseSettlementModal}
            onToggleAdvisorHud={handleToggleAdvisorHud}
            onReleaseToolToFreePan={handleReleaseToolToFreePan}
          />
        </div>
      )}

      {/* Bảng Báo Cáo Quyết Toán Tài Chính Cuối Tháng (Chỉ mở khi người chơi bấm vào Biểu tượng Thông báo Báo Cáo (!) hoặc phím [B]) */}
      <MonthlySettlementModal
        open={settlementModalOpen}
        gameState={gameState}
        onClose={handleCloseSettlementModal}
      />

      {/* Ngân Hàng Đô Thị: Vay Vốn Đầu Tư & Gửi Tiết Kiệm [K] */}
      <BankModal
        open={bankModalOpen}
        gameState={gameState}
        onTakeLoan={handleTakeLoan}
        onRepayLoanEarly={handleRepayLoanEarly}
        onCreateDeposit={handleCreateDeposit}
        onWithdrawDepositEarly={handleWithdrawDepositEarly}
        onSettleAndCloseDeposit={handleSettleAndCloseDeposit}
        onClaimDisasterReliefGrant={handleClaimDisasterReliefGrant}
        onRestructureAllLoans={handleRestructureAllLoans}
        onClose={() => setBankModalOpen(false)}
      />

      {/* How to Play & Auto-Save Settings Modal (+ Hidden Dev Mode) */}
      <HowToPlayModal
        open={howToPlayOpen}
        gameState={gameState}
        lastSavedAt={gameState.lastSavedAt}
        onClearAutoSave={handleClearAutoSave}
        onDevUpdateConfig={handleDevUpdateConfig}
        onDevAddTreasury={handleDevAddTreasury}
        onDevSetCityLevel={handleDevSetCityLevel}
        onDevFullBoost={handleDevFullBoost}
        onClose={() => setHowToPlayOpen(false)}
      />

      {/* 5-Region Ecological Expansion & Inter-Regional Trade Modal */}
      <RegionMap9x9Modal
        open={regionMapOpen}
        gameState={gameState}
        onSelectRegion={handleSelectRegion}
        onAddTradeRoute={handleAddTradeRoute}
        onToggleTradeRoute={handleToggleTradeRoute}
        onRemoveTradeRoute={handleRemoveTradeRoute}
        onClose={() => setRegionMapOpen(false)}
      />

      {/* Title, Pause & Outcome Modals */}
      <GameModals
        mode={gameState.mode}
        snapshot={gameState.snapshot}
        bestPci={gameState.bestPci}
        lastSavedAt={gameState.lastSavedAt}
        hasSavedSession={
          hasPlayerActuallyPlayed({ ...gameState, mode: 'playing' }) ||
          Boolean(loadGameStateFromLocalStorage())
        }
        difficulty={gameState.difficulty}
        onSelectDifficulty={handleSelectDifficulty}
        onStartGame={handleStartGame}
        onContinueSavedSession={handleContinueSavedSession}
        onOpenHowToPlay={() => setHowToPlayOpen(true)}
        onResumeGame={handleTogglePause}
        onRestartGame={handleRestartGame}
        onReturnTitle={handleReturnTitle}
        onContinueEndless={handleContinueEndless}
      />
    </main>
  );
}
