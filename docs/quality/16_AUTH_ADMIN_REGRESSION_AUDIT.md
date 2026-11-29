# Rà soát bổ sung — đăng nhập, quản trị và hồi quy ứng dụng

## Phạm vi
- Cơ sở: nhánh upgrade/auth-admin-dashboard, commit b24c919.
- Không đổi schema, thuật toán chấm điểm hoặc dữ liệu thật.
- Kiểm thử xác thực, vai trò, từ chối JSON không hợp lệ, đăng xuất khi mất mạng, điều hướng và hiển thị dashboard trên desktop/mobile.

## Sửa lỗi
- Máy chủ trả 400 thay vì 500 đối với JSON null hoặc giá trị không phải object.
- API client phân biệt timeout, mất kết nối, JSON hỏng và nội dung sai định dạng; timeout bao gồm đọc response.
- Đăng xuất không báo thành công khi máy chủ chưa xác nhận.
- Đồng bộ giới hạn độ dài trường đăng ký với backend, sửa biểu thức pattern tương thích trình duyệt.
- Đồng bộ npm test và CI qua test inventory; bắt buộc phân loại mọi tệp test mới.

## Kiểm thử
- 33 tệp backend/shared active, gồm 32 tệp trong tests/ và 1 tệp trong server/.
- 28 tệp ngoài gate cũ: giữ lại trong danh mục legacy để kiểm tra/di trú có chủ đích. Không tuyên bố các test này đều lỗi hay đều lỗi thời; cần đánh giá từng test trước khi chuyển sang core.
- npm run test:legacy là bộ chẩn đoán riêng, có thể thất bại do hợp đồng cũ. Không bỏ qua thất bại core.
- CI chạy frontend pure logic, build, browser smoke giáo viên và browser smoke đăng nhập/quản trị/học sinh, audit dependency mức high/critical production.
- Không coi CI xanh là bằng chứng mọi nhánh chức năng đều không lỗi; vẫn cần UAT dữ liệu thật, môi trường LAN/Windows, OMR và tải thực tế.
