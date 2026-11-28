# 08 — Browser UI & Responsive Audit Report

Kiểm thử trình duyệt thực tế được thực hiện bằng **Chromium không giao diện qua Playwright CLI** trên bản dựng production (`dist/`), sử dụng máy chủ cô lập với cơ sở dữ liệu mẫu riêng trong `os.tmpdir()` (bảo toàn 100% `data/smartexam.db`).

---

## 1. Ma trận Kiểm thử Thực tế (3 Vai trò × 3 Khổ màn hình × Light/Dark)

| Màn hình kiểm tra | Vai trò | Khổ màn hình | Giao diện | Tràn ngang (`scrollWidth > vw`) | Lỗi Console / JS | Lỗi API (`>=400`) | Kết quả |
|---|---|---|---|--:|--:|--:|---|
| Đăng nhập (`#/`) | Khách | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Đăng ký Giáo viên (ô `Mã mời Giáo viên`) | Khách | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Trang chủ Học sinh (Bento Dashboard) | Học sinh (`hs.an.nm`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Trang chủ Học sinh (Bento Dashboard) | Học sinh (`hs.an.nm`) | `1440×900` | Dark | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Trang chủ Học sinh (Tablet) | Học sinh (`hs.an.nm`) | `768×1024` | Light | `false` (`768/768`) | 0 | 0 | **PASS** |
| Trang chủ Học sinh (Mobile) | Học sinh (`hs.an.nm`) | `390×844` | Light | `false` (`390/390`) | 0 | 0 | **PASS** *(sau khi sửa CSS)* |
| Tự học (`#/tu-hoc`) | Học sinh (`hs.an.nm`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Luyện đề (`#/luyen-tap`) | Học sinh (`hs.an.nm`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Kết quả học tập (`#/ho-so`) | Học sinh (`hs.an.nm`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Trang chủ Giáo viên (`#/`) | Giáo viên (`gv.lan`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Trang chủ Giáo viên (`#/`) | Giáo viên (`gv.lan`) | `1440×900` | Dark | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Trang chủ Giáo viên (Mobile) | Giáo viên (`gv.lan`) | `390×844` | Light | `false` (`390/390`) | 0 | 0 | **PASS** |
| Ngân hàng câu hỏi (`#/`) | Quản trị (`admin`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |
| Nhập đề & Học liệu (`#/nhap-de`) | Quản trị (`admin`) | `1440×900` | Light | `false` (`1440/1440`) | 0 | 0 | **PASS** |

*Ghi chú: Phản hồi `401` từ `GET /api/me` khi người dùng chưa đăng nhập ở lần mở trang đầu là cơ chế kiểm tra phiên hợp lệ bình thường.*

---

## 2. Lỗi Thực tế Phát hiện qua Ảnh chụp & Đã Khắc phục Trong Phiên

1. **Lỗi xếp chồng Focus Strip trên Mobile (`390×844`) — ĐÃ SỬA & XÁC MINH LẠI:**
   - *Phát hiện qua ảnh chụp lần 1:* Ở màn hình `390px`, thẻ Focus Strip giữ bố cục ngang (`flex-direction: row`), ép cột chữ hẹp còn ~45px và để nút `"Bắt đầu thi thử →"` đè lên chữ.
   - *Nguyên nhân gốc:* Trong `src/student-ui.css`, bộ chọn `.widget-card.sh-bento-focus` (độ ưu tiên `0,2,0`) thắng bộ chọn `@media (max-width: 640px) .sh-bento-focus` (`0,1,0`).
   - *Khắc phục:* Nâng bộ chọn media query lên `.sh-bento-focus, .widget-card.sh-bento-focus` và `.sh-bento-focus .btn.primary, .widget-card.sh-bento-focus .btn.primary`.
   - *Xác minh lại bằng ảnh chụp lần 2:* Focus Strip xếp dọc thoáng đẹp, nút CTA kéo full-width sắc nét, 4 ô KPI xếp lưới 2×2 cân đối, thanh điều hướng dưới cùng không che nội dung.
2. **Nhãn `"SmartExam AI"` còn sót ở màn hình Đăng nhập, Banner và Hộp thoại cài đặt PWA — ĐÃ SỬA:**
   - Đồng bộ toàn bộ giao diện hiển thị sang `"SmartExam"` phù hợp nguyên tắc không dùng AI.

---

## 3. Đánh giá Trực quan Đạt được

- Công thức toán KaTeX trong Ngân hàng câu hỏi (`y = x^3 + 2x`, giới hạn, phân thức, phương trình lượng giác) kết xuất sắc nét, căn dòng chính xác, không bị cắt chữ.
- Độ tương phản giữa Light Mode (`#F9F9F8` / `#FFFFFF` / `#09090B`) và Dark Mode (`#0C0C0E` / `#18181C` / `#FAFAFA`) rõ ràng trên cả Học sinh lẫn Giáo viên; số liệu sử dụng `JetBrains Mono` thẳng cột (`tabular-nums`).
- Form đăng ký Giáo viên hiển thị rõ ràng trường `Mã mời Giáo viên (do quản trị cấp)` và yêu cầu `Mật khẩu (tối thiểu 8 ký tự)`.
