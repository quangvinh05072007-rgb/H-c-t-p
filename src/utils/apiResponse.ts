/** Read API errors without rendering an upstream HTML error page as application data. */
export async function readApiPayload(response: Response): Promise<{ data: any; isJson: boolean }> {
  if (!(response.headers.get('content-type') || '').toLowerCase().includes('json')) return { data: null, isJson: false };
  try {
    return { data: await response.json(), isJson: true };
  } catch {
    return { data: null, isJson: false };
  }
}

export function apiErrorMessage(status: number, data: any): string {
  if (typeof data?.error === 'string' && data.error.trim()) return data.error;
  if (status === 403) return 'Yêu cầu bị máy chủ hoặc cổng truy cập chặn (403). Hãy mở app bằng địa chỉ máy chủ chính rồi thử lại.';
  if (status === 404) return 'Không tìm thấy API (404). Hãy chạy máy chủ SmartExam, không chỉ mở bản giao diện.';
  if (status === 429) return 'Thao tác quá nhiều lần (429). Đợi một lát rồi thử lại.';
  if (status >= 500) return `Máy chủ hoặc cổng truy cập đang gặp lỗi (${status}). Thử lại sau hoặc báo quản trị.`;
  return `Yêu cầu không thành công (${status}).`;
}
