# SmartExam

Nền tảng tự học, luyện đề, kiểm tra và quản lý giảng dạy **Toán THPT** theo **Chương trình GDPT 2018** và **cấu trúc đề thi Tốt nghiệp THPT từ 2025** (12 câu trắc nghiệm · 4 câu Đúng/Sai · 6 câu Trả lời ngắn · 90 phút).

SmartExam chạy hoàn toàn cục bộ trên **Node.js 22 + SQLite**, chấm điểm và sinh đề bằng thuật toán xác định. OCR tiếng Việt chạy cục bộ để tìm ranh giới câu trên PDF scan; công thức và hình giữ bằng ảnh gốc để giáo viên đối chiếu. Không gọi AI/LLM bên ngoài, không cần API Key và không gửi đề thi hay dữ liệu học sinh ra dịch vụ bên ngoài.

---

## Vai trò trong hệ thống (3 vai trò)

- **Quản trị nội dung (`admin`):** Quản lý Ngân hàng câu hỏi (KaTeX, MathLive, TipTap), duyệt/ẩn/khôi phục câu hỏi, nhập đề từ Word (`.docx` giữ nguyên công thức Equation OMML), PDF có chữ hoặc PDF scan qua OCR cục bộ, Excel/CSV, văn bản hoặc gói `.zip`/`.json`, quản lý bài tự học và chương trình chuyên đề.
- **Giáo viên (`teacher`):** Quản lý lớp học (mã tham gia lớp), tạo đề theo ma trận THPT 2025, trộn nhiều mã đề công bằng, xuất Word/PDF để in, giao bài cho lớp, chấm phiếu tô OMR bằng OpenCV truyền thống, xem Bản đồ nhiệt lỗ hổng 2D và giao bài củng cố 1 chạm, lập báo cáo định kỳ xuất Excel.
- **Học sinh (`student`):** Bảng điều khiển Bento tập trung nhiệm vụ ưu tiên, Tự học theo chuyên đề kết hợp Phòng thí nghiệm Toán tương tác (Math Lab), Luyện đề & Thi thử 90 phút, Luyện vô hạn theo biến thể tham số có 3 mức gợi ý, Phòng thi chống mất bài khi rớt mạng, Sổ tay lỗi sai ôn tập giãn cách (Leitner).

---

## Cài đặt & Khởi chạy nhanh

### Yêu cầu
- **Node.js 22.13 trở lên** (khuyến nghị bản LTS từ [nodejs.org](https://nodejs.org)). Không cần cài cơ sở dữ liệu ngoài.

### Cách 1: Chạy 1 chạm trên Windows
Bấm đúp tệp **`Chay SmartExam.bat`**. Script sẽ tự động:
1. Cài đúng phiên bản thư viện từ `package-lock.json` nếu chưa có công cụ build.
2. Kiểm tra mã nguồn và tự động build lại nếu có thay đổi mới hơn `dist/index.html`.
3. Khởi động máy chủ trên cổng cấu hình (mặc định `4700`) và mở trình duyệt.

### Cách 2: Dòng lệnh (Linux / macOS / Windows)
```bash
npm ci
npm run build
npm start
```

Học sinh có thể tự đăng ký. Theo mặc định, giáo viên cũng có thể tự đăng ký với mật khẩu từ 8 ký tự. Trường có thể bật chế độ yêu cầu mã mời giáo viên. Tài khoản Quản trị được tạo bằng lệnh khởi tạo trên máy chủ.

### Cấu hình biến môi trường (`.env.example`)
- `PORT`: Cổng chạy máy chủ (mặc định `4700`, môi trường phát triển/xem trước có thể đặt `3000`).
- `ADMIN_PASSWORD`: Mật khẩu dành cho lệnh khởi tạo quản trị hoặc dữ liệu mẫu.
- `SMARTEXAM_DEMO=true`: Bật dữ liệu và nút đăng nhập mẫu ngoài production. Máy chủ chỉ tạo dữ liệu trên cơ sở dữ liệu trống.
- `VITE_ENABLE_DEMO`: Để trống hoặc `false` khi triển khai thật.
- `SMARTEXAM_TEACHER_REGISTRATION`: `open` cho phép giáo viên tự đăng ký, `invite` yêu cầu `SMARTEXAM_TEACHER_INVITE_CODE` dài 12–256 ký tự.
- `dataDir` trong `config.local.json`: Thư mục SQLite và bản sao lưu. Có thể dùng đường dẫn tuyệt đối hoặc đường dẫn tương đối tính từ thư mục dự án.


### Tạo tài khoản quản trị đầu tiên

Khi triển khai với cơ sở dữ liệu thật chưa có tài khoản quản trị, đặt `SMARTEXAM_ADMIN_USERNAME`, `SMARTEXAM_ADMIN_NAME` và `ADMIN_PASSWORD` trong môi trường máy chủ rồi chạy `npm run init-admin`. Lệnh chỉ tạo quản trị đầu tiên, dùng chung thư mục dữ liệu với `npm start` và từ chối ghi đè tài khoản. Sau khi khởi tạo thành công, xóa mật khẩu khỏi cấu hình môi trường.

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
- **Sao lưu tự động.** SQLite tự động sao lưu vào thư mục `backups/` bên trong `dataDir` khi khởi động và mỗi 6 giờ (giữ 14 bản). Để khôi phục, dừng máy chủ, chạy `npm run restore -- "đường-dẫn-bản-sao.db"` rồi khởi động lại. Lệnh kiểm tra bản sao lưu, khôi phục vào thư mục dữ liệu của máy chủ và giữ lại bản SQLite cũ nếu có. Thêm đường dẫn đích sau bản sao lưu để khôi phục thử vào vị trí riêng.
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

## Nhập Word cũ và PDF scan

- Word: Equation/Office Math vẫn thành công thức có thể sửa. MathType cũ được giữ bằng ảnh xem trước; hình WMF/EMF được chuyển sang PNG. Đối chiếu công thức ảnh với file gốc trước khi lưu. Muốn sửa cấu trúc MathType, chuyển sang Office Math trong Word.
- PDF scan: bật **Đọc PDF scan tại máy chủ** (tối đa 8 trang/lần). OCR và bộ ngôn ngữ đã nằm trong dependency cài bằng `npm ci`, không tải mô hình từ Internet khi đọc đề. Công thức/hình được giữ trong ảnh cắt; giáo viên kiểm tra ranh giới, loại câu và nhập đáp án. Không tự đoán đáp án từ OCR. Nếu phát hiện thiếu/trùng số câu theo tiêu đề phần, hệ thống từ chối thay vì bỏ câu.
- Có tiến độ, hủy, đọc lại và mở tác vụ gần đây sau khi tải lại trang. Nháp chỉnh sửa lưu riêng theo tài khoản; có nút **Lưu bản nháp ngay**.
- Bảng đáp án hỗ trợ số thập phân dấu chấm/phẩy, phân số và Đúng/Sai. Ưu tiên số câu gốc sau khi đổi thứ tự; câu trùng số cần được xử lý, không tự ghép vào câu đầu tiên.
- Lần thử lại thao tác lưu của cùng tác vụ trả về đề đã tạo; không nhân đôi đề hoặc câu hỏi. Các câu còn thiếu hình/công thức, đáp án hoặc chưa đối chiếu nguồn không được tự duyệt thành đề thi.

Chi tiết nghiệm thu: [Import upgrade 2026-11-29](docs/quality/IMPORT_UPGRADE_20261129.md).

## Tải đề Word và PDF A4

Mở đề trong **Kho đề**, chọn **Tải đề thi**, rồi chọn mã đề và nội dung tệp. **Bản phát học sinh** là lựa chọn mặc định. **Bản có đáp án** thêm bảng đáp án. **Bản có lời giải** thêm lời giải đã soạn. Word giữ công thức Equation để chỉnh sửa, còn PDF đặt mã đề ở chân từng trang để tiện soạn bộ in.
