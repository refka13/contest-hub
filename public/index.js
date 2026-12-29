import { api, el, day, dday, tag, shortTarget, subject, awards, awardLine } from './common.js';

const $ = (id) => document.getElementById(id);
let data = { today: '', contests: [] };
let kind = '';

function row(c) {
  const label = dday(c, data.today);
  const urgent = label === '오늘 마감' || /^D-[1-3]$/.test(label);
  return el('li', {}, el('a', { href: `/contest?id=${c.id}` },
    el('span', { class: 'what' },
      el('span', { class: 'labels' }, c.kind === 'school' && tag(c), subject(c.category)),
      el('span', { class: 'name' }, c.title),
      c.host && el('small', { class: 'host' }, `${c.kind === 'school' ? '담당' : '주최'} ${c.host}`),
      el('span', { class: 'fact' }, el('b', {}, '대상'), shortTarget(c) || '대회 페이지에서 확인'),
      el('span', { class: 'fact' }, el('b', {}, '상'), el('span', { class: 'clip' }, awardLine(c))),
      el('small', { class: 'seen' }, `${c.viewers}명이 봤어요`)),
    el('span', { class: 'when' }, el('strong', { class: urgent && 'urgent' }, label), el('small', {}, `${day(c.ends_on)}까지`))));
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
function pick(contests) {
  const open = contests.filter((c) => !c.starts_on || c.starts_on <= data.today).map((c) => [rank(c), c]);
  open.sort(([a], [b]) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
  return open[0]?.[1];
}

// 장관상 같은 큰 상이 있으면 그것만 상장 모양으로 크게 보여 줍니다. 없을 때만 다른 상을 씁니다.
function pickCard(c) {
  const { top, rest } = awards(c);
  const [main = '상은 대회 페이지에서 확인', ...more] = top.length ? top : rest;
  return el('a', { href: `/contest?id=${c.id}` },
    el('span', { class: 'pick-info' },
      el('strong', { class: 'pick-title' }, c.title),
      c.host && el('span', { class: 'pick-host' }, `${c.kind === 'school' ? '담당' : '주최'} ${c.host}`),
      el('span', { class: 'pick-facts' },
        el('span', {}, el('b', {}, '대상'), shortTarget(c) || '대회 페이지에서 확인'),
        el('span', {}, el('b', {}, '마감'), `${day(c.ends_on)} `, el('em', {}, dday(c, data.today)))),
      el('span', { class: 'pick-go' }, '대회 자세히 보기')),
    el('span', { class: 'pick-award' }, el('strong', {}, main), more.length > 0 && el('span', {}, more.join(', '))));
}

function render() {
  const word = $('search').value.trim().toLowerCase();
  const category = $('category').value;
  const shown = data.contests.filter((c) => (!kind || c.kind === kind) && (!category || c.category === category)
    && (!word || `${c.title} ${c.host}`.toLowerCase().includes(word)));
  $('count').textContent = shown.length ? `대회 ${shown.length}개, 과목마다 마감이 가까운 순서` : '';
  $('list').replaceChildren(...(shown.length ? groups(shown).map(([name, cs]) => el('section', {},
    el('h2', { class: `group ${subject(name).className}` }, name, el('small', {}, `${cs.length}개`)), el('ul', { class: 'rows' }, ...cs.map(row))))
    : [el('p', { class: 'empty' }, data.contests.length ? '조건에 맞는 대회가 없어요. 과목이나 검색어를 바꿔 보세요.' : '아직 올라온 대회가 없어요.')]));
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

try {
  data = await api('/contests');
  const best = pick(data.contests);
  $('pick').replaceChildren(best ? pickCard(best) : el('p', {}, '지금 접수 중인 대회가 없어요.'));
  $('category').append(...[...new Set(data.contests.map((c) => c.category).filter(Boolean))].sort().map((c) => el('option', { value: c }, c)));
  render();
} catch (e) { $('list').replaceChildren(el('p', { class: 'empty' }, e.message)); }
