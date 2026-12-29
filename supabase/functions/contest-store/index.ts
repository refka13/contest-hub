// 대회 사이트 서버(Render)만 부를 수 있는 DB 창구입니다.
// Supabase가 관리자 키를 자동으로 넣어 주므로 키를 따로 복사하지 않아도 됩니다.
// deno-lint-ignore-file no-explicit-any
import { createClient } from 'npm:@supabase/supabase-js@2';

class StoreError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

function supabaseStore(url: string, key: string): Record<string, (...args: any[]) => Promise<any>> {
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const ok = ({ data, error }: any) => { if (error) throw error; return data; };
  const contests = () => sb.from('contests');
  const files = () => sb.from('contest_files');
  const apps = () => sb.from('contest_applications');
  const posts = () => sb.from('team_posts');
  const requests = () => sb.from('team_requests');
  const addCounts = async (rows: any[]) => {
    if (!rows.length) return rows;
    const counts = new Map<string, any>();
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
    async saveFile(contest_id, slot, { name, data }) { ok(await files().upsert({ contest_id, slot, name, data }, { onConflict: 'contest_id,slot' })); },
    async getFile(contest_id, slot) { return ok(await files().select('name, data').eq('contest_id', contest_id).eq('slot', slot).maybeSingle()); },
    // 팀원 모집 글과 신청
    async teamPosts({ contest_id, status } = {}) {
      let q = posts().select('*').order('created_at');
      if (contest_id) q = q.eq('contest_id', contest_id);
      if (status) q = q.eq('status', status);
      return ok(await q);
    },
    async getTeamPost(id) { return ok(await posts().select('*').eq('id', id).maybeSingle()); },
    async findTeamPost(code) { return ok(await posts().select('*').eq('code', code).maybeSingle()); },
    async insertTeamPost(data) { ok(await posts().insert(data)); },
    async updateTeamPost(id, data) { ok(await posts().update(data).eq('id', id)); },
    async removeTeamPost(id) { ok(await posts().delete().eq('id', id)); },
    // 구글 계정에 묶어 둔 팀 번호
    async accountCodes(account) {
      return ok(await sb.from('account_codes').select('code').eq('account', account).order('created_at')).map((r: any) => r.code);
    },
    async saveAccountCode(account, code) {
      ok(await sb.from('account_codes').upsert({ account, code }, { onConflict: 'account,code', ignoreDuplicates: true }));
    },
    async teamInterests(ids) { return ok(await sb.from('team_interest_counts').select('*').in('post_id', ids)); },
    async setTeamInterest(post_id, visitor, on) {
      const table = sb.from('team_interests');
      ok(on ? await table.upsert({ post_id, visitor }, { onConflict: 'post_id,visitor', ignoreDuplicates: true })
        : await table.delete().eq('post_id', post_id).eq('visitor', visitor));
    },
    async teamRequests(ids) { return ok(await requests().select('*').in('post_id', ids).order('created_at')); },
    async findTeamRequest(code) { return ok(await requests().select('*').eq('code', code).maybeSingle()); },
    async insertTeamRequest(data) {
      const { error } = await requests().insert(data);
      if (error?.code === '23505') throw new StoreError('DUPLICATE');
      if (error) throw error;
    },
    async updateTeamRequest(id, data) { ok(await requests().update(data).eq('id', id)); },
    async removeTeamRequest(id) { ok(await requests().delete().eq('id', id)); },
    async removeFile(contest_id, slot) { ok(await files().delete().eq('contest_id', contest_id).eq('slot', slot)); },
  };
}

const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
const store = supabaseStore(url, key);
const METHODS = new Set(Object.keys(store));
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

let savedHash = '';
// 처음 연결한 서버의 비밀값(해시)을 기억하고, 그 뒤로는 같은 값만 받습니다.
async function allowed(secret: string) {
  if (secret.length < 32) return false;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
  const hash = [...new Uint8Array(digest)].map((x) => x.toString(16).padStart(2, '0')).join('');
  if (!savedHash) {
    const claim = await db.from('contest_store_auth').upsert({ id: 1, secret_hash: hash }, { onConflict: 'id', ignoreDuplicates: true });
    if (claim.error) throw claim.error;
    const { data, error } = await db.from('contest_store_auth').select('secret_hash').eq('id', 1).single();
    if (error) throw error;
    savedHash = data.secret_hash;
  }
  return hash === savedHash;
}

Deno.serve(async (req) => {
  try {
    if (req.method !== 'POST') return Response.json({ code: 'NOT_FOUND' }, { status: 404 });
    if (!(await allowed(req.headers.get('x-store-secret') ?? ''))) return Response.json({ code: 'UNAUTHORIZED' }, { status: 401 });
    const { method, args } = await req.json();
    if (!METHODS.has(method) || !Array.isArray(args)) return Response.json({ code: 'BAD_REQUEST' }, { status: 400 });
    return Response.json({ data: (await store[method](...args)) ?? null });
  } catch (e) {
    if (e instanceof StoreError) return Response.json({ code: e.code }, { status: 409 });
    console.error(e);
    return Response.json({ code: 'ERROR' }, { status: 500 });
  }
});
