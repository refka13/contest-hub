// 대회에 같이 나갈 팀원 모집입니다.
// 큰 주제와 모집 공지는 모두에게, 팀 공지는 받은 팀원에게, 진짜 아이디어는 모집한 사람이 열어 준 팀원에게만 보냅니다.
// 신청 상태: waiting(확인 전) > accepted(팀원) > member(아이디어까지 열린 팀원)
import { randomInt } from 'node:crypto';
import { EMAIL } from './mail.js';

const CODE = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 10 }, () => CODE[randomInt(CODE.length)]).join('');

// 두 글이 얼마나 비슷한지 0~100으로 셉니다. 띄어쓰기와 기호는 빼고 두 글자씩 비교합니다.
export function similar(a, b) {
  const pairs = (s) => { const t = s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2)); };
  const [x, y] = [pairs(a), pairs(b)];
  if (!x.length || !y.length) return 0;
  const left = new Map();
  for (const p of y) left.set(p, (left.get(p) ?? 0) + 1);
  let same = 0;
  for (const p of x) if (left.get(p) > 0) { same++; left.set(p, left.get(p) - 1); }
  return Math.round((200 * same) / (x.length + y.length));
}

export function teamRoutes({ account, tell, app, admin, store, h, Bad, text, date, published, todayKST, writeLimit, codeLimit, UUID }) {
  const long = (v, label, min, max) => {
    const s = text(v, label, max, true);
    if (s.replace(/\s/g, '').length < min) throw new Bad(`'${label}' ${min}자 이상 필요`);
    return s;
  };
  const grade = (v) => { if (![1, 2, 3].includes(v)) throw new Bad('학년 선택 필요'); return v; };
  const studentNo = (v) => { const s = text(v, '학번', 10, true); if (!/^\d{4,10}$/.test(s)) throw new Bad('학번은 숫자만 가능 (예: 20315)'); return s; };
  const email = (v) => { const s = text(v, '메일 주소', 100); if (s && !EMAIL.test(s)) throw new Bad('메일 주소 확인 필요'); return s; };
  const accepted = (requests) => requests.filter((r) => ['accepted', 'member'].includes(r.status));
  // 모집 글을 본 브라우저 수. 저장하는 표 이름은 team_interests입니다.
  const views = async (id) => (await store.teamInterests([id]))[0]?.n ?? 0;
  const group = async (posts) => {
    const ids = posts.map((p) => p.id);
    const [all, seen] = ids.length ? await Promise.all([store.teamRequests(ids), store.teamInterests(ids)]) : [[], []];
    return posts.map((p) => [p, all.filter((r) => r.post_id === p.id), seen.find((l) => l.post_id === p.id)?.n ?? 0]);
  };
  const state = (p, requests) => (p.status === 'pending' ? '관리자 확인 중' : p.status === 'hidden' ? '숨김'
    : accepted(requests).length >= p.size ? '모집 완료' : p.closed || p.until < todayKST() ? '모집 마감' : '모집 중');
  // 여기 적은 것만 밖으로 나갑니다. 아이디어, 팀 공지, 이름, 학번, 메일 주소는 넣지 않습니다.
  const open = (p, requests, viewers) => ({
    id: p.id, contest_id: p.contest_id, topic: p.topic, notice: p.notice, quest: p.quest, grade: p.grade, grades: p.grades,
    owner_done: p.owner_done, viewers,
    size: p.size, until: p.until, joined: accepted(requests).length, state: state(p, requests),
  });
  const team = (req) => { if (!UUID.test(req.params.team)) throw new Bad('모집 글을 찾을 수 없음', 404); return req.params.team; };
  const publicPost = async (req) => {
    const p = await store.getTeamPost(team(req));
    if (p?.status !== 'published') throw new Bad('모집 글을 찾을 수 없음', 404);
    return [p, await published(p.contest_id), await store.teamRequests([p.id])];
  };

  // ===== 누구나 =====
  app.get('/api/teams', h(async (req, res) => {
    const posts = (await store.teamPosts({ status: 'published' })).filter((p) => !p.closed && p.until >= todayKST());
    res.json({ teams: (await group(posts)).map(([p, r, n]) => open(p, r, n)) });
  }));
  app.get('/api/teams/:team', h(async (req, res) => {
    const [p, c, requests] = await publicPost(req);
    res.json({ team: open(p, requests, await views(p.id)), contest: { id: c.id, title: c.title } });
  }));

  // 같은 브라우저는 한 번만 셉니다.
  app.post('/api/teams/:team/visit', h(async (req, res) => {
    const { visitor } = req.body ?? {};
    if (typeof visitor !== 'string' || !UUID.test(visitor)) throw new Bad('잘못된 요청');
    const [p] = await publicPost(req);
    await store.setTeamInterest(p.id, visitor.toLowerCase(), true);
    res.status(204).end();
  }));

  // ===== 모집 글 쓰기 =====
  app.post('/api/contests/:id/teams', writeLimit, h(async (req, res) => {
    const c = await published(req.params.id);
    if (c.kind === 'school' && !c.is_team) throw new Bad('혼자 참가하는 대회');
    const b = req.body ?? {};
    const until = date(b.until, '모집 마감일', true);
    if (until < todayKST()) throw new Bad('모집 마감일은 오늘부터 가능');
    if (until > c.ends_on) throw new Bad('모집 마감일은 대회 마감일까지 가능');
    const size = Number(b.size);
    if (!Number.isInteger(size) || size < 1 || size > 5) throw new Bad('구하는 인원은 1~5명 가능');
    if (b.agree !== true) throw new Bad('개인정보 이용 동의 필요');
    const grades = [1, 2, 3].filter((n) => Array.isArray(b.grades) && b.grades.includes(n));
    if (!grades.length) throw new Bad('모집하는 학년 선택 필요');
    const post = {
      grade: grade(b.grade), grades,
      contest_id: c.id, code: newCode(), until, size, student_no: studentNo(b.student_no), name: text(b.name, '이름', 20, true),
      topic: text(b.topic, '큰 주제', 60, true), notice: text(b.notice, '모집 공지', 1000, true),
      quest: long(b.quest, '입장 퀘스트', 5, 300),
      owner_done: text(b.owner_done, '미리 해둔 것', 200),
      idea: long(b.idea, '진짜 아이디어', 20, 2000), team_notice: text(b.team_notice, '팀 공지', 1000),
      email: email(b.email),
    };
    const mine = await store.teamPosts({ contest_id: c.id });
    if (mine.some((p) => p.student_no === post.student_no)) throw new Bad('이 대회에 이미 모집 글을 쓴 학번', 409);
    if ((await store.teamPosts({ status: 'pending' })).length >= 100) throw new Bad('확인 대기 중인 모집 글이 너무 많음. 나중에 다시 추가', 429);
    await store.insertTeamPost(post);
    res.status(201).json({ code: post.code, saved: await account.keep(req, post.code) });
  }));

  // ===== 신청하기 =====
  app.post('/api/teams/:team/join', writeLimit, h(async (req, res) => {
    const [p, , requests] = await publicPost(req);
    const now = state(p, requests);
    if (now !== '모집 중') throw new Bad(now);
    const b = req.body ?? {};
    if (b.notice_ok !== true) throw new Bad('모집 공지 확인 필요');
    if (b.agree !== true) throw new Bad('개인정보 이용 동의 필요');
    const request = {
      post_id: p.id, code: newCode(), grade: grade(b.grade), student_no: studentNo(b.student_no), name: text(b.name, '이름', 20, true),
      answer: long(b.answer, '입장 퀘스트', 10, 1000), comment: text(b.comment, '하고 싶은 한마디', 200),
    };
    if (!p.grades.includes(request.grade)) throw new Bad(`${p.grades.join('·')}학년만 모집`);
    if (request.student_no === p.student_no) throw new Bad('본인이 쓴 모집 글');
    try { await store.insertTeamRequest(request); } catch (e) {
      if (e.code === 'DUPLICATE') throw new Bad('이미 신청한 학번', 409);
      throw e;
    }
    tell(p);
    res.status(201).json({ code: request.code, saved: await account.keep(req, request.code) });
  }));

  // ===== 내 팀 (번호로 확인) =====
  async function byCode(req) {
    const found = await find(text(req.body?.code, '팀 번호', 20, true).toUpperCase());
    if (!found) throw new Bad('팀 번호를 찾을 수 없음. 다시 확인 필요', 404);
    return found;
  }
  async function find(code) {
    const post = await store.findTeamPost(code);
    if (post) return { post };
    const request = await store.findTeamRequest(code);
    return request && { request, post: await store.getTeamPost(request.post_id) };
  }
  async function owner(req) {
    const { post, request } = await byCode(req);
    if (request) throw new Bad('모집한 사람만 가능', 403);
    if (post.status !== 'published') throw new Bad('공개된 모집 글만 가능');
    return post;
  }
  async function view(req) {
    const { post, request } = await byCode(req);
    const requests = await store.teamRequests([post.id]);
    const base = { team: open(post, requests, await views(post.id)), contest: { id: post.contest_id, title: (await store.get(post.contest_id)).title } };
    if (!request) {
      return { ...base, me: 'owner', idea: post.idea, team_notice: post.team_notice, email: post.email ?? '', closed: post.closed, written_at: post.created_at,
        // 친한 사람만 골라 받지 않도록, 받기 전에는 이름과 학번을 보내지 않습니다.
        requests: requests.filter((r) => r.status !== 'rejected').map((r) => ({
          id: r.id, status: r.status, grade: r.grade, answer: r.answer, comment: r.comment ?? '',
          ...(r.status !== 'waiting' && { name: r.name, student_no: r.student_no, opened_at: r.opened_at }),
        })) };
    }
    const mine = { ...base, me: 'member', status: request.status };
    const { status } = request;
    if (!['accepted', 'member'].includes(status) || post.status !== 'published') return mine;
    const full = status === 'member';
    if (full && !request.opened_at) await store.updateTeamRequest(request.id, { opened_at: new Date().toISOString() });
    return { ...mine, team_notice: post.team_notice,
      ...(full && { idea: post.idea, written_at: post.created_at }), owner: { name: post.name, grade: post.grade },
      members: accepted(requests).map((r) => ({ name: r.name, grade: r.grade })) };
  }
  app.post('/api/team/view', codeLimit, h(async (req, res) => { res.set('Cache-Control', 'no-store').json(await view(req)); }));
  // 받기를 빠르게 두 번 눌러도 인원을 넘지 않도록 한 번에 하나씩 처리합니다.
  let turn = Promise.resolve();
  const inTurn = (work) => { const run = turn.then(work); turn = run.catch(() => {}); return run; };
  app.post('/api/team/decide', codeLimit, h((req, res) => inTurn(async () => {
    const post = await owner(req);
    const requests = await store.teamRequests([post.id]);
    const r = requests.find((x) => x.id === req.body.request);
    const next = req.body.status;
    const can = { waiting: ['accepted', 'rejected'], accepted: ['member', 'removed'], member: ['removed'] }[r?.status] ?? [];
    if (!can.includes(next)) throw new Bad('이미 처리한 신청. 새로 불러오기 필요', 409);
    if (next === 'accepted' && accepted(requests).length >= post.size) throw new Bad('구하는 인원이 다 참', 409);
    await store.updateTeamRequest(r.id, { status: next, ...(['accepted', 'rejected'].includes(next) && { decided_at: new Date().toISOString() }) });
    res.json(await view(req));
  })));
  app.post('/api/team/notice', codeLimit, h(async (req, res) => {
    const post = await owner(req);
    await store.updateTeamPost(post.id, { team_notice: text(req.body.team_notice, '팀 공지', 1000) });
    res.json(await view(req));
  }));
  app.post('/api/team/email', codeLimit, h(async (req, res) => {
    const post = await owner(req);
    await store.updateTeamPost(post.id, { email: email(req.body.email) });
    res.json(await view(req));
  }));
  app.post('/api/team/close', codeLimit, h(async (req, res) => {
    const post = await owner(req);
    await store.updateTeamPost(post.id, { closed: req.body.closed === true });
    res.json(await view(req));
  }));
  app.post('/api/team/leave', codeLimit, h(async (req, res) => {
    const { request } = await byCode(req);
    if (!['waiting', 'accepted', 'member'].includes(request?.status)) throw new Bad('취소할 신청 없음');
    // 아이디어를 본 뒤 나간 사람은 열어 본 기록이 남게 지우지 않습니다.
    if (request.status === 'waiting') await store.removeTeamRequest(request.id);
    else await store.updateTeamRequest(request.id, { status: 'left' });
    res.status(204).end();
  }));

  // ===== 구글 계정에 저장한 팀 =====
  app.get('/api/me/teams', h(async (req, res) => {
    const who = account.current(req);
    if (!who) throw new Bad('로그인 필요', 401);
    const codes = (await store.accountCodes(who)).slice(-30).reverse();
    const teams = await Promise.all(codes.map(async (code) => {
      const found = await find(code);
      if (!found) return null; // 삭제된 모집 글이나 취소한 신청
      const { post, request } = found;
      if (request) return { code, topic: post.topic, me: 'member', status: request.status };
      const requests = await store.teamRequests([post.id]);
      return { code, topic: post.topic, me: 'owner', state: state(post, requests), waiting: requests.filter((r) => r.status === 'waiting').length };
    }));
    res.set('Cache-Control', 'no-store').json({ teams: teams.filter(Boolean) });
  }));
  app.post('/api/me/teams', codeLimit, h(async (req, res) => {
    if (!account.current(req)) throw new Bad('로그인 필요', 401);
    await byCode(req);
    if (!await account.keep(req, req.body.code.trim().toUpperCase())) throw new Bad('저장 실패. 잠시 후 다시 시도', 502);
    res.status(204).end();
  }));

  // ===== 관리자 =====
  admin.get('/teams', h(async (req, res) => {
    const posts = await store.teamPosts({});
    const texts = posts.map((p) => `${p.topic} ${p.idea}`);
    res.json((await group(posts)).map(([{ code, email: _, ...p }, requests], i) => {
      // 같은 대회의 글 중 가장 비슷한 것을 알려 줍니다. 먼저 쓴 글이 어느 쪽인지도 같이 보냅니다.
      const twin = posts.map((o, j) => ({ o, n: i !== j && o.contest_id === p.contest_id ? similar(texts[i], texts[j]) : 0 })).sort((a, b) => b.n - a.n)[0];
      return { ...p, state: state(p, requests), joined: accepted(requests).length, requests: requests.map(({ code: _, ...r }) => r),
        twin: twin.n >= 50 ? { topic: twin.o.topic, percent: twin.n, first: twin.o.created_at < p.created_at } : null };
    }));
  }));
  admin.post('/teams/:team/status', h(async (req, res) => {
    const { status } = req.body ?? {};
    if (!['published', 'hidden'].includes(status)) throw new Bad('잘못된 요청');
    await store.updateTeamPost(team(req), { status });
    res.status(204).end();
  }));
  admin.delete('/teams/:team', h(async (req, res) => { await store.removeTeamPost(team(req)); res.status(204).end(); }));
}
