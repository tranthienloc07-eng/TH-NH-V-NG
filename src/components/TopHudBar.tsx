import React from 'react';
import { soundEngine } from '../game/audio';
import {
  evaluateCityCrisisStatus,
  formatVnd,
  getPolicyUnlockRequirementLabel,
  MAX_REGIONS,
} from '../game/rules';
import {
  AdvisorBriefing,
  AudioSettings,
  CityGameState,
  CityLevelSpec,
  SeasonType,
  WelfareBreakdown,
} from '../game/types';
import { GraphicQuality, HeatmapMode } from './CityViewport3D';

export interface TopHudBarProps {
  gameState: CityGameState;
  currentLevelSpec: CityLevelSpec;
  nextLevelSpec: CityLevelSpec | null;
  seasonLabel: string;
  isTreasuryShaking: boolean;
  isTreasuryFlashing?: boolean;
  region9x9Unlocked: boolean;
  autoRoadConnect: boolean;
  heatmapMode: HeatmapMode;
  advisorBriefing: AdvisorBriefing;
  advisorHudOpen: boolean;
  viewingCity: boolean;
  onToggleView: () => void;
  graphicQuality: GraphicQuality;
  isMuted: boolean;
  audioSettings?: AudioSettings;
  isTouchDevice?: boolean;
  macroPopoverOpen: boolean;
  welfarePopoverOpen: boolean;
  timeMenuOpen: boolean;
  toolsMenuOpen: boolean;
  stopHudPropagation: (e: React.SyntheticEvent) => void;
  onSwitchSeason: (season: SeasonType) => void;
  onOpenRegionMap: () => void;
  onLockedRegionClick: () => void;
  onToggleHeatmap: (mode: HeatmapMode) => void;
  onToggleAutoRoadConnect: () => void;
  onSetDayTickInterval: (intervalMs: number) => void;
  onOpenSettlementModal: () => void;
  onToggleAdvisorHud: () => void;
  onToggleGraphicQuality: () => void;
  onSelectGraphicQuality?: (tier: GraphicQuality) => void;
  onChangeSfxVolume?: (volume: number) => void;
  onChangeAmbientVolume?: (volume: number) => void;
  onOpenHowToPlay: () => void;
  onAdvanceDayManual: () => void;
  onAdvanceMonthManual: () => void;
  onResetCamera: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleMacroPopover: () => void;
  onToggleWelfarePopover: () => void;
  onQuickSelectDrainage: () => void;
  onToggleTimeMenu: () => void;
  onToggleToolsMenu: () => void;
  onCloseHudMenus: () => void;
}

/**
 * UI-01 / MB-01c — Thanh Top HUD tái cấu trúc thành 3 cụm phân cấp:
 *  · Trái: 3 chỉ số sống còn (Ngân sách · Dân số/Việc làm · Sức khỏe Đô thị)
 *  · Giữa: Ngày tháng gọn + Viên thuốc Cảnh báo động
 *  · Phải: Thời gian (1 nút mở menu) · Báo Cáo · Cố Vấn · Tiện ích [⚙]
 */
export const TopHudBar: React.FC<TopHudBarProps> = ({
  gameState,
  currentLevelSpec,
  nextLevelSpec,
  seasonLabel,
  isTreasuryShaking,
  isTreasuryFlashing = false,
  region9x9Unlocked,
  autoRoadConnect,
  heatmapMode,
  advisorBriefing,
  advisorHudOpen,
  viewingCity,
  onToggleView,
  graphicQuality,
  isMuted,
  audioSettings,
  isTouchDevice = false,
  macroPopoverOpen,
  welfarePopoverOpen,
  timeMenuOpen,
  toolsMenuOpen,
  stopHudPropagation,
  onSwitchSeason,
  onOpenRegionMap,
  onLockedRegionClick,
  onToggleHeatmap,
  onToggleAutoRoadConnect,
  onSetDayTickInterval,
  onOpenSettlementModal,
  onToggleAdvisorHud,
  onToggleGraphicQuality,
  onSelectGraphicQuality,
  onChangeSfxVolume,
  onChangeAmbientVolume,
  onOpenHowToPlay,
  onAdvanceDayManual,
  onAdvanceMonthManual,
  onResetCamera,
  onToggleMute,
  onTogglePause,
  onToggleMacroPopover,
  onToggleWelfarePopover,
  onQuickSelectDrainage,
  onToggleTimeMenu,
  onToggleToolsMenu,
  onCloseHudMenus,
}) => {
  const sfxPercent = Math.round((audioSettings?.sfxVolume ?? 0.85) * 100);
  const ambientPercent = Math.round((audioSettings?.ambientVolume ?? 0.7) * 100);
  const qualityOptions: { tier: GraphicQuality; label: string }[] = [
    { tier: 'low', label: 'Thấp' },
    { tier: 'medium', label: 'Trung bình' },
    { tier: 'high', label: 'Cao' },
    { tier: 'ultra', label: 'Ultra' },
  ];
  // MDP02-Rev3: 4 lớp bản đồ nhiệt L · U · I · O
  const heatmapOptions: {
    mode: Exclude<HeatmapMode, 'none'>;
    icon: string;
    label: string;
    shortcut: string;
  }[] = [
    { mode: 'land_value', icon: '🗺', label: 'Giá đất', shortcut: 'L' },
    { mode: 'welfare', icon: '🏥', label: 'An sinh', shortcut: 'U' },
    { mode: 'utilities', icon: '⚡', label: 'Điện/Nước', shortcut: 'I' },
    { mode: 'drainage', icon: '🌊', label: 'Cống', shortcut: 'O' },
  ];
  // Mobile (<900px / lg): nút tối thiểu 40px chiều cao, chữ tối thiểu 12px (text-xs).
  // Desktop (lg+): giữ nguyên kích thước gọn sắc nét vừa trọn 1 hàng ở 1280px.
  const toolbarBtnBase =
    'min-h-[40px] lg:min-h-0 px-2.5 lg:px-1.5 py-1.5 lg:py-0.5 rounded-md font-bold text-xs lg:text-[11px] whitespace-nowrap shrink-0 flex items-center justify-center transition-colors';
  const menuItemBase =
    'w-full text-left px-2.5 py-2 rounded-md text-xs font-bold transition-colors cursor-pointer flex items-center justify-between gap-2';

  const [mobileMenuTop, setMobileMenuTop] = React.useState<number>(196);

  const updateMobileMenuTop = React.useCallback((targetEl?: HTMLElement | null) => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const rightBar = document.querySelector('[data-hud-menu-root="right"]');
    const anchorRect =
      rightBar?.getBoundingClientRect() || targetEl?.getBoundingClientRect();
    if (anchorRect) {
      setMobileMenuTop(Math.min(Math.round(anchorRect.bottom + 6), window.innerHeight - 240));
    }
  }, []);

  const stopHandlers = {
    onMouseMove: stopHudPropagation,
    onMouseOver: stopHudPropagation,
    onClick: stopHudPropagation,
    onPointerDown: stopHudPropagation,
    onPointerMove: stopHudPropagation,
    onPointerUp: stopHudPropagation,
    onContextMenu: (e: React.MouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      stopHudPropagation(e);
    },
  };

  const metrics = gameState.metrics;
  const laborForce =
    metrics.labor.unskilled +
    metrics.labor.skilled +
    metrics.labor.educated;
  const unemploymentRate =
    laborForce > 0
      ? Math.max(
          0,
          ((laborForce - metrics.labor.totalEmployed) / laborForce) * 100
        )
      : 0;
  const housingShortage = metrics.population > metrics.housingCapacity;
  const utilityLoad = metrics.utilityLoadPercent ?? 0;

  const jobsColor =
    unemploymentRate > 25
      ? 'text-rose-400'
      : unemploymentRate > 15
      ? 'text-orange-300'
      : 'text-cyan-300';
  const populationColor = housingShortage
    ? 'text-rose-400'
    : 'text-emerald-300';

  const liveCrisisEval = evaluateCityCrisisStatus(gameState);
  const isCrisisActive = gameState.isCrisis && liveCrisisEval.inCrisis;

  const warnings: string[] = [];
  if (isCrisisActive) {
    warnings.push(`Khủng hoảng (${gameState.crisisTimer}T)`);
  }
  if (metrics.socialStability < 35) {
    warnings.push(`An sinh ${Math.round(metrics.socialStability)}%`);
  }
  if (metrics.trafficSpeedIndex < 60) {
    warnings.push(`Giao thông ${Math.round(metrics.trafficSpeedIndex)}%`);
  }
  if (metrics.happiness < 35) {
    warnings.push(`Hạnh phúc ${Math.round(metrics.happiness)}%`);
  }
  if (utilityLoad > 100 || metrics.isUtilityOverloaded) {
    warnings.push(`Điện/Nước ${Math.round(utilityLoad)}%`);
  }
  const isSevereWarning =
    isCrisisActive ||
    metrics.socialStability < 25 ||
    metrics.happiness < 25 ||
    utilityLoad > 120;

  const dayTickSeconds = Math.round(
    (gameState.dayTickIntervalMs || 6000) / 1000
  );
  const currentSeasonNext: SeasonType =
    gameState.season === 'dry'
      ? 'monsoon'
      : gameState.season === 'monsoon'
      ? 'high_tide'
      : 'dry';
  const anSinhRounded = Math.round(metrics.socialStability);
  const anSinhBadgeClass =
    anSinhRounded < 45
      ? 'border-rose-400/75 bg-rose-500/20 text-rose-300'
      : anSinhRounded < 60
      ? 'border-amber-400/75 bg-amber-500/20 text-amber-300'
      : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300';
  const showEarlyFloodWarning =
    gameState.day >= 20 &&
    (gameState.month === 5 || gameState.month === 9) &&
    (metrics.unprotectedUrbanTileCount ?? 0) > 0;
  const earlyFloodSeasonLabel =
    gameState.month === 5 ? 'Mùa Mưa Bão' : 'Đỉnh Triều Cường';
  const daysUntilFloodSeason = Math.max(1, 30 - gameState.day);
  const welfareBreakdown = (metrics.welfareBreakdown ?? {
    score: anSinhRounded,
    items: [],
    availableActions: [],
  }) as WelfareBreakdown & {
    infraScore?: number;
    utilityJobScore?: number;
    subsidyScore?: number;
  };

  return (
    <div className="w-full flex flex-col gap-1 lg:flex-row lg:flex-wrap lg:items-start lg:justify-between">
      {/* ═══════════ CỤM TRÁI — 3 CHỈ SỐ SỐNG CÒN + BADGE AN SINH ═══════════ */}
      <div
        {...stopHandlers}
        data-hud-menu-root="left"
        className="top-bar hud-container pointer-events-auto max-w-full flex flex-wrap items-stretch justify-start gap-1 text-xs rounded-lg border border-amber-500/35 bg-[#0d1722]/94 px-1.5 py-1 shadow-xl"
      >
        {/* 1. Ngân sách */}
        <div
          data-testid="hud-treasury-card"
          className={`rounded-md px-1.5 py-0.5 transition-colors ${
            isTreasuryShaking
              ? 'animate-hud-shake hud-budget-shake bg-rose-500/35 border border-rose-400'
              : isTreasuryFlashing
              ? 'bg-rose-500/35 border border-rose-400'
              : ''
          }`}
        >
          <div className="text-xs lg:text-[8px] leading-tight font-bold uppercase tracking-tight text-slate-400 whitespace-nowrap">
            Ngân Sách ({metrics.netBalance >= 0 ? '+' : ''}
            {Number(metrics.netBalance.toFixed(2))}B/th)
          </div>
          <div
            data-testid="hud-treasury"
            className={`hero-numeral text-xs leading-tight font-extrabold whitespace-nowrap ${
              gameState.treasury < 0 ? 'text-rose-400' : 'text-amber-300'
            }`}
          >
            {formatVnd(gameState.treasury, true)}
          </div>
        </div>

        {/* 2. Dân số & Việc làm (gom thành 1 cụm) */}
        <div className="rounded-md px-1.5 py-0.5 border-l border-slate-700/70">
          <div className="text-xs lg:text-[8px] leading-tight font-bold uppercase tracking-tight text-slate-400 whitespace-nowrap">
            Dân Số · Việc Làm
          </div>
          <div className="hero-numeral text-xs leading-tight font-extrabold whitespace-nowrap flex items-center gap-1">
            <span data-testid="hud-population" className={populationColor}>
              {metrics.population.toLocaleString('vi-VN')}/
              {metrics.housingCapacity.toLocaleString('vi-VN')} dân
            </span>
            <span className="text-slate-500">·</span>
            <span data-testid="hud-jobs" className={jobsColor}>
              {metrics.labor.totalEmployed}/{metrics.labor.totalJobSlots} việc
            </span>
          </div>
        </div>

        {/* 3. An Sinh tách riêng nổi bật trên HUD chính (MDP-01 + DeP-UI05) */}
        <div className="relative rounded-md pl-1 border-l border-slate-700/70 flex items-center">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-an-sinh-badge"
            aria-expanded={welfarePopoverOpen}
            aria-label={`Chỉ số An Sinh ${anSinhRounded}%`}
            title="Bấm để xem phân rã nguồn cộng/trừ An Sinh và cách tăng ở cấp đô thị hiện tại"
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              updateMobileMenuTop(e.currentTarget);
              onToggleWelfarePopover();
            }}
            className={`rounded-md border px-2 py-0.5 flex flex-col items-start cursor-pointer transition-colors ${anSinhBadgeClass}`}
          >
            <span className="text-[10px] lg:text-[8px] leading-tight font-bold uppercase tracking-tight opacity-85 whitespace-nowrap">
              An Sinh ▾
            </span>
            <span className="hero-numeral text-xs leading-tight font-extrabold whitespace-nowrap">
              An Sinh: {anSinhRounded}%
            </span>
          </button>

          {welfarePopoverOpen && (
            <div
              data-testid="hud-welfare-popover"
              role="dialog"
              aria-label="Phân rã chỉ số An Sinh"
              style={
                {
                  '--mobile-menu-top': `${mobileMenuTop}px`,
                  WebkitOverflowScrolling: 'touch',
                } as React.CSSProperties
              }
              onTouchMove={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="fixed left-3 top-[var(--mobile-menu-top)] lg:absolute lg:left-0 lg:top-full lg:mt-1 z-[1300] w-[290px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-72px)] [max-height:calc(100dvh-72px)] overflow-y-auto touch-pan-y overscroll-contain custom-scrollbar rounded-xl border border-emerald-400/60 bg-[#0b1520]/98 px-2.5 pb-2.5 pt-0 text-slate-100 shadow-2xl toast-fade-in"
            >
              <div className="sticky top-0 z-10 bg-[#0b1520]/98 pt-2.5 pb-1.5 mb-2 flex items-center justify-between border-b border-slate-700/80">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                  Phân Rã An Sinh ({anSinhRounded}%)
                </span>
                <button
                  type="button"
                  onClick={onCloseHudMenus}
                  aria-label="Đóng bảng phân rã An Sinh"
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-300 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div
                className="space-y-1 text-[11px]"
                data-testid="welfare-pillar-breakdown"
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  3 trụ cột An Sinh
                </div>
                <div
                  data-testid="welfare-pillar-infra"
                  className="flex items-center justify-between gap-2 rounded bg-slate-900/75 px-2 py-1 border border-slate-800/80"
                >
                  <span className="text-slate-200 leading-snug">
                    Phủ hạ tầng dân cư:
                  </span>
                  <span className="font-mono font-extrabold shrink-0 text-emerald-300">
                    {(welfareBreakdown.infraScore ?? 0).toFixed(1)}/60
                  </span>
                </div>
                <div
                  data-testid="welfare-pillar-utility-job"
                  className="flex items-center justify-between gap-2 rounded bg-slate-900/75 px-2 py-1 border border-slate-800/80"
                >
                  <span className="text-slate-200 leading-snug">
                    Việc làm &amp; Điện/Nước:
                  </span>
                  <span className="font-mono font-extrabold shrink-0 text-sky-300">
                    {(welfareBreakdown.utilityJobScore ?? 0).toFixed(1)}/25
                  </span>
                </div>
                <div
                  data-testid="welfare-pillar-subsidy"
                  className="flex items-center justify-between gap-2 rounded bg-slate-900/75 px-2 py-1 border border-slate-800/80"
                >
                  <span className="text-slate-200 leading-snug">
                    Chính sách trợ cấp:
                  </span>
                  <span className="font-mono font-extrabold shrink-0 text-amber-300">
                    {(welfareBreakdown.subsidyScore ?? 0).toFixed(1)}/15
                  </span>
                </div>
              </div>

              <div className="mt-2.5 pt-2 border-t border-slate-700/80 space-y-1 text-[11px]">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Cách tăng An Sinh khả dụng (Lv.{gameState.cityLevel})
                </div>
                {welfareBreakdown.availableActions.map((act, idx) => (
                  <div
                    key={idx}
                    className="rounded bg-[#112030] border border-cyan-500/25 px-2 py-1 text-[10px] text-cyan-100 leading-snug"
                  >
                    • {act}
                  </div>
                ))}
                {gameState.cityLevel < 3 && (
                  <div className="rounded bg-slate-900/90 border border-amber-500/35 px-2 py-1 text-[10px] text-amber-200 font-semibold">
                    🔒 Thanh trượt Trợ cấp An sinh mở khóa điều chỉnh từ Level 3 (450 dân).
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 4. Sức khỏe Đô thị — mở Popover "Tổng quan Vĩ mô" */}
        <div className="relative rounded-md px-1.5 py-0.5 border-l border-slate-700/70">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-urban-health-btn"
            aria-expanded={macroPopoverOpen}
            aria-label="Mở Tổng quan Vĩ mô"
            title="Sức khỏe Đô thị — Bấm để xem Tổng quan Vĩ mô (PCI, Giao thông, Điện/Nước, Cấp Đô Thị)"
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              updateMobileMenuTop(e.currentTarget);
              onToggleMacroPopover();
            }}
            className="flex flex-col items-start cursor-pointer group"
          >
            <span className="text-xs lg:text-[8px] leading-tight font-bold uppercase tracking-tight text-slate-400 whitespace-nowrap group-hover:text-slate-200">
              Sức Khỏe Đô Thị ▾
            </span>
            <span
              data-testid="hud-happiness-stability"
              className={`hero-numeral text-xs leading-tight font-extrabold whitespace-nowrap ${
                isCrisisActive ||
                metrics.happiness < 35 ||
                metrics.socialStability < 25
                  ? 'text-rose-400'
                  : metrics.happiness < 55 || metrics.socialStability < 45
                  ? 'text-orange-300'
                  : 'text-amber-200'
              }`}
            >
              {Math.round(metrics.happiness)}%
            </span>
          </button>

          {macroPopoverOpen && (
            <div
              data-testid="hud-macro-popover"
              role="dialog"
              aria-label="Tổng quan Vĩ mô"
              style={
                {
                  '--mobile-menu-top': `${mobileMenuTop}px`,
                  WebkitOverflowScrolling: 'touch',
                } as React.CSSProperties
              }
              onTouchMove={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="fixed left-3 top-[var(--mobile-menu-top)] lg:absolute lg:left-0 lg:top-full lg:mt-1 z-[1300] w-[248px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-72px)] [max-height:calc(100dvh-72px)] overflow-y-auto touch-pan-y overscroll-contain rounded-xl border border-amber-400/60 bg-[#0b1520]/98 p-2.5 text-slate-100 shadow-2xl toast-fade-in"
            >
              <div className="flex items-center justify-between border-b border-slate-700/80 pb-1.5 mb-1.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  Tổng Quan Vĩ Mô
                </span>
                <button
                  type="button"
                  onClick={onCloseHudMenus}
                  aria-label="Đóng Tổng quan Vĩ mô"
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-300 cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-1 text-[11px] font-mono">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-sans">PCI</span>
                  <span data-testid="hud-pci" className="font-extrabold text-sky-300">
                    {Math.round(metrics.pci)}/100
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-sans">Giao thông</span>
                  <span
                    className={`font-extrabold ${
                      metrics.trafficSpeedIndex < 60
                        ? 'text-rose-400'
                        : 'text-emerald-300'
                    }`}
                  >
                    {Math.round(metrics.trafficSpeedIndex)}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-sans">Điện/Nước</span>
                  <span
                    className={`font-extrabold ${
                      utilityLoad > 100 ? 'text-rose-400' : 'text-cyan-300'
                    }`}
                  >
                    {Math.round(utilityLoad)}%
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-sans">Cấp Đô Thị</span>
                  <span
                    data-testid="hud-city-level"
                    title={
                      nextLevelSpec
                        ? `Cấp hiện tại: Level ${currentLevelSpec.level} (${currentLevelSpec.title}). Lên Level ${nextLevelSpec.level} khi đạt ${nextLevelSpec.minPopulation} dân (${nextLevelSpec.unlockSummary})`
                        : `Đã đạt cấp tối đa: Level 5 (${currentLevelSpec.title})`
                    }
                    className="font-extrabold text-amber-200"
                  >
                    Lv.{gameState.cityLevel} {currentLevelSpec.title}
                  </span>
                </div>
              </div>

              {isCrisisActive && (
                <div
                  data-testid="hud-crisis-status"
                  className="mt-1.5 rounded-md border border-rose-400 bg-rose-500/25 px-2 py-1 text-rose-100"
                >
                  <div className="text-[10px] leading-tight font-extrabold uppercase tracking-tight text-rose-300">
                    Khủng Hoảng ({gameState.crisisTimer}T)
                  </div>
                  <div className="text-[10px] leading-tight font-mono font-bold">
                    PCI -{gameState.crisisMonthsElapsed * 5} · Di cư +
                    {metrics.emigrationRatePercent}%
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ═══════════ CỤM GIỮA + CỤM PHẢI ═══════════ */}
      <div className="flex flex-wrap items-center justify-start gap-1 lg:contents">
        {/* Cụm Giữa — Ngày tháng & Viên thuốc Cảnh báo động */}
        <div
          {...stopHandlers}
          data-hud-menu-root="middle"
          className="top-bar hud-container pointer-events-auto flex flex-wrap items-center gap-1 rounded-lg border border-slate-700/80 bg-[#0d1722]/94 px-1.5 py-1 shadow-xl"
        >
          <div
            data-testid="hud-date"
            className="text-xs lg:text-[10px] leading-tight font-mono tabular-nums font-bold text-slate-100 whitespace-nowrap flex items-center gap-1"
          >
            <span>
              N{gameState.day}/30 · T{gameState.month}/{gameState.year}
            </span>
            <span className="text-slate-500">·</span>
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-season-badge"
              title="Chu kỳ 3 mùa: Mùa Khô · Mùa Mưa Bão · Đỉnh Triều Cường (Bấm để chuyển thử nghiệm)"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onSwitchSeason(currentSeasonNext);
              }}
              className="rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-xs lg:text-[9px] leading-tight font-bold text-cyan-200 hover:bg-cyan-500/30 cursor-pointer whitespace-nowrap"
            >
              {seasonLabel}
            </button>
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-season-badge-desktop"
              title="Chu kỳ 3 mùa: Mùa Khô · Mùa Mưa Bão · Đỉnh Triều Cường"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                onSwitchSeason(currentSeasonNext);
              }}
              className="hidden"
              aria-hidden="true"
            >
              {seasonLabel}
            </button>
          </div>

          {showEarlyFloodWarning && (
            <div
              data-testid="hud-early-flood-warning"
              role="status"
              aria-live="polite"
              className="rounded-full border border-cyan-400/80 bg-cyan-950/85 px-2 py-0.5 text-xs lg:text-[10px] leading-tight font-bold text-cyan-100 flex items-center gap-1.5"
            >
              <span>
                🌊 Còn {daysUntilFloodSeason}N tới {earlyFloodSeasonLabel} ({metrics.unprotectedUrbanTileCount} ô chưa có cống)
              </span>
              <button
                type="button"
                tabIndex={-1}
                data-testid="hud-quick-drainage-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  soundEngine.playClick();
                  onQuickSelectDrainage();
                }}
                className="rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 px-1.5 py-0.5 text-[10px] font-extrabold cursor-pointer whitespace-nowrap"
              >
                Xây Cống Ngay
              </button>
            </div>
          )}

          {warnings.length > 0 && (
            <div
              data-testid="hud-warning-pill"
              role="status"
              aria-live="polite"
              className={`rounded-full border px-2 py-0.5 text-xs lg:text-[10px] leading-tight font-extrabold whitespace-nowrap animate-pulse ${
                isSevereWarning
                  ? 'bg-rose-500/25 border-rose-400 text-rose-100'
                  : 'bg-orange-500/20 border-orange-400 text-orange-100'
              }`}
            >
              ⚠ {warnings.join(' · ')}
            </div>
          )}
        </div>

        {/* Cụm Phải — Thời gian & Tác vụ gọn */}
        <div
          {...stopHandlers}
          data-hud-menu-root="right"
          className="top-bar hud-container pointer-events-auto lg:ml-auto flex flex-wrap items-center justify-start lg:justify-end gap-1 rounded-lg border border-slate-700/80 bg-[#0d1722]/94 px-1.5 py-1 shadow-xl"
        >
          {/* Điều khiển tốc độ — 1 nút mở menu */}
          <div className="relative">
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-day-tick-selector"
              aria-expanded={timeMenuOpen}
              title="Thời gian: Tạm dừng / 1x (6s/N) / Chậm (120s/N) / +1 Ngày / +1 Tháng"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                updateMobileMenuTop(e.currentTarget);
                onToggleTimeMenu();
              }}
              className={`${toolbarBtnBase} bg-slate-900/90 hover:bg-slate-800 border border-amber-400/50 font-mono text-amber-300 cursor-pointer`}
            >
              ▶ {dayTickSeconds >= 120 ? 'Chậm (120s/N)' : `${dayTickSeconds}s/N`} ▾
            </button>

            {timeMenuOpen && (
              <div
                data-testid="hud-time-menu"
                role="menu"
                aria-label="Điều khiển thời gian"
                style={{ '--mobile-menu-top': `${mobileMenuTop}px` } as React.CSSProperties}
                className="fixed left-3 sm:left-auto sm:right-3 top-[var(--mobile-menu-top)] lg:absolute lg:left-auto lg:right-0 lg:top-full lg:mt-1 z-[1300] w-[198px] max-w-[calc(100vw-24px)] rounded-xl border border-amber-400/60 bg-[#0b1520]/98 p-1 shadow-2xl toast-fade-in"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="hud-time-menu-pause"
                  onClick={() => {
                    onCloseHudMenus();
                    onTogglePause();
                  }}
                  className={`${menuItemBase} bg-slate-900/70 hover:bg-slate-800 text-slate-200`}
                >
                  <span>⏸ Tạm dừng</span>
                  {!isTouchDevice && (
                    <span className="hidden lg:inline text-[10px] text-slate-400">[P]</span>
                  )}
                </button>
                {[
                  { label: '1x', display: '1x', ms: 6000, hint: '6s/N' },
                  { label: 'slow', display: 'Chậm', ms: 120000, hint: '120s/N' },
                ].map((speed) => {
                  const active =
                    (gameState.dayTickIntervalMs || 6000) === speed.ms;
                  return (
                    <button
                      key={speed.label}
                      type="button"
                      role="menuitem"
                      data-testid={`hud-time-speed-${speed.label}`}
                      onClick={() => {
                        soundEngine.playClick();
                        onSetDayTickInterval(speed.ms);
                        onCloseHudMenus();
                      }}
                      className={`${menuItemBase} ${
                        active
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-slate-900/70 hover:bg-slate-800 text-slate-200'
                      }`}
                    >
                      <span>{speed.display}</span>
                      <span className="text-[10px] opacity-80">{speed.hint}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="menuitem"
                  data-testid="hud-time-advance-day"
                  onClick={() => {
                    onCloseHudMenus();
                    onAdvanceDayManual();
                  }}
                  className={`${menuItemBase} bg-sky-500/20 hover:bg-sky-500/30 text-sky-200`}
                >
                  <span>+1 Ngày</span>
                  <span className="text-[10px] opacity-80">📅</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="hud-time-advance-month"
                  onClick={() => {
                    onCloseHudMenus();
                    onAdvanceMonthManual();
                  }}
                  className={`${menuItemBase} bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200`}
                >
                  <span>+1 Tháng</span>
                  <span className="text-[10px] opacity-80">🗓</span>
                </button>
              </div>
            )}
          </div>

          {/* Báo Cáo Quyết Toán */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="settlement-notification-btn"
            title="Báo cáo Quyết toán Tài chính cuối tháng [B]"
            aria-label="Báo cáo Quyết toán Tài chính cuối tháng [B]"
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onOpenSettlementModal();
            }}
            className={`relative ${toolbarBtnBase} border cursor-pointer gap-1 ${
              gameState.hasUnreadSettlement
                ? 'bg-amber-500/30 hover:bg-amber-500/40 text-amber-100 border-amber-400 shadow-lg ring-1 ring-rose-400/80'
                : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/50'
            }`}
          >
            <span className="sm:hidden" aria-hidden="true">
              📋
            </span>
            <span className="hidden sm:inline">
              Báo Cáo{!isTouchDevice && <span className="hidden lg:inline"> [B]</span>}
            </span>
            <span
              data-testid="settlement-unread-badge"
              aria-label="Số báo cáo quyết toán trong sổ cái"
              className={`absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full border border-white text-[10px] leading-none font-extrabold flex items-center justify-center shadow-md ${
                gameState.hasUnreadSettlement
                  ? 'bg-rose-600 text-white'
                  : 'bg-amber-500 text-slate-950 sm:hidden'
              }`}
            >
              {gameState.hasUnreadSettlement
                ? '!'
                : Math.max(0, gameState.globalLedger.length)}
            </span>
          </button>

          {/* Trợ Lý Cố Vấn Kinh Tế */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-advisor-btn"
            data-grade={advisorBriefing.healthGrade}
            title={`Trợ Lý Cố Vấn Kinh Tế (Hạng ${advisorBriefing.healthGrade}) [C]`}
            aria-label="Trợ Lý Cố Vấn Kinh Tế [C]"
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onToggleAdvisorHud();
            }}
            className={`relative ${toolbarBtnBase} border cursor-pointer gap-1 ${
              advisorHudOpen
                ? 'bg-emerald-400 text-slate-950 border-white shadow-md'
                : gameState.hasUnreadSettlement
                ? 'bg-emerald-500/30 hover:bg-emerald-500/40 text-emerald-100 border-emerald-400 shadow-lg'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
            }`}
          >
            <span className="sm:hidden" aria-hidden="true">
              💡
            </span>
            <span className="hidden sm:inline">
              Cố Vấn{!isTouchDevice && <span className="hidden lg:inline"> [C]</span>}
            </span>
            <span
              data-testid="advisor-unread-badge"
              className={`absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full border border-white text-[10px] leading-none font-extrabold flex items-center justify-center shadow-md ${
                advisorHudOpen
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-emerald-500 text-slate-950'
              } ${!advisorHudOpen ? '' : 'sm:hidden'}`}
            >
              {advisorBriefing.recommendations.length}
            </span>
          </button>

          {/* [SFX-AUDIO-2026.15] Nút Tắt / Bật âm thanh nhanh trên thanh HUD */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-quick-mute-btn"
            aria-pressed={isMuted}
            aria-label={isMuted ? 'Bật âm thanh [M]' : 'Tắt âm thanh [M]'}
            title={isMuted ? 'Đang tắt tiếng — Bấm để bật âm thanh [M]' : 'Tắt tiếng nhanh [M]'}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onToggleMute();
            }}
            className={`${toolbarBtnBase} ml-1 border cursor-pointer px-2 lg:px-1.5 ${
              isMuted
                ? 'bg-rose-950/75 text-rose-200 border-rose-400/60 hover:bg-rose-900/75'
                : 'bg-[#152536] text-slate-100 border-slate-600/70 hover:bg-[#1c3148]'
            }`}
          >
            <span aria-hidden="true">{isMuted ? '🔇' : '🔊'}</span>
          </button>

          {/* Tiện ích [⚙] — gom các nút phụ */}
          <div className="relative">
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-tools-btn"
              aria-expanded={toolsMenuOpen}
              title="Tiện ích: 9×9 · Giá đất · Đồ họa · Hướng dẫn · Camera · Âm thanh"
              aria-label="Mở menu Tiện ích"
              onClick={(e) => {
                e.stopPropagation();
                e.currentTarget.blur();
                updateMobileMenuTop(e.currentTarget);
                onToggleToolsMenu();
              }}
              className={`${toolbarBtnBase} border cursor-pointer gap-1 ${
                toolsMenuOpen
                  ? 'bg-cyan-400 text-slate-950 border-white shadow-md'
                  : 'bg-[#152536] text-cyan-200 border-cyan-400/45 hover:bg-[#1c3148]'
              }`}
            >
              ⚙ <span className="hidden sm:inline">Tiện ích</span>
            </button>

            {toolsMenuOpen && (
              <div
                data-testid="hud-tools-menu"
                role="menu"
                aria-label="Tiện ích"
                style={{ '--mobile-menu-top': `${mobileMenuTop}px` } as React.CSSProperties}
                className="fixed left-3 sm:left-auto sm:right-3 top-[var(--mobile-menu-top)] lg:absolute lg:left-auto lg:right-0 lg:top-full lg:mt-1 z-[1300] w-[262px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-72px)] [max-height:calc(100dvh-72px)] overflow-y-auto rounded-xl border border-cyan-400/50 bg-[#0b1520]/98 p-1.5 space-y-1 shadow-2xl toast-fade-in"
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="toggle-auto-road-connect-btn"
                  aria-pressed={autoRoadConnect}
                  title="Bật/Tắt tự động nối đường khi đặt/sửa đường mới"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onToggleAutoRoadConnect();
                  }}
                  className={`${menuItemBase} ${
                    autoRoadConnect
                      ? 'bg-emerald-950/60 text-emerald-200'
                      : 'bg-slate-900/70 text-slate-300'
                  }`}
                >
                  <span>🛣 Nối đường</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                      autoRoadConnect
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {autoRoadConnect ? 'BẬT' : 'TẮT'}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid="region-9x9-btn"
                  data-locked={!region9x9Unlocked ? 'true' : 'false'}
                  title={
                    region9x9Unlocked
                      ? 'Bản đồ Vùng Đô thị (5 Vùng) & Giao Thương Liên Vùng [E]'
                      : `🔒 ${getPolicyUnlockRequirementLabel('region_9x9')}`
                  }
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onCloseHudMenus();
                    if (!region9x9Unlocked) {
                      soundEngine.playError();
                      onLockedRegionClick();
                      return;
                    }
                    soundEngine.playClick();
                    onOpenRegionMap();
                  }}
                  className={`${menuItemBase} ${
                    !region9x9Unlocked
                      ? 'bg-slate-900/80 text-slate-400 cursor-not-allowed'
                      : gameState.metrics.canExpandRegion
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900/70 hover:bg-slate-800 text-amber-200'
                  }`}
                >
                  <span>🗺 Vùng &amp; Giao thương</span>
                  <span className="text-[10px] font-mono opacity-80">
                    {gameState.unlockedRegions.length}/{MAX_REGIONS}
                  </span>
                </button>

                {heatmapOptions.map((option) => {
                  const isActive = heatmapMode === option.mode;
                  return (
                    <button
                      key={option.mode}
                      type="button"
                      role="menuitem"
                      data-testid={`heatmap-${option.mode}-btn`}
                      title={`Bật/Tắt Bản đồ nhiệt ${option.label} [${option.shortcut}]`}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.currentTarget.blur();
                        onToggleHeatmap(option.mode);
                        onCloseHudMenus();
                      }}
                      className={`${menuItemBase} ${
                        isActive
                          ? 'bg-orange-400 text-slate-950'
                          : 'bg-slate-900/70 hover:bg-slate-800 text-orange-200'
                      }`}
                    >
                      <span>
                        {option.icon} {option.label}
                        {!isTouchDevice && (
                          <span className="hidden lg:inline"> [{option.shortcut}]</span>
                        )}
                      </span>
                      <span className="text-[10px] font-mono opacity-80">
                        {isActive ? 'BẬT' : 'TẮT'}
                      </span>
                    </button>
                  );
                })}

                <button type="button" role="menuitemcheckbox" aria-checked={viewingCity}
                  data-testid="hud-view-mode" onClick={onToggleView}
                  className={`${menuItemBase} bg-amber-400/10 text-amber-100 hover:bg-amber-400/20`}>
                  <span>Góc nhìn</span>
                  <strong>{viewingCity ? 'Thưởng ngoạn' : 'Quy hoạch'}</strong>
                </button>
                <p className="px-2 text-[10px] leading-4 text-slate-300">
                  {viewingCity ? 'Tự chuyển về quy hoạch khi xây hoặc xem bản đồ nhiệt.'
                    : 'Chọn Thưởng ngoạn để ngắm phố với góc nhìn hẹp hơn.'}
                </p>
                {/* [VIS-3D-2026.12] Mức Ultra chỉ áp dụng trong phiên này */}
                <div
                  data-testid="graphic-quality-selector"
                  className="rounded-md bg-slate-900/85 border border-indigo-400/35 px-2 py-1.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-indigo-200 mb-1">
                    <span>✨ Đồ họa 3D</span>
                    <span className="font-mono text-indigo-300">
                      {qualityOptions.find(opt => opt.tier === graphicQuality)?.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {qualityOptions.map((opt) => {
                      const active = graphicQuality === opt.tier;
                      return (
                        <button
                          key={opt.tier}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          data-testid={`graphic-quality-${opt.tier}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.currentTarget.blur();
                            if (onSelectGraphicQuality) {
                              onSelectGraphicQuality(opt.tier);
                            } else {
                              onToggleGraphicQuality();
                            }
                          }}
                          className={`px-1 py-1 rounded text-[10px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-indigo-400 text-slate-950 shadow'
                              : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] leading-4 text-indigo-100">
                    {graphicQuality === 'low' ? 'Không bóng đổ, AO hay mờ rìa.'
                      : graphicQuality === 'medium' ? 'Bóng 1024, không AO hay mờ rìa.'
                      : graphicQuality === 'ultra' ? 'Bóng 3072 · AO và mờ rìa mạnh · chỉ phiên này.'
                      : 'Bóng 2048 · AO và mờ rìa nhẹ.'}
                    {' '}Độ phân giải tự điều chỉnh. Hiệu ứng ống kính cần chế độ Thưởng ngoạn và GPU phù hợp trên máy tính.
                  </p>
                </div>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="hud-howtoplay-btn"
                  title="Hướng dẫn [?]"
                  aria-label="Hướng dẫn"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    soundEngine.playClick();
                    onOpenHowToPlay();
                    onCloseHudMenus();
                  }}
                  className={`${menuItemBase} bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200`}
                >
                  <span>❓ Hướng dẫn</span>
                  {!isTouchDevice && (
                    <span className="hidden lg:inline text-[10px] font-mono opacity-80">[?]</span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    e.currentTarget.blur();
                    onResetCamera();
                    onCloseHudMenus();
                  }}
                  className={`${menuItemBase} bg-slate-900/70 hover:bg-slate-800 text-slate-200`}
                >
                  <span>🔄 Đặt lại Camera</span>
                </button>

                {/* [SFX-AUDIO-2026.15] Cài đặt âm thanh: Tắt/Bật + Thanh trượt SFX & Nền đô thị */}
                <div
                  data-testid="audio-settings-panel"
                  className="rounded-md bg-slate-900/85 border border-slate-700/80 px-2 py-1.5 space-y-1.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="hud-mute-btn"
                    aria-label={isMuted ? 'Bật âm thanh' : 'Tắt âm thanh'}
                    onClick={(e) => {
                      e.stopPropagation();
                      e.currentTarget.blur();
                      onToggleMute();
                    }}
                    className={`w-full text-left px-1.5 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-between ${
                      isMuted
                        ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
                        : 'bg-slate-800/80 text-slate-100 hover:bg-slate-700'
                    }`}
                  >
                    <span>{isMuted ? '🔇 Đang tắt tiếng' : '🔊 Âm thanh: Bật'}</span>
                    {!isTouchDevice && (
                      <span className="hidden lg:inline text-[10px] font-mono opacity-80">
                        [M]
                      </span>
                    )}
                  </button>
                  <label className="block text-[10px] font-semibold text-slate-300">
                    <span className="flex items-center justify-between mb-0.5">
                      <span>Hiệu ứng (SFX)</span>
                      <span
                        data-testid="audio-sfx-value"
                        className="font-mono font-bold text-amber-300"
                      >
                        {sfxPercent}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={sfxPercent}
                      data-testid="audio-sfx-slider"
                      aria-label="Âm lượng hiệu ứng SFX"
                      onChange={(e) => {
                        const v = Number(e.target.value) / 100;
                        onChangeSfxVolume?.(v);
                      }}
                      className="w-full h-1.5 accent-amber-400 cursor-pointer"
                    />
                  </label>
                  <label className="block text-[10px] font-semibold text-slate-300">
                    <span className="flex items-center justify-between mb-0.5">
                      <span>Âm nền đô thị</span>
                      <span
                        data-testid="audio-ambient-value"
                        className="font-mono font-bold text-cyan-300"
                      >
                        {ambientPercent}%
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={ambientPercent}
                      data-testid="audio-ambient-slider"
                      aria-label="Âm lượng âm nền đô thị"
                      onChange={(e) => {
                        const v = Number(e.target.value) / 100;
                        onChangeAmbientVolume?.(v);
                      }}
                      className="w-full h-1.5 accent-cyan-400 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
