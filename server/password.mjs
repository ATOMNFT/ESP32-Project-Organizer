import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

export function matchesPassword(password, saved) {
  const [salt, hex] = saved.split(':');
  const expected = Buffer.from(hex, 'hex');
  return timingSafeEqual(expected, scryptSync(password, salt, expected.length));
}
