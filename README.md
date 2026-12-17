# Thịnh Vượng — 3D Vietnam City Builder (Desktop App)

Dự án đã được thiết lập đầy đủ cấu trúc thư mục (`electron/`, `desktop/`, `.github/workflows/`) để tải từ GitHub về máy và chạy hoặc đóng gói thành **Desktop App** (Windows `.exe`, macOS `.dmg`, Linux `.AppImage`).

## Cấu trúc thư mục Desktop App

- `electron/main.cjs` — Tiến trình chính của Electron (tải `dist/` qua giao thức `app://` bảo mật, hỗ trợ WebGL 3D mượt mà, giữ lưu trữ cục bộ).
- `electron/preload.cjs` — Cầu nối `contextBridge` an toàn giữa Desktop App và giao diện React.
- `desktop/electron-builder.yml` — Cấu hình đóng gói bộ cài đặt `.exe`, `.dmg`, `.AppImage`.
- `desktop/setup-desktop.mjs` — Script cài đặt nhanh Electron và công cụ đóng gói trên máy cá nhân.
- `desktop/start-desktop.bat` / `desktop/start-desktop.sh` — File khởi chạy nhanh Desktop App bằng một lần mở.
- `desktop/resources/` — Biểu tượng ứng dụng (`icon.png`, `icon.svg`).
- `.github/workflows/build-desktop.yml` — Tự động build bộ cài đặt Desktop App trên GitHub Actions.

## Cách tải từ GitHub về chạy thành Desktop App

### Cách 1: Tải mã nguồn từ GitHub về máy (Windows / macOS / Linux)

1. Tải repository từ GitHub về thư mục trên máy:
   ```bash
   git clone <URL_GITHUB_CUA_BAN>
   cd <TEN_THU_MUC_DU_AN>
   ```
   *(Hoặc tải file ZIP từ GitHub rồi giải nén vào một thư mục).*

2. Cài đặt thư viện dự án và công cụ Desktop App:
   ```bash
   npm install
   npm run desktop:setup
   ```

3. Chạy ngay dưới dạng Desktop App:
   - **Windows**: mở file `desktop/start-desktop.bat` (hoặc chạy `npm run desktop:dev`).
   - **macOS / Linux**: chạy `./desktop/start-desktop.sh` (hoặc `npm run desktop:dev`).

4. Đóng gói thành file cài đặt độc lập (xuất ra thư mục `release/`):
   ```bash
   npm run desktop:build
   ```

### Cách 2: Build tự động trên GitHub để tải trực tiếp file cài đặt

1. Đẩy code lên GitHub repository của bạn.
2. Vào tab **Actions** trên GitHub, chọn workflow **Build Desktop App** và bấm **Run workflow** (hoặc đẩy tag phiên bản dạng `v1.0.0`).
3. Sau khi hoàn tất, tải trực tiếp file cài đặt cho Windows (`.exe`), macOS (`.dmg`), hoặc Linux (`.AppImage`) tại mục **Artifacts**.
