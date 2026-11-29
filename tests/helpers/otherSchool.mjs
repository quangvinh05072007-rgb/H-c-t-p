import { hashPassword } from '../../server/security.mjs';
import { SAMPLE_PASSWORD } from '../../server/seed.mjs';

export function addOtherSchoolTeacher(app) {
  return addOtherSchoolUser(app, "teacher", "gv.khac", "Giáo viên đơn vị khác");
}

export function addOtherSchoolUser(app, role, username, name) {
  const schoolId = Number(app.db.run('INSERT INTO schools (name) VALUES (?)', 'Đơn vị kiểm thử độc lập').lastInsertRowid);
  return Number(app.db.run(
    'INSERT INTO users (school_id, role, username, display_name, pass_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    schoolId, role, username, name, hashPassword(SAMPLE_PASSWORD), app.now(),
  ).lastInsertRowid);
}
