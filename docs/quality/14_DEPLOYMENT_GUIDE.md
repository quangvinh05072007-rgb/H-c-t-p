# 14 — Deployment, Backup & Operations Guide

Hướng dẫn cài đặt, cấu hình bảo mật, sao lưu – khôi phục và vận hành SmartExam ổn định lâu dài cho trường học hoặc lớp luyện thi.

---

## 1. Yêu cầu Hệ thống

- **Node.js:** Phiên bản **`22.13+`** (khuyến nghị Node.js 22 LTS — tích hợp sẵn `node:sqlite`, không cần cài PostgreSQL/MySQL hay công cụ biên dịch C++).
- **Hệ điều hành:** Windows 10/11, Ubuntu/Debian Linux, hoặc macOS.
- **Tùy chọn (chỉ khi dùng Chấm phiếu tô OMR):** Python `3.10+` để cài đặt OpenCV truyền thống qua script trong thư mục `tools/`.

---

## 2. Cấu hình Biến Môi trường (`.env`)

Sao chép `.env.example` và thiết lập các biến sau trước khi vận hành thực tế:

| Biến môi trường | Ý nghĩa | Giá trị khuyến nghị Production |
|---|---|---|
| `PORT` | Cổng lắng nghe của máy chủ HTTP | `4700` (mặc định Windows) hoặc cổng reverse proxy |
| `TEACHER_INVITE_CODE` | Mã mời bí mật để cho phép đăng ký tài khoản Giáo viên mới | Chuỗi ngẫu nhiên mạnh ≥ 16 ký tự (hoặc để trống để tắt hẳn tự đăng ký Giáo viên) |
| `ADMIN_PASSWORD` | Mật khẩu khởi tạo/đặt lại tài khoản `admin` (khi seed ban đầu) | Chuỗi mật khẩu mạnh ≥ 12 ký tự |
| `VITE_ENABLE_DEMO` | Hiện nút đăng nhập nhanh tài khoản mẫu | **Để trống hoặc `false` trên production** |

> **Lưu ý:** Không có bất kỳ biến API Key AI nào — SmartExam chạy hoàn toàn nội bộ.

---

## 3. Khởi chạy Nhanh

### 3.1 Trên Windows (1 chạm cho giáo viên / phòng tin học)
1. Cài Node.js 22 LTS.
2. Bấm đúp tệp **`Chay SmartExam.bat`**.
3. Script tự động:
   - Cài thư viện nếu thiếu `node_modules/`.
   - Kiểm tra ngày sửa đổi mã nguồn (`src/`, `shared/`, `public/`, `index.html`, `package.json`, `vite.config.ts`) so với `dist/index.html` và tự động chạy `npm run build` nếu mã nguồn mới hơn.
   - Đọc cổng từ `PORT` hoặc `config.local.json` / `config.json` (mặc định `4700`), khởi chạy máy chủ và mở trình duyệt.

### 3.2 Trên Linux / macOS / Máy chủ VPS
```bash
npm install
npm run build
TEACHER_INVITE_CODE="ma-moi-bi-mat-cua-truong" PORT=4700 npm start
```
Khuyến nghị đặt sau **Nginx** hoặc **Caddy** có chứng chỉ HTTPS (Let's Encrypt) để bảo vệ phiên đăng nhập và kích hoạt cài đặt PWA cho học sinh.

---

## 4. Cài đặt Tùy chọn Chấm phiếu OMR (OpenCV Truyền thống — Không dùng AI)

- **Windows:** chạy `tools\setup-omr.bat`
- **Linux / macOS:** chạy `bash tools/setup-omr.sh`

Script sẽ tạo môi trường ảo riêng `.venv-omr` và cài đặt đúng các gói ghim phiên bản trong `tools/requirements-omr.txt` (`opencv-python-headless`, `numpy`).

---

## 5. Giám sát Sức khỏe (Health & Readiness Checks)

- **Liveness:** `GET /api/health` → trả `200 OK` cùng `uptimeSec` và `timestamp`.
- **Readiness:** `GET /api/ready` → kiểm tra kết nối và truy vấn bảng `users` trong SQLite; trả `200 OK` khi sẵn sàng hoặc `503 Service Unavailable` khi lỗi DB.
- **Truy vết sự cố:** Mọi phản hồi lỗi đều chứa `requestId` khớp với header `X-Request-Id` và nhật ký máy chủ `[requestId]`.

---

## 6. Sao lưu & Khôi phục Dữ liệu (`data/smartexam.db`)

- **Sao lưu tự động:** Máy chủ tự tạo bản sao lưu an toàn vào thư mục `data/backups/` khi khởi động và định kỳ mỗi 6 giờ (lưu xoay vòng 14 bản gần nhất).
- **Sao lưu ngoại vi khuyến nghị:** Cuối mỗi tuần, sao chép thư mục `data/backups/` sang ổ cứng rời hoặc bộ nhớ đám mây riêng của trường.
- **Quy trình khôi phục khi sự cố:**
  1. Dừng máy chủ SmartExam hoàn toàn.
  2. Sao chép file `data/smartexam.db` hiện tại ra một bản dự phòng tạm (`smartexam.db.broken`).
  3. Sao chép bản sao lưu gần nhất trong `data/backups/` đè lên `data/smartexam.db` (xóa các tệp `-wal` và `-shm` cũ nếu còn tồn tại).
  4. Khởi động lại máy chủ và kiểm tra `GET /api/ready` trả về `200 OK`.
