import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { backup } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { dataDir, openDatabase } from './database.mjs';

const db = openDatabase();
const temp = await mkdtemp(join(dataDir, '.backup-'));
try {
  const destination = join(temp, 'workbench.sqlite');
  await backup(db, destination);
  await pipeline(createReadStream(destination), process.stdout, { end: false });
} finally {
  db.close();
  await rm(temp, { recursive: true, force: true });
}
