# 16 — Kiểm định trình duyệt cho lát cắt đầu

Playwright Chromium chạy với production build. Giáo viên dùng viewport 1440 và 390 px qua proxy test. Học sinh dùng viewport 390 px. Các ca có thao tác thật và kiểm tra trạng thái máy chủ:

- Mở dashboard giáo viên, chọn tab sắp mở, tạo đề các luồng hiện hành, giao đích danh và kiểm tra danh sách đối tượng trong SQLite.
- Tạo link từ báo cáo, kiểm tra địa chỉ, tạo QR nội bộ, thu hồi và chờ phản hồi HTTP thành công.
- Mở link từ tài khoản chưa đăng nhập, đăng nhập từ màn hình, quay lại đúng luồng. Xác nhận không có lượt làm trước thao tác Vào làm bài.
- Mất mạng trong lúc lưu/nộp, máy chủ tự chốt bài, mở lại SQLite, tải lại trang, nhận nháp muộn và nộp lại.
- Bộ Chromium giáo viên còn bao phủ OCR ảnh chụp, cắt vùng, nháp và xuất Word.

Chromium đã tìm ra lỗi tích hợp khiến trường `token` trong phản hồi phát hành link bị client dùng làm phiên đăng nhập. Hợp đồng đổi sang `distributionToken`, và test thu hồi nhận 200 sau thay đổi. Chưa có nghiệm thu toàn trình Admin, screenshot ở đủ năm viewport, kiểm thử bàn phím toàn luồng hoặc camera thiết bị thật.

Bổ sung kiểm tra đăng nhập Admin, mở ngân hàng và menu chương trình ở desktop/mobile. Đây là smoke điều hướng, chưa bao phủ vòng đời nhập, duyệt và phát hành trên trình duyệt.
