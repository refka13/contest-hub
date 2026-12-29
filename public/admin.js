import { api, el, day, dday } from './common.js';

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
      el('small', {}, `${dday(c, data.today)}, ${day(c.ends_on)}까지. ${c.viewers}명이 봄, ${school ? `신청 ${c.applicants}건` : `원문 누른 사람 ${c.linkers}명`}`),
      !school && el('small', {}, el('a', { href: c.source_url, target: '_blank', rel: 'noopener' }, '원문 보기'))),
    el('div', { class: 'actions' },
      school && el('button', { type: 'button', onclick: () => showApplicants(c) }, '신청자'),
      school && el('button', { type: 'button', onclick: () => openEditor(c) }, '수정'),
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
  fill('school', '아직 올린 교내대회가 없어요.');
  const pending = fill('external', '가져온 교외대회가 없어요.').filter((c) => c.status === 'pending');
  $('pending').textContent = pending.length ? `확인을 기다리는 대회 ${pending.length}개` : '';
  $('publish-all').hidden = !pending.length;
  $('publish-all').onclick = () => confirm(`대회 ${pending.length}개를 모두 공개할까요?`) && setStatus(pending.map((c) => c.id), 'published');
}
const remove = run(async (c) => {
  if (!confirm(`"${c.title}" 대회와 신청 ${c.applicants}건을 삭제할까요? 되돌릴 수 없어요.`)) return;
  await call(`/contests/${c.id}`, { method: 'DELETE' });
  await load();
});

const FIELDS = [
  ['title', '대회 이름', { required: true, maxlength: 100 }],
  ['category', '분야', { maxlength: 30, placeholder: '과학, 미술, 글쓰기' }],
  ['host', '담당', { maxlength: 60, placeholder: '과학부' }],
  ['target', '대상', { maxlength: 100, placeholder: '1~2학년' }],
  ['starts_on', '신청 시작일', { type: 'date' }],
  ['ends_on', '신청 마감일', { type: 'date', required: true }],
  ['event_info', '대회 날짜와 장소', { maxlength: 200 }],
  ['award', '상', { area: 2, maxlength: 300, placeholder: '최우수 1명, 우수 2명, 장려 3명' }],
  ['summary', '대회 소개', { area: 4, maxlength: 2000 }],
  ['submit_items', '제출할 것', { area: 2, maxlength: 500 }],
  ['criteria', '심사 기준', { area: 2, maxlength: 500 }],
  ['form_url', '양식 링크', { type: 'url', maxlength: 500, placeholder: '구글 드라이브 등 양식 파일 주소' }],
  ['contact', '문의', { maxlength: 100 }],
  ['capacity', '정원 (비우면 제한 없음)', { type: 'number', min: 1, max: 10000 }],
];
function openEditor(c = {}) {
  const msg = el('p', { class: 'error', role: 'alert' });
  $('edit').replaceChildren(
    el('h2', {}, c.id ? '교내대회 수정' : '교내대회 올리기'),
    ...FIELDS.map(([name, label, { area, ...attrs }]) => {
      const input = el(area ? 'textarea' : 'input', { name, ...attrs, ...(area && { rows: area }) });
      input.value = c[name] ?? '';
      return el('label', {}, label, input);
    }),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'is_team', checked: c.is_team }), '팀으로 참가하는 대회 (정원은 팀 수로 세요)'),
    msg,
    el('div', { class: 'actions' }, el('button', { class: 'primary' }, c.id ? '저장하기' : '올리기'),
      el('button', { type: 'button', onclick: () => $('editor').close() }, '닫기')));
  $('edit').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData($('edit'));
    const body = { ...Object.fromEntries(f), is_team: f.has('is_team'), status: c.status };
    try {
      await call(c.id ? `/contests/${c.id}` : '/contests', { method: c.id ? 'PUT' : 'POST', body });
      $('editor').close();
      await load();
    } catch (err) { msg.textContent = err.message; }
  };
  $('editor').showModal();
}

const showApplicants = run(async (c) => {
  const rows = await call(`/contests/${c.id}/applications`);
  const cols = [['student_no', '학번'], ['name', '이름'], ['members', '팀원'], ['message', '하고 싶은 말']];
  const download = () => {
    // =, +, -, @로 시작하는 칸은 엑셀이 수식으로 실행하지 않게 막습니다.
    const cell = (v) => `"${String(v).replace(/^(?=[=+\-@\t\r])/, "'").replaceAll('"', '""')}"`;
    const csv = [cols.map(([, l]) => cell(l)), ...rows.map((r) => cols.map(([k]) => cell(r[k])))].map((r) => r.join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' }));
    el('a', { href: url, download: `${c.title} 신청자.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('applicants').replaceChildren(
    el('h2', {}, `${c.title} 신청자 ${rows.length}건`),
    rows.length ? el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ...cols.map(([, l]) => el('th', {}, l)))),
      el('tbody', {}, ...rows.map((r) => el('tr', {}, ...cols.map(([k]) => el('td', {}, r[k]))))))) : el('p', {}, '아직 신청한 학생이 없어요.'),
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
  b.disabled = true; b.textContent = '가져오는 중, 20초쯤 걸려요';
  try {
    const { count } = await call('/import', { method: 'POST' });
    await load();
    alert(`학생이 나갈 수 있는 대회 ${count}개를 확인했어요.`);
  } finally { b.disabled = false; b.textContent = label; }
}));
if (key) load().catch(logout);
