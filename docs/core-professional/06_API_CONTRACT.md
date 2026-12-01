# 06 — Hợp đồng giao bài cho đối tượng cụ thể

`POST /api/assignments` giữ hợp đồng `classId` hoặc `classIds`, trả `{ ids }`. Khi có `studentIds`, đây là mảng ID số nguyên dương, có ít nhất 1 phần tử và tối đa 5.000 phần tử đầu vào, được khử lặp. Mỗi lớp chọn phải có ít nhất một người nhận hợp lệ. Thành viên hợp lệ đang hoạt động và thuộc ít nhất một lớp được chọn. Mỗi lớp nhận giao đúng phần giao của tập chọn với danh sách thành viên lớp. Học sinh thuộc nhiều lớp được nhận bài theo từng lớp tương ứng.

Backend kiểm tra quyền Staff, phạm vi trường, quyền lớp, trạng thái lớp và quyền dùng đề. Mã đề theo danh sách giới hạn ở người nhận. API trả 400 khi đối tượng không hợp lệ, 403 khi lớp ngoài quyền. Đợt giao và nhật ký thành công nằm trong một giao dịch; lỗi xác thực đầu vào không ghi bài giao. Không đưa tên hoặc ID học sinh vào nội dung nhật ký giao đề.

`target_json` tiếp tục là nguồn dữ liệu đối tượng, NULL nghĩa giao toàn lớp. API bắt đầu thi và màn hình học sinh dùng quy tắc đã có. Danh sách bài giao đếm sĩ số nhận bài dựa trên cùng giới hạn. Giữ tương thích với khách cũ bỏ qua `studentIds`, với bài giao toàn lớp và bài phân hóa hiện có.

Kiểm thử tại `tests/teacher-features.test.mjs` bao phủ nhóm rỗng, học sinh ngoài lớp, lặp ID, đúng mẫu số và quyền bắt đầu. Việc triển khai dùng schema có sẵn. Nếu phải quay lại phiên bản trước, các bài đã tạo có target vẫn được API phòng thi và báo cáo cũ đọc theo quy tắc có sẵn. Chức năng tạo mới qua picker và chỉnh mẫu số danh sách sẽ lùi theo phiên bản ứng dụng.

## Tổng quan giáo viên

`GET /api/teacher/overview` dành cho Staff. API trả tối đa 5 lớp đang hoạt động, 6 bài mỗi trạng thái, 4 việc đang chờ và 5 đề gần đây. Chỉ trả trường cần cho giao diện, không trả đối tượng người nhận hay layout. Học sinh bị từ chối ở tầng vai trò. Giữ hai API danh sách và việc cần xử lý cho các màn hình hiện hữu.

Sĩ số đếm học sinh đang hoạt động, khử trùng giữa các lớp. Tỷ lệ hoàn thành dùng lượt giao đã tới giờ mở và đếm bài chốt thuộc đối tượng hiện tại. Khi mẫu số bằng 0, giá trị là null. Phúc khảo đang mở và bản tự luận chưa chấm lấy từ hàng nghiệp vụ theo phạm vi lớp. Có thể quay về dashboard cũ mà không cần migration.

## Liên kết vào bài và QR

Giáo viên hoặc quản trị trong phạm vi lớp gọi `GET/POST/PUT /api/assignments/:id/distribution-link`. GET trả trạng thái và hạn. POST phát hành mới hoặc thay liên kết trước, trả `distributionToken` một lần. PUT với `{ "revoke": true }` thu hồi liên kết. Bài đã đóng hoặc lớp lưu trữ không cấp link mới. Link đang lưu tạm mất hiệu lực khi lớp lưu trữ, và có thể dùng lại sau khi mở lớp nếu chưa hết hạn. Hạn được giới hạn bởi thời điểm đóng đã lưu lúc phát hành và thời điểm đóng hiện tại. Nếu gia hạn bài, giáo viên có thể cấp link mới.

Token ngẫu nhiên 32 byte. SQLite chỉ giữ SHA-256, không lưu URL gốc. Fragment trên URL giữ liên kết qua đăng nhập, không gửi token trong URL của yêu cầu HTTP. Học sinh bắt đầu bằng cùng `POST /api/attempts/start`, gửi token trong JSON thay cho ID. Backend kiểm tra trường, lớp, danh sách nhận bài, cửa sổ thời gian và lượt làm hiện có. Đồng hồ chỉ bắt đầu khi học sinh bấm Vào làm bài. Tạo, đổi và thu hồi có nhật ký không chứa token.

QR tạo trong trình duyệt theo yêu cầu với `qrcode-generator@2.0.4` (MIT, không có phụ thuộc runtime, nạp động). Không gửi URL sang dịch vụ QR. [Nguồn và giấy phép](https://github.com/kazuhikoarase/qrcode-generator/blob/master/js/package.json).

## Chính sách tự đăng ký giáo viên

`SMARTEXAM_TEACHER_REGISTRATION=open` giữ luồng hiện tại. Với môi trường nội bộ, cấu hình `invite` và cấp `SMARTEXAM_TEACHER_INVITE_CODE` bằng một giá trị ngẫu nhiên từ 12 đến 256 ký tự qua secret của máy chủ. Khi thiếu secret hợp lệ, tự đăng ký giáo viên bị chặn với 503; đăng ký học sinh và đăng nhập hiện có vẫn hoạt động. Giá trị không hợp lệ của chế độ bị báo khi khởi động. API meta chỉ công bố một cờ để hiện trường nhập mã. Mã được đối chiếu hằng thời gian trên digest cố định, không được ghi vào nhật ký hoặc gửi qua URL. Mã dùng chung là chính sách ghi danh, không phải một tài khoản riêng hoặc cấp quyền quản trị.

## Vòng đời và nhiều lượt làm

`POST /api/assignments` nhận thêm `lifecycle` (mặc định `published`) và `maxAttempts` (mặc định 1, từ 1 đến 10). Bài có nộp tự luận dùng một lượt vì tệp tự luận hiện được lưu theo bài giao và học sinh. `POST /api/assignments/:id/lifecycle` cho phép `publish` từ bản nháp hoặc `cancel` trước khi có lượt làm hay bài tự luận. Nháp và bài đã hủy không xuất hiện cho học sinh, không vào được qua ID/link và không tham gia số liệu tổng quan. Giờ mở và đóng vẫn theo máy chủ. Phát hành và hủy gửi lại an toàn. Hủy thu hồi link hiện có và giữ bản ghi bài giao.

`POST /api/attempts/start` vẫn mở hoặc quay lại lượt mới nhất. Để bắt đầu lượt kế tiếp, gửi `retryAfterAttemptId` của lượt đã nộp. Gửi lại cùng yêu cầu trả đúng lượt đã tạo; không tiêu tốn thêm lượt. Một học sinh chỉ có một lượt đang làm cho mỗi bài giao. Với xáo trộn riêng từng học sinh, lượt sau dùng seed riêng; mã đã chỉ định giữ nguyên.

Bài nhiều lượt dùng `after_close`, bao gồm điểm và đáp án. Hệ thống đợi hết 30 giây ân hạn lưu sau giờ đóng. Hạn từng lượt không thể vượt giờ đóng chung. Không công bố sớm hoặc gia hạn lại sau khi đã đóng, vì đáp án có thể đã được mở. Bảng lớp, báo cáo và CSV/XLSX dùng lượt mới nhất theo thứ tự bắt đầu, kể cả khi lượt đó còn đang làm. Các lượt cũ vẫn giữ trong lịch sử và dùng để đối chiếu, phúc khảo, chấm lại. Chính sách điểm cao nhất hoặc trung bình và quản lý kỳ thi chung nhiều lớp chưa triển khai.


## Kỳ thi chung nhiều lớp

Truyền `sharedExam: true` cùng ít nhất hai lớp cho `POST /api/assignments`. Phản hồi gồm `ids` của từng bài giao và `sharedExamId`. Danh sách người nhận được chốt theo từng lớp lúc tạo. Nếu một học sinh xuất hiện ở nhiều lớp trong danh sách người nhận, API từ chối để mỗi em chỉ có một nơi dự thi. Bài giao hiện có giữ nguyên quy tắc đối tượng.

`GET /api/shared-exams` và `GET /api/shared-exams/:id` chỉ hiển thị kỳ thi khi nhân sự quản lý được tất cả lớp liên quan. Phát hành, hủy và gia hạn có hiệu lực với tất cả các lớp trong cùng một giao dịch. Nếu bất kỳ lớp nào đã có lượt thi hoặc bài tự luận, kỳ thi không thể hủy. Khi hủy thành công, các link vào thi bị thu hồi. Điểm và đáp án được công bố theo chính sách sau giờ đóng chung. Báo cáo chấm vẫn ở cấp lớp.

## Kho tài sản

`GET /api/assets` liệt kê tệp nguồn và ảnh theo phạm vi của nhân sự. Giáo viên thấy tệp mình tải lên và ảnh mình đã tải lên, kể cả ảnh có nội dung trùng do hệ thống lưu một bản. Quản trị thấy các tài sản trong trường. Mỗi trang có tối đa 25 mục và có thể lọc loại, trạng thái hoặc tìm theo tên, MIME, SHA-256. Tìm tên hỗ trợ tiếng Việt không dấu.

`GET /api/assets/:kind/:id` trả metadata cùng đề và câu hỏi tham chiếu mà tài khoản được thấy. `PUT` trên cùng đường dẫn nhận trường boolean `archived`. Thao tác lưu trữ là tùy chọn của tài khoản. Tệp gốc, ảnh, tham chiếu đề và quyền tải qua đường dẫn hiện hành được giữ nguyên. Học sinh tiếp tục đọc hình qua quyền của bài làm.
