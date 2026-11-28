# 11 — Review Round 3: UX, Responsive, PWA & Operations Self-Review

> **Tuyên bố minh bạch:** Đây là **tự phản biện theo vai trò (Role-Based Self-Review)** đảm nhiệm góc nhìn Senior UI/UX Designer, QA Automation Engineer và DevOps Engineer, không phải nghiệm thu bên ngoài.

---

## 1. Trải nghiệm Giao diện & Đáp ứng Đa thiết bị

- **Tính nhất quán Quiet Chrome 2026:** Toàn bộ màn hình Đăng nhập, Học sinh (Bento Dashboard), Giáo viên (Tổng quan, Lớp học, Kho đề) và Quản trị (Ngân hàng câu hỏi, Nhập đề) tuân thủ bảng màu trung tính `#F9F9F8`/`#0C0C0E`, bề mặt `#FFFFFF`/`#18181C`, viền mảnh `1px`, nút chính mực đen/trắng tương phản cao và điểm nhấn xanh ngọc `#0D9488`/`#2DD4BF`.
- **Phát hiện & Sửa triệt để lỗi Mobile thực tế:** Kiểm tra trực quan ảnh chụp ở `390×844` đã bắt được lỗi CSS specificity làm Focus Strip ép ngang đè chữ trên điện thoại; sau khi sửa và chụp xác minh lại, cả màn hình Học sinh và Giáo viên trên Mobile đều sạch đẹp, `0px` tràn ngang (`scrollWidth === 390`).
- **PWA & Cài đặt màn hình chính:** `public/manifest.webmanifest` đã đồng bộ màu nền/chủ đề 2026 và tách đúng `purpose: "any"`; không cache dữ liệu điểm hay đề thi nhạy cảm ở Service Worker.

---

## 2. Vận hành, Khởi chạy & Bảo trì Lâu dài

- **Khởi chạy 1 chạm trên Windows (`Chay SmartExam.bat`):** Đã nâng cấp để tự động so sánh thời gian chỉnh sửa của `src/`, `shared/`, `public/`, `index.html`, `package.json`, `vite.config.ts` với `dist/index.html` — tự động build lại khi mã nguồn mới hơn bản dựng cũ, và tự đọc cổng thực tế từ `config.local.json`/`config.json`/`PORT`.
- **Triển khai OMR OpenCV truyền thống (`tools/`):** Đã chuẩn bị đầy đủ `tools/requirements-omr.txt` (ghim phiên bản `opencv-python-headless` và `numpy`), `tools/setup-omr.bat` (Windows) và `tools/setup-omr.sh` (Linux/macOS) tạo môi trường `.venv-omr` tách biệt, hoàn toàn không dùng AI OCR.
- **Giám sát vận hành:** Có sẵn `GET /api/health` và `GET /api/ready` cho công cụ giám sát hoặc Docker/systemd healthcheck; mọi yêu cầu đều có `X-Request-Id` để tra cứu log nhanh khi giáo viên báo sự cố.
- **Cổng kiểm soát chất lượng tự động (CI):** Đã tạo `.github/workflows/ci.yml` chạy `typecheck` → 20 test frontend → 123 test server/shared/security/reliability → `npm run build` → kiểm tra gói bundle → audit phụ thuộc production.
