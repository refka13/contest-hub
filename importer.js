// 콘테스트코리아 목록에서 대회 이름, 분야, 주최, 대상, 접수 기간, 원문 링크만 가져옵니다.
// 포스터와 상세 설명은 저작권 때문에 가져오지 않습니다.

const BASE = 'https://www.contestkorea.com/sub/';
// 미술, 음악, 영상, 오디션, 스포츠, 이름 짓기 공모는 일부러 뺐습니다.
const CATEGORIES = { '030110001': '문학·문예', '030310001': '학문·과학·IT', '031410001': '아이디어·건축·창업' };
const PAGES = 3;
const STUDENT = /누구나|중학생|고등학생|청소년/;
const DAY = 86_400_000;

export const todayKST = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" };
// HTML 태그를 지우고 글자만 남깁니다.
const clean = (s) => s.replace(/<[^>]*>/g, ' ')
  .replace(/&(?:#(\d{1,6})|(\w+));/g, (all, n, name) => (n ? String.fromCharCode(n) : ENTITIES[name] ?? all))
  .replace(/\s+/g, ' ').trim();
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// 목록에는 연도가 없어서(01.01~02.12) D-day로 마감 연도를 정합니다.
export function parsePeriod(period, dday, today) {
  const m = period.match(/(\d\d)\.(\d\d)\s*~\s*(\d\d)\.(\d\d)/);
  if (!m) return null;
  const [, sm, sd, em, ed] = m;
  const now = Date.parse(today);
  const n = dday.match(/D-(\d+)/);
  const expected = n ? now + Number(n[1]) * DAY : now;
  const year = Number(today.slice(0, 4));
  const ends = [year - 1, year, year + 1, year + 2]
    .map((y) => `${y}-${em}-${ed}`)
    .filter((d) => !Number.isNaN(Date.parse(d)) && iso(Date.parse(d)) === d)
    .sort((a, b) => Math.abs(Date.parse(a) - expected) - Math.abs(Date.parse(b) - expected))[0];
  if (!ends) return null;
  const endYear = Number(ends.slice(0, 4));
  const start = `${`${sm}${sd}` > `${em}${ed}` ? endYear - 1 : endYear}-${sm}-${sd}`;
  const validStart = !Number.isNaN(Date.parse(start)) && iso(Date.parse(start)) === start;
  return { starts_on: validStart ? start : null, ends_on: ends };
}

export function parseList(html, today) {
  const rows = [];
  const list = html.slice(Math.max(0, html.indexOf('list_style_2'))).replace(/<!--[\s\S]*?-->/g, '');
  for (const block of list.split('<div class="title">').slice(1)) {
    const pick = (re) => clean(block.match(re)?.[1] ?? '');
    const href = pick(/<a href="([^"]*)"/);
    const id = href.match(/str_no=(\d+)/)?.[1];
    const title = pick(/class="txt">([\s\S]*?)<\/a>/);
    const period = parsePeriod(pick(/class="step-1">([\s\S]*?)<\/span>/), pick(/class="day">([^<]*)/), today);
    if (!id || !title || !period || period.ends_on < today) continue;
    const afterLabel = (s) => s.replace(/^\S+\s*\.\s*/, '');
    const target = afterLabel(pick(/class="icon_2">([\s\S]*?)<\/li>/)).replace(/\s*,\s*/g, ', ').replace(/(, )?해당자 ▶/, '');
    if (!STUDENT.test(target)) continue;
    rows.push({
      kind: 'external', source_id: `contestkorea:${id}`, source_url: `${BASE}view.php?${href.split('?')[1]}`,
      title: title.slice(0, 200), category: pick(/class="category">([^<]*)/).replaceAll('•', '·'),
      host: afterLabel(pick(/class="icon_1">([\s\S]*?)<\/li>/)).slice(0, 200), target: target.slice(0, 200), ...period,
    });
  }
  return rows;
}

export async function fetchExternal() {
  const today = todayKST();
  const found = new Map();
  let listed = 0;
  const pages = Object.keys(CATEGORIES).flatMap((code) => Array.from({ length: PAGES }, (_, i) => [code, i + 1]));
  for (const [i, [code, page]] of pages.entries()) {
    if (i) await new Promise((r) => setTimeout(r, 1000)); // 상대 서버에 부담을 주지 않도록 1초씩 쉽니다.
    const res = await fetch(`${BASE}list.php?int_gbn=1&Txt_bcode=${code}&page=${page}`, {
      headers: { 'User-Agent': 'school-contest-list/0.1' }, signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`콘테스트코리아 응답 ${res.status}`);
    const html = await res.text();
    if (html.includes('list_style_2')) listed++;
    for (const row of parseList(html, today)) {
      if (Object.values(CATEGORIES).includes(row.category)) found.set(row.source_id, row);
    }
  }
  if (!listed || !found.size) throw new Error('목록을 읽지 못했어요. 사이트 구조가 바뀌었을 수 있어요.');
  const fetched_at = new Date().toISOString();
  return [...found.values()].map((r) => ({ ...r, fetched_at }));
}
