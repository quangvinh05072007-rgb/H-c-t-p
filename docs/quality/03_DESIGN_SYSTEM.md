# 03 — Design System ("Quiet Chrome, High-Craft Precision" 2026)

Hệ thống giao diện SmartExam được chuẩn hóa theo ngôn ngữ thiết kế SaaS & EdTech hiện đại (lấy cảm hứng từ độ sắc sảo, mật độ thông tin rõ ràng của Linear, Vercel và Attio), loại bỏ hoàn toàn các dải gradient chói mắt và bóng đổ nặng.

---

## 1. Hệ thống Màu sắc & Bề mặt (Design Tokens)

| Token ngữ nghĩa | Light Mode | Dark Mode | Vai trò |
|---|---|---|---|
| Nền trang chính (`--bg`) | `#F9F9F8` | `#0C0C0E` | Nền tổng thể dịu mắt, giảm chói khi đọc toán lâu |
| Thanh điều hướng (`--sidebar`) | `#F3F3F1` | `#121215` | Phân tách không gian điều hướng với vùng làm việc |
| Bề mặt thẻ / bảng (`--surface`) | `#FFFFFF` | `#18181C` | Khối nội dung, thẻ Bento, bảng điểm |
| Chữ chính (`--ink`) | `#09090B` | `#FAFAFA` | Tiêu đề, đề bài, công thức toán |
| Chữ phụ (`--ink-3`) | `#71717A` | `#A1A1AA` | Nhãn thời gian, siêu dữ liệu, gợi ý phụ |
| Viền mảnh (`--line`) | `1px #E4E4E7` | `1px #27272A` | Tách khối dứt khoát thay cho box-shadow nặng |
| Nút hành động chính (Primary CTA) | `#18181B` (chữ trắng) | `#FAFAFA` (chữ đen) | Hành động chính duy nhất trên mỗi màn hình |
| Điểm nhấn trạng thái (`--primary`) | `#0D9488` (Teal 600) | `#2DD4BF` (Teal 400) | Trạng thái active, thanh tiến độ, liên kết học tập |

---

## 2. Hình khối, Mật độ & Typography

- **Bo góc sắc sảo:**
  - Container / Bento cell lớn: `8px` (`--radius-lg`).
  - Thẻ con / card: `6px`.
  - Nút bấm, input, badge: `4px`.
- **Mật độ thông tin:** Padding thẻ chuẩn `16px–18px` (Desktop) và `12px–15px` (Mobile), phân lớp bằng viền `1px` sắc nét thay cho đổ bóng dày.
- **Typography:**
  - Giao diện & tiếng Việt: **`Be Vietnam Pro`** (tiêu đề dùng `letter-spacing: -0.02em` cho cảm giác chắc chắn, rõ dấu tiếng Việt).
  - Số liệu & đồng hồ: **`JetBrains Mono`** kèm `font-variant-numeric: tabular-nums` (class `.mono-num`) cho toàn bộ điểm số, đồng hồ đếm ngược, số câu hỏi, số ngày đếm ngược và tỷ lệ `%`.
  - Công thức toán: **KaTeX** hiển thị trực tiếp sắc nét trên cả Light Mode và Dark Mode.

---

## 3. Bố cục Chính & Đáp ứng Đa thiết bị

- **Focus Strip tối giản:** Đặt ở đỉnh trang Chủ (Học sinh & Giáo viên), dùng nền bề mặt chuẩn với viền `1px`, hiển thị **đúng 1 nhiệm vụ ưu tiên cao nhất** + **1 nút bắt đầu duy nhất**.
- **Student Bento Dashboard (`StudentBentoDashboard` trong `src/App.tsx`):**
  - Lưới 12 cột mật độ cao gồm: Focus Strip (12 cột), 4 ô KPI gọn (3 cột × 4), 3 ô chức năng trọng tâm **Bài tập đang mở** (`Active Assignments`), **Lịch kiểm tra sắp tới** (`Upcoming Tests`), và **Tiến độ học tập** (`Learning Progress`).
- **Breakpoints chuẩn hóa:**
  - **Desktop (`≥ 1041px`):** Thanh bên cố định + lưới Bento 12 cột.
  - **Tablet (`641px–1040px`):** Ô KPI co về 2×2 (`span 6`), 3 ô chức năng xếp dọc toàn chiều rộng (`span 12`).
  - **Mobile (`≤ 640px`):** Thanh điều hướng dưới cùng (Bottom Nav), Focus Strip xếp dọc (`flex-direction: column`) với nút CTA toàn chiều rộng (đã sửa lỗi CSS specificity `.widget-card.sh-bento-focus` trong đợt nâng cấp này).

---

## 4. Đồng bộ Thương hiệu & PWA

- Loại bỏ hậu tố `"AI"` trên toàn bộ nhãn hiển thị nội bộ (trang Đăng nhập, banner học thuật, hộp thoại cài đặt PWA) để phản ánh đúng nguyên tắc không dùng AI.
- `public/manifest.webmanifest` sử dụng `background_color: "#f9f9f8"`, `theme_color: "#0d9488"`, và chuẩn hóa icon `"purpose": "any"`.
