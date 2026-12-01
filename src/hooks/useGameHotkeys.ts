import { useEffect } from 'react';
import { soundEngine } from '../game/audio';
import { keyboardInput } from '../game/keyboardInput';
import {
  getPolicyUnlockRequirementLabel,
  getToolUnlockRequirementLabel,
  isInterRegionTradeUnlocked,
  isToolUnlockedAtLevel,
  TOOLS,
} from '../game/rules';
import { CityGameState, ToolId } from '../game/types';
import { HeatmapMode } from '../components/CityViewport3D';

export type DockCategory = 'road' | 'zoning' | 'infra' | 'special';

/** Tốc độ game (ms/ngày) — khớp với menu "Điều khiển tốc độ" trên HUD. */
const SPEED_NORMAL_MS = 6000;
const SPEED_SLOW_MS = 120000;

export interface UseGameHotkeysParams {
  gameState: CityGameState;
  setGameState: React.Dispatch<React.SetStateAction<CityGameState>>;
  dockCategory: DockCategory;
  setDockCategory: React.Dispatch<React.SetStateAction<DockCategory>>;
  setDockCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  onToggleOnboarding: () => void;
  pendingPlacementRisk: unknown;
  setPendingPlacementRisk: (val: null) => void;
  bankModalOpen: boolean;
  setBankModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settlementModalOpen: boolean;
  howToPlayOpen: boolean;
  setHowToPlayOpen: React.Dispatch<React.SetStateAction<boolean>>;
  regionMapOpen: boolean;
  setRegionMapOpen: React.Dispatch<React.SetStateAction<boolean>>;
  contextMenu: unknown;
  setContextMenu: (val: null) => void;
  activePolicyDrawer: 'economy' | 'traffic' | null;
  setActivePolicyDrawer: React.Dispatch<
    React.SetStateAction<'economy' | 'traffic' | null>
  >;
  /** true khi bất kỳ popover/menu HUD nào đang mở (ưu tiên đóng bằng Escape). */
  hudMenusOpen: boolean;
  onCloseHudMenus: () => void;
  /** true khi đang theo dõi một công trình/ô (pin định vị 3D). */
  hasBuildingFocus: boolean;
  onClearBuildingFocus: () => void;
  setHeatmapMode: React.Dispatch<React.SetStateAction<HeatmapMode>>;
  onSelectBuildTool: (toolId: ToolId) => void;
  onSetDayTickInterval: (intervalMs: number) => void;
  handleStartGame: () => void;
  handleRestartGame: () => void;
  handleTogglePause: () => void;
  handleToggleMute: () => void;
  handleReleaseToolToFreePan: () => void;
  handleToggleAdvisorHud: () => void;
  handleOpenSettlementModal: () => void;
  handleCloseSettlementModal: () => void;
  handleTriggerConcert: () => void;
}

/**
 * HK-01: Nguồn quản lý phím tắt DUY NHẤT của game.
 *
 * - Chỉ dựa trên mã phím vật lý `e.code` (không dùng `e.key` cho phím chức năng)
 *   để không hỏng khi bật Unikey/EVKey hoặc CapsLock.
 * - Chỉ bỏ qua phím tắt khi đang gõ trong INPUT/TEXTAREA/SELECT/contentEditable.
 *   Nếu `document.activeElement` là `<button>` (vừa bấm HUD/Dock) thì tự blur()
 *   rồi thực thi phím tắt bình thường.
 * - Đăng ký listener trên `window` ở pha `capture` để không component con nào
 *   `stopPropagation()` chặn nhầm phím điều hướng/HUD.
 */
export function useGameHotkeys({
  gameState,
  setGameState,
  dockCategory,
  setDockCategory,
  setDockCollapsed,
  onToggleOnboarding,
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
  hudMenusOpen,
  onCloseHudMenus,
  hasBuildingFocus,
  onClearBuildingFocus,
  setHeatmapMode,
  onSelectBuildTool,
  onSetDayTickInterval,
  handleStartGame,
  handleRestartGame,
  handleTogglePause,
  handleToggleMute,
  handleReleaseToolToFreePan,
  handleToggleAdvisorHud,
  handleOpenSettlementModal,
  handleCloseSettlementModal,
  handleTriggerConcert,
}: UseGameHotkeysParams): void {
  useEffect(() => {
    const isEditableTarget = (el: EventTarget | null): boolean => {
      if (!el || typeof el !== 'object') return false;
      if (
        typeof HTMLInputElement !== 'undefined' &&
        el instanceof HTMLInputElement
      ) {
        return true;
      }
      if (
        typeof HTMLTextAreaElement !== 'undefined' &&
        el instanceof HTMLTextAreaElement
      ) {
        return true;
      }
      if (
        typeof HTMLSelectElement !== 'undefined' &&
        el instanceof HTMLSelectElement
      ) {
        return true;
      }
      const node = el as { tagName?: string; isContentEditable?: boolean };
      if (node.isContentEditable) return true;
      const tag = node.tagName?.toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    };

    const blurActiveButton = () => {
      if (typeof document === 'undefined') return;
      const el = document.activeElement as HTMLElement | null;
      if (el && el.tagName?.toUpperCase() === 'BUTTON') {
        el.blur();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl =
        typeof document !== 'undefined' ? document.activeElement : null;
      // Chỉ chặn khi người chơi đang nhập liệu thật sự.
      if (isEditableTarget(e.target) || isEditableTarget(activeEl)) {
        return;
      }

      // Nếu tiêu điểm đang ở một nút HUD/Dock (vừa bấm chuột), blur để phím tắt chạy.
      blurActiveButton();

      // Ghi nhận phím vật lý đang giữ cho camera WASD/Arrow ở viewport.
      keyboardInput.press(e.code);

      if (
        e.code === 'Escape' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.key === 'Shift'
      ) {
        keyboardInput.emitReset(e.code === 'Escape' ? 'escape' : 'shift');
      }

      if (e.code === 'Escape') {
        e.preventDefault();
        if (hudMenusOpen) {
          onCloseHudMenus();
        } else if (pendingPlacementRisk) {
          setPendingPlacementRisk(null);
        } else if (bankModalOpen) {
          setBankModalOpen(false);
        } else if (settlementModalOpen) {
          handleCloseSettlementModal();
        } else if (howToPlayOpen) {
          setHowToPlayOpen(false);
        } else if (regionMapOpen) {
          setRegionMapOpen(false);
        } else if (contextMenu) {
          setContextMenu(null);
        } else if (activePolicyDrawer) {
          setActivePolicyDrawer(null);
        } else if (hasBuildingFocus) {
          onClearBuildingFocus();
        } else if (
          gameState.mode === 'playing' &&
          gameState.selectedTool !== 'inspect'
        ) {
          handleReleaseToolToFreePan();
        } else if (gameState.mode === 'playing' || gameState.mode === 'paused') {
          handleTogglePause();
        }
        return;
      }

      if (gameState.mode === 'title' || gameState.mode === 'gameover') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          if (gameState.mode === 'title') handleStartGame();
          else handleRestartGame();
        }
        return;
      }

      // Phím Shift: Thả công cụ đang dính vào chuột sau khi xây xong để tự do lia map
      if (
        e.key === 'Shift' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight'
      ) {
        e.preventDefault();
        handleReleaseToolToFreePan();
        return;
      }

      // Chuyển nhanh 4 Tab nhóm công trình bằng F1 - F4
      if (e.code === 'F1') {
        e.preventDefault();
        soundEngine.playClick();
        setDockCategory('road');
        setDockCollapsed(false);
        return;
      }
      if (e.code === 'F2') {
        e.preventDefault();
        soundEngine.playClick();
        setDockCategory('zoning');
        setDockCollapsed(false);
        return;
      }
      if (e.code === 'F3') {
        e.preventDefault();
        soundEngine.playClick();
        setDockCategory('infra');
        setDockCollapsed(false);
        return;
      }
      if (e.code === 'F4') {
        e.preventDefault();
        soundEngine.playClick();
        setDockCategory('special');
        setDockCollapsed(false);
        return;
      }

      // Space hoặc P: Tạm dừng / Tiếp tục
      if (e.code === 'Space' || e.code === 'KeyP') {
        e.preventDefault();
        handleTogglePause();
        return;
      }

      if (e.code === 'KeyE') {
        e.preventDefault();
        if (!isInterRegionTradeUnlocked(gameState)) {
          soundEngine.playError();
          setGameState((prev) => ({
            ...prev,
            lastEventBanner: `🔒 ${getPolicyUnlockRequirementLabel('region_9x9')}`,
          }));
          return;
        }
        setRegionMapOpen((v) => !v);
      } else if (e.code === 'Slash') {
        e.preventDefault();
        setHowToPlayOpen((v) => !v);
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        handleRestartGame();
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        soundEngine.playClick();
        setDockCollapsed((c) => !c);
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        onToggleOnboarding();
      } else if (e.code === 'KeyT') {
        e.preventDefault();
        setActivePolicyDrawer((prev) =>
          prev === 'economy' ? null : 'economy'
        );
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        setActivePolicyDrawer((prev) =>
          prev === 'traffic' ? null : 'traffic'
        );
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        handleToggleAdvisorHud();
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        if (settlementModalOpen) {
          handleCloseSettlementModal();
        } else {
          handleOpenSettlementModal();
        }
      } else if (e.code === 'KeyV') {
        e.preventDefault();
        soundEngine.playClick();
        setDockCategory('special');
        setDockCollapsed(false);
        onSelectBuildTool('sub_drainage');
      } else if (e.code === 'KeyJ') {
        e.preventDefault();
        handleTriggerConcert();
      } else if (e.code === 'KeyL') {
        e.preventDefault();
        soundEngine.playClick();
        setHeatmapMode((prev) =>
          prev === 'land_value' ? 'none' : 'land_value'
        );
      } else if (e.code === 'KeyK') {
        e.preventDefault();
        soundEngine.playClick();
        setBankModalOpen((v) => !v);
      } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
        // Digit1 = Tốc độ 1x (6s/ngày)
        e.preventDefault();
        soundEngine.playClick();
        onSetDayTickInterval(SPEED_NORMAL_MS);
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        // Digit2 = Tốc độ Chậm (120s/ngày)
        e.preventDefault();
        soundEngine.playClick();
        onSetDayTickInterval(SPEED_SLOW_MS);
      } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
        // Digit3 = Tạm dừng / Tiếp tục
        e.preventDefault();
        soundEngine.playClick();
        handleTogglePause();
      } else if (
        /^Digit[4-9]$/.test(e.code) ||
        /^Numpad[4-9]$/.test(e.code) ||
        e.code === 'Digit0' ||
        e.code === 'Numpad0'
      ) {
        // Các phím số còn lại: chọn công trình theo đúng thứ tự Tab đang mở
        const digitStr = e.code.replace('Digit', '').replace('Numpad', '');
        const slotIndex = digitStr === '0' ? 9 : Number(digitStr) - 1;
        const tabTools = TOOLS.filter((t) => t.category === dockCategory);
        const matchedTool = tabTools[slotIndex];
        if (matchedTool) {
          e.preventDefault();
          if (!isToolUnlockedAtLevel(matchedTool.id, gameState.cityLevel)) {
            soundEngine.playError();
            setGameState((prev) => ({
              ...prev,
              lastEventBanner: `🔒 ${getToolUnlockRequirementLabel(matchedTool.id)}`,
            }));
            return;
          }
          soundEngine.playClick();
          setDockCollapsed(false);
          onSelectBuildTool(matchedTool.id);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keyboardInput.release(e.code);
    };

    const onBlur = () => {
      keyboardInput.releaseAll();
    };

    // capture: true → chạy trước các handler con, tránh bị stopPropagation() chặn nhầm.
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      keyboardInput.releaseAll();
    };
  }, [
    gameState.mode,
    gameState.selectedTool,
    gameState.cityLevel,
    gameState.unlockedRegions,
    gameState.regions,
    gameState.interRegionTradeUnlocked,
    dockCategory,
    pendingPlacementRisk,
    bankModalOpen,
    settlementModalOpen,
    howToPlayOpen,
    regionMapOpen,
    contextMenu,
    activePolicyDrawer,
    hudMenusOpen,
    hasBuildingFocus,
    setGameState,
    setDockCategory,
    setDockCollapsed,
    onToggleOnboarding,
    setPendingPlacementRisk,
    setBankModalOpen,
    setHowToPlayOpen,
    setRegionMapOpen,
    setContextMenu,
    setActivePolicyDrawer,
    onCloseHudMenus,
    onClearBuildingFocus,
    setHeatmapMode,
    onSelectBuildTool,
    onSetDayTickInterval,
    handleStartGame,
    handleRestartGame,
    handleTogglePause,
    handleToggleMute,
    handleReleaseToolToFreePan,
    handleToggleAdvisorHud,
    handleOpenSettlementModal,
    handleCloseSettlementModal,
    handleTriggerConcert,
  ]);
}
