# 10 — Review Round 2: Math & EdTech (GDPT 2018) Self-Review

> **Tuyên bố minh bạch:** Đây là **tự phản biện theo vai trò (Role-Based Self-Review)** đảm nhiệm góc nhìn Chuyên gia Toán THPT (GDPT 2018) và Chuyên gia Kiểm tra – Đánh giá Giáo dục Việt Nam, không phải thẩm định độc lập bên ngoài.

---

## 1. Đánh giá Tính chính xác Nghiệp vụ Đánh giá Giáo dục

| Tiêu chí sư phạm & toán học | Kết quả kiểm tra thực tế | Đánh giá |
|---|---|---|
| Cấu trúc đề thi Tốt nghiệp THPT từ 2025 | Đủ 3 phần (12 trắc nghiệm 4 lựa chọn · 4 câu Đúng/Sai 4 ý · 6 câu Trả lời ngắn), 90 phút, thang điểm 10 với quy tắc lũy tiến `0.10 / 0.25 / 0.50 / 1.00` cho phần Đúng/Sai. | **ĐẠT** |
| Chấm tương đương biểu thức toán (Trả lời ngắn) | Nhận đúng cả dấu phẩy thập phân tiếng Việt (`0,5`), dấu chấm (`0.5`), phân số (`1/2`), LaTeX (`\frac{1}{2}`), căn thức (`\sqrt{2}`) nhờ bộ tính biểu thức cục bộ. | **ĐẠT** |
| Công bằng khi trộn nhiều mã đề | Kiểm chứng bằng `tests/generate.test.mjs`: giữ nguyên số câu từng phần, không rò rỉ đáp án, ánh xạ điểm chấm về đúng câu gốc. | **ĐẠT** |
| Trung thực dữ liệu năng lực học sinh | Đã xóa bỏ hoàn toàn điểm phần trăm giả lập trong `buildCompetencyRadar` (`server/app.mjs`). Học sinh mới thấy rõ trạng thái *"Chưa đủ dữ liệu"* và hướng dẫn số bài cần hoàn thành để mở dự báo. | **ĐẠT** |
| Độ chính xác đọc đề Word có Equation thật | Đạt **704/704 câu (100%)**, **0 đáp án sai**, **0 lỗi âm thầm** trên 11 định dạng trong `bench.mjs`. | **ĐẠT** |
| Độ chính xác toán học của Interactive Math Lab | Đã sửa lỗi `-0` ở tọa độ điểm uốn hàm bậc ba ($y = x^3 - 3x + 1$); `mathLabEngine.test.ts` đạt **6/6 PASS** (khảo sát cực trị, bảng biến thiên, tiệm cận phân thức, tích phân Riemann, vòng tròn lượng giác). | **ĐẠT** |

---

## 2. Điểm cần lưu ý cho Giáo viên khi Sử dụng Thực tế

1. **Phân loại chuyên đề tự động (không dùng AI):** Đạt `99.7%` trên bộ câu chuẩn và `90.5%` trên 42 câu chưa từng thấy (1 trường hợp nhầm Xác suất có điều kiện lớp 12 sang Xác suất lớp 11 do từ khóa gần nhau). Quản trị nội dung nên kiểm tra nhanh nhãn chuyên đề ở bước Xem trước khi nhập đề mới — đặc biệt với các câu Xác suất lớp 11 và lớp 12.
2. **Bảo toàn bài làm trong phòng thi:** Học sinh nếu mất Wi-Fi giữa giờ thi không nên đóng tab trình duyệt; bài làm được giữ cục bộ theo từng cú nhấp chuột và tự động đồng bộ lại khi có mạng.
