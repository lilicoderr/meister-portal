// 대회·장학: 마이스터고 학생이 놓치면 안 되는 공지를 허용된 공식 게시판에서 모은다.
// 출처마다 따로 가져오고, 하나가 실패해도 나머지는 보인다. 로그인·캡차 페이지는 읽지 않는다.
import { htmlToText } from '../polite.js';

const MEISTER = 'https://meister.hrdkorea.or.kr';
const KOSAF = 'https://www.kosaf.go.kr';

// 출처: 허용 확인(robots.txt 전체 허용, 목록이 로그인 없이 보임)된 게시판만 넣는다.
export const SOURCES = {
  'meister-skill': { name: '마이스터넷 기능경기 공지', url: `${MEISTER}/bbs/5/1/1/20160429084837254100_list.do?page=1&pageCount=20`, parse: 'meister', keep: /.*/ },
  'meister-contest': { name: '마이스터넷 민간 대회공고', url: `${MEISTER}/bbs/3/5/2/20190429102109660100_list.do?page=1&pageCount=20`, parse: 'meister', keep: /.*/ },
  kosaf: { name: '한국장학재단 공지', url: `${KOSAF}/ko/notice.do`, parse: 'kosaf', keep: /장학|고졸|특성화|마이스터|직업|취업|현장실습|후학습|기부/ },
};

const clean = (html) => htmlToText(html).replace(/\s+/g, ' ').trim();

/** 개인 연락처·이메일을 가린다(목록·본문 모두). */
export function maskPII(text) {
  return String(text)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '***@***')
    .replace(/\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, '010-****-****')
    .replace(/\b0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}\b/g, '***-****-****');
}

/** 날짜 문자열 → YYYY-MM-DD. "2026-11-26 13:10:10.0", "2026.11.30", "2026/11/12" 모두 된다. 없으면 null. */
export function normalizeDate(text) {
  const m = String(text || '').match(/(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null;
}

const rowsOf = (html) => [...String(html).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]);
const cellsOf = (row) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
const hrefOf = (fragment) => fragment.match(/<a[^>]*href="([^"]+)"/i)?.[1]?.replace(/&amp;/g, '&');

/** 마이스터넷 게시판 목록: 태그, 제목, 부서, 날짜, 조회수. 상세 주소는 article_id 로 만든다. */
export function parseMeister(html, base = MEISTER) {
  const items = [];
  for (const row of rowsOf(html)) {
    const cells = cellsOf(row);
    const titleHtml = row.match(/<td[^>]*class="txtL"[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '';
    const tagText = clean(titleHtml.match(/<span[^>]*class="tag"[^>]*>([\s\S]*?)<\/span>/i)?.[1] || '').replace(/^\[|\]$/g, '');
    const href = hrefOf(titleHtml);
    const title = clean(titleHtml.match(/<a[^>]*>([\s\S]*?)<\/a>/i)?.[1] || '');
    const date = normalizeDate(cells.map(clean).find((c) => normalizeDate(c)));
    if (!href || !title) continue;
    const dept = row.match(/<td[^>]*class="txtL"[^>]*>[\s\S]*?<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i)?.[1] || '';
    items.push({ title, tag: tagText, date, url: new URL(href, base).href, dept: clean(dept) });
  }
  return items;
}

/** 한국장학재단 공지 목록: 번호, 제목(seqNo 가 있는 링크), 등록일, 조회수. */
export function parseKosaf(html, base = `${KOSAF}/ko/notice.do`) {
  const items = [];
  for (const row of rowsOf(html)) {
    const subject = row.match(/<td[^>]*class="subject[^"]*"[^>]*>([\s\S]*?)<\/td>/i)?.[1];
    const day = row.match(/<td[^>]*class="day[^"]*"[^>]*>([\s\S]*?)<\/td>/i)?.[1];
    const href = subject && hrefOf(subject);
    const title = subject ? clean(subject) : '';
    if (!href || !title) continue;
    items.push({ title, tag: '', date: normalizeDate(day ? clean(day) : ''), url: new URL(href, base).href, dept: '' });
  }
  return items;
}

/** 여는 태그가 맞는 칸의 안쪽 전체. 본문 안에 표가 있을 수 있어 <td> 와 </td> 의 짝을 센다. */
export function cellContent(html, opening) {
  const start = html.match(opening);
  if (!start) return '';
  const from = start.index + start[0].length;
  const tags = /<(\/?)td\b[^>]*>/gi;
  tags.lastIndex = from;
  let depth = 1;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    depth += tag[1] ? -1 : 1;
    if (!depth) return html.slice(from, tag.index);
  }
  return '';
}

/** 상세 본문. 마이스터넷은 td.txtview, 장학재단은 td#VIEW_MCONTENT. 이미지·첨부만 있으면 빈 문자열. */
export function parseBody(html, parse) {
  const pattern = parse === 'kosaf' ? /<td[^>]*id="VIEW_MCONTENT"[^>]*>/i : /<td[^>]*class="txtview[^"]*"[^>]*>/i;
  const inner = cellContent(String(html), pattern);
  return maskPII(htmlToText(inner)).replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
}

const DETAIL = {
  'meister-skill': (id) => `${MEISTER}/bbs/5/1/1/20160429084837254100_view.do?article_id=${id}`,
  'meister-contest': (id) => `${MEISTER}/bbs/3/5/2/20190429102109660100_view.do?article_id=${id}`,
  kosaf: (id) => `${KOSAF}/ko/notice.do?mode=view&page=1&seqNo=${id}`,
};

/** 목록에서 받은 주소를 그대로 쓰지 않고, 출처와 번호로 상세 주소를 만든다(임의 주소 읽기 방지). */
export function detailUrl(source, id) {
  // 마이스터넷 article_id 는 날짜와 시각으로 만든 20자리 숫자다.
  if (!Object.hasOwn(DETAIL, source) || !/^\d{1,24}$/.test(String(id))) return null;
  return DETAIL[source](id);
}

/** 목록 항목의 번호: 마이스터넷은 article_id, 장학재단은 seqNo. */
export const idOf = (url) => new URL(url).searchParams.get('article_id') || new URL(url).searchParams.get('seqNo');

const PARSERS = { meister: parseMeister, kosaf: parseKosaf };

export default {
  id: 'notices',
  label: '대회·장학',
  hosts: ['meister.hrdkorea.or.kr', 'www.kosaf.go.kr'],
  routes: {
    // GET /api/ext/notices/list → { sources: [{id, name, ok, note, count}], items: [...] }
    async list(query, ctx) {
      const sources = [];
      const items = [];
      for (const [id, src] of Object.entries(SOURCES)) {
        try {
          const html = await ctx.fetchPage(src.url);
          const found = PARSERS[src.parse](html, src.url).filter((it) => src.keep.test(it.title));
          items.push(...found.slice(0, 30).map((it) => ({ ...it, source: id, sourceName: src.name, seq: idOf(it.url), title: maskPII(it.title) })));
          sources.push({ id, name: src.name, ok: true, note: found.length ? '' : '해당하는 글이 없어요', count: found.length });
        } catch (error) {
          const note = error.blocked ? '출처가 자동 수집을 막아 읽지 않았어요' : `가져오지 못했어요: ${error.message}`;
          sources.push({ id, name: src.name, ok: false, note, count: 0 });
        }
      }
      items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return { sources, items, checkedAt: new Date().toISOString() };
    },
    // GET /api/ext/notices/detail?source=kosaf&seq=21539 → { body, note }
    async detail(query, ctx) {
      const url = detailUrl(query.source, query.seq);
      if (!url) throw new Error('없는 글이에요');
      const html = await ctx.fetchPage(url);
      const body = parseBody(html, query.source === 'kosaf' ? 'kosaf' : 'meister');
      return { body, note: body ? '' : '본문 글자가 없어요(이미지나 첨부 파일로 올라온 글). 원문에서 확인하세요.' };
    },
  },
};
