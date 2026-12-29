import { api, el, day, dday, tag } from './common.js';

const $ = (id) => document.getElementById(id);
let data = { today: '', contests: [] };
let kind = '';

function row(c) {
  return el('li', {}, el('a', { href: `/contest?id=${c.id}` },
    el('span', { class: 'when' }, el('strong', {}, dday(c, data.today)), el('small', {}, `${day(c.ends_on)}까지`)),
    el('span', { class: 'what' },
      el('span', { class: 'name' }, tag(c), ' ', c.title),
      el('small', {}, [c.category, c.host].filter(Boolean).join(', ')),
      c.award && el('small', { class: 'award' }, `상: ${c.award}`)),
    el('span', { class: 'seen' }, `${c.viewers}명이 봤어요`)));
}

function render() {
  const word = $('search').value.trim().toLowerCase();
  const category = $('category').value;
  const shown = data.contests.filter((c) => (!kind || c.kind === kind) && (!category || c.category === category)
    && (!word || `${c.title} ${c.host}`.toLowerCase().includes(word)));
  $('count').textContent = shown.length ? `대회 ${shown.length}개, 마감이 가까운 순서` : '';
  $('list').replaceChildren(...(shown.length ? shown.map(row)
    : [el('li', { class: 'empty' }, data.contests.length ? '조건에 맞는 대회가 없어요. 분야나 검색어를 바꿔 보세요.' : '아직 올라온 대회가 없어요.')]));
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
  $('board-date').textContent = day(data.today);
  const open = data.contests.filter((c) => !c.starts_on || c.starts_on <= data.today);
  // 교내대회를 먼저 놓치지 않도록 두 자리까지 칠판 위쪽에 둡니다.
  const school = open.filter((c) => c.kind === 'school').slice(0, 2);
  const soon = [...school, ...open.filter((c) => !school.includes(c)).slice(0, 5 - school.length)];
  $('soon').append(...(soon.length ? soon.map((c) => el('li', {}, el('a', { href: `/contest?id=${c.id}` },
    el('strong', {}, dday(c, data.today)), el('span', {}, c.title), c.kind === 'school' && el('em', {}, '교내'))))
    : [el('li', {}, '지금 접수 중인 대회가 없어요.')]));
  $('category').append(...[...new Set(data.contests.map((c) => c.category).filter(Boolean))].sort().map((c) => el('option', { value: c }, c)));
  render();
} catch (e) { $('list').replaceChildren(el('li', { class: 'empty' }, e.message)); }
