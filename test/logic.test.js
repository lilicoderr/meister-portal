import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dday, buildEvents, upcoming, conflicts, toICS, checkEssay, totalHours } from '../public/logic.js';
import { toRound, xmlItems, toVolunteer } from '../lib/data.js';
import { parseSeatTable } from '../lib/seats.js';

test('D-day', () => {
  assert.equal(dday('2026-12-10', '2026-12-01'), 'D-9');
  assert.equal(dday('2026-12-01', '2026-12-01'), 'D-DAY');
  assert.equal(dday('2026-11-30', '2026-12-01'), 'D+1');
});

const round = toRound({ implYy: '2026', implSeq: 107, description: '국가기술자격 기능사 (2026년도 제107회)', docRegStartDt: '', pracRegStartDt: '20261127', pracRegEndDt: '20261127', pracExamStartDt: '20261207', pracExamEndDt: '20261216', pracPassDt: '20261222' });

test('시험 일정 한 행을 해석한다(빈 날짜는 없음)', () => {
  assert.equal(round.grade, '기능사');
  assert.equal(round.docReg, null);
  assert.deepEqual(round.pracExam, { from: '2026-12-07', to: '2026-12-16' });
  assert.equal(toRound({ description: '국가기술자격 산업기사 (x)' }).grade, '산업기사');
});

test('고른 등급만 일정이 되고 지난 것은 빠진다', () => {
  const events = buildEvents({ rounds: [round], grades: ['기능사'] });
  assert.equal(events.length, 3);
  assert.equal(upcoming(events, '2026-12-01').length, 2);
  assert.equal(buildEvents({ rounds: [round], grades: ['기사'] }).length, 0);
});

test('실기 기간과 봉사 날짜가 겹치면 알리고, 몇 달짜리 상시 봉사는 알리지 않는다', () => {
  const short = { id: '1', title: '하루 봉사', from: '2026-12-10', to: '2026-12-10' };
  const long = { id: '2', title: '상시 봉사', from: '2026-09-01', to: '2026-12-31' };
  const found = conflicts(buildEvents({ rounds: [round], volunteers: [short, long] }));
  assert.equal(found.length, 1);
  assert.ok(found[0].some((e) => e.title === '하루 봉사'));
});

test('캘린더 파일: 끝 날짜는 다음 날, 접수에는 전날 알림, 쉼표는 이스케이프', () => {
  const ics = toICS([{ id: 'a', type: 'reg', area: '자격', title: '접수, 시작', from: '2026-12-31', to: '2026-12-31' }], '2026-12-01T00:00:00.000Z');
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101/);
  assert.match(ics, /TRIGGER:-P1D/);
  assert.ok(ics.includes('접수\\, 시작'));
});

test('자소서: 다른 회사 이름이 섞이면 잡는다', () => {
  const all = [{ company: '(주)가나기계', answer: '' }, { company: '다라전자', answer: '' }];
  const bad = checkEssay({ company: '(주)가나기계', answer: '다라전자에서 성장하겠습니다' }, all, 5);
  assert.ok(bad.problems.some((p) => p.includes('다라전자')));
  assert.ok(bad.problems.some((p) => p.includes('넘었어요')));
  assert.deepEqual(checkEssay({ company: '다라전자', answer: '다라전자 지원' }, all).problems, []);
  assert.equal(checkEssay({ company: 'x', answer: '가 나' }, []).noSpace, 2);
});

test('봉사 XML 해석과 모집 상태', () => {
  const xml = '<response><header><resultCode>00</resultCode></header><body><items><item><progrmRegistNo>1</progrmRegistNo><progrmSj>A &amp; B</progrmSj><progrmSttusSe>2</progrmSttusSe><progrmBgnde>20261201</progrmBgnde></item></items></body></response>';
  const [v] = xmlItems(xml).map(toVolunteer);
  assert.deepEqual([v.title, v.open, v.from], ['A & B', true, '2026-12-01']);
  assert.throws(() => xmlItems('<resultCode>30</resultCode>'));
});

test('빈자리 표를 객체로, 봉사시간 합계', () => {
  const rows = parseSeatTable('<table><tbody><tr><td>대구</td><td>시험장</td><td>12.07</td><td>20</td><td>3</td></tr></tbody></table>');
  assert.deepEqual(rows, [{ region: '대구', place: '시험장', date: '12.07', capacity: '20', open: '3' }]);
  assert.equal(totalHours([{ hours: 2 }, { hours: '1.5' }, {}]), 3.5);
});

test('문자 참조를 풀고, 청소년 표시와 어긋나는 본문 조건을 찾는다', async () => {
  const { adultOnlyHint } = await import('../lib/data.js');
  const [v] = xmlItems('<item><progrmCn>가&#xD;\n&#9678; 나 &amp;lt;</progrmCn></item>');
  assert.equal(v.progrmCn, '가\n◎ 나 &lt;');
  assert.equal(adultOnlyHint('활동대상 : 20세이상 성인(대학생)'), '20세이상');
  assert.equal(adultOnlyHint('중고등학생 누구나'), null);
});

test('접수 표시한 회차만 시험·발표가 일정에 들어온다', () => {
  assert.deepEqual(buildEvents({ rounds: [round], mine: [] }).map((e) => e.type), ['reg']);
  assert.equal(buildEvents({ rounds: [round], mine: [round.id] }).length, 3);
});

test('청소년 전용은 성인 불가이고 본문에도 성인 조건이 없어야 한다', async () => {
  const { youthOnly } = await import('../lib/data.js');
  assert.equal(youthOnly({ youth: true, adult: false, adultHint: null }), true);
  assert.equal(youthOnly({ youth: true, adult: true, adultHint: null }), false);
  assert.equal(youthOnly({ youth: true, adult: false, adultHint: '20세 이상' }), false);
  assert.equal(youthOnly({ youth: false, adult: false, adultHint: null }), false);
});

test('초당 제한에 걸리면 쉬었다 다시 하고, 순서대로 실행한다', async () => {
  const { paced } = await import('../lib/data.js');
  const order = [];
  let tries = 0;
  const first = paced(async () => { if (++tries < 3) throw Object.assign(new Error('x'), { tooFast: true }); order.push(1); return 'a'; }, { gap: 1, retryWait: 1 });
  const second = paced(async () => { order.push(2); return 'b'; }, { gap: 1 });
  assert.deepEqual(await Promise.all([first, second]), ['a', 'b']);
  assert.deepEqual([tries, order], [3, [1, 2]]);
});

test('학교 시험과 겹치면 알리고, 접수 첫날이 학교 시험일이어도 알린다', async () => {
  const { schoolSpan, dayStatus } = await import('../public/logic.js');
  const school = [{ date: '2026-12-10', name: '2차 지필평가', attend: true, off: false }, { date: '2026-11-27', name: '1차 고사', attend: true, off: false }, { date: '2026-12-11', name: '재량휴업일', attend: false, off: true }];
  const found = conflicts(buildEvents({ rounds: [round], mine: [round.id], school }));
  assert.ok(found.some((p) => p.some((e) => e.title === '2차 지필평가')));
  assert.ok(found.some((p) => p[0].type === 'reg' && p[1].title === '1차 고사'));
  assert.deepEqual(dayStatus('2026-12-10', school), { off: false, busy: ['2차 지필평가'], weekend: false });
  assert.equal(dayStatus('2026-12-11', school).off, true);
  assert.equal(dayStatus('2026-12-12', school).weekend, true);
  assert.deepEqual(schoolSpan('2026-12-01'), ['20261201', '20270602']);
});

test('나이스 응답 해석', async () => {
  const { parseNeis, toSchoolEvent } = await import('../lib/neis.js');
  assert.deepEqual(parseNeis({ RESULT: { CODE: 'INFO-200' } }, 'SchoolSchedule'), { total: 0, rows: [] });
  const e = toSchoolEvent({ AA_YMD: '20261210', EVENT_NM: '기말고사', ONE_GRADE_EVENT_YN: 'Y', TW_GRADE_EVENT_YN: 'N', THREE_GRADE_EVENT_YN: 'Y', SBTR_DD_SC_NM: '해당없음' });
  assert.deepEqual(e, { date: '2026-12-10', name: '기말고사', grades: ['1', '3'], off: false, attend: true });
  assert.equal(toSchoolEvent({ AA_YMD: '20261225', EVENT_NM: '기독탄신일', SBTR_DD_SC_NM: '공휴일' }).off, true);
});

test('고졸 대상이 분명한 공고만 고른다', async () => {
  const { forHighSchool } = await import('../lib/data.js');
  assert.equal(forHighSchool('2027년 고졸 인재 채용', '학력무관'), true);
  assert.equal(forHighSchool('기간제 채용', '고졸'), true);
  assert.equal(forHighSchool('연구원 채용', '학력무관'), false);
  assert.equal(forHighSchool('신입 채용', '고졸,대졸(4년)'), false);
});

test('1365 화면 글자를 기록으로 바꾼다(가짜 값)', async () => {
  const { toRecords, minutesOf } = await import('../lib/my1365.js');
  assert.equal(minutesOf('09:00~12:30 (3시간 30분)'), 210);
  assert.equal(minutesOf('09:00~12:00 (3시간)'), 180);
  assert.equal(minutesOf('09:00~12:00'), 0);
  const r = toRecords({ totals: [['12', '30'], ['4']], items: [{ title: '가짜 활동', date: '2026.03.02', time: '10:00~12:00 (2시간 0분)', org: '가짜 기관', tag: '완료' }, { title: '날짜 없음', date: '' }] });
  assert.deepEqual([r.totalMinutes, r.totalCount, r.records.length, r.records[0].date, r.records[0].hours], [750, 4, 1, '2026-03-02', 2]);
});

test('1365 합계는 공식 시간에 직접 적은 것만 더하고, 다시 가져와도 중복되지 않는다', async () => {
  const { volunteerHours, merge1365 } = await import('../public/logic.js');
  const rec = { date: '2026-03-02', title: 'a', minutes: 120, hours: 2 };
  const once = merge1365([{ id: 'm', hours: 1 }], [rec]);
  const twice = merge1365(once, [rec]);
  assert.equal(twice.length, 2);
  assert.equal(volunteerHours(twice, { totalMinutes: 600 }), 11);
  assert.equal(volunteerHours(twice, null), 3);
});
