# 09 — Review Round 1: Technical, Architecture & Security Self-Review

> Cập nhật 29/11/2026: theo yêu cầu chủ ứng dụng, giáo viên tự đăng ký và dùng ngay, không cần mã mời. Những mục về `TEACHER_INVITE_CODE` dưới đây là ghi nhận lịch sử, đã được thay thế. Giữ mật khẩu giáo viên tối thiểu 8 ký tự, rate limit, chặn tự đăng ký Quản trị và kiểm tra quyền dữ liệu.

> **Tuyên bố minh bạch:** Đây là **tự phản biện theo vai trò (Role-Based Self-Review)** đảm nhiệm góc nhìn Principal Software Architect & Cybersecurity Engineer, không phải biên bản thẩm định của kiểm toán viên độc lập bên ngoài.

---

## 1. Kiểm tra Kiến trúc & Bảo toàn Lõi Nghiệp vụ

- **Không viết lại từ đầu:** Toàn bộ lõi nghiệp vụ `shared/*.mjs`, `server/routes/*.mjs`, React + Vite + SQLite được bảo toàn nguyên vẹn; chỉ can thiệp phẫu thuật chính xác vào các điểm yếu bảo mật, lỗi toán học `-0`, lỗi CSS specificity và hạ tầng quan sát.
- **Tách biệt sạch Không-AI:** Rà soát toàn bộ mã nguồn và `.env.example` xác nhận không có bất kỳ SDK LLM, khóa API AI hay lời gọi ra dịch vụ AI bên ngoài nào.
- **Độ ổn định máy chủ đơn tiến trình:** Các tác vụ nặng (băm mật khẩu `scrypt`) chạy bất đồng bộ; SQLite chạy WAL mode với câu lệnh tham số hóa; kiểm thử chịu tải 300 học sinh / 1.000 request cho thấy p95 = `404ms` và 0 lỗi mất bài.

---

## 2. Phản biện Bảo mật Sâu (Red-Team Check)

| Điểm kiểm tra | Đánh giá phản biện | Trạng thái |
|---|---|---|
| Tự đăng ký leo thang lên `teacher` hoặc `admin` | Đã khóa chặt: `admin` không bao giờ tạo qua `/api/register`; `teacher` yêu cầu `TEACHER_INVITE_CODE` phía máy chủ khớp bằng `timingSafeEqual` + mật khẩu `>= 8` ký tự. | **ĐẠT** |
| Lạm dụng đăng ký hàng loạt | Đã kích hoạt `regLimiter.fail()` (5 lần / 10 phút → `429`). | **ĐẠT** |
| Cô lập dữ liệu đa trường (`school_id`) | Đã rà soát và vá toàn bộ 7 điểm truy vấn nhạy cảm còn thiếu `AND school_id = ?` ở `questions.mjs`, `student.mjs`, `examsAndOmr.mjs`. | **ĐẠT** |
| CSRF trên API thay đổi dữ liệu | Kết hợp 2 lớp: bắt buộc `Content-Type: application/json` / header tùy chỉnh + đối chiếu `Origin`/`Host` (`originMatchesHost`). | **ĐẠT** |
| Tấn công ZIP Bomb khi nhập gói | Chặn sớm khi vượt `80 MB` giải nén hoặc `> 500` tệp trong gói `.zip`. | **ĐẠT** |
| Cảnh báo thư viện `vite@5` và `katex@0.16` | Chấp nhận có điều kiện: `vite@5` chỉ tồn tại ở giai đoạn build/dev, không chạy trên production `npm start`; `katex` là cảnh báo mức Low và không bật `trust: true`. Đưa vào kế hoạch bảo trì dài hạn (`12_KNOWN_LIMITATIONS.md`). | **THEO DÕI** |

---

## 3. Khuyến nghị Kỹ thuật Cho Giai đoạn Tiếp theo

1. Đưa mã nguồn vào kho Git chính thức để kích hoạt tự động workflow `.github/workflows/ci.yml` trên mỗi Pull Request.
2. Quyết định lưu trữ (archive) hoặc cập nhật 29 file test cũ của Giai đoạn 1–2 để tránh gây nhầm lẫn cho lập trình viên mới.
3. Trong kỳ bảo trì lớn kế tiếp, nâng cấp đồng bộ `vite` + `@vitejs/plugin-react` lên Vite 6/7 và `katex` lên 0.18+ khi TipTap hỗ trợ chính thức.
