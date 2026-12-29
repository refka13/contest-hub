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
  } catch { throw new Error('서버에 연결하지 못했어요. 인터넷을 확인하고 다시 시도해 주세요.'); }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? '문제가 생겼어요.'), { status: res.status });
  return data;
}

export const daysLeft = (date, today) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
export function dday(c, today) {
  if (c.starts_on && c.starts_on > today) return '접수 전';
  const n = daysLeft(c.ends_on, today);
  return n < 0 ? '마감' : n === 0 ? '오늘 마감' : `D-${n}`;
}
export const day = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('ko-KR', { timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short' });
export const kindName = (c) => (c.kind === 'school' ? '교내' : '교외');
export const tag = (c) => el('span', { class: `tag ${c.kind}` }, kindName(c));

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
