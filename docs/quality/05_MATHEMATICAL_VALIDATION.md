# 05 — Mathematical & Educational Assessment Validation (GDPT 2018 / THPT 2025)

Tài liệu xác nhận độ chính xác của lõi toán học, quy chế chấm điểm, trộn mã đề, phòng thí nghiệm toán tương tác và bộ phân tích nhập đề toán học (hoàn toàn dùng thuật toán xác định, **0% AI**).

---

## 1. Quy chế Chấm điểm THPT 2025 (`shared/grading.mjs`)

Đã kiểm chứng 100% qua `tests/grading.test.mjs`, `tests/breakthrough-core.test.mjs`, và `tests/student-features.test.mjs`:
- **Phần I (Trắc nghiệm nhiều lựa chọn — 12 câu chuẩn):** Đúng `0.25 điểm`, sai hoặc bỏ trống `0 điểm`.
- **Phần II (Trắc nghiệm Đúng/Sai — 4 câu × 4 ý a/b/c/d):** Tính điểm lũy tiến chuẩn Bộ GD&ĐT từ 2025:
  - Đúng 1/4 ý: `0.10 điểm`
  - Đúng 2/4 ý: `0.25 điểm`
  - Đúng 3/4 ý: `0.50 điểm`
  - Đúng 4/4 ý: `1.00 điểm`
- **Phần III (Trả lời ngắn — 6 câu chuẩn):** Đúng `0.50 điểm`. Chấp nhận các cách viết tương đương toán học (dấu phẩy thập phân Việt Nam `0,5` ↔ `0.5`, phân số `1/2`, biểu thức LaTeX `\frac{1}{2}`, căn thức `\sqrt{2}`) nhờ bộ chuẩn hóa + Compute Engine (`shared/mathVerify.mjs`, `shared/parametricGenerator.mjs`).
- **Tổng điểm chuẩn:** `12 × 0.25 + 4 × 1.0 + 6 × 0.5 = 10.0 điểm`, thời lượng `90 phút`.

---

## 2. Xác minh Biểu thức Toán học & Lỗi đã sửa trong Math Lab

- **Kiểm chứng biểu thức (`shared/mathVerify.mjs`):** Đạt 100% qua `tests/math-verify.test.mjs` và `tests/math-api.test.mjs` (đồng nhất thức đại số, rút gọn phân thức, biến đổi lượng giác, tương đương tập nghiệm).
- **Sửa lỗi thực tế trong `src/utils/mathLabEngine.ts`:**
  - *Lỗi phát hiện:* Với hàm bậc ba $y = x^3 - 3x + 1$ ($a=1, b=0$), tọa độ hoành độ điểm uốn $x_I = \frac{-b}{3a}$ trả về `-0` trong dấu phẩy động IEEE 754, gây lỗi so sánh nghiêm ngặt (`assert.deepEqual(-0, 0)` thất bại).
  - *Khắc phục:* Chuẩn hóa trong hàm `round(n)` (`const v = Math.round(n * p) / p; return Object.is(v, -0) ? 0 : v;`).
  - *Kết quả:* `src/utils/mathLabEngine.test.ts` đạt **6/6 PASS** (khảo sát hàm bậc ba có 2 cực trị, hàm bậc ba đơn điệu, tiệm cận hàm phân thức, tổng Riemann hội tụ tích phân xác định, đường tròn lượng giác xử lý `tan(90°)` không xác định, ánh xạ chuyên đề sang phòng thí nghiệm).

---

## 3. Kiểm chứng Sinh đề, Trộn Mã đề & Biến thể Tham số

- **Kiểm tra ma trận THPT 2025 (`src/utils/examMatrixValidator.ts`):** Đạt **2/2 PASS** — chấm điểm sẵn sàng `100/100` cho đề đủ 12/4/6 câu trải 3 mạch kiến thức; phát hiện thiếu phần, lệch mạch hoặc trùng dạng bài cấp 4.
- **Trộn đề công bằng (`shared/generate.mjs`):** Đạt 100% qua `tests/generate.test.mjs` — giữ nguyên cấu trúc 3 phần, hoán vị thứ tự câu trong từng phần và hoán vị phương án A/B/C/D không làm sai lệch khóa đáp án; mỗi mã đề giữ nguyên độ khó và phân bố kiến thức.
- **Sinh biến thể tham số (`shared/parametricGenerator.mjs`):** Đạt 100% qua `tests/breakthrough-core.test.mjs` — sinh biến thể toán hợp lệ kèm 3 mức gợi ý sư phạm tăng dần và chấm tức thì theo `genId`.

---

## 4. Trung thực Hóa Dữ liệu Phân tích Năng lực (`buildCompetencyRadar`)

- **Phát hiện ở Baseline:** Khi học sinh mới tạo tài khoản chưa làm bài nào, `buildCompetencyRadar` trong `server/app.mjs` trả về mảng điểm phần trăm gán cứng (`82, 64, 52, 85, 68, 46`), có nguy cơ gây hiểu lầm về năng lực thật của học sinh.
- **Khắc phục:** Bỏ hoàn toàn dữ liệu giả; khi không có bài làm, mọi trục năng lực trả về `{ pct: null, total: 0, correct: 0 }` và khối dự báo trả về `{ hasData: false, min: null, max: null, bracket: "Chưa đủ dữ liệu" }`. Đã kiểm chứng tự động trong `tests/security-hardening.test.mjs`.

---

## 5. Kết quả Đo thực tế Bộ Nhập đề & Phân loại Chuyên đề (`node tests/bench/bench.mjs`)

Thực thi trực tiếp trên **704 câu hỏi** qua **11 định dạng đầu vào thực tế** (bao gồm Word chứa công thức OMML Equation thật, văn bản nhiễu ngẫu nhiên và Excel/CSV):

| Kiểu tài liệu đầu vào | Tổng câu | Tìm thấy | Đúng loại | Đúng đề | Đúng phương án | Đúng đáp án | Đáp án sai | Lỗi âm thầm |
|---|--:|--:|--:|--:|--:|--:|--:|--:|
| Văn bản đánh dấu `*` | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| Văn bản dòng `Đáp án:` dưới câu | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| Văn bản chỉ có bảng đáp án cuối đề | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| Văn bản 4 phương án 1 dòng + bảng | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| Văn bản đủ 3 nguồn đáp án | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| Văn bản nhiễu ngẫu nhiên (3 hạt giống) | 192 | 192 | 100% | 100% | 100% | 100% | **0** | **0** |
| Word `.docx` (Equation OMML, tô đỏ đáp án) | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| Word `.docx` (Equation OMML, bảng cuối đề) | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| CSV / Excel theo mẫu | 64 | 64 | 100% | 100% | 100% | 100% | **0** | **0** |
| **Tổng cộng** | **704** | **704** | **100%** | **100%** | **100%** | **100%** | **0** | **0** |

**Bộ phân loại chuyên đề tự động (thuần luật & trọng số, không dùng AI):**
- Trên 640 câu không ghi sẵn cột chuyên đề: **đoán đúng 99.7%**, **0% sai khi độ tin cậy ≥ 0.7**.
- Trên tập kiểm tra độc lập (42 câu chưa từng thấy): **đoán đúng 90.5% (38/42)**, 3 câu để trống cho người dùng chọn (`#4 T10.HTL`, `#10 T10.TOHOP`, `#23 T11.MULOG`), 1 câu phân loại nhầm ở mức tin cậy cao (`#42 T12.XSDK → T11.XACSUAT`, độ tin cậy `0.9` — cùng mạch Xác suất, khác khối lớp).
