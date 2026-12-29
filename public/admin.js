import { api, backLink, el, day, dday } from './common.js';
import { applicantTable } from './applicants.js';
import { REQUEST_STATUS, facts, teamFacts } from './teams.js';
import { resultForm } from './resultform.js';
import { contestFields, contestValues } from './fields.js';

document.querySelector('main').prepend(backLink());
const $ = (id) => document.getElementById(id);
let key = sessionStorage.getItem('admin') ?? '';
let data = { today: '', contests: [] };
const call = (path, opt = {}) => api(`/admin${path}`, { ...opt, headers: { Authorization: `Bearer ${key}` } });
const STATUS = { pending: '공개 전', published: '공개 중', hidden: '숨김' };

// 헤더에는 영문·숫자·기호만 넣을 수 있습니다.
const run = (fn) => async (...args) => {
  try { await fn(...args); } catch (e) {
    if (e.status === 401) { logout(); }
    alert(e.message);
  }
};
function logout() {
  key = ''; sessionStorage.removeItem('admin');
  $('panel').hidden = true; $('login').hidden = false;
}
async function load() {
  let teams;
  [data, teams] = await Promise.all([call('/contests'), call('/teams')]);
  $('login').hidden = true; $('panel').hidden = false;
  render(); renderTeams(teams);
}
const setStatus = run(async (ids, status) => { await call('/status', { method: 'POST', body: { ids, status } }); await load(); });

function row(c) {
  const school = c.kind === 'school';
  const on = c.status === 'published';
  return el('li', { class: 'admin-row' },
    el('div', { class: 'what' },
      el('span', { class: 'name' }, el('span', { class: `status ${c.status}` }, STATUS[c.status]), ' ',
        on ? el('a', { href: `/contest?id=${c.id}` }, c.title) : c.title),
      el('small', {}, `${dday(c, data.today)}, ${day(c.ends_on)}까지. ${c.viewers}명 조회, ${school ? `신청 ${c.applicants}건` : `원문 누른 사람 ${c.linkers}명`}`),
      !school && el('small', {}, el('a', { href: c.source_url, target: '_blank', rel: 'noopener' }, '원문 보기'))),
    el('div', { class: 'actions' },
      school && el('button', { type: 'button', onclick: () => showApplicants(c) }, '신청자'),
      school && el('button', { type: 'button', onclick: () => openEditor(c) }, '수정'),
      school && el('button', { type: 'button', onclick: () => openResults(c) }, '결과'),
      c.form_file && el('button', { type: 'button', onclick: () => openFile(c, 'form') }, '양식 파일'),
      c.poster && el('button', { type: 'button', onclick: () => openFile(c, 'poster') }, '포스터'),
      el('button', { type: 'button', onclick: () => setStatus([c.id], on ? 'hidden' : 'published') }, on ? '숨기기' : '공개하기'),
      school && el('button', { type: 'button', class: 'danger', onclick: () => remove(c) }, '삭제')));
}
function render() {
  const fill = (kind, empty) => {
    const order = { pending: 0, published: 1, hidden: 2 };
    const rows = data.contests.filter((c) => c.kind === kind && (kind === 'school' || c.ends_on >= data.today))
      .sort((a, b) => order[a.status] - order[b.status]);
    $(kind).replaceChildren(...(rows.length ? rows.map(row) : [el('li', { class: 'empty' }, empty)]));
    return rows;
  };
  const asked = fill('school', '올린 교내대회 없음').filter((c) => c.status === 'pending');
  $('asked').textContent = asked.length ? `학생이 추가한 대회 ${asked.length}개 확인 대기 중. 내용 확인 후 공개하기` : '';
  const pending = fill('external', '가져온 교외대회 없음').filter((c) => c.status === 'pending');
  $('pending').textContent = pending.length ? `확인 대기 중인 대회 ${pending.length}개` : '';
  $('publish-all').hidden = !pending.length;
  $('publish-all').onclick = () => confirm(`대회 ${pending.length}개 모두 공개?`) && setStatus(pending.map((c) => c.id), 'published');
}
// 공개하기 전에 학생이 올린 파일을 받아서 확인합니다.
const openFile = run(async (c, slot) => {
  const { name, data } = await call(`/contests/${c.id}/file/${slot}`);
  const bytes = Uint8Array.from(atob(data), (x) => x.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
const remove = run(async (c) => {
  if (!confirm(`"${c.title}" 대회와 신청 ${c.applicants}건 삭제? 복구 불가`)) return;
  await call(`/contests/${c.id}`, { method: 'DELETE' });
  await load();
});

// ===== 팀원 모집 =====
function renderTeams(teams) {
  const title = (t) => data.contests.find((c) => c.id === t.contest_id)?.title ?? '';
  const change = (t, status) => run(async () => { await call(`/teams/${t.id}/status`, { method: 'POST', body: { status } }); $('applicants').close(); await load(); });
  const drop = (t) => run(async () => {
    if (!confirm(`"${t.topic}" 모집 글과 신청 ${t.requests.length}건 삭제? 복구 불가`)) return;
    await call(`/teams/${t.id}`, { method: 'DELETE' }); await load();
  });
  const toggle = (t) => el('button', { type: 'button', onclick: change(t, t.status === 'published' ? 'hidden' : 'published') }, t.status === 'published' ? '숨기기' : '공개하기');
  const twin = (t) => t.twin && `비슷한 글 있음: "${t.twin.topic}" ${t.twin.percent}%, ${t.twin.first ? '이 글이 나중에 씀' : '이 글이 먼저 씀'}`;
  const open = (t) => {
    $('applicants').replaceChildren(el('h2', {}, t.topic), el('p', { class: 'muted' }, title(t)), t.twin ? el('p', { class: 'notice' }, twin(t)) : '', teamFacts(t),
      facts([['쓴 학생', `${t.name} (${t.student_no})`], ['모집 공지', t.notice], ['진짜 아이디어', t.idea], ['팀 공지', t.team_notice]]),
      el('h2', {}, `신청 ${t.requests.length}건`), ...t.requests.map((r) => facts([['학생', `${r.name} (${r.student_no})`], ['상태', REQUEST_STATUS[r.status]], ['입장 퀘스트', r.answer], ['하고 싶은 한마디', r.comment]])),
      el('div', { class: 'actions' }, toggle(t), el('button', { type: 'button', onclick: () => $('applicants').close() }, '닫기')));
    $('applicants').showModal();
  };
  const order = { pending: 0, published: 1, hidden: 2 };
  const rows = teams.sort((a, b) => order[a.status] - order[b.status]).map((t) => el('li', { class: 'admin-row' },
    el('div', { class: 'what' }, el('span', { class: 'name' }, el('span', { class: `status ${t.status}` }, STATUS[t.status]), ' ', t.topic),
      el('small', {}, `${title(t)}. ${t.name} (${t.student_no}), 신청 ${t.requests.length}건`), t.twin && el('small', { class: 'error' }, twin(t))),
    el('div', { class: 'actions' }, el('button', { type: 'button', onclick: () => open(t) }, '내용 보기'), toggle(t),
      el('button', { type: 'button', class: 'danger', onclick: drop(t) }, '삭제'))));
  $('teams').replaceChildren(...(rows.length ? rows : [el('li', { class: 'empty' }, '모집 글 없음')]));
  const waiting = teams.filter((t) => t.status === 'pending').length;
  $('asked-teams').textContent = waiting ? `모집 글 ${waiting}개 확인 대기 중. 내용 확인 후 공개하기` : '';
}

function openEditor(c = {}) {
  const msg = el('p', { class: 'error', role: 'alert' });
  $('edit').replaceChildren(
    el('h2', {}, c.id ? '교내대회 수정' : '교내대회 올리기'),
    ...contestFields(c),
    msg,
    el('div', { class: 'actions' }, el('button', { class: 'primary' }, c.id ? '저장하기' : '올리기'),
      el('button', { type: 'button', onclick: () => $('editor').close() }, '닫기')));
  $('edit').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const body = { ...await contestValues($('edit')), status: c.status };
      await call(c.id ? `/contests/${c.id}` : '/contests', { method: c.id ? 'PUT' : 'POST', body });
      $('editor').close();
      await load();
    } catch (err) { msg.textContent = err.message; }
  };
  $('editor').showModal();
}

function openResults(c) {
  $('applicants').replaceChildren(el('p', { class: 'muted' }, c.title),
    resultForm(c, async (body) => { await call(`/contests/${c.id}/results`, { method: 'PUT', body }); await load(); }),
    el('button', { type: 'button', onclick: () => $('applicants').close() }, '닫기'));
  $('applicants').showModal();
}

const showApplicants = run(async (c) => {
  const rows = await call(`/contests/${c.id}/applications`);
  $('applicants').replaceChildren(...applicantTable(c, rows),
    el('button', { type: 'button', onclick: () => $('applicants').close() }, '닫기'));
  $('applicants').showModal();
});

$('login').addEventListener('submit', run(async (e) => {
  e.preventDefault();
  key = new FormData($('login')).get('password');
  await load();
  sessionStorage.setItem('admin', key);
  $('login').reset();
}));
$('logout').addEventListener('click', logout);
$('add').addEventListener('click', () => openEditor());
$('import').addEventListener('click', run(async () => {
  const b = $('import'); const label = b.textContent;
  b.disabled = true; b.textContent = '가져오는 중, 약 20초';
  try {
    const { count } = await call('/import', { method: 'POST' });
    await load();
    alert(`학생 참가 가능 대회 ${count}개 확인 완료`);
  } finally { b.disabled = false; b.textContent = label; }
}));
if (key) load().catch(logout);
