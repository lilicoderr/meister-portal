// 크롤링은 반드시 이 파일을 거친다: robots.txt 를 지키고, 사이트마다 천천히, 허용한 도메인만, 로그인·쿠키 없이.
const UA = 'meister-portal/0.2 (personal study planner; low-frequency)';
const AGENT = 'meister-portal';
const GAP_MS = 1500;
const MAX_BYTES = 3_000_000;
const TTL_MS = 6 * 3600_000;

/** robots.txt → 우리에게 적용되는 규칙. 우리 이름 묶음이 없으면 '*' 묶음. */
export function parseRobots(text, agent = AGENT) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const [field, value] = [m[1].toLowerCase(), m[2].trim()];
    if (field === 'user-agent') {
      if (!lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (current && (field === 'allow' || field === 'disallow') && value) current.rules.push({ allow: field === 'allow', path: value });
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.toLowerCase().includes(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes('*'))).flatMap((g) => g.rules);
}

/** 가장 긴(구체적인) 규칙이 이긴다. 같으면 허용. */
export function allowed(rules, pathAndQuery) {
  let best = null;
  for (const rule of rules) {
    const end = rule.path.endsWith('$');
    const pattern = (end ? rule.path.slice(0, -1) : rule.path).split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
    if (!new RegExp(`^${pattern}${end ? '$' : ''}`).test(pathAndQuery)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule;
  }
  return best ? best.allow : true;
}

const robots = new Map();
const queues = new Map();
const pages = new Map();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function inTurn(host, task) {
  const run = (queues.get(host) || Promise.resolve()).then(async () => {
    try { return await task(); } finally { await sleep(GAP_MS); }
  });
  queues.set(host, run.catch(() => {}));
  return run;
}

async function raw(url, init, fetchImpl) {
  return fetchImpl(url, { ...init, redirect: 'manual', headers: { 'user-agent': UA, ...init.headers }, signal: AbortSignal.timeout(20000) });
}

async function rulesFor(origin, fetchImpl) {
  const hit = robots.get(origin);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rules;
  const res = await inTurn(new URL(origin).host, () => raw(`${origin}/robots.txt`, {}, fetchImpl));
  let rules;
  if (res.status >= 500) throw new Error('robots.txt 를 확인할 수 없어 읽지 않았어요');
  // 파일이 없거나(4xx) 다른 곳으로 보내면 규칙이 없는 것으로 본다. HTML 이 오면 robots 파일이 아니다.
  else if (res.status !== 200) rules = [];
  else rules = parseRobots(await res.text());
  robots.set(origin, { at: Date.now(), rules });
  return rules;
}

const decode = (bytes, type) => {
  const declared = type.match(/charset=["']?([\w-]+)/i)?.[1] || new TextDecoder().decode(bytes.slice(0, 2000)).match(/charset=["']?([\w-]+)/i)?.[1];
  try { return new TextDecoder(declared || 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
};

/**
 * hosts: 이 기능이 읽어도 되는 도메인 목록(정확한 이름). 목록 밖이면 거절한다.
 * 돌려주는 함수 fetchPage(url, {method, body, headers}) → 본문 문자열.
 * 쿠키·인증 헤더는 보낼 수 없고, robots.txt 가 막은 주소와 로그인·캡차 화면은 오류가 된다.
 */
export function politeFetcher(hosts, { fetchImpl = fetch, cacheMs = TTL_MS } = {}) {
  return async function fetchPage(url, { method = 'GET', body, headers = {} } = {}) {
    if (Object.keys(headers).some((h) => /^(cookie|authorization)$/i.test(h))) throw new Error('쿠키·인증 헤더는 보낼 수 없어요');
    if (!['GET', 'POST'].includes(method)) throw new Error('GET, POST 만 돼요');
    let target = new URL(url);
    const key = `${method} ${target.href} ${body || ''}`;
    const hit = pages.get(key);
    if (hit && Date.now() - hit.at < cacheMs) return hit.text;
    for (let hop = 0; hop < 4; hop++) {
      if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error('웹 주소만 읽어요');
      if (!hosts.includes(target.hostname)) throw new Error(`허용하지 않은 주소예요: ${target.hostname}`);
      if (!allowed(await rulesFor(target.origin, fetchImpl), target.pathname + target.search)) {
        throw Object.assign(new Error(`${target.hostname} 이 이 주소의 자동 수집을 막아요(robots.txt)`), { blocked: true });
      }
      const res = await inTurn(target.host, () => raw(target.href, { method, body, headers }, fetchImpl));
      if (res.status >= 300 && res.status < 400) {
        target = new URL(res.headers.get('location'), target);
        if (/login|signin|auth/i.test(target.pathname)) throw Object.assign(new Error('로그인이 필요한 페이지라 읽지 않아요'), { blocked: true });
        method = 'GET';
        body = undefined;
        continue;
      }
      if ([401, 403, 429].includes(res.status)) throw Object.assign(new Error(`사이트가 거절했어요(HTTP ${res.status})`), { blocked: true });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length > MAX_BYTES) throw new Error('페이지가 너무 커요');
      const text = decode(bytes, res.headers.get('content-type') || '');
      if (/g-recaptcha|h-captcha|cf-challenge|자동\s*입력\s*방지/i.test(text) && text.length < 30000) throw Object.assign(new Error('사람 확인(캡차) 화면이라 읽지 않아요'), { blocked: true });
      if (pages.size > 300) pages.clear();
      pages.set(key, { at: Date.now(), text });
      return text;
    }
    throw new Error('주소가 계속 바뀌어요');
  };
}

const NAMED = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&', middot: '·' };

/** HTML 조각 → 읽을 수 있는 글자(태그 제거, 문자 참조 해석, 줄바꿈 유지) */
export function htmlToText(html) {
  return String(html || '')
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h[1-6]|dd|dt)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|nbsp|amp|middot));/gi, (m, hex, dec, name) => {
      if (name) return NAMED[name.toLowerCase()];
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code === 13 ? '' : code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/[ \t\r\f]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
