// 저장소: Supabase 설정이 있으면 Supabase, 없으면 data/db.json 파일을 씁니다.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';

export class StoreError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const DEFAULTS = {
  status: 'pending', category: '', host: '', target: '', starts_on: null, event_info: '',
  award: '', summary: '', submit_items: '', criteria: '', contact: '', form_url: '', form_file: '', poster: '', questions: [], winners: '', selected: '',
  capacity: null, is_team: false, source_id: null, source_url: '', fetched_at: null,
};

function fileStore() {
  const dir = new URL('./data/', import.meta.url);
  const file = new URL('db.json', dir);
  fs.mkdirSync(dir, { recursive: true });
  const db = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { contests: [], applications: [], visits: [] };
  db.files ??= [];
  db.team_posts ??= [];
  db.team_requests ??= [];
  db.team_interests ??= [];
  db.account_codes ??= [];
  const save = () => {
    const tmp = new URL('db.json.tmp', dir);
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    // Windows에서는 백신 등이 파일을 잠깐 잡고 있을 수 있어서 몇 번 다시 시도합니다.
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); return; } catch (e) {
        if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
  };
  const withCounts = (c) => ({
    ...c,
    viewers: db.visits.filter((v) => v.contest_id === c.id && v.action === 'view').length,
    linkers: db.visits.filter((v) => v.contest_id === c.id && v.action === 'link').length,
    applicants: db.applications.filter((a) => a.contest_id === c.id).length,
  });
  const create = (data) => {
    const row = { ...DEFAULTS, ...data, id: randomUUID(), created_at: new Date().toISOString() };
    db.contests.push(row);
    return row;
  };
  return {
    name: 'file',
    async list({ status, endsFrom } = {}) {
      return db.contests
        .filter((c) => (!status || c.status === status) && (!endsFrom || c.ends_on >= endsFrom))
        .sort((a, b) => a.ends_on.localeCompare(b.ends_on)).map(withCounts);
    },
    async get(id) {
      const c = db.contests.find((x) => x.id === id);
      return c ? withCounts(c) : null;
    },
    async insert(data) { const row = create(data); save(); return row; },
    async update(id, data) {
      const c = db.contests.find((x) => x.id === id);
      if (!c) return false;
      Object.assign(c, data); save(); return true;
    },
    async setStatus(ids, status) {
      for (const c of db.contests) if (ids.includes(c.id)) c.status = status;
      save();
    },
    async remove(id) {
      db.contests = db.contests.filter((c) => c.id !== id);
      db.applications = db.applications.filter((a) => a.contest_id !== id);
      db.visits = db.visits.filter((v) => v.contest_id !== id);
      db.files = db.files.filter((f) => f.contest_id !== id);
      db.team_posts = db.team_posts.filter((p) => p.contest_id !== id);
      db.team_requests = db.team_requests.filter((r) => db.team_posts.some((p) => p.id === r.post_id));
      db.team_interests = db.team_interests.filter((x) => db.team_posts.some((p) => p.id === x.post_id));
      save();
    },
    async saveFile(contest_id, slot, { name, data }) {
      db.files = [...db.files.filter((f) => f.contest_id !== contest_id || f.slot !== slot), { contest_id, slot, name, data }];
      save();
    },
    async getFile(contest_id, slot) {
      const f = db.files.find((x) => x.contest_id === contest_id && x.slot === slot);
      return f ? { name: f.name, data: f.data } : null;
    },
    async removeFile(contest_id, slot) { db.files = db.files.filter((f) => f.contest_id !== contest_id || f.slot !== slot); save(); },
    async upsertExternal(rows) {
      for (const r of rows) {
        const old = db.contests.find((c) => c.source_id === r.source_id);
        if (old) Object.assign(old, r); else create(r);
      }
      save();
    },
    async addVisit(contest_id, visitor, action) {
      if (db.visits.some((v) => v.contest_id === contest_id && v.visitor === visitor && v.action === action)) return;
      db.visits.push({ contest_id, visitor, action, created_at: new Date().toISOString() });
      save();
    },
    async apply(data) {
      const same = db.applications.filter((a) => a.contest_id === data.contest_id);
      if (same.some((a) => a.student_no === data.student_no)) throw new StoreError('DUPLICATE');
      const { capacity } = db.contests.find((c) => c.id === data.contest_id);
      if (capacity && same.length >= capacity) throw new StoreError('FULL');
      db.applications.push({ ...data, id: randomUUID(), created_at: new Date().toISOString() });
      save();
    },
    async applications(contest_id) { return db.applications.filter((a) => a.contest_id === contest_id); },
    async findApplication(code) { return db.applications.find((a) => a.code === code) ?? null; },
    async cancel(code) { db.applications = db.applications.filter((a) => a.code !== code); save(); },
    // 팀원 모집 글(team_posts)과 신청(team_requests)
    async teamPosts({ contest_id, status } = {}) { return db.team_posts.filter((p) => (!contest_id || p.contest_id === contest_id) && (!status || p.status === status)); },
    async getTeamPost(id) { return db.team_posts.find((p) => p.id === id) ?? null; },
    async findTeamPost(code) { return db.team_posts.find((p) => p.code === code) ?? null; },
    async insertTeamPost(data) {
      db.team_posts.push({ status: 'pending', closed: false, team_notice: '', ...data, id: randomUUID(), created_at: new Date().toISOString() });
      save();
    },
    async updateTeamPost(id, data) { Object.assign(db.team_posts.find((p) => p.id === id) ?? {}, data); save(); },
    async removeTeamPost(id) {
      db.team_posts = db.team_posts.filter((p) => p.id !== id);
      db.team_requests = db.team_requests.filter((r) => r.post_id !== id);
      db.team_interests = db.team_interests.filter((x) => x.post_id !== id);
      save();
    },
    // 구글 계정에 묶어 둔 팀 번호
    async accountCodes(account) { return db.account_codes.filter((x) => x.account === account).map((x) => x.code); },
    async saveAccountCode(account, code) {
      if (db.account_codes.some((x) => x.account === account && x.code === code)) return;
      db.account_codes.push({ account, code });
      save();
    },
    async teamInterests(ids) { return ids.map((post_id) => ({ post_id, n: db.team_interests.filter((x) => x.post_id === post_id).length })); },
    async setTeamInterest(post_id, visitor, on) {
      db.team_interests = db.team_interests.filter((x) => x.post_id !== post_id || x.visitor !== visitor);
      if (on) db.team_interests.push({ post_id, visitor });
      save();
    },
    async teamRequests(ids) { return db.team_requests.filter((r) => ids.includes(r.post_id)); },
    async findTeamRequest(code) { return db.team_requests.find((r) => r.code === code) ?? null; },
    async insertTeamRequest(data) {
      if (db.team_requests.some((r) => r.post_id === data.post_id && r.student_no === data.student_no)) throw new StoreError('DUPLICATE');
      db.team_requests.push({ status: 'waiting', decided_at: null, opened_at: null, ...data, id: randomUUID(), created_at: new Date().toISOString() });
      save();
    },
    async updateTeamRequest(id, data) { Object.assign(db.team_requests.find((r) => r.id === id) ?? {}, data); save(); },
    async removeTeamRequest(id) { db.team_requests = db.team_requests.filter((r) => r.id !== id); save(); },
  };
}

// DB 작업은 Supabase 안의 contest-store 함수가 대신합니다. 그래서 이 서버에는 Supabase 키가 없습니다.
function remoteStore(url, secret) {
  const call = (method) => async (...args) => {
    const res = await fetch(`${url}/functions/v1/contest-store`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-store-secret': secret },
      body: JSON.stringify({ method, args }), signal: AbortSignal.timeout(20_000),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body.data;
    if (res.status === 409) throw new StoreError(body.code);
    throw new Error(`contest-store ${method} 실패: ${res.status} ${body.code ?? ''}`);
  };
  const methods = ['list', 'get', 'insert', 'update', 'setStatus', 'remove', 'upsertExternal', 'addVisit',
    'apply', 'applications', 'findApplication', 'cancel', 'saveFile', 'getFile', 'removeFile',
    'teamPosts', 'getTeamPost', 'findTeamPost', 'insertTeamPost', 'updateTeamPost', 'removeTeamPost',
    'teamRequests', 'findTeamRequest', 'insertTeamRequest', 'updateTeamRequest', 'removeTeamRequest', 'teamInterests', 'setTeamInterest',
    'accountCodes', 'saveAccountCode'];
  return { name: 'supabase', ...Object.fromEntries(methods.map((m) => [m, call(m)])) };
}

const { SUPABASE_URL, STORE_SECRET } = process.env;
if (Boolean(SUPABASE_URL) !== Boolean(STORE_SECRET)) {
  throw new Error('SUPABASE_URL과 STORE_SECRET을 둘 다 넣거나 둘 다 비워 주세요.');
}
if (STORE_SECRET && !/^[\x21-\x7e]{32,}$/.test(STORE_SECRET)) {
  throw new Error('STORE_SECRET은 영문, 숫자, 기호로 32자 이상이어야 해요.');
}
export const store = SUPABASE_URL ? remoteStore(SUPABASE_URL, STORE_SECRET) : fileStore();
