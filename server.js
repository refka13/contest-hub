import express from 'express';
import rateLimit from 'express-rate-limit';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { store } from './store.js';
import { fetchExternal, todayKST } from './importer.js';

const { PORT = 3100, ADMIN_PASSWORD = '', AUTO_IMPORT, AUTO_PUBLISH } = process.env;
const app = express();
app.set('trust proxy', process.env.RENDER ? 1 : false);
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
});
// 양식 파일(3MB)을 받는 주소만 큰 요청을 허락합니다. 파일은 글자로 바뀌며 3분의 1쯤 커집니다.
const [small, large] = [express.json({ limit: '50kb' }), express.json({ limit: '4500kb' })];
app.use((req, res, next) => (/^\/api\/contests\/?$|^\/api\/admin\/contests(\/[^/]+)?\/?$/.test(req.path) ? large : small)(req, res, next));

// 학교 와이파이는 전교생이 같은 IP로 보일 수 있어서 넉넉하게 잡습니다.
const limit = (windowMin, max, extra = {}) => rateLimit({
  windowMs: windowMin * 60_000, max, standardHeaders: true, legacyHeaders: false,
  message: { error: '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.' }, ...extra,
});
app.use('/api', limit(1, 1000));

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
class Bad extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
app.param('id', (req, res, next, id) => (UUID.test(id) ? next() : next(new Bad('대회를 찾을 수 없어요.', 404))));

function text(v, label, max, required = false) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new Bad(`'${label}' 칸을 채워 주세요.`);
  if (s.length > max) throw new Bad(`'${label}' 칸은 ${max}자까지 쓸 수 있어요.`);
  return s;
}
function date(v, label, required) {
  const s = text(v, label, 10, required);
  if (!s) return null;
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(s) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== s) throw new Bad(`${label} 날짜를 확인해 주세요.`);
  return s;
}
function link(v, label) {
  const s = text(v, label, 500);
  if (s && !/^https?:\/\//i.test(s)) throw new Bad(`'${label}' 칸은 http:// 또는 https://로 시작해야 해요.`);
  return s;
}
function schoolContest(b) {
  const starts_on = date(b.starts_on, '신청 시작일', false);
  const ends_on = date(b.ends_on, '신청 마감일', true);
  if (starts_on && starts_on > ends_on) throw new Bad('신청 시작일이 마감일보다 늦어요.');
  const capacity = b.capacity === '' || b.capacity == null ? null : Number(b.capacity);
  if (capacity !== null && !(Number.isInteger(capacity) && capacity > 0 && capacity <= 10000)) throw new Bad('정원은 1 이상의 숫자로 적어 주세요.');
  return {
    kind: 'school', starts_on, ends_on, capacity,
    status: ['hidden', 'pending'].includes(b.status) ? b.status : 'published',
    is_team: b.is_team === true,
    title: text(b.title, '대회 이름', 100, true),
    category: text(b.category, '과목', 30, true),
    host: text(b.host, '담당자·담당 부서', 60),
    event_info: text(b.event_info, '대회 날짜', 200),
    award: text(b.award, '상', 300),
    summary: text(b.summary, '대회 소개', 2000),
    submit_items: text(b.submit_items, '제출할 것', 500),
    contact: text(b.contact, '문의', 100),
    form_url: link(b.form_url, '드라이브 주소'),
  };
}

const FILE_MAX = 3 * 1024 * 1024;
function formFile(f) {
  if (!f) return null;
  const name = text(f.name, '파일 이름', 200, true).replace(/[\\/\u0000-\u001f\u007f]/g, '_');
  if (!/\.(hwpx?|docx?|pdf|xlsx?|pptx?|jpe?g|png)$/i.test(name)) throw new Bad('한글, 워드, PDF, 엑셀, PPT, 사진 파일만 올릴 수 있어요.');
  const bytes = Buffer.from(typeof f.data === 'string' ? f.data : '', 'base64');
  if (!bytes.length) throw new Bad('빈 파일은 올릴 수 없어요.');
  if (bytes.length > FILE_MAX) throw new Bad('파일은 3MB까지 올릴 수 있어요.');
  return { name, data: bytes.toString('base64') };
}
// 파일 저장에 실패하면 파일 없는 대회가 남지 않게 되돌립니다.
async function insertContest(body) {
  const [data, file] = [schoolContest(body), formFile(body.file)];
  const row = await store.insert({ ...data, form_file: file?.name ?? '' });
  if (file) {
    try { await store.saveFile(row.id, file); } catch (e) { await store.remove(row.id); throw e; }
  }
  return row;
}

// ===== 학생 =====
app.get('/healthz', (req, res) => res.json({ status: 'ok' }));

const publicView = ({ linkers, fetched_at, source_id, created_at, ...c }) => c;
app.get('/api/contests', h(async (req, res) => {
  const rows = await store.list({ status: 'published', endsFrom: todayKST() });
  res.json({ today: todayKST(), contests: rows.map(publicView) });
}));

async function published(id) {
  const c = await store.get(id);
  if (!c || c.status !== 'published') throw new Bad('대회를 찾을 수 없어요.', 404);
  return c;
}
app.get('/api/contests/:id', h(async (req, res) => {
  res.json({ today: todayKST(), contest: publicView(await published(req.params.id)) });
}));

app.get('/api/contests/:id/file', h(async (req, res) => {
  const c = await published(req.params.id);
  const file = c.form_file ? await store.getFile(c.id) : null;
  if (!file) throw new Bad('양식 파일이 없어요.', 404);
  // 브라우저에서 바로 열지 않고 항상 내려받게 합니다.
  res.attachment(file.name).type('application/octet-stream').send(Buffer.from(file.data, 'base64'));
}));

app.post('/api/contests/:id/visit', h(async (req, res) => {
  const { visitor, action } = req.body ?? {};
  if (!UUID.test(visitor) || !['view', 'link'].includes(action)) throw new Bad('잘못된 요청이에요.');
  await published(req.params.id);
  await store.addVisit(req.params.id, visitor.toLowerCase(), action);
  res.status(204).end();
}));

const writeLimit = limit(1, 100);
// 학생이 추가한 교내대회는 관리자가 공개하기 전까지 보이지 않습니다.
app.post('/api/contests', limit(60, 60), h(async (req, res) => {
  const waiting = (await store.list({ status: 'pending' })).filter((c) => c.kind === 'school');
  if (waiting.length >= 100) throw new Bad('확인을 기다리는 대회가 너무 많아요. 나중에 다시 추가해 주세요.', 429);
  if (req.body?.file && waiting.filter((c) => c.form_file).length >= 20) throw new Bad('확인을 기다리는 파일이 너무 많아요. 파일 대신 드라이브 주소를 넣어 주세요.', 429);
  await insertContest({ ...req.body, status: 'pending' });
  res.status(201).json({ ok: true });
}));

const CODE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
app.post('/api/contests/:id/apply', writeLimit, h(async (req, res) => {
  const c = await published(req.params.id);
  const today = todayKST();
  if (c.kind !== 'school') throw new Bad('교외대회는 공식 페이지에서 신청해 주세요.');
  if (c.starts_on && today < c.starts_on) throw new Bad('아직 신청 기간이 아니에요.');
  if (today > c.ends_on) throw new Bad('신청이 마감됐어요.');
  const b = req.body ?? {};
  const student_no = text(b.student_no, '학번', 10, true);
  if (!/^\d{4,10}$/.test(student_no)) throw new Bad('학번은 숫자로만 적어 주세요. (예: 20315)');
  if (b.agree !== true) throw new Bad('개인정보 이용에 동의해야 신청할 수 있어요.');
  const code = Array.from({ length: 10 }, () => CODE[randomInt(CODE.length)]).join('');
  try {
    await store.apply({
      contest_id: c.id, student_no, code,
      name: text(b.name, '이름', 20, true),
      members: c.is_team ? text(b.members, '팀원', 200, true) : '',
      message: text(b.message, '하고 싶은 말', 500),
    });
  } catch (e) {
    if (e.code === 'DUPLICATE') throw new Bad('이 학번으로 이미 신청했어요.', 409);
    if (e.code === 'FULL') throw new Bad('정원이 다 찼어요.', 409);
    throw e;
  }
  res.status(201).json({ code });
}));

const codeLimit = limit(15, 100, { skipSuccessfulRequests: true });
async function byCode(req) {
  const code = text(req.body?.code, '신청 번호', 20, true).toUpperCase();
  const a = await store.findApplication(code);
  if (!a) throw new Bad('신청 번호를 찾을 수 없어요. 다시 확인해 주세요.', 404);
  return a;
}
app.post('/api/applications/lookup', codeLimit, h(async (req, res) => {
  const a = await byCode(req);
  const c = await store.get(a.contest_id);
  res.json({ title: c.title, ends_on: c.ends_on, name: a.name, can_cancel: todayKST() <= c.ends_on });
}));
app.post('/api/applications/cancel', codeLimit, h(async (req, res) => {
  const a = await byCode(req);
  const c = await store.get(a.contest_id);
  if (todayKST() > c.ends_on) throw new Bad('마감된 뒤에는 취소할 수 없어요. 담당 선생님께 말씀해 주세요.');
  await store.cancel(a.code);
  res.status(204).end();
}));

// ===== 관리자 =====
const sha = (s) => createHash('sha256').update(s).digest();
const admin = express.Router();
admin.use(limit(15, 20, { skipSuccessfulRequests: true, requestWasSuccessful: (req, res) => res.statusCode !== 401 }));
admin.use((req, res, next) => {
  if (ADMIN_PASSWORD.length < 8) return next(new Bad('서버에 관리자 비밀번호가 설정되지 않았어요.', 503));
  const given = (req.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!timingSafeEqual(sha(given), sha(ADMIN_PASSWORD))) return next(new Bad('비밀번호가 맞지 않아요.', 401));
  next();
});
admin.param('id', (req, res, next, id) => (UUID.test(id) ? next() : next(new Bad('대회를 찾을 수 없어요.', 404))));

admin.get('/contests', h(async (req, res) => res.json({ today: todayKST(), storage: store.name, contests: await store.list() })));
admin.post('/contests', h(async (req, res) => res.status(201).json(await insertContest(req.body ?? {}))));
admin.put('/contests/:id', h(async (req, res) => {
  const c = await store.get(req.params.id);
  if (!c) throw new Bad('대회를 찾을 수 없어요.', 404);
  if (c.kind !== 'school') throw new Bad('교외대회는 공개 여부만 바꿀 수 있어요.');
  const b = req.body ?? {};
  const [data, file] = [schoolContest(b), formFile(b.file)];
  if (file) await store.saveFile(c.id, file);
  await store.update(c.id, { ...data, form_file: file?.name ?? (b.remove_file === true ? '' : c.form_file ?? '') });
  if (!file && b.remove_file === true) await store.removeFile(c.id);
  res.status(204).end();
}));
admin.get('/contests/:id/file', h(async (req, res) => {
  const file = await store.getFile(req.params.id);
  if (!file) throw new Bad('양식 파일이 없어요.', 404);
  res.json(file);
}));
admin.post('/status', h(async (req, res) => {
  const { ids, status } = req.body ?? {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((i) => UUID.test(i)) || !['published', 'hidden'].includes(status)) throw new Bad('잘못된 요청이에요.');
  await store.setStatus(ids, status);
  res.status(204).end();
}));
admin.delete('/contests/:id', h(async (req, res) => {
  const c = await store.get(req.params.id);
  // 교외대회는 지워도 다시 가져와지므로 숨기기를 씁니다.
  if (c?.kind !== 'school') throw new Bad('교내대회만 삭제할 수 있어요.');
  await store.remove(c.id);
  res.status(204).end();
}));
admin.get('/contests/:id/applications', h(async (req, res) => {
  const rows = await store.applications(req.params.id);
  res.json(rows.map(({ code, ...a }) => a));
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
    throw new Bad('교외대회를 가져오지 못했어요. 잠시 후 다시 해 보세요.', 502);
  }
}));
app.use('/api/admin', admin);
app.use('/api', (req, res, next) => next(new Bad('없는 주소예요.', 404)));

app.use(express.static(fileURLToPath(new URL('./public', import.meta.url)), { extensions: ['html'] }));

app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') err = new Bad('파일은 3MB까지 올릴 수 있어요.', 413);
  const status = err.status ?? 500;
  if (status >= 500 && !(err instanceof Bad)) console.error(err);
  res.status(status).json({ error: err instanceof Bad ? err.message : '문제가 생겼어요. 잠시 후 다시 시도해 주세요.' });
});

async function autoImport() {
  try {
    const last = (await store.list()).reduce((m, c) => (c.fetched_at && c.fetched_at > m ? c.fetched_at : m), '');
    if (last && Date.now() - Date.parse(last) < 24 * 3600_000) return;
    console.log(`교외대회 ${await runImport()}개를 가져왔어요.`);
  } catch (e) { console.error('자동 가져오기 실패:', e.message); }
}

app.listen(PORT, () => {
  console.log(`http://localhost:${PORT} (저장: ${store.name})`);
  if (AUTO_IMPORT === 'true') { autoImport(); setInterval(autoImport, 3600_000); }
});
