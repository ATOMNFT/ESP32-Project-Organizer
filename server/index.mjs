import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDatabase } from './database.mjs';
import { matchesPassword } from './password.mjs';

const origin = new URL(process.env.APP_ORIGIN || 'http://127.0.0.1:8086');
if (!['http:', 'https:'].includes(origin.protocol) || origin.pathname !== '/' ||
    origin.username || origin.password || origin.search || origin.hash) {
  throw new Error('APP_ORIGIN must be the browser URL without a path.');
}
const port = Number(process.env.PORT || 8086);
const sessionAge = 7 * 24 * 60 * 60;
const cookieName = 'esp32_workbench_session';
const localUser = { name: 'Maker' };
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: origin.protocol === 'https:', path: '/' };
const db = openDatabase();
const app = express();
const api = express.Router();
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const idPattern = /^[a-zA-Z0-9-]{1,80}$/;
const photoIdPattern = /^[a-f0-9-]{36}$/;
const statuses = new Set(['Planning', 'In progress', 'Testing', 'Stable', 'Archived']);
const fields = 'id, name, board, firmware, status, pins, notes, updated, pin_map';

app.disable('x-powered-by');
app.get('/healthz', (_req, res) => {
  db.prepare('SELECT 1').get();
  res.json({ ok: true });
});
app.use((req, res, next) => {
  if (req.get('host')?.toLowerCase() !== origin.host.toLowerCase()) {
    return res.status(400).type('text').send('Open the organizer at its configured APP_ORIGIN.');
  }
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  next();
});

const parseLogin = express.json({ limit: '2kb' });
const parseProject = express.json({ limit: '200kb' });
const parsePhoto = express.json({ limit: '810kb' });
const digest = token => createHash('sha256').update(token).digest('hex');
const problem = (res, status, error) => res.status(status).json({ error });

function currentSession(req) {
  const token = /(?:^|;\s*)esp32_workbench_session=([0-9a-f]{64})(?=;|$)/.exec(req.get('cookie') || '')?.[1];
  if (!token) return null;
  const hash = digest(token);
  return db.prepare('SELECT token_hash FROM sessions WHERE token_hash=? AND expires_at>?')
    .get(hash, Date.now())?.token_hash || null;
}

function projectValues(body) {
  if (!body || !idPattern.test(body.id || '') || typeof body.id !== 'string' ||
      !statuses.has(body.status)) return null;
  for (const [field, limit] of Object.entries({ name: 100, board: 100, firmware: 60, pins: 12000, notes: 20000 })) {
    if (typeof body[field] !== 'string' || body[field].length > limit) return null;
  }
  if (!body.name.trim() || !body.board.trim()) return null;
  let pinMap = null;
  if (body.pinMap !== undefined) {
    if (!Array.isArray(body.pinMap) || body.pinMap.length > 64) return null;
    const ids = new Set();
    const rows = [];
    for (const row of body.pinMap) {
      if (!row || typeof row.id !== 'string' || !idPattern.test(row.id) || ids.has(row.id) ||
          !Number.isInteger(row.gpio) || row.gpio < 0 || row.gpio > 63 ||
          typeof row.signal !== 'string' || !row.signal.trim() || row.signal.length > 60 ||
          typeof row.notes !== 'string' || row.notes.length > 240 || typeof row.shared !== 'boolean') {
        return null;
      }
      ids.add(row.id);
      rows.push({ id: row.id, gpio: row.gpio, signal: row.signal.trim(), notes: row.notes, shared: row.shared });
    }
    pinMap = JSON.stringify(rows);
  }
  return {
    id: body.id, name: body.name.trim(), board: body.board, firmware: body.firmware,
    status: body.status, pins: body.pins, notes: body.notes, pin_map: pinMap,
  };
}

function projectResponse({ pin_map, ...project }) {
  return { ...project, pinMap: JSON.parse(pin_map) };
}

const projectById = db.prepare(`SELECT ${fields} FROM projects WHERE id=?`);
const photoById = db.prepare('SELECT name, jpeg FROM photos WHERE project_id=? AND id=?');
const loginFailures = { count: 0, until: 0 };

api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (['POST', 'PUT', 'DELETE'].includes(req.method) && req.get('origin') !== origin.origin) {
    return problem(res, 403, 'Open the organizer directly at its configured address.');
  }
  next();
});
api.get('/session', (req, res) => {
  const initialized = Boolean(db.prepare('SELECT 1 FROM settings WHERE key=?').get('password'));
  res.json({ user: currentSession(req) ? localUser : null, initialized });
});
api.post('/session', parseLogin, (req, res) => {
  const saved = db.prepare('SELECT value FROM settings WHERE key=?').get('password');
  if (!saved) return problem(res, 503, 'Set the local password on the Docker host before signing in.');
  const now = Date.now();
  if (loginFailures.until <= now) {
    loginFailures.count = 0;
    loginFailures.until = now + 60_000;
  }
  if (loginFailures.count >= 10) {
    res.set('Retry-After', String(Math.ceil((loginFailures.until - now) / 1000)));
    return problem(res, 429, 'Too many attempts. Wait a minute and try again.');
  }
  const { password } = req.body || {};
  if (typeof password !== 'string' || Buffer.byteLength(password) > 256 ||
      !matchesPassword(password, saved.value)) {
    loginFailures.count++;
    return problem(res, 401, 'Incorrect password.');
  }
  loginFailures.count = 0;
  const previous = currentSession(req);
  if (previous) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(previous);
  db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(now);
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash,expires_at) VALUES (?,?)').run(digest(token), now + sessionAge * 1000);
  res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionAge * 1000 }).json({ user: localUser });
});
api.delete('/session', (req, res) => {
  const hash = currentSession(req);
  if (hash) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash);
  res.clearCookie(cookieName, cookieOptions).json({ signedOut: true });
});
api.use((req, res, next) => {
  if (!currentSession(req)) return problem(res, 401, 'Sign in to your workspace.');
  next();
});

api.get('/projects', (req, res) => {
  const token = req.query.nextToken;
  if (token !== undefined && (typeof token !== 'string' || !/^\d{1,15}$/.test(token))) {
    return problem(res, 400, 'Invalid page.');
  }
  const rows = token === undefined
    ? db.prepare(`SELECT seq, ${fields} FROM projects ORDER BY seq DESC LIMIT 31`).all()
    : db.prepare(`SELECT seq, ${fields} FROM projects WHERE seq<? ORDER BY seq DESC LIMIT 31`).all(Number(token));
  const page = rows.slice(0, 30);
  const items = page.map(({ seq, ...project }) => projectResponse(project));
  res.json({ items, nextToken: rows.length > 30 ? String(page[29].seq) : undefined });
});
api.post('/projects', parseProject, (req, res) => {
  const project = projectValues(req.body);
  if (!project) return problem(res, 400, 'Invalid project fields.');
  const prior = projectById.get(project.id);
  if (prior) {
    if (Object.entries(project).every(([key, value]) => value === null || prior[key] === value)) {
      return res.json(projectResponse(prior));
    }
    return problem(res, 409, 'A different project already uses that ID.');
  }
  const updated = new Date().toISOString();
  project.pin_map ??= '[]';
  db.prepare(`INSERT INTO projects (${fields}) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(project.id, project.name, project.board, project.firmware, project.status, project.pins, project.notes, updated, project.pin_map);
  res.status(201).json(projectResponse({ ...project, updated }));
});
api.put('/projects/:id', parseProject, (req, res) => {
  const project = projectValues(req.body);
  if (!project || req.params.id !== project.id) return problem(res, 400, 'Invalid project fields.');
  const updated = new Date().toISOString();
  const saved = db.prepare(`
    UPDATE projects SET name=?, board=?, firmware=?, status=?, pins=?, notes=?, updated=?, pin_map=COALESCE(?, pin_map)
    WHERE id=? RETURNING ${fields}
  `).get(project.name, project.board, project.firmware, project.status, project.pins, project.notes, updated, project.pin_map, project.id);
  if (!saved) return problem(res, 404, 'Project not found.');
  res.json(projectResponse(saved));
});
api.delete('/projects/:id', (req, res) => {
  db.prepare('DELETE FROM projects WHERE id=?').run(req.params.id);
  res.json({ deleted: true });
});

api.get('/projects/:id/photos', (req, res) => {
  const projectId = req.params.id;
  if (!projectById.get(projectId)) return problem(res, 404, 'Project not found.');
  const photos = db.prepare('SELECT id, name FROM photos WHERE project_id=? ORDER BY rowid').all(projectId);
  res.json({ photos: photos.map(photo => ({ ...photo, url: '/api/projects/' + projectId + '/photos/' + photo.id })) });
});
api.post('/projects/:id/photos', parsePhoto, (req, res) => {
  const projectId = req.params.id;
  if (!projectById.get(projectId)) return problem(res, 404, 'Project not found.');
  const { id, name, encoded } = req.body || {};
  if (typeof id !== 'string' || !photoIdPattern.test(id) || typeof name !== 'string' ||
      typeof encoded !== 'string' || encoded.length > 800_000 ||
      encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    return problem(res, 400, 'Invalid photo. Choose a JPEG, PNG, or WebP image.');
  }
  const jpeg = Buffer.from(encoded, 'base64');
  if (jpeg.length < 5 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 ||
      jpeg[2] !== 0xff || jpeg.at(-2) !== 0xff || jpeg.at(-1) !== 0xd9) {
    return problem(res, 400, 'The submitted photo is not a JPEG.');
  }
  const filename = Array.from(name.replace(/[\u0000-\u001f\u007f]/g, '').trim()).slice(0, 100).join('') || 'Reference photo';
  const existing = photoById.get(projectId, id);
  if (existing) {
    if (existing.name === filename && jpeg.equals(existing.jpeg)) return res.json({ uploaded: true });
    return problem(res, 409, 'A different photo already uses that ID.');
  }
  const { count } = db.prepare('SELECT count(*) AS count FROM photos WHERE project_id=?').get(projectId);
  if (count >= 12) return problem(res, 409, 'This project already has 12 photos.');
  db.prepare('INSERT INTO photos (project_id,id,name,jpeg) VALUES (?,?,?,?)').run(projectId, id, filename, jpeg);
  res.status(201).json({ uploaded: true });
});
api.get('/projects/:id/photos/:photoId', (req, res) => {
  const photo = photoById.get(req.params.id, req.params.photoId);
  if (!photo) return problem(res, 404, 'Photo not found.');
  res.type('jpeg').send(Buffer.from(photo.jpeg));
});
api.delete('/projects/:id/photos/:photoId', (req, res) => {
  db.prepare('DELETE FROM photos WHERE project_id=? AND id=?').run(req.params.id, req.params.photoId);
  res.json({ deleted: true });
});

app.use('/api', api, (_req, res) => problem(res, 404, 'Route not found.'));
app.use(express.static(dist, { dotfiles: 'ignore' }));
app.use((_req, res) => res.sendStatus(404));
app.use((error, _req, res, _next) => {
  if (error.status === 413) return problem(res, 413, 'The upload exceeds the permitted size.');
  if (error.status === 400) return problem(res, 400, 'Invalid request body.');
  console.error(error.message);
  return problem(res, 500, 'Unexpected server error.');
});

const server = app.listen(port, '0.0.0.0', () => console.log('ESP32 Project Organizer listening on port ' + port));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => {
    db.close();
    process.exit(0);
  }));
}
