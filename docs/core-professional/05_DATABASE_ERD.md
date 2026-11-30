# 05 — Quan hệ dữ liệu đang sử dụng

```mermaid
erDiagram
  SCHOOLS ||--o{ USERS : contains
  SCHOOLS ||--o{ CLASSES : contains
  USERS ||--o{ CLASSES : teaches
  CLASSES ||--o{ CLASS_MEMBERS : has
  USERS ||--o{ CLASS_MEMBERS : joins
  EXAMS ||--o{ EXAM_ITEMS : contains
  QUESTION_CONTENTS ||--o{ EXAM_ITEMS : freezes
  EXAMS ||--o{ EXAM_VARIANTS : has
  EXAMS ||--o{ ASSIGNMENTS : used_by
  CLASSES ||--o{ ASSIGNMENTS : receives
  ASSIGNMENTS ||--o| ASSIGNMENT_LINKS : exposes
  ASSIGNMENTS ||--o{ ATTEMPTS : has
  USERS ||--o{ ATTEMPTS : takes
  ATTEMPTS ||--o{ SCORE_APPEALS : receives
  ATTEMPTS ||--o{ EVIDENCE : contributes
  EXAMS ||--o{ EXAM_ANSWER_REVISIONS : corrects
```

Sơ đồ mô tả quan hệ nghiệp vụ. `server/db.mjs` là nguồn để xác định khóa ngoại vật lý. `class_members` có PK kép và được ưu tiên khi đọc. `attempts` có unique index theo bài giao và học sinh, chỉ áp dụng khi có bài giao. `assignments.target_json` lưu người nhận đích danh; NULL biểu thị cả lớp. `assignment_links` có một hàng tối đa cho mỗi bài và digest duy nhất.

Đề hiện tại vẫn có các trường danh sách JSON, bảng quan hệ đề và `question_contents`. Cơ chế đồng bộ khi ghi chưa được thay ở nhánh này. Snapshot đã phát hành và sửa đáp án tuân theo cơ chế phiên bản/biên nhận của baseline. Không chuyển SQLite sang PostgreSQL trước khi có dữ liệu lock và I/O trên tải thật.
