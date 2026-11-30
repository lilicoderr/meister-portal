// 나이스(NEIS) 교육정보 개방 포털: 학교 찾기와 학사일정.
// 키가 없으면 한 번에 5건만 준다. 무료 키를 받아 NEIS_API_KEY 또는 ~/.meister-portal/neis-key.txt 에 넣으면 전부 받는다.
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function neisKey() {
  if (process.env.NEIS_API_KEY) return process.env.NEIS_API_KEY.trim();
  try { return readFileSync(path.join(os.homedir(), '.meister-portal', 'neis-key.txt'), 'utf8').trim() || null; } catch { return null; }
}

/** 응답 → { total, rows }. 자료 없음(INFO-200)은 빈 목록. */
export function parseNeis(body, service) {
  const result = body.RESULT || body[service]?.[0]?.head?.[1]?.RESULT;
  if (result?.CODE === 'INFO-200') return { total: 0, rows: [] };
  if (result && result.CODE !== 'INFO-000') throw new Error(`나이스: ${result.MESSAGE || result.CODE}`);
  return { total: Number(body[service]?.[0]?.head?.[0]?.list_total_count || 0), rows: body[service]?.[1]?.row || [] };
}

async function request(service, params) {
  const key = neisKey();
  const query = new URLSearchParams({ Type: 'json', ...params, ...(key ? { KEY: key } : {}) });
  let res;
  try {
    res = await fetch(`https://open.neis.go.kr/hub/${service}?${query}`, { signal: AbortSignal.timeout(20000) });
  } catch (error) {
    throw new Error(`나이스 연결 실패(${error.name})`);
  }
  if (!res.ok) throw new Error(`나이스 HTTP ${res.status}`);
  return parseNeis(await res.json(), service);
}

export async function findSchools(name) {
  const { total, rows } = await request('schoolInfo', { pIndex: 1, pSize: neisKey() ? 100 : 5, SCHUL_NM: name });
  return {
    total, hasKey: Boolean(neisKey()),
    schools: rows.map((s) => ({ office: s.ATPT_OFCDC_SC_CODE, code: s.SD_SCHUL_CODE, name: s.SCHUL_NM, region: s.LCTN_SC_NM, kind: s.SPCLY_PURPS_HS_ORD_NM || s.SCHUL_KND_SC_NM })),
  };
}

export const toSchool = (s) => {
  const special = String(s.SPCLY_PURPS_HS_ORD_NM || '').trim();
  const type = /산업수요|마이스터/.test(special) || /마이스터/.test(s.SCHUL_NM) ? '마이스터' : /특성화/.test(s.HS_SC_NM || '') ? '특성화' : '그 외';
  return { office: s.ATPT_OFCDC_SC_CODE, code: s.SD_SCHUL_CODE, name: s.SCHUL_NM, region: s.LCTN_SC_NM, type };
};

/** 전국 고등학교(눌러서 고르기용). 키가 있어야 전부 받는다. */
export async function highSchools() {
  const hasKey = Boolean(neisKey());
  const rows = [];
  for (let pIndex = 1; pIndex <= (hasKey ? 5 : 1); pIndex++) {
    const page = await request('schoolInfo', { pIndex, pSize: hasKey ? 1000 : 5, SCHUL_KND_SC_NM: '고등학교' });
    rows.push(...page.rows);
    if (!page.rows.length || rows.length >= page.total) break;
  }
  return { hasKey, schools: rows.map(toSchool) };
}

const ATTEND = /고사|시험|평가|수학여행|수련|현장\s*체험|체험\s*학습|실습|캠프|대회|축제|체육/;
const OFF = /방학|휴업|공휴|휴일|개교기념/;

/** 학사일정 한 줄. 같은 날 학년별로 나뉜 줄은 부르는 쪽에서 합친다. */
export function toSchoolEvent(row) {
  const date = `${row.AA_YMD.slice(0, 4)}-${row.AA_YMD.slice(4, 6)}-${row.AA_YMD.slice(6)}`;
  const name = String(row.EVENT_NM || '').trim();
  const dayOff = /휴업|공휴/.test(row.SBTR_DD_SC_NM || '') || OFF.test(name);
  const grades = [['1', row.ONE_GRADE_EVENT_YN], ['2', row.TW_GRADE_EVENT_YN], ['3', row.THREE_GRADE_EVENT_YN]].filter(([, yn]) => yn === 'Y').map(([g]) => g);
  return { date, name, grades, off: dayOff, attend: !dayOff && ATTEND.test(name) };
}

export async function schedule({ office, code, from, to }) {
  const hasKey = Boolean(neisKey());
  const base = { ATPT_OFCDC_SC_CODE: office, SD_SCHUL_CODE: code, AA_FROM_YMD: from, AA_TO_YMD: to };
  const rows = [];
  let total = 0;
  for (let pIndex = 1; pIndex <= (hasKey ? 10 : 1); pIndex++) {
    const page = await request('SchoolSchedule', { ...base, pIndex, pSize: hasKey ? 100 : 5 });
    total = page.total;
    rows.push(...page.rows);
    if (!page.rows.length || rows.length >= total) break;
  }
  const events = new Map();
  for (const e of rows.map(toSchoolEvent)) {
    if (e.name === '토요휴업일') continue;
    const old = events.get(`${e.date}|${e.name}`);
    events.set(`${e.date}|${e.name}`, old ? { ...old, grades: [...new Set([...old.grades, ...e.grades])] } : e);
  }
  return { hasKey, total, received: rows.length, events: [...events.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}
