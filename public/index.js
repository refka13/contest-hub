import { api, el, day, dday, tag, subject, awards, awardLine, hostName, daysLeft } from './common.js';

const $ = (id) => document.getElementById(id);
let data = { today: '', contests: [] };
let kind = '';

// 교외대회는 고등학생이 나갈 수 있는 것만 보여 주므로 대상을 적지 않습니다. 교내대회는 학년이 다를 수 있어 적습니다.
// 과목 칸 안에서는 과목 라벨이 겹치므로, 여러 과목이 섞이는 칸(mixed)에서만 붙입니다.
function card(c, mixed) {
  const label = dday(c, data.today);
  const urgent = label === '오늘 마감' || /^D-[1-3]$/.test(label);
  const school = c.kind === 'school';
  return el('li', {}, el('a', { href: `/contest?id=${c.id}` },
    el('span', { class: 'when' }, el('strong', { class: urgent && 'urgent' }, label), el('small', {}, `${day(c.ends_on)}까지`)),
    (school || mixed) && el('span', { class: 'labels' }, school && tag(c), mixed && subject(c.category)),
    el('span', { class: 'name' }, c.title),
    c.host && el('small', { class: 'host' }, hostName(c)),
    el('span', { class: 'facts' },
      school && c.target && el('span', { class: 'fact' }, el('b', {}, '대상'), c.target),
      el('span', { class: 'fact' }, el('b', {}, '상'), el('span', { class: 'clip' }, awardLine(c)))),
    el('small', { class: 'seen' }, `${c.viewers}명 조회`)));
}

// 과목별로 묶습니다. 교내대회가 있는 과목이 먼저, 그다음은 대회가 많은 순서입니다.
function groups(contests) {
  const map = Map.groupBy ? Map.groupBy(contests, (c) => c.category || '기타')
    : contests.reduce((m, c) => m.set(c.category || '기타', [...(m.get(c.category || '기타') ?? []), c]), new Map());
  const school = (cs) => cs.some((c) => c.kind === 'school');
  return [...map].sort(([, a], [, b]) => school(b) - school(a) || b.length - a.length);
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
  const [main = '상은 대회 페이지에서 확인', ...more] = top.length ? top : rest;
  return el('a', { href: `/contest?id=${c.id}` },
    el('span', { class: 'pick-info' },
      el('strong', { class: 'pick-title' }, c.title),
      c.host && el('span', { class: 'pick-host' }, hostName(c)),
      el('span', { class: 'pick-facts' },
        c.kind === 'school' && c.target && el('span', {}, el('b', {}, '대상'), c.target),
        el('span', {}, el('b', {}, '마감'), `${day(c.ends_on)} `, el('em', {}, dday(c, data.today)))),
      el('span', { class: 'pick-go' }, '대회 자세히 보기')),
    el('span', { class: 'pick-award' }, el('strong', {}, main), more.length > 0 && el('span', {}, more.join(', '))));
}

const LATER = 50; // 마감이 이만큼 이상 남은 대회는 맨 아래에 따로 모읍니다.
const forHighSchool = (c) => c.kind === 'school' || /누구나|고등학생|청소년/.test(c.target);
const section = (name, cls, note, cs, mixed = false) => el('section', {},
  el('h2', { class: `group ${cls}` }, name, el('small', {}, `${cs.length}개${note}`)), el('ul', { class: 'cards' }, ...cs.map((c) => card(c, mixed))));

function render() {
  const word = $('search').value.trim().toLowerCase();
  const category = $('category').value;
  const shown = data.contests.filter((c) => (!kind || c.kind === kind) && (!category || c.category === category)
    && (!word || `${c.title} ${c.host}`.toLowerCase().includes(word)));
  $('count').textContent = shown.length ? `대회 ${shown.length}개, 곧 마감 먼저, 나머지는 추천순` : '';
  const later = shown.filter((c) => daysLeft(c.ends_on, data.today) >= LATER);
  const soon = shown.filter((c) => !later.includes(c));
  $('list').replaceChildren(...(shown.length ? [
    ...groups(soon).map(([name, cs]) => section(name, subject(name).className, '', sorted(cs))),
    ...(later.length ? [section('여유 있는 대회', 'later', `, ${LATER}일 이상 남음`, later, true)] : []),
  ] : [el('p', { class: 'empty' }, data.contests.length ? '조건에 맞는 대회가 없어요. 과목이나 검색어를 바꿔 보세요.' : '아직 올라온 대회가 없어요.')]));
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

try {
  data = await api('/contests');
  data.contests = data.contests.filter(forHighSchool);
  const best = pick(data.contests);
  $('pick').replaceChildren(best ? pickCard(best) : el('p', {}, '지금 접수 중인 대회가 없어요.'));
  // 첫 화면: 대회 수와 가장 급한 대회 3개 (서버가 마감 순서로 보내 줍니다.)
  const open = data.contests.filter((c) => !c.starts_on || c.starts_on <= data.today);
  if (data.contests.length) $('go').textContent = `대회 ${data.contests.length}개 보러 가기`;
  $('soonest').replaceChildren(...open.slice(0, 3).map((c) => el('li', {}, el('a', { href: `/contest?id=${c.id}` },
    el('strong', {}, dday(c, data.today)), el('span', {}, c.title)))));
  $('category').append(...[...new Set(data.contests.map((c) => c.category).filter(Boolean))].sort().map((c) => el('option', { value: c }, c)));
  render();
  revealOnScroll();
} catch (e) { $('list').replaceChildren(el('p', { class: 'empty' }, e.message)); }
