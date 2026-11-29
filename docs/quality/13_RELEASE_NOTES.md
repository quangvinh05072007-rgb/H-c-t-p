# 13 — Release Notes: SmartExam Professional 2026

> Cập nhật 29/11/2026: theo yêu cầu chủ ứng dụng, giáo viên tự đăng ký và dùng ngay, không cần mã mời. Những mục về `TEACHER_INVITE_CODE` dưới đây là ghi nhận lịch sử, đã được thay thế. Giữ mật khẩu giáo viên tối thiểu 8 ký tự, rate limit, chặn tự đăng ký Quản trị và kiểm tra quyền dữ liệu.

Phiên bản nâng cấp toàn diện về **Bảo mật, Độ chính xác Toán học, Giao diện Đa thiết bị, Khả năng Quan sát và Quy trình Vận hành** — giữ vững cam kết **100% thuật toán xác định, không tích hợp AI/LLM, không cần API Key, không thay đổi hay làm mất dữ liệu thật**.

---

## Bảo mật & Phân quyền (Security Hardening)
- **Khóa leo thang quyền Giáo viên khi tự đăng ký:** Tự đăng ký mặc định chỉ tạo tài khoản Học sinh; tài khoản Giáo viên yêu cầu mã mời bí mật cấu hình phía máy chủ (`TEACHER_INVITE_CODE`) đối chiếu bằng `crypto.timingSafeEqual` và mật khẩu tối thiểu 8 ký tự. Bổ sung trường nhập *Mã mời Giáo viên* trực tiếp trên màn hình Đăng ký (`src/pages/Login.tsx`).
- **Kích hoạt giới hạn tần suất đăng ký (`429 Too Many Requests`):** Sửa lỗi bộ đếm `regLimiter` trước đây không ghi nhận lượt thử, ngăn tạo tài khoản hàng loạt.
- **Cô lập dữ liệu chéo trường (`AND school_id = ?`):** Vá 7 điểm truy vấn nhạy cảm tại `questions.mjs`, `student.mjs` và `examsAndOmr.mjs`.
- **Chống CSRF bổ sung:** Kiểm tra chéo `Origin`/`Host` cho mọi yêu cầu API thay đổi trạng thái.
- **Chặn ZIP Bomb:** Giới hạn kích thước giải nén tối đa `80 MB` và tối đa `500` tệp khi nhập gói đề `.zip`.
- **Cứng hóa HTTP Headers & Cookie:** Thêm `Permissions-Policy: camera=(self), microphone=(), geolocation=()` và thuộc tính `Partitioned` cho cookie HTTPS.

## Độ chính xác Toán học & Dữ liệu
- **Loại bỏ số liệu giả trong Radar năng lực:** Học sinh chưa có lịch sử làm bài hiển thị trạng thái trung thực *"Chưa đủ dữ liệu"* thay vì các con số phần trăm gán cứng.
- **Sửa lỗi `-0` trong Interactive Math Lab (`src/utils/mathLabEngine.ts`):** Chuẩn hóa giá trị `-0` thành `0` khi tính điểm uốn hàm bậc ba, đưa bộ test pure-logic frontend lên **20/20 PASS**.

## Giao diện & Đáp ứng Đa thiết bị
- **Sửa lỗi vỡ bố cục Focus Strip trên điện thoại (`≤ 640px`):** Khắc phục xung đột độ ưu tiên CSS `.widget-card.sh-bento-focus` trong `src/student-ui.css`; xác minh `0px` tràn ngang trên cả `1440px`, `768px` và `390px` ở Light Mode & Dark Mode.
- **Chuẩn hóa nhãn sản phẩm & PWA:** Bỏ hậu tố `"AI"` trên giao diện hiển thị nội bộ, cập nhật `public/manifest.webmanifest` theo bảng màu 2026 (`#f9f9f8` / `#0d9488`) và icon `purpose: "any"`.

## Vận hành, Giám sát & Kiểm thử Tự động
- **Endpoint sức khỏe & truy vết sự cố:** Bổ sung `GET /api/health`, `GET /api/ready`, header `X-Request-Id` và định dạng lỗi JSON thống nhất `{ error, code, requestId }`.
- **Tự động build lại trên Windows (`Chay SmartExam.bat`):** Tự kiểm tra thời gian chỉnh sửa mã nguồn so với `dist/index.html` và đọc đúng cổng cấu hình.
- **Bộ cài OMR OpenCV truyền thống:** Thêm `tools/requirements-omr.txt`, `tools/setup-omr.bat` và `tools/setup-omr.sh`.
- **Kiểm thử & CI:** Sửa harness bị treo của `tests/breakthrough-core.test.mjs`, bổ sung suite `tests/security-hardening.test.mjs` (6 kịch bản bảo mật), tạo `.github/workflows/ci.yml` và `.env.example`, cập nhật lại toàn bộ `README.md` khớp thực tế.
