// 화면과 무관한 계산(테스트 대상).
export const today = (now = Date.now()) => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000);
export function dday(date, from = today()) {
  const n = daysBetween(from, date);
  return n === 0 ? 'D-DAY' : n > 0 ? `D-${n}` : `D+${-n}`;
}

const EXAM_STEPS = [
  ['docReg', 'reg', '필기 원서접수'], ['docExam', 'attend', '필기시험'], ['docPass', 'result', '필기 합격발표'],
  ['pracReg', 'reg', '실기 원서접수'], ['pracExam', 'attend', '실기시험'], ['pracPass', 'result', '실기 합격발표'],
];

/** 자격 일정·담은 봉사·담은 채용·직접 넣은 일정을 하나의 목록으로 */
export function buildEvents({ rounds = [], grades = ['기능사'], mine, volunteers = [], jobs = [], custom = [], school = [] }) {
  const events = [];
  // 학교 일정은 빠지기 어려운 것(시험·수학여행·실습 등)만 일정표에 넣는다.
  for (const s of school.filter((x) => x.attend)) events.push({ id: `sch:${s.date}:${s.name}`, type: 'attend', area: '학교', title: s.name, from: s.date, to: s.date });
  for (const r of rounds.filter((x) => grades.includes(x.grade))) {
    for (const [key, type, label] of EXAM_STEPS) {
      // mine 을 주면, 시험·발표는 접수했다고 표시한 회차만 넣는다(접수 일정은 모두).
      if (mine && type !== 'reg' && !mine.includes(r.id)) continue;
      if (r[key]) events.push({ id: `${r.id}:${key}`, type, area: '자격', title: `${r.name} ${label}`, ...r[key] });
    }
  }
  for (const v of volunteers) if (v.from) events.push({ id: `vol:${v.id}`, type: 'attend', area: '봉사', title: v.title, from: v.from, to: v.to || v.from });
  for (const j of jobs) if (j.until) events.push({ id: j.id, type: 'deadline', area: '취업', title: `${j.org} 지원 마감 · ${j.title}`, from: j.until, to: j.until });
  for (const c of custom) events.push({ id: c.id, type: 'attend', area: '내 일정', title: c.title, from: c.date, to: c.date });
  // 같은 일정이 여러 번 올라오는 경우가 있어 합친다.
  return [...new Map(events.map((e) => [`${e.title}|${e.from}|${e.to}`, e])).values()].sort((a, b) => a.from.localeCompare(b.from));
}

export const upcoming = (events, from = today(), days = 120) =>
  events.filter((e) => e.to >= from && daysBetween(from, e.from) <= days);

/** 직접 가야 하는 일정끼리 날짜가 겹치는 짝. 자격 일정끼리는 선택 대상이 여럿이라 비교하지 않는다. */
export function conflicts(events) {
  const attend = events.filter((e) => e.type === 'attend');
  const out = [];
  for (let i = 0; i < attend.length; i++) {
    for (let j = i + 1; j < attend.length; j++) {
      const [a, b] = [attend[i], attend[j]];
      if (a.area === '자격' && b.area === '자격') continue;
      // 몇 달짜리 상시 봉사는 하루만 가면 되는 경우가 많아 겹침으로 보지 않는다.
      const long = (e) => e.area === '봉사' && daysBetween(e.from, e.to) > 14;
      if (long(a) || long(b)) continue;
      if (a.area === '학교' && b.area === '학교') continue;
      if (a.from <= b.to && b.from <= a.to) out.push([a, b]);
    }
  }
  // 원서접수 첫날이 학교 시험 같은 날이면, 자리가 빨리 차는 첫날을 놓칠 수 있어 알린다.
  for (const reg of events.filter((e) => e.type === 'reg')) {
    for (const s of events.filter((e) => e.area === '학교' && e.from === reg.from)) out.push([reg, s]);
  }
  return out;
}

/** 오늘부터 6개월 (나이스 날짜 형식) */
export function schoolSpan(from) {
  const end = new Date(Date.parse(from) + 183 * 86400_000).toISOString().slice(0, 10);
  return [from.replaceAll('-', ''), end.replaceAll('-', '')];
}

/** 하루짜리 활동 날짜를 학교 일정과 비교 */
export function dayStatus(date, school) {
  const same = school.filter((e) => e.date === date);
  const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
  return { off: weekend || same.some((e) => e.off), busy: same.filter((e) => e.attend).map((e) => e.name), weekend };
}

const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`).replace(/\r?\n/g, '\\n');
const compact = (d) => d.replaceAll('-', '');
const nextDay = (d) => new Date(Date.parse(d) + 86400_000).toISOString().slice(0, 10);

/** 휴대폰 캘린더에 넣는 .ics. 접수는 전날 알림을 넣는다. */
export function toICS(events, stamp = new Date().toISOString()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//meister-portal//KO'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${icsText(e.id)}@meister-portal`, `DTSTAMP:${stamp.replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;VALUE=DATE:${compact(e.from)}`, `DTEND;VALUE=DATE:${compact(nextDay(e.to))}`, `SUMMARY:${icsText(`[${e.area}] ${e.title}`)}`);
    if (e.type === 'reg' || e.type === 'deadline') lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:내일 시작/마감', 'TRIGGER:-P1D', 'END:VALARM');
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

const COMPANY_NOISE = /\(주\)|주식회사|㈜|\(재\)|재단법인/g;
export const companyName = (s) => String(s || '').replace(COMPANY_NOISE, '').trim();

/** 자소서 점검: 글자 수, 그리고 다른 지원 회사의 이름이 섞였는지(복사해 쓰다 생기는 실수) */
export function checkEssay(essay, all, limit = 0) {
  const text = String(essay.answer || '');
  const withSpace = [...text].length;
  const noSpace = [...text.replace(/\s/g, '')].length;
  const mine = companyName(essay.company);
  const others = [...new Set(all.map((e) => companyName(e.company)))]
    .filter((name) => name.length >= 2 && name !== mine && !mine.includes(name) && text.includes(name));
  const problems = [];
  if (others.length) problems.push(`다른 회사 이름이 들어 있어요: ${others.join(', ')}`);
  if (limit && withSpace > limit) problems.push(`글자 수가 ${withSpace - limit}자 넘었어요(공백 포함)`);
  if (mine && text.length > 100 && !text.includes(mine)) problems.push(`본문에 지원 회사 이름(${mine})이 한 번도 안 나와요`);
  return { withSpace, noSpace, problems };
}

export const totalHours = (logs) => logs.reduce((sum, v) => sum + (Number(v.hours) || 0), 0);

/** 봉사시간 합계: 1365 를 가져왔으면 공식 총합 + 직접 적은 것. 1365 목록은 일부 쪽만 있을 수 있어 더하지 않는다. */
export function volunteerHours(logs, official) {
  const manual = totalHours(logs.filter((v) => v.source !== '1365'));
  return official ? Math.round((official.totalMinutes / 60 + manual) * 100) / 100 : totalHours(logs);
}

/** 새로 읽은 1365 기록을 합친다. 직접 적은 것은 그대로 두고, 같은 1365 기록은 한 번만 남긴다. */
export function merge1365(logs, records) {
  const key = (r) => `${r.date}|${r.title}|${r.minutes}`;
  const mine = new Map(logs.filter((v) => v.source === '1365').map((v) => [key(v), v]));
  for (const r of records) mine.set(key(r), { id: `1365-${key(r)}`, source: '1365', ...r });
  return [...logs.filter((v) => v.source !== '1365'), ...mine.values()];
}
