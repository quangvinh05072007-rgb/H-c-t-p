/**
 * Tìm kiếm tiếng Việt không dấu dùng chung cho Tự học và các bộ lọc học tập.
 * Chuẩn hóa Unicode NFD, loại dấu thanh/mũ, đổi đ/Đ -> d và tách nhiều từ khóa.
 */

export function normalizeVi(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLocaleLowerCase('vi')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Kiểm tra chuỗi đích có khớp truy vấn tiếng Việt (có dấu hoặc không dấu) hay không.
 * Hỗ trợ tìm theo nhiều từ tách rời (ví dụ: "ham so bac 3" khớp "Khảo sát hàm số bậc 3").
 */
export function matchesViSearch(haystack: string | string[], query: string): boolean {
  const cleanQuery = normalizeVi(query);
  if (!cleanQuery) return true;
  const combined = Array.isArray(haystack) ? haystack.map(normalizeVi).join(' ') : normalizeVi(haystack);
  const tokens = cleanQuery.split(' ').filter(Boolean);
  return tokens.every((tok) => combined.includes(tok));
}
