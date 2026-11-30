# 06 — Hợp đồng giao bài cho đối tượng cụ thể

`POST /api/assignments` giữ hợp đồng `classId` hoặc `classIds`, trả `{ ids }`. Khi có `studentIds`, đây là mảng ID số nguyên dương, có ít nhất 1 phần tử và tối đa 5.000 phần tử đầu vào, được khử lặp. Mỗi lớp chọn phải có ít nhất một người nhận hợp lệ. Thành viên hợp lệ đang hoạt động và thuộc ít nhất một lớp được chọn. Mỗi lớp nhận giao đúng phần giao của tập chọn với danh sách thành viên lớp. Học sinh thuộc nhiều lớp được nhận bài theo từng lớp tương ứng.

Backend kiểm tra quyền Staff, phạm vi trường, quyền lớp, trạng thái lớp và quyền dùng đề. Mã đề theo danh sách giới hạn ở người nhận. API trả 400 khi đối tượng không hợp lệ, 403 khi lớp ngoài quyền. Đợt giao và nhật ký thành công nằm trong một giao dịch; lỗi xác thực đầu vào không ghi bài giao. Không đưa tên hoặc ID học sinh vào nội dung nhật ký giao đề.

`target_json` tiếp tục là nguồn dữ liệu đối tượng, NULL nghĩa giao toàn lớp. API bắt đầu thi và màn hình học sinh dùng quy tắc đã có. Danh sách bài giao đếm sĩ số nhận bài dựa trên cùng giới hạn. Giữ tương thích với khách cũ bỏ qua `studentIds`, với bài giao toàn lớp và bài phân hóa hiện có.

Kiểm thử tại `tests/teacher-features.test.mjs` bao phủ nhóm rỗng, học sinh ngoài lớp, lặp ID, đúng mẫu số và quyền bắt đầu. Việc triển khai dùng schema có sẵn. Nếu phải quay lại phiên bản trước, các bài đã tạo có target vẫn được API phòng thi và báo cáo cũ đọc theo quy tắc có sẵn. Chức năng tạo mới qua picker và chỉnh mẫu số danh sách sẽ lùi theo phiên bản ứng dụng.

## Tổng quan giáo viên

`GET /api/teacher/overview` dành cho Staff. API trả tối đa 5 lớp đang hoạt động, 6 bài mỗi trạng thái, 4 việc đang chờ và 5 đề gần đây. Chỉ trả trường cần cho giao diện, không trả đối tượng người nhận hay layout. Học sinh bị từ chối ở tầng vai trò. Giữ hai API danh sách và việc cần xử lý cho các màn hình hiện hữu.

Sĩ số đếm học sinh đang hoạt động, khử trùng giữa các lớp. Tỷ lệ hoàn thành dùng lượt giao đã tới giờ mở và đếm bài chốt thuộc đối tượng hiện tại. Khi mẫu số bằng 0, giá trị là null. Phúc khảo đang mở và bản tự luận chưa chấm lấy từ hàng nghiệp vụ theo phạm vi lớp. Có thể quay về dashboard cũ mà không cần migration.
