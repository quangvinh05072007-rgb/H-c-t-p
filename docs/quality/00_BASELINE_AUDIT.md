# 00 — Baseline Audit (Phase 0)

**Hệ thống:** SmartExam (Toán THPT theo Chương trình GDPT 2018 & cấu trúc đề tốt nghiệp 2025)  
**Phạm vi kiểm tra:** Toàn bộ mã nguồn thực tế trong workspace (`src/`, `server/`, `shared/`, `tests/`, `tools/`, `public/`).  
**Lưu ý về Git:** Môi trường workspace hiện tại không chứa thư mục `.git`, do đó không thể tạo nhánh `upgrade/smartexam-professional-2026` hay sinh commit SHA tại chỗ. Toàn bộ thay đổi được ghi nhận trực tiếp trên cây mã nguồn và đối chiếu bằng kiểm thử tự động thực tế.

---

## 1. Kiến trúc thực tế đo được tại Baseline

| Thành phần | Công nghệ / Cấu hình thực tế |
|---|---|
| Frontend | React 18 + TypeScript + Vite 5 (`vite@5.4.21`), Hash routing (`#/...`), KaTeX, MathLive, TipTap, Lucide Icons |
| Backend | Node.js 22 (`node:http` thuần, `node:sqlite` `DatabaseSync`), kiến trúc module trong `server/routes/*.mjs` |
| Shared Core | Pure ESM JavaScript trong `shared/*.mjs` (dùng chung client & server: chấm điểm, sinh đề, chẩn đoán, OMML/Word/Excel/PDF, kiểm chứng biểu thức toán) |
| Vai trò (RBAC) | **3 vai trò** (`admin` – Quản trị nội dung, `teacher` – Giáo viên, `student` – Học sinh). Không có Cổng phụ huynh, không có Setup Wizard, không có AI/LLM. |
| Dữ liệu | SQLite (`data/smartexam.db`), WAL mode, sao lưu tự động định kỳ vào `data/backups/`. |

---

## 2. Kết quả đo Baseline (trước khi chỉnh sửa)

### 2.1 TypeScript & Build
- `npm run typecheck`: **PASS** (0 lỗi).
- `npm run build`: **PASS** (42.52s).

### 2.2 Kiểm thử Frontend (`tsx --test src/utils/*.test.ts`)
- **19/20 PASS, 1 FAIL**:
  - Lỗi thực tế tại `src/utils/mathLabEngine.test.ts`: hàm `analyzeCubic(1, 0, -3, 1)` trả về `inflection.x = -0` (JavaScript negative zero do `-b / (3 * a)`) thay vì `0`, làm sai lệnh `assert.deepEqual`.

### 2.3 Kiểm thử Backend & Shared (`tests/*.test.mjs`, 55 file, timeout 20s/file)
- **23 file PASS**, **30 file FAIL** (177/263 test pass, 86 test fail), **2 file TIMEOUT**:
  - `tests/breakthrough-core.test.mjs`: Treo vĩnh viễn do sai tên option khởi tạo (`dbPath` thay vì `dbFile`, `app.handler` thay vì `app.handle`, thiếu `seedSample(app)`, sai đường dẫn `/api/auth/login` thay vì `/api/login`).
  - `tests/reliability.test.mjs`: Vượt giới hạn 20s do có kịch bản tải 300 học sinh / 1.000 request + 100 đăng nhập đồng thời; khi chạy không áp trần 20s, **8/8 PASS trong 10.28s**.

### 2.4 Phân tích nguyên nhân gốc của 30 file test cũ thất bại (Lịch sử 3 giai đoạn kiến trúc)
Kiểm tra trực tiếp mã nguồn cho thấy kho mã đã tiến hóa qua 3 giai đoạn mà bộ test cũ của giai đoạn 1–2 chưa được cập nhật tương ứng:
1. **Giai đoạn 1 (Legacy Multi-School & Family):** Có `/api/setup`, `/api/family/*`, `/api/admin/users`, tài khoản `quanly` / `gv.khac`, chính sách duyệt 2 người, giáo viên tự thêm/nhập câu hỏi trực tiếp vào ngân hàng chung.
2. **Giai đoạn 2 (`phase-a-core.test.mjs`):** Gỡ bỏ Setup Wizard, Cổng phụ huynh, đa trường; mở đăng ký tự do 2 vai trò.
3. **Giai đoạn 3 (Hiện tại):** Chuẩn hóa 3 vai trò rõ ràng: `admin` độc quyền quản trị Ngân hàng câu hỏi / Nhập đề / Bài học / Chương trình; `teacher` quản lý lớp, ra đề, giao bài, OMR, báo cáo; `student` tự học, luyện đề, thi.

---

## 3. Lỗ hổng & Vấn đề phát hiện ở Baseline (Phân loại P0 / P1 / P2)

### P0 — Nghiêm trọng (Bảo mật & Chính xác nghiệp vụ)
1. **Leo thang đặc quyền qua tự đăng ký tài khoản (`POST /api/register`):** Cho phép bất kỳ ai chọn `role: "teacher"` tự do không cần mã mời; biến giới hạn tần suất `regLimiter` được kiểm tra nhưng không gọi `.fail()` (vô hiệu hoàn toàn).
2. **Thiếu ràng buộc `school_id` ở một số truy vấn nhạy cảm (nguy cơ IDOR chéo trường):**
   - `server/routes/questions.mjs`: khôi phục câu hỏi (`/restore`), hoàn tác thao tác hàng loạt (`/bulk/:id/undo`), xóa câu hỏi (`DELETE /api/questions/:id`).
   - `server/routes/student.mjs`: xem học liệu, chuyển/tham gia/rời lớp (`/materials/:matId/view`, `/class/switch`, `/class/join`, `/class/leave`).
   - `server/routes/examsAndOmr.mjs`: xóa mẫu ma trận (`DELETE /api/blueprints/:id`).
3. **Thiếu kiểm tra `Origin`/`Host` chống CSRF bổ sung** cho các yêu cầu ghi dữ liệu (trước đây chỉ dựa vào `Content-Type` / header tùy chỉnh).
4. **Rủi ro ZIP bomb khi nhập gói `.zip` (`server/routes/importAndLessons.mjs`):** `readPackage()` chưa giới hạn tổng dung lượng giải nén và số lượng tệp tối đa.
5. **Số liệu giả khi học sinh chưa có dữ liệu (`buildCompetencyRadar` trong `server/app.mjs`):** Gán cứng giá trị phần trăm giả (`82, 64, 52, 85, 68, 46`) thay vì trả trạng thái rỗng trung thực (`null` / chưa đủ dữ liệu).

### P1 — Quan trọng (Vận hành, Toán học & Trải nghiệm)
6. **Lỗi `-0` trong `mathLabEngine.ts`** làm hỏng kiểm thử khảo sát hàm bậc ba.
7. **Lỗi CSS specificity trên Mobile (`390px`) ở Focus Strip (`src/student-ui.css`):** `.widget-card.sh-bento-focus` (độ ưu tiên `0,2,0`) ghi đè quy tắc `@media (max-width: 640px) .sh-bento-focus` (`0,1,0`), khiến khối Focus Strip bị ép dọc và nút bấm đè lên chữ trên điện thoại.
8. **Thiếu endpoint kiểm tra sức khỏe (`/api/health`, `/api/ready`), mã truy vết `X-Request-Id` và chuẩn hóa cấu trúc lỗi API.**
9. **`Chay SmartExam.bat` không tự phát hiện build cũ** khi mã nguồn thay đổi sau lần build đầu tiên; thiếu script cài đặt OMR OpenCV độc lập (`tools/setup-omr.*`, `tools/requirements-omr.txt`) và thiếu workflow CI (`.github/workflows/ci.yml`).
10. **`README.md` sai lệch nặng so với thực tế mã nguồn** (vẫn mô tả Cổng phụ huynh, Setup Wizard, `quanly`, duyệt 2 người).

### P2 — Cải thiện & Theo dõi
11. **`public/manifest.webmanifest`:** Gộp `"purpose": "any maskable"` cần tách chuẩn `"any"`, đồng bộ màu nền/chủ đề với hệ giao diện 2026 (`#f9f9f8` / `#0d9488`).
12. **Cảnh báo phụ thuộc (`bun audit`):** 10 cảnh báo (1 high, 7 moderate, 2 low) — trong đó 9 cảnh báo thuộc dev-dependency `vite@5.4.21` / `esbuild@0.21.5` (chỉ ảnh hưởng máy dev, không có mặt trong runtime server production), và 1 cảnh báo mức thấp ở `katex@0.16.47` (`<0.18.2`, prototype pollution).
