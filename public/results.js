import { api, backLink, el, hostName } from './common.js';

const page = document.getElementById('page');
const id = new URLSearchParams(location.search).get('id');
const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

// "최우수상: 김하나"처럼 쓴 줄은 상과 이름으로 나눕니다.
function winners(text) {
  return el('dl', {}, ...lines(text).flatMap((line) => {
    const [, award, names] = line.match(/^([^:：]+)[:：]\s*(.+)$/) ?? [, '수상', line];
    return [el('dt', {}, award.trim()), el('dd', {}, names)];
  }));
}
const result = (c) => el('section', { class: 'result' }, el('h2', {}, el('a', { href: `/contest?id=${c.id}` }, c.title)), c.host && el('p', { class: 'muted' }, hostName(c)),
  c.winners && el('h3', {}, '수상'), c.winners && winners(c.winners),
  c.selected && el('h3', {}, '선정된 사람'), c.selected && el('ul', { class: 'names' }, ...lines(c.selected).map((n) => el('li', {}, n))));

try {
  const { results } = await api('/results');
  const shown = id ? results.filter((c) => c.id === id) : results;
  page.replaceChildren(...[backLink(), el('h1', {}, '교내대회 결과'),
    ...(shown.length ? shown.map(result) : [el('p', { class: 'muted' }, '올라온 결과 없음')]),
    id && el('p', {}, el('a', { href: '/results' }, '다른 대회 결과 보기'))].filter(Boolean));
} catch (e) { page.replaceChildren(backLink(), el('h1', {}, e.message)); }
