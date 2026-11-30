# 15 — Hiệu năng theo bốn mức tải

Windows 10.0.26200, Intel Core 7 245HX, 14 luồng khả dụng, 15 GiB RAM theo Node, Node 24.21.0. Máy khách HTTP và một tiến trình SmartExam chạy trên cùng máy. SQLite dùng bộ nhớ. Mỗi mức một lượt, theo đợt tối đa 100 yêu cầu đang chờ. Đề 22 câu, bốn mã, có mở bài, lưu, nộp và một phần ba học sinh gửi nộp lặp.

| Học sinh | Yêu cầu | req/s | p50/p95/p99 tổng (ms) | p95 lưu/nộp (ms) | p99 lưu/nộp (ms) | CPU (ms) | RSS cuối (MiB) | Lỗi |
|---:|---:|---:|---|---|---|---:|---:|---:|
| 100 | 334 | 387 | 210/278/281 | 135/261 | 136/262 | 1063 | 191 | 0 |
| 300 | 1000 | 384 | 231/398/405 | 140/404 | 141/407 | 2984 | 311 | 0 |
| 500 | 1667 | 364 | 218/417/436 | 120/423 | 120/439 | 5374 | 351 | 0 |
| 1000 | 3334 | 361 | 228/425/462 | 153/457 | 156/464 | 10079 | 386 | 0 |

Không có bài thiếu, trùng hoặc bằng chứng ghi lặp trong fixture. Bộ test kiểm tra điểm của mọi bài. Các lượt này không chứng minh 1.000 kết nối đồng thời. Chưa đo I/O đĩa, thời gian chờ khóa, RSS đỉnh, độ trễ Internet, tải OCR đồng thời hoặc soak nhiều giờ. Chạy lại trên staging với ổ đĩa bền vững trước khi công bố năng lực production.

Đặt `SMARTEXAM_LOAD_STUDENTS` là 100, 300, 500 hoặc 1000 và chạy `node --test --test-name-pattern "không mất bài, không trùng bài" tests/reliability.test.mjs`. CI mặc định giữ 300.
