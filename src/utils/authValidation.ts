export type AuthRole = 'admin' | 'teacher' | 'student';

export interface LoginFormInput {
  username: string;
  password: string;
}

export interface RegisterFormInput {
  displayName: string;
  username: string;
  password: string;
  confirmPassword: string;
  role: AuthRole;
}

export interface FieldErrors {
  displayName?: string;
  username?: string;
  password?: string;
  confirmPassword?: string;
  role?: string;
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3;
  level: 'empty' | 'weak' | 'fair' | 'strong';
  label: string;
  meetsLength: boolean;
  hasNoBlankOnly: boolean;
  valid: boolean;
}

const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

export function normalizeUsername(raw: string): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function getMinPasswordLength(role: AuthRole): number {
  return role === 'teacher' ? 8 : 6;
}

export function getPasswordStrength(password: string, minLen = 6): PasswordStrength {
  const value = String(password ?? '');
  const meetsLength = value.length >= minLen && value.length <= 128;
  const hasNoBlankOnly = value.trim().length > 0;
  const valid = meetsLength && hasNoBlankOnly;

  if (!value) {
    return { score: 0, level: 'empty', label: '', meetsLength: false, hasNoBlankOnly: false, valid: false };
  }
  if (!valid) {
    return {
      score: 1,
      level: 'weak',
      label: `Cần ít nhất ${minLen} ký tự`,
      meetsLength,
      hasNoBlankOnly,
      valid: false,
    };
  }

  let classes = 0;
  if (/[a-z]/.test(value)) classes++;
  if (/[A-Z]/.test(value)) classes++;
  if (/[0-9]/.test(value)) classes++;
  if (/[^a-zA-Z0-9]/.test(value)) classes++;

  if (value.length >= Math.max(10, minLen + 2) && classes >= 3) {
    return { score: 3, level: 'strong', label: 'Mật khẩu mạnh', meetsLength, hasNoBlankOnly, valid: true };
  }
  if (value.length >= Math.max(8, minLen) && classes >= 2) {
    return { score: 2, level: 'fair', label: 'Mật khẩu khá tốt', meetsLength, hasNoBlankOnly, valid: true };
  }
  return { score: 1, level: 'weak', label: 'Đủ tối thiểu · nên thêm chữ hoa hoặc số', meetsLength, hasNoBlankOnly, valid: true };
}

export function validateLoginForm(input: LoginFormInput): FieldErrors {
  const errors: FieldErrors = {};
  const u = normalizeUsername(input.username);
  if (!u) {
    errors.username = 'Vui lòng nhập tên đăng nhập.';
  } else if (u.length < 3 || u.length > 32) {
    errors.username = 'Tên đăng nhập cần từ 3 đến 32 ký tự.';
  }
  if (!input.password) {
    errors.password = 'Vui lòng nhập mật khẩu.';
  }
  return errors;
}

export function validateRegisterForm(input: RegisterFormInput): FieldErrors {
  const errors: FieldErrors = {};
  const role = input.role;

  if (role !== 'student' && role !== 'teacher') {
    errors.role = 'Chỉ hỗ trợ tự đăng ký Học sinh hoặc Giáo viên.';
  }

  const name = String(input.displayName ?? '').trim();
  if (!name) {
    errors.displayName = 'Vui lòng nhập họ và tên.';
  } else if (name.length < 2 || name.length > 80) {
    errors.displayName = 'Họ tên cần từ 2 đến 80 ký tự.';
  }

  const u = normalizeUsername(input.username);
  if (!u) {
    errors.username = 'Vui lòng nhập tên đăng nhập.';
  } else if (!USERNAME_RE.test(u)) {
    errors.username = 'Dùng 3–32 ký tự không dấu: chữ thường, số, dấu chấm (.), gạch dưới (_) hoặc gạch ngang (-).';
  }

  const minLen = getMinPasswordLength(role);
  const pw = String(input.password ?? '');
  if (!pw) {
    errors.password = 'Vui lòng nhập mật khẩu.';
  } else if (pw.length < minLen || pw.length > 128 || !pw.trim()) {
    errors.password = `Mật khẩu cần ${minLen}–128 ký tự và không chỉ gồm khoảng trắng.`;
  }

  if (!input.confirmPassword) {
    errors.confirmPassword = 'Vui lòng nhập lại mật khẩu.';
  } else if (input.confirmPassword !== pw) {
    errors.confirmPassword = 'Mật khẩu nhập lại chưa khớp.';
  }

  return errors;
}

export function hasFieldErrors(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}
