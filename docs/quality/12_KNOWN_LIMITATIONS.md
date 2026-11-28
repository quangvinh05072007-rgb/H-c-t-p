# 12 — Known Limitations & Deferred Items

Danh sách minh bạch các giới hạn hiện tại và hạng mục chưa xử lý trong đợt nâng cấp này để đội vận hành và phát triển chủ động theo dõi.

---

## 1. Môi trường Git không tồn tại trong Workspace hiện tại
- Workspace hiện hành không có thư mục `.git`. Do đó không tạo nhánh Git (`upgrade/smartexam-professional-2026`) hay commit SHA tại chỗ. Khi đẩy mã nguồn lên kho GitHub đích, người quản trị kho chỉ cần tạo nhánh và commit toàn bộ thay đổi đã được kiểm chứng này.

## 2. 29 File Kiểm thử Lịch sử của Kiến trúc Giai đoạn 1–2
- Trong thư mục `tests/` có 55 file kiểm thử: **26 file đang hoạt động** (được đưa vào `.github/workflows/ci.yml`, đạt **123/123 PASS**) và **29 file cũ** viết cho kiến trúc Giai đoạn 1–2 (các tính năng đã bị gỡ khỏi sản phẩm trước đợt này như Cổng phụ huynh `/api/family/*`, Setup Wizard `/api/setup`, quản trị đa trường `/api/admin/users`, duyệt 2 người).
- Theo nguyên tắc minh bạch, các file cũ không bị xóa để che giấu; đội dự án nên ra quyết định chính thức di chuyển chúng vào `tests/legacy/` hoặc viết lại nếu có kế hoạch khôi phục từng tính năng.

## 3. Cảnh báo Phụ thuộc Dev & Mức Thấp (`bun audit`)
- **`vite@5.4.21` / `esbuild@0.21.5` (9 cảnh báo: 1 high, 7 moderate, 1 low):** Chỉ sử dụng ở bước phát triển (`npm run dev`) và đóng gói (`npm run build`), **không chạy trong máy chủ production (`npm start`)**. Nâng cấp sang Vite 6/7 là thay đổi major (kéo theo `@vitejs/plugin-react` và cấu hình tương thích), nên được trì hoãn để tránh rủi ro vỡ hệ thống build hiện tại.
- **`katex@0.16.47` (1 cảnh báo mức Low — `GHSA-238p-pmpm-9mq7`):** SmartExam không bật tùy chọn `trust: true` của KaTeX nên không kích hoạt luồng khai thác chính; sẽ nâng cấp lên `katex >= 0.18.2` ngay khi `@tiptap/extension-mathematics` cập nhật peer dependency tương thích.

## 4. Kích thước Gói Xuất Đề Nặng (`examHandoff-*.js`)
- Chunk `examHandoff-*.js` có dung lượng thô `9.06 MB` (`2.23 MB` gzip) do gom bộ chuyển đổi xuất `.docx` + `.pdf` + `mathjax-full` chạy hoàn toàn phía trình duyệt (không cần máy chủ xử lý hay gọi dịch vụ ngoài).
- Chunk này đã được tách **tải động (lazy on-demand)** — chỉ tải khi Giáo viên thực sự nhấn nút xuất đề Word/PDF, **không ảnh hưởng đến tốc độ tải trang của Học sinh hay các trang chính khác**.

## 5. Tính năng Chấm phiếu OMR Yêu cầu Cài Python/OpenCV Cục bộ
- Chấm phiếu tô OMR (`tools/omr_reader.py`) là tùy chọn bổ sung sử dụng OpenCV + NumPy truyền thống. Nếu máy chủ chưa chạy `tools/setup-omr.bat` (Windows) hoặc `tools/setup-omr.sh` (Linux/macOS), toàn bộ các tính năng thi trực tuyến, chấm tự động và báo cáo vẫn hoạt động bình thường; riêng tính năng chấm ảnh phiếu tô sẽ thông báo cần môi trường Python OpenCV.

## 6. PWA Service Worker trong Mạng LAN HTTP
- Theo chuẩn bảo mật trình duyệt, Service Worker và nút cài đặt PWA yêu cầu **HTTPS** hoặc **`localhost`**. Khi triển khai trong mạng LAN nội bộ bằng địa chỉ IP trần qua HTTP (`http://192.168.x.x:4700`), học sinh vẫn làm bài thi bình thường trên trình duyệt (kèm cơ chế lưu nháp `localStorage`), nhưng trình duyệt sẽ không kích hoạt cài đặt PWA độc lập trừ khi bọc HTTPS nội bộ.
