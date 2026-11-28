# SmartExam

Nền tảng tự học, luyện đề, kiểm tra và quản lý giảng dạy **Toán THPT** theo **Chương trình GDPT 2018** và **cấu trúc đề thi Tốt nghiệp THPT từ 2025** (12 câu trắc nghiệm · 4 câu Đúng/Sai · 6 câu Trả lời ngắn · 90 phút).

SmartExam chạy hoàn toàn cục bộ trên **Node.js 22 + SQLite**, sử dụng **100% thuật toán toán học xác định** (không tích hợp AI/LLM, không yêu cầu API Key, không gửi đề thi hay dữ liệu học sinh ra dịch vụ bên ngoài).

---

## Vai trò trong hệ thống (3 vai trò)

- **Quản trị nội dung (`admin`):** Quản lý Ngân hàng câu hỏi (KaTeX, MathLive, TipTap), duyệt/ẩn/khôi phục câu hỏi, nhập đề từ Word (`.docx` giữ nguyên công thức Equation OMML), PDF có chữ, Excel/CSV, văn bản hoặc gói `.zip`/`.json`, quản lý bài tự học và chương trình chuyên đề.
- **Giáo viên (`teacher`):** Quản lý lớp học (mã tham gia lớp), tạo đề theo ma trận THPT 2025, trộn nhiều mã đề công bằng, xuất Word/PDF để in, giao bài cho lớp, chấm phiếu tô OMR bằng OpenCV truyền thống, xem Bản đồ nhiệt lỗ hổng 2D và giao bài củng cố 1 chạm, lập báo cáo định kỳ xuất Excel.
- **Học sinh (`student`):** Bảng điều khiển Bento tập trung nhiệm vụ ưu tiên, Tự học theo chuyên đề kết hợp Phòng thí nghiệm Toán tương tác (Math Lab), Luyện đề & Thi thử 90 phút, Luyện vô hạn theo biến thể tham số có 3 mức gợi ý, Phòng thi chống mất bài khi rớt mạng, Sổ tay lỗi sai ôn tập giãn cách (Leitner).

---

## Cài đặt & Khởi chạy nhanh

### Yêu cầu
- **Node.js 22.13 trở lên** (khuyến nghị bản LTS từ [nodejs.org](https://nodejs.org)). Không cần cài cơ sở dữ liệu ngoài.

### Cách 1: Chạy 1 chạm trên Windows
Bấm đúp tệp **`Chay SmartExam.bat`**. Script sẽ tự động:
1. Cài đặt thư viện nếu chưa có `node_modules/`.
2. Kiểm tra mã nguồn và tự động build lại nếu có thay đổi mới hơn `dist/index.html`.
3. Khởi động máy chủ trên cổng cấu hình (mặc định `4700`) và mở trình duyệt.

### Cách 2: Dòng lệnh (Linux / macOS / Windows)
```bash
npm install
npm run build
TEACHER_INVITE_CODE="ma-moi-giao-vien-cua-ban" npm start
```

### Cấu hình biến môi trường (`.env.example`)
- `PORT`: Cổng chạy máy chủ (mặc định `4700`, môi trường phát triển/xem trước có thể đặt `3000`).
- `TEACHER_INVITE_CODE`: Mã mời bí mật để cho phép đăng ký tài khoản Giáo viên mới (nếu để trống, tự đăng ký chỉ cho phép vai trò Học sinh để tránh leo thang đặc quyền).
- `ADMIN_PASSWORD`: Mật khẩu quản trị khi khởi tạo dữ liệu ban đầu.
- `VITE_ENABLE_DEMO`: Để trống hoặc `false` khi triển khai thật.

---

## Chấm phiếu OMR (Tùy chọn — OpenCV truyền thống, không dùng AI)

Nếu cần chấm ảnh phiếu tô trắc nghiệm trên máy chủ, cài đặt môi trường Python/OpenCV độc lập:
- **Windows:** chạy `tools\setup-omr.bat`
- **Linux / macOS:** chạy `bash tools/setup-omr.sh`

Danh sách thư viện được ghim phiên bản tại `tools/requirements-omr.txt`.

---

## Vận hành, Giám sát & Sao lưu

- **Kiểm tra sức khỏe dịch vụ:**
  - `GET /api/health` — Kiểm tra tiến trình hoạt động (`uptimeSec`, `timestamp`).
  - `GET /api/ready` — Kiểm tra sẵn sàng cơ sở dữ liệu SQLite (`200` khi sẵn sàng, `503` khi lỗi).
  - Mọi yêu cầu/phản hồi lỗi đều gắn `X-Request-Id` để tra cứu nhật ký sự cố.
- **Sao lưu tự động:** Cơ sở dữ liệu `data/smartexam.db` tự động sao lưu vào `data/backups/` khi khởi động và định kỳ mỗi 6 giờ (giữ 14 bản). Để khôi phục: dừng máy chủ, sao chép bản sao lưu đè lên `data/smartexam.db` và khởi động lại.
- **Mất mạng & PWA:** Cài đặt ứng dụng (PWA) yêu cầu HTTPS hoặc `localhost`. Trong phòng thi, đáp án của học sinh được lưu cục bộ tức thì vào `localStorage` và tự động đồng bộ lại khi có mạng (giữ mở tab làm bài).

---

## Lệnh phát triển & Kiểm thử

- `npm run dev` — Khởi chạy chế độ phát triển (API + Vite).
- `npm run typecheck` — Kiểm tra kiểu TypeScript.
- `npm run build` — Đóng gói bản production vào `dist/`.
- `npx tsx --test "src/utils/*.test.ts"` — Chạy bộ kiểm thử đơn vị thuần toán học & logic frontend (20/20).
- `node tests/bench/bench.mjs` — Đo độ chính xác bộ nhập đề (704 câu trên 11 định dạng) & phân loại chuyên đề.
- Xem quy trình kiểm thử CI đầy đủ tại `.github/workflows/ci.yml` và toàn bộ bộ hồ sơ nghiệm thu chất lượng tại thư mục `docs/quality/` (16 báo cáo từ `00_BASELINE_AUDIT.md` đến `15_FINAL_ACCEPTANCE.md`).

---

## Cấu trúc Mã nguồn

```text
shared/         Lõi thuần JavaScript dùng chung client & server (chấm điểm, sinh đề, chẩn đoán, OMML/Word/Excel/PDF, kiểm chứng biểu thức)
server/         Máy chủ node:http, SQLite (node:sqlite), bảo mật, phân quyền, API routes theo module
src/            Giao diện React + TypeScript (Thiết kế Quiet Chrome 2026 — Học sinh, Giáo viên, Quản trị)
tools/          Công cụ chấm phiếu OMR OpenCV truyền thống và script cài đặt
tests/          Bộ kiểm thử tự động (node:test) cho bảo mật, toán học, nhập đề, chịu tải và độ tin cậy
docs/quality/   Hồ sơ kiểm định & nghiệm thu chất lượng (16 tài liệu chuẩn hóa)
```

### Vận hành production và kiểm thử

- Sao chép `.env.example` thành `.env` (backend tự nạp khi khởi động); dùng `NODE_ENV=production` với dữ liệu thật và không chạy seed/reset mẫu. Bật demo giao diện chỉ bằng `VITE_ENABLE_DEMO=true` khi build bản thử nghiệm.
- `npm test` và CI chạy cùng tập test hiện hành; `npm run test:all` chạy thêm test lịch sử, chưa được coi là quality gate.
- CI tạm không dùng npm cache vì kho hiện chỉ có `bun.lock`; cần bổ sung lockfile npm được tạo/kiểm chứng hoặc thống nhất Bun để có cài đặt tái lập hoàn toàn.
- Bản đồng bộ muộn của bài tự chốt trong cửa sổ 15 phút chỉ được lưu để giáo viên duyệt, không tự sửa điểm. Giữ bản nháp nếu chưa có biên nhận; PWA chưa hỗ trợ tải lại phòng thi hoàn toàn ngoại tuyến.
