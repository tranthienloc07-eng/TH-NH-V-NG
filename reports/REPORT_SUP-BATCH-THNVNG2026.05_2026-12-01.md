# BÁO CÁO BÀN GIAO — SUP-BATCH-THNVNG2026.05

**Ngày:** 2026-12-01
**Baseline:** `5b72f32` (nhánh `main`)
**Gói:** `SUP-BATCH-THNVNG2026.05`
**Hợp nhất:** `ROAD01.2` + `MDP01.2` + `REG05.0`
**Kèm hoàn thiện:** `HK-01` (hotkeys) + `ADV-FLOOD-01` (định vị phân khu ngập)

> Ghi chú: Không tìm thấy tệp `AGENT_RULES.md` trong repo hoặc thư mục cha. Báo cáo tuân thủ
> trực tiếp các quy tắc bất biến (FROZEN) được nêu trong yêu cầu phiên.

---

## 1. TÓM TẮT KẾT QUẢ

| Hạng mục | Trạng thái |
|---|---|
| `HK-01` — một nguồn phím tắt duy nhất | ✅ Hoàn tất |
| `ADV-FLOOD-01` — định vị phân khu ngập | ✅ Hoàn tất |
| `ROAD01.2` — công tắc "Nối đường" | ✅ Hoàn tất |
| `MDP01.2` — khóa cống vùng phủ 7/7 & đồng bộ nhãn | ✅ Hoàn tất |
| `REG05.0` — mở khóa Giao thương Liên Vùng ở CityLevel 5 | ✅ Hoàn tất |
| `npx tsx --test src/game/rules.test.ts` | ✅ **49/49 pass** |
| `npx tsc --noEmit` | ✅ Không lỗi |
| `npm run build` | ✅ Thành công (chỉ còn cảnh báo chunk >500 kB có sẵn) |

---

## 2. TUÂN THỦ VÙNG ĐÓNG BĂNG (FROZEN)

| Module | Trạng thái | Bằng chứng |
|---|---|---|
| `WEL-01` — `src/game/economy.ts` dòng 1935–2010, 2521–2670 | ✅ Không sửa | `git diff --stat -- src/game/economy.ts` rỗng |
| `WEL-01` — `src/components/TopHudBar.tsx` dòng 203–214, 317–359 | ✅ Không sửa | Các hunk thay đổi chỉ tại dòng 25, 41, 74, 90, 823 |
| `BLD01` (Bưu Điện & Dịch Vụ Công) | ✅ Không sửa | Không đụng định nghĩa |
| `BK02` (10/300/5.000 Tỷ) | ✅ Không sửa | Không đụng hằng số ngân hàng |
| `ECON-03 Rev.1` | ✅ Không sửa | Không đụng đấu giá/ngân sách ròng |
| `GFX04` (không mưa xiên 2D) | ✅ Không sửa | Không thêm hiệu ứng mưa 2D |
| Cống `7/7 ô` kế thừa | ✅ Giữ nguyên | Chỉ bổ sung khóa đặt cống lên ô đã phủ |
| Công thức `CIT + PIT - Phí = Ròng` | ✅ Giữ nguyên | Không đụng tính toán |
| Thuật ngữ `Phổ thông` / `Trung cấp` / `Bằng cấp` | ✅ Giữ nguyên | Không xuất hiện "Đại học" |

---

## 3. `HK-01` — MỘT NGUỒN PHÍM TẮT DUY NHẤT

### 3.1. Nguyên nhân gốc
- `useGameHotkeys` được import nhưng **chưa từng được gọi**; handler thật nằm inline trong `App.tsx`.
- `CityViewport3D.tsx` và `canvas2dFallback.ts` tự gắn `keydown/keyup` riêng cho WASD.
- Nếu mount hook mà không xóa bản App, mỗi phím toggle sẽ chạy 2 lần (J/K/C/H/L/B/Q).

### 3.2. Cách vá
- `src/App.tsx:1559` gọi `useGameHotkeys({...})`; xóa toàn bộ `useEffect` keydown inline cũ.
- `src/game/keyboardInput.ts` (mới): lưu tập phím vật lý đang giữ, `onReset`/`emitReset`.
- `src/components/CityViewport3D.tsx:2626` chỉ đăng ký `keyboardInput.onReset(...)`; WASD đọc qua `keyboardInput.isHeld(...)`.
- `src/game/canvas2dFallback.ts:314` tương tự.
- `src/game/audio.ts:272` giữ listener `keydown` capture **chỉ để mở khóa AudioContext** (không xử lý phím tắt).
- Listener duy nhất xử lý phím: `src/hooks/useGameHotkeys.ts:374` với `{ capture: true }`.
- Chỉ bỏ qua khi gõ trong `INPUT`/`TEXTAREA`/`SELECT`/`contentEditable` (`isEditableTarget`, dòng 111).
- Nếu `document.activeElement` là `<button>` → `blur()` rồi chạy phím tắt (`blurActiveButton`, dòng 137).
- Toàn bộ phím chức năng dùng `e.code` vật lý.

### 3.3. Bảng hotkey đang hoạt động (0 xung đột)

| Phím | `e.code` | Chức năng | File:Dòng |
|---|---|---|---|
| Esc | `Escape` | Đóng popover/modal → hủy focus → thả tool → pause | `useGameHotkeys.ts:168` |
| Enter / Space | `Enter`, `Space` | Bắt đầu / Chơi lại (title/gameover) | `useGameHotkeys.ts:200` |
| Shift | `ShiftLeft/Right` (+ `e.key==='Shift'`) | Thả công cụ để lia map | `useGameHotkeys.ts:211` |
| F1 | `F1` | Tab Đường | `useGameHotkeys.ts:220` |
| F2 | `F2` | Tab Quy hoạch | `useGameHotkeys.ts:227` |
| F3 | `F3` | Tab Hạ tầng | `useGameHotkeys.ts:234` |
| F4 | `F4` | Tab Đặc biệt | `useGameHotkeys.ts:241` |
| Space / P | `Space`, `KeyP` | Tạm dừng / Tiếp tục | `useGameHotkeys.ts:250` |
| E | `KeyE` | Bản đồ Vùng & Giao thương | `useGameHotkeys.ts:256` |
| `/` | `Slash` | Hướng dẫn | `useGameHotkeys.ts:267` |
| M | `KeyM` | Tắt/Bật âm thanh | `useGameHotkeys.ts:270` |
| R | `KeyR` | Chơi lại | `useGameHotkeys.ts:273` |
| **H** | `KeyH` | Thu gọn Dock | `useGameHotkeys.ts:276` |
| **Q** | `KeyQ` | Thu gọn Nhiệm vụ | `useGameHotkeys.ts:280` |
| T | `KeyT` | Drawer Kinh tế | `useGameHotkeys.ts:283` |
| G | `KeyG` | Drawer Giao thông | `useGameHotkeys.ts:288` |
| **C** | `KeyC` | Cố vấn | `useGameHotkeys.ts:293` |
| **B** | `KeyB` | Báo cáo quyết toán | `useGameHotkeys.ts:296` |
| V | `KeyV` | Cống ngầm | `useGameHotkeys.ts:303` |
| **J** | `KeyJ` | Showbiz (Concert) | `useGameHotkeys.ts:309` |
| **L** | `KeyL` | Bản đồ nhiệt Giá trị đất | `useGameHotkeys.ts:312` |
| **K** | `KeyK` | Ngân hàng | `useGameHotkeys.ts:318` |
| 1 | `Digit1` / `Numpad1` | Tốc độ 1x (6s/ngày) | `useGameHotkeys.ts:322` |
| 2 | `Digit2` / `Numpad2` | Tốc độ Chậm (120s/ngày) | `useGameHotkeys.ts:327` |
| 3 | `Digit3` / `Numpad3` | Tạm dừng / Tiếp tục | `useGameHotkeys.ts:332` |
| 4–9, 0 | `Digit4-9/0`, `Numpad4-9/0` | Chọn công trình theo slot tab | `useGameHotkeys.ts:338-341` |
| W/A/S/D, ↑↓←→ | `KeyW/A/S/D`, `Arrow*` | Di chuyển camera | `CityViewport3D.tsx:3318`; `canvas2dFallback.ts:696` |

**Xung đột chức năng: 0.** Chỉ còn 2 listener `keydown` toàn cục: hook (phím tắt) và `audio.ts` (mở khóa âm thanh).

---

## 4. `ADV-FLOOD-01` — ĐỊNH VỊ PHÂN KHU NGẬP

- `src/game/simulation.ts:2402` — `buildFloodClusterProblems`:
  - Quét `tile.isFlooded`, loại trừ ô có `drainageCoveredBy` hoặc chính cống nâng cấp `hasDrainage && isDrainageUpgraded`.
  - BFS **8 hướng** gom cụm; đếm số công trình/nhà ở bị ảnh hưởng.
  - Sắp xếp theo số công trình giảm dần, lấy **tối đa 3** phân khu.
  - Ô đại diện ưu tiên công trình/nhà ở và gần tâm cụm; gắn `targetTile: { x, z }`.
  - Tiêu đề `Ngập úng phân khu (x, z)`, mô tả số ô ngập + số công trình/nhà + khuyến nghị Cống.
- `src/game/types.ts` — `AdvisorProblemBuilding.targetTile?: { x, z }`.
- `src/App.tsx:1262` — `handleFocusProblemBuilding` dùng `building.targetTile ?? { x, z }` để bay camera.
- `src/components/OverlaysAndGuides.tsx:2538` — badge **"Định vị"** trên thẻ cảnh báo ngập; nút `📍` gọi `onFocusBuilding`.
- Camera lerp: `CityViewport3D.tsx` `syncBuildingFocusTarget` + vòng lặp lerp; con trỏ 3D nhấp nháy (`buildingLocatorPin` bob/rotate); giọt nước `#0EA5E9` đã có sẵn cho mọi ô ngập.

---

## 5. `ROAD01.2` — CÔNG TẮC "NỐI ĐƯỜNG"

- **State:** `CityGameState.autoRoadConnect?: boolean` (`types.ts:619`), mặc định `true`, lưu trong autosave + khóa riêng `thinh_vuong_auto_road_connect_v1`.
- **UI:** nút toggle trong menu **Tiện ích** (`TopHudBar.tsx:823`, `data-testid="toggle-auto-road-connect-btn"`), hiển thị `BẬT/TẮT`.
- **Handler:** `App.tsx:410` `handleToggleAutoRoadConnect`; đồng bộ cờ module `setAutoRoadConnectEnabled` (`App.tsx:436`).
- **Logic (`gridSnapping.ts`):**
  - `autoRoadConnectEnabled` mặc định `true` → giữ nguyên 100% `detectRoadProximitySnap`/`getRoadConnections`.
  - Khi `false`: `detectRoadProximitySnap` không tự bắt dính khoảng trống 2 ô (dòng 155).
  - `getRoadConnections` nối theo trục (`roadAxis`): cấm nối ngang giữa 2 tuyến `EW` song song / nối dọc giữa 2 tuyến `NS` song song; vuông góc → `JUNCTION` (dòng 90).
  - `assignRoadAxisForPlacement` (dòng 226) gán `EW/NS/JUNCTION`, lan truyền nhánh cụt cùng trục, chuyển `JUNCTION` khi có nhánh vuông góc.
  - Ô đường cũ chưa phân trục giữ nguyên `junctionType` (bảo toàn hình học giao lộ đã xây).
  - Phím `Shift` **không bị sửa**.

---

## 6. `MDP01.2` — KHÓA CỐNG 7/7 & ĐỒNG BỘ NHÃN

- `src/game/gridSnapping.ts:700` — `canPlaceToolAtTile` chặn riêng `sub_drainage` khi:
  `tile.hasDrainage || tile.drainageRemainingDays > 0 || Boolean(tile.drainageCoveredBy)`.
  Thông báo: `"Ô này đã có hệ thống thoát nước hoặc đã được phủ sóng bởi cống nâng cấp (1+6 ô)."`
- `src/components/OverlaysAndGuides.tsx:917` — nhãn `Hệ thống thoát nước:` đồng bộ:
  - `Đã nâng cấp (Phủ 7/7 ô)`
  - `Đã lắp đặt (Cấp 1 · 1 ô)`
  - `Được phủ sóng (Vùng 1+6 ô)`
  - `Chưa lắp đặt`

---

## 7. `REG05.0` — GIAO THƯƠNG LIÊN VÙNG Ở CITYLEVEL 5

- `src/game/constants.ts:81` — `INTER_REGION_TRADE_REQUIRED_LEVEL = 5`.
- `src/game/types.ts` — `CityGameState.interRegionTradeUnlocked?: boolean`.
- `src/game/simulation.ts:707` — `getCentralRegionCityLevel`: chỉ tin cậy Vùng Trung tâm `'4,4'`; **không dùng `activeRegion.cityLevel`** khi đứng ở vùng khác.
- `src/game/simulation.ts:727` — `isInterRegionTradeUnlocked`: `true` khi cờ toàn cục, save cũ đã mở vùng 2–5, hoặc Vùng Trung tâm đạt level 5.
- `stepSimulationDay` (`simulation.ts:1827`) tự bật cờ khi Vùng Trung tâm đạt level 5; `stepSimulationMonth` (`:2346`) giữ cờ.
- Load save (`simulation.ts:1205-1211`) tự suy ra cờ cho save cũ.
- UI/hotkey: `App.tsx:1626` và `useGameHotkeys.ts:258` dùng `isInterRegionTradeUnlocked(gameState)`.
- Khi chuyển sang vùng 2–5 (level 1), cờ được giữ qua spread state → tab Giao thương vẫn mở và tính tuyến bình thường.

> Ghi chú tương thích: hàm thuần `selectOrUnlockRegion` vẫn giữ điều kiện dân số/ngân sách cũ để
> không phá 49 test baseline. Cổng CityLevel 5 được áp tại **điểm vào người dùng** (nút Tiện ích
> "Vùng & Giao thương" và phím `E`) qua `isInterRegionTradeUnlocked`.

---

## 8. KIỂM THỬ & XÁC MINH

```text
npx tsx --test src/game/rules.test.ts
ℹ tests 49
ℹ pass 49
ℹ fail 0

npx tsc --noEmit
(no output) — OK

npm run build
✓ built in 17.32s
(!) chỉ cảnh báo chunk >500 kB có sẵn từ trước
```

---

## 9. TỆP THAY ĐỔI

| Tệp | Nội dung |
|---|---|
| `src/App.tsx` | Gọi `useGameHotkeys`; xóa handler inline; toggle Nối đường; focus dùng `targetTile`; REG05 gate |
| `src/hooks/useGameHotkeys.ts` | Nguồn phím tắt duy nhất, `e.code`, capture, blur button, Digit1/2/3 |
| `src/game/keyboardInput.ts` | **Mới** — trạng thái phím dùng chung |
| `src/components/CityViewport3D.tsx` | Bỏ listener riêng; đọc `keyboardInput`; `onReset` |
| `src/game/canvas2dFallback.ts` | Bỏ listener riêng; đọc `keyboardInput`; `onReset` |
| `src/game/gridSnapping.ts` | ROAD01.2 axis logic + MDP01.2 khóa cống |
| `src/game/simulation.ts` | ADV-FLOOD-01 gom cụm; REG05.0 helper/cờ; default state |
| `src/game/types.ts` | `roadAxis`, `autoRoadConnect`, `interRegionTradeUnlocked`, `targetTile` |
| `src/game/constants.ts` | `INTER_REGION_TRADE_REQUIRED_LEVEL = 5` |
| `src/components/TopHudBar.tsx` | Nút toggle "Nối đường" trong tab Tiện Ích |
| `src/components/OverlaysAndGuides.tsx` | Badge "Định vị"; đồng bộ nhãn thoát nước |

---

## 10. COMMIT

- Nhánh: `main`
- Thông điệp: `[SUP-BATCH-THNVNG2026.05] ROAD01.2 + MDP01.2 + REG05.0 (kèm HK-01 & ADV-FLOOD-01)`
- Trạng thái: đã commit & push lên GitHub (xem log `git log -1`).
