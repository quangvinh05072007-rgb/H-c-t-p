# 06 — Automated Test Report

Tất cả số liệu dưới đây được ghi nhận trực tiếp từ kết quả chạy lệnh thực tế trên môi trường Node.js v22.23.5 sau khi hoàn tất toàn bộ chỉnh sửa. Mọi kiểm thử đều chạy trên cơ sở dữ liệu cô lập (`:memory:` hoặc thư mục tạm `os.tmpdir()`), **không chạm vào `data/smartexam.db` thật**.

---

## 1. So sánh Trước & Sau Nâng cấp

| Bộ kiểm thử | Baseline (Trước nâng cấp) | Sau nâng cấp (Hiện tại) | Ghi chú thay đổi |
|---|---|---|---|
| TypeScript (`npm run typecheck`) | PASS (0 lỗi) | **PASS (0 lỗi)** | Giữ vững độ sạch kiểu trên toàn bộ `src/` |
| Frontend Pure Logic (`tsx --test src/utils/*.test.ts`) | 19/20 PASS (1 FAIL) | **20/20 PASS (0 FAIL)** (`0.99s`) | Đã sửa lỗi `-0` trong `src/utils/mathLabEngine.ts` |
| Active Core Server & Shared CI Suite (**26 file**) | 23 file pass, 2 file timeout, chưa có suite hardening | **123/123 PASS (0 FAIL)** (`19.62s`) | Đã sửa harness `breakthrough-core.test.mjs`, bổ sung 6 test hồi quy `security-hardening.test.mjs`, xác minh `reliability.test.mjs` |
| Benchmark Nhập đề & Phân loại (`node tests/bench/bench.mjs`) | Chưa đo | **704/704 câu đúng 100%, 0 lỗi âm thầm** | Đo thực tế trên 11 định dạng gồm Word OMML thật |
| Production Build (`npm run build`) | PASS | **PASS** | Đã tích hợp fix CSS Mobile & Login branding |

---

## 2. Chi tiết 26 File Kiểm thử Hoạt động (CI Gate — `.github/workflows/ci.yml`)

Toàn bộ 26 file sau chạy trong 1 lệnh `node --test` đạt **123/123 PASS, 0 FAIL, 0 SKIPPED** trong `19.62 giây`:

1. `tests/security-hardening.test.mjs` *(Mới bổ sung)* — 6 kiểm thử hồi quy bảo mật: `/api/health`, `/api/ready`, `X-Request-Id`, chặn leo thang giáo viên, mã mời giáo viên bằng `timingSafeEqual`, giới hạn tần suất đăng ký (`429`), chặn CSRF lệch `Origin`, cô lập dữ liệu chéo trường (IDOR), trung thực radar khi rỗng, chặn ZIP bomb.
2. `tests/breakthrough-core.test.mjs` *(Đã sửa harness bị treo)* — Bộ sinh biến thể tham số, chấm tương đương biểu thức, đánh giá tốc độ làm bài THPT 90 phút, Bản đồ nhiệt 2D giáo viên & giao bài củng cố 1-click.
3. `tests/grading.test.mjs` — Quy chế chấm điểm 3 phần THPT 2025.
4. `tests/formulas.test.mjs` — Xử lý công thức toán.
5. `tests/generate.test.mjs` — Sinh đề theo ma trận và trộn mã đề.
6. `tests/diagnose.test.mjs` — Chẩn đoán lỗi sai, Leitner SRS và chọn câu luyện tập.
7. `tests/math-verify.test.mjs` & `tests/math-api.test.mjs` — Kiểm chứng tương đương toán học.
8. `tests/core-engines.test.mjs` — Các lõi thuật toán dùng chung.
9. `tests/duplicate-detector.test.mjs` — Phát hiện câu hỏi trùng lặp.
10. `tests/editor-document.test.mjs` — Cấu trúc tài liệu trình soạn thảo TipTap + công thức.
11. `tests/exam-catalog.test.mjs` — Danh mục đề thi & lọc đề.
12. `tests/classroom-modules.test.mjs` — Quản lý lớp học, bài giao và học liệu.
13. `tests/import.test.mjs`, `tests/import-jobs.test.mjs`, `tests/word.test.mjs`, `tests/pdf-scan.test.mjs`, `tests/bench.test.mjs` — Pipeline nhập Word OMML, PDF, Excel/CSV, văn bản và gói nhập chuẩn.
14. `tests/omr-api.test.mjs` — API chấm phiếu tô OMR.
15. `tests/progress.test.mjs` & `tests/student-features.test.mjs` — Thi thử THPT 12/4/6, Speed Drill, mục tiêu điểm, dự báo bỏ bài nộp trắng, sổ lỗi sai.
16. `tests/pwa.test.mjs` — Kiểm tra manifest, service worker và điều kiện cài đặt PWA.
17. `tests/reports.test.mjs` — Báo cáo định kỳ theo giờ Việt Nam, xuất Excel thật, lịch tuần/tháng, ân hạn nửa đêm.
18. `tests/search.test.mjs` — Tìm kiếm tiếng Việt có/không dấu & chuẩn hóa Unicode tổ hợp.
19. `tests/startup.test.mjs` — Khởi động máy chủ và phản hồi `/api/meta`.
20. `tests/reliability.test.mjs` — Tải cao 300 học sinh / 1.000 request, 100 đăng nhập đồng thời, sao lưu & khôi phục DB, từ chối bản sao lưu hỏng.

---

## 3. Phân loại Minh bạch 29 File Kiểm thử Lịch sử (Giai đoạn 1–2)

Theo nguyên tắc không xóa test cũ để làm đẹp tỷ lệ vượt qua, 29 file còn lại trong `tests/` được giữ nguyên và phân loại rõ là **kiểm thử của kiến trúc Giai đoạn 1–2 đã bị thay thế** (ví dụ: test `/api/setup`, `/api/family/*` Cổng phụ huynh, `/api/admin/users` tài khoản `quanly`, giáo viên tự tạo câu hỏi vào ngân hàng chung trước khi chuyển độc quyền cho vai trò `admin`). Chi tiết xử lý dài hạn được nêu tại `12_KNOWN_LIMITATIONS.md`.
