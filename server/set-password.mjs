import { createInterface } from 'node:readline/promises';
import { openDatabase } from './database.mjs';
import { hashPassword } from './password.mjs';

const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
try {
  const { value: password } = await input[Symbol.asyncIterator]().next();
  if (!password || password.length < 12 || Buffer.byteLength(password) > 256) {
    throw new Error('Use a password of at least 12 characters and at most 256 bytes.');
  }
  const saved = hashPassword(password);
  const db = openDatabase();
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run('password', saved);
    db.exec('DELETE FROM sessions; COMMIT;');
  } finally {
    db.close();
  }
  console.log('Local password saved. Any previous sessions have been signed out.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  input.close();
}
