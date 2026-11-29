# Nâng cấp nhập đề — 29/11/2026

## Thay đổi

- Giữ ảnh xem trước MathType/OLE và chuyển WMF/EMF sang PNG, giữ kích thước xuất Word. Không thực thi đối tượng OLE. Office Math vẫn đi qua OMML/LaTeX như trước.
- Thêm OCR tiếng Việt cục bộ cho PDF scan, giữ ảnh câu hỏi thay vì dùng chữ OCR làm nội dung toán học hay đáp án. OCR chỉ tìm ranh giới/nhãn và gợi ý chuyên đề; ảnh là căn cứ đối chiếu. Bắt buộc kiểm tra nguồn và bổ sung đáp án trước khi lưu.
- Chạy đọc file trong tiến trình con riêng: lỗi native decoder không được làm dừng máy chủ HTTP. Tối đa hai tiến trình được nhận cùng lúc, mỗi tiến trình giới hạn V8 384 MB và 120 giây. PDF scan tối đa 8 trang; PDF văn bản tối đa 80 trang. Còn giới hạn upload, ZIP và ảnh ở lớp nhập hiện có.
- Tác vụ nền riêng từng tài khoản giáo viên: tiến độ, hủy, thử lại, mở sau khi tải lại trang; giữ file gốc và chặn đọc chéo chủ sở hữu. Bản nháp có lưu ngay và cảnh báo khi rời trang còn thay đổi chưa lưu.
- Lưu lại cùng tác vụ là idempotent. Payload thay đổi sau khi tác vụ đã lưu bị từ chối, hướng dẫn mở/nhân bản đề đã có. Đề không được tạo bằng cách âm thầm bỏ các câu chưa đủ điều kiện.
- Ghép đáp án theo phần/số câu gốc, không theo thứ tự đã kéo đổi nếu xác định được nguồn; trùng/không rõ thì bỏ qua có báo. Hỗ trợ dấu chấm/phẩy thập phân, phân số và TF/ĐS dạng gọn. Câu hỏi còn marker lỗi hoặc chưa đối chiếu nguồn giữ ở nháp.

## Nguồn thực tế đã thử qua HTTP

Chỉ dùng tài khoản và SQLite mẫu tách biệt, không đăng đề thật vào kho chung.

| Nguồn | Kết quả |
|---|---|
| Word Toán MathVN (22 câu) | 12 trắc nghiệm / 4 đúng sai / 6 ngắn; giữ 77 công thức MathType; 82 ảnh/công thức WMF được chuyển; 87 ảnh tổng cộng; 0 hình bị bỏ. 15 câu có công thức ảnh yêu cầu đối chiếu. |
| PDF scan Bắc Ninh (4 trang) | OCR cục bộ tách đủ 22 câu, đúng 12/4/6; giữ ảnh cắt và hình hình học; không sinh đáp án. Cần đối chiếu toàn bộ 22 câu. |
| File gốc tải lại | Byte trùng hoàn toàn với file tải lên ở cả hai nguồn. |

Nguồn Word: https://www.mathvn.com/2026/03/e-thi-thu-tot-nghiep-thpt-mon-toan-nam.html

Nguồn PDF: https://file.giaitoan.edu.vn/file-pdf/de-thi-thu-tot-nghiep-thpt-nam-2026-mon-toan-so-gd-dt-bac-ninh.pdf

Ảnh công thức và ảnh câu đầu của bản scan đã được kiểm tra trực quan trong phiên phát triển. Đây không phải cam kết mọi Word/PDF đều đọc chính xác: hình vẽ Word không có ảnh xem trước, PDF mờ và bố cục khác thường có thể cần chuyển đổi hoặc sửa thủ công. Nhãn câu/phần do OCR đọc phải được đối chiếu, đặc biệt nét III/I/1. MathType giữ bằng ảnh không phải công thức chỉnh sửa được.

## Dependency và nghiệm thu

- OCR/model chỉ ở phía Node máy chủ; không đưa Tesseract hay native canvas vào luồng học sinh. Sau cài đặt không gọi dịch vụ OCR/LLM bên ngoài.
- Native canvas được ghim 0.1.80 theo đường render PDF đã kiểm chứng, dùng chung cho preview WMF qua npm override. Bản native mới hơn đã cho lỗi giải mã trong thử nghiệm; tiến trình con là lớp cô lập bổ sung, không thay thế kiểm tra đầu vào.
- `tests/import-upgrade.test.mjs` kiểm tra đáp án, thứ tự/trùng nguồn, marker chưa đọc, preview thụ động, tách scan, quyền tác vụ, giữ file gốc, lưu lặp, hủy và OCR offline từ PDF raster tạo có kiểm soát.
- Bộ CI hiện hành trên Node 22.13.1 đạt 159 ca backend; 48 ca logic giao diện đạt. Typecheck, build và dependency audit được chạy lại trước khi phát hành. GitHub CI cũng chạy kiểm thử giao diện desktop/mobile.
- Các test lịch sử liên quan vai trò/API đã nghỉ không được sửa ngược sản phẩm để khôi phục hành vi kém bảo mật; vẫn nằm ngoài phạm vi nghiệm thu hiện hành.

## Đăng ký giáo viên

Theo yêu cầu chủ ứng dụng ngày 29/11/2026, đã bỏ ô và yêu cầu mã mời ở cả giao diện và API. Giáo viên đăng ký rồi dùng ngay, kể cả máy chủ còn cấu hình biến mã mời cũ. Giữ mật khẩu từ 8 ký tự, giới hạn tần suất, chặn tự đăng ký Quản trị và quyền dữ liệu riêng. Test API kiểm tra đăng ký, phiên đăng nhập, tên trùng và không truy cập lớp người khác/API quản trị; browser smoke kiểm tra đăng ký giáo viên thật trên giao diện di động.
