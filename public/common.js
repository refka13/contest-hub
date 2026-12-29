export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

export async function api(path, { method = 'GET', body, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method, headers: { ...(body && { 'Content-Type': 'application/json' }), ...headers },
      body: body && JSON.stringify(body),
    });
  } catch { throw new Error('서버 연결 실패. 인터넷 확인 후 다시 시도'); }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? '오류 발생'), { status: res.status });
  return data;
}

export const daysLeft = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
export function dday(c, today) {
  if (c.starts_on && c.starts_on > today) return '접수 전';
  const n = daysLeft(c.ends_on, today);
  return n < 0 ? '마감' : n === 0 ? '오늘 마감' : `D-${n}`;
}
export const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short' });
// 교내대회를 지금 신청할 수 없으면 그 까닭을 돌려줍니다.
export function applyBlock(c, today) {
  if (c.ends_on < today) return '신청 마감';
  if (c.starts_on && c.starts_on > today) return `${day(c.starts_on)}부터 신청 가능`;
  return c.capacity && c.applicants >= c.capacity ? '정원 마감' : '';
}
// 상을 큰 상(대통령상, 국무총리상, 장관상)과 나머지로 나눕니다. 교외대회의 상품(기프티콘, 숙박권 등)은 뺍니다.
const GOODS = /^상품$|상품권|기프티콘|숙박권|이용권/;
// 괄호 설명은 빼고, 문장으로 길게 적힌 상은 금액만 남깁니다. 금액도 없으면 원문에서 보게 합니다.
function shortAward(text) {
  const s = text.replace(/\s*\([^()]*\)/g, '').trim();
  if (!/니다/.test(s) && s.length <= 120) return s;
  const money = s.match(/\$[\d,]*\d|[\d,.]*\d\s*(?:억|천만|백만|만)\s*원/g);
  return money ? `상금 ${[...new Set(money)].join(', ')}` : '';
}
export function awards(c) {
  const text = c.kind === 'school' ? c.award : shortAward(c.award.replace(/상품\([^)]*\)/g, ''));
  const parts = text.split(', ').map((p) => p.trim()).filter((p) => p && (c.kind === 'school' || !GOODS.test(p)));
  const big = (p) => /대통령상|총리상|장관상/.test(p) && p.length <= 30;
  return { top: parts.filter(big), rest: parts.filter((p) => !big(p)) };
}
// 상금이나 상장이 아닌 특이한 상입니다. 글자 색을 다르게 보여 줍니다.
const SPECIAL = /국가대표|출전|면제|출간|연재|계약|투자|지원|채용|인턴|입학|연수|탐방|특전|등단|데뷔|특허|멘토링|(교육감|시장|도지사|총장|국회의원|의장)상/;
export const isSpecial = (part) => SPECIAL.test(part) && part.length <= 60;
export function awardLine(c) {
  const { top, rest } = awards(c);
  if (!top.length && !rest.length) return c.kind === 'school' ? '대회 페이지 확인' : '원문 확인';
  return el('span', {}, ...top.map((t) => el('strong', { class: 'big-award' }, t)),
    ...rest.flatMap((p, i) => [i > 0 && ', ', isSpecial(p) ? el('span', { class: 'special-award' }, p) : p]));
}
// "굿노벨 (GoodNovel)"처럼 괄호가 붙은 주최자는 이름만 남깁니다.
export const hostName = (c) => c.host.replace(/\s*\([^()]*\)/g, '').trim() || c.host;
export const kindName = (c) => (c.kind === 'school' ? '교내' : '교외');
// 분야마다 색을 다르게 합니다. 목록에 없는 분야(교내대회에서 직접 적은 것)는 기본색입니다.
const SUBJECT = [[/문학|글쓰기|국어|독서/, 'words'], [/과학|수학|IT|코딩|영어|학문/, 'science'], [/아이디어|창업|발명/, 'idea']];
export const subject = (name) => name && el('span', { class: `subject ${SUBJECT.find(([re]) => re.test(name))?.[1] ?? ''}` }, name);
export const tag = (c) => el('span', { class: `tag ${c.kind}` }, kindName(c));

// 포스터가 바뀌면 주소도 바뀌어서 예전 그림이 남지 않습니다.
export const poster = (c, alt) => c.poster && el('img', { class: 'poster', src: `/api/contests/${c.id}/poster?v=${c.poster}`, alt, loading: 'lazy' });

// 이름 대신 무작위 번호로 같은 브라우저인지만 구분합니다.
export function visitor() {
  try {
    let id = localStorage.getItem('visitor');
    if (!id) {
      const b = crypto.getRandomValues(new Uint8Array(16));
      id = [...b].map((x) => x.toString(16).padStart(2, '0')).join('').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
      localStorage.setItem('visitor', id);
    }
    return id;
  } catch { return null; }
}

// 목록에서 왔으면 보던 자리로, 링크로 바로 들어왔으면 목록 첫 화면으로 갑니다.
export function backLink() {
  return el('a', { class: 'back', href: '/', onclick: (e) => {
    if (history.length > 1 && document.referrer.startsWith(`${location.origin}/`)) { e.preventDefault(); history.back(); }
  } }, '← 뒤로가기');
}
