# Thịnh Vượng · Báo cáo Phase 1 · Roadmap 1.0

**22/12/2026 · PASS cả ba cổng kỹ thuật · 52% lộ trình theo trọng số đã duyệt.** Phần hình ảnh và cảm giác điều khiển còn chờ duyệt bằng mắt. Không mở trình duyệt, không chơi thử, không dùng R hoặc Ctrl+R. Không có số đo FPS hay VRAM.

Nhánh cục bộ `feat/vis-phase1-foundation` xuất phát từ `18037f303cf4b3d4c738c0df0082b7d18154174e`. Do clone gặp lỗi chứng chỉ, đã dựng lại commit từ snapshot GitHub và metadata, kiểm tra hash tree, commit và git fsck. Cây làm việc sạch lúc bắt đầu. Không ghi vào main, không push hoặc triển khai web. Commit `f198a76` chốt VIS-02.1 trước khi sửa đồ họa, thêm `scripts/vis-profile.mjs` và `docs/VIS-PHASE1-STYLE-GUIDE.md`. Style Guide **PROVISIONAL** vì lệnh triển khai không kèm ảnh mới.

## 1. Checkpoint và tệp

| Mốc | Kết quả | Đã triển khai |
|---|---|---|
| 1A · 15% | PASS · `b458943` | VIS-01.1–8, nền VIS-02.8. Camera, chuyển góc nhìn, mờ rìa theo độ sâu, nắng, bóng mềm và tiếp xúc, AO, màu và HUD riêng. |
| 1B · 15% | PASS · `96e1cc3` | VIS-02.2–8. Instancing, gộp mesh tĩnh theo vật liệu trong từng ô, dùng chung vật liệu và atlas, LOD, giải phóng tài nguyên, DPR thích ứng, bốn mức chất lượng. |
| 1C · 22% | PASS · `2f026df` | VIS-03.1–8. Nhịp tầng, nhà ống và phố, chung cư mini và tháp đôi, chợ, thương mại, hành chính, giáo dục, y tế, nông trại và xưởng. Biển chữ Việt, biến thể theo loại và tọa độ. |

Các đường dẫn dưới đây tính từ gốc repo. Dấu ngoặc nhọn liệt kê các tệp cùng thư mục.

- **1A** `src/App.tsx`, `src/components/{CityViewport3D,TopHudBar}.tsx`, `src/game/{models3d,visLens,visLens.test}.ts`.
- **1B** `src/App.tsx`, `src/components/{CityViewport3D,TopHudBar}.tsx`, `src/game/{models3d,models3dUrban,visAtlas,visBatch,visBatch.test,visQuality,visualIdentity}.ts`.
- **1C** `src/game/{models3d,models3dCivicInfra,models3dUrban,visArchitecture,visArchitecture.test,visAtlas}.ts`.

## 2. VIS-02.1 · Cùng mẫu 64 ô

**Lượt vẽ ước tính giảm 47,4% ở gần và 48,9% ở xa.** Chi phí đi kèm là bộ đệm tăng 133,9% và 117,2% do hình học gộp và ma trận instance. Ở xa, 1C tăng 73 lượt so với 1B khi thêm chi tiết kiến trúc. Ở gần, một phần mức giảm đến từ việc bỏ cụm thiết bị mái đặt sai trên các mẫu có mái riêng.

| Chỉ số | Nền gần | 1B gần | 1C gần | Nền xa | 1B xa | 1C xa |
|---|---:|---:|---:|---:|---:|---:|
| Lượt vẽ màu ước tính | 2.360 | 1.372 | 1.242 | 1.976 | 936 | 1.009 |
| Tam giác | 61.424 | 61.448 | 58.532 | 49.904 | 44.368 | 49.212 |
| Geometry riêng biệt | 193 | 191 | 202 | 188 | 156 | 167 |
| Material riêng biệt | 154 | 155 | 162 | 149 | 136 | 140 |
| Texture riêng biệt | 132 | 133 | 133 | 131 | 131 | 131 |
| Nhóm / instance | 0 / 0 | 220 / 868 | 290 / 1.349 | 0 / 0 | 168 / 600 | 228 / 949 |
| Bộ đệm, byte | 282.336 | 585.284 | 660.360 | 274.352 | 515.632 | 595.840 |

| JS sau build, byte | Nền | 1A | 1B | 1C |
|---|---:|---:|---:|---:|
| Chính | 1.582.479 | 1.588.130 | 1.598.187 | 1.601.741 |
| Chính gzip Node | 422.040 | 424.229 | 427.626 | 429.350 |
| Legacy | 1.704.499 | 1.710.623 | 1.721.194 | 1.724.736 |

**Phương pháp.** Node 24.24.0, Three 0.187.0, Vite 8.4.5. Sau build chạy `node --import tsx scripts/vis-profile.mjs`. Cùng bố cục 8×8, 16 ô lặp bốn lần, cấp 5, mùa khô, gần bật detailed và xa tắt. Đếm mesh hiện hoặc nhóm vật liệu, nhân tam giác theo số instance, cộng ArrayBuffer duy nhất của thuộc tính, chỉ mục và ma trận. Texture dùng nhánh Node không DOM. Mẫu không gồm địa hình, xe, cắt khung hình, bóng và ba lượt toàn màn hình khi bật hậu kỳ. Chưa kết luận tốc độ khung hình.

**Vòng đời tài nguyên.** `memory.mjs` trong ZIP theo dõi sự kiện dispose ở năm chu kỳ dựng rồi tháo cùng mẫu gần. Ở nền, các cache chung giữ 193 geometry, 154 material và 132 texture, không có hàm nhả cuối trong phép đo. Ở 1C mỗi lần tháo giải phóng 65 geometry tạm và 290 InstancedMesh. Sau nhả viewport cuối, 462/462 geometry, 162/162 material, 133/133 texture và 1.450/1.450 InstancedMesh đã nhận dispose đúng một lần. Đã rà tĩnh việc đổi kích thước render target, nhả shadow map, pass, atlas và cache. Năm lần thay mô hình giả lập chưa xác nhận toàn bộ năm vùng WebGL thực.

## 3. Nhật ký cổng

| Mốc | tsc --noEmit | models3d.test.ts + test VIS | rules.test.ts | npm run build |
|---|---|---:|---:|---|
| Nền | 0 | 6/6 | 69/69 | PASS 17,55 s |
| 1A | 0 | 8/8 | ngoài cổng | PASS 15,65 s |
| 1B | 0 | 11/11 | 69/69 | PASS 20,59 s |
| 1C | 0 sau 1 lần sửa | 15/15 | 69/69 | PASS 18,13 s |

Mã thoát 0 là đạt. Chạy `node_modules/.bin/tsc --noEmit`, `node --import tsx --test src/game/models3d.test.ts src/game/vis*.test.ts` và `node --import tsx --test src/game/rules.test.ts`. Nền chỉ có sáu test mô hình. Cuối 1C có thêm chín test VIS. Không có test trượt hoặc bỏ qua trong các bộ đã chạy.

**Cầu dao.** 1C lần đầu gặp TS2349 tại models3dCivicInfra.ts do trùng tên fascia và TS2339 tại visArchitecture.test.ts do material có thể là mảng. Đổi tên cục bộ và xử lý cả hai kiểu trong một lần sửa. Cổng chạy lại thành công. Không revert. Log gốc nằm trong logs của ZIP. Vite cảnh báo chunk lớn hơn 500 kB, plugin legacy ghi đè target và cấu hình dùng __dirname. Không thêm dependency.

## 4. Tham số tinh chỉnh

| Mức | Bóng mặt trời | Mờ rìa / AO tối đa | Trần DPR |
|---|---:|---:|---:|
| Low | Tắt | 0 / 0 | 1 |
| Medium | 1.024 | 0 / 0 | 1 |
| High | 2.048 | 0,68 / 0,34 | 1,5 |
| Ultra | 3.072 | 1 / 0,48 | 2 |

- **CityViewport3D, visLens**. FOV quy hoạch 34°, thưởng ngoạn 29°, hệ số chuyển 9, tốc độ pan 6–36. Blur ngang và dọc 5 mẫu mỗi lượt, nửa kích thước mỗi chiều. AO 8 mẫu độ sâu. Khoảng cách ≤16 tắt, ≥36 đủ cường độ. Chỉ bật ở Thưởng ngoạn với công cụ xem, không heatmap, máy tính tương thích EXT_color_buffer_float. HUD React nằm ngoài hậu kỳ.
- **Ánh sáng**. Nắng #FFE6BF, trời #C5E5FF, đất #947B69. Hệ số ban ngày tối đa 1,21 và 1,13 theo chu kỳ cũ. PCF bán kính 2,25, bias −0,00028, normal bias 0,025. ACES, bão hòa 1,045 và tương phản 1,025 khi hậu kỳ chạy.
- **visQuality, visBatch**. LOD theo khoảng cách camera đến tâm, xa trên 92, gần dưới 80, Low luôn xa. DPR biến thiên 70–100% trần, bước 10%, cửa sổ 1,2 s. Giảm sau hai cửa sổ trên 24 ms, tăng sau bốn cửa sổ dưới 18,5 ms. Cảm ứng giới hạn 1. Software GL cố định 1, tắt bóng mặt trời và hậu kỳ. Ultra và góc nhìn chỉ áp dụng trong phiên để giữ nguyên lưu trữ.
- **visArchitecture, visAtlas**. Ô rộng 3,2. Nhà ống 3–4 tầng, chung cư mini 5–6 tầng. Năm biến thể, atlas 16 biển. Kem #F4E3B2, vàng #E7BC76, bạc hà #91C5AF, ngói #A8382B, gỗ #895637, kính #0F766E, lam #326A83, son #B8372E. Sơn khung mới roughness 0,63.

## 5. Bảy tiêu chí nghiệm thu

| Tiêu chí | Bằng chứng và phần còn chờ |
|---|---|
| 1. Cảm giác sa bàn | Camera và dải nét đã có. Chờ duyệt chiều sâu, quầng mờ và bóng. |
| 2. Bản sắc Việt Nam | Có mái, lam, biển Việt, chợ và công trình công cộng. Chờ duyệt mỹ thuật. |
| 3. Hạn chế lặp | Kiểm thử 19 loại, năm biến thể, hai LOD, ô kề khác mã và dựng lại ổn định. Cần nhìn dãy phố ở xa. |
| 4. Dễ thao tác khi xây | Test logic tắt mờ khi xây, zoom sát, bật heatmap đạt. Chờ thử thao tác và độ chính xác chọn ô. |
| 5. Tắt được hiệu ứng nặng | Có công tắc góc nhìn và bốn mức đồ họa. Test ngưỡng đạt. Chưa chạy trình điều khiển GPU. |
| 6. So sánh cùng bản đồ | Đạt cho mẫu tĩnh cùng bố cục. Chưa đo FPS, VRAM hoặc thời gian khung hình thật. |
| 7. Giữ nguyên gameplay | 69/69 quy tắc. Diff sạch với economy, simulation, constants, types, rules, gridSnapping, keyboardInput, useGameHotkeys và canvas2dFallback. Diff App chỉ nối UI đồ họa. |

Cả tám hệ thống kinh tế, dân số, an sinh, ngân hàng, liên vùng, mở khóa, chi phí và kết thúc ván đều giữ nguyên. Không sửa LocalStorage, save, phím đặc biệt, VIS-04–07 hoặc gói FIX.

**Ghi chú FIX · ưu tiên trung bình.** Không ghi nhận lỗi gameplay hoặc lưu mới trong phiên. Các rủi ro đã biết từ kiểm toán trước gồm khởi động lại và báo lưu sai (FIX-CRITICAL-01), tiền gửi và quyết toán (FIX-ECON-01), thế chấp và điều phối liên vùng (FIX-REGION-01). Chưa kiểm tra lại hay sửa các lỗi này.

## 6. Duyệt bằng mắt trong ba phút

Trên bản thử có sẵn đô thị, không dùng phím khởi động lại.

- **0–60 giây**. Tiện ích → Góc nhìn → Thưởng ngoạn. Chọn High, nhìn chợ và nhà ống, xoay nhẹ, kiểm tra nét ở tâm, HUD, bóng chân nhà và chữ hai mặt phố.
- **60–120 giây**. Zoom sát, chọn công cụ xây, rê ô xem trước, bật heatmap. Kiểm tra hết mờ, đúng ô, nhà không vượt ranh và không đổi dáng khi trở về.
- **120–180 giây**. Đổi Low → Medium → High → Ultra, kéo xa rồi về gần. So độ rõ mái, chuyển LOD và giật hình. Quan sát đổi vùng trên ván thử nếu có sẵn.

## 7. Khôi phục

Để xem nguyên trạng nền mà giữ nguyên nhánh, chạy `git switch --detach 18037f303cf4b3d4c738c0df0082b7d18154174e`. Trở lại bằng `git switch feat/vis-phase1-foundation`. Để hoàn tác toàn bộ Phase 1 bằng commit mới, chỉ chạy trên nhánh riêng sạch ngay tại commit báo cáo, trước khi có thay đổi tiếp theo.

```sh
git switch feat/vis-phase1-foundation
git revert --no-commit 18037f303cf4b3d4c738c0df0082b7d18154174e..HEAD
git commit -m "revert(vis): restore pre-phase-1 baseline"
```
