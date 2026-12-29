import { GUIDES } from './guides.js';

// 콘테스트코리아에서 대회 이름, 분야, 주최, 대상, 접수 기간, 시상내역, 참가비, 접수 방법, 양식 파일 이름, 원문 링크만 가져옵니다.
// 포스터와 상세 설명은 저작권 때문에 가져오지 않습니다.

const BASE = 'https://www.contestkorea.com/sub/';
// 미술, 음악, 영상, 오디션, 스포츠, 이름 짓기 공모는 일부러 뺐습니다.
const CATEGORIES = { '030110001': '문학·문예', '030310001': '학문·과학·IT', '031410001': '아이디어·건축·창업' };
const PAGES = 3;
// 고등학생이 나갈 수 있는 대회만 가져옵니다.
const STUDENT = /누구나|고등학생|청소년/;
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

// "상금(총상금 : 2,250만원 / 1위 : 300만원)"을 "총상금 2,250만원, 1위 300만원"으로 줄입니다.
export function parseAward(html) {
  const s = clean(html.replace(/<!--[\s\S]*?-->/g, '').match(/<th[^>]*>\s*시상내역\s*<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/)?.[1] ?? '');
  const money = s.match(/^(상금[^(]*)\((.*)\)$/);
  if (!money) return s.replace(/^기타\s*:\s*/, '').slice(0, 200);
  const parts = money[2].split('/').map((p) => p.replace(/\s*:\s*/, ' ').trim()).filter((p) => p && !/(^|\s)-$/.test(p));
  if (money[1].includes('상품')) parts.push('상품');
  return (parts.join(', ') || money[1].trim()).slice(0, 200);
}

// 상세 설명에서 대통령상, 국무총리상, 우리나라 부처 장관상이 있는지만 찾습니다. 외국 장관상은 세지 않습니다.
const MINISTRY = '교육부|과학기술정보통신부|과기정통부|문화체육관광부|문체부|행정안전부|환경부|기후에너지환경부|여성가족부|성평등가족부|보건복지부|산업통상자원부|산업통상부|중소벤처기업부|농림축산식품부|해양수산부|국토교통부|통일부|외교부|법무부|국방부|고용노동부|기획재정부|재정경제부|국가보훈부';
export function parseTopAwards(html) {
  const from = html.indexOf('view_detail_area');
  if (from < 0) return [];
  // 뒤에 나오는 다른 대회 목록은 빼고, 이 대회 설명만 봅니다.
  const end = html.indexOf('class="list_style_2"', from);
  const s = clean(html.slice(from, end < 0 ? undefined : end));
  const found = [];
  if (/대통령상/.test(s)) found.push('대통령상');
  if (/(?<!부)총리상/.test(s)) found.push('국무총리상');
  for (const m of s.matchAll(new RegExp(`(${MINISTRY})\\s*장관상`, 'g'))) found.push(`${m[1]} 장관상`);
  return [...new Set(found)].slice(0, 3);
}

const cell = (html, name) => clean(html.match(new RegExp(`<th[^>]*>\\s*${name}\\s*</th>\\s*<td[^>]*>([\\s\\S]*?)</td>`))?.[1] ?? '');
// 소개와 "참가비: 무료", "접수 방법: 온라인" 줄, 제출할 것과 "양식: …" 줄을 만듭니다.
export function parseGuide(html, id) {
  const page = html.replace(/<!--[\s\S]*?-->/g, '');
  const [intro = '', items = '', form = ''] = GUIDES[id] ?? [];
  const fee = cell(page, '참가비용').replace(/^무료.*/, '무료').replace(/^유료 접수\s*\((.+?)\)\s*부터.*/, '$1부터').slice(0, 60);
  const how = cell(page, '접수방법').replace(/접수/g, '').replace(/\s+,/g, ',').trim().slice(0, 60);
  const from = page.indexOf('view_detail_area');
  const files = from < 0 ? [] : [...page.slice(from).matchAll(/<a[^>]*href="file_dn\.php[^"]*"[^>]*>([^<]+)/g)]
    .map((m) => clean(m[1]).normalize('NFC')).filter((f) => /양식|서식|신청서|form|원고/i.test(f) && !/요강|공고문/.test(f));
  const need = form || (files.length ? `${files.join(', ').slice(0, 200)} (원문 첨부파일)` : '');
  return {
    summary: [intro, fee && `참가비: ${fee}`, how && `접수 방법: ${how}`].filter(Boolean).join('\n'),
    submit_items: [items, need && `양식: ${need}`].filter(Boolean).join('\n'),
  };
}

// 이미 가져온 대회도 guides.js의 글을 고치면 다음에 가져올 때 새 글로 바뀝니다.
export function refreshGuide(id, { summary, submit_items }) {
  if (!GUIDES[id]) return { summary, submit_items };
  const [intro, items, form] = GUIDES[id];
  const keep = (text, label) => text.split('\n').filter((line) => label.test(line));
  return {
    summary: [intro, ...keep(summary, /^(참가비|접수 방법): /)].filter(Boolean).join('\n'),
    submit_items: [items, ...(form ? [`양식: ${form}`] : keep(submit_items, /^양식: /))].filter(Boolean).join('\n'),
  };
}

const pause = () => new Promise((r) => setTimeout(r, 1000)); // 상대 서버에 부담을 주지 않도록 1초씩 쉽니다.
async function getPage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'school-contest-list/0.1' }, signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`콘테스트코리아 응답 ${res.status}`);
  return res.text();
}

// known: 이미 상과 소개를 알고 있는 대회(source_id → 대회). 모르는 대회만 원문 페이지를 한 번 읽습니다.
export async function fetchExternal(known = new Map()) {
  const today = todayKST();
  const found = new Map();
  let listed = 0;
  const pages = Object.keys(CATEGORIES).flatMap((code) => Array.from({ length: PAGES }, (_, i) => [code, i + 1]));
  for (const [i, [code, page]] of pages.entries()) {
    if (i) await pause();
    const html = await getPage(`${BASE}list.php?int_gbn=1&Txt_bcode=${code}&page=${page}`);
    if (html.includes('list_style_2')) listed++;
    for (const row of parseList(html, today)) {
      if (Object.values(CATEGORIES).includes(row.category)) found.set(row.source_id, row);
    }
  }
  if (!listed || !found.size) throw new Error('목록 읽기 실패. 사이트 구조 변경 가능성 있음');
  for (const row of found.values()) {
    const { award = '', summary = '', submit_items = '' } = known.get(row.source_id) ?? {};
    Object.assign(row, { award, ...refreshGuide(row.source_id.split(':')[1], { summary, submit_items }) });
    if (award && summary) continue;
    await pause();
    // 한 대회를 못 읽어도 나머지는 계속 가져오고, 다음 날 다시 시도합니다.
    try {
      const html = await getPage(row.source_url);
      row.award = [...parseTopAwards(html), parseAward(html)].filter(Boolean).join(', ');
      Object.assign(row, parseGuide(html, row.source_id.split(':')[1]));
    } catch (e) { console.error('대회 정보를 못 읽음:', row.source_id, e.message); }
  }
  const fetched_at = new Date().toISOString();
  return [...found.values()].map((r) => ({ ...r, fetched_at }));
}
