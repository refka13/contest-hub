// 저장소: Supabase 설정이 있으면 Supabase, 없으면 data/db.json 파일을 씁니다.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export class StoreError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const DEFAULTS = {
  status: 'pending', category: '', host: '', target: '', starts_on: null, event_info: '',
  award: '', summary: '', submit_items: '', criteria: '', contact: '', form_url: '',
  capacity: null, is_team: false, source_id: null, source_url: '', fetched_at: null,
};

function fileStore() {
  const dir = new URL('./data/', import.meta.url);
  const file = new URL('db.json', dir);
  fs.mkdirSync(dir, { recursive: true });
  const db = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { contests: [], applications: [], visits: [] };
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
      save();
    },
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
  };
}

function supabaseStore(url, key) {
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  const contests = () => sb.from('contests');
  const apps = () => sb.from('contest_applications');
  const addCounts = async (rows) => {
    if (!rows.length) return rows;
    const counts = new Map();
    // 주소가 너무 길어지지 않게 나눠서 조회합니다.
    for (let i = 0; i < rows.length; i += 100) {
      const ids = rows.slice(i, i + 100).map((r) => r.id);
      for (const c of ok(await sb.from('contest_counts').select('*').in('contest_id', ids))) counts.set(c.contest_id, c);
    }
    return rows.map((r) => {
      const { viewers = 0, linkers = 0, applicants = 0 } = counts.get(r.id) ?? {};
      return { ...r, viewers, linkers, applicants };
    });
  };
  return {
    name: 'supabase',
    async list({ status, endsFrom } = {}) {
      let q = contests().select('*').order('ends_on');
      if (status) q = q.eq('status', status);
      if (endsFrom) q = q.gte('ends_on', endsFrom);
      return addCounts(ok(await q));
    },
    async get(id) {
      const row = ok(await contests().select('*').eq('id', id).maybeSingle());
      return row ? (await addCounts([row]))[0] : null;
    },
    async insert(data) { return ok(await contests().insert(data).select().single()); },
    async update(id, data) { return ok(await contests().update(data).eq('id', id).select('id')).length > 0; },
    async setStatus(ids, status) {
      for (let i = 0; i < ids.length; i += 100) ok(await contests().update({ status }).in('id', ids.slice(i, i + 100)));
    },
    async remove(id) { ok(await contests().delete().eq('id', id)); },
    // status를 보내지 않으므로 새 대회는 pending, 기존 대회는 원래 상태를 유지합니다.
    async upsertExternal(rows) { ok(await contests().upsert(rows, { onConflict: 'source_id' })); },
    async addVisit(contest_id, visitor, action) {
      ok(await sb.from('contest_visits').upsert({ contest_id, visitor, action },
        { onConflict: 'contest_id,visitor,action', ignoreDuplicates: true }));
    },
    async apply(data) {
      const { error } = await apps().insert(data);
      if (error?.code === '23505') throw new StoreError('DUPLICATE');
      if (error?.message?.includes('CONTEST_FULL')) throw new StoreError('FULL');
      if (error) throw error;
    },
    async applications(contest_id) { return ok(await apps().select('*').eq('contest_id', contest_id).order('created_at')); },
    async findApplication(code) { return ok(await apps().select('*').eq('code', code).maybeSingle()); },
    async cancel(code) { ok(await apps().delete().eq('code', code)); },
  };
}

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (Boolean(SUPABASE_URL) !== Boolean(SUPABASE_SERVICE_ROLE_KEY)) {
  throw new Error('SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY를 둘 다 넣거나 둘 다 비워 주세요.');
}
// 잘못된 키로 요청하면 오류 기록에 키가 그대로 찍히므로, 값은 보여주지 않고 미리 막습니다.
if (SUPABASE_SERVICE_ROLE_KEY && !/^(sb_secret_|eyJ)[\w.-]+$/.test(SUPABASE_SERVICE_ROLE_KEY)) {
  throw new Error('SUPABASE_SERVICE_ROLE_KEY 형식이 잘못됐어요. sb_secret_ 또는 eyJ로 시작하는 키 전체를 줄바꿈 없이 넣어 주세요.');
}
export const store = SUPABASE_URL ? supabaseStore(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) : fileStore();
