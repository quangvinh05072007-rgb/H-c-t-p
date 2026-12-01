# 21 — Phần còn lại trước phát hành Core Professional

| Mốc | Tiến độ có bằng chứng | Phần còn lại |
|---|---|---|
| 0 Baseline | Chốt commit nền, CI và kiểm kê sơ bộ 30 nhóm | Rà từng contract engine trước khi đổi riêng module |
| 1 Platform | Hợp đồng đối tượng bài giao, lọc lớp/trường và link | Vòng đời phát hành, API thống nhất cho các domain còn lại, đường ghi snapshot |
| 2 Teacher Workspace | Dashboard một API, giao đích danh trong drawer | Thành viên, nhân bản lớp, bộ lọc kho, vòng đời tài sản |
| 3 Content | Nhập Word/Excel/PDF, OCR ở trang PDF có cả chữ và raster, 1.000 ca ma trận | Corpus độc lập, các bố cục PDF phức tạp, đánh giá bản in |
| 4 Distribution | Lớp/nhóm/cá nhân, link/QR, nháp/phát hành/hủy và 1–10 lượt, kỳ thi chung nhiều lớp | Báo cáo điểm toàn kỳ thi và chính sách điểm cao nhất/trung bình |
| 5 Runtime | Giữ baseline có xung đột thiết bị, offline và restart | Soak và hạ tầng thật, nhiều lượt có tệp tự luận riêng |
| 6 Grading | Giữ baseline biên nhận và quyền phúc khảo | Rubric tự luận, preview chấm lại, OMR dữ liệu thật, đối soát báo cáo |
| 7 Student | Vào bài qua login redirect, giữ luyện tập hiện có | Gom lịch sử/tự học và nghiệm thu điều hướng |
| 8 Admin/Design | Giữ vai trò, thêm chế độ mã mời giáo viên và smoke Admin | Workspace vận hành và accessibility ba vai trò |
| 9 Production | CI phát hành và diễn tập SQLite trên đĩa với 300, 500 và 1.000 học sinh, OCR, sao lưu và phục hồi | Staging, tải 500/1.000 trên volume staging, RPO/RTO, tài nguyên thật và phê duyệt |

Các nhánh cũ không merge nguyên nhánh. Riêng ba commit nhập đề được cherry-pick theo thứ tự và kiểm tra lại. Giữ modular monolith, SQLite WAL, engine chấm và đảo đề hiện hữu, không thêm AI. Chưa dùng kết quả nhánh để xác nhận sẵn sàng triển khai production.


## Kiểm định PDF ngoài kho mẫu

Mẫu đầu tiên là bản sao công khai của đề tham khảo tốt nghiệp THPT môn Toán từ năm 2025. Tệp có 5 trang vật lý, cả 5 có lớp chữ và ảnh. Chế độ nhập bằng ảnh nhận đúng thứ tự của 12 câu trắc nghiệm, 4 câu đúng/sai và 6 câu trả lời ngắn. Đối chiếu trực quan các câu 5, 11 và 12 phần I cho thấy hình và ký hiệu công thức xuất hiện trong ảnh sau khi cấu hình bộ phông chuẩn đi kèm PDF.js. Giáo viên vẫn cần xác nhận ảnh cắt và đáp án trước khi lưu. Mẫu này chưa đủ để đo độ chính xác trên tập tối thiểu 60 tài liệu.

SHA-256 của PDF đã chạy là `051d31c6cb5b45b36f2dbc35fe2531b22a1c587fb0a6eed29aae0bf329de47a9`. [Bản PDF được kiểm định](https://img.loigiaihay.com/picture/share_img/2024/1230/de-minh-hoa-toan-thpt-nam-2025-co-loi-giai-chi-tiet-1735532736.pdf).
