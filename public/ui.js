// 화면 도우미와 브라우저 저장소. 외부에서 온 글자는 항상 textContent 로만 넣는다(HTML 로 해석하지 않는다).
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node[key] = value;
    else if (key === 'class') node.className = value;
    // aria-*, role 은 속성으로 넣어야 한다(객체 속성으로 넣으면 화면 읽기 도구에 전달되지 않는다).
    else if (key.includes('-') || key === 'role') { if (value !== undefined && value !== false) node.setAttribute(key, String(value)); }
    else if (value !== undefined && value !== false) node[key] = value;
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const EMPTY = { grades: ['기능사'], myRounds: [], school: null, savedVol: [], savedJobs: [], custom: [], certs: [], volLogs: [], volGoal: 40, official1365: null, targets: [], profile: {}, writer: {}, jobView: {}, essays: [], watch: { jongmok: '', region: '' } };
const KEY = 'meister-portal';
let data;
try { data = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { data = { ...EMPTY }; }
export const store = data;
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { alert('저장 공간을 쓸 수 없어요. 내 스펙 탭에서 파일로 백업하세요.'); }
}
export function restore(text) {
  const parsed = JSON.parse(text);
  for (const key of Object.keys(EMPTY)) {
    if (parsed[key] !== undefined && Array.isArray(parsed[key]) === Array.isArray(EMPTY[key])) store[key] = parsed[key];
  }
  save();
}

export async function api(path, { action = false } = {}) {
  const res = await fetch(path, action ? { method: 'POST', headers: { 'x-meister': '1' } } : undefined);
  const body = await res.json();
  if (!res.ok) throw Object.assign(new Error(body.error || `HTTP ${res.status}`), { needsApproval: body.needsApproval });
  return body;
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const link = (href, text, cls = 'ghost') => el('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, text);

/** 목록을 불러오는 동안·실패했을 때·비었을 때를 같은 모양으로 보여 준다. */
export async function loadInto(box, task, render, onError) {
  box.replaceChildren(el('p', { class: 'sub' }, '불러오는 중…'));
  try {
    const nodes = [await render(await task())].flat();
    box.replaceChildren(...(nodes.length ? nodes : [el('p', { class: 'sub' }, '해당하는 항목이 없어요.')]));
  } catch (error) {
    box.replaceChildren(onError?.(error) || el('div', { class: 'card warn' }, `불러오지 못했어요: ${error.message}`));
  }
}
