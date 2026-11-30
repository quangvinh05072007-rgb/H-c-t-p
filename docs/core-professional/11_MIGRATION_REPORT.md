# 11 — Thay đổi schema và phương án lùi

Migration của nhánh thêm bảng `assignment_links` qua `CREATE TABLE IF NOT EXISTS`. Khóa chính là ID bài giao, khóa ngoại có cascade và digest duy nhất. Không sửa bảng hiện hữu, không di trú token cho bài cũ và không thay đổi quan hệ bài làm. Giao cá nhân/nhóm dùng `target_json` có sẵn. Quy tắc đọc mục tiêu dùng membership hiện hành; trường `users.class_id` chỉ là fallback nếu tài khoản chưa có hàng membership.

Triển khai và rollback dùng cùng ổ đĩa bền vững. Trước triển khai, sao lưu và thử restore trên bản sao SQLite. Lùi về baseline vẫn đọc được đề, điểm và các đối tượng `target_json` đã tạo; link mới sẽ không có điểm vào trên bản cũ. Giữ bảng thêm mới nếu rolling back mã, và thu hồi link ở phiên bản mới trước khi mở lại phân phối nếu các link cũ không còn phù hợp. Chưa thử restore trên dữ liệu trường thực.
