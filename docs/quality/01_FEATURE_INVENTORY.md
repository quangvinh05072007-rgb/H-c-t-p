# 01 — Feature Inventory (Đối chiếu thực tế mã nguồn)

Tài liệu này liệt kê **chính xác các chức năng đang tồn tại và hoạt động thực tế** trong SmartExam (phiên bản 2026, kiến trúc 3 vai trò, **0% AI/LLM**).

---

## 1. Hệ thống Tài khoản & Phân quyền (3 vai trò)

| Vai trò | Mã vai trò | Phạm vi nghiệp vụ |
|---|---|---|
| **Quản trị nội dung** | `admin` | Quản lý Ngân hàng câu hỏi (tạo, sửa, duyệt, ẩn/khôi phục, xuất Excel), Nhập đề & Học liệu (Word/PDF/Excel/Văn bản/Gói `.zip`/`.json`), Quản lý Bài học tự học, Quản lý Chương trình (chuyên đề & dạng bài GDPT 2018). |
| **Giáo viên** | `teacher` | Tổng quan lớp dạy, Quản lý lớp học (mã tham gia lớp, bảng điểm, hồ sơ học sinh, Bản đồ nhiệt lỗ hổng 2D + giao bài củng cố 1-click), Kho đề & Tạo đề theo ma trận THPT 2025, Trộn mã đề in A4 / xuất Word-PDF, Giao bài cho lớp, Chấm phiếu OMR (OpenCV truyền thống), Báo cáo định kỳ (lọc ngày VN, xuất Excel, lịch tuần/tháng), Lời phê & Tem khích lệ. |
| **Học sinh** | `student` | Bảng điều khiển Bento (Focus Strip ưu tiên số 1, 4 KPI ngày/chuỗi/lỗi sai/bài gần nhất, Bài tập đang mở, Lịch kiểm tra sắp tới, Tiến độ học tập), Tự học theo chuyên đề & Phòng thí nghiệm Toán tương tác (Math Lab: khảo sát hàm bậc 3, hàm phân thức, tích phân Riemann, vòng tròn lượng giác), Luyện đề & Thi thử THPT 90 phút chuẩn 12/4/6, Luyện tức thì vô hạn theo biến thể tham số, Phòng thi phục hồi chống mất bài, Sổ tay lỗi sai (Leitner SRS), Lớp học (nhập mã lớp, học liệu), Hồ sơ & Kết quả học tập. |

---

## 2. Danh mục Module Chính & Luồng Dữ liệu

### 2.1 Nhóm Học sinh (`src/pages/student/*` & `src/App.tsx`)
- **Bảng điều khiển (`StudentBentoDashboard`):** `#/` — Gọi `GET /api/student/home`, `GET /api/student/goal`. Hiển thị bài tập đang làm dở / hạn gần nhất, mục tiêu ngày, chuỗi học, câu sai đến hạn, lịch kiểm tra sắp tới và tiến độ 7 ngày.
- **Phòng thi (`ExamRoom.tsx`):** `#/thi/:attemptId` — Gọi `GET /api/attempts/:id`, `PUT /api/attempts/:id/answers`, `POST /api/attempts/:id/submit`. Hỗ trợ đồng bộ đồng hồ máy chủ, lưu nháp tức thì vào `localStorage`, xếp hàng thử lại mỗi 8 giây khi mất mạng, cảnh báo đóng tab, khóa nộp trùng.
- **Tự học & Math Lab (`SelfStudy.tsx`):** `#/tu-hoc` — Lý thuyết theo 3 mạch kiến thức / 23 chuyên đề Toán 10–11–12 + bộ công cụ tương tác thuần toán học (`mathLabEngine.ts`).
- **Luyện đề & Thi thử (`Practice.tsx`, `EndlessPracticeStream.tsx`):** `#/luyen-tap` — Đề thi thử THPT 2025 (12 trắc nghiệm / 4 đúng-sai / 6 trả lời ngắn, 90 phút), Speed Drill 15 phút, và luyện vô hạn sinh biến thể tham số (`shared/parametricGenerator.mjs`) với 3 mức gợi ý.
- **Sổ tay lỗi sai (`MistakeNotebook.tsx`):** `#/so-tay-loi-sai` — Tự động thu thập câu sai & câu học sinh đánh dấu cờ, lập lịch ôn tập giãn cách (Leitner).
- **Lớp học (`StudentClass.tsx`):** `#/lop-hoc` — Tham gia lớp bằng mã mời lớp, chuyển lớp đang xem, xem học liệu & ghi nhận lượt xem.
- **Kết quả & Phân tích (`Result.tsx`, `AnswerReviewRoom.tsx`, `StudentProfile.tsx`):** `#/ket-qua/:id`, `#/ho-so` — Điểm theo quy chế 2025, nhận xét/tem của giáo viên, radar năng lực trung thực (chỉ hiển thị khi có dữ liệu thực).

### 2.2 Nhóm Giáo viên (`src/pages/teacher/*`)
- **Tổng quan (`TeacherHome.tsx`):** `#/` — Việc cần xử lý ưu tiên, KPI lớp phụ trách / bài đang mở / kho đề / mục cần phản hồi.
- **Không gian lớp học (`ClassWorkspace.tsx`, `ClassExtraViews.tsx`):** `#/lop`, `#/lop/:id` — Danh sách học sinh, tạo lớp sinh mã mời, theo dõi bài giao, bảng điểm, Bản đồ nhiệt 2D (Học sinh × Dạng bài cấp 4) kèm nút giao bài củng cố cá nhân hóa.
- **Kho đề & Trình soạn đề (`Exams.tsx`, `ExamBuilder.tsx`, `VariantShuffler.tsx`):** `#/de-thi`, `#/de-thi/moi` — Kiểm tra ma trận chuẩn THPT 2025 (`examMatrixValidator.ts`), lưu/xóa mẫu ma trận, trộn nhiều mã đề công bằng (`shared/generate.mjs`), xuất Word/PDF/phiếu tô (`examHandoff.ts`).
- **Chấm phiếu OMR (`OmrModal.tsx`, `server/omr.mjs`, `tools/omr_reader.py`):** Chấm phiếu tô trắc nghiệm bằng OpenCV + NumPy truyền thống (không dùng AI OCR).
- **Báo cáo định kỳ (`PeriodicReports.tsx`, `Report.tsx`):** `#/bao-cao` — Lọc theo múi giờ Việt Nam, so sánh kỳ trước, xuất file Excel thật, lập lịch tuần/tháng tự tạo báo cáo bù khi khởi động lại.

### 2.3 Nhóm Quản trị nội dung (`src/pages/admin/*`)
- **Ngân hàng câu hỏi (`Bank.tsx`):** `#/` — Tìm kiếm tiếng Việt có/không dấu, lọc theo khối/chuyên đề/dạng bài/trạng thái, sửa công thức bằng MathLive + TipTap, lịch sử chỉnh sửa & khôi phục phiên bản, hoàn tác thao tác hàng loạt, xuất Excel.
- **Nhập đề & Học liệu (`Import.tsx`):** `#/nhap-de` — Đọc trực tiếp `.docx` (giữ công thức OMML Equation, nhận diện đáp án tô đỏ/gạch chân/bảng đáp án), PDF có lớp chữ, Excel/CSV theo mẫu, văn bản dán và gói nhập chuẩn `.json`/`.zip` (đã chặn ZIP bomb).
- **Bài tự học & Chương trình:** Quản lý bài học lý thuyết và danh mục chuyên đề/dạng bài GDPT 2018.

---

## 3. Các tính năng Giai đoạn 1 KHÔNG còn tồn tại trong bản hiện tại
Nhằm đảm bảo tài liệu trung thực 100%, các mục sau (từng xuất hiện trong `README.md` cũ) **không có trong kiến trúc hiện hành**:
- Không có **Cổng phụ huynh** (`/#/phu-huynh`, `/api/family/*`).
- Không có **Trình thiết lập trường ban đầu (Setup Wizard)** (`/api/setup`).
- Không có **Tài khoản `quanly` / trang quản trị người dùng đa trường `/api/admin/users`** (đã chuyển sang 3 vai trò gọn `admin` / `teacher` / `student` kèm mã mời giáo viên ở phía máy chủ).
- Không có **tích hợp AI / LLM / API Key bên ngoài**.
