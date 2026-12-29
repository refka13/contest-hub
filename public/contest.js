import { teamCard } from './teams.js';
import { api, applyBlock, backLink, poster, el, day, dday, tag, visitor, subject, awardLine, hostName } from './common.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id') ?? '';
const count = (action) => {
  const v = visitor();
  return v ? api(`/contests/${id}/visit`, { method: 'POST', body: { visitor: v, action } }).catch(() => {}) : null;
};

function render(c, today, canManage) {
  document.title = `${c.title} | 대회 게시판`;
  const school = c.kind === 'school';
  const block = school && applyBlock(c, today);
  const unit = c.is_team ? '팀' : '명';
  // 교외대회는 "참가비: 무료"처럼 적힌 줄을 표로 옮기고 나머지는 소개로 보여 줍니다.
  const labeled = {};
  const plain = (text) => school ? text : text.split('\n').filter((line) => {
    const m = line.match(/^(참가비|접수 방법|양식): (.+)$/);
    if (m) labeled[m[1]] = m[2];
    return !m;
  }).join('\n');
  const intro = plain(c.summary);
  const items = plain(c.submit_items);
  const facts = [
    ['참가 방식', school && (c.is_team ? '팀으로 참가' : '혼자 참가')],
    ['부문', c.questions?.find((q) => q.type === 'part')?.options.join(', ')],
    ['접수 기간', `${c.starts_on ? `${day(c.starts_on)}부터 ` : ''}${day(c.ends_on)}까지`],
    ['대회 날짜', c.event_info],
    ['참가비', labeled['참가비']],
    ['접수 방법', labeled['접수 방법']],
    ['신청 현황', school && `${c.applicants}${unit} 신청${c.capacity ? `, 정원 ${c.capacity}${unit}` : ''}`],
    ['문의', c.contact],
  ].filter(([, v]) => v);

  page.replaceChildren(...[
    backLink(),
    el('p', { class: 'meta' }, tag(c), el('strong', {}, dday(c, today)), subject(c.category)),
    el('h1', {}, c.title),
    c.host && el('p', { class: 'muted' }, hostName(c)),
    intro && el('p', { class: 'intro pre' }, intro),
    poster(c, `${c.title} 포스터`),
    c.has_results && el('p', {}, el('a', { class: 'button', href: `/results?id=${c.id}` }, '수상자와 선정된 사람 보기')),
    c.award && el('section', { class: 'certificate' }, el('h2', {}, '상'), el('p', { class: 'pre' }, awardLine(c))),
    el('dl', {}, ...facts.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])),
    el('section', { class: 'prepare' }, el('h2', {}, '준비할 것'),
      el('dl', {}, ...[['제출할 것', items || (school ? '' : '원문 확인')], ['필요한 양식', labeled['양식'] || (school ? (c.form_url || c.form_file ? '아래 버튼으로 받기' : '') : '원문 확인')]]
        .map(([k, v]) => [k, v || '없음']).flatMap(([k, v]) => [el('dt', {}, k), el('dd', { class: 'pre' }, v)]))),
    c.form_file && el('p', {}, el('a', { class: 'button', href: `/api/contests/${c.id}/file` }, `양식 받기: ${c.form_file}`)),
    c.form_url && el('p', {}, el('a', { class: 'button', href: c.form_url, target: '_blank', rel: 'noopener' }, c.form_file ? '드라이브에서 양식 보기' : '양식 받기')),
    !school && el('section', {},
      el('p', {}, '양식 파일과 자세한 내용은 원문에 있음. 신청 전 확인 필수'),
      el('a', { class: 'button primary', href: c.source_url, target: '_blank', rel: 'noopener', onclick: () => count('link') }, '콘테스트코리아에서 보고 신청하기')),
    school && (block ? el('p', { class: 'notice' }, block)
      : el('p', {}, el('a', { class: 'button primary apply-go', href: `/apply?id=${c.id}` }, '신청하기'))),
    school && el('p', {}, el('a', { href: '/my' }, '내 신청 확인하거나 취소하기')),
    canManage && el('p', {}, el('a', { href: `/manage?id=${c.id}` }, '담당자: 신청자 보기, 결과 쓰기')),
    el('p', { class: 'muted' }, `${c.viewers}명 조회`),
  ].flat().filter(Boolean));
}

// 모집 글을 못 불러와도 대회 내용은 그대로 보입니다.
async function showTeams() {
  const { teams } = await api('/teams').catch(() => ({ teams: [] }));
  const mine = teams.filter((t) => t.contest_id === id);
  page.lastElementChild.before(el('section', { class: 'teams' },
    el('div', { class: 'group-row' }, el('h2', {}, '같이 나갈 팀원'), el('a', { class: 'add', href: `/recruit?id=${id}` }, '팀원 모집하기')),
    mine.length ? el('ul', { class: 'cards' }, ...mine.map((t) => teamCard(t))) : el('p', { class: 'muted' }, '아직 모집 글 없음. 주제가 있으면 먼저 모집하기'),
    el('p', {}, el('a', { href: '/team' }, '내 팀 보기'))));
}

try {
  await count('view');
  const { contest, today, can_manage } = await api(`/contests/${encodeURIComponent(id)}`);
  render(contest, today, can_manage);
  if (contest.ends_on >= today && (contest.kind !== 'school' || contest.is_team)) showTeams();
} catch (e) {
  page.replaceChildren(backLink(), el('h1', {}, e.message));
}
