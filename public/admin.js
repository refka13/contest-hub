import { api, el, day, dday } from './common.js';
import { contestFields, contestValues } from './fields.js';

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
  data = await call('/contests');
  $('login').hidden = true; $('panel').hidden = false;
  render();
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

const showApplicants = run(async (c) => {
  const rows = await call(`/contests/${c.id}/applications`);
  // 질문을 나중에 고쳐도 예전 답변이 사라지지 않게, 지금 질문 뒤에 예전 질문도 붙입니다.
  const asked = new Map((c.questions ?? []).filter((q) => q.type !== 'notice').map((q) => [q.id, q.label]));
  for (const r of rows) for (const a of r.answers ?? []) if (!asked.has(a.id)) asked.set(a.id, a.label);
  for (const r of rows) for (const a of r.answers ?? []) r[`q:${a.id}`] = a.value;
  const cols = [['student_no', '학번'], ['name', '이름'], ['members', '팀원'], ['message', '하고 싶은 말'], ...[...asked].map(([id, label]) => [`q:${id}`, label])]
    .filter(([k]) => !['members', 'message'].includes(k) || rows.some((r) => r[k]));
  const download = () => {
    // =, +, -, @로 시작하는 칸은 엑셀이 수식으로 실행하지 않게 막습니다.
    const cell = (v) => `"${String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
    const csv = [cols.map(([, l]) => cell(l)), ...rows.map((r) => cols.map(([k]) => cell(r[k])))].map((r) => r.join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' }));
    el('a', { href: url, download: `${c.title} 신청자.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('applicants').replaceChildren(
    el('h2', {}, `${c.title} 신청자 ${rows.length}건`),
    rows.length ? el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...cols.map(([, l]) => el('th', {}, l)))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...cols.map(([k]) => el('td', {}, r[k] ?? ''))))))) : el('p', {}, '신청한 학생 없음'),
    el('div', { class: 'actions' }, rows.length > 0 && el('button', { type: 'button', onclick: download }, '엑셀용 파일 받기'),
      el('button', { type: 'button', onclick: () => $('applicants').close() }, '닫기')));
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
