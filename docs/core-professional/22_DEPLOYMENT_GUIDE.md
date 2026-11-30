# 22 — Vận hành staging cho lát cắt Core Professional

## Điều kiện chạy

- Node 22 theo CI và cài từ `package-lock.json` bằng `npm ci`.
- Một tiến trình ghi SQLite. Gắn volume bền vững cho thư mục dữ liệu và bản sao lưu, có giới hạn quyền filesystem phù hợp. Không dùng ổ tạm.
- Đặt lớp HTTPS/reverse proxy trước ứng dụng. Xác minh login, cookie, Origin và `/api/ready` qua đúng máy chủ mà giáo viên sẽ mở. Link được tạo từ địa chỉ đang dùng; khi gửi QR, giáo viên cần mở từ hostname mà điện thoại học sinh truy cập được.
- Tắt demo ngoài môi trường thử. Tạo quản trị qua `npm run init-admin` và cài chính sách tự đăng ký giáo viên phù hợp. Đặt mã mời từ secret của máy chủ khi chọn chế độ `invite`.

## Trước khi áp dụng vào dữ liệu thật

1. Sao lưu SQLite và thực hiện restore thử trên tên miền staging. Giữ dữ liệu sản xuất ngoài môi trường test.
2. Kiểm tra quyền qua hai trường, liên kết tạo/đổi/thu hồi, học sinh không được giao và chính sách công bố kết quả.
3. Chạy workload thực tế trên volume, có bài thi và OCR song song. Ghi p95/p99, error rate, CPU/RAM đỉnh, disk I/O, lock và recovery.
4. Định nghĩa RPO/RTO theo hạ tầng thật; đo khôi phục từ bản sao lưu ngoài máy chủ trước khi chọn mốc.
5. Chạy luồng nhập/duyệt/phát hành và thi/điểm/phúc khảo bằng dữ liệu đại diện. Ghi phiên bản build, kết quả và người phê duyệt.

Khi lùi phiên bản, quay về commit đã xác minh với bản sao lưu tương ứng và quy trình lùi có kiểm thử. Xem [thay đổi schema](./11_MIGRATION_REPORT.md). Chưa có hạ tầng staging hoặc production trong phạm vi xác minh của PR này.
