// 채용 상세: 공공기관 채용정보(data.go.kr 15125273)와 병무청 산업기능요원 채용(CyJeongBo)을 포털 안에서 읽게 한다.
// 순수 함수(파서·필터·가림)는 export 해서 네트워크 없이 테스트한다.
import { paced, xmlItems, forHighSchool } from '../data.js';

const PUB_LIST = 'https://apis.data.go.kr/1051000/recruitment/list';
const PUB_DETAIL = 'https://apis.data.go.kr/1051000/recruitment/detail';
const MMA_LIST = 'https://apis.data.go.kr/1300000/CyJeongBo/list';
const PUB_PAGES = 6; // 진행 중 공고 약 600건(100건씩)
const MMA_PAGES = 5; // 모집 중 공고 약 400건(100건씩)
const TTL = 30 * 60_000;

const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const isoDay = (s) => (/^\d{8}$/.test(String(s || '')) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);
const httpUrl = (u) => (/^https?:\/\//.test(String(u || '')) ? String(u) : null);
const list = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);

// 고졸이 지원할 수 있는 학력 표현: 고졸, 고등학교 졸업, 학력무관 (대졸만 적힌 공고는 제외)
export const acceptsHighSchool = (edu) => /고졸|고등학교|학력\s*무관/.test(String(edu || ''));

/** 전화번호·이메일·주민번호처럼 보이는 것을 가린다. 본문에 섞인 개인 정보용. */
export const maskPII = (text) => String(text || '')
  .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[이메일 가림]')
  .replace(/\d{6}\s*-\s*\d{7}/g, '[번호 가림]')
  .replace(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, '[전화 가림]');

/** 공공기관 목록 한 줄 → 화면용 */
export const normPublic = (r) => ({
  kind: 'public', id: `pub-${r.recrutPblntSn}`, sn: String(r.recrutPblntSn),
  title: r.recrutPbancTtl || '', org: r.instNm || '', region: r.workRgnNmLst || '', industry: r.ncsCdNmLst || '',
  type: r.recrutSeNm || '', edu: r.acbgCondNmLst || '', headcount: r.recrutNope ?? null,
  until: isoDay(r.pbancEndYmd), highSchool: acceptsHighSchool(r.acbgCondNmLst), focused: forHighSchool(r.recrutPbancTtl, r.acbgCondNmLst),
  url: httpUrl(r.srcUrl),
});

/** 병무청 목록 한 줄 → 화면용. 담당자 이름·담당자 연락처는 버린다(대표 연락처만 남긴다). */
export const normMma = (r) => ({
  kind: 'mma', id: `mma-${r.cygonggoNo}`, title: r.cyjemokNm || '', org: r.eopcheNm || '', region: r.geunmujy || '', industry: r.eopjongGbcdNm || '',
  type: r.gyeongryeokGbcdNm || '', edu: r.cjhakryeok || '', headcount: r.mjinwonNm || '', until: isoDay(r.magamDt),
  highSchool: acceptsHighSchool(r.cjhakryeok),
  dept: maskPII(r.ddeopmuNm), salary: r.gyjogeonCdNm || '', welfare: maskPII(r.bokrihs), apply: maskPII(r.jeopsubb),
  phone: r.dpyeonrakcheoNo || '', homepage: httpUrl(r.hmpgAddr),
  url: 'https://work.mma.go.kr',
});

/** 공공기관 상세 → 화면용. 첨부파일은 이름과 http(s) 링크만. */
export const normPublicDetail = (d) => ({
  qualification: maskPII(d.aplyQlfcCn), preference: maskPII([d.prefCn, d.prefCondCn].filter(Boolean).join('\n')),
  disqualification: maskPII(d.disqlfcRsn), selection: maskPII(d.scrnprcdrMthdExpln), noAttachReason: maskPII(d.nonatchRsn),
  steps: (d.steps || []).map((s) => ({ name: maskPII(s.recrutPbancTtl), headcount: s.recrutNope ?? null, applicants: s.aplyNope ?? null, rate: s.cmpttRt ?? null })),
  files: (d.files || []).map((f) => ({ name: f.atchFileNm || '첨부파일', url: httpUrl(f.url) })).filter((f) => f.name),
  period: [isoDay(d.pbancBgngYmd), isoDay(d.pbancEndYmd)],
});

/** 거르기: 지역·업종·검색어·고졸만. 빈 값은 거르지 않는다. 마감 지난 공고는 뺀다. */
export function filterJobs(items, { region = '', industry = '', keyword = '', highSchoolOnly = false, now = today() } = {}) {
  const r = region.trim(); const ind = industry.trim(); const kw = keyword.trim().toLowerCase();
  return items.filter((j) => (!j.until || j.until >= now)
    && (!r || j.region.includes(r))
    && (!ind || j.industry.includes(ind))
    && (!kw || `${j.title} ${j.org} ${j.dept || ''} ${j.industry}`.toLowerCase().includes(kw))
    && (!highSchoolOnly || j.highSchool));
}

/** 마감일 빠른 순. 마감일이 없는 것은 뒤로. */
export const sortByDeadline = (items) => [...items].sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999') || a.id.localeCompare(b.id));

// 서버 메모리 캐시: 같은 목록은 30분 동안 다시 부르지 않는다. 실패한 것은 저장하지 않는다.
const memory = new Map();
async function cached(key, load) {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const value = load();
  memory.set(key, { at: Date.now(), value });
  try { return await value; } catch (error) { memory.delete(key); throw error; }
}

async function loadPublic(datagoCall) {
  const rows = [];
  for (let pageNo = 1; pageNo <= PUB_PAGES; pageNo++) {
    const body = JSON.parse(await paced(() => datagoCall(PUB_LIST, { numOfRows: 100, pageNo, resultType: 'json', ongoingYn: 'Y' })));
    if (body.resultCode !== 200) throw new Error(`채용 API: ${body.resultMsg || body.resultCode}`);
    rows.push(...(body.result || []));
    if (!body.result?.length || rows.length >= Number(body.totalCount || 0)) break;
  }
  return { source: '공공기관 채용정보', scanned: rows.length, items: rows.map(normPublic) };
}

async function loadMma(datagoCall) {
  const rows = [];
  for (let pageNo = 1; pageNo <= MMA_PAGES; pageNo++) {
    const body = await paced(() => datagoCall(MMA_LIST, { pageNo, numOfRows: 100 }));
    const items = xmlItems(body);
    rows.push(...items);
    const total = Number(body.match(/<totalCount>(\d+)</)?.[1] || 0);
    if (!items.length || rows.length >= total) break;
  }
  return { source: '병무청 병역일터', scanned: rows.length, items: rows.filter((r) => r.yuhyoYn !== 'N').map(normMma) };
}

async function loadDetail(datagoCall, sn) {
  const body = JSON.parse(await paced(() => datagoCall(PUB_DETAIL, { resultType: 'json', sn })));
  if (body.resultCode !== 200) throw new Error(`채용 상세 API: ${body.resultMsg || body.resultCode}`);
  const row = Array.isArray(body.result) ? body.result[0] : body.result;
  if (!row) throw new Error('상세 정보가 없어요');
  return normPublicDetail(row);
}

export default {
  id: 'jobs',
  label: '취업',
  hosts: [],
  routes: {
    // GET /api/ext/jobs/page?kind=public|mma&page=1 → 한 쪽(100건)씩. 화면이 받는 대로 붙인다.
    async page(query, ctx) {
      const kind = query.kind === 'mma' ? 'mma' : 'public';
      const pages = kind === 'mma' ? MMA_PAGES : PUB_PAGES;
      const page = Math.min(pages, Math.max(1, Number.parseInt(query.page, 10) || 1));
      return cached(`page:${kind}:${page}`, async () => {
        let rows;
        let total;
        if (kind === 'mma') {
          const body = await paced(() => ctx.datago(MMA_LIST, { pageNo: page, numOfRows: 100 }), { gap: 150 });
          total = Number(body.match(/<totalCount>(\d+)</)?.[1] || 0);
          rows = xmlItems(body).filter((r) => r.yuhyoYn !== 'N').map(normMma);
        } else {
          const body = JSON.parse(await paced(() => ctx.datago(PUB_LIST, { numOfRows: 100, pageNo: page, resultType: 'json', ongoingYn: 'Y' }), { gap: 150 }));
          if (body.resultCode !== 200) throw new Error(`채용 API: ${body.resultMsg || body.resultCode}`);
          total = Number(body.totalCount || 0);
          rows = (body.result || []).map(normPublic);
        }
        return { kind, page, pages: Math.min(pages, Math.max(1, Math.ceil(total / 100))), items: rows };
      });
    },
    // GET /api/ext/jobs/list?kind=public|mma → 캐시된 목록 전체(거르기는 화면에서)
    async list(query, ctx) {
      const kind = query.kind === 'mma' ? 'mma' : 'public';
      return cached(`list:${kind}`, () => (kind === 'mma' ? loadMma(ctx.datago) : loadPublic(ctx.datago)));
    },
    // GET /api/ext/jobs/detail?kind=public&id=<recrutPblntSn> → 공공기관 상세(첨부·전형·우대 등)
    async detail(query, ctx) {
      const sn = String(query.id || '');
      if (query.kind !== 'public' || !/^\d{1,12}$/.test(sn)) throw new Error('공고 번호가 잘못됐어요');
      return cached(`detail:${sn}`, () => loadDetail(ctx.datago, sn));
    },
  },
};
