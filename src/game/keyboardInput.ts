/**
 * HK-01: Trạng thái bàn phím dùng chung cho toàn bộ game.
 *
 * `useGameHotkeys` là NGUỒN DUY NHẤT đăng ký `window.addEventListener('keydown'/'keyup')`.
 * Module này chỉ lưu tập phím vật lý (`e.code`) đang được giữ để các vòng lặp render
 * (CityViewport3D / canvas2dFallback) đọc trạng thái WASD mà KHÔNG cần tự gắn listener
 * riêng — nhờ đó không còn handler trùng lặp/chồng chéo.
 */

export type KeyboardResetReason = 'escape' | 'shift';
type ResetListener = (reason: KeyboardResetReason) => void;

const heldKeys = new Set<string>();
const resetListeners = new Set<ResetListener>();

export const keyboardInput = {
  isHeld(code: string): boolean {
    return heldKeys.has(code);
  },
  press(code: string): void {
    heldKeys.add(code);
  },
  release(code: string): void {
    heldKeys.delete(code);
  },
  releaseAll(): void {
    heldKeys.clear();
  },
  /** Cho phép viewport đăng ký nhận tín hiệu reset (Escape/Shift) để ẩn ghost/reticle. */
  onReset(listener: ResetListener): () => void {
    resetListeners.add(listener);
    return () => {
      resetListeners.delete(listener);
    };
  },
  emitReset(reason: KeyboardResetReason): void {
    for (const listener of resetListeners) {
      listener(reason);
    }
  },
};
