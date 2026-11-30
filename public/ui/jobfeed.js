// 모든 채용 출처를 하나의 목록으로. 한 쪽이 도착할 때마다 구독자에게 알린다(다 받을 때까지 기다리지 않는다).
import { api } from '../ui.js';
import { today } from '../logic.js';
import { fieldsOf, REGIONS } from './catalog.js';

const TTL = 30 * 60_000;
const MARK = /고졸|고등학교|특성화고|마이스터/;

export const SOURCE_NAMES = { public: '공공기관', mma: '병역일터', alio: '잡알리오', jobkorea: '잡코리아', saramin: '사람인', linkareer: '링커리어' };

/** 고졸 적합도: marked(고졸 대상이 분명) · open(고졸도 지원 가능해 보임) · other(조건 불명확·대상 아닐 수 있음) */
export function fromApi(j) {
  const marked = j.kind === 'public' ? j.focused : /고등학교|고졸/.test(j.edu || '') || MARK.test(j.title);
  return {
    id: j.id, source: j.kind, title: j.title, org: j.org, region: j.region || '', until: j.until || '',
    level: marked ? 'marked' : j.highSchool ? 'open' : 'other',
    fields: fieldsOf(`${j.title} ${j.industry} ${j.dept || ''}`),
    tags: [j.kind === 'mma' ? '산업기능요원' : j.type, j.edu].filter(Boolean), raw: j,
  };
}

export function fromCrawl(j) {
  return {
    id: `hiring-${j.key}`, source: j.source, title: j.title, org: j.org || '', region: j.region || '', until: j.until || '', untilText: j.untilText || '',
    // 잡알리오는 검색어 없이 읽은 전체 공고라, 제목에 표시가 없으면 대상 여부를 알 수 없다.
    level: j.focused ? 'marked' : j.source === 'alio' ? 'other' : 'open',
    fields: fieldsOf(j.title), tags: [j.kind && !/^[A-Z_]+$/.test(j.kind) ? j.kind : ''].filter(Boolean), raw: j,
  };
}

const normal = (s) => String(s || '').replace(/\(주\)|㈜|주식회사|\s|[[\]()·,]/g, '').toLowerCase();

/** 여러 사이트에 같은 공고가 올라온다. 회사와 제목이 같으면 먼저 온 것(공식 API 우선)을 남긴다. */
export function addUnique(map, items) {
  for (const item of items) {
    const key = `${normal(item.org)}|${normal(item.title)}`;
    const old = map.get(key);
    if (!old) map.set(key, item);
    else if (old.level !== 'marked' && item.level === 'marked') map.set(key, { ...old, level: 'marked' });
  }
}

export function filterJobs(items, { level = 'open', region = '전국', field = '전체', source = '전체', company = '', keyword = '', now = today() } = {}) {
  const word = keyword.trim().toLowerCase();
  return items.filter((j) => (!j.until || j.until >= now)
    && (level === 'all' || j.level === 'marked' || (level === 'open' && j.level === 'open'))
    && (region === '전국' || j.region.includes(region) || (!REGIONS.some((r) => j.region.includes(r)) && /전국/.test(j.region)))
    && (field === '전체' || j.fields.includes(field))
    && (source === '전체' || j.source === source)
    && (!company || normal(j.org).includes(normal(company)) || normal(j.title).includes(normal(company)))
    && (!word || `${j.title} ${j.org} ${j.region}`.toLowerCase().includes(word)));
}

export const sortJobs = (items, by = 'deadline') => [...items].sort((a, b) => (by === 'fit' && a.level !== b.level
  ? (a.level === 'marked' ? -1 : b.level === 'marked' ? 1 : a.level === 'open' ? -1 : 1)
  : (a.until || '9999').localeCompare(b.until || '9999')));

const feed = { map: new Map(), status: {}, done: 0, total: 0, started: 0 };
const listeners = new Set();
const emit = () => { for (const listener of listeners) listener(snapshot()); };
export const snapshot = () => ({ items: [...feed.map.values()], status: feed.status, done: feed.done, total: feed.total, loading: feed.done < feed.total });

function mark(source, patch) {
  feed.status[source] = { count: 0, state: 'loading', ...feed.status[source], ...patch };
}

async function pull(source, url, convert) {
  try {
    const data = await api(url);
    if (data.status && data.status !== 'ok') throw new Error(data.note);
    addUnique(feed.map, data.items.map(convert));
    mark(source, { count: (feed.status[source]?.count || 0) + data.items.length, state: 'ok' });
    return data;
  } catch (error) {
    mark(source, { state: feed.status[source]?.count ? 'ok' : 'failed', note: error.message });
    return null;
  } finally {
    feed.done++;
    emit();
  }
}

// 출처 하나 안에서는 차례로(사이트에 부담을 주지 않게), 출처끼리는 동시에.
async function apiSource(kind) {
  mark(kind, {});
  feed.total++;
  const first = await pull(kind, `/api/ext/jobs/page?kind=${kind}&page=1`, fromApi);
  if (!first) return;
  feed.total += first.pages - 1;
  for (let page = 2; page <= first.pages; page++) await pull(kind, `/api/ext/jobs/page?kind=${kind}&page=${page}`, fromApi);
}

async function crawlSource({ id, steps }) {
  mark(id, {});
  feed.total += steps;
  for (let step = 0; step < steps; step++) await pull(id, `/api/ext/hiring/page?source=${id}&step=${step}`, fromCrawl);
}

export function startFeed(force = false) {
  if (!force && Date.now() - feed.started < TTL) return;
  if (feed.done < feed.total) return;
  Object.assign(feed, { map: new Map(), status: {}, done: 0, total: 0, started: Date.now() });
  apiSource('public');
  apiSource('mma');
  api('/api/ext/hiring/sources').then(({ sources }) => sources.forEach(crawlSource)).catch(() => {});
}

/** 지금까지 받은 것을 바로 주고, 새로 도착할 때마다 다시 부른다. 화면에서 사라지면 stop(). */
export function subscribe(listener) {
  listeners.add(listener);
  startFeed();
  listener(snapshot());
  return () => listeners.delete(listener);
}

/** 화면 조각이 사라지면 저절로 구독을 끊는다. 몰려 오는 알림은 한 번으로 묶는다. */
export function watch(node, render, wait = 250) {
  let timer = null;
  let first = true;
  const stop = subscribe((data) => {
    if (!first && !node.isConnected) { stop(); return; }
    if (first) { first = false; render(data); return; }
    clearTimeout(timer);
    timer = setTimeout(() => { if (node.isConnected) render(snapshot()); }, wait);
  });
}
