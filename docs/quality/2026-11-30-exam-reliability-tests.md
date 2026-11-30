# Đối chiếu kiểm thử SmartExam tại 18401a4

Mốc gốc trên Windows, Node 24.21: 274/313 backend đạt, 39 lỗi. Bộ được chọn trong CI đạt 220/220. Nhánh này dùng cùng `npm test` cho CI và local, gồm `tests/*.test.mjs`, `server/*.test.mjs` và test logic TypeScript. `npm run test:browser` chạy hai luồng Chromium sau build.

Chính sách duy trì từ main: quản trị được cấp qua máy chủ, giáo viên/học sinh có thể tự đăng ký, Family không còn API, duyệt câu chung một bước. Hai tệp Family được cất tại `tests/legacy`. Bốn ca còn lại đánh dấu bỏ qua có lý do trong tiêu đề kết quả test. Các tính năng còn dùng trong cùng file tiếp tục được chạy.

Tên ca bên dưới thuộc commit gốc.

| # | Ca gốc | Phân loại và xử lý |
| ---: | --- | --- |
| 1 | `api.test.mjs:85` · Giáo viên nhập đề từ văn bản → nháp có nhãn Imported → sửa đáp án → duyệt | Rà lại vai trò: nhập/duyệt kho chung qua quản trị; giáo viên bị từ chối ở API quản trị. |
| 2 | `api.test.mjs:111` · Câu chưa duyệt không vào được đề | Fixture phải đặt autoApprove=false để tạo câu nháp thật. |
| 3 | `api.test.mjs:275` · Báo cáo lớp: phân tích câu hỏi, bản đồ nhiệt, gợi ý hành động; quản lý xem toàn trường và nhật ký | Tách kiểm định báo cáo lớp đang dùng khỏi các API tổng quan/nhật ký/tài khoản quản trị đã rút. |
| 4 | `api.test.mjs:306` · Không có AI: ảnh và PDF scan bị từ chối rõ ràng, hướng dẫn chuyển sang Word hoặc gói nhập | Dùng vai trò quản trị với tệp ảnh sai định dạng; PDF scan có bộ OCR riêng. |
| 5 | `api.test.mjs:314` · Xưởng A4 & Nhập đề: autoApprove câu hỏi, quét trùng lặp hàng loạt và cập nhật đề thi (PUT /api/exams/:id) | Giữ tạo, sửa đề dưới vai trò giáo viên; quét trùng hàng loạt thuộc quản trị. |
| 6 | `audit.test.mjs:179` · Xóa câu: chỉ người tạo/quản lý, bắt buộc lý do, xóa mềm; đổi đáp án câu đã dùng cần lý do | Xóa mềm thuộc quản trị; kiểm định lại lý do, câu đã dùng và trạng thái nháp thật. |
| 7 | `audit.test.mjs:219` · Xuất dữ liệu: đúng một dòng; chỉ giáo viên phụ trách lớp; đặt lại mật khẩu chỉ quản lý | Giữ kiểm định xuất dữ liệu và quyền lớp; bỏ kỳ vọng endpoint đặt lại mật khẩu cũ. Luồng cấp lại theo lớp có suite riêng. |
| 8 | `audit.test.mjs:245` · Quản lý xem nhật ký của trường mình (kể cả lần bị từ chối), không thấy trường khác; giáo viên không xem được | Tạm lưu kỳ vọng API nhật ký quản trị cũ; giữ test cơ sở dữ liệu append-only và nhật ký nghiệp vụ. |
| 9 | `curriculum.test.mjs:53` · Chủ web nhập chương trình → bản nháp; công bố rồi giáo viên, học sinh mới thấy | Giữ nhập/duyệt/xem chương trình; bỏ kỳ vọng endpoint lời nhắc đã rút. |
| 10 | `curriculum.test.mjs:81` · Câu hỏi gắn YCCĐ: qua gói (bỏ mã lạ), sửa câu, lọc ngân hàng, độ phủ | Gói chương trình dùng quyền quản trị; cấp fixture đã duyệt và tạo riêng câu nháp để đo độ phủ. |
| 11 | `curriculum.test.mjs:125` · Phiên bản mới: so sánh với bản đang dùng, công bố thì bản cũ lưu trữ, câu vẫn giữ mã; giáo viên không nhập chương trình | Dùng dữ liệu YCCĐ hợp lệ từ ca trước; quyền giáo viên trên endpoint nhập gói trả 403. |
| 12 | `exam-lifecycle.test.mjs:107` · Kho riêng của giáo viên, đề xuất vào kho chung, chủ web nhận hoặc trả lại | Giữ kiểm tra câu riêng và quyền dùng; bỏ nhánh workflow đề xuất/nhận/trả đã rút. |
| 13 | `exam-organize.test.mjs:98` · Gói nhập bản 2: một đề có thông tin đề và chia phần; câu ghi vị trí trong đề gốc | Kho chung chấp nhận scope NULL theo điều kiện đọc hiện tại; tiếp tục kiểm định metadata và vị trí câu. |
| 14 | `exam-organize.test.mjs:134` · Độ phủ ngân hàng không đếm câu trong kho riêng của giáo viên khác | Giáo viên dùng endpoint độ phủ dành cho tạo đề; vẫn kiểm định cách ly câu riêng. |
| 15 | `family-ui.test.mjs:33` · a dashboard response arriving after family logout cannot show the previous student again | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 16 | `family.test.mjs:48` · parent dashboard finalizes expired work and respects an individual extended deadline | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 17 | `family.test.mjs:65` · family access only class teacher or same-school admin may issue, inspect or revoke | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 18 | `family.test.mjs:75` · issued code is shown once, hashes stay at rest and family cookie cannot authenticate student routes | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 19 | `family.test.mjs:93` · family dashboard exposes only released completed results, own participation and safe topic suggestions | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 20 | `family.test.mjs:114` · rotating and revoking code immediately invalidate old code and all old family sessions | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 21 | `family.test.mjs:126` · family logout clears its cookie and invalidates the session | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 22 | `family.test.mjs:135` · expired code, expired family session and inactive student cannot read the dashboard | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 23 | `family.test.mjs:151` · family mutation rejects cross-site form requests without JSON content type | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 24 | `family.test.mjs:161` · guessing different invalid codes is limited per IP even with valid code on next try | Family đã rời main; lưu tệp đặc tả lịch sử ngoài bộ chạy mặc định. |
| 25 | `integrity.test.mjs:165` · Sửa đáp án đề đã giao rồi chấm lại: điểm đổi đúng, giờ nộp và XP không đổi, người không phải chủ đề bị chặn | Khác trường trả 404; giữ kiểm tra chủ đề, điểm, XP, thời điểm và bằng chứng. Thêm hồi quy phiên bản/biên nhận. |
| 26 | `ops.test.mjs:103` · Xuất ngân hàng ra Excel đúng mẫu nhập: xuất rồi nhập lại ra đúng câu, đáp án, chuyên đề | Xuất kho chung qua quản trị với fixture câu thuộc kho chung. |
| 27 | `ops.test.mjs:120` · Lịch sử phiên bản: mỗi lần sửa lưu bản cũ; khôi phục được; đổi đáp án câu đã dùng cần lý do và đúng người | Quản trị sử dụng API phiên bản và khôi phục, kiểm tra quyền và lý do thay đáp án. |
| 28 | `ops.test.mjs:151` · Thao tác hàng loạt: đổi chuyên đề/mức độ/lưu trữ, mỗi câu có phiên bản, hoàn tác đúng, không ghi đè câu đã sửa tiếp | Quản trị thực hiện chỉnh hàng loạt; vẫn kiểm tra không ghi đè chỉnh sửa về sau. |
| 29 | `ops.test.mjs:188` · Hàng loạt: không sửa được câu của người khác; trường khác bị chặn; người khác không hoàn tác thay | Giáo viên bị chặn ở tầng vai trò trước khi truy vấn; dùng quản trị cùng trường cho thao tác hợp lệ. |
| 30 | `ops.test.mjs:201` · Mẫu ma trận đề: lưu, dùng chung trong trường, kiểm tra hợp lệ, chỉ người tạo xóa | Khác trường trả 404; khác chủ cùng trường trả 403. |
| 31 | `phase-a-core.test.mjs:134` · A1 Auth: Bỏ Setup/Admin/Family, cho phép GV & HS tự đăng ký, chặn role=admin | Môi trường test không bật demo công khai; giữ kiểm định tự đăng ký và chặn role=admin. |
| 32 | `phase-a-core.test.mjs:209` · A1 & A3 Teacher: Toàn quyền ngân hàng, nhập đề 1 bước (import/commit), đề chính thức, bài tự học, báo cáo | Kỳ vọng giáo viên có toàn quyền cho nhiều tính năng đã rút. Giữ ca lịch sử có lý do và kiểm định các endpoint hiện hành qua suite phân quyền. |
| 33 | `review-ui.test.mjs:38` · Duyệt hai người bị vô hiệu hóa khi sửa nhãn, khôi phục, sửa hàng loạt và hoàn tác | Duyệt hai người đã rời main; giữ ca lịch sử có lý do. |
| 34 | `sharing.test.mjs:85` · Chia sẻ: chỉ người ra đề/quản lý; đề dùng chung ai trong trường cũng xem, xuất, nhân bản, giao cho lớp mình | Khác trường trả 404; giữ việc chia sẻ, xuất và sao chép trong cùng trường. |
| 35 | `sharing.test.mjs:164` · Duyệt hai người: chính sách do quản lý đặt; một người duyệt chưa đủ; người thứ hai không phải tác giả mới hoàn tất; sửa nội dung phải duyệt lại | Duyệt hai người đã rời main; giữ ca lịch sử có lý do. |
| 36 | `sharing.test.mjs:209` · Di trú: đề cũ (chưa có cột chia sẻ) mặc định dùng chung trong trường để không mất quyền xem | Fixture schema cũ thiếu cột options_json vốn cần cho dữ liệu câu hỏi; bổ sung cột và giữ test di trú. |
| 37 | `teacher-features.test.mjs:87` · Độ phủ ngân hàng: bảng đủ 23 chuyên đề × 3 mức × 3 loại, số đề thi thử ghép được khớp số câu | Đọc bảng độ phủ quản trị bằng tài khoản quản trị; kiểm tra giáo viên/học sinh bị chặn. |
| 38 | `teacher-features.test.mjs:99` · Câu cần sửa: gắn nhãn từ bài làm, phát hiện câu trùng; mở câu theo id | Ca nhãn trùng dùng hai câu trong kho chung; kiểm tra quyền đọc báo cáo chất lượng. |
| 39 | `teacher-features.test.mjs:134` · Đề cấu trúc Bộ bằng 1 nút: đúng 12/4/6, 90 phút; đề tương đương cùng ma trận khác câu | Chỉ quản trị tạo đề chính thức; giữ kiểm tra 12/4/6, 90 phút và đề tương đương. |
