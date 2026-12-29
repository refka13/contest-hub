import { api, backLink, day, el } from './common.js';
import { GOALS, GRADES, ROLES, area, choices, codeBox, field, sendForm, who } from './teams.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';
const part = (title, note) => el('div', { class: 'form-part' }, el('h2', {}, title), el('p', { class: 'muted' }, note));

function render(c, today) {
  const grades = GRADES.map((n) => [n, `${n}학년`]);
  const form = sendForm('모집 글 올리기', [
    part('모두에게 보이는 내용', '신청할지 정할 수 있을 만큼만 쓰기'),
    field('큰 주제', el('input', { name: 'topic', required: true, maxlength: 60, placeholder: '급식 잔반 줄이기' }), '방법은 쓰지 않기. 방법은 아래 진짜 아이디어에 쓰기'),
    choices('모집 학년', 'grades', grades, { type: 'checkbox', note: '여러 개 선택 가능' }),
    field('구하는 인원', el('input', { name: 'size', type: 'number', min: 1, max: 5, required: true, value: 2 }), '본인 빼고 1~5명'),
    field('모집 마감일', el('input', { name: 'until', type: 'date', required: true, min: today, max: c.ends_on }), `대회 마감: ${day(c.ends_on)}`),
    choices('이 대회 목표', 'goal', GOALS),
    choices('내가 맡을 일', 'owner_role', ROLES),
    field('내가 미리 해둔 것', el('input', { name: 'owner_done', required: true, maxlength: 200, placeholder: '거창하지 않아도 됨 (예: 급식실에 잔반 양 물어봄)' }), '모집하는 사람이 먼저 한 게 보여야 신청이 늘어남. 진짜 아이디어는 쓰지 않기'),
    field('모집 공지', area('notice', 4, 1000, '일주일에 한 번 점심시간에 모임\n연락 안 되면 팀에서 빠질 수 있음'), '연락처나 오픈채팅 링크는 쓰지 않기. 아래 팀 공지에 쓰기'),
    field('신청자에게 할 질문', area('question', 2, 200, '우리 학교 급식에서 제일 많이 남는 것과 그 이유는?'), '생각해야 답할 수 있는 질문 하나'),
    part('팀원에게만 보이는 내용', '신청만 한 사람에게는 안 보임. 관리자는 확인 가능'),
    field('진짜 아이디어', area('idea', 5, 2000, '잔반 사진을 AI로 분석해서 다음 날 급식 양 정하기'), '20자 이상. 3일 가합류를 통과한 정식 팀원에게만 보임. 쓴 시간이 기록되고 나중에 수정 불가'),
    field('팀 공지', area('team_notice', 4, 1000, '오픈채팅 링크, 첫 모임 시간과 장소', { required: false }), '가합류한 사람부터 보임. 나중에 쓰거나 바꾸기 가능', false),
    part('모집하는 사람', '학년만 모두에게 보임'),
    choices('내 학년', 'grade', grades), ...who(),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', name: 'agree', required: true }), '팀원 모집을 위해 관리자가 학번, 이름, 쓴 내용을 보고, 받아준 팀원이 이름을 보는 것에 동의 (동의하지 않으면 모집 불가)'),
  ], async (f) => {
    const body = { ...Object.fromEntries(f), size: Number(f.get('size')), grade: Number(f.get('grade')), grades: f.getAll('grades').map(Number), agree: f.has('agree') };
    const { code } = await api(`/contests/${id}/teams`, { method: 'POST', body });
    return codeBox('모집 글 작성 완료', code, '관리자 확인 후 공개. 신청자 확인과 팀 공지 수정은 내 팀 보기에서');
  });
  page.replaceChildren(backLink(), el('section', { class: 'form-card form-head' }, el('h1', {}, '팀원 모집하기'), el('p', {}, c.title),
    c.kind !== 'school' && el('p', { class: 'muted' }, '팀 참가가 되는 대회인지 원문에서 먼저 확인')), form);
}

try {
  const { contest, today } = await api(`/contests/${encodeURIComponent(id)}`);
  if (contest.ends_on < today) page.replaceChildren(backLink(), el('p', { class: 'notice' }, '마감된 대회'));
  else render(contest, today);
} catch (e) { page.replaceChildren(backLink(), el('h1', {}, e.message)); }
