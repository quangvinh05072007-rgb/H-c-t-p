# 07 — Performance & Scalability Benchmark

Mọi thông số dưới đây là **kết quả đo đạc trực tiếp** trên môi trường Node.js v22.23.5 (SQLite WAL mode trên đĩa cứng tạm `os.tmpdir()`).

---

## 1. Kiểm thử Chịu tải Đồng thời (từ `tests/reliability.test.mjs`)

| Kịch bản tải | Quy mô | Tổng thời gian | p50 | p95 | Max | Độ tin cậy & Toàn vẹn dữ liệu |
|---|---|--:|--:|--:|--:|---|
| **300 học sinh thi đồng thời** (mở đề, lưu nháp nhiều đợt, bấm nộp bài song song trùng lặp) | 300 học sinh / **1.000 HTTP requests** | `3.245 ms` | **`300 ms`** | **`404 ms`** | **`483 ms`** | **0 bài bị mất, 0 bản nộp trùng lặp, 100% điểm số chính xác** |
| **100 đăng nhập đồng thời** (đo độ trễ tuyến khác khi `scrypt` chạy song song) | 100 login + tuyến đọc đồng thời | — | — | — | **`70 ms`** | `scrypt` bất đồng bộ **không làm nghẽn Event Loop** |
| **Sao lưu & Khôi phục dữ liệu** | Backup SQLite + kiểm thử bản hỏng | — | — | — | — | Khôi phục toàn vẹn 100%; tự động từ chối file sao lưu hỏng |

---

## 2. Độ trễ API trên SQLite Đĩa cứng (100 request/tuyến, dữ liệu mẫu đã seed)

| Endpoint | Vai trò | Tỷ lệ thành công | p50 | p95 | p99 | Max |
|---|---|--:|--:|--:|--:|--:|
| `GET /api/health` | Công khai | 100/100 | `0.90 ms` | `2.14 ms` | `6.43 ms` | `6.43 ms` |
| `GET /api/ready` | Công khai (SQLite `SELECT 1`) | 100/100 | `0.89 ms` | `1.51 ms` | `3.89 ms` | `3.89 ms` |
| `GET /api/meta` | Công khai | 100/100 | `1.29 ms` | `2.05 ms` | `4.90 ms` | `4.90 ms` |
| `GET /api/student/home` | Học sinh (`hs.an.nm`) | 100/100 | `2.78 ms` | `3.90 ms` | `9.79 ms` | `9.79 ms` |
| `GET /api/classes` | Giáo viên (`gv.lan`) | 100/100 | `1.52 ms` | `2.78 ms` | `4.17 ms` | `4.17 ms` |
| `GET /api/questions?limit=50` | Quản trị (`admin`) | 100/100 | `4.40 ms` | `6.11 ms` | `8.64 ms` | `8.64 ms` |

Tất cả các API cốt lõi đều đạt **p95 dưới 7 ms** trên máy đơn, đủ sức đáp ứng mượt mà cho quy mô một trường THPT (nhiều lớp thi cùng lúc trong mạng LAN hoặc VPS nhỏ).

---

## 3. Kích thước Gói Production Build (`dist/assets/` sau bản build cuối)

Ứng dụng áp dụng **code-splitting theo trang (React.lazy)** để giữ tải trang ban đầu gọn nhẹ:

| Tệp tài nguyên (`dist/assets/`) | Kích thước thô | Kích thước Gzip | Thời điểm tải |
|---|--:|--:|---|
| `index-*.js` (Khung ứng dụng & Router) | `368.76 kB` | **`88.17 kB`** | Tải ban đầu |
| `index-*.css` (Design System 2026) | `525.32 kB` | **`87.45 kB`** | Tải ban đầu |
| `StudentHome-*.js` | `29.22 kB` | `5.63 kB` | Lazy (Học sinh) |
| `ExamRoom-*.js` | `53.88 kB` | `12.03 kB` | Lazy (Phòng thi) |
| `ClassWorkspace-*.js` | `51.63 kB` | `10.14 kB` | Lazy (Giáo viên) |
| `Bank-*.js` | `52.01 kB` | `10.96 kB` | Lazy (Quản trị) |
| `SelfStudy-*.js` (kèm Math Lab) | `148.28 kB` | `31.58 kB` | Lazy (Tự học) |
| `MathText-*.js` + `.css` (KaTeX) | `503.58 kB` | `111.68 kB` | Lazy khi có công thức |
| `examHandoff-*.js` (Xuất Word/PDF/MathJax) | `9,056.95 kB` | `2,229.65 kB` | **Chỉ tải khi bấm Xuất đề** (không ảnh hưởng học sinh hay tải trang chủ) |
