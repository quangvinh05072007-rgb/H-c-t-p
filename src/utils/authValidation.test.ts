import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getMinPasswordLength,
  getPasswordStrength,
  hasFieldErrors,
  normalizeUsername,
  validateLoginForm,
  validateRegisterForm,
} from './authValidation';

test('normalizeUsername trims whitespace and lowercases cleanly', () => {
  assert.equal(normalizeUsername('  HS.An.NM  '), 'hs.an.nm');
  assert.equal(normalizeUsername(''), '');
});

test('validateLoginForm catches empty and too-short inputs without false positives', () => {
  const empty = validateLoginForm({ username: '   ', password: '' });
  assert.equal(hasFieldErrors(empty), true);
  assert.ok(empty.username);
  assert.ok(empty.password);

  const shortUser = validateLoginForm({ username: 'ab', password: 'secret' });
  assert.ok(shortUser.username);
  assert.equal(shortUser.password, undefined);

  const ok = validateLoginForm({ username: 'gv.lan', password: 'demo1234' });
  assert.equal(hasFieldErrors(ok), false);
});

test('validateRegisterForm enforces student rules, username format, and password confirmation', () => {
  const bad = validateRegisterForm({
    displayName: 'A',
    username: 'Nguyễn An',
    password: '123',
    confirmPassword: '456',
    role: 'student',
  });
  assert.ok(bad.displayName);
  assert.ok(bad.username);
  assert.ok(bad.password);
  assert.ok(bad.confirmPassword);

  const good = validateRegisterForm({
    displayName: 'Nguyễn Minh An',
    username: 'minh.an_12',
    password: 'Password1',
    confirmPassword: 'Password1',
    role: 'student',
  });
  assert.equal(hasFieldErrors(good), false);
});

test('validateRegisterForm enforces 8-char teacher password rule and blocks admin role', () => {
  assert.equal(getMinPasswordLength('student'), 6);
  assert.equal(getMinPasswordLength('teacher'), 8);

  const adminAttempt = validateRegisterForm({
    displayName: 'Fake Admin',
    username: 'fake.admin',
    password: 'StrongPassword1',
    confirmPassword: 'StrongPassword1',
    role: 'admin',
  });
  assert.ok(adminAttempt.role);

  const shortTeacherPw = validateRegisterForm({
    displayName: 'Thầy Minh',
    username: 'gv.minh.new',
    password: 'Pass12',
    confirmPassword: 'Pass12',
    role: 'teacher',
  });
  assert.ok(shortTeacherPw.password);

  const okTeacher = validateRegisterForm({
    displayName: 'Thầy Minh',
    username: 'gv.minh.new',
    password: 'StrongPassword1',
    confirmPassword: 'StrongPassword1',
    role: 'teacher',
  });
  assert.equal(hasFieldErrors(okTeacher), false);
});

test('getPasswordStrength classifies empty, weak, fair, and strong passwords accurately', () => {
  assert.equal(getPasswordStrength('', 6).level, 'empty');
  assert.equal(getPasswordStrength('12345', 6).valid, false);
  assert.equal(getPasswordStrength('      ', 6).valid, false);
  assert.equal(getPasswordStrength('abcdef', 6).level, 'weak');
  assert.equal(getPasswordStrength('abcdef', 6).valid, true);
  assert.equal(getPasswordStrength('Abcdef12', 6).level, 'fair');
  assert.equal(getPasswordStrength('SmartExam2026!', 8).level, 'strong');
});
