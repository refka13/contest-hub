import express from 'express';
import rateLimit from 'express-rate-limit';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { store } from './store.js';
import { fetchExternal, todayKST } from './importer.js';
import { teamRoutes } from './teams.js';
import { accountRoutes } from './account.js';

const { PORT = 3100, ADMIN_PASSWORD = '', AUTO_IMPORT, AUTO_PUBLISH, GOOGLE_CLIENT_ID = '', STORE_SECRET } = process.env;
const csp = (style = '', more = '') => `default-src 'self'; style-src 'self' https://fonts.googleapis.com${style}; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'${more}`;
// 구글 로그인 버튼은 구글 주소와 버튼 모양(인라인 스타일)이 필요해서, 버튼이 있는 페이지에서만 허락합니다.
const GSI = 'https://accounts.google.com/gsi/';
const GOOGLE_CSP = csp(` 'unsafe-inline' ${GSI}style`, `; script-src 'self' ${GSI}client; frame-src ${GSI}; connect-src 'self' ${GSI}`);
const GOOGLE_PAGE = /^\/((index|team|recruit|join|add|apply|my|manage)(\.html)?\/?)?$/i;
const app = express();
app.set('trust proxy', process.env.RENDER ? 1 : false);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': GOOGLE_CLIENT_ID && GOOGLE_PAGE.test(req.path) ? GOOGLE_CSP : csp(),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
});
// 양식 파일(3MB)과 포스터를 받는 주소만 큰 요청을 허락합니다. 파일은 글자로 바뀌며 3분의 1쯤 커집니다.
const [small, large] = [express.json({ limit: '100kb' }), express.json({ limit: '6500kb' })];
app.use((req, res, next) => (/^\/api\/contests\/?$|^\/api\/admin\/contests(\/[^/]+)?\/?$/.test(req.path) ? large : small)(req, res, next));

// 학교 와이파이는 전교생이 같은 IP로 보일 수 있어서 넉넉하게 잡습니다.
const limit = (windowMin, max, extra = {}) => rateLimit({
  windowMs: windowMin * 60_000, max, standardHeaders: true, legacyHeaders: false,
  message: { error: '요청이 너무 많음. 잠시 후 다시 시도' }, ...extra,
});
app.use('/api', limit(1, 1000));

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
app.param('id', (req, res, next, id) => (UUID.test(id) ? next() : next(new Bad('대회를 찾을 수 없음', 404))));

function text(v, label, max, required = false) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new Bad(`'${label}' 칸 입력 필요`);
  if (s.length > max) throw new Bad(`'${label}' 칸은 ${max}자까지 가능`);
  return s;
}
function date(v, label, required) {
  const s = text(v, label, 10, required);
  if (!s) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s) throw new Bad(`${label} 날짜 확인 필요`);
  return s;
}
function link(v, label) {
  const s = text(v, label, 500);
  if (s && !/^https?:\/\//i.test(s)) throw new Bad(`'${label}' 칸은 http:// 또는 https://로 시작해야 함`);
  return s;
}
// 신청서 질문입니다. 학번과 이름은 항상 받으므로 여기 없습니다.
function questionList(v) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.filter((q) => q?.type !== 'part').length > 20) throw new Bad('질문은 20개까지 가능');
  const ids = new Set();
  let parts = [];
  return v.map((q, i) => {
    const id = String(q?.id ?? '');
    if (!/^[a-z0-9]{1,20}$/.test(id) || ids.has(id) || !['short', 'long', 'choice', 'multi', 'part', 'notice'].includes(q.type) || (q.type === 'part' && i)) throw new Bad('잘못된 질문');
    ids.add(id);
    const notice = q.type === 'notice'; // 글만 보여 주고 답은 받지 않습니다.
    const label = notice ? text(q.label, '공지사항', 1000, true) : text(q.label, '질문', 200, true);
    let options = [];
    if (['choice', 'multi', 'part'].includes(q.type)) {
      const kind = q.type === 'part' ? '부문' : '선택지';
      options = (Array.isArray(q.options) ? q.options : []).map((o) => text(o, kind === '부문' ? '부문 이름' : kind, 100, true));
      if (options.length < 2 || options.length > 20) throw new Bad(kind === '부문' ? '부문은 2~20개 필요' : `'${label}' 선택지는 2~20개 필요`);
      if (new Set(options).size !== options.length) throw new Bad(kind === '부문' ? '부문 이름 중복' : `'${label}' 선택지 중복`);
    }
    if (q.type === 'part') { parts = options; return { id, type: 'part', label: '부문', required: true, options }; }
    const part = text(q.part, '보여줄 부문', 100);
    if (part && !parts.includes(part)) throw new Bad(`'${label.slice(0, 30)}' 질문의 부문 확인 필요`);
    return { id, type: q.type, label, required: !notice && q.required === true, options, part };
  });
}
// 질문이 나중에 바뀌어도 알아볼 수 있게 답변에 질문 글을 함께 저장합니다.
function answerList(questions, given) {
  const split = questions?.find((q) => q.type === 'part');
  const picked = split && given && Object.hasOwn(given, split.id) ? given[split.id] : '';
  if (split && !split.options.includes(picked)) throw new Bad('부문 선택 필요');
  return (questions ?? []).filter((q) => q.type !== 'notice' && (!q.part || q.part === picked)).map((q) => {
    const raw = given && Object.hasOwn(given, q.id) ? given[q.id] : '';
    let value;
    if (q.type === 'multi') {
      const picked = Array.isArray(raw) ? raw : [];
      if (!picked.every((x) => q.options.includes(x))) throw new Bad(`'${q.label}' 답변 확인 필요`);
      value = q.options.filter((o) => picked.includes(o)).join(', ');
    } else {
      value = text(raw, q.label, q.type === 'long' ? 1000 : 200);
      if (q.type === 'choice' && value && !q.options.includes(value)) throw new Bad(`'${q.label}' 답변 확인 필요`);
    }
    if (q.required && !value) throw new Bad(`'${q.label}' 답변 필요`);
    return { id: q.id, label: q.label, value };
  });
}
function schoolContest(b) {
  const starts_on = date(b.starts_on, '신청 시작일', false);
  const ends_on = date(b.ends_on, '신청 마감일', true);
  if (starts_on && starts_on > ends_on) throw new Bad('신청 시작일이 마감일보다 늦음');
  const capacity = b.capacity === '' || b.capacity == null ? null : Number(b.capacity);
  if (capacity !== null && !(Number.isInteger(capacity) && capacity > 0 && capacity <= 10000)) throw new Bad('정원은 1 이상의 숫자만 가능');
  return {
    kind: 'school', starts_on, ends_on, capacity,
    status: ['hidden', 'pending'].includes(b.status) ? b.status : 'published',
    is_team: b.is_team === true,
    title: text(b.title, '대회 이름', 100, true),
    category: text(b.category, '분야', 30, true),
    host: text(b.host, '담당자·담당 부서', 60),
    event_info: text(b.event_info, '대회 날짜', 200),
    award: text(b.award, '상', 300),
    summary: text(b.summary, '대회 소개', 2000),
    submit_items: text(b.submit_items, '제출할 것', 500),
    contact: text(b.contact, '문의', 100),
    questions: questionList(b.questions),
    form_url: link(b.form_url, '드라이브 주소'),
  };
}

// 결과에 있는 이름은 결과 페이지에서만 보여 주고, 대회 정보에는 결과가 있는지만 넣습니다.
const hasResults = (c) => Boolean(c.winners || c.selected);
const safe = ({ manage_hash, ...c }) => c;

const FILE_MAX = 3 * 1024 * 1024;
function formFile(f) {
  if (!f) return null;
  const name = text(f.name, '파일 이름', 200, true).replace(/[\\/\u0000-\u001f\u007f]/g, '_');
  if (!/\.(hwpx?|docx?|pdf|xlsx?|pptx?|jpe?g|png)$/i.test(name)) throw new Bad('한글, 워드, PDF, 엑셀, PPT, 사진 파일만 가능');
  const bytes = Buffer.from(typeof f.data === 'string' ? f.data : '', 'base64');
  if (!bytes.length) throw new Bad('빈 파일은 불가');
  if (bytes.length > FILE_MAX) throw new Bad('파일은 3MB까지 가능');
  return { name, data: bytes.toString('base64') };
}
// 포스터는 브라우저가 JPEG으로 줄여서 보냅니다. 진짜 JPEG인지 앞부분을 보고 확인합니다.
function posterFile(data) {
  if (!data) return null;
  const bytes = Buffer.from(typeof data === 'string' ? data : '', 'base64');
  if (bytes.length > 1.5 * 1024 * 1024) throw new Bad('포스터 크기 초과. 더 작은 사진 필요');
  if (bytes.length < 100 || bytes.readUIntBE(0, 3) !== 0xffd8ff) throw new Bad('포스터는 사진 파일만 가능');
  return { name: '포스터.jpg', data: bytes.toString('base64') };
}
const version = (file) => createHash('sha256').update(file.data).digest('hex').slice(0, 12);
// 파일 저장에 실패하면 파일 없는 대회가 남지 않게 되돌립니다.
async function insertContest(body, req) {
  const [data, file, poster] = [schoolContest(body), formFile(body.file), posterFile(body.poster)];
  const row = await store.insert({ ...data, form_file: file?.name ?? '', poster: poster ? version(poster) : '' });
  try {
    if (account.current(req)) await account.keep(req, `contest:${row.id}`);
    if (file) await store.saveFile(row.id, 'form', file);
    if (poster) await store.saveFile(row.id, 'poster', poster);
  } catch (e) { await store.remove(row.id); throw e; }
  return safe(row);
}

// ===== 학생 =====
app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

const publicView = ({ linkers, fetched_at, source_id, created_at, winners, selected, ...c }) => ({ ...safe(c), has_results: hasResults({ winners, selected }) });
app.get('/api/contests', h(async (req, res) => {
  const rows = await store.list({ status: 'published', endsFrom: todayKST() });
  res.json({ today: todayKST(), contests: rows.map(publicView) });
}));

async function published(id) {
  const c = await store.get(id);
  if (!c || c.status !== 'published') throw new Bad('대회를 찾을 수 없음', 404);
  return c;
}
app.get('/api/contests/:id', h(async (req, res) => {
  res.json({ today: todayKST(), contest: publicView(await published(req.params.id)), can_manage: await account.owns(req, `contest:${req.params.id}`) });
}));

app.get('/api/contests/:id/file', h(async (req, res) => {
  const c = await published(req.params.id);
  const file = c.form_file ? await store.getFile(c.id, 'form') : null;
  if (!file) throw new Bad('양식 파일 없음', 404);
  // 브라우저에서 바로 열지 않고 항상 내려받게 합니다.
  res.attachment(file.name).type('application/octet-stream').send(Buffer.from(file.data, 'base64'));
}));

app.get('/api/contests/:id/poster', h(async (req, res) => {
  const c = await published(req.params.id);
  const file = c.poster ? await store.getFile(c.id, 'poster') : null;
  if (!file) throw new Bad('포스터 없음', 404);
  res.set('Cache-Control', 'public, max-age=86400').type('image/jpeg').send(Buffer.from(file.data, 'base64'));
}));

app.post('/api/contests/:id/visit', h(async (req, res) => {
  const { visitor, action } = req.body ?? {};
  if (!UUID.test(visitor) || !['view', 'link'].includes(action)) throw new Bad('잘못된 요청');
  await published(req.params.id);
  await store.addVisit(req.params.id, visitor.toLowerCase(), action);
  res.status(204).end();
}));

const writeLimit = limit(1, 100);
// 학생이 추가한 교내대회는 관리자가 공개하기 전까지 보이지 않습니다.
app.post('/api/contests', limit(60, 60), h(async (req, res) => {
  account.need(req);
  const waiting = (await store.list({ status: 'pending' })).filter((c) => c.kind === 'school');
  if (waiting.length >= 100) throw new Bad('확인 대기 중인 대회가 너무 많음. 나중에 다시 추가', 429);
  if ((req.body?.file || req.body?.poster) && waiting.filter((c) => c.form_file || c.poster).length >= 20) throw new Bad('확인 대기 중인 파일이 너무 많음. 파일과 포스터 없이 추가 가능', 429);
  await insertContest({ ...req.body, status: 'pending' }, req);
  res.status(201).json({ ok: true });
}));

const CODE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
app.post('/api/contests/:id/apply', writeLimit, h(async (req, res) => {
  account.need(req);
  const c = await published(req.params.id);
  const today = todayKST();
  if (c.kind !== 'school') throw new Bad('교외대회는 공식 페이지에서 신청');
  if (c.starts_on && today < c.starts_on) throw new Bad('신청 기간 아님');
  if (today > c.ends_on) throw new Bad('신청 마감');
  const b = req.body ?? {};
  const student_no = text(b.student_no, '학번', 10, true);
  if (!/^\d{4,10}$/.test(student_no)) throw new Bad('학번은 숫자만 가능 (예: 20315)');
  if (b.agree !== true) throw new Bad('개인정보 이용 동의 필요');
  const code = Array.from({ length: 10 }, () => CODE[randomInt(CODE.length)]).join('');
  const application = {
    contest_id: c.id, student_no, code,
    name: text(b.name, '이름', 20, true),
    members: c.is_team ? text(b.members, '팀원', 200, true) : '',
    message: text(b.message, '하고 싶은 말', 500),
    answers: answerList(c.questions, b.answers),
  };
  await account.keep(req, code);
  try {
    await store.apply(application);
  } catch (e) {
    if (e.code === 'DUPLICATE') throw new Bad('이미 신청한 학번', 409);
    if (e.code === 'FULL') throw new Bad('정원 마감', 409);
    throw e;
  }
  res.status(201).json({ ok: true });
}));

const codeLimit = limit(15, 100, { skipSuccessfulRequests: true });
// ===== 내 신청과 내가 올린 대회 =====
const private_ = (res) => res.set('Cache-Control', 'no-store');
app.get('/api/me/activity', h(async (req, res) => {
  const codes = (await account.codes(req)).slice(0, 100);
  const today = todayKST();
  const [applications, contests] = await Promise.all([
    Promise.all(codes.filter((x) => !x.startsWith('contest:')).map(async (code) => {
      const a = await store.findApplication(code);
      if (!a) return null; // 취소한 신청이거나 팀 번호
      const c = await store.get(a.contest_id);
      return { code, contest_id: c.id, title: c.title, name: a.name, ends_on: c.ends_on, open: c.status === 'published', can_cancel: today <= c.ends_on };
    })),
    Promise.all(codes.filter((x) => x.startsWith('contest:')).map(async (x) => {
      const c = await store.get(x.slice(8));
      return c && { id: c.id, title: c.title, status: c.status, applicants: c.applicants };
    })),
  ]);
  private_(res).json({ applications: applications.filter(Boolean), contests: contests.filter(Boolean) });
}));
app.post('/api/applications/cancel', codeLimit, h(async (req, res) => {
  account.need(req);
  const code = text(req.body?.code, '신청', 20, true);
  const a = await account.owns(req, code) ? await store.findApplication(code) : null;
  if (!a) throw new Bad('신청을 찾을 수 없음', 404);
  const c = await store.get(a.contest_id);
  if (todayKST() > c.ends_on) throw new Bad('마감 후 취소 불가. 담당 선생님께 문의');
  await store.cancel(a.code);
  res.status(204).end();
}));

// ===== 교내대회 결과 =====
// 수상자와 선정된 사람은 누구나 볼 수 있어서 학번은 받지 않습니다.
function resultData(b) {
  const names = (v, label) => {
    const s = text(v, label, 2000);
    if (/(?<!\d)\d{5}(?!\d|원)/.test(s)) throw new Bad(`'${label}' 칸에 학번은 쓰지 않기. 모두에게 공개됨`);
    return s;
  };
  const data = { winners: names(b?.winners, '수상 내역'), selected: names(b?.selected, '선정된 사람') };
  if (hasResults(data) && b?.agree !== true) throw new Bad('이름 공개 확인 필요');
  return data;
}
app.get('/api/results', h(async (req, res) => {
  const rows = (await store.list({ status: 'published' })).filter((c) => c.kind === 'school' && hasResults(c)).reverse();
  res.set('X-Robots-Tag', 'noindex').json({ results: rows.map((c) => ({ id: c.id, title: c.title, host: c.host, ends_on: c.ends_on, winners: c.winners ?? '', selected: c.selected ?? '' })) });
}));

// ===== 대회 담당자 (대회를 올린 구글 계정) =====
// 신청 번호는 신청한 사람의 계정에만 쓰는 값이라 보내지 않습니다.
const applicants = async (id) => (await store.applications(id)).map(({ code, ...a }) => a);
async function managed(req) {
  account.need(req);
  if (!await account.owns(req, `contest:${req.params.id}`)) throw new Bad('대회를 올린 구글 계정만 가능', 403);
  const c = await store.get(req.params.id);
  if (!c) throw new Bad('대회를 찾을 수 없음', 404);
  return c;
}
app.get('/api/contests/:id/manage', h(async (req, res) => {
  const c = await managed(req);
  private_(res).json({ contest: safe(c), applications: await applicants(c.id) });
}));
app.put('/api/contests/:id/results', writeLimit, h(async (req, res) => {
  const c = await managed(req);
  await store.update(c.id, resultData(req.body));
  res.status(204).end();
}));

// ===== 관리자 =====
const sha = (s) => createHash('sha256').update(s).digest();
const admin = express.Router();
admin.use(limit(15, 20, { skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401 }));
admin.use((req, res, next) => {
  if (ADMIN_PASSWORD.length < 8) return next(new Bad('서버에 관리자 비밀번호 설정 안 됨', 503));
  const given = (req.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!timingSafeEqual(sha(given), sha(ADMIN_PASSWORD))) return next(new Bad('비밀번호 불일치', 401));
  next();
});
admin.param('id', (req, res, next, id) => (UUID.test(id) ? next() : next(new Bad('대회를 찾을 수 없음', 404))));

admin.get('/contests', h(async (req, res) => res.json({ today: todayKST(), storage: store.name, contests: (await store.list()).map(safe) })));
admin.post('/contests', h(async (req, res) => res.status(201).json(await insertContest(req.body ?? {}, req))));
admin.put('/contests/:id', h(async (req, res) => {
  const c = await store.get(req.params.id);
  if (!c) throw new Bad('대회를 찾을 수 없음', 404);
  if (c.kind !== 'school') throw new Bad('교외대회는 공개 여부만 변경 가능');
  const b = req.body ?? {};
  const [data, file, poster] = [schoolContest(b), formFile(b.file), posterFile(b.poster)];
  if (file) await store.saveFile(c.id, 'form', file);
  if (poster) await store.saveFile(c.id, 'poster', poster);
  await store.update(c.id, {
    ...data,
    form_file: file?.name ?? (b.remove_file === true ? '' : c.form_file ?? ''),
    poster: poster ? version(poster) : b.remove_poster === true ? '' : c.poster ?? '',
  });
  if (!file && b.remove_file === true) await store.removeFile(c.id, 'form');
  if (!poster && b.remove_poster === true) await store.removeFile(c.id, 'poster');
  res.status(204).end();
}));
admin.put('/contests/:id/results', h(async (req, res) => {
  const c = await store.get(req.params.id);
  if (c?.kind !== 'school') throw new Bad('교내대회만 가능', 404);
  await store.update(c.id, resultData(req.body));
  res.status(204).end();
}));
admin.get('/contests/:id/file/:slot(form|poster)', h(async (req, res) => {
  const file = await store.getFile(req.params.id, req.params.slot);
  if (!file) throw new Bad('파일 없음', 404);
  res.json(file);
}));
admin.post('/status', h(async (req, res) => {
  const { ids, status } = req.body ?? {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((i) => UUID.test(i)) || !['published', 'hidden'].includes(status)) throw new Bad('잘못된 요청');
  await store.setStatus(ids, status);
  res.status(204).end();
}));
admin.delete('/contests/:id', h(async (req, res) => {
  const c = await store.get(req.params.id);
  // 교외대회는 지워도 다시 가져와지므로 숨기기를 씁니다.
  if (c?.kind !== 'school') throw new Bad('교내대회만 삭제 가능');
  await store.remove(c.id);
  res.status(204).end();
}));
admin.get('/contests/:id/applications', h(async (req, res) => {
  res.json(await applicants(req.params.id));
}));

let importing = null;
function runImport() {
  importing ??= (async () => {
    const known = new Map((await store.list()).filter((c) => c.source_id).map((c) => [c.source_id, c]));
    const rows = await fetchExternal(known);
    await store.upsertExternal(rows);
    if (AUTO_PUBLISH === 'true') {
      // 관리자가 숨긴 대회는 pending이 아니므로 다시 공개되지 않습니다.
      const ids = (await store.list({ status: 'pending' })).filter((c) => c.kind === 'external').map((c) => c.id);
      if (ids.length) await store.setStatus(ids, 'published');
    }
    return rows.length;
  })().finally(() => { importing = null; });
  return importing;
}
admin.post('/import', h(async (req, res) => {
  try {
    res.json({ count: await runImport() });
  } catch (e) {
    console.error('가져오기 실패:', e.message);
    throw new Bad('교외대회 가져오기 실패. 잠시 후 다시 시도', 502);
  }
}));
const account = accountRoutes({ app, store, h, Bad, codeLimit, clientId: GOOGLE_CLIENT_ID, secret: STORE_SECRET, secure: Boolean(process.env.RENDER) });
teamRoutes({ account, app, admin, store, h, Bad, text, date, published, todayKST, writeLimit, codeLimit, UUID });
app.use('/api/admin', admin);
app.use('/api', (req, res, next) => next(new Bad('없는 주소', 404)));

app.use(express.static(fileURLToPath(new URL('./public', import.meta.url)), { extensions: ['html'] }));

app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') err = new Bad('파일은 3MB까지 가능', 413);
  const status = err.status ?? 500;
  if (status >= 500 && !(err instanceof Bad)) console.error(err);
  res.status(status).json({ error: err instanceof Bad ? err.message : '오류 발생. 잠시 후 다시 시도' });
});

async function autoImport() {
  try {
    const last = (await store.list()).reduce((m, c) => (c.fetched_at && c.fetched_at > m ? c.fetched_at : m), '');
    if (last && Date.now() - Date.parse(last) < 24 * 3600_000) return;
    console.log(`교외대회 ${await runImport()}개 가져옴`);
  } catch (e) { console.error('자동 가져오기 실패:', e.message); }
}

app.listen(PORT, () => {
  console.log(`http://localhost:${PORT} (저장: ${store.name})`);
  if (AUTO_IMPORT === 'true') { autoImport(); setInterval(autoImport, 3600_000); }
});
