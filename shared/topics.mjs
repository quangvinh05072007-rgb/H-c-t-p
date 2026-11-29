// Hệ thống kiến thức Toán THPT chuẩn 4 tầng theo chương trình GDPT 2018:
// Tầng 1: Khối lớp (10, 11, 12)
// Tầng 2: Mạch kiến thức (DS: Đại số & Giải tích, HH: Hình học & Đo lường, TK: Thống kê & Xác suất)
// Tầng 3: 23 Chuyên đề chuẩn (code ổn định lưu CSDL)
// Tầng 4: Dạng bài chuẩn (forms) gắn trực tiếp với từng chuyên đề

export const STRANDS = {
  DS: 'Đại số & Giải tích',
  HH: 'Hình học & Đo lường',
  TK: 'Thống kê & Xác suất',
};

export const LEVELS = {
  1: 'Biết',
  2: 'Hiểu',
  3: 'Vận dụng',
};

export const QUESTION_TYPES = {
  mcq: 'Trắc nghiệm',
  tf: 'Đúng/Sai',
  short: 'Trả lời ngắn',
};

export const PART_OF_TYPE = { mcq: 'I', tf: 'II', short: 'III' };

export const SOURCES = {
  official: 'Official',
  teacher: 'Teacher Bank',
  imported: 'Imported',
  ai_generated: 'AI Generated',
  ai_modified: 'AI Modified',
};

export const SOURCE_HINT = {
  official: 'Đề chính thức hoặc minh họa của Bộ',
  teacher: 'Giáo viên tự soạn',
  imported: 'Nhập từ file, đã tách tự động',
  ai_generated: 'AI tạo mới — cần giáo viên kiểm tra',
  ai_modified: 'AI đã sửa từ câu gốc — cần giáo viên kiểm tra',
};

export const ERROR_TYPES = {
  concept: { label: 'Khái niệm', hint: 'Hiểu chưa đúng định nghĩa, tính chất', action: 'Đọc lại lý thuyết và làm câu mức Biết' },
  formula: { label: 'Công thức', hint: 'Nhớ sai hoặc áp dụng sai công thức', action: 'Ôn bảng công thức, làm câu mức Hiểu' },
  transform: { label: 'Biến đổi', hint: 'Sai khi biến đổi, tính toán nhiều bước', action: 'Làm chậm từng bước, luyện câu Vận dụng có lời giải' },
  careless: { label: 'Bất cẩn', hint: 'Biết cách làm nhưng nhầm dấu, nhầm đơn vị, đọc sót đề', action: 'Gạch chân yêu cầu đề, kiểm tra lại dấu và đơn vị' },
};

export const TOPICS = [
  // ───────────────────────── LỚP 10 ─────────────────────────
  {
    code: 'T10.MENHDE',
    grade: 10,
    strand: 'DS',
    name: 'Mệnh đề và tập hợp',
    keywords: ['mệnh đề', 'tập hợp', 'tập con', 'giao của', 'hợp của', 'phần bù', '\\cap', '\\cup', '\\subset', 'phủ định'],
    forms: [
      { code: 'T10.MENHDE.F1', name: 'Tính đúng sai & phủ định mệnh đề', keywords: ['phủ định', 'lượng từ', '\\forall', '\\exists', 'mệnh đề đảo', 'kéo theo', 'điều kiện cần', 'điều kiện đủ'] },
      { code: 'T10.MENHDE.F2', name: 'Tập hợp & đếm tập con', keywords: ['tập con', 'phần tử', 'liệt kê', 'chỉ ra tính chất', 'tập rỗng', '\\varnothing'] },
      { code: 'T10.MENHDE.F3', name: 'Phép toán giao, hợp, hiệu, phần bù', keywords: ['giao', 'hợp', 'hiệu', 'phần bù', '\\cap', '\\cup', '\\setminus', 'khoảng', 'đoạn'] },
      { code: 'T10.MENHDE.F4', name: 'Bài toán thực tế bằng biểu đồ Ven', keywords: ['lớp có', 'học sinh thích', 'giỏi cả', 'biểu đồ ven', 'ít nhất một môn'] },
    ],
  },
  {
    code: 'T10.BPT2AN',
    grade: 10,
    strand: 'DS',
    name: 'Bất phương trình, hệ bất phương trình bậc nhất hai ẩn',
    keywords: ['bất phương trình bậc nhất hai ẩn', 'miền nghiệm', 'hệ bất phương trình bậc nhất hai ẩn'],
    forms: [
      { code: 'T10.BPT2AN.F1', name: 'Nhận diện & kiểm tra nghiệm của BPT hai ẩn', keywords: ['cặp số', 'là nghiệm', 'bất phương trình bậc nhất hai ẩn', 'điểm nào thuộc miền nghiệm'] },
      { code: 'T10.BPT2AN.F2', name: 'Biểu diễn miền nghiệm trên mặt phẳng tọa độ', keywords: ['miền nghiệm', 'nửa mặt phẳng', 'hình vẽ', 'phần không gạch', 'đa giác'] },
      { code: 'T10.BPT2AN.F3', name: 'Bài toán tối ưu tuyến tính F = ax + by', keywords: ['lớn nhất', 'nhỏ nhất', 'lợi nhuận', 'chi phí', 'tối đa', 'tối thiểu', 'f(x;y)', 'f ='] },
    ],
  },
  {
    code: 'T10.HTL',
    grade: 10,
    strand: 'HH',
    name: 'Hệ thức lượng trong tam giác',
    keywords: ['định lí côsin', 'định lí sin', 'định lý cosin', 'định lý sin', 'bán kính đường tròn ngoại tiếp', 'diện tích tam giác', 'giải tam giác', 'heron'],
    forms: [
      { code: 'T10.HTL.F1', name: 'Giá trị lượng giác góc 0° đến 180°', keywords: ['180', 'góc tù', 'góc nhọn', 'bù nhau', 'giá trị lượng giác'] },
      { code: 'T10.HTL.F2', name: 'Định lí Côsin, định lí Sin & giải tam giác', keywords: ['định lí côsin', 'định lý cosin', 'định lí sin', 'định lý sin', 'bán kính đường tròn ngoại tiếp', 'giải tam giác'] },
      { code: 'T10.HTL.F3', name: 'Diện tích tam giác, đường cao & trung tuyến', keywords: ['diện tích tam giác', 'heron', 'trung tuyến', 'đường cao', 'nội tiếp'] },
      { code: 'T10.HTL.F4', name: 'Ứng dụng đo đạc thực tế', keywords: ['chiều cao', 'khoảng cách giữa hai', 'tàu', 'ngọn tháp', 'bờ sông', 'góc nâng'] },
    ],
  },
  {
    code: 'T10.VECTO',
    grade: 10,
    strand: 'HH',
    name: 'Vectơ (mặt phẳng)',
    keywords: ['vectơ', 'véc tơ', 'vecto', 'tích vô hướng', '\\vec', '\\overrightarrow', 'trung điểm', 'trọng tâm'],
    forms: [
      { code: 'T10.VECTO.F1', name: 'Khái niệm, tổng hiệu & quy tắc hình bình hành', keywords: ['cùng phương', 'cùng hướng', 'quy tắc', 'hình bình hành', 'độ dài vectơ'] },
      { code: 'T10.VECTO.F2', name: 'Nhân vectơ với số, trung điểm & trọng tâm', keywords: ['trung điểm', 'trọng tâm', 'thẳng hàng', 'biểu diễn vectơ', 'phân tích vectơ'] },
      { code: 'T10.VECTO.F3', name: 'Tích vô hướng & góc giữa hai vectơ', keywords: ['tích vô hướng', 'vuông góc', 'góc giữa hai vectơ', '\\cdot'] },
      { code: 'T10.VECTO.F4', name: 'Tọa độ vectơ trong mặt phẳng Oxy', keywords: ['tọa độ của vectơ', 'tọa độ trung điểm', 'tọa độ trọng tâm', 'tọa độ điểm'] },
    ],
  },
  {
    code: 'T10.HAMBAC2',
    grade: 10,
    strand: 'DS',
    name: 'Hàm số bậc hai và đồ thị',
    keywords: ['hàm số bậc hai', 'parabol', 'đỉnh của parabol', 'trục đối xứng', 'tam thức bậc hai', 'dấu của tam thức'],
    forms: [
      { code: 'T10.HAMBAC2.F1', name: 'Tập xác định & sự biến thiên hàm bậc hai', keywords: ['tập xác định', 'đồng biến', 'nghịch biến', 'bảng biến thiên'] },
      { code: 'T10.HAMBAC2.F2', name: 'Đỉnh, trục đối xứng & xác định Parabol', keywords: ['parabol', 'đỉnh', 'trục đối xứng', 'đi qua điểm', 'đồ thị'] },
      { code: 'T10.HAMBAC2.F3', name: 'Dấu tam thức bậc hai & BPT bậc hai', keywords: ['tam thức bậc hai', 'dấu của tam thức', 'bất phương trình bậc hai', 'luôn dương', 'luôn âm', 'với mọi x'] },
      { code: 'T10.HAMBAC2.F4', name: 'Phương trình quy về bậc hai (chứa căn)', keywords: ['\\sqrt', 'phương trình chứa căn', 'nghiệm của phương trình'] },
    ],
  },
  {
    code: 'T10.TOADOOXY',
    grade: 10,
    strand: 'HH',
    name: 'Phương pháp tọa độ trong mặt phẳng',
    keywords: ['oxy', 'đường thẳng', 'phương trình đường tròn', 'đường tròn', 'elip', 'hypebol', 'vectơ pháp tuyến', 'vectơ chỉ phương', 'khoảng cách từ điểm'],
    forms: [
      { code: 'T10.TOADOOXY.F1', name: 'Phương trình đường thẳng, góc & khoảng cách', keywords: ['đường thẳng', 'vectơ pháp tuyến', 'vectơ chỉ phương', 'khoảng cách từ điểm', 'vị trí tương đối', 'góc giữa hai đường thẳng'] },
      { code: 'T10.TOADOOXY.F2', name: 'Phương trình đường tròn & tiếp tuyến', keywords: ['đường tròn', 'tâm', 'bán kính', 'tiếp tuyến', 'tiếp xúc'] },
      { code: 'T10.TOADOOXY.F3', name: 'Ba đường Conic (Elip, Hypebol, Parabol)', keywords: ['elip', 'hypebol', 'tiêu điểm', 'tiêu cự', 'trục lớn', 'trục nhỏ', 'đường chuẩn'] },
    ],
  },
  {
    code: 'T10.TOHOP',
    grade: 10,
    strand: 'TK',
    name: 'Đại số tổ hợp',
    keywords: ['hoán vị', 'chỉnh hợp', 'tổ hợp', 'quy tắc cộng', 'quy tắc nhân', 'nhị thức newton', 'c_n^', 'a_n^', 'c_{', 'a_{', 'bao nhiêu cách', 'có bao nhiêu số'],
    forms: [
      { code: 'T10.TOHOP.F1', name: 'Quy tắc cộng & quy tắc nhân', keywords: ['quy tắc cộng', 'quy tắc nhân', 'chọn một', 'bao nhiêu cách chọn'] },
      { code: 'T10.TOHOP.F2', name: 'Hoán vị, chỉnh hợp & tổ hợp', keywords: ['hoán vị', 'chỉnh hợp', 'tổ hợp', 'xếp hàng', 'số tự nhiên', 'c_n^', 'a_n^', 'c_{', 'a_{'] },
      { code: 'T10.TOHOP.F3', name: 'Khai triển nhị thức Newton', keywords: ['nhị thức newton', 'khai triển', 'hệ số của', 'số hạng chứa', 'không chứa x'] },
    ],
  },
  {
    code: 'T10.THONGKE',
    grade: 10,
    strand: 'TK',
    name: 'Thống kê (số liệu không ghép nhóm)',
    keywords: ['số trung bình', 'trung vị', 'mốt', 'tứ phân vị', 'phương sai', 'độ lệch chuẩn', 'khoảng biến thiên', 'mẫu số liệu'],
    forms: [
      { code: 'T10.THONGKE.F1', name: 'Số gần đúng & sai số', keywords: ['số gần đúng', 'sai số', 'quy tròn', 'làm tròn'] },
      { code: 'T10.THONGKE.F2', name: 'Số đặc trưng đo xu thế trung tâm', keywords: ['số trung bình', 'trung vị', 'mốt', 'tứ phân vị'] },
      { code: 'T10.THONGKE.F3', name: 'Số đặc trưng đo độ phân tán & giá trị bất thường', keywords: ['khoảng biến thiên', 'khoảng tứ phân vị', 'phương sai', 'độ lệch chuẩn', 'bất thường'] },
    ],
  },

  // ───────────────────────── LỚP 11 ─────────────────────────
  {
    code: 'T11.LUONGGIAC',
    grade: 11,
    strand: 'DS',
    name: 'Hàm số lượng giác và phương trình lượng giác',
    keywords: ['lượng giác', '\\sin', '\\cos', '\\tan', '\\cot', 'sin x', 'cos x', 'radian', 'góc lượng giác', 'chu kì'],
    forms: [
      { code: 'T11.LUONGGIAC.F1', name: 'Góc lượng giác & công thức biến đổi lượng giác', keywords: ['radian', 'góc lượng giác', 'công thức cộng', 'nhân đôi', 'biến đổi tích thành tổng', 'rút gọn'] },
      { code: 'T11.LUONGGIAC.F2', name: 'Tập xác định, tính chẵn lẻ, chu kì & GTLN-GTNN hàm lượng giác', keywords: ['tập xác định', 'chu kì', 'tuần hoàn', 'hàm số chẵn', 'hàm số lẻ', 'giá trị lớn nhất', 'giá trị nhỏ nhất'] },
      { code: 'T11.LUONGGIAC.F3', name: 'Phương trình lượng giác cơ bản & mở rộng', keywords: ['phương trình', 'nghiệm của phương trình', 'số nghiệm', 'họ nghiệm'] },
    ],
  },
  {
    code: 'T11.DAYSO',
    grade: 11,
    strand: 'DS',
    name: 'Dãy số, cấp số cộng, cấp số nhân',
    keywords: ['dãy số', 'cấp số cộng', 'cấp số nhân', 'công sai', 'công bội', 'u_n', 'số hạng tổng quát'],
    forms: [
      { code: 'T11.DAYSO.F1', name: 'Dãy số: số hạng tổng quát, tăng/giảm & bị chặn', keywords: ['dãy số tăng', 'dãy số giảm', 'bị chặn', 'số hạng thứ', 'truy hồi'] },
      { code: 'T11.DAYSO.F2', name: 'Cấp số cộng (số hạng tổng quát & tổng n số hạng)', keywords: ['cấp số cộng', 'công sai'] },
      { code: 'T11.DAYSO.F3', name: 'Cấp số nhân (số hạng tổng quát & tổng n số hạng)', keywords: ['cấp số nhân', 'công bội'] },
    ],
  },
  {
    code: 'T11.GHEPNHOM',
    grade: 11,
    strand: 'TK',
    name: 'Mẫu số liệu ghép nhóm (số đặc trưng đo xu thế trung tâm)',
    keywords: ['ghép nhóm', 'nhóm chứa mốt', 'nhóm chứa trung vị', 'tần số tích lũy'],
    forms: [
      { code: 'T11.GHEPNHOM.F1', name: 'Số trung bình & giá trị đại diện', keywords: ['trung bình', 'giá trị đại diện'] },
      { code: 'T11.GHEPNHOM.F2', name: 'Trung vị & tứ phân vị ghép nhóm', keywords: ['trung vị', 'tứ phân vị', 'q_1', 'q_2', 'q_3', 'tần số tích lũy'] },
      { code: 'T11.GHEPNHOM.F3', name: 'Mốt của mẫu số liệu ghép nhóm', keywords: ['mốt', 'nhóm chứa mốt', 'm_o'] },
    ],
  },
  {
    code: 'T11.SONGSONG',
    grade: 11,
    strand: 'HH',
    name: 'Quan hệ song song trong không gian',
    keywords: ['song song', 'giao tuyến', 'thiết diện', 'phép chiếu song song', 'hình chóp', 'hình lăng trụ'],
    forms: [
      { code: 'T11.SONGSONG.F1', name: 'Giao tuyến, giao điểm & thiết diện', keywords: ['giao tuyến', 'giao điểm', 'thiết diện', 'đồng phẳng'] },
      { code: 'T11.SONGSONG.F2', name: 'Hai đường thẳng song song & đường thẳng song song mặt phẳng', keywords: ['hai đường thẳng song song', 'đường thẳng song song', 'chéo nhau'] },
      { code: 'T11.SONGSONG.F3', name: 'Hai mặt phẳng song song & phép chiếu song song', keywords: ['hai mặt phẳng song song', 'hình lăng trụ', 'hình hộp', 'phép chiếu song song', 'thalès'] },
    ],
  },
  {
    code: 'T11.GIOIHAN',
    grade: 11,
    strand: 'DS',
    name: 'Giới hạn, hàm số liên tục',
    keywords: ['giới hạn', '\\lim', 'liên tục', 'gián đoạn', 'vô cực'],
    forms: [
      { code: 'T11.GIOIHAN.F1', name: 'Giới hạn của dãy số & tổng cấp số nhân lùi vô hạn', keywords: ['dãy số', 'n \\to', 'lùi vô hạn', '\\lim u_n'] },
      { code: 'T11.GIOIHAN.F2', name: 'Giới hạn của hàm số (hữu hạn, vô cực, một bên)', keywords: ['x \\to', 'giới hạn bên phải', 'giới hạn bên trái', 'dạng vô định'] },
      { code: 'T11.GIOIHAN.F3', name: 'Hàm số liên tục tại điểm & trên khoảng', keywords: ['liên tục', 'gián đoạn', 'có nghiệm trên khoảng'] },
    ],
  },
  {
    code: 'T11.MULOG',
    grade: 11,
    strand: 'DS',
    name: 'Hàm số mũ và hàm số lôgarit',
    keywords: ['lôgarit', 'logarit', '\\log', '\\ln', 'hàm số mũ', 'phương trình mũ', 'lãi kép', 'e^'],
    forms: [
      { code: 'T11.MULOG.F1', name: 'Biến đổi lũy thừa & lôgarit', keywords: ['rút gọn', 'biểu thức', 'tính giá trị', 'mệnh đề nào đúng', 'a > 0'] },
      { code: 'T11.MULOG.F2', name: 'Tập xác định, tính chất & đồ thị hàm mũ – lôgarit', keywords: ['tập xác định', 'đồ thị', 'đồng biến', 'nghịch biến', 'hàm số mũ', 'hàm số lôgarit'] },
      { code: 'T11.MULOG.F3', name: 'Phương trình & bất phương trình mũ – lôgarit', keywords: ['phương trình', 'bất phương trình', 'tập nghiệm', 'nghiệm của'] },
      { code: 'T11.MULOG.F4', name: 'Bài toán thực tế (lãi kép, tăng trưởng, phóng xạ, pH)', keywords: ['lãi kép', 'lãi suất', 'gửi tiết kiệm', 'dân số', 'phóng xạ', 'chu kỳ bán rã', 'độ ph', 'decibel'] },
    ],
  },
  {
    code: 'T11.VUONGGOC',
    grade: 11,
    strand: 'HH',
    name: 'Quan hệ vuông góc trong không gian',
    keywords: ['vuông góc với mặt phẳng', 'góc giữa đường thẳng và mặt phẳng', 'góc nhị diện', 'khoảng cách giữa hai đường thẳng', 'thể tích khối chóp', 'thể tích khối lăng trụ'],
    forms: [
      { code: 'T11.VUONGGOC.F1', name: 'Đường thẳng vuông góc mặt phẳng & hai mặt phẳng vuông góc', keywords: ['vuông góc với mặt phẳng', 'hai mặt phẳng vuông góc', 'hình chiếu vuông góc', 'ba đường vuông góc'] },
      { code: 'T11.VUONGGOC.F2', name: 'Góc trong không gian (đường–mặt, góc nhị diện)', keywords: ['góc giữa', 'góc nhị diện', 'góc phẳng nhị diện'] },
      { code: 'T11.VUONGGOC.F3', name: 'Khoảng cách trong không gian', keywords: ['khoảng cách từ điểm', 'khoảng cách giữa hai đường thẳng', 'đoạn vuông góc chung'] },
      { code: 'T11.VUONGGOC.F4', name: 'Thể tích khối chóp, khối lăng trụ & hình chóp cụt', keywords: ['thể tích', 'khối chóp', 'khối lăng trụ', 'hình lập phương', 'hình hộp', 'chóp cụt'] },
    ],
  },
  {
    code: 'T11.XACSUAT',
    grade: 11,
    strand: 'TK',
    name: 'Các quy tắc tính xác suất',
    keywords: ['xác suất', 'biến cố', 'độc lập', 'quy tắc cộng xác suất', 'quy tắc nhân xác suất', 'ngẫu nhiên'],
    forms: [
      { code: 'T11.XACSUAT.F1', name: 'Biến cố hợp, giao, độc lập & xung khắc', keywords: ['xung khắc', 'độc lập', 'biến cố giao', 'biến cố hợp', 'biến cố đối'] },
      { code: 'T11.XACSUAT.F2', name: 'Quy tắc cộng xác suất', keywords: ['quy tắc cộng', 'hoặc', 'ít nhất một', 'p(a \\cup b)'] },
      { code: 'T11.XACSUAT.F3', name: 'Quy tắc nhân xác suất cho biến cố độc lập', keywords: ['quy tắc nhân', 'cả hai', 'đồng thời', 'bắn trúng', 'p(ab)'] },
    ],
  },
  {
    code: 'T11.DAOHAM',
    grade: 11,
    strand: 'DS',
    name: 'Đạo hàm',
    keywords: ["y'", "f'(", 'đạo hàm', 'tiếp tuyến', 'hệ số góc', 'vận tốc tức thời', 'đạo hàm cấp hai'],
    forms: [
      { code: 'T11.DAOHAM.F1', name: 'Quy tắc tính đạo hàm cơ bản & hàm hợp', keywords: ['tính đạo hàm', 'đạo hàm của hàm số', "y' =", "f'(x)"] },
      { code: 'T11.DAOHAM.F2', name: 'Phương trình tiếp tuyến của đồ thị', keywords: ['tiếp tuyến', 'hệ số góc', 'tiếp điểm'] },
      { code: 'T11.DAOHAM.F3', name: 'Đạo hàm cấp hai & ý nghĩa vật lý (vận tốc, gia tốc)', keywords: ['đạo hàm cấp hai', "y''", "f''", 'vận tốc', 'gia tốc', 'chuyển động'] },
    ],
  },

  // ───────────────────────── LỚP 12 ─────────────────────────
  {
    code: 'T12.KHAOSAT',
    grade: 12,
    strand: 'DS',
    name: 'Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số',
    keywords: ['đồng biến', 'nghịch biến', 'cực trị', 'cực đại', 'cực tiểu', 'giá trị lớn nhất', 'giá trị nhỏ nhất', 'tiệm cận', 'bảng biến thiên', 'đồ thị hàm số', 'khảo sát'],
    forms: [
      { code: 'T12.KHAOSAT.F1', name: 'Tính đơn điệu của hàm số', keywords: ['đồng biến', 'nghịch biến', 'đơn điệu'] },
      { code: 'T12.KHAOSAT.F2', name: 'Cực trị của hàm số', keywords: ['cực trị', 'cực đại', 'cực tiểu', 'điểm cực đại', 'điểm cực tiểu'] },
      { code: 'T12.KHAOSAT.F3', name: 'Giá trị lớn nhất – Giá trị nhỏ nhất (GTLN, GTNN)', keywords: ['giá trị lớn nhất', 'giá trị nhỏ nhất', '\\max', '\\min', 'trên đoạn'] },
      { code: 'T12.KHAOSAT.F4', name: 'Đường tiệm cận (đứng, ngang, xiên)', keywords: ['tiệm cận', 'tiệm cận đứng', 'tiệm cận ngang', 'tiệm cận xiên'] },
      { code: 'T12.KHAOSAT.F5', name: 'Đọc bảng biến thiên, nhận diện đồ thị & tương giao', keywords: ['bảng biến thiên', 'đồ thị như hình', 'nhận dạng đồ thị', 'tương giao', 'tâm đối xứng'] },
      { code: 'T12.KHAOSAT.F6', name: 'Bài toán tối ưu thực tế', keywords: ['chi phí', 'lợi nhuận', 'doanh thu', 'tối ưu', 'tiết kiệm', 'bể', 'khung', 'cửa hàng', 'nhà máy', 'vận tốc'] },
    ],
  },
  {
    code: 'T12.VECTOKG',
    grade: 12,
    strand: 'HH',
    name: 'Vectơ và hệ trục tọa độ trong không gian',
    keywords: ['hệ trục tọa độ oxyz', 'tọa độ của vectơ', 'tích có hướng', 'hình hộp', 'không gian oxyz'],
    forms: [
      { code: 'T12.VECTOKG.F1', name: 'Phép toán vectơ & quy tắc hình hộp trong không gian', keywords: ['hình hộp', 'tứ diện', 'trọng tâm tứ diện', 'quy tắc hình hộp'] },
      { code: 'T12.VECTOKG.F2', name: 'Tọa độ điểm, vectơ & biểu thức tọa độ các phép toán', keywords: ['tọa độ của điểm', 'tọa độ của vectơ', 'hình chiếu', 'đối xứng'] },
      { code: 'T12.VECTOKG.F3', name: 'Tích vô hướng, tích có hướng & ứng dụng thực tế Oxyz', keywords: ['tích vô hướng', 'tích có hướng', 'góc giữa hai vectơ', 'lực', 'máy bay', 'flycam', 'drone', 'radar'] },
    ],
  },
  {
    code: 'T12.PHANTAN',
    grade: 12,
    strand: 'TK',
    name: 'Số đặc trưng đo mức độ phân tán (ghép nhóm)',
    keywords: ['khoảng tứ phân vị', 'phương sai của mẫu số liệu ghép nhóm', 'độ lệch chuẩn của mẫu số liệu ghép nhóm', 'mức độ phân tán'],
    forms: [
      { code: 'T12.PHANTAN.F1', name: 'Khoảng biến thiên & khoảng tứ phân vị ghép nhóm', keywords: ['khoảng biến thiên', 'khoảng tứ phân vị', '\\Delta_q', 'q_3 - q_1'] },
      { code: 'T12.PHANTAN.F2', name: 'Phương sai & độ lệch chuẩn ghép nhóm', keywords: ['phương sai', 'độ lệch chuẩn', 's^2', 'ổn định hơn', 'phân tán hơn'] },
    ],
  },
  {
    code: 'T12.NGUYENHAM',
    grade: 12,
    strand: 'DS',
    name: 'Nguyên hàm và tích phân',
    keywords: ['nguyên hàm', 'tích phân', '\\int', 'diện tích hình phẳng', 'thể tích khối tròn xoay', 'quãng đường'],
    forms: [
      { code: 'T12.NGUYENHAM.F1', name: 'Bảng nguyên hàm cơ bản & điều kiện ban đầu F(x0)', keywords: ['nguyên hàm', 'họ nguyên hàm', 'f(x) là một nguyên hàm'] },
      { code: 'T12.NGUYENHAM.F2', name: 'Tính chất & tính tích phân xác định', keywords: ['tích phân', '\\int_', 'tính giá trị tích phân'] },
      { code: 'T12.NGUYENHAM.F3', name: 'Ứng dụng tính diện tích hình phẳng', keywords: ['diện tích hình phẳng', 'giới hạn bởi', 'parabol', 'cổng'] },
      { code: 'T12.NGUYENHAM.F4', name: 'Ứng dụng tính thể tích khối tròn xoay & bài toán chuyển động', keywords: ['thể tích khối tròn xoay', 'quay quanh trục', 'quãng đường', 'vận tốc', 'thiết diện'] },
    ],
  },
  {
    code: 'T12.OXYZ',
    grade: 12,
    strand: 'HH',
    name: 'Phương pháp tọa độ trong không gian',
    keywords: ['oxyz', 'mặt phẳng (p)', 'phương trình mặt phẳng', 'phương trình đường thẳng', 'mặt cầu', 'vectơ pháp tuyến của mặt phẳng'],
    forms: [
      { code: 'T12.OXYZ.F1', name: 'Phương trình mặt phẳng & khoảng cách điểm đến mặt phẳng', keywords: ['mặt phẳng', 'vectơ pháp tuyến', 'khoảng cách từ điểm', 'mặt phẳng trung trực'] },
      { code: 'T12.OXYZ.F2', name: 'Phương trình đường thẳng & vị trí tương đối', keywords: ['đường thẳng', 'vectơ chỉ phương', 'tham số', 'chính tắc', 'giao điểm của đường thẳng'] },
      { code: 'T12.OXYZ.F3', name: 'Góc trong không gian Oxyz (đường–đường, đường–mặt, mặt–mặt)', keywords: ['góc giữa hai', 'góc giữa đường thẳng', 'góc giữa hai mặt phẳng'] },
      { code: 'T12.OXYZ.F4', name: 'Phương trình mặt cầu & bài toán thực tế Oxyz', keywords: ['mặt cầu', 'tâm mặt cầu', 'bán kính mặt cầu', 'tiếp xúc mặt cầu', 'trạm phát sóng', 'vệ tinh', 'radar'] },
    ],
  },
  {
    code: 'T12.XSDK',
    grade: 12,
    strand: 'TK',
    name: 'Xác suất có điều kiện',
    keywords: ['xác suất có điều kiện', 'công thức bayes', 'xác suất toàn phần', 'p(a|b)', 'p(a\\mid b)', 'biết rằng'],
    forms: [
      { code: 'T12.XSDK.F1', name: 'Tính xác suất có điều kiện P(A|B) & quy tắc nhân', keywords: ['xác suất có điều kiện', 'p(a|b)', 'p(a\\mid b)', 'không hoàn lại', 'biết rằng'] },
      { code: 'T12.XSDK.F2', name: 'Công thức xác suất toàn phần & sơ đồ cây', keywords: ['xác suất toàn phần', 'sơ đồ cây', 'hai hộp', 'hai phân xưởng', 'hai lô hàng'] },
      { code: 'T12.XSDK.F3', name: 'Công thức Bayes (suy ngược nguyên nhân)', keywords: ['bayes', 'xét nghiệm', 'dương tính', 'âm tính', 'biết sản phẩm lấy ra là phế phẩm', 'khả năng sản phẩm đó do'] },
    ],
  },
];

export const TOPIC_BY_CODE = Object.fromEntries(TOPICS.map((t) => [t.code, t]));

export const FORMS = TOPICS.flatMap((t) =>
  (t.forms ?? []).map((f) => ({
    code: f.code,
    topic: t.code,
    grade: t.grade,
    strand: t.strand,
    name: f.name,
    keywords: f.keywords ?? [],
  })),
);

export const FORM_BY_CODE = Object.fromEntries(FORMS.map((f) => [f.code, f]));

export const FORMS_BY_TOPIC = Object.fromEntries(
  TOPICS.map((t) => [t.code, FORMS.filter((f) => f.topic === t.code)]),
);

export function getTopicForms(topicCode) {
  return FORMS_BY_TOPIC[topicCode] ?? [];
}

export function topicName(code) {
  return TOPIC_BY_CODE[code]?.name ?? 'Chưa gắn chuyên đề';
}

export function strandOfTopic(code) {
  const s = TOPIC_BY_CODE[code]?.strand;
  return s ? { code: s, name: STRANDS[s] } : null;
}

export function formName(formCodeOrLabel) {
  if (!formCodeOrLabel) return '';
  return FORM_BY_CODE[formCodeOrLabel]?.name ?? String(formCodeOrLabel);
}

/** Chuẩn hóa form: nếu trùng tên dạng chuẩn của chuyên đề thì trả về code chuẩn, ngược lại giữ nguyên nhãn tự do (tối đa 60 ký tự). */
export function resolveForm(topicCode, rawForm) {
  const clean = String(rawForm ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (FORM_BY_CODE[clean]) return clean;
  const list = topicCode ? getTopicForms(topicCode) : FORMS;
  const low = clean.toLowerCase();
  const hit = list.find((f) => f.name.toLowerCase() === low);
  return hit ? hit.code : clean.slice(0, 60);
}
