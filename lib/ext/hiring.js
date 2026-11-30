// 고졸 채용: 허용된 공개 목록 몇 곳에서 공고를 모아 마감일 순으로 보여 준다.
// 출처마다 상태(ok / blocked / failed)를 남기고, 한 곳이 깨져도 나머지는 계속 나온다.
import { htmlToText, politeFetcher } from '../polite.js';

const HOSTS = ['job.alio.go.kr', 'www.jobkorea.co.kr', 'www.saramin.co.kr', 'linkareer.com'];
const enc = encodeURIComponent;
const KEYWORD = '고졸';

// 읽은 것: 목록 한 페이지(검색어는 고정 '고졸', 지역·키워드 거르기는 포털 안에서 한다).
export const SOURCES = [
  { id: 'alio', label: '잡알리오(공공기관)', host: 'job.alio.go.kr', list: 'https://job.alio.go.kr/recruit.do' },
  { id: 'jobkorea', label: '잡코리아', host: 'www.jobkorea.co.kr', list: `https://www.jobkorea.co.kr/Search/?stext=${enc(KEYWORD)}` },
  { id: 'saramin', label: '사람인', host: 'www.saramin.co.kr', list: `https://www.saramin.co.kr/zf_user/search/recruit?searchword=${enc(KEYWORD)}` },
  { id: 'linkareer', label: '링커리어', host: 'linkareer.com', list: `https://linkareer.com/list/recruit?keyword=${enc(KEYWORD)}` },
];

// 확인했지만 읽지 않는 곳. 상태와 이유를 그대로 보여 준다.
export const SKIPPED = [
  { id: 'hifive', label: '하이파이브', status: 'blocked', note: 'robots.txt 가 주요 검색로봇에 동적 목록(*.do)을 막아 읽지 않음' },
  { id: 'work24', label: '고용24', status: 'failed', note: '확인한 목록 주소가 404 로 응답해 읽지 않음(주소 재확인 필요)' },
];

// 날짜 글자 → 'YYYY-MM-DD'. 연도가 없으면 기준일 근처의 연도를 고른다.
export function toIsoDate(text, now = new Date()) {
  const s = String(text || '');
  const full = s.match(/(\d{4})\D{1,3}(\d{1,2})\D{1,3}(\d{1,2})/);
  const short = s.match(/(\d{2})\.(\d{1,2})\.(\d{1,2})/);
  let y; let m; let d;
  if (full) [, y, m, d] = full.map(Number);
  else if (short) { y = 2000 + Number(short[1]); m = Number(short[2]); d = Number(short[3]); }
  else {
    const md = s.match(/(\d{1,2})\s*[/.]\s*(\d{1,2})/);
    if (!md) return null;
    m = Number(md[1]); d = Number(md[2]);
    y = now.getFullYear();
    // 기준일보다 반년 넘게 지났으면 다음 해 마감으로 본다.
    const cand = new Date(y, m - 1, d);
    if (cand < new Date(now.getTime() - 183 * 86400000)) y += 1;
  }
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// epoch 밀리초 → 'YYYY-MM-DD' (한국 시간 기준)
export function fromEpochKst(ms) {
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
}

const decodeEntities = (s) => htmlToText(s).replace(/\n+/g, ' ').trim();
const cells = (row) => [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
const rows = (html) => [...String(html || '').matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]);

// 잡알리오 목록: 표 한 줄 = 공고. 제목 칸의 링크에 idx 가 있다.
export function parseAlioList(html) {
  const out = [];
  for (const row of rows(html)) {
    const c = cells(row);
    const link = row.match(/href="\/?recruitview\.do\?idx=(\d+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link || c.length < 8) continue;
    const id = link[1];
    const title = decodeEntities(link[2]).replace(/\s*\(.*$/, '');
    out.push({
      id, title: title || decodeEntities(link[2]),
      org: decodeEntities(c[3]), region: decodeEntities(c[4]),
      kind: decodeEntities(c[5]), until: toIsoDate(decodeEntities(c[7])),
      untilText: decodeEntities(c[7]),
    });
  }
  return out;
}

// 잡코리아 검색: 카드(CardJob) 한 장 = 공고. 상세 링크는 Recruit/GI_Read/<번호>.
export function parseJobkoreaList(html) {
  const out = [];
  const parts = String(html || '').split('data-sentry-component="CardJob"').slice(1);
  for (const part of parts) {
    const m = part.match(/Recruit\/GI_Read\/(\d+)/);
    if (!m) continue;
    const anchors = [...part.matchAll(/<a\b[^>]*Recruit\/GI_Read\/\d+[^>]*>([\s\S]*?)<\/a>/gi)].map((x) => decodeEntities(x[1])).filter(Boolean);
    const title = anchors[0];
    if (!title) continue;
    const text = decodeEntities(part);
    const dateText = text.match(/(~\s*\d{1,2}[./]\d{1,2}[^\s|]*|\d{4}[.-]\d{1,2}[.-]\d{1,2}\s*~?|상시채용|채용시까지)/)?.[0] || '';
    out.push({
      id: m[1], title, org: anchors[1] || '', region: (text.match(/(서울|경기|인천|부산|대구|광주|대전|울산|세종|강원|충북|충남|전북|전남|경북|경남|제주)[^\s|]*/) || [''])[0],
      kind: '', until: toIsoDate(dateText), untilText: dateText,
    });
  }
  return out;
}

// 사람인 검색: 공고 한 장 = div.item_recruit (value = 공고 번호).
export function parseSaraminList(html) {
  const out = [];
  const parts = String(html || '').split('class="item_recruit"').slice(1);
  for (const part of parts) {
    const id = part.match(/^[^>]*value="(\d+)"/)?.[1];
    const titleAttr = part.match(/class="job_tit"[\s\S]*?<a[^>]*\btitle="([^"]+)"/)?.[1];
    if (!id || !titleAttr) continue;
    const org = decodeEntities(part.match(/class="corp_name"[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/)?.[1] || '');
    const dateText = decodeEntities(part.match(/class="job_date"[\s\S]*?<span class="date">([\s\S]*?)<\/span>/)?.[1] || '');
    const region = decodeEntities(part.match(/class="job_condition">\s*<span>([\s\S]*?)<\/span>/)?.[1] || '');
    out.push({
      id, title: decodeEntities(titleAttr), org, region,
      kind: '', until: toIsoDate(dateText), untilText: dateText,
    });
  }
  return out;
}

// 링커리어: 페이지에 들어 있는 Next.js 데이터(__NEXT_DATA__)의 Activity 항목을 읽는다.
export function parseLinkareerList(html) {
  const m = String(html || '').match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return [];
  let state;
  try { state = JSON.parse(m[1]).props.pageProps.__APOLLO_STATE__ || {}; } catch { return []; }
  return Object.keys(state)
    .filter((k) => k.startsWith('Activity:'))
    .map((k) => state[k])
    .filter((a) => a && a.id && a.title)
    .map((a) => ({
      id: String(a.id), title: String(a.title), org: String(a.organizationName || ''),
      region: (a.regions || []).map((r) => r && r.name).filter(Boolean).join(', '),
      kind: String(a.recruitType || ''), until: fromEpochKst(a.recruitCloseAt),
      untilText: Number.isFinite(a.recruitCloseAt) ? fromEpochKst(a.recruitCloseAt) : '',
    }));
}

const PARSERS = { alio: parseAlioList, jobkorea: parseJobkoreaList, saramin: parseSaraminList, linkareer: parseLinkareerList };
export { PARSERS };

// 개인 정보(전화·이메일)는 가린다.
export function maskPersonal(text) {
  return String(text || '')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '***@***')
    .replace(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, '***-****-****');
}

// 여러 출처를 하나로: 같은 출처·같은 번호는 한 번만, 마감일 빠른 순(모르는 날짜는 뒤로).
export function mergeItems(lists) {
  const seen = new Map();
  for (const { source, items } of lists) {
    for (const item of items) {
      const key = `${source}:${item.id}`;
      if (!seen.has(key)) seen.set(key, { ...item, source, key });
    }
  }
  return [...seen.values()].sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999') || a.title.localeCompare(b.title));
}

// 지역(글자 포함)과 키워드(제목·기관에 포함)로 거른다. 비어 있으면 거르지 않는다.
export function filterItems(items, { region = '', q = '' } = {}) {
  const r = String(region).trim();
  const k = String(q).trim().toLowerCase();
  return items.filter((it) => (!r || it.region.includes(r)) && (!k || `${it.title} ${it.org}`.toLowerCase().includes(k)));
}

// 상세 글: 제목이 나오는 자리부터 읽을 만큼만. 제목을 못 찾으면 상세를 보이지 않는다.
export function detailText(html, title, limit = 2500, source = '') {
  // 사람인 본문은 따로 불러오는 방식이라 페이지 글은 메뉴뿐이다. 대신 페이지가 담고 있는 요약(meta description)을 쓴다.
  if (source === 'saramin') {
    const summary = String(html || '').match(/<meta\s+name="description"\s+content="([^"]*)"/i)?.[1];
    return summary ? maskPersonal(htmlToText(summary).replace(/,\s*(?=(경력|학력|마감일|홈페이지|면접|연봉|월급|급여)[:\s])/g, '\n')).trim() : '';
  }
  const text = htmlToText(String(html || '').replace(/<(header|nav|footer)[\s\S]*?<\/\1>/gi, ' '));
  let at = title ? text.indexOf(title) : -1;
  if (at < 0) return '';
  // 제목 바로 뒤에 붙는 안내·메뉴를 건너뛰고 공고 항목이 시작하는 곳부터 보여 준다.
  const start = { linkareer: '기업형태', jobkorea: '모집요강' }[source];
  const body = start ? text.indexOf(start, at) : -1;
  if (body > at) at = body;
  return maskPersonal(text.slice(at, at + limit)).trim();
}

/** 제목에 고졸 대상이라고 적힌 공고. 사이트의 '고졸' 검색 결과에는 대상이 아닌 공고도 섞인다. */
export const saysHighSchool = (title) => /고졸|고등학교|특성화고|마이스터고/.test(String(title || ''));

// 상세 페이지 주소: 출처별 번호 형식만 허용한다(목록에서 받은 번호를 그대로 붙이지 않는다).
export function detailUrl(source, id) {
  if (!/^\d{1,12}$/.test(String(id))) return null;
  if (source === 'alio') return `https://job.alio.go.kr/recruitview.do?idx=${id}`;
  if (source === 'jobkorea') return `https://www.jobkorea.co.kr/Recruit/GI_Read/${id}`;
  if (source === 'saramin') return `https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=${id}`;
  if (source === 'linkareer') return `https://linkareer.com/activity/${id}`;
  return null;
}

// 원문 주소(출처 표시용): 상세 주소와 같다.
export const sourceLink = detailUrl;

const LABEL = Object.fromEntries([...SOURCES, ...SKIPPED].map((s) => [s.id, s.label]));
const errorStatus = (error) => (error.blocked ? 'blocked' : 'failed');

// 출처 하나를 읽는다. 실패는 상태로만 돌려주고 던지지 않는다.
async function readSource(source, fetchPage) {
  try {
    const html = await fetchPage(source.list);
    const items = PARSERS[source.id](html);
    if (!items.length) return { source: source.id, status: 'failed', note: '목록에서 공고를 찾지 못함(화면 구조가 바뀌었을 수 있어요)', items: [] };
    return { source: source.id, status: 'ok', note: `${items.length}건`, items };
  } catch (error) {
    return { source: source.id, status: errorStatus(error), note: error.message, items: [] };
  }
}

// 출처별로 읽을 쪽 목록: [검색어, 쪽 번호]. 확인해 보니 링커리어는 검색어를 무시해 쪽만 넘긴다.
const COMMON = [['고졸', 1], ['고졸', 2], ['고졸', 3], ['특성화고', 1], ['마이스터고', 1], ['생산직 신입', 1]];
export const PLAN = {
  alio: [['', 1], ['', 2], ['', 3]],
  jobkorea: COMMON,
  saramin: COMMON,
  linkareer: [['고졸', 1], ['고졸', 2], ['고졸', 3]],
};

export function pageUrl(source, keyword, page) {
  const n = Number(page);
  if (source === 'alio') return `https://job.alio.go.kr/recruit.do?pageNo=${n}`;
  if (source === 'jobkorea') return `https://www.jobkorea.co.kr/Search/?stext=${enc(keyword)}&Page_No=${n}`;
  if (source === 'saramin') return `https://www.saramin.co.kr/zf_user/search/recruit?searchword=${enc(keyword)}&recruitPage=${n}&recruitPageCount=40`;
  if (source === 'linkareer') return `https://linkareer.com/list/recruit?keyword=${enc(keyword)}&page=${n}`;
  return null;
}

const shown = (source, it) => ({
  key: `${source}:${it.id}`, source, sourceLabel: LABEL[source], id: it.id, title: it.title, org: it.org,
  region: it.region, kind: it.kind, until: it.until, untilText: it.untilText, link: sourceLink(source, it.id), focused: saysHighSchool(it.title),
});

export default {
  id: 'hiring',
  label: '고졸 채용',
  hosts: HOSTS,
  routes: {
    // GET /api/ext/hiring/page?source=saramin&step=0 → 그 출처의 한 쪽
    async page(query, ctx) {
      const source = SOURCES.find((x) => x.id === query.source);
      const step = Number(query.step) || 0;
      if (!source || !PLAN[source.id][step]) throw new Error('없는 쪽이에요');
      const [keyword, page] = PLAN[source.id][step];
      const read = await readSource({ ...source, list: pageUrl(source.id, keyword, page) }, ctx.fetchPage);
      return {
        source: source.id, label: source.label, status: read.status, note: read.note, step, steps: PLAN[source.id].length,
        items: read.items.map((it) => shown(source.id, it)),
      };
    },
    sources: async () => ({ sources: SOURCES.map((x) => ({ id: x.id, label: x.label, steps: PLAN[x.id].length })), skipped: SKIPPED }),
    // GET /api/ext/hiring/list?region=&q=  → 출처별 상태 + 공고 목록
    async list(query, ctx) {
      const results = await Promise.allSettled(SOURCES.map((s) => readSource(s, ctx.fetchPage)));
      const lists = results.map((r) => (r.status === 'fulfilled' ? r.value : { source: 'unknown', status: 'failed', note: '알 수 없는 오류', items: [] }));
      const sources = [...lists.map((l) => ({ id: l.source, label: LABEL[l.source], status: l.status, note: l.note, count: l.items.length })),
        ...SKIPPED.map((s) => ({ id: s.id, label: s.label, status: s.status, note: s.note, count: 0 }))];
      const merged = mergeItems(lists.map((l) => ({ source: l.source, items: l.items })));
      const items = filterItems(merged, { region: query.region, q: query.q }).map((it) => ({
        key: it.key, source: it.source, sourceLabel: LABEL[it.source], id: it.id, title: it.title, org: it.org,
        region: it.region, kind: it.kind, until: it.until, untilText: it.untilText, link: sourceLink(it.source, it.id), focused: saysHighSchool(it.title),
      }));
      return { sources, items, checkedAt: new Date().toISOString() };
    },
    // GET /api/ext/hiring/detail?source=alio&id=123&title=...  → 상세 글(허용된 출처만)
    async detail(query, ctx) {
      const source = SOURCES.find((s) => s.id === query.source);
      const url = source && detailUrl(source.id, query.id);
      if (!url) throw new Error('상세를 열 수 없는 공고예요');
      const html = await ctx.fetchPage(url);
      const text = detailText(html, query.title || '', 2500, source.id);
      return { source: source.id, link: url, text, note: text ? '' : '상세 글을 찾지 못해 원문으로 보세요' };
    },
  },
};
