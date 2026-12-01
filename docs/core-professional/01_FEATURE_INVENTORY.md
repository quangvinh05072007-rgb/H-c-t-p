# 01 — Kiểm kê năng lực và thứ tự kiểm chứng

Các trạng thái dưới đây là đánh giá ban đầu ở mốc nền, không phải nghiệm thu phát hành. Staff gồm Admin và Giáo viên theo phạm vi route. HS là học sinh. Giữ các API và dữ liệu cũ cho tới khi có test tương thích và phương án phục hồi.

| # | Năng lực | Component và API/nguồn | Dữ liệu và quyền | Trạng thái, bằng chứng và việc kế tiếp |
|---|---|---|---|---|
| 01 | Document Intake | ExamBuilder, WordExamComposer, `importAndLessons.mjs`, `importers.mjs` | import_jobs, documents, Staff theo chủ sở hữu | PARTIAL. Test Word/PDF/Excel. Đối chiếu ba commit nhập đề. |
| 02 | Layout & OCR | PdfQuestionCrop, photosToPdf, `scan-import.mjs` | documents, images, Staff | PARTIAL. Chromium cắt vùng đã đạt. PDF hỗn hợp cần corpus riêng. |
| 03 | Math Rendering | MathText, RichField, KaTeX, Word OMML | Nội dung câu, theo quyền nguồn | PARTIAL. Test công thức; kiểm định bố cục Word/PDF độc lập. |
| 04 | Math Validation | `math-engine.mjs`, `math-verify.mjs` | Biểu thức và đáp án, route xác minh giới hạn | PARTIAL. Test tương đương; bổ sung chính sách sai số từng đề. |
| 05 | Question & Version | Bank, QuestionEditor, `questions.mjs` | questions, question_versions, Staff/Admin | PARTIAL. Test phiên bản và bulk. Chuẩn hóa quy trình phát hành nội dung. |
| 06 | Curriculum | Curriculum, `curriculum.mjs` | curricula, outcomes, Admin ghi | PARTIAL. Test nhập/duyệt chương trình, còn kiểm định taxonomy GDPT. |
| 07 | Assets | ExamLibrary, PdfQuestionCrop, route documents/images | documents, images, image_owners | PARTIAL. Test quyền tài sản. Xác định quan hệ tài sản tham chiếu và vòng đời. |
| 08 | Search | Bank, `search.mjs`, MiniSearch | Chỉ mục theo trường; lọc quyền | PARTIAL. Tìm không dấu đã test. Đo phân trang, FTS5 và RAM trên tập lớn. |
| 09 | Import Review | WordExamComposer, `importQuality.mjs` | Nháp và kết quả job; Staff | PARTIAL. Có chặn dữ liệu thiếu. Cần đo lỗi âm thầm trên mẫu độc lập. |
| 10 | Export | ExamPrintModal, export Word/PDF/ZIP | Snapshot và mã đề theo quyền Staff; PDF HS theo công bố | PARTIAL. Test round-trip Word và PDF. Kiểm tra A4 đa dạng. |
| 11 | Composition | ExamBuilder, `examsAndOmr.mjs` | exams, exam_items, Staff | PARTIAL. Đề trắc nghiệm hiện hành chạy. Tự luận theo câu chưa nghiệm thu. |
| 12 | Blueprint | DetailedMatrix, `generate.mjs`, API generate | blueprint_templates, bank scope | PARTIAL. Có ma trận chi tiết và tỉ lệ, cần 1.000 ca nghiệm thu. |
| 13 | Variants | VariantShuffler, `generate.mjs` | exam_variants, seed, Staff | PARTIAL. Test ánh xạ đáp án và chùm. Đồng nhất giới hạn mã. |
| 14 | Publication | Exams, ExamLibrary, update/official | Snapshot và phiên bản đề | PARTIAL. Đề khóa khi đã dùng. Cần chuẩn hóa draft/published. |
| 15 | Distribution | AssignExamDrawer, POST assignments | assignments, target_json, giáo viên phụ trách | PARTIAL. Đã thêm giao cá nhân/nhóm ở luồng chung. Có link và QR; còn vòng đời kỳ thi và nhiều lượt. |
| 16 | Session | ExamRoom, attempts/start | attempts, một lượt mỗi bài giao/HS | PARTIAL. Test tải và hạn theo server. Cần chính sách nhiều lượt. |
| 17 | Synchronization | ExamRoom, attempts/save | Phiên bản và bản lưu cục bộ | PARTIAL. Chromium mất mạng; cần test soak theo hạ tầng. |
| 18 | Submission | ExamRoom, attempts/submit, accept-late | Bản chốt và bản muộn, HS/GV theo quyền | PARTIAL. Test phát lại và reload. Cần mở rộng ma trận lỗi mạng. |
| 19 | Grading | `grading.mjs`, fix-answer | exam_answer_revisions, evidence, quyền Staff | PARTIAL. Test đúng/sai, phiên bản và phúc khảo. Cần xem trước chấm lại. |
| 20 | Results & Appeals | Result, MyAppeals, Report | attempts, score_appeals, chính sách công bố | PARTIAL. Test trì hoãn đáp án. Cần đối soát mọi kênh. |
| 21 | Monitoring | Report, events của ExamRoom | events_json, Staff theo lớp | PARTIAL. Có tín hiệu sự kiện; không coi là bằng chứng gian lận tự động. |
| 22 | Classroom | Classes/ClassWorkspace/StudentClass, classes | classes, class_members, GV/HS theo quan hệ | PARTIAL. Có lớp lưu trữ, lớp nhiều thành viên; cần rà workspace. |
| 23 | Student Account | StudentAccounts, `studentAccounts.mjs` | users, sessions, Staff theo lớp | PARTIAL. Test Excel/reset. Cần test ba vai trò trong trình duyệt. |
| 24 | Practice | Practice/SelfStudy, practice routes | attempts, học liệu, HS | PARTIAL. Có sinh rule-based và luyện lại; kiểm định trải nghiệm. |
| 25 | Mastery & Revision | Progress, `spaced.mjs`, `progress.mjs` | evidence, review_items, HS/GV theo quyền | PARTIAL. Test lịch ôn, cần đối soát bản đã chấm lại. |
| 26 | Reporting | Report, PeriodicReports, `reports.mjs` | attempts và snapshot báo cáo | PARTIAL. Có export; cần đối soát điểm chính thức và đầu số mẫu. |
| 27 | Authz | Login, `authAndSystem.mjs`, `security.mjs` | users/sessions, RBAC và quyền vật thể | PARTIAL. Test nhiều vai trò/trường; còn chốt chế độ đăng ký khi triển khai công khai. |
| 28 | Integrity | `db.mjs`, backup/restore | SQLite WAL | PARTIAL. Có migration và backup; cần thay đồng bộ snapshot qua nhận diện SQL. |
| 29 | Jobs | ImportJobsPanel, `import-jobs.mjs` | import_jobs theo trường/chủ | PARTIAL. Test cancel/retry. Cần soak OCR song song với thi. |
| 30 | Reliability | health/ready, workflow CI, PWA | Runtime, audit, backup | PARTIAL. Baseline 300 thử thành công, thiếu nghiệm thu staging và recovery cấp hạ tầng. |

Các mốc tiếp tục theo phụ thuộc. Platform chốt hợp đồng dữ liệu và phân quyền trước Workspace. Content đi trước phát hành đề. Distribution đi trước kỳ thi toàn trình. Runtime và Grading đi trước kết quả và trải nghiệm HS. Admin, accessibility và production được nghiệm thu qua ba vòng riêng với bằng chứng mới.
