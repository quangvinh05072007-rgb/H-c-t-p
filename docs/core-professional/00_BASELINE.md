# 00 — Phiên bản nền

Nhánh nâng cấp `codex/core-professional` xuất phát từ commit `571cbb6599fc652b161dae511cd9a9537ca9d885` trong [PR nháp #26](https://github.com/quangvinh05072007-rgb/H-c-t-p/pull/26). `main` trên GitHub tại thời điểm đối chiếu là `18401a4`. Dùng phiên bản mới đã kiểm chứng để giữ các sửa lỗi về bài thi, thay vì quay về main cũ. PR #26 chưa được hợp nhất.

- [CI nền trên Node 22](https://github.com/quangvinh05072007-rgb/H-c-t-p/actions/runs/46427342935) đạt TypeScript, backend, frontend, production build, Chromium giáo viên/học sinh và audit phụ thuộc.
- [Phân loại 39 ca gốc](../quality/2026-11-30-exam-reliability-tests.md). 25 ca được sửa theo hợp đồng đang hỗ trợ, 10 ca Family được giữ làm lịch sử, 4 ca lịch sử được đánh dấu bỏ qua có lý do.
- Kiểm thử tải nền 10 lượt × 300 học sinh trên Windows Node 24.21. p95 lưu 149–182 ms, nộp 261–329 ms. Mất mạng và khởi động lại được thử riêng. Chưa chứng nhận tải 500–1.000 học sinh, production hay toàn bộ luồng ba vai trò.
- Các điểm đã sửa và có hồi quy gồm nhận bài đến muộn sau khi hệ thống chốt, phiên bản bản lưu, phục hồi ý định nộp và chấm lại có biên nhận. Kết quả gate này không thay thế đánh giá bảo mật phát hành Core Professional.

## Đối chiếu nhánh tham chiếu

| Nhánh | So với main | Quyết định |
|---|---|---|
| `codex/nhap-de-giao-vien` | Đi trước 3 commit, 18 tệp thay đổi theo bản đối chiếu đã lưu | Xem xét nhập theo trang, crop và bảng đáp án riêng trong milestone Content. Kiểm thử hồi quy Word, PDF hỗn hợp và Excel trước khi tích hợp. |
| `upgrade/assignment-detail` | 1 commit riêng, đi sau 113. Diff riêng chỉ sửa Report.tsx | Xem như tham chiếu trải nghiệm. Luồng báo cáo hiện tại có xử lý chấm lại mới hơn. |
| `fix/smartexam-release-reliability` | 1 commit riêng, đi sau 2 | So sánh nội dung với bản hợp nhất #24 và PR #26. Dùng baseline đã đạt CI. |
| `upgrade/teacher-workspace`, `ui/student-layout` | Đi sau 114 và 156, không có commit riêng | Dùng mã hiện tại để đánh giá UI. |

## Nguồn

`src/` chứa React, route theo vai trò và giao diện. `server/` chứa HTTP, SQLite, route domain, worker và engine phía máy chủ. `shared/` chứa hợp đồng nội dung, chấm, ma trận và tiện ích dùng chung. `tests/` và `.github/workflows/` là nguồn nghiệm thu. `tools/` phục vụ vận hành và OMR. `public/` chứa tài nguyên công khai và PWA. Xem thêm [kiến trúc nền](../quality/02_ARCHITECTURE.md), [giới hạn đã biết](../quality/12_KNOWN_LIMITATIONS.md) và [inventory Core](./01_FEATURE_INVENTORY.md).
