# Báo Cáo Bàn Giao Nâng Cấp: `[VIS-3D-2026.12 + VIS-MODEL-ROAD-2026.14 + VIS-TRAFFIC-PED-2026.14B + SFX-AUDIO-2026.15]`

- **Ngày thực hiện:** 2026-12-07
- **Phạm vi:** Ánh sáng PBR & bóng đổ mềm, khí quyển ngày/đêm/mưa, mô hình công trình & đường tự nối 3D, phương tiện & người đi bộ 3D `InstancedMesh` tỷ lệ theo dân số, động cơ âm thanh procedural Web Audio API.
- **Bảo toàn module đóng băng:** Giữ nguyên 100% logic kinh tế, nhân lực, thuế, an sinh và quy tắc của `WEL-01`, `BLD01`, `ECON-03`, `SUP-ECON-ARGO-001`, `ROAD01.2`, `MDP01.2`, `REG05.0`, `HK-01`, `HK02.0`, `ADV-FLOOD-01`, `MDP02-Rev3`, `LABOR02.0` (khóa trần 15 / 120 / 200), `MP05.0`, `ECON04.0`, `NU01`, `RI01` (không chỉnh sửa `economy.ts`, `simulation.ts`, `gridSnapping.ts`).

---

## 1. Các hạng mục đã triển khai

### 1.1. Ánh sáng PBR, Bóng đổ mềm & Khí quyển Ngày/Đêm/Mưa (`VIS-3D-2026.12`)
- **`src/components/CityViewport3D.tsx`:**
  - `DirectionalLight` (`keyLight`) + `HemisphereLight` tích hợp quỹ đạo Mặt Trời và ánh trăng biến thiên mượt theo chu kỳ `N1–N30` (`computeMonthlySolarOrbitOffsets`).
  - Bóng đổ mềm `PCFSoftShadowMap` với `keyLight.target` bám sát `controls.target` (lượng tử bước `1.0` đơn vị chống nhấp nháy texel) và `ortho bounds` tự co giãn theo khoảng cách camera (`[18, 42]`). Tự động tắt trên Software WebGL (`!isSoftwareGl`).
  - Hỗ trợ đầy đủ 3 mức chất lượng đồ họa (`GraphicsQualityTier = 'low' | 'medium' | 'high'`):
    - **Thấp (`low`):** tắt bóng đổ, `maxVehicles = 90`, `maxPedestrians = 120`, tắt Fresnel nước & pool đèn đường.
    - **Trung bình (`medium`):** shadow map `1024×1024`, `maxVehicles = 180`, `maxPedestrians = 260`, mặc định trên thiết bị cảm ứng.
    - **Cao (`high`):** shadow map `2048×2048`, `maxVehicles = 320`, `maxPedestrians = 450`, mặc định trên Desktop.
    - Lưu bền vững qua `localStorage` (`dtvn_graphics_quality_v1`).
  - Mặt nước sông (`elevation === -1`) nâng cấp shader `onBeforeCompile` (WebGL2 sạch lỗi) với gợn sóng động, phản xạ Fresnel theo góc nhìn và lóa sáng specular theo hướng Mặt Trời / Mặt Trăng.
  - Mùa Mưa Bão (`monsoon`): giảm cường độ nắng (`* 0.68`), pha màu bầu trời/sương mù ẩm (`FogExp2.density -> 0.0115`), và nội suy mượt độ ướt mặt đường (`updateRoadWeatherWetness`) kéo `roughness` xuống **40%** so với mặt đường khô.
- **`src/game/visualIdentity.ts`:**
  - Nâng cấp `getGlassCurtainMaterial` chuẩn PBR phản chiếu môi trường `RoomEnvironment` (`metalness: 0.78`, `roughness: 0.22`, `envMapIntensity: 1.45`, tăng `emissive` ấm khi về đêm).

### 1.2. Mô hình Công trình & Đường xá Tự nối 3D (`VIS-MODEL-ROAD-2026.14`)
- **`src/game/models3d.ts`:**
  - Bổ sung vạch dừng xe (`stop lines`) phía trước vạch kẻ qua đường (`zebra crosswalks`) tại ngã ba (`t_junction`) và ngã tư (`crossroad`).
  - Tự nối bó vỉa lát gạch nhô cao `0.06` đơn vị (`ROAD_CURB_ELEVATION_UNITS`) theo 4 hướng lân cận `N/S/E/W` (`classifyRoadTopology`) cho `road_urban` và `road_ring`; gắn `group.userData.roadTopology`.
  - Xuất hàm `updateRoadWeatherWetness(wetness)` và `getCurrentRoadWeatherWetness()` điều biến toàn bộ cache vật liệu mặt đường (`roughness` giảm còn `40%`, tăng `metalness` và `envMapIntensity` khi mưa).
- **`src/game/models3dUrban.ts` & `src/game/models3dCivicInfra.ts`:**
  - `res_low`: cục nóng điều hòa mặt tiền, mái hiên vải bạt tầng trệt nghiêng, biển hiệu phát sáng nhẹ ban đêm.
  - `res_high`: lam đứng chắn nắng, sảnh khối đế kính cong, sân đỗ xe.
  - `com_office`: khung nhôm vách kính đứng, sân đỗ trực thăng phát sáng trên mái.
  - `agr_farm`: nhà màng vòm trắng (`greenhouse tunnel`).
  - `ind_factory`: mái răng cưa lấy sáng và hệ thống ống công nghiệp song song trên cao.
  - `research_institute`: cột radar và chảo thu phát trên mái.
  - `national_university`: mặt đồng hồ tháp phát sáng và cổng chào tri thức phía trước.

### 1.3. Phương tiện & Người đi bộ 3D tỷ lệ theo Dân số (`VIS-TRAFFIC-PED-2026.14B`)
- **`src/game/trafficPedestrians3d.ts` (mới):**
  - `InstancedTrafficSystem` (zero-GC, tối đa 320 xe):
    - Công thức mục tiêu: `TargetVehicles = Math.min(Cap_tier, 12 + Math.floor(TotalPopulation / 18))`.
    - Tỷ lệ 4 chủng loại chính xác: **45% xe máy** (sát làn phải `laneOffset: 0.78`), **30% ô tô con** (kính PBR + đèn pha/hậu đêm), **10% xe buýt**, **15% xe tải**.
    - Căn hướng tiến `+Z` khớp với tiếp tuyến spline (`Math.atan2(tangentX, tangentZ)`) và pitch leo cầu `-elev.pitch`.
    - Phát hiện cổng/gara công trình giáp đường (`findBuildingRoadPortals`), thu nhỏ mượt trong `0.35s` khi vào cổng (`distanceToPortal <= 0.35` ô) và tái xuất phát mượt từ cổng nguồn.
  - `InstancedPedestrianSystem` (zero-GC, tối đa 450 người đi bộ 3D):
    - Công thức mục tiêu: `TargetPedestrians = Math.min(PedCap_tier, 15 + Math.floor(TotalPopulation / 12))`.
    - Mô hình người 5 bộ phận đa màu sắc trang phục thường ngày & nón lá, bước chân động theo `sin(time * speed * 4.4 + phase)`.
    - Di chuyển dọc hai bên vỉa hè (`offset ±0.38` ô), vạch qua đường zebra, lối đi công viên `park`; vào cửa nhà mượt (`0.30s` scale-down khi `distanceToDoor <= 0.25` ô) và tái xuất phát từ cửa.
    - Tích hợp Frustum culling mỗi frame trước khi ghi ma trận `InstancedMesh`.

### 1.4. Động cơ Âm thanh Procedural Web Audio API & HUD (`SFX-AUDIO-2026.15`)
- **`src/game/soundEngine.ts` (mới) & `src/game/audio.ts` (re-export tương thích ngược):**
  - Tổng hợp 100% bằng Web Audio API (không dùng file âm thanh ngoài, độ trễ 0ms), tách 2 bus `sfxMasterGain` và `masterAmbienceGain`.
  - Đầy đủ SFX: xây dựng theo danh mục, nâng cấp (`playUpgrade`), phê duyệt chính sách (`playPolicyApprove`), giải tỏa (`playClearance`), **bíp trầm kép đồng bộ rung ngân sách (`playBudgetInsufficient` + `budgetInsufficientNonce`)**, tín hiệu cảnh báo (`playAlertSignal`).
  - Âm nền đô thị động 4 lớp: gió thiên nhiên, sóng sông điều biến LFO gần `elevation === -1`, tiếng người & giao thông tỷ lệ theo dân số/xe/người đi bộ/độ zoom camera, mưa `pink noise` + sấm xa ngắt quãng trong `monsoon`.
  - Mở khóa `AudioContext` ở thao tác đầu tiên, tự khôi phục khi `visibilitychange`, lưu `AudioSettings` vào `localStorage` (`dtvn_audio_settings_v1`).
- **`src/components/TopHudBar.tsx` & `src/App.tsx`:**
  - Nút tắt/bật âm thanh nhanh `🔊 / 🔇` ngay trên thanh HUD bên cạnh `Tiện ích [⚙]` (có phím tắt `[M]`).
  - Menu `Tiện ích [⚙]` nâng cấp bộ chọn 3 mức **Thấp / Trung bình / Cao** và 2 thanh trượt **Hiệu ứng (SFX)** & **Âm nền đô thị** (% trực quan).

---

## 2. Kết quả kiểm thử & xác minh

| Hạng mục | Lệnh / Công cụ | Kết quả |
| --- | --- | --- |
| Kiểm tra kiểu TypeScript | `npx tsc --noEmit` (`lint_applet`) | **PASS (0 lỗi)** |
| Unit tests 3D + Kinh tế/Quy tắc | `npx --yes tsx --test src/game/models3d.test.ts src/game/rules.test.ts` | **PASS 75/75 test (0 lỗi)** |
| Đóng gói production | `npm run build` (`compile_applet`) | **PASS** |
| Xác minh trình duyệt thực tế | Playwright (`1440×900`, Chromium) | **PASS (0 console error, 0 WebGL shader error)** |

- **Kiểm chứng số liệu thực tế trên viewport Playwright:**
  - Thành phố thử nghiệm `18/75 dân` (5 ô `res_low` × 15 dân — bảo toàn trần `LABOR02.0`):
    - `activeVehicleCount = 13` (`12 + floor(18/18) = 13`).
    - `activePedestrianCount = 16` (`15 + floor(18/12) = 16`).
    - `ambienceZone = "traffic"`.
  - Lưu trữ `localStorage`: `dtvn_graphics_quality_v1 = "high"`, `dtvn_audio_settings_v1 = {"muted":true,"sfxVolume":0.85,"ambientVolume":0.7}`.
  - Ảnh chụp đã kiểm tra: ban ngày (`r1-vis3d-day.png`), menu `Tiện ích [⚙]` (`r1-hud-settings.png`), mùa mưa bão (`r1-vis3d-monsoon.png`), khu dân cư có đường tự nối + vạch dừng + vạch zebra + xe cộ + người đi bộ (`r2-vis3d-populated.png`).
- **Lưu ý Git:** Thư mục dự án không có `.git` nên không tạo commit tự động.
