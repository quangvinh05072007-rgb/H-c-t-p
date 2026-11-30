# 16 — Kiểm định trình duyệt cho lát cắt đầu

Playwright Chromium chạy với production build. Giáo viên dùng viewport 1440 và 390 px qua proxy test. Học sinh dùng viewport 390 px. Các ca có thao tác thật và kiểm tra trạng thái máy chủ:

- Mở dashboard giáo viên, chọn tab sắp mở, tạo đề các luồng hiện hành, giao đích danh và kiểm tra danh sách đối tượng trong SQLite.
- Tạo link từ báo cáo, kiểm tra địa chỉ, tạo QR nội bộ, thu hồi và chờ phản hồi HTTP thành công.
- Mở link từ tài khoản chưa đăng nhập, đăng nhập từ màn hình, quay lại đúng luồng. Xác nhận không có lượt làm trước thao tác Vào làm bài.
- Mất mạng trong lúc lưu/nộp, máy chủ tự chốt bài, mở lại SQLite, tải lại trang, nhận nháp muộn và nộp lại.
- Bộ Chromium giáo viên còn bao phủ OCR ảnh chụp, cắt vùng, nháp và xuất Word.

Chromium đã tìm ra lỗi tích hợp khiến trường `token` trong phản hồi phát hành link bị client dùng làm phiên đăng nhập. Hợp đồng đổi sang `distributionToken`, và test thu hồi nhận 200 sau thay đổi. Chưa có nghiệm thu toàn trình Admin, screenshot ở đủ năm viewport, kiểm thử bàn phím toàn luồng hoặc camera thiết bị thật.

Bổ sung kiểm tra đăng nhập Admin, mở ngân hàng và menu chương trình ở desktop/mobile. Đây là smoke điều hướng, chưa bao phủ vòng đời nhập, duyệt và phát hành trên trình duyệt.

Kiểm tra riêng trên bản build production ở 360, 390, 768, 1024 và 1440 px cho ba màn hình đại diện. Trang chủ giáo viên, trang chủ học sinh và ngân hàng Admin đạt 15/15 phép đo với độ tràn ngang toàn trang bằng 0. Không ghi nhận lỗi JavaScript hoặc phản hồi API HTTP lỗi trong các phép đo này. Lưu ảnh 390 và 1440 px cho mỗi vai trò trên máy audit.


Luồng kỳ thi chung kiểm tra Admin mở danh sách, vào báo cáo một lớp, thấy cả hai lớp và phát hành bằng Enter khi nút có tiêu điểm. Kiểm tra phản hồi thành công cùng trạng thái phát hành của cả hai bài giao. Luồng tài sản từ nhập ảnh tới chọn vùng và xuất Word đã chạy, còn thiếu kiểm thử vòng đời kho tài sản. Cần nghiệm thu thêm thứ tự Tab, tên điều khiển và thông báo động với trình đọc màn hình.
