# 18 — Review kiến trúc và tính đúng

- **P1, đã sửa và có fixture.** Trang raster chứa tiêu đề chọn được bị nhận là trang chữ; kết quả không OCR dù phần câu hỏi là ảnh. Nhánh này dùng OCR dự phòng với trang có thao tác vẽ ảnh, lớp chữ ngắn và thiếu neo câu hỏi. Mẫu kiểm định kỳ vọng chỉ OCR trang 2, giữ cột và chùm câu chữ trang 1.
- **P2, đã sửa.** Sĩ số và số bài nộp ở dashboard cùng dùng nhóm đang nhận bài. Báo cáo chi tiết vẫn giữ lịch sử.
- **P2, đã sửa.** Đồng nhất membership lựa chọn người nhận với quy tắc vào phòng, có giới hạn trường ngay khi tra lớp và thành viên.
- **P2, mở.** Payload dashboard có giới hạn, nhưng còn đọc/lọc lịch sử giao bài và chạy sweep trước khi cắt preview. Cần benchmark dữ liệu nhiều học kỳ.
- **P2, mở.** PDF giáo viên đang bảo toàn câu bằng crop. Lớp chữ phục vụ tách và tìm đáp án; nội dung ảnh không chỉnh sửa như Equation. Phân đoạn chữ và ảnh chen lẫn nhiều vùng trong cùng trang còn cần kiểm chứng.
