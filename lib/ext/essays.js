// 합격 자기소개서(링커리어 공개 페이지). 로그인 없이 보이는 /cover-letter 페이지만 읽는다.
// 회사 이름은 사이트의 검색으로 거르고 쪽을 넘긴다. 글은 원문 그대로 주고, 이메일·전화번호만 가린다.
const SOURCE = '링커리어';
const SEARCH = 'https://linkareer.com/cover-letter/search?sort=PASSED_AT';
/** field: organizationName(회사 이름이 같은 것) 또는 keyword(넓게) */
export const listUrl = (field, value, page = 1) => `${SEARCH}&${field}=${encodeURIComponent(value)}&page=${page}`;
const detailUrl = (id) => `https://linkareer.com/cover-letter/${id}`;
const SCOPE = '링커리어에 공개된 합격 자기소개서예요. 고졸 전형이 아닌 글도 섞여 있으니 직무를 확인하세요.';
const KST_MS = 9 * 3600_000;

const clean = (value, max = 120) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (value) => clean(value, 200).replace(/\s/g, '').toLowerCase();

/** 페이지 HTML 안의 Next.js 데이터 → 객체. 없거나 깨졌으면 null. */
export function nextData(html) {
  const match = String(html || '').match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

const stateOf = (html) => nextData(html)?.props?.pageProps?.__APOLLO_STATE__ || {};

/** 이메일과 전화번호를 가린다. 나머지 숫자(점수, 연도 등)는 그대로 둔다. */
export function maskContact(text) {
  return String(text ?? '')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[이메일 가림]')
    .replace(/(?<!\d)(?:\+82[-.\s]?1\d|01\d|0\d{1,2})[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)/g, '[전화번호 가림]');
}

/** 합격 시기(KST) → 'YYYY-MM-DD' */
const kstDate = (ms) => new Date(ms + KST_MS).toISOString().slice(0, 10);

/** 목록의 짧은 글(content 길이 표시 중 가장 긴 것) */
function snippetOf(entry) {
  let best = '';
  let bestLen = -1;
  for (const [key, value] of Object.entries(entry)) {
    const m = key.match(/^content\(\{"length":(\d+)\}\)$/);
    if (m && typeof value === 'string' && Number(m[1]) > bestLen) { best = value; bestLen = Number(m[1]); }
  }
  return maskContact(best);
}

const titleOf = (company, role) => (role ? `${company} · ${role}` : company);

function briefOf(entry) {
  const id = String(entry.id ?? '');
  const company = clean(entry.organizationName);
  if (!/^\d{1,12}$/.test(id) || !company) return null;
  const passedAt = Number(entry.passedAt);
  const date = Number.isFinite(passedAt) && passedAt > 0 ? kstDate(passedAt) : '';
  const role = clean(entry.role);
  return {
    id,
    source: SOURCE,
    title: maskContact(titleOf(company, role)),
    company,
    role,
    passed: date.slice(0, 7),
    year: date.slice(0, 4),
    snippet: snippetOf(entry),
    url: detailUrl(id),
  };
}

/** 목록 페이지 → 글 요약들(회사 이름이 있는 것만) */
export function parseCoverLetterList(html) {
  const state = stateOf(html);
  return Object.entries(state)
    .filter(([key]) => /^CoverLetter:\d+$/.test(key))
    .map(([, entry]) => briefOf(entry))
    .filter(Boolean);
}

/** 회사 이름(공백·대소문자 무시, 포함)과 합격 연도로 거른다. */
export function filterBriefs(items, { company = '', year = '' } = {}) {
  const want = norm(company);
  return items.filter((item) => (!want || norm(item.company).includes(want)) && (!year || item.year === String(year)));
}

/** 글 페이지 → 글 한 편(원문 그대로, 연락처만 가림). 없으면 null. */
export function parseCoverLetterDetail(html, id) {
  const entry = stateOf(html)[`CoverLetter:${id}`];
  if (!entry || typeof entry.content !== 'string' || !entry.content.trim()) return null;
  const brief = briefOf({ ...entry, id: String(id) });
  if (!brief) return null;
  return { ...brief, text: maskContact(entry.content) };
}

export default {
  id: 'essays',
  label: '합격 후기',
  hosts: ['linkareer.com'],
  routes: {
    // GET /api/ext/essays/list?q=회사&year=2026
    async list(query, ctx) {
      const company = clean(query.q, 60);
      const year = /^\d{4}$/.test(query.year || '') ? query.year : '';
      if (!company) return { items: [], scope: SCOPE, note: '회사 이름을 넣어 주세요.' };
      const page = Math.min(30, Math.max(1, Number.parseInt(query.page, 10) || 1));
      try {
        // 회사 이름 검색을 먼저 하고, 첫 쪽에 하나도 없으면 넓은 검색에서 이름이 포함된 것만 남긴다.
        let field = query.field === 'keyword' ? 'keyword' : 'organizationName';
        let found = parseCoverLetterList(await ctx.fetchPage(listUrl(field, company, page)));
        if (field === 'organizationName' && page === 1 && !filterBriefs(found, { company }).length) {
          field = 'keyword';
          found = parseCoverLetterList(await ctx.fetchPage(listUrl(field, company, page)));
        }
        const items = filterBriefs(found, { company, year });
        // 최신순 목록이라, 찾는 연도보다 오래된 글이 나왔으면 더 넘길 필요가 없다.
        const more = found.length >= 20 && !(year && found.some((x) => x.year && x.year < year));
        return { items, field, page, more, scope: SCOPE, note: items.length ? '' : more ? '이 쪽에는 맞는 글이 없어요. 더 보기를 눌러 보세요.' : '맞는 글이 없어요.' };
      } catch (error) {
        return { items: [], scope: SCOPE, note: `가져오지 못했어요: ${error.message}`, blocked: Boolean(error.blocked) };
      }
    },
    // GET /api/ext/essays/detail?id=14201
    async detail(query, ctx) {
      const id = String(query.id || '');
      if (!/^\d{1,12}$/.test(id)) throw new Error('글 번호가 올바르지 않아요');
      const found = parseCoverLetterDetail(await ctx.fetchPage(detailUrl(id)), id);
      if (!found) throw new Error('글을 찾지 못했어요(삭제되었거나 공개되지 않은 글)');
      return found;
    },
  },
};
