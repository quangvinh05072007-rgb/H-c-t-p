# 11 — Thay đổi schema và phương án lùi

Migration của nhánh thêm bảng `assignment_links` qua `CREATE TABLE IF NOT EXISTS`. Khóa chính là ID bài giao, khóa ngoại có cascade và digest duy nhất. Không sửa bảng hiện hữu, không di trú token cho bài cũ và không thay đổi quan hệ bài làm. Giao cá nhân/nhóm dùng `target_json` có sẵn. Quy tắc đọc mục tiêu dùng membership hiện hành; trường `users.class_id` chỉ là fallback nếu tài khoản chưa có hàng membership.

Triển khai và rollback dùng cùng ổ đĩa bền vững. Trước triển khai, sao lưu và thử restore trên bản sao SQLite. Lùi về baseline vẫn đọc được đề, điểm và các đối tượng `target_json` đã tạo; link mới sẽ không có điểm vào trên bản cũ. Giữ bảng thêm mới nếu rolling back mã, và thu hồi link ở phiên bản mới trước khi mở lại phân phối nếu các link cũ không còn phù hợp. Chưa thử restore trên dữ liệu trường thực.

## Migration vòng đời và số lượt

Bài cũ nhận `lifecycle = 'published'`, `max_attempts = 1`. Lượt cũ nhận `attempt_no = 1`. Chỉ mục duy nhất cũ theo bài/học sinh được thay bằng chỉ mục theo bài/học sinh/số lượt và một lượt đang làm. Thao tác thay chỉ mục nằm trong giao dịch. View `assignment_latest_attempts` giữ một hàng cho mỗi học sinh ở dữ liệu báo cáo, không sao chép dữ liệu.

Trước khi triển khai, sao lưu và thử restore. Khi đã ghi nhiều lượt trên một bài, chạy lại mã cũ có thể thất bại khi dựng chỉ mục cũ. Để lùi phiên bản mà vẫn bảo toàn lịch sử, giữ schema mới cùng mã tương thích hoặc lưu bản sao dữ liệu sau nâng cấp và hoàn nguyên bằng bản sao trước migration theo quy trình vận hành. Không xóa lượt làm để ép mã cũ khởi động.

## Migration kỳ thi chung

Tạo bảng `shared_exams`, thêm cột khóa ngoại nullable `assignments.shared_exam_id` và chỉ mục tra cứu. Bài giao hiện hữu giữ giá trị NULL. Chạy migration trước khi phát hành kỳ thi chung. Nếu cần rollback mã sau khi đã ghi kỳ thi chung, hãy giữ bản sao SQLite sau nâng cấp để bảo toàn liên kết giữa các lớp và kiểm tra lại cách vận hành các kỳ thi đó trước khi mở thi.
