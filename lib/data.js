// 공공데이터 호출과 응답 해석.
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function serviceKey() {
  if (process.env.DATAGO_SERVICE_KEY) return process.env.DATAGO_SERVICE_KEY;
  try {
    const config = JSON.parse(readFileSync(path.join(os.homedir(), '.datago-mcp.json'), 'utf8'));
    return config.keys?.[config.defaultKey]?.key || null;
  } catch {
    return null;
  }
}

export const SIDO = [
  ['6110000', '서울'], ['6260000', '부산'], ['6270000', '대구'], ['6280000', '인천'], ['6290000', '광주'], ['6300000', '대전'], ['6310000', '울산'],
  ['5690000', '세종'], ['6410000', '경기'], ['6430000', '충북'], ['6440000', '충남'], ['6470000', '경북'], ['6480000', '경남'], ['6500000', '제주'],
].map(([code, name]) => ({ code, name }));

export async function datago(url, params) {
  return call(url, params);
}

async function call(url, params) {
  const key = serviceKey();
  if (!key) throw new Error('인증키가 없어요(DATAGO_SERVICE_KEY)');
  const query = new URLSearchParams({ ...params, serviceKey: key.includes('%') ? decodeURIComponent(key) : key });
  let res;
  try {
    res = await fetch(`${url}?${query}`, { signal: AbortSignal.timeout(30000) });
  } catch (error) {
    throw new Error(`연결 실패(${error.name})`); // 키가 든 주소가 오류에 섞이지 않게 새로 만든다
  }
  const body = await res.text();
  if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_ACCESS_DENIED/.test(body)) {
    throw Object.assign(new Error('이 API 는 활용신청 승인이 필요해요'), { needsApproval: true });
  }
  if (/REQUESTS_PER_SECOND_EXCEEDS/.test(body)) throw Object.assign(new Error('초당 호출 제한'), { tooFast: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return body;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let queue = Promise.resolve();
/** 1365 API 는 초당 호출 제한이 있다(몰아 부르면 코드 23). 한 줄로 세워 간격을 두고, 걸리면 쉬었다 다시 한다. */
export function paced(task, { gap = 900, retryWait = 4000 } = {}) {
  const run = queue.then(async () => {
    for (let attempt = 0; ; attempt++) {
      try {
        const value = await task();
        await sleep(gap);
        return value;
      } catch (error) {
        if (!error.tooFast || attempt >= 3) throw error;
        await sleep(retryWait * (attempt + 1));
      }
    }
  });
  queue = run.catch(() => {});
  return run;
}

const NAMED = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' };
// 이름·숫자 문자 참조를 한 번에 푼다. 줄바꿈(&#xD;)은 CR 이라 지운다.
const unescape = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(lt|gt|quot|apos|nbsp|amp));/gi, (m, hex, dec, name) => {
  if (name) return NAMED[name.toLowerCase()];
  const code = hex ? parseInt(hex, 16) : Number(dec);
  return code === 13 ? '' : code <= 0x10ffff ? String.fromCodePoint(code) : m;
});

/** <item> 들을 객체 배열로. 중첩 없는 평평한 XML 만 다룬다. */
export function xmlItems(xml) {
  const code = xml.match(/<resultCode>([^<]*)<\/resultCode>/)?.[1];
  if (code !== undefined && !/^0+$/.test(code)) throw new Error(`API 응답 코드 ${code}`);
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => Object.fromEntries(
    [...m[1].matchAll(/<(\w+)>([\s\S]*?)<\/\1>/g)].map((f) => [f[1], unescape(f[2]).trim()])));
}

const day = (s) => (/^\d{8}$/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : null);
const GRADES = ['기능사', '산업기사', '기능장', '기사', '기술사'];

/** 시험 일정 한 행 → 화면용 */
export function toRound(row) {
  const name = String(row.description || '').replace(/^국가기술자격\s*/, '');
  const grade = GRADES.find((g) => name.startsWith(g)) || '기타';
  const span = (a, b) => (day(a) ? { from: day(a), to: day(b) || day(a) } : null);
  return {
    id: `${row.implYy}-${row.implSeq}-${row.docRegStartDt || row.pracRegStartDt}`,
    name, grade,
    docReg: span(row.docRegStartDt, row.docRegEndDt),
    docExam: span(row.docExamStartDt, row.docExamEndDt),
    docPass: span(row.docPassDt),
    pracReg: span(row.pracRegStartDt, row.pracRegEndDt),
    pracExam: span(row.pracExamStartDt, row.pracExamEndDt),
    pracPass: span(row.pracPassDt),
  };
}

export async function exams(year) {
  const rows = [];
  // 이 API 는 한 번에 50건까지만 준다.
  for (let pageNo = 1; pageNo <= 10; pageNo++) {
    const body = JSON.parse(await call('https://apis.data.go.kr/B490007/qualExamSchd/getQualExamSchdList', { numOfRows: 50, pageNo, dataFormat: 'json', implYy: year, qualgbCd: 'T' }));
    if (body.header?.resultCode !== '00') throw new Error(`시험일정 API: ${body.header?.resultMsg || '알 수 없는 응답'}`);
    const items = body.body?.items || [];
    rows.push(...items);
    if (!items.length || rows.length >= Number(body.body?.totalCount || 0)) break;
  }
  return { year, rounds: rows.map(toRound) };
}

const VOL = 'https://apis.data.go.kr/1741000/volunteerPartcptnService';
const STATUS = { 1: '모집 대기', 2: '모집 중', 3: '모집 완료' };

export const toVolunteer = (v) => ({
  id: v.progrmRegistNo, title: v.progrmSj, place: v.nanmmbyNm, from: day(v.progrmBgnde), to: day(v.progrmEndde),
  status: STATUS[v.progrmSttusSe] || '상태 미상', open: v.progrmSttusSe === '2',
});

/** 청소년 전용: 청소년은 가능, 성인은 불가로 표시되고 본문에도 성인 조건이 없는 것 */
export const youthOnly = (detail) => detail.youth && !detail.adult && !detail.adultHint;

const SCAN_PAGES = 3;

/** 청소년 가능으로 검색한 모집 중 후보. 전용인지(성인 불가인지)는 상세를 봐야 알 수 있다. */
export async function volunteers({ sido, keyword }) {
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const candidates = [];
  for (let pageNo = 1; pageNo <= SCAN_PAGES; pageNo++) {
    const items = xmlItems(await paced(() => call(`${VOL}/getVltrSearchWordList`, { pageNo, numOfRows: 40, schSido: sido, schCateGu: 'progrmSj', keyword, yngbgsPosblAt: 'Y' })));
    candidates.push(...items.map(toVolunteer).filter((v) => v.open && (!v.to || v.to >= today)));
    if (items.length < 40) break;
  }
  return { candidates };
}

/** 1365 의 '청소년 가능' 표시와 본문이 다른 경우가 있어, 본문에 성인 조건이 보이면 알린다. */
export const adultOnlyHint = (content) => String(content || '').match(/(만\s*)?(19|20)\s*세\s*이상|성인\s*(만|대상|에\s*한)|청소년\s*(불가|참여\s*불가)|대학생\s*이상/)?.[0] || null;

export async function volunteerDetail(id) {
  const [v] = xmlItems(await paced(() => call(`${VOL}/getVltrPartcptnItem`, { progrmRegistNo: id })));
  if (!v) throw new Error('상세 정보가 없어요');
  const detail = {
    id, youth: v.yngbgsPosblAt === 'Y', adultHint: adultOnlyHint(v.progrmCn), adult: v.adultPosblAt === 'Y', place: v.actPlace, content: v.progrmCn,
    time: v.actBeginTm && v.actEndTm ? `${v.actBeginTm}시 ~ ${v.actEndTm}시` : '', tel: v.telno, recruitUntil: day(v.noticeEndde),
  };
  return { ...detail, youthOnly: youthOnly(detail) };
}

const HIGH_SCHOOL = /고졸|고등학교|학력무관|학력\s*무관/;

const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

export const toMmaJob = (j) => ({
  id: `mma-${j.cygonggoNo}`, title: j.cyjemokNm, org: j.eopcheNm, place: j.geunmujy || '',
  until: day(String(j.magamDt || '').replace(/\D/g, '').slice(0, 8)),
  tags: [j.eopjongGbcdNm, j.yowonGbcdNm, j.yeokjongBrcdNm, j.cjhakryeok].filter(Boolean), url: 'https://work.mma.go.kr',
});

/** 고졸 대상이 분명한 공고: 제목에 고졸 계열 표현이 있거나, 학력 조건이 고졸까지만인 것. '학력무관'만으로는 넣지 않는다. */
export const forHighSchool = (title, education) => /고졸|고등학교|특성화고|마이스터고/.test(title || '')
  || (/고졸/.test(education || '') && !/학력무관|전문대|대졸|석사|박사/.test(education || ''));

export const toPublicJob = (j) => ({
  focused: forHighSchool(j.recrutPbancTtl, j.acbgCondNmLst),
  id: `pub-${j.recrutPblntSn}`, title: j.recrutPbancTtl, org: j.instNm, place: j.workRgnNmLst || '', until: day(j.pbancEndYmd),
  tags: [j.hireTypeNmLst, j.recrutSeNm, j.acbgCondNmLst].filter(Boolean), url: /^https?:\/\//.test(j.srcUrl || '') ? j.srcUrl : 'https://job.alio.go.kr',
});

async function mmaPages(url, maxPages, rows = 100) {
  const out = [];
  for (let pageNo = 1; pageNo <= maxPages; pageNo++) {
    const body = await call(url, { pageNo, numOfRows: rows });
    const items = xmlItems(body);
    out.push(...items);
    const total = Number(body.match(/<totalCount>(\d+)</)?.[1] || 0);
    if (!items.length || out.length >= total) break;
  }
  return out;
}

export async function jobs(kind) {
  let items;
  let scanned;
  if (kind === 'mma') {
    const rows = await mmaPages('https://apis.data.go.kr/1300000/CyJeongBo/list', 5);
    scanned = rows.length;
    items = rows.filter((j) => j.yuhyoYn !== 'N' && (!j.cjhakryeok || HIGH_SCHOOL.test(j.cjhakryeok))).map(toMmaJob);
  } else {
    const rows = [];
    for (let pageNo = 1; pageNo <= 6; pageNo++) {
      const body = JSON.parse(await call('https://apis.data.go.kr/1051000/recruitment/list', { numOfRows: 100, pageNo, resultType: 'json', ongoingYn: 'Y' }));
      if (body.resultCode !== 200) throw new Error(`채용 API: ${body.resultMsg || body.resultCode}`);
      rows.push(...(body.result || []));
      if (!body.result?.length || rows.length >= body.totalCount) break;
    }
    scanned = rows.length;
    items = rows.filter((j) => HIGH_SCHOOL.test(j.acbgCondNmLst || '')).map(toPublicJob);
  }
  const open = items.filter((j) => !j.until || j.until >= today()).sort((x, y) => String(x.until || '9').localeCompare(String(y.until || '9')));
  return { source: kind === 'mma' ? '병무청 병역일터' : '공공기관 채용정보', scanned, items: open };
}

/** 산업기능요원 등 병역지정업체 전체 */
export async function companies() {
  const rows = await mmaPages('https://apis.data.go.kr/1300000/jjEopChe/list2/getjjEopChe', 10, 1000);
  return rows.map((c) => ({
    name: c.eopcheNm || '', address: c.eopcheAddr || '', year: c.seonjeongYy || '', quota: c.baejeongPcnt || '', phone: c.yeonrakcheoNo || '',
    homepage: c.hmpgAddr || '',
  }));
}
