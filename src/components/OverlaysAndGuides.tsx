import React, { useEffect, useRef, useState } from 'react';
import {
  calculateLandClearanceCost,
  calculateMacroEconomy,
  calculateRegionalTradeSummary,
  CITY_LEVEL_SPECS,
  detectGhostCollision,
  detectRoadProximitySnap,
  DRAINAGE_MONTHLY_UPKEEP,
  DRAINAGE_UPGRADE_COST,
  EMERGENCY_DRAINAGE_OVERDRAFT,
  evaluatePublicLandUnreserveRefund,
  EXPANSION_POP_TARGET,
  EXPANSION_TREASURY_TARGET,
  findLinkedUniversitiesForInstitute,
  FLAG_BOULEVARD_UPGRADE_COST_BILLION,
  formatEmptyLandHoverSummary,
  formatVnd,
  PUBLIC_LAND_AUCTION_DURATION_DAYS,
  PUBLIC_LAND_MIN_HOLD_DAYS,
  SPONTANEOUS_SURCHARGE_TAX_PERCENT,
  getAvailableExchangeStudentsForInstitute,
  getConnectedRoadUrbanFlagUpgradeCandidates,
  getCulvertCoveredTiles,
  getEffectiveRequiredWorkers,
  getRegionIdFromKey,
  getRegionLaborBalance,
  getRegionName,
  getRegionTradeGridMap,
  getTileDetailedReport,
  getTileUpgradeInfo,
  HORIZONTAL_REGION_SLOTS,
  isBuiltStructure,
  isPolicyUnlockedAtLevel,
  isResidentialTile,
  isRoadTile,
  isTileCoveredByUpgradedCulvert,
  isWorkplaceTile,
  MAX_REGIONS,
  REGION_BIOME_SPECS,
  runEndOfMonthSettlement,
  TILE_LABELS,
} from '../game/rules';
import {
  AdvisorBriefing,
  AdvisorProblemBuilding,
  AdvisorProblemCategory,
  AdvisorRecommendation,
  CityGameState,
  CityLevel,
  DevModeConfig,
  LaborTierCounts,
  LedgerEntry,
  MacroPolicies,
  RegionBiome,
  TileData,
  TileType,
  ToolId,
  TradeResourceType,
} from '../game/types';
import { renderMinimalistDockIcon } from './dockIcons';
import { HoverTileInfo } from './CityViewport3D';
import { RegionSelector3D } from './RegionSelector3D';

/**
 * 1. Hover Name Tooltip:
 * - Khi lia chuột vào công trình: hiện gọn Tên Công Trình + Tiến độ thi công (nếu đang xây) + Sức chứa "CurrentOccupants / MaxCapacity người"
 * - Khi mô hình mờ (Ghost Preview) đè lên một công trình khác: cảnh báo đỏ rực rỡ "⛔ Va chạm công trình · Không thể đặt tại đây"
 * - Khi đang cầm công cụ Xây Đường lia vào ô đất trống: hiện trực quan chế độ Snapping (T-Junction / Cross-Intersection)
 */
export const BuildingHoverTooltip: React.FC<{
  hoverInfo: HoverTileInfo | null;
  grid: TileData[][];
  selectedTool?: ToolId;
  hasContextMenuOpen: boolean;
}> = ({ hoverInfo, grid, selectedTool, hasContextMenuOpen }) => {
  if (!hoverInfo || hasContextMenuOpen) return null;
  const tile = grid[hoverInfo.z]?.[hoverInfo.x];
  if (!tile) return null;

  const built = isBuiltStructure(tile.type);
  const isEmptyOrMarshLand =
    !built && (tile.type === 'empty_land' || tile.type === 'lowland_marsh');
  if (selectedTool === 'inspect' && !built && !isEmptyOrMarshLand) return null;

  const isPlacingRoad =
    !built && selectedTool && isRoadTile(selectedTool as TileType);
  const roadSnap = isPlacingRoad
    ? detectRoadProximitySnap(
        grid,
        hoverInfo.x,
        hoverInfo.z,
        selectedTool as TileType
      )
    : null;
  const collisionInfo = selectedTool
    ? detectGhostCollision(grid, hoverInfo.x, hoverInfo.z, selectedTool)
    : { isColliding: false };

  const effectiveReq = getEffectiveRequiredWorkers(tile.requiredWorkers);
  const reqWorkers =
    effectiveReq.unskilled + effectiveReq.skilled + effectiveReq.educated;
  const assWorkers =
    Math.min(effectiveReq.unskilled, tile.assignedWorkers.unskilled) +
    Math.min(effectiveReq.skilled, tile.assignedWorkers.skilled) +
    Math.min(effectiveReq.educated, tile.assignedWorkers.educated);
  const emptyLandSummary = isEmptyOrMarshLand
    ? formatEmptyLandHoverSummary(tile)
    : null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
  const maxTooltipW = Math.min(248, Math.max(180, vw - 24));
  const tx = Math.max(12, Math.min(vw - maxTooltipW - 12, hoverInfo.clientX + 14));
  const ty = Math.max(52, Math.min(vh - 150, hoverInfo.clientY - 42));

  return (
    <div
      data-testid="building-hover-tooltip"
      data-colliding={collisionInfo.isColliding ? 'true' : 'false'}
      style={{
        transform: `translate3d(${tx}px, ${ty}px, 0)`,
      }}
      className={`fixed top-0 left-0 z-[1005] pointer-events-none rounded-lg border px-3 py-1.5 shadow-xl w-fit max-w-[min(248px,calc(100vw-24px))] break-words ${
        collisionInfo.isColliding
          ? 'border-rose-500 bg-rose-950/96 shadow-rose-950/60'
          : 'border-amber-400/50 bg-[#0b141e]/95'
      }`}
    >
      {collisionInfo.isColliding && (
        <div
          data-testid="ghost-collision-badge"
          className="text-[10px] font-extrabold uppercase tracking-wider text-rose-300 mb-0.5 break-words"
        >
          ⛔ Va chạm công trình · Không thể đặt tại đây
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5">
        <div className="text-xs font-bold text-amber-300 truncate">
          {built
            ? tile.displayName ?? tile.customName ?? TILE_LABELS[tile.type]
            : TILE_LABELS[tile.type]}
        </div>
        {built && tile.isFlagBoulevard && (
          <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-rose-600/35 border border-amber-400/70 text-amber-200 shrink-0">
            [Đường Cờ Tổ Quốc]
          </span>
        )}
        {built && tile.isUpgraded && (
          <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 shrink-0">
            [Đã nâng cấp]
          </span>
        )}
        {built && tile.instanceId && (
          <span className="text-[9px] font-mono text-cyan-300 shrink-0">
            #{tile.instanceId}
          </span>
        )}
      </div>

      {built && (tile.displayName || tile.customName) && (
        <div className="text-[10px] text-slate-400 truncate">
          {TILE_LABELS[tile.type]}
        </div>
      )}

      {tile.constructionRemainingDays > 0 && (
        <div className="text-[10px] font-semibold text-cyan-300 break-words">
          Đang xây dựng: Còn {tile.constructionRemainingDays}/
          {tile.constructionTotalDays} ngày
        </div>
      )}

      {isResidentialTile(tile.type) && (
        <div className="text-[10px] font-mono text-emerald-300 break-words">
          Cư dân: {tile.currentOccupants} / {tile.maxCapacity} người
        </div>
      )}

      {isWorkplaceTile(tile.type) && (
        <div className="text-[10px] font-mono text-sky-300 break-words">
          Nhân sự: {assWorkers} / {reqWorkers} người
        </div>
      )}

      {emptyLandSummary && (
        <div
          data-testid="empty-land-value-tooltip"
          className="text-[10px] font-semibold text-emerald-300 break-words"
        >
          {emptyLandSummary.subtitle}
        </div>
      )}

      {roadSnap && (
        <div className="text-[10px] font-semibold text-amber-200 break-words">
          Khớp nối: {roadSnap.junctionLabel}
        </div>
      )}

      {tile.isReservedPublicLand && (
        <div className="space-y-0.5">
          <div className="text-[10px] font-bold text-cyan-300 break-words">
            Đã khoanh quỹ đất công · Giữ {tile.publicLandAgeDays ?? 0}N · Đất:{' '}
            {formatVnd(tile.landValue, true)}
          </div>
          {(tile.auctionRemainingDays ?? 0) > 0 && (
            <div className="text-[10px] font-extrabold text-amber-300 break-words">
              🏛️ Đang đấu giá: Còn {tile.auctionRemainingDays}/
              {tile.auctionTotalDays || PUBLIC_LAND_AUCTION_DURATION_DAYS} ngày
            </div>
          )}
        </div>
      )}

      {built && (
        <div className="text-[10px] text-slate-300 break-words">
          Chuột phải / Chạm: Xem thuế &amp; nhân sự
        </div>
      )}
    </div>
  );
};

/**
 * 2. Thanh Thông Tin Công Trình Nằm Ngang 3 Cột (Horizontal Zero-Scroll BuildingContextMenu):
 * - Gộp 3 cột song song: (1) Nhân Sự & Cư Dân, (2) Thuế & CIT, (3) Giải Tỏa & Cống Ngầm
 * - Không cần cuộn (Zero-Scroll), không che nút +1 Ngày / +1 Tháng ở Top Bar hay Bottom Dock trên màn hình 1280×720
 * - Hiển thị nút "Thả Chuột / Lia" nguyên vẹn không bị cắt chữ ở góc phải
 */
interface BuildingContextMenuProps {
  contextMenu: { x: number; z: number; clientX: number; clientY: number } | null;
  gameState: CityGameState;
  onUpdatePolicy: <K extends keyof MacroPolicies>(
    key: K,
    value: MacroPolicies[K]
  ) => void;
  onApplyToolOnTile: (x: number, z: number, tool: ToolId) => void;
  onUpgradeTile?: (x: number, z: number) => void;
  onUpgradeDrainage?: (x: number, z: number) => void;
  onUpgradeFlagBoulevard?: (x: number, z: number) => void;
  onUpgradeConnectedFlagBoulevard?: (x: number, z: number) => void;
  onUnreservePublicLand?: (x: number, z: number) => void;
  onMortgageReservedLand?: (x: number, z: number) => void;
  onStartLandAuction?: (x: number, z: number) => void;
  onAuctionReservedLand?: (x: number, z: number) => void;
  onRenameBuilding?: (x: number, z: number, newName: string) => void;
  onSwitchUniversityOwnership?: (x: number, z: number) => void;
  onSetUniversityTuition?: (x: number, z: number, multiplier: number) => void;
  onToggleResearchTarget?: (riX: number, riZ: number, uniX: number, uniZ: number) => void;
  onToggleResearchAutoRenew?: (riX: number, riZ: number) => void;
  onExecuteResearchExchange?: (riX: number, riZ: number, studentCount: number) => void;
  onLocateTileCoords?: (coords: { x: number; z: number }) => void;
  onReleaseToPan?: () => void;
  onClose: () => void;
}

export const BuildingContextMenu: React.FC<BuildingContextMenuProps> = ({
  contextMenu,
  gameState,
  onUpdatePolicy,
  onApplyToolOnTile,
  onUpgradeTile,
  onUpgradeDrainage,
  onUpgradeFlagBoulevard,
  onUpgradeConnectedFlagBoulevard,
  onUnreservePublicLand,
  onMortgageReservedLand,
  onStartLandAuction,
  onAuctionReservedLand,
  onRenameBuilding,
  onSwitchUniversityOwnership,
  onSetUniversityTuition,
  onToggleResearchTarget,
  onToggleResearchAutoRenew,
  onExecuteResearchExchange,
  onLocateTileCoords,
  onReleaseToPan,
  onClose,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [confirmPrivateSwitch, setConfirmPrivateSwitch] = useState(false);
  const isCancellingRef = useRef(false);

  const selectedTile = contextMenu
    ? gameState.grid[contextMenu.z]?.[contextMenu.x] ?? null
    : null;
  const selectedTileDisplayName = selectedTile
    ? selectedTile.displayName ??
      selectedTile.customName ??
      TILE_LABELS[selectedTile.type]
    : '';

  useEffect(() => {
    isCancellingRef.current = false;
    setEditingName(false);
    setConfirmPrivateSwitch(false);
    setNameDraft(selectedTileDisplayName);
  }, [
    contextMenu?.x,
    contextMenu?.z,
    selectedTile?.instanceId,
    selectedTileDisplayName,
  ]);

  if (!contextMenu) return null;
  const tile = selectedTile;
  if (!tile) return null;

  // MDP02-UI Rev.2: Ô đất kế thừa bảo vệ từ cống nâng cấp 1+6 ô.
  const coveredByUpgradedCulvert = isTileCoveredByUpgradedCulvert(
    gameState.grid,
    tile.x,
    tile.z
  );

  const citUnlocked = isPolicyUnlockedAtLevel('cit', gameState.cityLevel ?? 1);
  const isPrivateEduMed =
    tile.type === 'priv_hospital' || tile.type === 'priv_school';
  const isAlreadyMortgaged = (gameState.loans ?? []).some(
    (loan) =>
      loan.collateralTile &&
      loan.collateralTile.x === tile.x &&
      loan.collateralTile.z === tile.z
  );

  const report = getTileDetailedReport(
    gameState.grid,
    tile,
    gameState.policies,
    gameState.metrics,
    gameState.month,
    gameState.year,
    gameState.activeConcertMonths,
    gameState.difficulty
  );
  const clearance = calculateLandClearanceCost(
    tile,
    gameState.policies.compensationLevel,
    gameState.difficulty
  );
  const upgradeInfo = getTileUpgradeInfo(tile, gameState.metrics.pci);
  const displayBuildingName = report.displayName ?? report.customName;
  const reservedRefundInfo = tile.isReservedPublicLand
    ? evaluatePublicLandUnreserveRefund(tile)
    : null;
  const auctionRemaining = tile.auctionRemainingDays ?? 0;
  const auctionTotal = tile.auctionTotalDays || PUBLIC_LAND_AUCTION_DURATION_DAYS;
  const auctionActive = Boolean(tile.isReservedPublicLand) && auctionRemaining > 0;
  const spontaneousSurchargeTax = report.spontaneousSurchargeTax ?? 0;
  const linkedUniversities =
    tile.type === 'research_institute'
      ? findLinkedUniversitiesForInstitute(
          gameState.grid,
          tile.x,
          tile.z,
          gameState.metrics.pci
        )
      : [];
  const availableExchangeStudents =
    tile.type === 'research_institute'
      ? getAvailableExchangeStudentsForInstitute(tile, linkedUniversities)
      : 0;
  const uniEnrolled = tile.universityEnrolledStudents ?? {
    unskilled: 0,
    skilled: 0,
    educated: 0,
  };
  const uniTotalStudents =
    uniEnrolled.unskilled + uniEnrolled.skilled + uniEnrolled.educated;
  const uniMaxStudents = tile.universityOwnershipMode === 'private' ? 350 : 1000;
  const connectedFlagCandidates =
    tile.type === 'road_urban' && !report.isUnderConstruction
      ? getConnectedRoadUrbanFlagUpgradeCandidates(
          gameState.grid,
          tile.x,
          tile.z
        )
      : [];

  const stopMenuEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      role="dialog"
      data-testid="building-context-menu"
      aria-label={`Menu chi tiết công trình ${displayBuildingName}`}
      onMouseMove={stopMenuEvent}
      onMouseOver={stopMenuEvent}
      onClick={stopMenuEvent}
      onPointerDown={stopMenuEvent}
      onPointerMove={stopMenuEvent}
      onPointerUp={stopMenuEvent}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed top-[58px] left-1/2 -translate-x-1/2 z-[1010] hud-container pointer-events-auto w-[min(920px,calc(100vw-20px))] max-h-[78vh] overflow-y-auto md:overflow-visible custom-scrollbar rounded-xl border border-amber-400/60 bg-[#0d1824]/98 px-3 py-2 text-slate-100 shadow-2xl"
    >
      {/* Thanh Tiêu Đề Ngang: Định danh + 5 chỉ số tài chính rút gọn + Nút Thả Chuột / Lia + Đóng */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 pb-1.5 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="context-instance-id"
            className="font-mono text-[11px] font-extrabold text-amber-300 shrink-0"
          >
            [{report.instanceId}]
          </span>

          {editingName && onRenameBuilding ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (isCancellingRef.current) {
                  isCancellingRef.current = false;
                  return;
                }
                onRenameBuilding(tile.x, tile.z, nameDraft.trim());
                setEditingName(false);
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                aria-label="Đặt tên công trình"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.code === 'Escape') {
                    e.preventDefault();
                    isCancellingRef.current = true;
                    setNameDraft(displayBuildingName);
                    setEditingName(false);
                    e.currentTarget.blur();
                  } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
                    e.preventDefault();
                    if (isCancellingRef.current) {
                      isCancellingRef.current = false;
                      return;
                    }
                    onRenameBuilding(tile.x, tile.z, nameDraft.trim());
                    setEditingName(false);
                  }
                }}
                onKeyUp={(e) => e.stopPropagation()}
                onBlur={() => {
                  if (isCancellingRef.current) {
                    isCancellingRef.current = false;
                    return;
                  }
                  onRenameBuilding(tile.x, tile.z, nameDraft.trim());
                  setEditingName(false);
                }}
                className="w-36 rounded bg-slate-900 border border-amber-400/60 px-2 py-0.5 text-xs font-bold text-amber-200 focus:outline-none"
              />
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold cursor-pointer"
              >
                Lưu
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0">
              <h3
                data-testid="context-custom-name"
                className="text-xs sm:text-sm font-extrabold text-amber-300 truncate max-w-[180px] sm:max-w-[240px]"
              >
                {displayBuildingName}
              </h3>
              {isBuiltStructure(tile.type) && onRenameBuilding && (
                <button
                  type="button"
                  data-testid="context-rename-btn"
                  aria-label="Đổi tên công trình"
                  onClick={() => {
                    isCancellingRef.current = false;
                    setNameDraft(displayBuildingName);
                    setEditingName(true);
                  }}
                  className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-semibold text-slate-300 hover:text-amber-300 cursor-pointer shrink-0"
                >
                  ✎ Đổi tên
                </button>
              )}
            </div>
          )}

          <span className="text-[10px] text-slate-400 whitespace-nowrap">
            Ô ({tile.x + 1},{tile.z + 1}) · {report.title}
          </span>

          {tile.isFlagBoulevard && (
            <span
              data-testid="context-flag-boulevard-badge"
              className="rounded bg-rose-600/30 border border-amber-400/70 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200 whitespace-nowrap inline-flex items-center gap-1"
            >
              <svg
                data-testid="flag-boulevard-pole-icon"
                width="14"
                height="14"
                viewBox="0 0 14 14"
                className="shrink-0 overflow-visible"
                aria-hidden="true"
              >
                <line
                  x1="2.5"
                  y1="13"
                  x2="2.5"
                  y2="1.5"
                  stroke="#e2e8f0"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <circle cx="2.5" cy="1.3" r="0.9" fill="#facc15" />
                <g className="flag-boulevard-wave">
                  <rect x="3" y="2" width="9.5" height="6.2" rx="0.5" fill="#da251d" />
                  <polygon
                    points="7.75,3.2 8.2,4.6 9.65,4.6 8.48,5.45 8.92,6.85 7.75,6 6.58,6.85 7.02,5.45 5.85,4.6 7.3,4.6"
                    fill="#ffff00"
                  />
                </g>
              </svg>
              [Đường Cờ Tổ Quốc]
            </span>
          )}

          {tile.isUpgraded && (
            <span
              data-testid="context-upgraded-badge"
              className="rounded bg-emerald-500/20 border border-emerald-400/60 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-200 whitespace-nowrap"
            >
              [Đã nâng cấp]
            </span>
          )}

          {isBuiltStructure(tile.type) && (
            <span
              data-testid="context-ownership-badge"
              className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold whitespace-nowrap border ${
                tile.isSpontaneous || tile.ownershipType === 'spontaneous'
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                  : 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              }`}
            >
              {tile.isSpontaneous || tile.ownershipType === 'spontaneous'
                ? '[Tự phát]'
                : '[Công - Tư]'}
            </span>
          )}

          {report.isUnderConstruction && (
            <span className="rounded bg-amber-500/20 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-300 whitespace-nowrap">
              Đang xây: {report.constructionRemainingDays}/
              {report.constructionTotalDays}N
            </span>
          )}
        </div>

        {/* Chỉ số Tài chính / Phục vụ thực thể nằm ngang trên Header */}
        {isBuiltStructure(tile.type) && (
          <div
            data-testid="context-entity-financials"
            className="flex items-center gap-2 rounded-lg bg-[#09131d] border border-slate-700/80 px-2.5 py-1 font-mono text-[10px]"
          >
            {report.isPublicUtilityOrService ? (
              <>
                <div>
                  <span className="text-slate-400 font-sans mr-1">Công suất:</span>
                  <span className="font-bold text-sky-300">
                    {report.publicServiceBadgeLabel}
                  </span>
                </div>
                <span className="text-slate-700">|</span>
                <div>
                  <span className="text-slate-400 font-sans mr-1">Phí:</span>
                  <span className="font-bold text-rose-300">
                    -{formatVnd(report.maintenanceCost)}
                  </span>
                </div>
                <span className="text-slate-700">|</span>
                <div>
                  <span className="text-slate-400 font-sans mr-1">Ròng:</span>
                  <span className="font-extrabold text-rose-400">
                    {report.netIncome >= 0 ? '+' : ''}
                    {formatVnd(report.netIncome)}
                  </span>
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-slate-400 font-sans mr-1">DT:</span>
                  <span className="font-bold text-slate-100">
                    {formatVnd(report.revenue)}
                  </span>
                </div>
                <span className="text-slate-700">|</span>
                <div>
                  <span className="text-slate-400 font-sans mr-1">CIT:</span>
                  <span className="font-bold text-emerald-300">
                    +{formatVnd(report.taxCIT)}
                  </span>
                </div>
                <span className="text-slate-700">|</span>
                <div>
                  <span className="text-slate-400 font-sans mr-1">PIT:</span>
                  <span className="font-bold text-cyan-300">
                    +{formatVnd(report.taxPIT)}
                  </span>
                </div>
                {spontaneousSurchargeTax > 0 && (
                  <>
                    <span className="text-slate-700">|</span>
                    <div>
                      <span className="text-slate-400 font-sans mr-1">Phụ thu:</span>
                      <span className="font-bold text-amber-300">
                        +{formatVnd(spontaneousSurchargeTax)}
                      </span>
                    </div>
                  </>
                )}
                <span className="text-slate-700">|</span>
                <div>
                  <span className="text-slate-400 font-sans mr-1">Phí:</span>
                  <span className="font-bold text-rose-300">
                    -{formatVnd(report.maintenanceCost)}
                  </span>
                </div>
                <span className="text-slate-700">|</span>
                <div>
                  <span className="text-slate-400 font-sans mr-1">Ròng:</span>
                  <span
                    className={`font-extrabold ${
                      report.netIncome >= 0 ? 'text-amber-300' : 'text-rose-400'
                    }`}
                  >
                    {report.netIncome >= 0 ? '+' : ''}
                    {formatVnd(report.netIncome)}
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {/* Nút bên phải: Thả Chuột / Lia [ESC] (đóng bảng và trả về chế độ lia bản đồ) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="context-release-pan-btn"
            onClick={() => {
              if (onReleaseToPan) onReleaseToPan();
              onClose();
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-amber-400/50 text-[11px] font-bold text-amber-200 cursor-pointer whitespace-nowrap shrink-0"
          >
            Thả Chuột / Lia [ESC]
          </button>
        </div>
      </div>

      {/* Bố cục Nằm Ngang 3 Cột (Zero-Scroll): 1. Nhân Sự & Dân · 2. Thuế & CIT · 3. Giải Tỏa & Cống Ngầm */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
        {/* CỘT 1: NHÂN SỰ & CƯ DÂN */}
        <div className="rounded-lg bg-[#142333] p-2 border border-slate-700/80 flex flex-col justify-between space-y-1.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-1">
              <span className="font-extrabold text-amber-300 uppercase tracking-wide text-[10px]">
                1. Nhân Sự &amp; Cư Dân
              </span>
              {report.maxCapacity > 0 ? (
                <span
                  data-testid="context-occupants"
                  className="font-mono tabular-nums font-bold text-emerald-300"
                >
                  {report.currentOccupants} / {report.maxCapacity} người
                </span>
              ) : report.requiredWorkersTotal > 0 ? (
                <span
                  data-testid="context-workers"
                  className="font-mono tabular-nums font-bold text-sky-300"
                >
                  {report.assignedWorkersTotal} / {report.requiredWorkersTotal} người
                </span>
              ) : (
                <span className="font-mono tabular-nums text-slate-400">
                  0 / 0 người
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1 text-[10px] pt-0.5">
              <div className="rounded bg-[#0d1824] px-1.5 py-1 border border-slate-800">
                <div className="text-slate-400">Phổ thông</div>
                <div className="font-mono font-bold text-emerald-300">
                  {report.requiredWorkersTotal > 0
                    ? `${report.assignedWorkers.unskilled}/${report.requiredWorkers.unskilled}`
                    : tile.type === 'res_high'
                    ? '0 (Khu cao cấp)'
                    : `${report.unskilledCount}`}
                </div>
              </div>
              <div className="rounded bg-[#0d1824] px-1.5 py-1 border border-slate-800">
                <div className="text-slate-400">Trung cấp</div>
                <div className="font-mono font-bold text-sky-300">
                  {report.requiredWorkersTotal > 0
                    ? `${report.assignedWorkers.skilled}/${report.requiredWorkers.skilled}`
                    : `${report.skilledCount}`}
                </div>
              </div>
              <div className="rounded bg-[#0d1824] px-1.5 py-1 border border-slate-800">
                <div className="text-slate-400">Bằng cấp</div>
                <div className="font-mono font-bold text-amber-300">
                  {report.requiredWorkersTotal > 0
                    ? `${report.assignedWorkers.educated}/${report.requiredWorkers.educated}`
                    : `${report.educatedCount}`}
                </div>
              </div>
            </div>

            {report.missingWorkersWarning && (
              <div
                data-testid="worker-shortage-warning"
                className="rounded bg-rose-500/20 border border-rose-400/60 px-2 py-1 text-[10px] text-rose-200 font-medium leading-tight"
              >
                ⚠️ {report.missingWorkersWarning}
              </div>
            )}

            {tile.type === 'national_university' && !report.isUnderConstruction && (
              <div
                data-testid="nu-student-enrollment-box"
                className="rounded bg-[#0d1824] px-2 py-1.5 border border-emerald-500/40 space-y-1 text-[10px]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-300">
                    Sinh viên theo học:
                  </span>
                  <span className="font-mono font-extrabold text-emerald-200">
                    {uniTotalStudents} / {uniMaxStudents} SV
                  </span>
                </div>
                <div className="text-[9px] text-slate-300 font-mono">
                  PT: {uniEnrolled.unskilled} · TC: {uniEnrolled.skilled} · BC:{' '}
                  {uniEnrolled.educated}
                </div>
                {tile.universitySubsidizedByResearch && (
                  <div className="text-[9px] font-bold text-cyan-300">
                    ✓ Đang được {tile.universitySubsidizedInstituteName ?? 'Viện NC'} tài trợ 100% Upkeep
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="rounded bg-[#0d1824] px-2 py-1.5 text-[10px] text-slate-300 border border-slate-800 flex flex-wrap items-center justify-between gap-1.5">
            <span className="leading-snug break-words flex-1 min-w-0">
              <strong className="text-cyan-300">Phân tầng:</strong>{' '}
              {report.dominantLaborLabel}
            </span>
            {report.sectorOwnership && (
              <span
                data-testid="context-sector-ownership"
                className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${
                  report.sectorOwnership === 'public'
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-emerald-500/20 text-emerald-300'
                }`}
              >
                {report.sectorOwnership === 'public' ? 'Công lập' : 'Tư nhân'}
              </span>
            )}
          </div>
        </div>

        {/* CỘT 2: CÔNG SUẤT PHỤC VỤ CÔNG HOẶC THUẾ TNDN (CIT) */}
        <div
          data-testid="cit-monthly-dashboard"
          className="rounded-lg bg-[#142333] p-2 border border-slate-700/80 flex flex-col justify-between space-y-1.5"
        >
          {report.isPublicUtilityOrService ? (
            <>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between border-b border-slate-700/80 pb-1">
                  <span className="font-extrabold text-amber-300 uppercase tracking-wide text-[10px]">
                    2. Công Suất Phục Vụ
                  </span>
                  <span
                    data-testid="public-service-badge"
                    className="font-mono text-[10px] font-bold text-sky-300"
                  >
                    {report.publicServiceBadgeLabel}
                  </span>
                </div>

                <div
                  data-testid="public-service-summary"
                  className="rounded bg-[#0d1824] px-2 py-1.5 border border-sky-500/30 text-[10px] font-bold text-emerald-300"
                >
                  {report.publicServiceSummaryLabel}
                </div>

                {report.publicServiceDetailLabel && (
                  <div
                    data-testid="public-service-detail"
                    className="text-[10px] text-slate-300 leading-snug"
                  >
                    {report.publicServiceDetailLabel}
                  </div>
                )}

                {tile.type === 'pub_admin' &&
                  !report.isUnderConstruction &&
                  gameState.metrics.hasActivePublicAdmin && (
                    <div
                      data-testid="pub-admin-city-labor-card"
                      className="rounded bg-slate-900/90 border border-emerald-500/40 px-2 py-1.5 space-y-1 text-[10px]"
                    >
                      <div className="font-bold text-emerald-300">
                        Thống kê Nhân lực Toàn Thành Phố
                      </div>
                      <div className="grid grid-cols-3 gap-1 text-[9px] font-mono">
                        <div className="rounded bg-[#0d1824] p-1 border border-slate-800">
                          <div className="text-slate-400 font-sans">Phổ thông</div>
                          <div className="text-emerald-300 font-bold">
                            {gameState.metrics.labor.employedUnskilled} có việc
                          </div>
                          <div className="text-amber-300">
                            {Math.max(
                              0,
                              gameState.metrics.labor.unskilled -
                                gameState.metrics.labor.employedUnskilled
                            )}{' '}
                            thất nghiệp
                          </div>
                        </div>
                        <div className="rounded bg-[#0d1824] p-1 border border-slate-800">
                          <div className="text-slate-400 font-sans">Trung cấp</div>
                          <div className="text-sky-300 font-bold">
                            {gameState.metrics.labor.employedSkilled} có việc
                          </div>
                          <div className="text-amber-300">
                            {Math.max(
                              0,
                              gameState.metrics.labor.skilled -
                                gameState.metrics.labor.employedSkilled
                            )}{' '}
                            thất nghiệp
                          </div>
                        </div>
                        <div className="rounded bg-[#0d1824] p-1 border border-slate-800">
                          <div className="text-slate-400 font-sans">Bằng cấp</div>
                          <div className="text-cyan-300 font-bold">
                            {gameState.metrics.labor.employedEducated} có việc
                          </div>
                          <div className="text-amber-300">
                            {Math.max(
                              0,
                              gameState.metrics.labor.educated -
                                gameState.metrics.labor.employedEducated
                            )}{' '}
                            thất nghiệp
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
              </div>

              <div className="rounded bg-[#0d1824] px-2 py-1 border border-slate-800 flex items-center justify-between text-[10px]">
                <span className="text-slate-400">Phí duy trì vận hành:</span>
                <span className="font-mono font-bold text-rose-300">
                  -{formatVnd(report.maintenanceCost, true)}/tháng
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-700/80 pb-1.5 mb-1">
                  <span className="font-extrabold text-amber-300 uppercase tracking-wide text-[10px]">
                    2. Thuế &amp; Hiệu Suất CIT
                  </span>
                  <span className="font-mono text-[10px] font-bold text-emerald-300">
                    Hiệu suất {report.economicEfficiencyPercent}% · Cung {tile.localSupplyIndex ?? 0}%
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">
                    {isPrivateEduMed
                      ? `CIT thực thu (${report.corporateTaxRate}% · Ưu đãi XHH):`
                      : `CIT thực thu (${report.corporateTaxRate}%):`}
                  </span>
                  <span
                    data-testid="cit-current-revenue"
                    className="font-mono tabular-nums font-bold text-emerald-300"
                  >
                    +{formatVnd(report.corporateTaxRevenue, true)}/tháng
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300">Thuế PIT · Đóng góp ròng:</span>
                  <span className="font-mono tabular-nums font-bold text-cyan-300">
                    +{formatVnd(report.pitTaxRevenue, true)} ·{' '}
                    <span
                      className={
                        report.netEconomicContribution >= 0
                          ? 'text-amber-300'
                          : 'text-rose-300'
                      }
                    >
                      {report.netEconomicContribution >= 0 ? '+' : ''}
                      {formatVnd(report.netEconomicContribution, true)}
                    </span>
                  </span>
                </div>

                {report.isSpontaneous && (
                  <div
                    data-testid="spontaneous-surcharge-tax"
                    className="rounded bg-amber-950/60 border border-amber-400/50 px-2 py-1 flex items-center justify-between text-[10px]"
                  >
                    <span className="text-amber-200 font-semibold">
                      Thuế phụ thu đặc biệt (Tự phát +
                      {report.spontaneousSurchargeRatePercent ??
                        SPONTANEOUS_SURCHARGE_TAX_PERCENT}
                      %):
                    </span>
                    <span className="font-mono tabular-nums font-bold text-amber-300">
                      +{formatVnd(spontaneousSurchargeTax, true)}/tháng
                    </span>
                  </div>
                )}

                {/* Dòng CIT theo tháng (Zero-Scroll: 2 kỳ gần nhất nằm ngang) */}
                <div
                  data-testid="cit-quick-summary"
                  className="grid grid-cols-2 gap-1 pt-0.5"
                >
                  {report.monthlyCitBreakdown.slice(0, 2).map((item, idx) => (
                    <div
                      key={`${item.isHistorical ? 'hist' : 'fc'}-${item.monthLabel}-${idx}`}
                      data-testid="cit-monthly-row"
                      className="rounded bg-[#0d1824] px-1.5 py-1 border border-slate-800 flex items-center justify-between text-[10px]"
                    >
                      <span className="text-slate-300 font-semibold truncate">
                        {item.monthLabel}:
                      </span>
                      <span className="font-mono font-bold text-emerald-300 shrink-0">
                        +{formatVnd(item.citRevenueBillion, true)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {report.corporateTaxKey ? (
                <div className="rounded bg-[#0d1824] px-2 py-1 border border-slate-800 space-y-0.5">
                  <label className="flex justify-between gap-1 text-[10px] text-amber-200 font-semibold">
                    <span className="truncate">{report.corporateTaxLabel}</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {isPrivateEduMed
                        ? `${report.corporateTaxRate}% (TM ${gameState.policies.citMarket}%)`
                        : `${report.corporateTaxRate}%`}
                    </span>
                  </label>
                  <input
                    data-testid="context-cit-slider"
                    type="range"
                    min={5}
                    max={30}
                    disabled={!citUnlocked}
                    value={Number(gameState.policies[report.corporateTaxKey] ?? report.corporateTaxRate)}
                    onChange={(e) =>
                      citUnlocked &&
                      onUpdatePolicy(
                        report.corporateTaxKey!,
                        Number(e.target.value) as never
                      )
                    }
                    className={`w-full h-1.5 accent-amber-400 ${
                      citUnlocked
                        ? 'cursor-pointer'
                        : 'cursor-not-allowed opacity-50'
                    }`}
                  />
                  {!citUnlocked && (
                    <div
                      data-testid="context-cit-lock-note"
                      className="text-[10px] font-semibold text-amber-300"
                    >
                      🔒 Mở khóa chỉnh thuế CIT ở Level 4 (900 dân)
                    </div>
                  )}
                  {isPrivateEduMed && (
                    <div className="text-[9px] text-emerald-300">
                      Chính sách ưu đãi XHH: Áp 50% thuế Thương mại, trần tối đa 10% (không bị áp 30%).
                    </div>
                  )}
                </div>
              ) : tile.type === 'national_university' ? (
                <div
                  data-testid="nu-controls-panel"
                  className="rounded bg-[#0d1824] px-2 py-1.5 border border-sky-500/40 space-y-1.5 text-[10px]"
                >
                  {tile.universityOwnershipMode !== 'private' ? (
                    <>
                      <div className="space-y-0.5">
                        <label className="flex justify-between text-amber-200 font-semibold">
                          <span>Học phí ĐHQG (0.5x – 2.0x)</span>
                          <span className="font-mono text-emerald-300">
                            {(tile.universityTuitionMultiplier ?? 1.0).toFixed(1)}x
                          </span>
                        </label>
                        <input
                          data-testid="nu-tuition-slider"
                          type="range"
                          min={0.5}
                          max={2.0}
                          step={0.1}
                          value={tile.universityTuitionMultiplier ?? 1.0}
                          onChange={(e) =>
                            onSetUniversityTuition?.(
                              tile.x,
                              tile.z,
                              Number(e.target.value)
                            )
                          }
                          className="w-full h-1.5 accent-emerald-400 cursor-pointer"
                        />
                      </div>

                      {!tile.universityOwnershipLocked && onSwitchUniversityOwnership && (
                        confirmPrivateSwitch ? (
                          <div className="rounded bg-amber-950/70 border border-amber-400/70 p-1.5 space-y-1">
                            <div className="text-[9px] text-amber-200 font-bold leading-tight">
                              ⚠️ Chuyển sang Tư nhân sẽ KHÓA VĨNH VIỄN (0 Upkeep, học phí 2.5x, tối đa 350 SV, mất +8 An sinh &amp; +0.2% PCI)!
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                data-testid="nu-confirm-private-btn"
                                onClick={() => {
                                  onSwitchUniversityOwnership(tile.x, tile.z);
                                  setConfirmPrivateSwitch(false);
                                }}
                                className="flex-1 py-1 px-1.5 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[9px] cursor-pointer"
                              >
                                Xác nhận Tư nhân
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmPrivateSwitch(false)}
                                className="py-1 px-2 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 font-bold text-[9px] cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            data-testid="nu-switch-private-btn"
                            onClick={() => setConfirmPrivateSwitch(true)}
                            className="w-full py-1 px-2 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/60 text-amber-200 font-bold text-[10px] cursor-pointer"
                          >
                            Chuyển đổi Công lập → Tư nhân (1 lần)
                          </button>
                        )
                      )}
                    </>
                  ) : (
                    <div className="text-[10px] text-emerald-300 font-bold space-y-0.5">
                      <div>🔒 Chế độ Tư nhân (Đã khóa vĩnh viễn)</div>
                      <div className="text-[9px] text-slate-300 font-normal">
                        Học phí cố định 2.5x · Upkeep 0 VNĐ · Tối đa 350 SV (PT + TC).
                      </div>
                    </div>
                  )}
                </div>
              ) : tile.type === 'research_institute' ? (
                <div
                  data-testid="ri-controls-panel"
                  className="rounded bg-[#0d1824] px-2 py-1.5 border border-emerald-500/40 space-y-1.5 text-[10px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-emerald-300">
                      Liên kết ĐH ({linkedUniversities.length}/3 · bán kính 4 ô)
                    </span>
                    <span className="font-mono font-bold text-cyan-300">
                      Khả dụng: {availableExchangeStudents} SV
                    </span>
                  </div>

                  {linkedUniversities.length === 0 ? (
                    <div className="text-[9px] text-amber-300">
                      Chưa có Đại học Quốc gia hoàn thiện trong bán kính 4 ô.
                    </div>
                  ) : (
                    <div className="space-y-1 max-h-20 overflow-y-auto custom-scrollbar pr-0.5">
                      {linkedUniversities.map((u) => {
                        const selected = (tile.riSelectedSubsidyCoords ?? []).some(
                          (c) => c.x === u.x && c.z === u.z
                        );
                        return (
                          <div
                            key={`${u.x}-${u.z}`}
                            className="flex items-center justify-between gap-1 rounded bg-slate-900/90 px-1.5 py-0.5 border border-slate-800 text-[9px]"
                          >
                            <span className="truncate text-slate-200">
                              {u.name} ({u.ownershipMode === 'public' ? 'Công' : 'Tư'} · {u.enrolledStudents} SV)
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {u.ownershipMode === 'public' && (
                                <button
                                  type="button"
                                  data-testid={`ri-target-${u.x}-${u.z}`}
                                  onClick={() =>
                                    onToggleResearchTarget?.(tile.x, tile.z, u.x, u.z)
                                  }
                                  className={`px-1 py-0.5 rounded font-bold cursor-pointer ${
                                    u.isSubsidized
                                      ? 'bg-emerald-500/25 text-emerald-300'
                                      : selected
                                      ? 'bg-cyan-500 text-slate-950'
                                      : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                                  }`}
                                >
                                  {u.isSubsidized ? 'Đã tài trợ' : selected ? 'Ưu tiên ✓' : 'Chọn'}
                                </button>
                              )}
                              {onLocateTileCoords && (
                                <button
                                  type="button"
                                  title="Định vị trường này"
                                  onClick={() => onLocateTileCoords({ x: u.x, z: u.z })}
                                  className="px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                                >
                                  📍
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1.5 pt-0.5">
                    <button
                      type="button"
                      data-testid="ri-autorenew-btn"
                      onClick={() => onToggleResearchAutoRenew?.(tile.x, tile.z)}
                      className={`px-2 py-1 rounded font-bold text-[9px] cursor-pointer border ${
                        tile.riAutoRenew !== false
                          ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                          : 'bg-slate-800 border-slate-600 text-slate-400'
                      }`}
                    >
                      Auto-Renew: {tile.riAutoRenew !== false ? 'BẬT' : 'TẮT'}
                    </button>
                    <button
                      type="button"
                      data-testid="ri-exchange-btn"
                      disabled={availableExchangeStudents < 200 || report.isUnderConstruction}
                      onClick={() => onExecuteResearchExchange?.(tile.x, tile.z, 200)}
                      className={`flex-1 py-1 px-2 rounded font-extrabold text-[9px] ${
                        availableExchangeStudents < 200 || report.isUnderConstruction
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer shadow'
                      }`}
                    >
                      Trao đổi 200 SV (Trợ giá + R&amp;D +8% CIT)
                    </button>
                  </div>
                  {tile.riTechTransferActive && (
                    <div className="text-[9px] font-bold text-emerald-300">
                      ✓ Đang kích hoạt Chuyển giao Công nghệ R&amp;D (+8% CIT CN &amp; FDI)
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded bg-[#0d1824] px-2 py-1 border border-slate-800 text-[10px] text-slate-400">
                  Sản lượng: {formatVnd(report.grossOutputBillion, true)}/tháng
                </div>
              )}
            </>
          )}
        </div>

        {/* CỘT 3: GIẢI TỎA MẶT BẰNG & CỐNG NGẦM THOÁT NƯỚC */}
        <div className="rounded-lg bg-[#142333] p-2 border border-slate-700/80 flex flex-col justify-between space-y-1.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between border-b border-slate-700/80 pb-1">
              <span className="font-extrabold text-amber-300 uppercase tracking-wide text-[10px]">
                3. Giải Tỏa &amp; Quỹ Đất
              </span>
              <span
                data-testid="context-land-value"
                className="font-mono text-[10px] font-bold text-amber-200"
              >
                Đất: {formatVnd(tile.landValue, true)}
              </span>
            </div>

            {tile.isReservedPublicLand && (
              <div className="space-y-1">
                <div
                  data-testid="context-reserved-land-badge"
                  className="rounded bg-cyan-950/80 border border-cyan-400/50 px-2 py-1 text-[10px] font-bold text-cyan-200 flex flex-wrap items-center justify-between gap-1"
                >
                  <span>
                    Quỹ đất công · Giữ {reservedRefundInfo?.ageDays ?? 0}N (
                    {reservedRefundInfo?.isEarlyPenalty
                      ? `<${PUBLIC_LAND_MIN_HOLD_DAYS}N: Hoàn 50%`
                      : `≥${PUBLIC_LAND_MIN_HOLD_DAYS}N: Hoàn 85%`}
                    )
                  </span>
                  <span className="font-mono text-cyan-300">
                    Cọc: {formatVnd(tile.reservedCostPaid ?? tile.landValue, true)}
                  </span>
                </div>
                {auctionActive && (
                  <div
                    data-testid="context-auction-countdown"
                    className="rounded bg-amber-950/80 border border-amber-400/60 px-2 py-1 text-[10px] space-y-1"
                  >
                    <div className="flex items-center justify-between font-bold text-amber-200">
                      <span>🏛️ Đang Đấu Giá Đất Đỏ</span>
                      <span className="font-mono text-amber-300">
                        Còn {auctionRemaining}/{auctionTotal} ngày
                      </span>
                    </div>
                    <progress
                      max={Math.max(1, auctionTotal)}
                      value={Math.max(0, auctionTotal - auctionRemaining)}
                      className="w-full h-1.5 rounded-full overflow-hidden accent-amber-400"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-300">Hệ thống thoát nước:</span>
              <span className="font-semibold text-cyan-300">
                {tile.hasDrainage && tile.isDrainageUpgraded
                  ? 'Đã nâng cấp (Phủ 7/7 ô)'
                  : tile.hasDrainage
                  ? 'Đã lắp đặt (Cấp 1 · 1 ô)'
                  : Boolean(tile.drainageCoveredBy)
                  ? 'Được phủ sóng (Vùng 1+6 ô)'
                  : tile.drainageRemainingDays && tile.drainageRemainingDays > 0
                  ? `Đang lắp (${tile.drainageRemainingDays}N)`
                  : 'Chưa lắp đặt'}
              </span>
            </div>

            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-300">Chi phí giải phóng MB:</span>
              <span className="font-mono font-bold text-rose-300">
                {clearance.canClear
                  ? `-${formatVnd(clearance.compensationCost, true)}`
                  : 'Không thể giải tỏa'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 pt-0.5">
            {/* IE01 / IE02: Nâng cấp tại chỗ cho Trạm Điện-Nước & Nông-Thủy Sản */}
            {(tile.type === 'util_power_water' || tile.type === 'agr_farm') && (
              <div className="rounded-lg bg-[#0d1824] border border-emerald-500/40 p-1.5 space-y-1">
                {tile.isUpgraded ? (
                  <div
                    data-testid="context-upgrade-done"
                    className="text-[10px] font-bold text-emerald-300 flex items-center justify-between gap-1"
                  >
                    <span>✓ [Đã nâng cấp] {upgradeInfo.upgradedTitle}</span>
                  </div>
                ) : upgradeInfo.canUpgrade && onUpgradeTile ? (
                  <>
                    <div className="text-[9px] text-slate-300 leading-snug">
                      {upgradeInfo.effectSummary}
                    </div>
                    <button
                      type="button"
                      data-testid="context-upgrade-btn"
                      disabled={gameState.treasury < upgradeInfo.costBillion}
                      onClick={() => {
                        onUpgradeTile(tile.x, tile.z);
                        onClose();
                      }}
                      className={`w-full py-1.5 px-2 rounded-lg font-extrabold text-[10px] flex items-center justify-between gap-1 ${
                        gameState.treasury < upgradeInfo.costBillion
                          ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer shadow'
                      }`}
                    >
                      <span className="truncate">{upgradeInfo.buttonLabel}</span>
                      <span className="font-mono shrink-0">
                        -{formatVnd(upgradeInfo.costBillion, true)}
                      </span>
                    </button>
                  </>
                ) : (
                  <div className="text-[10px] text-amber-300">
                    ⏳ Hoàn thành thi công để mở nâng cấp
                  </div>
                )}
              </div>
            )}

            {/* GV12: Trang trí Đường Cờ Tổ Quốc (chỉ dành cho road_urban đã hoàn thiện) */}
            {tile.type === 'road_urban' && (
              <div className="rounded-lg bg-[#0d1824] border border-amber-400/50 p-1.5 space-y-1">
                {report.isUnderConstruction ? (
                  <div className="text-[10px] text-amber-300">
                    ⏳ Hoàn thành thi công để mở trang trí Đường Cờ Tổ Quốc
                  </div>
                ) : (
                  <>
                    {tile.isFlagBoulevard ? (
                      <div
                        data-testid="context-flag-upgrade-done"
                        className="text-[10px] font-bold text-amber-300 flex items-center justify-between gap-1"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <svg
                            width="13"
                            height="13"
                            viewBox="0 0 14 14"
                            className="shrink-0 overflow-visible"
                            aria-hidden="true"
                          >
                            <line
                              x1="2.5"
                              y1="13"
                              x2="2.5"
                              y2="1.5"
                              stroke="#e2e8f0"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                            />
                            <circle cx="2.5" cy="1.3" r="0.9" fill="#facc15" />
                            <g className="flag-boulevard-wave">
                              <rect x="3" y="2" width="9.5" height="6.2" rx="0.5" fill="#da251d" />
                              <polygon
                                points="7.75,3.2 8.2,4.6 9.65,4.6 8.48,5.45 8.92,6.85 7.75,6 6.58,6.85 7.02,5.45 5.85,4.6 7.3,4.6"
                                fill="#ffff00"
                              />
                            </g>
                          </svg>
                          <span>[Đường Cờ Tổ Quốc] +0,5 Hạnh phúc</span>
                        </span>
                      </div>
                    ) : (
                      onUpgradeFlagBoulevard && (
                        <button
                          type="button"
                          data-testid="context-flag-upgrade-single-btn"
                          disabled={
                            gameState.treasury < FLAG_BOULEVARD_UPGRADE_COST_BILLION
                          }
                          onClick={() => {
                            onUpgradeFlagBoulevard(tile.x, tile.z);
                            onClose();
                          }}
                          className={`w-full py-1.5 px-2 rounded-lg font-extrabold text-[10px] flex items-center justify-between gap-1 ${
                            gameState.treasury < FLAG_BOULEVARD_UPGRADE_COST_BILLION
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : 'bg-rose-600 hover:bg-rose-500 text-amber-200 border border-amber-400/60 cursor-pointer shadow'
                          }`}
                        >
                          <span className="truncate">
                            Nâng cấp Đường Cờ Tổ Quốc
                          </span>
                          <span className="font-mono shrink-0">
                            -{formatVnd(FLAG_BOULEVARD_UPGRADE_COST_BILLION, true)}
                          </span>
                        </button>
                      )
                    )}
                    {connectedFlagCandidates.length > (tile.isFlagBoulevard ? 0 : 1) &&
                      onUpgradeConnectedFlagBoulevard && (
                        <button
                          type="button"
                          data-testid="context-flag-upgrade-connected-btn"
                          disabled={
                            gameState.treasury <
                            connectedFlagCandidates.length *
                              FLAG_BOULEVARD_UPGRADE_COST_BILLION
                          }
                          onClick={() => {
                            onUpgradeConnectedFlagBoulevard(tile.x, tile.z);
                            onClose();
                          }}
                          className={`w-full py-1.5 px-2 rounded-lg font-extrabold text-[10px] flex items-center justify-between gap-1 ${
                            gameState.treasury <
                            connectedFlagCandidates.length *
                              FLAG_BOULEVARD_UPGRADE_COST_BILLION
                              ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                              : 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer shadow'
                          }`}
                        >
                          <span className="truncate">
                            Nâng cấp toàn tuyến ({connectedFlagCandidates.length} đoạn)
                          </span>
                          <span className="font-mono shrink-0">
                            -
                            {formatVnd(
                              connectedFlagCandidates.length *
                                FLAG_BOULEVARD_UPGRADE_COST_BILLION,
                              true
                            )}
                          </span>
                        </button>
                      )}
                  </>
                )}
              </div>
            )}

            {tile.isReservedPublicLand && (
              <div className="flex flex-wrap items-center gap-1.5">
                {onUnreservePublicLand && (
                  <button
                    type="button"
                    data-testid="context-unreserve-land-btn"
                    disabled={isAlreadyMortgaged}
                    onClick={() => {
                      onUnreservePublicLand(tile.x, tile.z);
                      onClose();
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-extrabold text-[10px] whitespace-nowrap ${
                      isAlreadyMortgaged
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : 'bg-teal-500 hover:bg-teal-400 text-slate-950 cursor-pointer'
                    }`}
                  >
                    Nhả đất · Hoàn {reservedRefundInfo?.refundRatePercent ?? 50}%
                    {reservedRefundInfo?.isEarlyPenalty ? ' (<60N)' : ''}
                  </button>
                )}
                {onMortgageReservedLand && (
                  <button
                    type="button"
                    data-testid="context-mortgage-land-btn"
                    disabled={isAlreadyMortgaged}
                    onClick={() => {
                      onMortgageReservedLand(tile.x, tile.z);
                      onClose();
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg font-extrabold text-[10px] whitespace-nowrap ${
                      isAlreadyMortgaged
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer'
                    }`}
                  >
                    {isAlreadyMortgaged
                      ? 'Đang thế chấp NH'
                      : 'Cầm cố đất vay 70% (0,6%/th)'}
                  </button>
                )}
                {auctionActive && onAuctionReservedLand && (
                  <button
                    type="button"
                    data-testid="context-auction-now-btn"
                    disabled={isAlreadyMortgaged}
                    onClick={() => {
                      onAuctionReservedLand(tile.x, tile.z);
                      onClose();
                    }}
                    className={`w-full py-1.5 px-2 rounded-lg font-extrabold text-[10px] whitespace-nowrap ${
                      isAlreadyMortgaged
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer shadow'
                    }`}
                  >
                    ⚡ Chốt Đấu Giá Ngay (Còn {auctionRemaining}N · +{formatVnd(tile.landValue, true)})
                  </button>
                )}
                {!auctionActive && (onStartLandAuction || onAuctionReservedLand) && (
                  <button
                    type="button"
                    data-testid="context-auction-land-btn"
                    disabled={isAlreadyMortgaged}
                    onClick={() => {
                      if (onStartLandAuction) {
                        onStartLandAuction(tile.x, tile.z);
                      } else if (onAuctionReservedLand) {
                        onAuctionReservedLand(tile.x, tile.z);
                      }
                    }}
                    className={`w-full py-1.5 px-2 rounded-lg font-extrabold text-[10px] whitespace-nowrap ${
                      isAlreadyMortgaged
                        ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                        : 'bg-rose-500 hover:bg-rose-400 text-white cursor-pointer shadow'
                    }`}
                  >
                    🏛️ Mở Đấu Giá Đất Đỏ ({PUBLIC_LAND_AUCTION_DURATION_DAYS}N · Thu 100%: +{formatVnd(tile.landValue, true)})
                  </button>
                )}
              </div>
            )}

            {/* MDP-01/MDP02-UI Rev.2: Nâng cấp Cống tại chỗ & kế thừa bảo vệ 1+6 ô */}
            {(tile.hasDrainage || coveredByUpgradedCulvert) && (
              <div className="rounded-lg bg-[#0d1824] border border-teal-500/45 p-1.5 space-y-1">
                {tile.isDrainageUpgraded ? (
                  <div
                    data-testid="context-drainage-lv2-badge"
                    className="text-[10px] font-extrabold text-teal-300 flex items-center justify-between gap-1"
                  >
                    <span>
                      ✓ Cống Mở Rộng Cấp 2 (Phủ sóng:{' '}
                      {getCulvertCoveredTiles(gameState.grid, tile.x, tile.z).length}/7 ô)
                    </span>
                    <span className="font-mono text-[9px] text-slate-300">
                      Duy trì: {formatVnd(DRAINAGE_MONTHLY_UPKEEP)}/th
                    </span>
                  </div>
                ) : coveredByUpgradedCulvert ? (
                  <div
                    data-testid="context-drainage-inherited-badge"
                    className="text-[10px] font-extrabold text-amber-300 flex items-center justify-between gap-1"
                  >
                    <span>✓ Đã nâng cấp cống · Không cần lắp cống</span>
                    <span className="font-mono text-[9px] text-slate-300">
                      Bảo vệ 1+6 ô
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="text-[9px] text-slate-300 leading-snug">
                      Cống Cấp 1 (Phạm vi: 1 ô · Duy trì: 5 Triệu/th). Nâng cấp phủ thêm 6 ô xung quanh · Duy trì giữ nguyên 5 Triệu/th.
                    </div>
                    {onUpgradeDrainage && (
                      <button
                        type="button"
                        data-testid="context-upgrade-drainage-btn"
                        disabled={
                          gameState.treasury - DRAINAGE_UPGRADE_COST <
                          EMERGENCY_DRAINAGE_OVERDRAFT
                        }
                        onClick={() => {
                          onUpgradeDrainage(tile.x, tile.z);
                          onClose();
                        }}
                        className={`w-full py-1.5 px-2 rounded-lg font-extrabold text-[10px] flex items-center justify-between gap-1 ${
                          gameState.treasury - DRAINAGE_UPGRADE_COST <
                          EMERGENCY_DRAINAGE_OVERDRAFT
                            ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            : 'bg-teal-400 hover:bg-teal-300 text-slate-950 cursor-pointer shadow'
                        }`}
                      >
                        <span className="truncate">Nâng cấp Mở rộng (30 Triệu)</span>
                        <span className="font-mono shrink-0">
                          -{formatVnd(DRAINAGE_UPGRADE_COST, true)}
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              {!tile.hasDrainage &&
                !coveredByUpgradedCulvert &&
                tile.type !== 'river_water' && (
                <button
                  type="button"
                  data-testid="context-drainage-btn"
                  onClick={() => {
                    onApplyToolOnTile(tile.x, tile.z, 'sub_drainage');
                    onClose();
                  }}
                  className="flex-1 py-1.5 px-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[10px] cursor-pointer whitespace-nowrap"
                >
                  Lắp Cống (-15Tr)
                </button>
              )}

              {clearance.canClear && (
                <button
                  type="button"
                  data-testid="context-clearance-btn"
                  onClick={() => {
                    onApplyToolOnTile(tile.x, tile.z, 'act_clearance');
                    onClose();
                  }}
                  className="flex-1 py-1.5 px-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-extrabold text-[10px] cursor-pointer whitespace-nowrap"
                >
                  Đền Bù Giải Tỏa (-{formatVnd(clearance.compensationCost, true)})
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * 3. Bảng Hướng Dẫn Chơi & Cài Đặt Lưu Tự Động (How to Play & Auto-Save Settings Modal)
 */
export const HowToPlayModal: React.FC<{
  open: boolean;
  gameState?: CityGameState;
  lastSavedAt?: string | null;
  onClearAutoSave?: () => void;
  onDevUpdateConfig?: (patch: Partial<DevModeConfig>) => void;
  onDevAddTreasury?: (amountBillion?: number) => void;
  onDevSetCityLevel?: (targetLevel: CityLevel) => void;
  onDevFullBoost?: () => void;
  onClose: () => void;
}> = ({
  open,
  gameState,
  lastSavedAt,
  onClearAutoSave,
  onDevUpdateConfig,
  onDevAddTreasury,
  onDevSetCityLevel,
  onDevFullBoost,
  onClose,
}) => {
  const [secretClicks, setSecretClicks] = useState(0);
  const [devPanelUnlocked, setDevPanelUnlocked] = useState(false);
  const [customCashInput, setCustomCashInput] = useState('5000');

  useEffect(() => {
    if (!open) {
      setSecretClicks(0);
    }
  }, [open]);

  if (!open) return null;

  const devMode = gameState?.devMode;
  const devEnabled = Boolean(devMode?.enabled);
  const devWelfare = Boolean(devMode?.enabled && devMode?.forceFullWelfare);
  const devUtilities = Boolean(devMode?.enabled && devMode?.forceFullUtilities);
  const hasDevHandlers = Boolean(
    onDevUpdateConfig && onDevAddTreasury && onDevSetCityLevel && onDevFullBoost
  );
  const showDevPanel = hasDevHandlers && (devPanelUnlocked || devEnabled);
  const currentLevel: CityLevel = gameState?.cityLevel ?? 1;

  const handleSecretTriggerClick = () => {
    if (!hasDevHandlers) return;
    if (showDevPanel) {
      setDevPanelUnlocked(false);
      setSecretClicks(0);
      return;
    }
    const next = secretClicks + 1;
    if (next >= 5) {
      setDevPanelUnlocked(true);
      setSecretClicks(0);
    } else {
      setSecretClicks(next);
    }
  };

  const handleCustomCashSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onDevAddTreasury) return;
    const parsed = Number(customCashInput);
    if (!Number.isFinite(parsed) || parsed === 0) return;
    onDevAddTreasury(parsed);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn cách chơi Thịnh Vượng"
      className="fixed inset-0 z-[1060] flex items-center justify-center bg-[#060c13]/85 p-3 sm:p-4 pointer-events-auto"
    >
      <div className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-2xl border border-amber-400/50 bg-[#0e1925] p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-700 pb-3 mb-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Cẩm Nang Thị Trưởng &amp; Cài Đặt Hệ Thống
            </div>
            <h2 className="text-xl font-extrabold text-white">
              Hướng Dẫn Cách Chơi &amp; Lưu Tiến Trình Tự Động
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer"
          >
            Đã Hiểu · Đóng [Esc]
          </button>
        </div>

        {/* Trạng thái Auto-Save thầm lặng vào localStorage */}
        <div
          data-testid="settings-autosave-status"
          className="mb-4 rounded-xl bg-[#132638] border border-emerald-500/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" />
            <span className="font-bold text-emerald-300">
              Lưu Tự Động (Silent Auto-Save):
            </span>
            <span data-testid="autosave-timestamp" className="font-mono text-slate-200">
              {lastSavedAt
                ? `Đã lưu lúc ${lastSavedAt} (Tự động sau mỗi ngày/tháng)`
                : 'Đang chờ nhịp lưu tự động đầu tiên...'}
            </span>
          </div>
          {onClearAutoSave && (
            <button
              type="button"
              data-testid="clear-autosave-btn"
              onClick={onClearAutoSave}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/80 border border-slate-600 hover:border-rose-400 text-[11px] font-semibold text-slate-300 hover:text-rose-200 cursor-pointer"
            >
              Xóa Dữ Liệu Lưu Tạm
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
          <div className="rounded-xl bg-[#142334] p-4 border border-slate-700/80 space-y-2">
            <h3 className="text-sm font-bold text-amber-300">
              1. Cấp Độ Đô Thị (Level 1–5) &amp; Mở Khóa Dần
            </h3>
            <p className="text-slate-300">
              • <strong>Ngân sách khởi điểm:</strong> <strong>50 Tỷ VNĐ</strong>. Thành phố khởi đầu ở <strong>Level 1 (Phường Khởi Nghiệp)</strong> với nhóm công trình nền tảng (Đường xá, Nhà ống, Chợ, Nông trại, Điện/Nước) và thuế suất cố định.
            </p>
            <p className="text-slate-300">
              • <strong>Mở khóa theo Dân số:</strong> Đạt <strong>150 dân (Lv.2)</strong> mở Y tế/Giáo dục công &amp; Thuế PIT; <strong>450 dân (Lv.3)</strong> mở Nhà máy, Y tế/Giáo dục tư &amp; Đền bù; <strong>900 dân (Lv.4)</strong> mở Cao ốc, FDI &amp; Thuế CIT; <strong>1.200 dân (Lv.5)</strong> mở Showbiz &amp; 5 Vùng Đô Thị + Giao Thương Liên Vùng.
            </p>
          </div>

          <div className="rounded-xl bg-[#142334] p-4 border border-slate-700/80 space-y-2">
            <h3 className="text-sm font-bold text-cyan-300">
              2. Di Cư Tự Nhiên &amp; Phân Tầng Bất Động Sản
            </h3>
            <p className="text-slate-300">
              • <strong>Tách biệt Vỏ &amp; Lõi (0 / MaxCapacity):</strong> Khi vừa xây xong nhà ở hoặc bệnh viện, số người là <strong>0 / Sức chứa tối đa</strong> (Nhà Ống Phố Cổ: 0/15 người, Chung Cư Mini: 0/120 người, CC Cao Cấp: 0/200 người).
            </p>
            <p className="text-slate-300">
              • <strong>Hệ thống Di cư:</strong> Mỗi ngày trong game, người dân sẽ di cư từ từ từng nhóm vào các khu dân cư còn chỗ trống khi có đường nối và điện nước.
            </p>
            <p className="text-slate-300">
              • <strong>Phân tầng Bất động sản:</strong> Lao động phổ thông chỉ ở Nhà ống/Chung cư mini. <strong>Chung Cư Cao Cấp</strong> yêu cầu <strong>Phân tầng Thu nhập Cao</strong>, chỉ có Lao động trung cấp và Có bằng cấp sinh sống!
            </p>
          </div>

          <div className="rounded-xl bg-[#142334] p-4 border border-slate-700/80 space-y-2">
            <h3 className="text-sm font-bold text-emerald-300">
              3. Liên Kết Việc Làm &amp; Bảng Điều Khiển CIT Theo Tháng
            </h3>
            <p className="text-slate-300">
              • <strong>Vòng lặp Cung – Cầu Nhân sự:</strong> Các công trình cần <strong>20 – 50 nhân sự</strong> theo đúng trình độ học vấn (Bệnh viện &amp; Trường học cần 35 người gồm 20 Bác sĩ/Giảng viên có bằng cấp; Chợ cần 30 người chủ yếu phổ thông).
            </p>
            <p className="text-slate-300">
              • <strong>Thanh thông tin công trình 3 cột:</strong> Click Chuột Phải vào công trình để xem đồng thời Nhân sự, Thuế CIT theo tháng và Giải tỏa trên cùng một thanh ngang không cần cuộn.
            </p>
          </div>

          <div className="rounded-xl bg-[#142334] p-4 border border-slate-700/80 space-y-2">
            <h3 className="text-sm font-bold text-rose-300">
              4. Khủng Hoảng 3 Tháng (CrU01) &amp; Quỹ Đất Công [F4]
            </h3>
            <p className="text-slate-300">
              • <strong>Giải trừ Khủng hoảng Tức thì:</strong> Nếu <strong>Hạnh phúc &lt; 30%</strong>, <strong>An sinh &lt; 20%</strong>, hoặc <strong>Ngân sách âm 2 tháng</strong>, thành phố bước vào Khủng hoảng (mỗi tháng PCI -5, Di cư +10%). Khi đạt ngưỡng phục hồi (An sinh &amp; Hạnh phúc ≥ 45%, phủ cống ≥ 80% hoặc dòng tiền dương), khủng hoảng được xóa <strong>ngay lập tức</strong>.
            </p>
            <p className="text-slate-300">
              • <strong>4 Tùy chọn Quỹ Đất Công [F4 · 3] &amp; Tín hiệu Ghost:</strong> (1) Khoanh đất giữ giá cọc 100%, (2) Nhả đất hoàn cọc 85%, (3) Cầm cố vay 70% giá đất, (4) <strong>Đấu giá Đất Đỏ</strong> thu 100% giá đất sinh công trình tư nhân tự phát. Khi đặt công trình, đèn tín hiệu hiển thị <strong>Xanh</strong> (Tối ưu), <strong>Vàng</strong> (Cảnh báo ngập/ô nhiễm/thiếu nhân sự) hoặc <strong>Đỏ</strong> (Bị chặn).
            </p>
          </div>
        </div>

        {/* Bảng Hệ thống Phím Tắt Chuẩn Hóa (Zero-Collision Hotkeys) */}
        <div
          data-testid="howtoplay-hotkeys-card"
          className="mt-4 rounded-xl bg-[#111f2e] border border-cyan-500/40 p-4 text-xs space-y-2"
        >
          <div className="font-extrabold text-cyan-300 uppercase tracking-wider text-[11px]">
            5. Hệ Thống Phím Tắt Chuẩn Hóa (Zero-Collision · Không Trùng W/A/S/D)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-200 font-mono">
            <div>
              • <strong className="text-amber-300">F1–F4:</strong> Chuyển 4 Tab công trình (Đường · Phân lô · Hạ tầng · Đặc biệt)
            </div>
            <div>
              • <strong className="text-amber-300">Phím số 1–9, 0:</strong> Chọn nhanh công trình theo thứ tự trong Tab đang mở
            </div>
            <div>
              • <strong className="text-emerald-300">W/A/S/D · ↑↓←→:</strong> Di chuyển Camera
            </div>
            <div>
              • <strong className="text-emerald-300">T / G / C / B:</strong> Thuế [T] · Giao thông [G] · Cố vấn [C] · Báo cáo [B]
            </div>
            <div>
              • <strong className="text-sky-300">K / L / E / Q:</strong> Ngân hàng [K] · Giá đất [L] · Vùng [E] · Nhiệm vụ [Q]
            </div>
            <div>
              • <strong className="text-sky-300">V / J / H / Space·P / R / Esc:</strong> Cống [V] · Concert [J] · Ẩn HUD [H] · Pause [Space/P] · Đóng/Thả [Esc]
            </div>
          </div>
        </div>

        {/* Hidden Dev Mode Panel — revealed after 5 clicks on subtle version footer or when already active */}
        {showDevPanel && (
          <section
            data-testid="devmode-panel"
            aria-label="Bảng tùy chỉnh Dev Mode"
            className="mt-4 rounded-xl bg-[#161c2c] border border-amber-400/60 p-4 text-xs space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 pb-2.5">
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  Dev Mode · Tùy Chỉnh Nhanh
                </div>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Ngân sách hiện tại:{' '}
                  <strong className="font-mono text-emerald-300">
                    {gameState ? formatVnd(gameState.treasury, true) : '—'}
                  </strong>
                  {' · '}Cấp đô thị:{' '}
                  <strong className="font-mono text-amber-200">Lv.{currentLevel}</strong>
                  {' · '}An sinh:{' '}
                  <strong className="font-mono text-cyan-200">
                    {gameState ? `${Math.round(gameState.metrics.socialStability)}%` : '—'}
                  </strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {devEnabled && onDevUpdateConfig && (
                  <button
                    type="button"
                    data-testid="devmode-disable-btn"
                    onClick={() =>
                      onDevUpdateConfig({
                        enabled: false,
                        forceFullWelfare: false,
                        forceFullUtilities: false,
                        pinnedCityLevel: null,
                      })
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-900 border border-rose-500/60 text-rose-200 font-bold text-[11px] cursor-pointer"
                  >
                    Tắt Dev Mode
                  </button>
                )}
                {!devEnabled && (
                  <button
                    type="button"
                    onClick={() => setDevPanelUnlocked(false)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-300 font-semibold text-[11px] cursor-pointer"
                  >
                    Ẩn
                  </button>
                )}
              </div>
            </div>

            {/* One-click Full Boost */}
            <button
              type="button"
              data-testid="devmode-full-boost-btn"
              onClick={() => onDevFullBoost?.()}
              className="w-full py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs tracking-wide cursor-pointer transition-colors"
            >
              Kích Hoạt Toàn Bộ: Lên Level 5 · +5.000 Tỷ · 100% An Sinh &amp; Điện/Nước
            </button>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* City Level Selector */}
              <div className="rounded-lg bg-[#0f1724] border border-slate-700/80 p-3 space-y-2">
                <div className="text-[11px] font-bold text-slate-200">
                  Cấp Độ Đô Thị (City Level)
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {([1, 2, 3, 4, 5] as CityLevel[]).map((lvl) => {
                    const active = currentLevel === lvl;
                    const specTitle = CITY_LEVEL_SPECS[lvl]?.title ?? `Level ${lvl}`;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        data-testid={`devmode-level-${lvl}-btn`}
                        aria-pressed={active}
                        title={specTitle}
                        onClick={() => onDevSetCityLevel?.(lvl)}
                        className={`py-1.5 rounded-md font-mono font-extrabold text-xs border cursor-pointer transition-colors ${
                          active
                            ? 'bg-amber-400 text-slate-950 border-amber-300'
                            : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-600'
                        }`}
                      >
                        Lv.{lvl}
                      </button>
                    );
                  })}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {CITY_LEVEL_SPECS[currentLevel]?.title ?? ''}
                </div>
              </div>

              {/* Treasury Boost */}
              <div className="rounded-lg bg-[#0f1724] border border-slate-700/80 p-3 space-y-2">
                <div className="text-[11px] font-bold text-slate-200">
                  Bơm Ngân Sách (Tỷ VNĐ)
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="devmode-add-5000b-btn"
                    onClick={() => onDevAddTreasury?.(5000)}
                    className="flex-1 py-1.5 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px] cursor-pointer transition-colors"
                  >
                    +5.000 Tỷ
                  </button>
                  <button
                    type="button"
                    data-testid="devmode-add-500b-btn"
                    onClick={() => onDevAddTreasury?.(500)}
                    className="py-1.5 px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-emerald-300 font-bold text-[11px] cursor-pointer transition-colors"
                  >
                    +500 Tỷ
                  </button>
                </div>
                <form onSubmit={handleCustomCashSubmit} className="flex items-center gap-1.5">
                  <input
                    type="number"
                    aria-label="Số tiền tùy chỉnh (Tỷ VNĐ)"
                    value={customCashInput}
                    onChange={(e) => setCustomCashInput(e.target.value)}
                    step="100"
                    className="w-full min-w-0 px-2 py-1 rounded-md bg-slate-900 border border-slate-600 text-slate-100 font-mono text-[11px] focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="shrink-0 px-2.5 py-1 rounded-md bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold text-[11px] cursor-pointer"
                  >
                    Cộng
                  </button>
                </form>
              </div>
            </div>

            {/* 100% Welfare & Utilities toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="devmode-toggle-welfare"
                aria-pressed={devWelfare}
                onClick={() =>
                  onDevUpdateConfig?.({
                    enabled: true,
                    forceFullWelfare: !devWelfare,
                  })
                }
                className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                  devWelfare
                    ? 'bg-teal-900/60 border-teal-400 text-teal-100'
                    : 'bg-[#0f1724] hover:bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <span className="font-bold text-[11px]">
                  100% An Sinh &amp; Hạnh Phúc
                </span>
                <span
                  className={`font-mono font-extrabold text-[10px] px-1.5 py-0.5 rounded ${
                    devWelfare ? 'bg-teal-400 text-slate-950' : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {devWelfare ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              <button
                type="button"
                data-testid="devmode-toggle-utilities"
                aria-pressed={devUtilities}
                onClick={() =>
                  onDevUpdateConfig?.({
                    enabled: true,
                    forceFullUtilities: !devUtilities,
                  })
                }
                className={`flex items-center justify-between px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                  devUtilities
                    ? 'bg-emerald-900/60 border-emerald-400 text-emerald-100'
                    : 'bg-[#0f1724] hover:bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <span className="font-bold text-[11px]">
                  100% Điện &amp; Nước Toàn Bản Đồ
                </span>
                <span
                  className={`font-mono font-extrabold text-[10px] px-1.5 py-0.5 rounded ${
                    devUtilities
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-700 text-slate-300'
                  }`}
                >
                  {devUtilities ? 'BẬT' : 'TẮT'}
                </span>
              </button>
            </div>
          </section>
        )}

        {/* Subtle footer version button — click 5 times to unlock hidden Dev Mode */}
        <div className="mt-4 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px] text-slate-500">
          <span>Thịnh Vượng · Mô Phỏng Quản Trị Đô Thị Việt Nam</span>
          <button
            type="button"
            data-testid="devmode-secret-trigger"
            aria-label="Phiên bản 2026.12"
            onClick={handleSecretTriggerClick}
            className="font-mono text-slate-500 hover:text-slate-400 select-none cursor-default focus:outline-none focus-visible:underline"
          >
            {secretClicks >= 3 && !showDevPanel
              ? `v2026.12 (${5 - secretClicks})`
              : 'v2026.12'}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * 4. Bản Đồ Mở Rộng 5 Vùng Đô Thị Sinh Thái (CE01/CE03) & Giao Thương Liên Vùng (CE02)
 */
const BIOME_LIST: RegionBiome[] = [
  'river_delta',
  'archipelago',
  'lowland_valley',
  'rocky_highland',
];

const BIOME_ICONS: Record<RegionBiome, string> = {
  river_delta: '🌊',
  archipelago: '🏝️',
  lowland_valley: '🌾',
  rocky_highland: '⛰️',
};

const COMMODITY_LABELS: Record<TradeResourceType, string> = {
  power_water: '⚡ Điện & Nước (+400 hộ / +25 CT)',
  agri: '🌾 Nông-Thủy Sản (+10% chuỗi cung)',
  industry: '🏭 Vật Tư Công Nghiệp (+12% chuỗi cung)',
  labor: '🚆 Điều Phối Nhân Lực (Ga Tàu Lv.5)',
};

export const RegionMap9x9Modal: React.FC<{
  open: boolean;
  gameState: CityGameState;
  onSelectRegion: (rx: number, rz: number, biome?: RegionBiome) => void;
  onAddTradeRoute?: (
    fromRegionKey: string,
    toRegionKey: string,
    commodity: TradeResourceType,
    laborTier?: keyof LaborTierCounts
  ) => void;
  onToggleTradeRoute?: (routeId: string) => void;
  onRemoveTradeRoute?: (routeId: string) => void;
  onClose: () => void;
}> = ({
  open,
  gameState,
  onSelectRegion,
  onAddTradeRoute,
  onToggleTradeRoute,
  onRemoveTradeRoute,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'regions' | 'trade'>('regions');
  const [selectedBiomeBySlot, setSelectedBiomeBySlot] = useState<
    Record<string, RegionBiome>
  >({});
  const unlockedKeys = gameState.unlockedRegions;
  const [fromKey, setFromKey] = useState<string>(unlockedKeys[0] ?? '4,4');
  const [toKey, setToKey] = useState<string>(
    unlockedKeys[1] ?? unlockedKeys[0] ?? '5,4'
  );
  const [commodity, setCommodity] = useState<TradeResourceType>('power_water');
  const [laborTier, setLaborTier] = useState<keyof LaborTierCounts>('skilled');

  if (!open) return null;

  const popReady = gameState.metrics.population >= EXPANSION_POP_TARGET;
  const cashReady = gameState.treasury >= EXPANSION_TREASURY_TARGET;
  const underCap = unlockedKeys.length < MAX_REGIONS;
  const canUnlockNew = popReady && cashReady && underCap;

  const activeKey = `${gameState.activeRegion.rx},${gameState.activeRegion.rz}`;
  const tradeGridMap = getRegionTradeGridMap(gameState);
  const fullTradeSummary = calculateRegionalTradeSummary(
    tradeGridMap,
    gameState.unlockedRegions,
    gameState.tradeRoutes ?? [],
    gameState.policies,
    gameState.season,
    gameState.activeConcertMonths,
    gameState.treasury,
    gameState.crisisMonthsElapsed,
    gameState.difficulty
  );
  const activeBonus = fullTradeSummary.perRegionBonuses[activeKey] ?? {
    importedPowerPop: 0,
    importedPowerBuildings: 0,
    supplyChainBonus: 0,
    foodBonusPop: 0,
    exportRevenueBillion: 0,
    transportFeeBillion: 0,
  };

  const effectiveFrom = unlockedKeys.includes(fromKey)
    ? fromKey
    : unlockedKeys[0] ?? '4,4';
  const effectiveTo =
    unlockedKeys.includes(toKey) && toKey !== effectiveFrom
      ? toKey
      : unlockedKeys.find((k) => k !== effectiveFrom) ?? effectiveFrom;

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="region-expansion-modal"
      aria-label="Bản đồ 5 Vùng Đô thị 3D và Giao thương Liên vùng"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[1060] flex items-center justify-center bg-[#060c13]/85 p-3 sm:p-4 pointer-events-auto"
    >
      <div className="w-full max-w-5xl max-h-[88vh] overflow-y-auto info-panel-scroll custom-scrollbar rounded-2xl border border-amber-400/50 bg-[#0e1925] p-4 sm:p-5 text-slate-100 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-3 mb-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Quy Hoạch 5 Vùng Đô Thị Độc Lập ({unlockedKeys.length}/{MAX_REGIONS} Vùng)
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              Bản Đồ 3D 5 Vùng Đô Thị &amp; Giao Thương Liên Vùng
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="region-tab-map"
              onClick={() => setActiveTab('regions')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                activeTab === 'regions'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              🗺 Bản Đồ 3D 5 Vùng
            </button>
            <button
              type="button"
              data-testid="region-tab-trade"
              onClick={() => setActiveTab('trade')}
              className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                activeTab === 'trade'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              🚢 Giao Thương Liên Vùng ({(gameState.tradeRoutes ?? []).length})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-600 cursor-pointer"
            >
              Đóng [Esc]
            </button>
          </div>
        </div>

        {activeTab === 'regions' ? (
          <>
            {/* Điều kiện mở khóa vùng mới */}
            <div className="mb-3 rounded-xl bg-[#142334] p-3 border border-slate-700/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-amber-300">
                  Điều kiện mở rộng vùng mới (tối đa {MAX_REGIONS} vùng):
                </span>{' '}
                Đạt dân số{' '}
                <strong className="text-white">
                  &ge; {EXPANSION_POP_TARGET.toLocaleString('vi-VN')} người
                </strong>{' '}
                và ngân sách{' '}
                <strong className="text-white">
                  &ge; {EXPANSION_TREASURY_TARGET} Tỷ VNĐ
                </strong>
                .
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums">
                <span
                  className={
                    popReady ? 'text-emerald-300 font-bold' : 'text-rose-300'
                  }
                >
                  Dân số: {gameState.metrics.population.toLocaleString('vi-VN')} /{' '}
                  {EXPANSION_POP_TARGET.toLocaleString('vi-VN')}
                </span>
                <span>·</span>
                <span
                  className={
                    cashReady ? 'text-emerald-300 font-bold' : 'text-rose-300'
                  }
                >
                  Ngân sách: {formatVnd(gameState.treasury)} /{' '}
                  {EXPANSION_TREASURY_TARGET} Tỷ
                </span>
              </div>
            </div>

            <RegionSelector3D
              gameState={gameState}
              selectedBiomeBySlot={selectedBiomeBySlot}
              canUnlockNew={canUnlockNew}
              underCap={underCap}
              onSelectRegion={onSelectRegion}
              onChangeSlotBiome={(slotKey, biome) =>
                setSelectedBiomeBySlot((prev) => ({
                  ...prev,
                  [slotKey]: biome,
                }))
              }
            />
          </>
        ) : (
          /* CE02 + MUP01-TRADE: Tab Giao Thương Liên Vùng */
          <div data-testid="region-trade-panel" className="space-y-3">
            <div className="sticky top-0 z-10 bg-[#0e1925] pb-2 pt-0.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl bg-[#122436] border border-cyan-500/40 p-2.5">
                <div className="text-[10px] font-bold uppercase text-cyan-300">
                  Điện/Nước Nhập Ròng
                </div>
                <div className="font-mono font-extrabold text-sm text-white mt-0.5">
                  +{activeBonus.importedPowerPop ?? 0} hộ · +
                  {activeBonus.importedPowerBuildings ?? 0} CT
                </div>
              </div>
              <div className="rounded-xl bg-[#122436] border border-emerald-500/40 p-2.5">
                <div className="text-[10px] font-bold uppercase text-emerald-300">
                  Chuỗi Cung Nhập Vùng
                </div>
                <div className="font-mono font-extrabold text-sm text-emerald-200 mt-0.5">
                  +{Math.round(activeBonus.supplyChainBonus ?? 0)}% hiệu suất
                </div>
              </div>
              <div className="rounded-xl bg-[#122436] border border-amber-500/40 p-2.5">
                <div className="text-[10px] font-bold uppercase text-amber-300">
                  Doanh Thu Xuất Khẩu
                </div>
                <div className="font-mono font-extrabold text-sm text-amber-200 mt-0.5">
                  +{formatVnd(fullTradeSummary.totalTradeExportRevenue, true)}/th
                </div>
              </div>
              <div className="rounded-xl bg-[#122436] border border-rose-500/40 p-2.5">
                <div className="text-[10px] font-bold uppercase text-rose-300">
                  Chi Phí Nhập Khẩu
                </div>
                <div className="font-mono font-extrabold text-sm text-rose-300 mt-0.5">
                  -{formatVnd(fullTradeSummary.totalTradeImportFee, true)}/th
                </div>
              </div>
            </div>

            {/* MUP01-TRADE: Ma trận Thặng dư & Thiếu hụt các vùng đã mở khóa */}
            <div
              data-testid="trade-surplus-matrix"
              className="rounded-xl bg-[#09131d] border border-slate-700/80 overflow-x-auto"
            >
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#122234] text-[10px] uppercase tracking-wider text-slate-300">
                    <th className="py-2 px-2.5">Vùng</th>
                    <th className="py-2 px-2.5">Điện/Nước</th>
                    <th className="py-2 px-2.5">Nông-Thủy</th>
                    <th className="py-2 px-2.5">Công Nghiệp</th>
                    <th className="py-2 px-2.5">Nhân Lực (PT/TC/BC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {unlockedKeys.map((k) => {
                    const [rx, rz] = k.split(',').map(Number);
                    const regGrid = tradeGridMap[k];
                    const regState = gameState.regions?.[k];
                    const regPolicies = regState?.policies ?? gameState.policies;
                    const regMetrics =
                      k === activeKey
                        ? gameState.metrics
                        : regState?.metrics ??
                          (regGrid
                            ? calculateMacroEconomy(
                                regGrid,
                                regPolicies,
                                gameState.season,
                                0,
                                gameState.treasury,
                                0,
                                gameState.difficulty
                              )
                            : null);
                    const powerSurplus = regMetrics
                      ? (regMetrics.utilityCapacityPop ?? 0) -
                        Math.ceil((regMetrics.utilityDemandPop ?? 0) * 1.15)
                      : 0;
                    const foodSurplus = regMetrics
                      ? (regMetrics.foodCapacityPop ?? 0) -
                        Math.ceil(regMetrics.population * 1.1)
                      : 0;
                    const hasTrainStation = Boolean(
                      regGrid?.some((row) =>
                        row.some(
                          (t) =>
                            t.type === 'infra_train_station' &&
                            t.constructionRemainingDays === 0 &&
                            !t.isFlooded
                        )
                      )
                    );
                    const laborBal = regGrid
                      ? getRegionLaborBalance(regGrid, regPolicies)
                      : null;
                    const hasIndustry = Boolean(
                      regGrid?.some((row) =>
                        row.some(
                          (t) =>
                            (t.type === 'ind_food' ||
                              t.type === 'ind_factory' ||
                              t.type === 'ind_fdi') &&
                            t.constructionRemainingDays === 0 &&
                            !t.isFlooded
                        )
                      )
                    );

                    return (
                      <tr key={k} className="hover:bg-slate-800/40">
                        <td className="py-1.5 px-2.5 font-sans font-bold text-white whitespace-nowrap">
                          Vùng {getRegionIdFromKey(k)}: {getRegionName(rx, rz)}
                        </td>
                        <td
                          className={`py-1.5 px-2.5 whitespace-nowrap ${
                            powerSurplus >= 50
                              ? 'text-emerald-300'
                              : powerSurplus < 0
                              ? 'text-rose-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {powerSurplus >= 0 ? `+${powerSurplus} hộ` : `${powerSurplus} hộ`}
                        </td>
                        <td
                          className={`py-1.5 px-2.5 whitespace-nowrap ${
                            foodSurplus >= 60
                              ? 'text-emerald-300'
                              : foodSurplus < 0
                              ? 'text-rose-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {foodSurplus >= 0 ? `+${foodSurplus} suất` : `${foodSurplus} suất`}
                        </td>
                        <td className="py-1.5 px-2.5 font-sans whitespace-nowrap">
                          {hasIndustry ? (
                            <span className="text-emerald-300 font-bold">Sẵn sàng xuất</span>
                          ) : (
                            <span className="text-slate-400">Chưa có SX</span>
                          )}
                        </td>
                        <td className="py-1.5 px-2.5 whitespace-nowrap">
                          {laborBal ? (
                            <span className="text-cyan-300">
                              +{laborBal.surplus.unskilled}/+{laborBal.surplus.skilled}/+
                              {laborBal.surplus.educated}
                              {hasTrainStation ? ' · 🚆 Ga Tàu' : ''}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {unlockedKeys.length < 2 ? (
              <div className="rounded-xl bg-[#142334] border border-amber-500/40 p-4 text-xs text-amber-200">
                Cần mở khóa ít nhất <strong>2 vùng đô thị</strong> để thiết lập tuyến Giao Thương Liên Vùng (Điện/Nước, Nông-Thủy sản, Vật tư Công nghiệp, Nhân lực Ga Tàu Lv.5).
              </div>
            ) : (
              <div className="rounded-xl bg-[#142334] border border-slate-700/80 p-3 space-y-2.5">
                <div className="text-xs font-extrabold text-cyan-300 uppercase tracking-wider">
                  Thiết Lập Tuyến Giao Thương Mới (Chỉ giao thương khi vùng xuất còn thặng dư thực)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      Vùng Xuất Khẩu
                    </label>
                    <select
                      aria-label="Vùng xuất khẩu"
                      value={effectiveFrom}
                      onChange={(e) => setFromKey(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white"
                    >
                      {unlockedKeys.map((k) => {
                        const [rx, rz] = k.split(',').map(Number);
                        return (
                          <option key={k} value={k}>
                            {getRegionName(rx, rz)} ({rx + 1},{rz + 1})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      Vùng Nhập Khẩu
                    </label>
                    <select
                      aria-label="Vùng nhập khẩu"
                      value={effectiveTo}
                      onChange={(e) => setToKey(e.target.value)}
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white"
                    >
                      {unlockedKeys
                        .filter((k) => k !== effectiveFrom)
                        .map((k) => {
                          const [rx, rz] = k.split(',').map(Number);
                          return (
                            <option key={k} value={k}>
                              {getRegionName(rx, rz)} ({rx + 1},{rz + 1})
                            </option>
                          );
                        })}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      Mặt Hàng Giao Thương
                    </label>
                    <select
                      aria-label="Mặt hàng giao thương"
                      value={commodity}
                      onChange={(e) =>
                        setCommodity(e.target.value as TradeResourceType)
                      }
                      className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white"
                    >
                      <option value="power_water">⚡ Điện &amp; Nước</option>
                      <option value="agri">🌾 Nông-Thủy Sản</option>
                      <option value="industry">🏭 Vật Tư Công Nghiệp</option>
                      <option value="labor">🚆 Nhân Lực (Ga Tàu Lv.5)</option>
                    </select>
                  </div>
                  {commodity === 'labor' ? (
                    <div>
                      <label className="text-[10px] text-slate-400 block mb-1">
                        Bậc Nhân Lực
                      </label>
                      <select
                        aria-label="Bậc nhân lực điều phối"
                        data-testid="trade-labor-tier-select"
                        value={laborTier}
                        onChange={(e) =>
                          setLaborTier(e.target.value as keyof LaborTierCounts)
                        }
                        className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2 py-1.5 text-xs text-white"
                      >
                        <option value="unskilled">Phổ thông</option>
                        <option value="skilled">Trung cấp</option>
                        <option value="educated">Bằng cấp</option>
                      </select>
                    </div>
                  ) : (
                    <div className="hidden sm:block" />
                  )}
                  <div className="flex items-end">
                    <button
                      type="button"
                      data-testid="create-trade-route-btn"
                      onClick={() =>
                        onAddTradeRoute?.(
                          effectiveFrom,
                          effectiveTo,
                          commodity,
                          commodity === 'labor' ? laborTier : undefined
                        )
                      }
                      className="w-full py-1.5 px-3 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs cursor-pointer shadow"
                    >
                      + Thiết Lập Tuyến
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5 max-h-[34vh] overflow-y-auto custom-scrollbar">
              {(gameState.tradeRoutes ?? []).length === 0 ? (
                <div className="rounded-xl bg-[#09121b] border border-slate-800 p-4 text-center text-xs text-slate-400">
                  Chưa có tuyến giao thương liên vùng nào được thiết lập.
                </div>
              ) : (
                (gameState.tradeRoutes ?? []).map((route) => {
                  const [frx, frz] = route.fromRegionKey.split(',').map(Number);
                  const [trx, trz] = route.toRegionKey.split(',').map(Number);
                  const routeStatus = fullTradeSummary.routeStatuses[route.id];
                  return (
                    <div
                      key={route.id}
                      data-testid={`trade-route-row-${route.id}`}
                      className="rounded-xl bg-[#09121b] border border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-white flex flex-wrap items-center gap-1.5">
                          <span className="text-amber-300">
                            {getRegionName(frx, frz)}
                          </span>
                          <span className="text-slate-400">→</span>
                          <span className="text-cyan-300">
                            {getRegionName(trx, trz)}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              route.active && routeStatus?.isFlowing
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : route.active
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {!route.active
                              ? 'Tạm ngưng'
                              : routeStatus?.isFlowing
                              ? 'Đang lưu thông'
                              : 'Chờ thặng dư'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {COMMODITY_LABELS[route.resourceType]} ·{' '}
                          {routeStatus
                            ? `${routeStatus.reason} (Cước ${formatVnd(routeStatus.transportFeeBillion, true)}/tháng)`
                            : 'Đang chờ đồng bộ'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onToggleTradeRoute && (
                          <button
                            type="button"
                            onClick={() => onToggleTradeRoute(route.id)}
                            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-200 cursor-pointer"
                          >
                            {route.active ? 'Tạm ngưng' : 'Kích hoạt'}
                          </button>
                        )}
                        {onRemoveTradeRoute && (
                          <button
                            type="button"
                            onClick={() => onRemoveTradeRoute(route.id)}
                            className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/50 text-[10px] font-bold text-rose-200 cursor-pointer"
                          >
                            Hủy tuyến
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/**
 * 5. Báo Cáo Quyết Toán Tài Chính Cuối Tháng (End-of-Month Settlement Pop-up) & Hệ Thống Sổ Cái (GlobalLedger)
 * Hiển thị tự động vào Ngày 30 hàng tháng (hoặc khi người chơi bấm icon Sổ Cái [L] trên thanh HUD):
 * - Thuế Doanh Nghiệp (CIT): Sản lượng thực tế × Thuế suất từng doanh nghiệp/chợ
 * - Thuế Người Dân (PIT): Quét nhân khẩu & phân tầng lao động tại các khu dân cư (Nhà ống, Chung cư)
 * - Phí Duy Trì (Upkeep): Đường bộ, cống ngầm, công trình công cộng & an sinh
 * - Sổ Cái Chi Tiết Từng Thực Thể (InstanceID, CustomName, revenue, taxPIT, taxCIT, maintenanceCost, netIncome)
 * - Lịch Sử Dòng Tiền Toàn Cục (GlobalLedger)
 */
export const MonthlySettlementModal: React.FC<{
  open: boolean;
  gameState: CityGameState;
  onClose: () => void;
}> = ({ open, gameState, onClose }) => {
  const [activeTab, setActiveTab] = useState<'entities' | 'history'>('entities');

  if (!open) return null;

  // Nếu đã có báo cáo chốt cuối tháng (Ngày 30) thì hiển thị báo cáo đó; nếu mở xem trước trong tháng thì tính toán trực tiếp từ thực thể trên bản đồ
  const report: LedgerEntry =
    gameState.latestSettlementReport ??
    runEndOfMonthSettlement(
      gameState.grid,
      gameState.policies,
      gameState.metrics,
      gameState.month,
      gameState.year,
      gameState.season,
      gameState.treasury,
      0,
      gameState.activeConcertMonths,
      gameState.difficulty
    );

  const ledgerHistory = [...(gameState.globalLedger ?? [])].reverse();

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="monthly-settlement-modal"
      aria-label="Báo cáo quyết toán tài chính cuối tháng và Sổ cái GlobalLedger"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[1050] flex items-center justify-center bg-[#060c13]/85 p-3 sm:p-4 pointer-events-auto"
    >
      <div className="w-full max-w-4xl max-h-[82vh] overflow-y-auto info-panel-scroll custom-scrollbar rounded-2xl border border-amber-400/60 bg-[#0d1824]/98 p-4 sm:p-5 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-700/80 pb-3 mb-3.5">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
              Hệ Thống Sổ Cái (GlobalLedger) · Chu Kỳ Quyết Toán Ngày 30
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              Báo Cáo Quyết Toán Tài Chính Kỳ T{report.month}/{report.year}
            </h2>
          </div>

          <button
            type="button"
            data-testid="close-settlement-modal-btn"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs cursor-pointer"
          >
            Đóng Báo Cáo [Esc]
          </button>
        </div>

        {/* 4 Hạng mục Quyết toán Chính (CIT, PIT, Upkeep, Net Income) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-4">
          <div
            data-testid="settlement-cit-card"
            className="rounded-xl bg-[#122436] border border-emerald-500/40 p-3"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              1. Thuế Doanh Nghiệp (CIT)
            </div>
            <div
              data-testid="settlement-total-cit"
              className="mt-1 font-mono tabular-nums text-base sm:text-lg font-extrabold text-emerald-300"
            >
              +{formatVnd(report.totalTaxCIT, true)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-300">
              Sản lượng gộp: {formatVnd(report.totalRevenue, true)}
            </div>
            <div
              data-testid="settlement-total-property-tax"
              className="mt-0.5 text-[10px] text-emerald-200"
            >
              + Thuế BĐS:{' '}
              <strong className="font-mono tabular-nums">
                +{formatVnd(report.monthlyPropertyTax ?? 0, true)}
              </strong>
              {(report.totalSpontaneousSurchargeTax ?? 0) > 0 && (
                <span
                  data-testid="settlement-total-spontaneous-surcharge"
                  className="ml-1.5 text-amber-300"
                >
                  · +Phụ thu Tự phát:{' '}
                  <strong className="font-mono tabular-nums">
                    +{formatVnd(report.totalSpontaneousSurchargeTax ?? 0, true)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          <div
            data-testid="settlement-pit-card"
            className="rounded-xl bg-[#122436] border border-cyan-500/40 p-3"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              2. Thuế Người Dân (PIT)
            </div>
            <div
              data-testid="settlement-total-pit"
              className="mt-1 font-mono tabular-nums text-base sm:text-lg font-extrabold text-cyan-300"
            >
              +{formatVnd(report.totalTaxPIT, true)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-300">
              Nhân khẩu: {gameState.metrics.population.toLocaleString('vi-VN')} dân ·{' '}
              <span
                data-testid="settlement-tax-efficiency-status"
                className={
                  gameState.metrics.hasActivePublicAdmin
                    ? 'text-emerald-300 font-bold'
                    : 'text-amber-300 font-bold'
                }
              >
                {gameState.metrics.hasActivePublicAdmin
                  ? 'Hiệu lực thu thuế: 100% (Chống thất thoát)'
                  : 'Thất thoát hành chính 12% (Chưa có UBND đủ nhân sự)'}
              </span>
              {report.fdiBonus > 0 && (
                <>
                  {' · '}FDI:{' '}
                  <span
                    data-testid="settlement-total-fdi-bonus"
                    className="text-emerald-300 font-bold"
                  >
                    +{formatVnd(report.fdiBonus, true)}
                  </span>
                </>
              )}
            </div>
          </div>

          <div
            data-testid="settlement-upkeep-card"
            className="rounded-xl bg-[#122436] border border-rose-500/40 p-3"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
              3. Phí Duy Trì (Upkeep)
            </div>
            <div
              data-testid="settlement-total-upkeep"
              className="mt-1 font-mono tabular-nums text-base sm:text-lg font-extrabold text-rose-300"
            >
              -{formatVnd(report.totalMaintenanceCost + report.welfareAndFloodCost, true)}
            </div>
            <div
              data-testid="settlement-upkeep-breakdown"
              className="mt-0.5 text-[10px] text-slate-300"
            >
              Vận hành công trình: -{formatVnd(report.buildingMaintenanceCost ?? 0)} · Đường/Cống ({report.roadAndDrainageTileCount} ô): -{formatVnd(report.infraMaintenanceCost ?? 0)} · An sinh: -{formatVnd(report.welfareAndFloodCost)}
            </div>
          </div>

          <div
            data-testid="settlement-net-card"
            className="rounded-xl bg-[#122436] border border-amber-400/50 p-3"
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
              4. Cân Đối Ròng Tháng
            </div>
            <div
              data-testid="settlement-net-income"
              className={`mt-1 font-mono tabular-nums text-base sm:text-lg font-extrabold ${
                report.netIncome >= 0 ? 'text-amber-300' : 'text-rose-400'
              }`}
            >
              {report.netIncome >= 0 ? '+' : ''}
              {formatVnd(report.netIncome, true)}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-300">
              = CIT + PIT + BĐS + Phụ thu + FDI − Upkeep
            </div>
            <div className="text-[10px] text-slate-300">
              Quỹ kho bạc: <strong className="text-white">{formatVnd(report.treasuryAfter, true)}</strong>
            </div>
          </div>
        </div>

        {/* Chuyển đổi giữa Chi tiết từng Thực thể (Entity Breakdown) và Sổ cái Lịch sử (GlobalLedger) */}
        <div className="flex items-center justify-between gap-2 mb-2.5 border-b border-slate-800 pb-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('entities')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'entities'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Chi Tiết Từng Thực Thể ({report.entityBreakdown.length} công trình)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                activeTab === 'history'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Sổ Cái Lịch Sử GlobalLedger ({ledgerHistory.length} bản ghi)
            </button>
          </div>
          <div className="hidden sm:block text-[11px] text-slate-400">
            Mỗi công trình có <span className="text-amber-300 font-mono">InstanceID</span> &amp; <span className="text-amber-300">CustomName</span> riêng
          </div>
        </div>

        {activeTab === 'entities' ? (
          <div className="rounded-xl border border-slate-800 bg-[#09121b] overflow-x-auto max-h-[38vh] overflow-y-auto custom-scrollbar">
            {report.entityBreakdown.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Chưa có công trình nào được xây dựng trên bản đồ. Hãy đặt Đường hoặc Công trình để hệ thống tự động cấp <span className="text-amber-300 font-mono">InstanceID</span> &amp; <span className="text-amber-300">CustomName</span>!
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#101e2d] text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 px-2.5">InstanceID</th>
                    <th className="py-2 px-2.5">Tên Công Trình (CustomName)</th>
                    <th className="py-2 px-2.5">Quy Mô</th>
                    <th className="py-2 px-2.5 text-right">Doanh Thu</th>
                    <th className="py-2 px-2.5 text-right">Thuế CIT</th>
                    <th className="py-2 px-2.5 text-right">Thuế PIT</th>
                    <th className="py-2 px-2.5 text-right">Phí Duy Trì</th>
                    <th className="py-2 px-2.5 text-right">Thu Nhập Ròng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono text-[11px]">
                  {report.entityBreakdown.map((ent) => (
                    <tr
                      key={`${ent.instanceId}-${ent.x}-${ent.z}`}
                      data-testid="settlement-entity-row"
                      className="hover:bg-slate-800/40"
                    >
                      <td className="py-1.5 px-2.5 text-amber-300 font-bold whitespace-nowrap">
                        {ent.instanceId}
                      </td>
                      <td className="py-1.5 px-2.5 font-sans font-semibold text-slate-100 whitespace-nowrap">
                        {ent.customName}{' '}
                        {ent.isSpontaneous && (
                          <span className="ml-1 px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[9px] font-bold text-amber-300">
                            Tự phát +{SPONTANEOUS_SURCHARGE_TAX_PERCENT}%
                          </span>
                        )}{' '}
                        <span className="text-[10px] text-slate-400">
                          ({ent.x + 1},{ent.z + 1})
                        </span>
                      </td>
                      <td className="py-1.5 px-2.5 font-sans text-slate-300 whitespace-nowrap">
                        {ent.occupantsOrWorkers}
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-slate-200 whitespace-nowrap">
                        {formatVnd(ent.revenue)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-emerald-300 whitespace-nowrap">
                        +{formatVnd(ent.taxCIT)}
                        {(ent.spontaneousSurchargeTax ?? 0) > 0 && (
                          <div className="text-[9px] text-amber-300">
                            +{formatVnd(ent.spontaneousSurchargeTax ?? 0)} PT
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-cyan-300 whitespace-nowrap">
                        +{formatVnd(ent.taxPIT)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right text-rose-300 whitespace-nowrap">
                        -{formatVnd(ent.maintenanceCost)}
                      </td>
                      <td
                        className={`py-1.5 px-2.5 text-right font-bold whitespace-nowrap ${
                          ent.netIncome >= 0 ? 'text-amber-300' : 'text-rose-400'
                        }`}
                      >
                        {ent.netIncome >= 0 ? '+' : ''}
                        {formatVnd(ent.netIncome)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-[38vh] overflow-y-auto custom-scrollbar pr-1">
            {ledgerHistory.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-[#09121b] p-6 text-center text-xs text-slate-400">
                Sổ cái GlobalLedger chưa có giao dịch nào.
              </div>
            ) : (
              ledgerHistory.map((item) => (
                <div
                  key={item.id}
                  data-testid="global-ledger-entry"
                  className="rounded-lg border border-slate-800 bg-[#09121b] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-amber-300">
                        N{item.day}/T{item.month}/{item.year}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          item.entryType === 'monthly_settlement'
                            ? 'text-emerald-300'
                            : 'text-cyan-300'
                        }`}
                      >
                        {item.entryType === 'monthly_settlement'
                          ? 'Quyết Toán Cuối Tháng'
                          : 'Đầu Tư Xây Dựng'}
                      </span>
                    </div>
                    <div className="text-slate-200 font-medium mt-0.5">
                      {item.summary}
                    </div>
                  </div>
                  <div className="text-right font-mono">
                    <div
                      className={`font-bold ${
                        item.netIncome >= 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {item.netIncome >= 0 ? '+' : ''}
                      {formatVnd(item.netIncome, true)}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Số dư: {formatVnd(item.treasuryAfter, true)}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface CityAdvisorPanelProps {
  advisorBriefing: AdvisorBriefing;
  focusedBuildingId: string | null;
  onFocusBuilding: (building: AdvisorProblemBuilding) => void;
  onLocateTile?: (
    coords: { x: number; z: number },
    label: string,
    recId: string
  ) => void;
  onBatchFixCategory: (
    category: Exclude<AdvisorProblemCategory, 'all'>,
    toolId: ToolId
  ) => void;
  onExecuteAction: (rec: AdvisorRecommendation) => void;
  onClose: () => void;
  stopHudPropagation: (e: React.SyntheticEvent) => void;
}

const PROBLEM_CATEGORY_LABELS: Record<AdvisorProblemCategory, string> = {
  all: 'Tất cả',
  staff: 'Nhân sự',
  supply: 'Cung ứng',
  efficiency: 'Hiệu suất',
  flood: 'Ngập lụt',
};

export const CityAdvisorPanel: React.FC<CityAdvisorPanelProps> = ({
  advisorBriefing,
  focusedBuildingId,
  onFocusBuilding,
  onLocateTile,
  onBatchFixCategory,
  onExecuteAction,
  onClose,
  stopHudPropagation,
}) => {
  const [selectedCategory, setSelectedCategory] =
    useState<AdvisorProblemCategory>('all');

  const problemBuildings = advisorBriefing.problemBuildings ?? [];
  const countsByCategory: Record<AdvisorProblemCategory, number> = {
    all: problemBuildings.length,
    staff: problemBuildings.filter((b) => b.category === 'staff').length,
    supply: problemBuildings.filter((b) => b.category === 'supply').length,
    efficiency: problemBuildings.filter((b) => b.category === 'efficiency').length,
    flood: problemBuildings.filter((b) => b.category === 'flood').length,
  };

  const activeCategory: AdvisorProblemCategory =
    selectedCategory !== 'all' && countsByCategory[selectedCategory] === 0
      ? 'all'
      : selectedCategory;

  const filteredProblems =
    activeCategory === 'all'
      ? problemBuildings
      : problemBuildings.filter((b) => b.category === activeCategory);

  const batchCandidate =
    activeCategory !== 'all' && filteredProblems.length > 0
      ? filteredProblems.find((b) => Boolean(b.quickFixToolId)) ??
        filteredProblems[0]
      : null;

  return (
    <aside
      data-testid="hud-advisor-panel"
      onMouseMove={stopHudPropagation}
      onMouseOver={stopHudPropagation}
      onClick={stopHudPropagation}
      onPointerDown={stopHudPropagation}
      onPointerMove={stopHudPropagation}
      onPointerUp={stopHudPropagation}
      onWheel={(e) => e.stopPropagation()}
      className="hud-container pointer-events-auto ml-auto w-full max-w-[368px] max-h-[58vh] lg:max-h-[calc(100vh-148px)] overflow-y-auto custom-scrollbar rounded-xl border border-emerald-400/55 bg-[#0b1520]/95 p-2.5 text-slate-100 shadow-2xl toast-fade-in"
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-700/80">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-lg bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 flex items-center justify-center shrink-0">
            {renderMinimalistDockIcon('util_advisor')}
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 truncate">
              Trợ Lý Cố Vấn Kinh Tế · T{advisorBriefing.month}/{advisorBriefing.year}
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              Phân tích Quyết Toán &amp; Định Vị 3D
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span
            data-testid="advisor-health-grade"
            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-extrabold border ${
              advisorBriefing.healthGrade === 'Crisis' ||
              advisorBriefing.healthGrade === 'D'
                ? 'bg-rose-500/25 border-rose-400 text-rose-200'
                : advisorBriefing.healthGrade === 'C'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
            }`}
          >
            Hạng {advisorBriefing.healthGrade}
          </span>
          <button
            type="button"
            data-testid="advisor-close-btn"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] font-bold text-slate-300 cursor-pointer"
          >
            Ẩn [C]
          </button>
        </div>
      </div>

      <div className="mt-2 space-y-1.5">
        <div
          data-testid="advisor-headline"
          className="text-xs font-extrabold text-amber-200 leading-snug"
        >
          {advisorBriefing.headline}
        </div>
        <div
          data-testid="advisor-financial-summary"
          className="text-[11px] text-slate-300 leading-relaxed bg-slate-900/80 rounded-lg border border-slate-800 px-2 py-1.5"
        >
          {advisorBriefing.financialSummary}
        </div>

        {(advisorBriefing.topTaxContributor ||
          advisorBriefing.heaviestUpkeepEntity) && (
          <div className="grid grid-cols-1 gap-1 text-[10px]">
            {advisorBriefing.topTaxContributor && (
              <div className="rounded-md bg-emerald-950/40 border border-emerald-500/30 px-2 py-1 text-emerald-200 truncate">
                <span className="font-bold text-emerald-400">Đầu tàu CIT:</span>{' '}
                {advisorBriefing.topTaxContributor}
              </div>
            )}
            {advisorBriefing.heaviestUpkeepEntity && (
              <div className="rounded-md bg-rose-950/40 border border-rose-500/30 px-2 py-1 text-rose-200 truncate">
                <span className="font-bold text-rose-400">Chi phí lớn nhất:</span>{' '}
                {advisorBriefing.heaviestUpkeepEntity}
              </div>
            )}
          </div>
        )}

        {/* EA02: Danh sách Công trình Gặp Sự cố & Định vị Camera 3D */}
        {problemBuildings.length > 0 && (
          <div
            data-testid="advisor-problem-buildings-section"
            className="space-y-1.5 pt-1 border-t border-slate-800"
          >
            <div className="flex items-center justify-between gap-1">
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-amber-300">
                Công Trình Cần Xử Lý ({problemBuildings.length}) · Bấm để định vị 3D
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap gap-1">
              {(['all', 'staff', 'supply', 'efficiency', 'flood'] as const).map(
                (cat) => {
                  const count = countsByCategory[cat];
                  if (cat !== 'all' && count === 0) return null;
                  const isActive = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      data-testid={`advisor-filter-${cat}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCategory(cat);
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition ${
                        isActive
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                          : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {PROBLEM_CATEGORY_LABELS[cat]} ({count})
                    </button>
                  );
                }
              )}
            </div>

            {batchCandidate && batchCandidate.quickFixToolId && (
              <button
                type="button"
                data-testid={`advisor-batch-fix-${batchCandidate.category}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onBatchFixCategory(
                    batchCandidate.category,
                    batchCandidate.quickFixToolId!
                  );
                }}
                className="w-full py-1 px-2 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/60 text-emerald-200 text-[10px] font-extrabold cursor-pointer text-left flex items-center justify-between gap-2"
              >
                <span>
                  ⚡ Xử lý hàng loạt ({filteredProblems.length} mục):{' '}
                  {batchCandidate.quickFixLabel}
                </span>
                <span className="text-emerald-300 shrink-0">Chọn →</span>
              </button>
            )}

            <div className="space-y-1 max-h-[150px] overflow-y-auto custom-scrollbar pr-0.5">
              {filteredProblems.map((b) => {
                const isFocused = focusedBuildingId === b.instanceId;
                return (
                  <div
                    key={`${b.instanceId}-${b.x}-${b.z}`}
                    data-testid={`advisor-problem-item-${b.instanceId}`}
                    className={`rounded-lg border px-2 py-1.5 transition ${
                      isFocused
                        ? 'bg-emerald-950/45 border-emerald-400/70'
                        : 'bg-slate-900/75 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        data-testid={`advisor-focus-btn-${b.instanceId}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onFocusBuilding(b);
                        }}
                        className={`text-left text-[11px] cursor-pointer hover:text-emerald-300 transition truncate ${
                          isFocused
                            ? 'font-bold text-emerald-400 underline'
                            : 'font-semibold text-amber-200'
                        }`}
                      >
                        📍 {b.customName}
                        {b.category === 'flood' && (
                          <span className="ml-1 text-[9px] font-mono px-1 py-0.5 rounded bg-sky-500/20 text-sky-300 align-middle">
                            Định vị
                          </span>
                        )}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-[9px] font-mono text-slate-400">
                          ({b.x + 1},{b.z + 1})
                        </span>
                        <button
                          type="button"
                          data-testid={`advisor-locate-problem-${b.instanceId}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onFocusBuilding(b);
                          }}
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border cursor-pointer transition ${
                            isFocused
                              ? 'bg-emerald-400 text-slate-950 border-white'
                              : 'bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border-sky-400/60'
                          }`}
                        >
                          Định vị
                        </button>
                      </div>
                    </div>
                    <div
                      data-testid={`advisor-problem-detail-${b.instanceId}`}
                      className="text-[10px] text-slate-300 mt-0.5 leading-snug"
                    >
                      {b.issueSummary}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Chẩn đoán nhanh */}
        {(() => {
          const visibleDiagnostics = advisorBriefing.diagnostics.filter(
            (diag) => !diag.startsWith('Điều tiết nhập cư 3 tầng:')
          );
          return (
            <div className="space-y-1 pt-0.5">
              <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                Chẩn Đoán Vĩ Mô ({visibleDiagnostics.length})
              </div>
              {visibleDiagnostics.map((diag, idx) => (
                <div
                  key={idx}
                  className="text-[10px] leading-snug text-slate-200 bg-slate-900/60 rounded px-2 py-1 border-l-2 border-amber-400"
                >
                  {diag}
                </div>
              ))}
            </div>
          );
        })()}

        {/* Gợi ý hành động để người chơi quyết định */}
        <div className="space-y-1.5 pt-1">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-300">
            Đề Xuất Hành Động Cho Thị Trưởng ({advisorBriefing.recommendations.length})
          </div>
          {advisorBriefing.recommendations.map((rec) => (
            <div
              key={rec.id}
              data-testid={`advisor-rec-${rec.id}`}
              className={`rounded-lg border p-2 space-y-1 ${
                rec.priority === 'urgent'
                  ? 'bg-rose-950/35 border-rose-500/50'
                  : rec.priority === 'high'
                  ? 'bg-amber-950/25 border-amber-500/40'
                  : 'bg-slate-900/75 border-slate-700/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-extrabold text-white">
                  {rec.title}
                </span>
                <span
                  className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded uppercase shrink-0 ${
                    rec.priority === 'urgent'
                      ? 'bg-rose-500/30 text-rose-200'
                      : rec.priority === 'high'
                      ? 'bg-amber-500/30 text-amber-200'
                      : 'bg-emerald-500/25 text-emerald-200'
                  }`}
                >
                  {rec.priority === 'urgent'
                    ? 'Khẩn cấp'
                    : rec.priority === 'high'
                    ? 'Ưu tiên'
                    : 'Cơ hội'}
                </span>
              </div>
              <p className="text-[10px] text-slate-300 leading-snug">
                {rec.analysis}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                {rec.locked && rec.requiredUnlockLabel ? (
                  <span
                    data-testid={`advisor-lock-badge-${rec.id}`}
                    className="text-[9px] font-bold text-amber-300 leading-tight"
                  >
                    🔒 {rec.requiredUnlockLabel}
                  </span>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-1.5 ml-auto">
                  {rec.targetTile && (
                    <button
                      type="button"
                      data-testid={`advisor-locate-rec-${rec.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onLocateTile && rec.targetTile) {
                          onLocateTile(rec.targetTile, rec.title, rec.id);
                        } else if (rec.targetTile) {
                          onFocusBuilding({
                            instanceId: rec.id,
                            customName: rec.title,
                            tileType: 'empty_land',
                            x: rec.targetTile.x,
                            z: rec.targetTile.z,
                            category: rec.id.includes('flood') ? 'flood' : 'staff',
                            issueSummary: rec.analysis,
                            quickFixToolId: rec.toolId,
                            quickFixLabel: rec.actionLabel,
                          });
                        }
                      }}
                      className={`px-2 py-1 rounded-md font-extrabold text-[10px] border whitespace-nowrap shrink-0 cursor-pointer transition ${
                        focusedBuildingId === rec.id
                          ? 'bg-emerald-400 text-slate-950 border-white shadow'
                          : 'bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 border-sky-400/70'
                      }`}
                    >
                      📍 Định vị
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`advisor-action-${rec.id}`}
                    aria-disabled={rec.locked ? 'true' : 'false'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onExecuteAction(rec);
                    }}
                    className={`px-2 py-1 rounded-md font-extrabold text-[10px] whitespace-nowrap shrink-0 shadow ${
                      rec.locked
                        ? 'bg-slate-800 border border-amber-500/40 text-amber-300 cursor-not-allowed'
                        : rec.id === 'rec_early_flood_warning_n20'
                        ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                        : 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer'
                    }`}
                  >
                    {rec.locked ? `🔒 ${rec.actionLabel}` : rec.actionLabel}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};

