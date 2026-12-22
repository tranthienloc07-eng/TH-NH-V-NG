# Thịnh Vượng · VIS 1.0 · PROVISIONAL

Chờ Project Leader duyệt lại. Lệnh triển khai không kèm ảnh mới. Các giá trị dưới đây là đề xuất mỹ thuật cho sa bàn Việt Nam hiện đại, dựa trên định hướng miniature tilt-shift và bảng màu đang có. Không phải màu lấy mẫu từ ảnh.

## VIS-02.1 · Trước khi thay đổi đồ họa

Ngày 22/12/2026. Nhánh duy nhất trong git branch là * feat/vis-phase1-foundation. Git status trước khi thêm công cụ đo trả về “nothing to commit, working tree clean”. HEAD 18037f303cf4b3d4c738c0df0082b7d18154174e, tree c7d7cef202caf91a1ae0cdce8af06a8cbe2806b1. Dùng snapshot GitHub và metadata commit vì clone qua Git gặp lỗi chứng chỉ. Đã xác minh đối tượng git và git fsck.

Node 24.24.0, Three 0.187.0, Vite 8.4.5. Sau khi chạy npm run build, chạy node --import tsx scripts/vis-profile.mjs. Mẫu 8×8 gồm 16 ô lặp bốn lần, đô thị cấp 5, mùa khô. Gần bật detailed, xa tắt detailed. Một lượt màu ước tính theo mesh hiện và nhóm vật liệu, chưa tính bóng, hậu kỳ, cắt theo khung nhìn, xe hay địa hình. Dung lượng buffer tính các ArrayBuffer duy nhất của thuộc tính, chỉ mục và instance trong cảnh. Texture dùng nhánh Node không có DOM. Không quy đổi sang VRAM hay FPS.

| Mẫu | Draw ước tính | Tam giác | Geometry | Material | Texture | Instance | Byte buffer |
|---|---:|---:|---:|---:|---:|---:|---:|
| Gần | 2360 | 61424 | 193 | 154 | 132 | 0 | 282336 |
| Xa | 1976 | 49904 | 188 | 149 | 131 | 0 | 274352 |

JS chính 1.582.479 byte, gzip Node 422.040. Legacy 1.704.499 byte. TSC, 6 kiểm thử mô hình, 69 quy tắc và build đạt.

## VIS-01 · Ống kính và ánh sáng

- Góc nhìn 34° khi quy hoạch và 29° khi thưởng ngoạn. Ưu tiên nhận diện ô, nén phối cảnh nhẹ. Đặt dải nét qua mục tiêu camera. Chỉ mờ rìa khi ngắm, tự bỏ khi xây, xem dữ liệu hay zoom sát. HUD luôn ở lớp React.
- Nắng ấm #FFE6BF, bầu trời phản sáng #C5E5FF, ánh hắt từ đất #947B69. Ưu tiên đọc khối, bóng có chi tiết, bóng tiếp xúc ở chân tường. Độ tương phản tăng nhẹ sau ACES. Giữ chu kỳ hiện tại.

## VIS-03 · Quy ước chung

- Một ô rộng 3,2 đơn vị. Toàn bộ chi tiết nằm trong ±1,6 theo X và Z. Giữ cốt nền, đường vào và vị trí chọn. Nhà phố có nhịp hẹp, tầng khoảng 0,55–0,8, mái có chiều sâu. Chung cư mini thấp hơn tháp, khối đế thương mại nổi bật. Trường và viện chia nhịp dài. Nhà máy, xưởng và nông trại nhận diện qua mái và thiết bị. Giữ đường nét chính ở xa.
- Vữa kem #F4E3B2, vàng vôi #E7BC76, xanh bạc hà #91C5AF, ngói #A8382B, gỗ #895637, kính #0F766E, lam #326A83, đỏ son #B8372E. Mỗi công trình dùng nền dịu và một điểm nhấn. Màu chức năng y tế, hành chính, biển hiệu ưu tiên hơn màu biến thể.
- Roughness mục tiêu cho vữa 0,78–0,9, mái 0,65–0,85, sơn khung 0,5–0,7, kính 0,16–0,32. Giữ vật liệu kính chuyên dụng. Dùng chung vật liệu và atlas chữ tiếng Việt. Giảm vi chi tiết ở xa.
- Biến thể dựa trên tọa độ và loại công trình, không phụ thuộc thời gian, thứ tự dựng hay dân số. Chi tiết gắn vào khối nhà. Không thay hệ thống cảnh quan, giao thông, thời tiết, phím tắt, dữ liệu lưu hay luật chơi.
