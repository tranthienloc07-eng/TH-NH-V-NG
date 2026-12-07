# BÁO CÁO BÀN GIAO — `[SUP-LABOR-VALVE-RI-FIX-2026.13]`

**Hạng mục:** Hủy bỏ cơ chế van điều tiết nhập cư 3 tầng & Vá lỗi khấu trừ nhân lực ảo khi trao đổi sinh viên `RI01` - `NU01`  
**Ngày hoàn thành:** 2026-12-07  
**Tham chiếu baseline:** Commit `585aee6`  

---

## 1. Tóm tắt kết quả xác minh

| Hạng mục kiểm tra | Trạng thái | Ghi chú |
| --- | --- | --- |
| TypeScript check (`npm run lint` / `tsc --noEmit`) | PASS | `0` lỗi |
| Production build (`compile_applet` / `vite build`) | PASS | Biên dịch thành công |
| Unit tests (`npx --yes tsx --test src/game/rules.test.ts`) | PASS | **69 / 69** pass (`0` fail, `8` suites) |
| Kiểm thử giao diện trình duyệt (Playwright @ `1440×900`) | PASS | Panel **Cố Vấn [C]** hiển thị sạch, không còn dòng `"Điều tiết nhập cư 3 tầng"` hay `"Đóng (thừa LĐ)"`, `0` lỗi console |
| Git commit (`[SUP-LABOR-VALVE-RI-FIX-2026.13]`) | BLOCKER (môi trường) | Thư mục workspace không phải git repository (không tồn tại `.git`) nên chưa thể tạo commit tự động |

---

## 2. Tuân thủ bất biến & các module đã đóng băng

Giữ nguyên 100% logic của toàn bộ module đã đóng băng:
- `WEL-01`, `BLD01`, `ECON-03`, `SUP-ECON-ARGO-001`, `ROAD01.2`, `MDP01.2`, `REG05.0`, `HK-01`, `HK02.0`, `ADV-FLOOD-01`, `MDP02-Rev3`, `MP05.0`, `ECON04.0`.
- Bất biến khóa trần sức chứa nhà ở của `LABOR02.0` (`RESIDENTIAL_TIER_COMPOSITION`):
  - `res_low`: **15** (`15 PT · 0 TC · 0 BC`)
  - `res_mid`: **120** (`48 PT · 60 TC · 12 BC`)
  - `res_high`: **200** (`0 PT · 90 TC · 110 BC`)
- `metrics.population` tiếp tục phản ánh tổng dân số đăng ký cư trú (`rawPopulation`) để không làm sai lệch `WEL-01` khi sinh viên đi trao đổi quốc tế, trong khi `metrics.labor.{unskilled,skilled,educated}` phản ánh nguồn cung khả dụng sau khấu trừ trao đổi.

---

## 3. Chi tiết thay đổi kỹ thuật

### Phần 1: Hủy bỏ hoàn toàn cơ chế van điều tiết nhập cư 3 tầng
- **`src/game/simulation.ts`:**
  - `evaluateTieredImmigrationValves`: xóa bỏ toàn bộ công thức siết/đóng van theo tỷ lệ thất nghiệp hoặc dư thừa từng tầng; luôn trả về `status: 'open'`, `reductionPercent: 0`, `valveFactor: 1`, `overallReductionPercent: 0` (`"Nhập cư tự nhiên · Mở 100% cả 3 tầng"`) đồng thời giữ nguyên thống kê `openHousingSlots` theo chuẩn `15 / 120 / 200`.
  - `evaluateImmigrationValve`: trả về `reductionPercent: 0` theo cơ chế nhập cư tự nhiên.
  - `runImmigrationSystemStep`: gỡ bỏ `scaleWantByValve`, áp dụng hệ số tự nhiên theo `An sinh` / `PCI` (`clamp(0.35, 1.35, 0.5 + (welfare/100)*0.45 + (pci/100)*0.25)` khi có `metrics`), giữ nguyên `brainDrainActive`, và khóa chặt theo trần `RESIDENTIAL_TIER_COMPOSITION`.
  - `stepSimulationDay` & `stepSimulationMonth`: xóa `tieredImmigrationValves = undefined`, `immigrationReductionPercent = 0`, `immigrationValveReason = undefined`.
  - `generateCityAdvisorBriefing`: xóa dòng `"Điều tiết nhập cư 3 tầng: ..."` khỏi mảng `diagnostics` (có fallback trung tính nếu mảng rỗng).
- **`src/components/OverlaysAndGuides.tsx`:**
  - Trong bảng **Chẩn Đoán Vĩ Mô** của Cố vấn, lọc bỏ mọi dòng bắt đầu bằng `'Điều tiết nhập cư 3 tầng:'` (bảo vệ tương thích ngược với bản lưu autosave cũ) và đồng bộ lại số đếm dòng chẩn đoán.

### Phần 2: Vá lỗi khấu trừ nhân lực ảo khi trao đổi sinh viên `RI01` - `NU01`
- **`src/game/types.ts`:**
  - Bổ sung `riExchangeSentBreakdown?: LaborTierCounts` vào `TileData` và `TileDetailedReport`.
- **`src/game/gridSnapping.ts`:**
  - Khởi tạo `riExchangeSentBreakdown = { unskilled: 0, skilled: 0, educated: 0 }` khi xây mới `research_institute`.
  - Sao chép sâu `universityEnrolledStudents` và `riExchangeSentBreakdown` khi clone lưới trong `applyToolToTile`.
  - Xóa sạch toàn bộ trạng thái `NU01`/`RI01` và gọi `sanitizeOrphanNuRiLinks(nextGrid)` khi phá dỡ (`act_clearance`).
- **`src/game/economy.ts`:**
  - Xuất mới `getTotalExchangeSentLabor(grid)`: tổng hợp `riExchangeSentBreakdown` từ mọi `research_institute` đang hoạt động (đã xây xong, không ngập úng).
  - `getRegionLaborBalance` & `runJobPathfindingSystem`: khấu trừ trực tiếp `exchangeSent` theo từng tầng lao động (kẹp `>= 0` nếu người chơi phá dỡ nhà ở giữa tháng) để HUD (`TopHudBar`, `MacroPolicyDrawer`, popup UBND) và hệ thống phân bổ việc làm đồng nhất; các công trình khác không thể tuyển lại số sinh viên đang đi trao đổi.
  - Xuất mới `getAvailableExchangeStudentsForInstitute(ri, linked)`: tránh trừ kép `riExchangeSentCountThisCycle` vì `allocateUniversityStudents` đã lấy trực tiếp từ `laborBalance.surplus` sau khấu trừ, đồng thời giữ giới hạn `3.000` SV/chu kỳ và tương thích ngược với state test cũ.
  - Xuất mới `sanitizeOrphanNuRiLinks(grid)`: dọn dẹp `riExchangeSentBreakdown`, `riExchangeSentCountThisCycle`, `riTechTransferActive` và cờ `universitySubsidizedByResearch` mồ côi khi phá dỡ/mất liên kết/ngập úng.
  - Cập nhật `getTileDetailedReport` trả về bản sao `riExchangeSentBreakdown`.
- **`src/game/simulation.ts`:**
  - Bổ sung `drawProportionalLaborBatch` (largest-remainder đảm bảo tổng chính xác), `computeStudentExchangeBreakdown` (ưu tiên `NU01` Công lập được chọn tài trợ, phần dư phân bổ theo tỷ lệ nhóm liên kết) và `addLaborBreakdowns`.
  - Chuẩn hóa/clone `riExchangeSentBreakdown` trong `normalizeGridTilesCompat`, `cloneGridForNuRi`, `stepSimulationDay`, `stepSimulationMonth`.
  - Gọi `sanitizeOrphanNuRiLinks(nextGrid)` ở đầu `syncNuRiGridMutation`.
  - Cập nhật `executeResearchStudentExchange`, `checkResearchInstituteDay25Shortages`, `runResearchInstituteAutoRenewPass` sử dụng `getAvailableExchangeStudentsForInstitute` và ghi nhận `riExchangeSentBreakdown` (cập nhật lại `runJobPathfindingSystem` + `allocateUniversityStudents` giữa các `RI01`).
  - Sắp xếp lại đúng thứ tự cuối tháng trong `stepSimulationMonth`:
    1. **(a)** Quyết toán tháng vừa kết thúc (giữ nguyên `universitySubsidizedByResearch` để `NU01` có `Upkeep = 0`).
    2. **(b)** Reset `riExchangeSentCountThisCycle = 0`, `riExchangeSentBreakdown = { 0, 0, 0 }`, `universitySubsidizedByResearch = false`, `riTechTransferActive = false`.
    3. **(c)** Chạy lại `runJobPathfindingSystem` & `allocateUniversityStudents`, sau đó chạy `runResearchInstituteAutoRenewPass` cho chu kỳ tháng mới (tự khấu trừ lại nếu đủ SV, hoặc phát `researchShortageAlerts` nếu thiếu).
- **`src/components/OverlaysAndGuides.tsx`:**
  - Dùng `getAvailableExchangeStudentsForInstitute` trong menu ngữ cảnh `RI01` để hiển thị đúng số sinh viên còn lại khả dụng, không bị trừ kép.

---

## 4. Kiểm thử tự động (`src/game/rules.test.ts`)

- Cập nhật `FIX-06.1 (Report 01)`: xác nhận cả 3 tầng luôn `status: 'open'`, `reductionPercent: 0`, `valveFactor: 1` ngay cả khi dư thừa lao động lớn, và `briefing.diagnostics` không chứa `'Điều tiết nhập cư 3 tầng'`.
- Cập nhật kiểm thử Auto-Renew cuối tháng `RI01`: xác nhận đúng vòng đời **(a) quyết toán → (b) reset → (c) phân bổ + Auto-Renew** cho cả `riAutoRenew = false` và `riAutoRenew = true`.
- Bổ sung suite `[SUP-LABOR-VALVE-RI-FIX-2026.13]`:
  - **Test 68:** Nhập cư tự nhiên mở 100% khi có **0** nơi làm việc, lấp đầy chính xác `res_low` (`15`), `res_mid` (`48/60/12 = 120`), `res_high` (`0/90/110 = 200`), không tràn trần và không xuất hiện trạng thái `"Đóng"`.
  - **Test 69:** Tái hiện kịch bản thực tế `910` `educated` nhàn rỗi → `NU01` tuyển `910` SV → `RI01` gửi `200` SV → xác nhận:
    - `NU01` được trợ giá (`maintenanceCost === 0`).
    - `riExchangeSentBreakdown` & `getTotalExchangeSentLabor` bằng `{ 0, 0, 200 }`.
    - Lao động `educated` nhàn rỗi giảm đúng `910 → 710` trên cả `getRegionLaborBalance` và `metrics.labor`.
    - Không trừ kép (`universityEnrolledStudents.educated === 710`, `getAvailableExchangeStudentsForInstitute === 710`).
    - Xây thêm văn phòng cần `800` `educated` chỉ tuyển được tối đa `totalRawEdu - 200` toàn thành phố (thiếu `90`), không thể tuyển lại `200` SV đang ở nước ngoài.
    - Phá dỡ nhà ở làm tổng nguồn cung thô `< 200` → kẹp `supply` và `surplus` về `0` (không âm).
    - Qua tháng với `riAutoRenew = false`: quyết toán tháng cũ `Upkeep = 0`, tháng mới khôi phục về `910` `educated` nhàn rỗi.
    - Qua tháng với `riAutoRenew = true`: tự động khấu trừ lại `200` SV (`surplus = 710`), và phát `researchShortageAlerts` khi `< 200` SV khả dụng.
    - Phá dỡ `RI01` hoặc `NU01` duy nhất bằng `act_clearance` xóa sạch `riExchangeSentBreakdown` / cờ trợ giá mồ côi và hoàn trả nhân lực ngay lập tức.

---

## 5. Ghi chú về Git Commit

Khi kiểm tra `git status -sb` trong môi trường hiện tại, hệ thống trả về `fatal: not a git repository (or any of the parent directories): .git`. Toàn bộ mã nguồn, test và báo cáo bàn giao đã được lưu sẵn trong workspace để commit với thông điệp `[SUP-LABOR-VALVE-RI-FIX-2026.13]` khi đồng bộ về repository git.
