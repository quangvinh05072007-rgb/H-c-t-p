# 02 — System Architecture

## 1. Tổng quan kiến trúc

SmartExam vận hành theo kiến trúc **Monolith mô-đun (Modular Monolith)** đơn giản, tốc độ cao, chạy trên **1 tiến trình Node.js 22 duy nhất** mà không cần máy chủ cơ sở dữ liệu rời hay dịch vụ đám mây bên ngoài:

```text
┌────────────────────────────────────────────────────────────────────┐
│  Trình duyệt (Desktop / Tablet / Mobile — PWA)                     │
│  React 18 + TypeScript + Vite 5 + KaTeX + MathLive + TipTap        │
│  Hash Router (#/...) · Offline Draft Sync (localStorage)           │
└───────────────────────────────┬────────────────────────────────────┘
                                │ HTTP(S) JSON + HttpOnly Cookie
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│  Node.js 22 HTTP Server (server/index.mjs -> server/app.mjs)       │
│  ├─ Security Layer: CSP, HSTS, X-Frame-Options, Permissions-Policy │
│  │  CSRF Origin/Host check, Rate Limiter (login + register)        │
│  ├─ Observability: X-Request-Id UUID, /api/health, /api/ready      │
│  ├─ Auth & RBAC: Async scrypt password hashing, 3 roles            │
│  ├─ Route Modules (server/routes/):                                │
│  │   authAndSystem · questions · student · examsAndOmr             │
│  │   classesAndReports · importAndLessons · breakthrough           │
│  └─ Shared Math & EdTech Core (shared/*.mjs):                      │
│      grading · generate · diagnose · mathVerify · classify         │
│      parse · omml · docx · sheet · exportExam · parametricGenerator│
└───────────────────────────────┬────────────────────────────────────┘
                                │ SQL (Prepared Statements, WAL mode)
                                ▼
┌────────────────────────────────────────────────────────────────────┐
│  SQLite (node:sqlite DatabaseSync) — data/smartexam.db             │
│  + Sao lưu định kỳ data/backups/ + Kênh OMR OpenCV tùy chọn (tools/)│
└────────────────────────────────────────────────────────────────────┘
```

---

## 2. Nguyên tắc ranh giới nghiệp vụ (No-AI Boundary)

SmartExam **không gọi bất kỳ dịch vụ AI, LLM hay API bên ngoài nào**:
- **Đánh giá & Chấm điểm:** Thuật toán xác định (`shared/grading.mjs`) + kiểm chứng tương đương biểu thức toán học (`shared/mathVerify.mjs`, Compute Engine chạy cục bộ).
- **Sinh đề & Biến thể:** Ma trận trọng số, hoán vị mã đề có kiểm soát (`shared/generate.mjs`) và bộ sinh tham số xác định (`shared/parametricGenerator.mjs`).
- **Phân loại & Luyện tập thích ứng:** Bộ phân loại chuyên đề theo từ khóa/luật trọng số (`shared/classify.mjs`), chẩn đoán lỗi sai & Leitner SRS (`shared/diagnose.mjs`).
- **Đọc đề & OMR:** Phân tích XML của Microsoft Word (`shared/omml.mjs`, `shared/docx.mjs`), đọc Excel/CSV (`shared/sheet.mjs`), đọc PDF lớp chữ (`shared/pdfText.mjs`), và chấm phiếu tô bằng OpenCV + NumPy truyền thống (`tools/omr_reader.py`).

---

## 3. Tầng Quan sát & Vận hành (Observability)

- **Liveness Probe:** `GET /api/health` → `{ status: "ok", uptimeSec, timestamp }` (HTTP 200).
- **Readiness Probe:** `GET /api/ready` → Thực thi `SELECT 1` và kiểm tra bảng `users` trên SQLite; trả `200 { status: "ready", db: "ok" }` hoặc `503` nếu DB không sẵn sàng.
- **Correlation ID:** Mọi phản hồi HTTP đều gắn header `X-Request-Id` (UUID v4). Các phản hồi lỗi chuẩn hóa dạng `{ error, code, requestId }` và ghi log lỗi kèm `[requestId]` ở phía máy chủ.

---

## 4. Tầng Dữ liệu & Khả năng phục hồi

- **Cơ chế SQLite:** Dùng `node:sqlite` (`DatabaseSync`) tích hợp sẵn trong Node.js 22 — không phụ thuộc native addon bên ngoài (loại bỏ lỗi biên dịch C++ trên Windows).
- **Chống mất bài thi (`ExamRoom.tsx` + `attempts`):**
  - Mỗi thao tác chọn đáp án của học sinh được lưu tức thì vào `localStorage` kèm số phiên bản (`ver`).
  - Máy khách đồng bộ bất đồng bộ lên `PUT /api/attempts/:id/answers`; nếu mất mạng sẽ tự xếp hàng và thử lại mỗi 8 giây hoặc ngay khi trình duyệt báo `online`.
  - Đồng hồ đếm ngược tính theo độ lệch thời gian máy chủ (`serverNow`), hạn chế sai lệch đồng hồ máy cá nhân.
  - Phía máy chủ khóa giao dịch nộp bài, chống nộp trùng khi bấm liên tục hoặc gửi song song.
- **Sao lưu & Khôi phục:** Tự động sao lưu cơ sở dữ liệu vào `data/backups/` khi khởi động và định kỳ mỗi 6 giờ; xác thực tính toàn vẹn trước khi khôi phục.
