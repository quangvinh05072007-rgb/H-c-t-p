# 19 — Review bảo mật và độ tin cậy

Reviewer độc lập kiểm tra phần giao bài và link trên diff của nhánh. Không thấy P0/P1 trong cơ chế digest, kiểm tra quyền lớp, cùng trường và đối tượng ở đường vào bài. Phạm vi không phải kiểm toán phát hành toàn hệ thống.

- **P1, đã sửa cho fixture hiện có.** Bỏ sót trang raster khi có tiêu đề chọn được. Xem vòng kiến trúc.
- **P2, đã giảm và còn mở.** Dấu tô màu hoặc khoanh đáp án có thể nằm trong crop. Có cảnh báo giáo viên kiểm tra ảnh gốc; chưa chứng nhận loại đáp án khỏi mọi PDF đã đánh dấu.
- **P2, kiểm định phạm vi.** API test kiểm tra giáo viên ngoài lớp, học sinh không nhận bài, hết hạn, đổi và thu hồi. Chromium kiểm tra đăng nhập rồi mở đúng bài. Cần mở rộng ma trận token sang hai trường và kiểm thử backup/restore trên staging.
