# 07 — Quyền theo đối tượng

| Hành động | Quản trị | Giáo viên | Học sinh | Kiểm tra |
|---|---|---|---|---|
| Xem tổng quan giáo viên | Lớp hoạt động cùng trường | Lớp hoạt động mình phụ trách | 403 | Staff và lớp trên máy chủ |
| Giao đề, toàn lớp hoặc nhóm/cá nhân | Lớp cùng trường | Lớp phụ trách và được dùng đề | 403 | Lớp, quyền dùng đề, học sinh hoạt động và membership |
| Tạo, đổi, thu hồi link | Bài giao cùng trường | Bài giao của lớp phụ trách | 403 | Trường và lớp; không trả digest |
| Xem trạng thái link | Bài giao cùng trường | Lớp phụ trách | 403 | Không trả URL đã phát hành |
| Vào bài bằng link | Không dùng route học sinh | Không dùng route học sinh | Có tài khoản, đúng trường, đúng lớp, đúng đối tượng | Token còn hạn, lớp hoạt động, thời gian mở và lượt làm hiện tại |
| Nội dung và tệp của đề | Phạm vi trường theo route | Theo quyền đề và tài sản | Theo bài làm và chính sách công bố | Giữ các ca cách ly tài sản và đáp án của baseline |
| Tự đăng ký | Không tự cấp vai trò | Mở hoặc cần mã mời theo cấu hình | Giữ luồng hiện tại | Mã mời không cấp quyền Admin, có giới hạn lượt thử |

Kiểm định API thuộc `teacher-features.test.mjs`, `security-hardening.test.mjs`, `security-rbac.test.mjs`, `teacher-asset-security.test.mjs` và `result-visibility-security.test.mjs`. Chưa có một ma trận duy nhất bao trùm mọi route lịch sử. Không dùng ma trận này để cấp quyền cho chức năng còn thiết kế.
