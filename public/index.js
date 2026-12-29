import { seats, teamCard } from './teams.js';
import { loginBox, me } from './account.js';
import { api, el, day, dday, subject, awards, awardLine, hostName, daysLeft, poster } from './common.js';

const $ = (id) => document.getElementById(id);
let data = { today: '', contests: [] };
// 오른쪽 위 로그인. 로그인하면 내 팀과 로그아웃으로 바뀝니다.
async function showLogin() {
  const { client_id, signed_in } = await me();
  if (!client_id) return;
  const button = (label, onclick) => el('button', { type: 'button', onclick }, label);
  const box = $('login-box');
  if (signed_in) {
    $('login').replaceChildren(el('a', { href: '/my' }, '내 신청'), el('a', { href: '/team' }, '내 팀'), button('로그아웃', async () => {
      try { await api('/logout', { method: 'POST' }); await showLogin(); } catch (e) { alert(e.message); }
    }));
    return;
  }
  $('login').replaceChildren(button('로그인', () => {
    box.showModal(); // 창이 열린 뒤에 만들어야 구글 버튼 크기가 맞습니다.
    box.replaceChildren(el('h2', {}, '로그인'), loginBox(client_id, '대회 신청, 팀원 모집, 내 신청 확인에 사용', async () => { box.close(); await showLogin(); }),
      el('div', { class: 'actions' }, button('닫기', () => box.close())));
  }));
}
showLogin();

let kind = '';
let teams = []; // 지금 모집 중인 팀

// 과목 칸 안에서는 과목 라벨이 겹치므로, 여러 과목이 섞이는 칸(mixed)에서만 붙입니다.
function card(c, mixed) {
  const label = dday(c, data.today);
  const urgent = label === '오늘 마감' || /^D-[1-3]$/.test(label);
  const recruiting = teams.filter((t) => t.contest_id === c.id).length;
  return el('li', {}, el('a', { href: `/contest?id=${c.id}` },
    poster(c, ''),
    el('span', { class: 'when' }, el('strong', { class: urgent && 'urgent' }, label), el('small', {}, `${day(c.ends_on)}까지`)),
    (mixed || recruiting > 0) && el('span', { class: 'labels' }, mixed && subject(c.category), recruiting > 0 && el('span', { class: 'subject recruiting' }, '팀원 모집 중')),
    el('span', { class: 'name' }, c.title),
    c.host && el('small', { class: 'host' }, hostName(c)),
    el('span', { class: 'facts' },
      el('span', { class: 'fact' }, el('b', {}, '상'), el('span', { class: 'clip' }, awardLine(c)))),
    el('small', { class: 'seen' }, `${c.viewers}명 조회`)));
}

// 교외대회를 과목별로 묶습니다. 대회가 많은 과목이 먼저입니다.
function groups(contests) {
  const map = Map.groupBy ? Map.groupBy(contests, (c) => c.category || '기타')
    : contests.reduce((m, c) => m.set(c.category || '기타', [...(m.get(c.category || '기타') ?? []), c]), new Map());
  return [...map].sort(([, a], [, b]) => b.length - a.length);
}

// 지금 신청할 수 있는 대회 중 상이 가장 큰 하나를 고릅니다.
// 대통령상 > 국무총리상 > 장관상 > 정부 부처 주최 순이고, 같으면 학생 대상 대회, 그다음 상금이 큰 대회입니다.
function rank(c) {
  const grade = /대통령상/.test(c.award) ? 4 : /총리상/.test(c.award) ? 3 : /장관상/.test(c.award) ? 2
    : /(^|[,/]\s*)[가-힣]+(?<!본|지|학)부(?=$|[,/])/.test(c.host) ? 1 : 0;
  const student = c.kind === 'school' || !/누구나|일반인/.test(c.target);
  const won = [...c.award.matchAll(/([\d,]+(?:\.\d+)?)\s*(억|만)/g)].map(([, n, u]) => Number(n.replaceAll(',', '')) * (u === '억' ? 10000 : 1));
  return [grade, student ? 1 : 0, Math.max(0, ...won)];
}
function byRank(x, y) {
  const [a, b] = [rank(x), rank(y)];
  return b[0] - a[0] || b[1] - a[1] || b[2] - a[2];
}
const pick = (contests) => contests.filter((c) => !c.starts_on || c.starts_on <= data.today).sort(byRank)[0];

// 마감이 3일 안쪽이면 먼저(급한 순서), 나머지는 추천순입니다. 같으면 마감이 가까운 순서가 유지됩니다.
const URGENT = 3;
function sorted(contests) {
  const urgent = contests.filter((c) => daysLeft(c.ends_on, data.today) <= URGENT);
  return [...urgent, ...contests.filter((c) => !urgent.includes(c)).sort(byRank)];
}

// 장관상 같은 큰 상이 있으면 그것만 상장 모양으로 크게 보여 줍니다. 없을 때만 다른 상을 씁니다.
function pickCard(c) {
  const { top, rest } = awards(c);
  const [main = '상은 대회 페이지 확인', ...more] = top.length ? top : rest;
  return el('a', { href: `/contest?id=${c.id}` },
    el('span', { class: 'pick-info' },
      el('strong', { class: 'pick-title' }, c.title),
      c.host && el('span', { class: 'pick-host' }, hostName(c)),
      el('span', { class: 'pick-facts' },
        el('span', {}, el('b', {}, '마감'), `${day(c.ends_on)} `, el('em', {}, dday(c, data.today)))),
      el('span', { class: 'pick-go' }, '대회 자세히 보기')),
    el('span', { class: 'pick-award' }, el('strong', {}, main), more.length > 0 && el('span', {}, more.join(', '))));
}

const LATER = 50; // 마감이 이만큼 이상 남은 대회는 맨 아래에 따로 모읍니다.
const forHighSchool = (c) => c.kind === 'school' || /누구나|고등학생|청소년/.test(c.target);
const section = (name, cls, note, cs, mixed = false) => el('section', {},
  el('h2', { class: `group ${cls}` }, name, el('small', {}, `${cs.length}개${note}`)), el('ul', { class: 'cards' }, ...cs.map((c) => card(c, mixed))));

// 교내 칸은 대회가 없어도 보여 주고, 제목 옆에서 바로 추가할 수 있게 합니다.
function schoolSection(cs) {
  const box = section('교내', 'school', '', sorted(cs), true);
  box.firstChild.replaceWith(el('div', { class: 'group-row' }, box.firstChild.cloneNode(true), el('a', { class: 'add', href: '/add' }, '교내대회 추가하기')));
  if (!cs.length) box.lastChild.replaceWith(el('p', { class: 'empty' }, '올라온 교내대회 없음'));
  box.append(el('p', {}, el('a', { href: '/results' }, '교내대회 수상자와 선정된 사람 보기')));
  return box;
}

// 대회 목록을 가리지 않도록 한 줄로 접어 두고, 누르면 펼칩니다.
function teamSection() {
  const left = teams.reduce((n, t) => n + t.size - t.joined, 0);
  return el('details', { class: 'team-line' },
    el('summary', {}, el('strong', {}, `팀원 모집 중 ${teams.length}팀`), el('span', { class: 'left' }, teams.length === 1 ? seats(teams[0]) : `모두 ${left}명 찾는 중`), el('span', { class: 'clip' }, teams.map((t) => t.topic).join(', '))),
    el('ul', { class: 'cards' }, ...teams.map((t) => teamCard(t, data.contests.find((c) => c.id === t.contest_id)?.title))),
    el('p', {}, el('a', { href: '/team' }, '내 팀 보기')));
}

function render() {
  const word = $('search').value.trim().toLowerCase();
  const category = $('category').value;
  const shown = data.contests.filter((c) => (!kind || c.kind === kind) && (!category || c.category === category)
    && (!word || `${c.title} ${c.host}`.toLowerCase().includes(word)));
  const school = shown.filter((c) => c.kind === 'school'); // 교내대회는 과목과 상관없이 맨 위에 한 칸으로 모읍니다.
  const later = shown.filter((c) => c.kind !== 'school' && daysLeft(c.ends_on, data.today) >= LATER);
  const soon = shown.filter((c) => c.kind !== 'school' && !later.includes(c));
  const showSchool = school.length > 0 || (kind !== 'external' && !word && !category);
  $('list').replaceChildren(...(shown.length || showSchool ? [
    ...(teams.length && !kind && !word && !category ? [teamSection()] : []),
    ...(showSchool ? [schoolSection(school)] : []),
    ...groups(soon).map(([name, cs]) => section(name, subject(name).className, '', sorted(cs))),
    ...(later.length ? [section('여유 있는 대회', 'later', `, ${LATER}일 이상 남음`, later, true)] : []),
  ] : [el('p', { class: 'empty' }, data.contests.length ? '조건에 맞는 대회 없음' : '올라온 대회 없음')]));
}

$('kinds').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  kind = b.dataset.kind;
  for (const x of $('kinds').children) x.setAttribute('aria-pressed', x === b);
  render();
});
$('category').addEventListener('change', render);
$('search').addEventListener('input', render);

// 처음 내려 볼 때 추천 대회와 목록이 하나씩 떠오릅니다. 움직임 줄이기를 켠 사람에게는 이동 없이 서서히 나타납니다(style.css).
function revealOnScroll() {
  const show = new IntersectionObserver((entries) => {
    let order = 0;
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      show.unobserve(target);
      target.style.transitionDelay = `${Math.min(order++, 5) * 80}ms`;
      target.classList.add('shown');
      // 다 떠오르면 표시를 지워 마우스를 올렸을 때의 효과와 섞이지 않게 합니다.
      setTimeout(() => { target.classList.remove('reveal', 'shown'); target.style.transitionDelay = ''; }, 1300);
    }
    // 빠르게 내려서 지나친 것은 기다리지 않고 바로 보여 줍니다.
    for (const x of document.querySelectorAll('.reveal:not(.shown)')) {
      if (x.getBoundingClientRect().bottom < 0) { show.unobserve(x); x.classList.remove('reveal'); }
    }
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const x of document.querySelectorAll('.board, .filters, .group, .cards li')) { x.classList.add('reveal'); show.observe(x); }
}

// 목록이 늦게 떠서 브라우저가 보던 자리를 못 찾을 수 있어 직접 기억했다가 돌아갑니다.
addEventListener('pagehide', () => { try { sessionStorage.setItem('scroll', scrollY); } catch { /* 저장이 막힌 브라우저 */ } });
function goBackToPlace() {
  try { scrollTo({ top: Number(sessionStorage.getItem('scroll')) || 0, behavior: 'instant' }); } catch { /* 저장이 막힌 브라우저 */ }
}

try {
  const [contests, recruiting] = await Promise.all([api('/contests'), api('/teams').catch(() => ({ teams: [] }))]);
  data = contests;
  data.contests = data.contests.filter(forHighSchool);
  teams = recruiting.teams.filter((t) => t.state === '모집 중' && data.contests.some((c) => c.id === t.contest_id));
  const best = pick(data.contests);
  $('pick').replaceChildren(best ? pickCard(best) : el('p', {}, '접수 중인 대회 없음'));
  if (data.contests.length) $('go').textContent = `대회 ${data.contests.length}개 보러 가기`;
  $('category').append(...[...new Set(data.contests.map((c) => c.category).filter(Boolean))].sort().map((c) => el('option', { value: c }, c)));
  render();
  revealOnScroll();
  if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') goBackToPlace();
} catch (e) { $('list').replaceChildren(el('p', { class: 'empty' }, e.message)); }
