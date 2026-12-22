import React from 'react';
import { soundEngine } from '../game/audio';
import { HEATMAP_LAYERS } from '../game/heatmaps';
import {
  formatVnd,
  getBuildingFinancialPreview,
  getCreditLimitInfo,
  getToolUnlockRequirementLabel,
  isPolicyUnlockedAtLevel,
  isToolUnlockedAtLevel,
  TOOLS,
} from '../game/rules';
import {
  AdvisorBriefing,
  BuildingFinancialPreview,
  CityGameState,
  ToolId,
} from '../game/types';
import { DockCategory } from '../hooks/useGameHotkeys';
import { HeatmapMode } from './CityViewport3D';
import { renderMinimalistDockIcon } from './dockIcons';

export interface DockTooltipInfo {
  title: string;
  shortcut: string;
  meta?: string;
  financialPreview?: BuildingFinancialPreview;
}

export interface BottomBuildDockProps {
  gameState: CityGameState;
  guideTool?: ToolId;
  dockCategory: DockCategory;
  setDockCategory: (cat: DockCategory) => void;
  dockCollapsed: boolean;
  setDockCollapsed: (collapsed: boolean) => void;
  activePolicyDrawer: 'economy' | 'traffic' | null;
  setActivePolicyDrawer: React.Dispatch<
    React.SetStateAction<'economy' | 'traffic' | null>
  >;
  heatmapMode: HeatmapMode;
  setHeatmapMode: React.Dispatch<React.SetStateAction<HeatmapMode>>;
  advisorHudOpen: boolean;
  advisorBriefing: AdvisorBriefing;
  bankModalOpen: boolean;
  setBankModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settlementModalOpen: boolean;
  hoveredDockTooltip: DockTooltipInfo | null;
  setHoveredDockTooltip: (val: DockTooltipInfo | null) => void;
  selectedToolFinancialPreview: BuildingFinancialPreview | null;
  activeClearanceInfo: { canClear: boolean; compensationCost: number } | null;
  isTouchDevice: boolean;
  mobileDockPreviewVisible?: boolean;
  eventBannerToast?: string | null;
  eventBannerTone?: 'amber' | 'emerald';
  onShowMobileDockPreview?: (tooltip: DockTooltipInfo) => void;
  onDismissDockPreview?: () => void;
  stopHudPropagation: (e: React.SyntheticEvent) => void;
  onSelectTool: (toolId: ToolId) => void;
  onLockedToolClick: (lockMessage: string) => void;
  onOpenSettlementModal: () => void;
  onCloseSettlementModal: () => void;
  onToggleAdvisorHud: () => void;
  onReleaseToolToFreePan: () => void;
}

const CATEGORY_TABS: {
  id: DockCategory;
  iconId: string;
  title: string;
  shortcut: string;
  tabKey: string;
}[] = [
  {
    id: 'road',
    iconId: 'cat_road',
    title: 'Giao Thông & Đường',
    shortcut: 'F1 · 1-4',
    tabKey: 'F1',
  },
  {
    id: 'zoning',
    iconId: 'cat_zoning',
    title: 'Phân Lô Dân Cư & KT',
    shortcut: 'F2 · 1-0',
    tabKey: 'F2',
  },
  {
    id: 'infra',
    iconId: 'cat_infra',
    title: 'Hạ Tầng Công & Tư',
    shortcut: 'F3 · 1-0',
    tabKey: 'F3',
  },
  {
    id: 'special',
    iconId: 'cat_special',
    title: 'Giải Tỏa, Cống & Quỹ Đất',
    shortcut: 'F4 · 1-3',
    tabKey: 'F4',
  },
];

export const BottomBuildDock: React.FC<BottomBuildDockProps> = ({
  gameState,
  guideTool,
  dockCategory,
  setDockCategory,
  dockCollapsed,
  setDockCollapsed,
  activePolicyDrawer,
  setActivePolicyDrawer,
  heatmapMode,
  setHeatmapMode,
  advisorHudOpen,
  advisorBriefing,
  bankModalOpen,
  setBankModalOpen,
  settlementModalOpen,
  hoveredDockTooltip,
  setHoveredDockTooltip,
  selectedToolFinancialPreview,
  activeClearanceInfo,
  isTouchDevice,
  mobileDockPreviewVisible = false,
  eventBannerToast = null,
  eventBannerTone = 'amber',
  onShowMobileDockPreview,
  onDismissDockPreview,
  stopHudPropagation,
  onSelectTool,
  onLockedToolClick,
  onOpenSettlementModal,
  onCloseSettlementModal,
  onToggleAdvisorHud,
  onReleaseToolToFreePan,
}) => {
  const guideCategory = TOOLS.find(t=>t.id===guideTool)?.category;
  const guidanceRef = React.useRef<HTMLButtonElement | null>(null);
  React.useEffect(()=>{
    const button = guidanceRef.current;
    const dock = button?.closest<HTMLElement>('.bottom-dock');
    if (!button || !dock || dockCollapsed) return;
    const rect = button.getBoundingClientRect(), bounds = dock.getBoundingClientRect();
    if (rect.left<bounds.left+70 || rect.right>bounds.right) {
      dock.scrollLeft += rect.left - bounds.left - bounds.width/2 + rect.width/2;
    }
  },[dockCollapsed,dockCategory,guideTool]);
  const filteredTools = TOOLS.filter((t) => t.category === dockCategory);
  const creditInfo = getCreditLimitInfo(gameState);
  const inflationMult = 1 + creditInfo.constructionSurchargePercent / 100;

  const isCoarsePointer =
    isTouchDevice ||
    (typeof window !== 'undefined' &&
      window.matchMedia('(pointer: coarse)').matches);
  const [previewExpanded, setPreviewExpanded] = React.useState(false);

  React.useEffect(() => {
    setPreviewExpanded(false);
  }, [gameState.selectedTool]);

  // Xây dựng bản xem trước dự phòng từ công trình đang chọn (selectedTool) cho chế độ Mobile / Touch
  const selectedToolMeta: DockTooltipInfo | null = React.useMemo(() => {
    if (gameState.selectedTool === 'inspect') return null;
    const found = TOOLS.find((t) => t.id === gameState.selectedTool);
    if (!found) return null;
    const catTools = TOOLS.filter((t) => t.category === found.category);
    const slotIdx = catTools.findIndex((t) => t.id === found.id);
    const slotKey =
      slotIdx === 9 ? '0' : slotIdx >= 0 ? String(slotIdx + 1) : '';
    const displayCost =
      found.id === 'act_clearance'
        ? activeClearanceInfo?.canClear
          ? formatVnd(activeClearanceInfo.compensationCost)
          : '500k - Theo giá đất'
        : found.id === 'act_reserve_land'
        ? '100% giá đất hiện tại'
        : found.cost > 0
        ? formatVnd(Number((found.cost * inflationMult).toFixed(4)))
        : 'Miễn phí';
    return {
      title: found.shortName,
      shortcut: slotKey,
      meta: `${displayCost} · ${found.constructionDays}N`,
      financialPreview: selectedToolFinancialPreview ?? undefined,
    };
  }, [
    gameState.selectedTool,
    activeClearanceInfo,
    selectedToolFinancialPreview,
    inflationMult,
  ]);

  // MB-01b: Ưu tiên hoveredDockTooltip; nếu rỗng trên Mobile và chưa tắt/hết hạn thì hiện preview của selectedTool
  const activeDockPreview: DockTooltipInfo | null = isCoarsePointer
    ? mobileDockPreviewVisible
      ? hoveredDockTooltip ?? selectedToolMeta
      : null
    : hoveredDockTooltip;

  const activeFinancialPreview = isCoarsePointer
    ? activeDockPreview?.financialPreview ?? null
    : hoveredDockTooltip?.financialPreview ?? selectedToolFinancialPreview;

  const showFinancialPreviewBar =
    !dockCollapsed && Boolean(activeFinancialPreview);
  const showHoverTitleTooltip = !dockCollapsed && Boolean(activeDockPreview);
  const showTooltipStack =
    !activePolicyDrawer &&
    (heatmapMode !== 'none' ||
      showFinancialPreviewBar ||
      showHoverTitleTooltip);

  const HEATMAP_SWATCH_CLASS: Record<string, string> = {
    '#64748B': 'bg-slate-500 border-slate-300/60',
    '#10B981': 'bg-emerald-500 border-emerald-200/60',
    '#F59E0B': 'bg-amber-500 border-amber-200/60',
    '#EA580C': 'bg-orange-600 border-orange-200/60',
    '#0D9488': 'bg-teal-600 border-teal-200/60',
    '#22C55E': 'bg-green-500 border-green-200/60',
    '#EAB308': 'bg-yellow-500 border-yellow-200/60',
    '#F97316': 'bg-orange-500 border-orange-200/60',
    '#EF4444': 'bg-red-500 border-red-200/60',
    '#06B6D4': 'bg-cyan-500 border-cyan-200/60',
    '#1D4ED8': 'bg-blue-700 border-blue-200/60',
    '#38BDF8': 'bg-sky-400 border-sky-200/60',
  };
  const HEATMAP_TESTID_BY_MODE: Record<Exclude<HeatmapMode, 'none'>, string> = {
    land_value: 'land-value-heatmap-legend',
    welfare: 'welfare-heatmap-legend',
    utilities: 'utility-heatmap-legend',
    drainage: 'drainage-heatmap-legend',
  };
  const activeHeatmapLayer =
    heatmapMode === 'none'
      ? null
      : HEATMAP_LAYERS.find((layer) => layer.mode === heatmapMode) ?? null;
  const heatmapLegend = activeHeatmapLayer
    ? {
        title: `${activeHeatmapLayer.title} [${activeHeatmapLayer.hotkey}]`,
        testId: HEATMAP_TESTID_BY_MODE[activeHeatmapLayer.mode],
        borderClass: activeHeatmapLayer.accentBorderClass,
        textClass: activeHeatmapLayer.accentTextClass,
        items: activeHeatmapLayer.legend.map((swatch) => ({
          color:
            HEATMAP_SWATCH_CLASS[swatch.colorHex] ??
            'bg-slate-500 border-slate-300/50',
          label: swatch.label,
        })),
      }
    : null;

  const emitDockPreview = (tooltip: DockTooltipInfo) => {
    setHoveredDockTooltip(tooltip);
    if (isCoarsePointer && onShowMobileDockPreview) {
      onShowMobileDockPreview(tooltip);
    }
  };

  // Trên Mobile: đảm bảo vùng chạm tối thiểu 40x40px; trên Desktop giữ 36x36px sắc gọn
  const dockBtnSizeClass =
    'min-w-[40px] min-h-[40px] w-10 h-10 lg:w-9 lg:h-9 lg:min-w-[36px] lg:min-h-[36px]';

  const showBottomStack = Boolean(eventBannerToast && !activePolicyDrawer) || showTooltipStack;

  return (
    <>
      {showBottomStack && (
        <div
          className={`fixed bottom-[78px] lg:bottom-[74px] inset-x-0 z-[1045] pointer-events-none flex flex-col items-center gap-4 px-3 transition-all ${
            advisorHudOpen ? 'lg:pr-[370px]' : ''
          }`}
        >
          {eventBannerToast && !activePolicyDrawer && (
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

          {showTooltipStack && (
            <div
              data-testid="bottom-hud-tooltip-stack"
              className="pointer-events-none flex flex-col items-center gap-1.5 w-full max-w-[min(760px,calc(100vw-24px))]"
            >
              {/* Thanh Chú Thích Bản Đồ Nhiệt Theo Lớp Đang Bật */}
              {heatmapLegend && (
                <div
                  data-testid={heatmapLegend.testId}
                  onMouseMove={stopHudPropagation}
                  onMouseOver={stopHudPropagation}
                  onClick={stopHudPropagation}
                  className={`hud-container pointer-events-auto w-fit max-w-full rounded-lg border ${heatmapLegend.borderClass} bg-[#0b1520]/95 px-2.5 py-1 shadow-2xl flex flex-wrap items-center justify-center gap-2 text-xs lg:text-[10px] text-slate-100`}
                >
                  <span className={`font-extrabold ${heatmapLegend.textClass} whitespace-nowrap`}>
                    {heatmapLegend.title}:
                  </span>
                  {heatmapLegend.items.map((item) => (
                    <span
                      key={item.label}
                      className="inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-sm border ${item.color}`}
                      />
                      {item.label}
                    </span>
                  ))}
                  <button
                    type="button"
                    aria-label="Tắt bản đồ nhiệt"
                    onClick={() => {
                      soundEngine.playClick();
                      setHeatmapMode('none');
                    }}
                    className="ml-0.5 min-w-[32px] min-h-[32px] lg:min-w-0 lg:min-h-0 px-1.5 lg:px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs lg:text-[10px] font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* Tầng mở rộng chi tiết (khi bấm nút [i]): 5 chỉ số tài chính + phân tầng PT/TC/BC */}
              {previewExpanded && showFinancialPreviewBar && activeFinancialPreview && (
                <div
                  data-testid="build-financial-preview-bar"
                  onClick={stopHudPropagation}
                  onPointerDown={stopHudPropagation}
                  className="pointer-events-auto w-fit max-w-[calc(100vw-24px)] rounded-xl border border-amber-400/60 bg-[#09131e]/96 px-3 py-1.5 shadow-2xl flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] leading-tight font-mono toast-fade-in"
                >
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-400 font-sans">1. Vốn:</strong>{' '}
                    <span className="text-amber-300 font-bold">
                      {activeFinancialPreview.costLabel}
                    </span>
                  </span>
                  <span className="text-slate-700 hidden sm:inline">|</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-400 font-sans">2. Upkeep:</strong>{' '}
                    <span className="text-rose-300 font-bold">
                      {activeFinancialPreview.upkeepLabel}
                    </span>
                  </span>
                  <span className="text-slate-700 hidden sm:inline">|</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-400 font-sans">3. Nhân sự:</strong>{' '}
                    <span className="text-sky-300 font-bold">
                      {activeFinancialPreview.workersLabel}
                    </span>
                  </span>
                  <span className="text-slate-700 hidden sm:inline">|</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-400 font-sans">4. Kỳ vọng:</strong>{' '}
                    <span className="text-emerald-300 font-bold">
                      {activeFinancialPreview.expectedTaxOrOutputLabel}
                    </span>
                  </span>
                  <span className="text-slate-700 hidden sm:inline">|</span>
                  <span className="whitespace-nowrap">
                    <strong className="text-slate-400 font-sans">5. Hoàn vốn:</strong>{' '}
                    <span className="text-cyan-300 font-bold">
                      {activeFinancialPreview.paybackLabel}
                    </span>
                  </span>
                </div>
              )}

              {/* UX01: 1-line compact horizontal pill bar (Name · Build Cost · Profit/mo · Total Staff) + [i] expander */}
              {showHoverTitleTooltip && activeDockPreview && (
                <div
                  data-testid="dock-active-tooltip"
                  onClick={stopHudPropagation}
                  onPointerDown={stopHudPropagation}
                  className="pointer-events-auto w-fit max-w-[calc(100vw-24px)] rounded-full border border-amber-400/75 bg-[#09121b]/96 px-3 py-1 shadow-2xl flex items-center gap-2 overflow-x-auto whitespace-nowrap toast-fade-in"
                >
                  <span className="text-xs font-extrabold text-amber-300 shrink-0">
                    {activeDockPreview.title}
                  </span>
                  {!isCoarsePointer && activeDockPreview.shortcut && (
                    <span className="hidden lg:inline text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-amber-500/40 text-amber-200 shrink-0">
                      [{activeDockPreview.shortcut}]
                    </span>
                  )}
                  {activeFinancialPreview ? (
                    <span className="text-[11px] font-mono font-semibold text-slate-200 flex items-center gap-1.5 shrink-0">
                      <span className="text-amber-200">{activeFinancialPreview.costLabel}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-emerald-300">{activeFinancialPreview.expectedTaxOrOutputLabel}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-sky-300">
                        {activeFinancialPreview.workersLabel.replace(/\s*\([^)]*\)/g, '')}
                      </span>
                    </span>
                  ) : (
                    activeDockPreview.meta && (
                      <span
                        className={`text-[11px] font-mono font-semibold shrink-0 ${
                          activeDockPreview.meta.includes('🔒')
                            ? 'text-rose-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        · {activeDockPreview.meta}
                      </span>
                    )
                  )}
                  {showFinancialPreviewBar && activeFinancialPreview && (
                    <button
                      type="button"
                      data-testid="dock-preview-expand-btn"
                      aria-expanded={previewExpanded}
                      aria-label="Xem chi tiết PT/TC/BC và 5 chỉ số tài chính"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEngine.playClick();
                        setPreviewExpanded((v) => !v);
                      }}
                      className={`min-w-[24px] min-h-[24px] px-1.5 rounded-full border text-[11px] font-mono font-extrabold leading-none cursor-pointer shrink-0 ${
                        previewExpanded
                          ? 'bg-amber-400 text-slate-950 border-white'
                          : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-amber-400/50'
                      }`}
                    >
                      i
                    </button>
                  )}
                  {isCoarsePointer && onDismissDockPreview && (
                    <button
                      type="button"
                      data-testid="dismiss-dock-preview-btn"
                      aria-label="Đóng thanh xem nhanh công trình"
                      onClick={(e) => {
                        e.stopPropagation();
                        soundEngine.playClick();
                        setPreviewExpanded(false);
                        onDismissDockPreview();
                      }}
                      className="min-w-[24px] min-h-[24px] px-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold leading-none cursor-pointer shrink-0"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MINIMALIST ICON HUD DOCK: 1 hàng ngang cuộn mượt trên Mobile (nút >=40px) */}
      {dockCollapsed ? (
        <div
          onMouseMove={stopHudPropagation}
          onMouseOver={stopHudPropagation}
          onClick={stopHudPropagation}
          onPointerDown={stopHudPropagation}
          onPointerMove={stopHudPropagation}
          onPointerUp={stopHudPropagation}
          className="bottom-dock hud-container pointer-events-auto rounded-xl border border-amber-500/40 bg-[#0d1722]/95 p-1 shadow-2xl"
        >
          <button
            type="button"
            data-testid="dock-expand-btn"
            aria-label="Mở Bảng Quy Hoạch [H]"
            onClick={(e) => {
              e.stopPropagation();
              soundEngine.playClick();
              setDockCollapsed(false);
            }}
            className={`dock-icon-btn ${dockBtnSizeClass} bg-amber-400/20 border border-amber-400 text-amber-300 cursor-pointer`}
          >
            {renderMinimalistDockIcon('util_expand')}
          </button>
        </div>
      ) : (
        <div
          data-testid="minimalist-bottom-dock"
          onMouseMove={stopHudPropagation}
          onMouseOver={stopHudPropagation}
          onMouseLeave={() => {
            // Chặn sự kiện mouseleave giả lập trên thiết bị cảm ứng để không làm biến mất thanh xem nhanh công trình
            if (isCoarsePointer) return;
            setHoveredDockTooltip(null);
          }}
          onClick={stopHudPropagation}
          onPointerDown={stopHudPropagation}
          onPointerMove={stopHudPropagation}
          onPointerUp={stopHudPropagation}
          onContextMenu={(e) => {
            e.preventDefault();
            stopHudPropagation(e);
          }}
          className="bottom-dock hud-container pointer-events-auto overflow-x-auto rounded-xl border border-amber-500/40 bg-[#0d1722]/95 px-2 py-1.5 shadow-2xl custom-scrollbar"
        >
          <div className="dock-icon-row">
            <button type="button" data-testid="quick-clearance-btn"
              aria-label="Xóa công trình hoặc giải tỏa đất" title="Xóa / Giải tỏa · Chọn ô để xem phí"
              aria-pressed={gameState.selectedTool==='act_clearance'}
              className="quick-clearance"
              onClick={()=>{
                soundEngine.playClick();
                setHoveredDockTooltip(null);
                onDismissDockPreview?.();
                if (gameState.selectedTool==='act_clearance') onReleaseToolToFreePan();
                else onSelectTool('act_clearance');
              }}>
              {renderMinimalistDockIcon('act_clearance')}
              {gameState.selectedTool==='act_clearance' ? 'Hủy' : 'Xóa'}
            </button>
            {/* 1. Nhóm Icon Phân Loại Menu Chính (F1-F4) */}
            {CATEGORY_TABS.map((tab) => {
              const isActive = dockCategory === tab.id;
              const tabTooltip: DockTooltipInfo = {
                title: tab.title,
                shortcut: tab.shortcut,
              };
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`cat-btn-${tab.id}`}
                  data-guided={guideCategory === tab.id && !isActive || undefined}
                  ref={guideCategory === tab.id && !isActive ? guidanceRef : undefined}
                  aria-label={`${tab.title} [${tab.shortcut}]`}
                  title={`${tab.title} [${tab.shortcut}]`}
                  onMouseEnter={() => {
                    if (!isCoarsePointer) {
                      setHoveredDockTooltip(tabTooltip);
                    }
                  }}
                  onFocus={() => {
                    if (!isCoarsePointer) {
                      setHoveredDockTooltip(tabTooltip);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType === 'touch' || isCoarsePointer) {
                      emitDockPreview(tabTooltip);
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    soundEngine.playClick();
                    setDockCategory(tab.id);
                    emitDockPreview(tabTooltip);
                  }}
                  className={`dock-icon-btn ${dockBtnSizeClass} relative border cursor-pointer ${
                    isActive
                      ? 'bg-amber-400 text-slate-950 border-white shadow-md'
                      : 'bg-slate-800/90 text-slate-300 border-slate-700 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {renderMinimalistDockIcon(tab.iconId)}
                  {!isCoarsePointer && (
                    <span
                      data-testid={`cat-hotkey-badge-${tab.id}`}
                      className="hidden lg:inline-block absolute -bottom-1 -right-1 rounded bg-slate-950/95 border border-slate-600 px-0.5 text-[7px] font-mono font-bold text-amber-300 leading-tight pointer-events-none"
                    >
                      {tab.tabKey}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="h-5 w-[1px] bg-slate-700/90 mx-0.5 shrink-0" />

            {/* 2. Nhóm Icon Công Trình Trong Phân Mục Đang Chọn */}
            {filteredTools.map((tool, idx) => {
              const slotKey = idx === 9 ? '0' : idx < 9 ? String(idx + 1) : '';
              const isSelected = gameState.selectedTool === tool.id;
              const unlocked = isToolUnlockedAtLevel(
                tool.id,
                gameState.cityLevel
              );
              const lockRequirement = !unlocked
                ? getToolUnlockRequirementLabel(tool.id)
                : null;
              const displayCost =
                tool.id === 'act_clearance'
                  ? activeClearanceInfo?.canClear
                    ? formatVnd(activeClearanceInfo.compensationCost)
                    : '500k - Theo giá đất'
                  : tool.id === 'act_reserve_land'
                  ? '100% giá đất hiện tại'
                  : tool.cost > 0
                  ? formatVnd(Number((tool.cost * inflationMult).toFixed(4)))
                  : 'Miễn phí';

              const toolFinancialPreview =
                tool.id !== 'inspect' &&
                tool.id !== 'act_clearance' &&
                tool.id !== 'sub_drainage'
                  ? getBuildingFinancialPreview(
                      tool.id,
                      gameState.policies,
                      gameState.difficulty,
                      creditInfo.constructionSurchargePercent
                    )
                  : undefined;

              const toolTooltip: DockTooltipInfo = {
                title: tool.shortName,
                shortcut: slotKey,
                meta: unlocked
                  ? `${displayCost} · ${tool.constructionDays}N`
                  : `🔒 ${lockRequirement}`,
                financialPreview: toolFinancialPreview,
              };

              return (
                <button
                  key={tool.id}
                  type="button"
                  data-testid={`tool-btn-${tool.id}`}
                  data-guided={guideTool === tool.id || undefined}
                  ref={guideTool === tool.id ? guidanceRef : undefined}
                  data-slot-key={slotKey}
                  data-locked={!unlocked ? 'true' : 'false'}
                  aria-label={`${tool.shortName} [${slotKey}]`}
                  title={`${tool.shortName} [${slotKey}]`}
                  onMouseEnter={() => {
                    if (!isCoarsePointer) {
                      setHoveredDockTooltip(toolTooltip);
                    }
                  }}
                  onFocus={() => {
                    if (!isCoarsePointer) {
                      setHoveredDockTooltip(toolTooltip);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (e.pointerType === 'touch' || isCoarsePointer) {
                      emitDockPreview(toolTooltip);
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    emitDockPreview(toolTooltip);
                    if (!unlocked) {
                      soundEngine.playError();
                      onLockedToolClick(`🔒 ${lockRequirement}`);
                      return;
                    }
                    soundEngine.playClick();
                    onSelectTool(tool.id as ToolId);
                  }}
                  className={`dock-icon-btn ${dockBtnSizeClass} relative border ${
                    !unlocked
                      ? 'bg-slate-900/75 border-slate-800 text-slate-500 cursor-not-allowed opacity-65'
                      : isSelected
                      ? 'bg-amber-400/25 border-amber-400 text-amber-200 shadow-md ring-1 ring-amber-300/60 cursor-pointer'
                      : 'bg-[#142230] border-slate-700/80 text-slate-200 hover:border-amber-400/60 hover:text-amber-200 cursor-pointer'
                  }`}
                >
                  {renderMinimalistDockIcon(tool.id)}
                  {!isCoarsePointer && slotKey && (
                    <span
                      data-testid={`tool-hotkey-badge-${tool.id}`}
                      className="hidden lg:inline-block absolute -bottom-1 -right-1 rounded bg-slate-950/95 border border-amber-500/50 px-0.5 text-[7px] font-mono font-extrabold text-amber-200 leading-tight pointer-events-none"
                    >
                      [{slotKey}]
                    </span>
                  )}
                  {!unlocked && (
                    <span
                      data-testid={`tool-lock-badge-${tool.id}`}
                      className="absolute -top-1 -right-1 rounded-full bg-slate-950 border border-amber-400/70 px-1 text-[8px] font-mono font-bold text-amber-300 leading-tight"
                    >
                      🔒
                    </span>
                  )}
                </button>
              );
            })}

            <div className="h-5 w-[1px] bg-slate-700/90 mx-0.5 shrink-0" />

            {/* 3. Nhóm Icon Điều Hành Vĩ Mô & Sổ Cái */}
            <button
              type="button"
              data-testid="policy-economy-btn"
              aria-label="Kinh Tế & Thuế [T]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Kinh Tế & Thuế',
                    shortcut: 'T',
                    meta: 'PIT · CIT · An Sinh',
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playClick();
                setActivePolicyDrawer((prev) =>
                  prev === 'economy' ? null : 'economy'
                );
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} border cursor-pointer ${
                activePolicyDrawer === 'economy'
                  ? 'bg-cyan-400 text-slate-950 border-cyan-200 shadow-md'
                  : 'bg-[#152536] text-cyan-300 border-cyan-500/40 hover:bg-[#1c3147]'
              }`}
            >
              {renderMinimalistDockIcon('util_economy')}
            </button>

            <button
              type="button"
              data-testid="policy-traffic-btn"
              aria-label="Giao Thông & Lương Thực [G]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Giao Thông & Lương Thực',
                    shortcut: 'G',
                    meta: 'Metro · Kinh tế vỉa hè · An ninh lương thực',
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playClick();
                setActivePolicyDrawer((prev) =>
                  prev === 'traffic' ? null : 'traffic'
                );
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} border cursor-pointer ${
                activePolicyDrawer === 'traffic'
                  ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow-md'
                  : 'bg-[#152536] text-emerald-300 border-emerald-500/40 hover:bg-[#1c3147]'
              }`}
            >
              {renderMinimalistDockIcon('util_traffic')}
            </button>

            <button
              type="button"
              data-testid="dock-bank-btn"
              aria-label="Ngân Hàng Đô Thị [K]"
              title="Ngân Hàng Đô Thị — Vay vốn & Gửi tiết kiệm [K]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Ngân Hàng Đô Thị',
                    shortcut: 'K',
                    meta: isPolicyUnlockedAtLevel('bank', gameState.cityLevel)
                      ? `${(gameState.loans ?? []).length} khoản vay · ${(gameState.deposits ?? []).length} sổ TK`
                      : '🔒 Mở khóa ở Level 2 (150 dân)',
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playClick();
                setBankModalOpen((v) => !v);
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} relative border cursor-pointer ${
                bankModalOpen
                  ? 'bg-sky-400 text-slate-950 border-white shadow-md'
                  : 'bg-[#152536] text-sky-300 border-sky-500/40 hover:bg-[#1c3147]'
              }`}
            >
              {renderMinimalistDockIcon('util_bank')}
              {!isPolicyUnlockedAtLevel('bank', gameState.cityLevel) && (
                <span className="absolute -top-1 -right-1 rounded-full bg-slate-950 border border-amber-400/70 px-1 text-[8px] font-mono font-bold text-amber-300 leading-tight">
                  🔒
                </span>
              )}
              {isPolicyUnlockedAtLevel('bank', gameState.cityLevel) &&
                ((gameState.loans ?? []).length > 0 ||
                  (gameState.deposits ?? []).length > 0) && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-3.5 px-0.5 rounded-full bg-sky-500 border border-white text-[8px] font-extrabold text-slate-950 flex items-center justify-center">
                    {(gameState.loans ?? []).length +
                      (gameState.deposits ?? []).length}
                  </span>
                )}
            </button>

            <button
              type="button"
              data-testid="open-settlement-dock-btn"
              aria-label="Báo Cáo Quyết Toán & Sổ Cái [B]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Quyết Toán Cuối Tháng & Sổ Cái',
                    shortcut: 'B',
                    meta: `${gameState.globalLedger.length} bút toán`,
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (settlementModalOpen) {
                  onCloseSettlementModal();
                } else {
                  onOpenSettlementModal();
                }
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} border cursor-pointer ${
                settlementModalOpen
                  ? 'bg-amber-400 text-slate-950 border-white shadow-md'
                  : 'bg-[#152536] text-amber-300 border-amber-500/40 hover:bg-[#1c3147]'
              }`}
            >
              {renderMinimalistDockIcon('util_ledger')}
              {gameState.hasUnreadSettlement && (
                <span
                  data-testid="dock-settlement-unread-badge"
                  className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-rose-600 border border-white text-[9px] font-extrabold text-white flex items-center justify-center"
                >
                  !
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="dock-advisor-btn"
              aria-label="Trợ Lý Cố Vấn Kinh Tế [C]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Trợ Lý Cố Vấn Kinh Tế',
                    shortcut: 'C',
                    meta: `Hạng ${advisorBriefing.healthGrade} · ${advisorBriefing.recommendations.length} gợi ý`,
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                onToggleAdvisorHud();
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} border cursor-pointer ${
                advisorHudOpen
                  ? 'bg-emerald-400 text-slate-950 border-white shadow-md'
                  : 'bg-[#152536] text-emerald-300 border-emerald-500/40 hover:bg-[#1c3147]'
              }`}
            >
              {renderMinimalistDockIcon('util_advisor')}
              {gameState.hasUnreadSettlement && !advisorHudOpen && (
                <span
                  data-testid="dock-advisor-unread-badge"
                  className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border border-white text-[9px] font-extrabold text-slate-950 flex items-center justify-center"
                >
                  {advisorBriefing.recommendations.length}
                </span>
              )}
            </button>

            <button
              type="button"
              data-testid="release-tool-btn"
              aria-label="Khảo Sát / Hủy Ghost [ESC · Shift]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Khảo Sát / Hủy Ghost',
                    shortcut: 'ESC · Shift',
                    meta: 'Lia bản đồ tự do',
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                onReleaseToolToFreePan();
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} border cursor-pointer ${
                gameState.selectedTool === 'inspect'
                  ? 'bg-amber-300 text-slate-950 border-white shadow-md'
                  : 'bg-slate-800/90 text-amber-200 border-amber-400/40 hover:bg-slate-700'
              }`}
            >
              {renderMinimalistDockIcon('util_inspect')}
            </button>

            <button
              type="button"
              data-testid="dock-collapse-btn"
              aria-label="Thu Gọn HUD [H]"
              onMouseEnter={() => {
                if (!isCoarsePointer) {
                  setHoveredDockTooltip({
                    title: 'Thu Gọn Thanh HUD',
                    shortcut: 'H',
                  });
                }
              }}
              onClick={(e) => {
                e.stopPropagation();
                soundEngine.playClick();
                setHoveredDockTooltip(null);
                setDockCollapsed(true);
              }}
              className={`dock-icon-btn ${dockBtnSizeClass} border border-slate-700 bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer`}
            >
              {renderMinimalistDockIcon('util_collapse')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
