import { api, backLink, el } from './common.js';
import { loginBox, me } from './account.js';
import { REQUEST_STATUS, facts, linked, teamFacts } from './teams.js';

document.querySelector('main').prepend(backLink());
const form = document.getElementById('lookup');
const result = document.getElementById('result');
const time = (t) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const button = (label, onclick, cls) => el('button', { type: 'button', onclick, class: cls }, label);
const secret = (title, text, note) => el('section', { class: 'form-card' }, el('h3', {}, title), el('p', { class: 'pre' }, text), note && el('p', { class: 'muted note' }, note));
let code = '';
let mine = null; // 로그인했을 때 내 계정에 저장된 팀 번호

// 번호는 이 화면에만 두고 저장하지 않습니다.
async function send(path, body = {}, question) {
  if (question && !confirm(question)) return;
  const msg = result.querySelector('.error');
  if (msg) msg.textContent = '';
  try {
    const data = await api(`/team/${path}`, { method: 'POST', body: { code, ...body } });
    if (data) show(data); else { form.hidden = false; form.reset(); result.replaceChildren(el('p', { class: 'notice' }, '취소 완료')); showAccount(); }
  } catch (e) { if (msg) msg.textContent = e.message; else result.replaceChildren(el('p', { class: 'error' }, e.message)); }
}

function request(r, i, full, noNotice) {
  return el('li', { class: 'form-card request' },
    el('h3', {}, r.name ? `${r.name} (${r.student_no})` : `신청 ${i + 1}`, el('small', {}, REQUEST_STATUS[r.status])),
    facts([['학년', `${r.grade}학년`], ['입장 퀘스트', linked(r.answer)], ['하고 싶은 한마디', r.comment && linked(r.comment)], ['아이디어 열어봄', r.status === 'member' && (r.opened_at ? time(r.opened_at) : '아직 안 봄')]]),
    r.status === 'waiting' && el('div', { class: 'actions' },
      !full && button('받기', () => send('decide', { request: r.id, status: 'accepted' }, noNotice ? '팀 공지가 비어 있어서 팀원이 연락할 방법 없음. 오픈채팅 링크를 팀 공지에 먼저 쓰는 것 추천. 그래도 받기?' : '받기? 팀 공지가 이 사람에게 보임. 진짜 아이디어는 아직 안 보임'), 'primary'),
      button('거절', () => send('decide', { request: r.id, status: 'rejected' }, '거절? 되돌리기 불가'))),
    ['accepted', 'member'].includes(r.status) && el('div', { class: 'actions' },
      r.status === 'accepted' && button('아이디어 열기', () => send('decide', { request: r.id, status: 'member' }, '아이디어 열기? 진짜 아이디어가 이 사람에게 보임. 되돌리기 불가'), 'primary'),
      button('팀에서 빼기', () => send('decide', { request: r.id, status: 'removed' }, '팀에서 빼기? 되돌리기 불가'), 'danger')));
}
function ownerView(d) {
  const t = d.team;
  const notice = el('textarea', { rows: 5, maxlength: 1000, 'aria-label': '팀 공지', placeholder: '오픈채팅 링크, 각자 할 것과 날짜' });
  notice.value = d.team_notice;
  const email = el('input', { type: 'email', maxlength: 100, autocomplete: 'email', 'aria-label': '알림 받을 메일 주소' });
  email.value = d.email;
  const live = !['관리자 확인 중', '숨김'].includes(t.state);
  return [
    el('p', { class: 'notice' }, `상태: ${t.state}`), teamFacts(t),
    live && el('section', { class: 'form' }, el('h2', {}, `신청 ${d.requests.length}건`),
      d.requests.length ? el('ul', { class: 'questions' }, ...d.requests.map((r, i) => request(r, i, t.joined >= t.size, !d.team_notice))) : el('p', { class: 'muted' }, '아직 신청 없음')),
    live && el('section', { class: 'form' }, el('h2', {}, '팀 공지'), el('p', { class: 'muted' }, '받은 팀원에게만 보임. 알림은 안 감'), notice, button('팀 공지 저장', () => send('notice', { team_notice: notice.value }), 'primary')),
    live && el('section', { class: 'form' }, el('h2', {}, '신청 알림'), el('p', { class: 'muted' }, '신청이 오면 메일로 알림. 지우고 저장하면 알림 끔'), email, button('메일 주소 저장', () => send('email', { email: email.value }))),
    secret('진짜 아이디어', d.idea, `${time(d.written_at)}에 씀. 아이디어 열기를 누른 팀원에게만 보임`),
    live && el('div', { class: 'actions' }, button(d.closed ? '다시 모집하기' : '모집 그만하기', () => send('close', { closed: !d.closed }))),
  ];
}
function memberView(d) {
  const say = { waiting: '아직 확인 전. 나중에 다시 확인', accepted: '팀 합류 완료', member: '팀 합류 완료', rejected: '이번에는 팀이 안 됨', removed: '팀에서 빠짐', left: '팀에서 나옴' }[d.status];
  return [
    el('p', { class: 'notice' }, d.team.state === '숨김' ? '관리자가 숨긴 모집 글' : say),
    d.owner && facts([['모집한 사람', `${d.owner.name} (${d.owner.grade}학년)`], ['팀원', d.members.map((m) => `${m.name} (${m.grade}학년)`).join('\n')]]),
    d.owner && secret('팀 공지', d.team_notice ? linked(d.team_notice) : '아직 없음'),
    d.status === 'accepted' && d.owner && el('p', { class: 'muted' }, '진짜 아이디어는 모집한 사람이 열어 주면 보임'),
    d.idea && secret('진짜 아이디어', d.idea, `${time(d.written_at)}에 씀. 열어본 시간이 기록됨. 다른 곳에 쓰거나 공유 금지`),
    d.status === 'waiting' && button('신청 취소', () => send('leave', {}, '신청 취소? 복구 불가'), 'danger'),
    ['accepted', 'member'].includes(d.status) && button('팀에서 나가기', () => send('leave', {}, '팀에서 나가기? 다시 신청 불가'), 'danger'),
  ];
}
function show(d) {
  form.hidden = true; account.replaceChildren();
  result.replaceChildren(el('section', { class: 'form-card form-head' }, el('h2', {}, d.team.topic), el('p', {}, el('a', { href: `/contest?id=${d.contest.id}` }, d.contest.title))),
    ...(d.me === 'owner' ? ownerView(d) : memberView(d)).filter(Boolean), el('p', { class: 'error', role: 'alert' }),
    el('div', { class: 'actions' }, mine && !mine.includes(code.toUpperCase()) && button('내 계정에 저장', keep), button('새로 불러오기', () => send('view')), button('나가기', () => { code = ''; form.hidden = false; form.reset(); result.replaceChildren(); showAccount(); })));
}
async function keep(e) {
  const at = e.target;
  try { await api('/me/teams', { method: 'POST', body: { code } }); mine.push(code.toUpperCase()); at.textContent = '저장 완료'; at.disabled = true; } catch (err) { at.textContent = err.message; }
}

// 구글로 로그인하면 번호 없이 내 팀 목록이 나옵니다.
const account = el('section', { id: 'account' });
form.before(account);
const MINE = { waiting: '확인 전', accepted: '합류', member: '합류, 아이디어 열림', rejected: '이번에는 팀이 안 됨', removed: '팀에서 빠짐', left: '팀에서 나옴' };
async function showAccount() {
  const { client_id, signed_in } = await me();
  if (!client_id || form.hidden) return; // 그사이 팀 화면을 열었으면 그대로 둡니다.
  if (!signed_in) { mine = null; account.replaceChildren(loginBox(client_id, '구글로 로그인하면 팀 번호 없이 내 팀 보기 가능', showAccount)); return; }
  try {
    const { teams } = await api('/me/teams');
    mine = teams.map((t) => t.code);
    if (form.hidden) return;
    account.replaceChildren(el('h2', {}, '내 팀'),
      teams.length ? el('ul', { class: 'my-teams' }, ...teams.map((t) => el('li', {}, el('button', { type: 'button', onclick: () => { code = t.code; send('view'); } },
        el('strong', {}, t.topic), el('small', {}, t.me === 'owner' ? `내가 모집, ${t.state}${t.waiting ? `, 확인할 신청 ${t.waiting}건` : ''}` : `내가 신청, ${MINE[t.status]}`)))))
        : el('p', { class: 'muted' }, '저장된 팀 없음. 아래에 번호를 넣고 내 계정에 저장 누르기'),
      button('로그아웃', async () => { try { await api('/logout', { method: 'POST' }); location.reload(); } catch (e) { account.append(el('p', { class: 'error' }, e.message)); } }));
  } catch (e) { account.replaceChildren(el('p', { class: 'error' }, e.message)); }
}
showAccount();
form.addEventListener('submit', (e) => { e.preventDefault(); code = new FormData(form).get('code').trim(); send('view'); });
