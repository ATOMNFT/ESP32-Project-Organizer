import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, auth, newId } from './local-api';
import {
  Cpu,
  Plus,
  Search,
  ArrowLeft,
  LogOut,
  CircuitBoard,
} from 'lucide-react';
import ReferencePhotos from './ReferencePhotos';
import PinMap, { hasPinAssignment, isCompletePin } from './PinMap';
import type { PinMapRow } from './PinMap';
import './workbench.css';
import './reference-photos.css';

type Project = {
  id: string;
  name: string;
  board: string;
  firmware: string;
  status: string;
  pins: string;
  pinMap: PinMapRow[];
  notes: string;
  updated: string;
};
const blank = (): Project => ({
  id: newId(),
  name: '',
  board: 'ESP32 DevKit',
  firmware: 'v0.1.0',
  status: 'Planning',
  pins: '',
  pinMap: [],
  notes: '',
  updated: '',
});
const boards = [
  'ESP32 DevKit',
  'ESP32 Dev Module',
  'ESP32 LilyGO TTGO T5 V2.3.1 (DEPG0213BN)',
  'LilyGO T-Embed ESP32-S3 (Non CC1101)',
  'ESP32-based JC2432W328C',
  'ESP32 CYD 2.8"',
  'ESP32-C3 Super Mini',
  'LilyGO T-Embed',
  'TTGO T-Display',
  'TTGO T5 e-paper',
  'Other',
];
const statuses = ['Planning', 'In progress', 'Testing', 'Stable', 'Archived'];

export default function Workbench() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<{ name: string } | null>(null);
  const [initialized, setInitialized] = useState(true);
  const [password, setPassword] = useState('');
  const [items, setItems] = useState<Project[]>([]);
  const [next, setNext] = useState<string | undefined>();
  const [draft, setDraft] = useState<Project | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('All projects');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [deleting, setDeleting] = useState(false);

  async function load(token?: string) {
    const path = '/api/projects' + (token ? '?nextToken=' + encodeURIComponent(token) : '');
    const { data } = await api.get<{ items: Project[]; nextToken?: string }>(path);
    setItems(old => token ? [...old, ...data.items.filter(item => !old.some(p => p.id === item.id))] : data.items);
    setNext(data.nextToken);
  }
  useEffect(() => {
    (async () => {
      try {
        const session = await auth.getSession();
        setInitialized(session.initialized);
        setUser(session.user);
        if (session.user) await load();
      } catch {
        setFailure('Could not open your workspace. Reload to retry.');
      } finally {
        setReady(true);
      }
    })();
  }, []);
  async function signIn(event: FormEvent) {
    event.preventDefault();
    setFailure('');
    setBusy(true);
    try {
      const signedIn = await auth.signIn(password);
      setUser(signedIn);
      setPassword('');
      await load();
    } catch (e) {
      setFailure(
        e instanceof Error ? e.message : 'Sign in failed. Please retry.'
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    if (!draft.name.trim()) {
      setFailure('Project name is required.');
      return;
    }
    const pinMap = draft.pinMap.filter(hasPinAssignment);
    if (!pinMap.every(isCompletePin)) {
      setFailure('Each pin map row needs a whole GPIO number from 0 to 63 and a signal name.');
      return;
    }
    setBusy(true);
    setFailure('');
    try {
      const existing = items.some(p => p.id === draft.id);
      const project = { ...draft, pinMap };
      const { data } = await (existing
        ? api.put<Project>('/api/projects/' + draft.id, project)
        : api.post<Project>('/api/projects', project));
      setItems(old => [data, ...old.filter(p => p.id !== data.id)]);
      setDraft(null);
      setMessage('Project saved.');
    } catch {
      setFailure(
        'Could not save your project. Your edits are still here. Please retry.'
      );
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!draft) return;
    setBusy(true);
    try {
      await api.delete('/api/projects/' + draft.id);
      setItems(old => old.filter(p => p.id !== draft.id));
      setDraft(null);
      setDeleting(false);
      setMessage('Project deleted.');
    } catch {
      setFailure('Could not delete this project. Please retry.');
    } finally {
      setBusy(false);
    }
  }
  function edit(p: Project) {
    setFailure('');
    setMessage('');
    setDeleting(false);
    setDraft({ ...p });
  }
  const visible = items.filter(
    p =>
      (filter === 'All projects' || p.status === filter) &&
      (p.name + ' ' + p.board + ' ' + p.notes)
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  return (
    <div className="workbench">
      <header className="topbar">
        <a className="brand" href="#">
          <Cpu size={26} />
          <span>
            ESP32<span className="brand-light"> / WORKBENCH</span>
          </span>
        </a>
        <div className="account">
          <span className="connection">
            {user ? 'PRIVATE WORKSPACE' : 'PROJECT ORGANIZER'}
          </span>
          {user && (
            <button
              className="quiet"
              onClick={async () => {
                try {
                  await auth.signOut();
                  setUser(null);
                  setItems([]);
                  setDraft(null);
                  setNext(undefined);
                  setQuery('');
                  setFilter('All projects');
                  setMessage('');
                  setFailure('');
                } catch {
                  setFailure('Could not sign out. Please retry.');
                }
              }}
            >
              <LogOut size={16} /> Sign out
            </button>
          )}
        </div>
      </header>
      {failure && (
        <div className="alert" role="alert">
          {failure}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      {!ready ? (
        <main>
          <p className="eyebrow">CONNECTING TO YOUR WORKSPACE…</p>
        </main>
      ) : !user ? (
        <main className="landing">
          <div>
            <p className="eyebrow">FROM FIRST PIN TO FINAL FIRMWARE</p>
            <h1>
              A home for
              <br />
              your next build<span>.</span>
            </h1>
            <p className="intro">
              Boards, GPIO assignments, firmware versions, and the notes that
              keep every ESP32 project moving.
            </p>
            {initialized ? (
              <form className="login-form" onSubmit={signIn}>
                <label>
                  Workbench password
                  <input type="password" autoComplete="current-password" required
                    value={password} onChange={event => setPassword(event.target.value)} />
                </label>
                <button type="submit" className="primary" disabled={busy}>
                  {busy ? 'Signing in…' : 'Sign in'}
                </button>
              </form>
            ) : (
              <p>
                Set the local password on your Docker host before signing in.
                See the setup instructions.
              </p>
            )}
          </div>
          <div className="board-art" aria-label="Decorative circuit board">
            <div className="chip">
              <Cpu size={66} />
              <strong>ESP32</strong>
              <small>BUILD. TEST. REPEAT.</small>
            </div>
            <div className="art-label">01 / IDEAS INTO HARDWARE</div>
          </div>
        </main>
      ) : draft ? (
        <main className="editor">
          <button
            className="quiet"
            onClick={() => {
              setDraft(null);
              setDeleting(false);
              setFailure('');
            }}
          >
            <ArrowLeft size={17} /> All projects
          </button>
          <div className="page-heading">
            <div>
              <p className="eyebrow">PROJECT FILE</p>
              <h1>
                {items.some(p => p.id === draft.id)
                  ? 'Build details'
                  : 'Start a new build'}
                <span>.</span>
              </h1>
            </div>
            <CircuitBoard size={40} />
          </div>
          <form onSubmit={save} noValidate>
            <div className="form-grid">
              <label className="wide">
                Project name
                <input
                  maxLength={100}
                  value={draft.name}
                  onChange={e => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. ESP32 Weather Station"
                />
              </label>
              <label>
                Board
                <select
                  value={draft.board}
                  onChange={e => setDraft({ ...draft, board: e.target.value })}
                >
                  {!boards.includes(draft.board) && <option>{draft.board}</option>}
                  {boards.map(b => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </label>
              <label>
                Build status
                <select
                  value={draft.status}
                  onChange={e => setDraft({ ...draft, status: e.target.value })}
                >
                  {statuses.map(s => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="wide">
                Firmware version
                <input
                  maxLength={60}
                  value={draft.firmware}
                  onChange={e =>
                    setDraft({ ...draft, firmware: e.target.value })
                  }
                  placeholder="v0.1.0"
                />
              </label>
              <PinMap key={draft.id} rows={draft.pinMap} disabled={busy || deleting}
                onChange={pinMap => setDraft({ ...draft, pinMap })} />
              <label>
                GPIO assignments
                <textarea
                  maxLength={12000}
                  rows={8}
                  value={draft.pins}
                  onChange={e => setDraft({ ...draft, pins: e.target.value })}
                  placeholder={
                    '21 → Backlight (HIGH)\n18 → SPI clock\n23 → SPI MOSI'
                  }
                />
                <small>
                  Free-form wiring notes, including signal names and active levels.
                </small>
              </label>
              <label>
                Project notes
                <textarea
                  maxLength={20000}
                  rows={8}
                  value={draft.notes}
                  onChange={e => setDraft({ ...draft, notes: e.target.value })}
                  placeholder="Libraries, display setup, test results, and what to try next…"
                />
                <small>
                  Keep wiring decisions and firmware changes with the project.
                </small>
              </label>
            </div>
            <div className="form-actions">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Working…' : 'Save project'}
              </button>
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  setDraft(null);
                  setFailure('');
                }}
              >
                Cancel
              </button>
              {items.some(p => p.id === draft.id) && (
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => setDeleting(true)}
                >
                  Delete project
                </button>
              )}
            </div>
          </form>
          <ReferencePhotos
            key={draft.id}
            projectId={draft.id}
            saved={items.some(p => p.id === draft.id)}
            disabled={busy || deleting}
          />
          {deleting && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Confirm deletion"
              className="confirm"
            >
              <h2>Delete this project?</h2>
              <p>
                This removes its pin assignments, firmware details, notes, and reference photos.
              </p>
              <button className="danger" disabled={busy} onClick={remove}>
                Confirm delete
              </button>
              <button className="quiet" onClick={() => setDeleting(false)}>
                Keep project
              </button>
            </div>
          )}
        </main>
      ) : (
        <main>
          <div className="page-heading">
            <div>
              <p className="eyebrow">THE MAKER'S DESK</p>
              <h1>
                Your builds<span>.</span>
              </h1>
              <p className="subtitle">
                Less hunting for pin notes. More making things work.
              </p>
            </div>
            <button className="primary" onClick={() => edit(blank())}>
              <Plus size={18} /> New project
            </button>
          </div>
          <div className="stats">
            <div>
              <strong>
                {items.length}
                {next ? '+' : ''}
              </strong>
              <span>PROJECTS LOADED</span>
            </div>
            <div>
              <strong>
                {
                  items.filter(
                    p => p.status === 'In progress' || p.status === 'Testing'
                  ).length
                }
              </strong>
              <span>ON THE BENCH</span>
            </div>
            <div>
              <strong>{items.filter(p => p.status === 'Stable').length}</strong>
              <span>STABLE BUILDS</span>
            </div>
          </div>
          <div className="toolbar">
            <label className="search">
              <Search size={18} />
              <input
                aria-label="Search projects"
                placeholder="Search projects, boards, notes…"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="Filter by status"
              value={filter}
              onChange={e => setFilter(e.target.value)}
            >
              {['All projects', ...statuses].map(s => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="project-grid">
            {visible.map((p, index) => (
              <button
                className="project"
                key={p.id}
                onClick={() => edit(p)}
                style={{ animationDelay: index * 35 + 'ms' }}
              >
                <div className="card-top">
                  <CircuitBoard size={28} />
                  <span
                    className={
                      'badge ' + (p.status === 'Stable' ? 'stable' : '')
                    }
                  >
                    {p.status}
                  </span>
                </div>
                <h2>{p.name}</h2>
                <p className="board-name">{p.board}</p>
                <p className="excerpt">
                  {p.notes || 'A fresh build, ready for your next idea.'}
                </p>
                <div className="card-foot">
                  <span>{p.firmware || 'No version yet'}</span>
                  <span>Open project ↗</span>
                </div>
              </button>
            ))}
          </div>
          {!visible.length && (
            <div className="empty">
              <Cpu size={42} />
              <h2>
                {items.length
                  ? 'No matching builds'
                  : 'Your next build starts here'}
              </h2>
              <p>
                {items.length
                  ? 'Try another search or status.'
                  : 'Create a project and give your wiring notes a permanent home.'}
              </p>
              {!items.length && (
                <button className="primary" onClick={() => edit(blank())}>
                  Create your first project
                </button>
              )}
            </div>
          )}
          {next && (
            <button
              className="quiet"
              onClick={async () => {
                try {
                  await load(next);
                } catch {
                  setFailure('Could not load more projects. Please retry.');
                }
              }}
            >
              Load more projects
            </button>
          )}
          <footer>
            <span>ESP32 WORKBENCH</span>
            <span>{user.name || 'Maker'} / KEEP BUILDING</span>
          </footer>
        </main>
      )}
    </div>
  );
}
