import { api, backLink, day, el } from './common.js';
import { GRADES, area, choices, codeBox, field, sendForm, who } from './teams.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';
const QUESTS = ['관련 기사 링크 1개와 고른 이유 한 줄', '관련 사진 1장 링크와 어디서 찍었는지 한 줄', '친구 2명에게 물어본 결과 한 줄'];
// 예시를 누르면 칸에 채워지고, 그대로 쓰거나 고쳐 쓸 수 있습니다.
function questField() {
  const input = area('quest', 3, 300, '직접 쓰거나 아래 예시 누르기', { minlength: 5 });
  const box = field('입장 퀘스트', input, '2분이면 할 수 있는 작은 것 하나. 아이디어를 내라고 하지 않기 (받기만 하고 거절하면 베끼기)');
  return el('div', { class: 'quest' }, box, el('div', { class: 'actions' }, ...QUESTS.map((q) => el('button', { type: 'button', onclick: () => { input.value = q; input.focus(); } }, q))));
}
const part = (title, note) => el('div', { class: 'form-part' }, el('h2', {}, title), el('p', { class: 'muted' }, note));

function render(c, today) {
  const grades = GRADES.map((n) => [n, `${n}학년`]);
  const form = sendForm('모집 글 올리기', [
    part('모두에게 보이는 내용', '신청할지 정할 수 있을 만큼만 쓰기'),
    field('큰 주제', el('input', { name: 'topic', required: true, maxlength: 60, placeholder: '급식 잔반 줄이기' }), '방법은 쓰지 않기. 방법은 아래 진짜 아이디어에 쓰기'),
    choices('모집 학년', 'grades', grades, { type: 'checkbox', note: '여러 개 선택 가능' }),
    field('구하는 인원', el('input', { name: 'size', type: 'number', min: 1, max: 5, required: true, value: 2 }), '본인 빼고 1~5명'),
    field('모집 마감일', el('input', { name: 'until', type: 'date', required: true, min: today, max: c.ends_on }), `대회 마감: ${day(c.ends_on)}`),
    questField(),
    field('내가 미리 해둔 것', el('input', { name: 'owner_done', maxlength: 200, placeholder: '급식실에 잔반 양 물어봄' }), '안 써도 됨. 쓰면 신청이 늘어남. 진짜 아이디어는 쓰지 않기', false),
    field('모집 공지', area('notice', 4, 1000, '연락 안 되면 팀에서 빠질 수 있음\n각자 맡은 건 1월 8일까지 단톡에 올리기'), '오픈채팅 링크 써도 됨. 모두에게 보이니 전화번호는 쓰지 않기'),
    part('팀원에게만 보이는 내용', '신청만 한 사람에게는 안 보임. 관리자는 확인 가능'),
    field('진짜 아이디어', area('idea', 5, 2000, '잔반 사진을 AI로 분석해서 다음 날 급식 양 정하기'), '20자 이상. 내 팀 보기에서 아이디어 열기를 누른 팀원에게만 보임. 쓴 시간이 기록되고 나중에 수정 불가'),
    field('팀 공지', area('team_notice', 4, 1000, '오픈채팅 링크, 각자 할 것과 날짜', { required: false }), '팀원만 들어올 오픈채팅 링크는 여기에 쓰기. 나중에 쓰거나 바꾸기 가능', false),
    part('모집하는 사람', '학년만 모두에게 보임'),
    choices('내 학년', 'grade', grades), ...who(),
    field('메일 주소', el('input', { name: 'email', type: 'email', maxlength: 100, autocomplete: 'email' }), '안 써도 됨. 신청이 오면 메일로 알림. 다른 사람에게는 안 보임', false),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }), '팀원 모집을 위해 관리자가 학번, 이름, 쓴 내용을 보고, 받아준 팀원이 이름을 보고, 메일 주소를 쓰면 신청 알림에만 쓰는 것에 동의 (동의하지 않으면 모집 불가)'),
  ], async (f) => {
    const body = { ...Object.fromEntries(f), size: Number(f.get('size')), grade: Number(f.get('grade')), grades: f.getAll('grades').map(Number), agree: f.has('agree') };
    const done = await api(`/contests/${id}/teams`, { method: 'POST', body });
    return codeBox('모집 글 작성 완료', done, '관리자 확인 후 공개. 신청자 확인과 팀 공지 수정은 내 팀 보기에서');
  });
  page.replaceChildren(backLink(), el('section', { class: 'form-card form-head' }, el('h1', {}, '팀원 모집하기'), el('p', {}, c.title),
    c.kind !== 'school' && el('p', { class: 'muted' }, '팀 참가가 되는 대회인지 원문에서 먼저 확인')), form);
}

try {
  const { contest, today } = await api(`/contests/${encodeURIComponent(id)}`);
  if (contest.ends_on < today) page.replaceChildren(backLink(), el('p', { class: 'notice' }, '마감된 대회'));
  else render(contest, today);
} catch (e) { page.replaceChildren(backLink(), el('h1', {}, e.message)); }
