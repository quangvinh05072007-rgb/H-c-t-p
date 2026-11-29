# 04 — Security Audit & Hardening Report

> Cập nhật 29/11/2026: theo yêu cầu chủ ứng dụng, giáo viên tự đăng ký và dùng ngay, không cần mã mời. Những mục về `TEACHER_INVITE_CODE` dưới đây là ghi nhận lịch sử, đã được thay thế. Giữ mật khẩu giáo viên tối thiểu 8 ký tự, rate limit, chặn tự đăng ký Quản trị và kiểm tra quyền dữ liệu.

Báo cáo ghi nhận các phát hiện bảo mật từ kiểm tra mã nguồn trực tiếp và kết quả xác minh tự động sau khi khắc phục (xem bộ test `tests/security-hardening.test.mjs`).

---

## 1. Bảng tổng hợp lỗ hổng & Trạng thái khắc phục

| ID | Mức độ | Hạng mục | Thực trạng trước nâng cấp | Biện pháp khắc phục đã triển khai | Xác minh |
|---|---|---|---|---|---|
| SEC-01 | **P0 (Critical)** | Leo thang đặc quyền khi tự đăng ký giáo viên (`POST /api/register`) | Người dùng bất kỳ có thể tự gửi `{ role: "teacher" }` để sở hữu quyền Giáo viên không qua kiểm duyệt. | Mặc định chỉ cho phép tự đăng ký `student`. Đăng ký `teacher` bị chặn (`403`) trừ khi máy chủ có cấu hình `TEACHER_INVITE_CODE` (hoặc `config.teacherInviteCode`) **và** mã mời khớp theo so sánh thời gian hằng số (`crypto.timingSafeEqual`) cùng mật khẩu tối thiểu 8 ký tự. Giao diện `Login.tsx` bổ sung ô nhập `Mã mời Giáo viên`. | PASS (`tests/security-hardening.test.mjs` test #2, #3) |
| SEC-02 | **P0 (High)** | Bộ giới hạn đăng ký (`regLimiter`) bị vô hiệu | Mã nguồn chỉ gọi `regLimiter.check()` nhưng không bao giờ gọi `regLimiter.fail()`, cho phép spam tạo tài khoản không giới hạn. | Khởi tạo `regLimiter = new LoginLimiter(5, 10*60*1000, 1000)` trong `server/app.mjs` và ghi nhận mỗi lần đăng ký để trả về `429 Too Many Requests` khi vượt ngưỡng. | PASS (`tests/security-hardening.test.mjs` test #2) |
| SEC-03 | **P0 (High)** | Nguy cơ truy cập chéo trường (Cross-tenant IDOR) | Một số truy vấn ghi/xóa chỉ lọc theo `id` mà thiếu điều kiện `AND school_id = ?`. | Đã bổ sung `AND school_id = ?` trên: `questions.mjs` (`restore`, `bulk/:id/undo`, `DELETE /api/questions/:id`), `student.mjs` (`materials/:matId/view`, `class/switch`, `class/join`, `class/leave`), `examsAndOmr.mjs` (`DELETE /api/blueprints/:id`). | PASS (`tests/security-hardening.test.mjs` test #5) |
| SEC-04 | **P1 (High)** | Bảo vệ CSRF chưa kiểm tra chéo `Origin`/`Host` | Yêu cầu ghi dữ liệu chỉ dựa vào `Content-Type: application/json` hoặc header tùy chỉnh. | Bổ sung hàm `originMatchesHost()` trong `server/app.mjs`: từ chối (`403`) mọi yêu cầu thay đổi trạng thái (`POST`/`PUT`/`PATCH`/`DELETE`) nếu header `Origin` khác `Host` máy chủ. | PASS (`tests/security-hardening.test.mjs` test #4) |
| SEC-05 | **P1 (Medium)** | Nguy cơ ZIP Bomb khi nhập gói `.zip` | `readPackage()` trong `server/routes/importAndLessons.mjs` giải nén không kiểm soát tổng dung lượng và số tệp. | Bổ sung kiểm tra `assertSafeZip(zip, 80 * 1024 * 1024)` và giới hạn tối đa `500` tệp trong mỗi gói `.zip`. | PASS (`tests/security-hardening.test.mjs` test #6) |
| SEC-06 | **P1 (Medium)** | Cứng hóa HTTP Headers & Cookie | Thiếu `Permissions-Policy`; cookie HTTPS chưa có thuộc tính `Partitioned`. | Bổ sung `Permissions-Policy: camera=(self), microphone=(), geolocation=()` (chỉ cho phép camera cục bộ cho OMR), giữ nguyên CSP nghiêm ngặt, `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `HttpOnly`, và gắn `Partitioned` cho cookie HTTPS `SameSite=None; Secure`. | PASS (xác minh trực tiếp qua HTTP response headers trên `localhost:3000`) |
| SEC-07 | **P1 (Medium)** | Tắt rò rỉ nội dung lỗi nội bộ & truy vết sự cố | Thông báo lỗi không có mã định danh truy vết. | Gắn `X-Request-Id` (UUID v4) cho mọi request, chuẩn hóa JSON lỗi `{ error, code, requestId }`, chỉ ghi chi tiết stack trace ở log máy chủ kèm `[requestId]`. | PASS (`tests/security-hardening.test.mjs` test #1) |

---

## 2. Kiểm tra An toàn Mật khẩu, Phiên & SQL

- **Băm mật khẩu:** Dùng `crypto.scrypt` bất đồng bộ (async, salt ngẫu nhiên 16 byte, keylen 64 byte) kết hợp `crypto.timingSafeEqual` — đã kiểm chứng 100 đăng nhập đồng thời không làm nghẽn event loop (`max latency = 70ms` ở các tuyến khác trong `reliability.test.mjs`).
- **Chống SQL Injection:** 100% truy vấn SQLite sử dụng câu lệnh tham số hóa (`db.prepare(...).get/all/run(...)`).
- **Chống XSS:** React JSX escape mặc định; công thức toán kết xuất qua KaTeX với cấu hình an toàn; không sử dụng `eval` hay chèn HTML thô từ dữ liệu người dùng chưa lọc.

---

## 3. Kiểm tra Lỗ hổng Thư viện Phụ thuộc (`bun audit`)

Kết quả quét thực tế bằng `bun audit`: **10 cảnh báo (1 high, 7 moderate, 2 low)**. Phân tách rõ giữa môi trường phát triển và môi trường vận hành:

| Gói | Phạm vi | Số lượng & Mức độ | Đánh giá rủi ro thực tế trên Production |
|---|---|---|---|
| `vite@5.4.21` + `esbuild@0.21.5` | **Dev/Build-time only** (không chạy trong `npm start` production server) | 1 High, 7 Moderate, 1 Low | **Không phơi nhiễm khi triển khai production (`npm start`)** vì máy chủ production chỉ phục vụ tệp tĩnh trong `dist/` qua `node:http`. Nâng cấp lên Vite 6/7 cần kiểm tra tương thích plugin — được ghi nhận vào `12_KNOWN_LIMITATIONS.md` cho kỳ bảo trì kế tiếp. |
| `katex@0.16.47` | Runtime frontend (kết xuất công thức toán) | 1 Low (`GHSA-238p-pmpm-9mq7`, `<0.18.2`) | Mức thấp; SmartExam dùng cấu hình KaTeX mặc định không bật `trust: true`, giảm thiểu trực tiếp bề mặt khai thác. Theo dõi cập nhật khi hệ sinh thái `@tiptap/extension-mathematics` hỗ trợ KaTeX 0.18+. |

---

## 4. Khuyến nghị vận hành an toàn

1. Luôn đặt biến môi trường `TEACHER_INVITE_CODE` và `ADMIN_PASSWORD` riêng biệt khi triển khai thực tế (xem `.env.example`).
2. Khi mở qua Internet (ngoài mạng LAN trường), luôn đặt sau reverse proxy HTTPS (Nginx/Caddy/Cloudflare Tunnel) để kích hoạt cờ `Secure` cho session cookie và hỗ trợ PWA Service Worker.
3. Không bao giờ bật `VITE_ENABLE_DEMO=true` trong môi trường sản xuất thật.
