// 오늘 · 자격증 · 빈자리
import { el, store, save, api, download, link, loadInto } from './ui.js';
import { loadSchool, keyNotice } from './school.js';
import { today, dday, buildEvents, upcoming, conflicts, toICS, volunteerHours } from './logic.js';

const GRADE_LIST = ['기능사', '산업기사', '기사', '기능장', '기술사'];

export async function loadRounds() {
  const year = Number(today().slice(0, 4));
  const results = await Promise.allSettled([api(`/api/exams?year=${year}`), api(`/api/exams?year=${year + 1}`)]);
  if (results.every((r) => r.status === 'rejected')) throw results[0].reason;
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value.rounds : []));
}

const myEvents = (rounds, school = []) => buildEvents({ school, rounds, grades: store.grades, mine: store.myRounds, volunteers: store.savedVol, jobs: store.savedJobs, custom: store.custom });
const range = (e) => (e.from === e.to ? e.from.slice(5) : `${e.from.slice(5)} ~ ${e.to.slice(5)}`);

function eventCard(e) {
  const ongoing = e.from <= today() && e.to >= today();
  return el('div', { class: 'card row' },
    el('span', { class: 'dday' }, ongoing ? (e.type === 'reg' ? '접수중' : '진행중') : dday(e.from)),
    el('div', { class: 'grow' }, el('div', {}, e.title), el('div', { class: 'sub' }, el('span', { class: 'tag' }, e.area), range(e))),
    el('button', { class: 'ghost', onclick: () => download('일정.ics', toICS([e]), 'text/calendar') }, '캘린더'));
}

export function home(view) {
  const box = el('div');
  view.replaceChildren(box);
  const both = async () => {
    const [rounds, school] = await Promise.all([loadRounds(), loadSchool().catch((error) => ({ events: [], hasKey: true, total: 0, received: 0, error: error.message }))]);
    return { rounds, school };
  };
  loadInto(box, both, ({ rounds, school }) => {
    const list = upcoming(myEvents(rounds, school.events));
    const clash = conflicts(list);
    const nextReg = list.find((e) => e.type === 'reg');
    const hours = volunteerHours(store.volLogs, store.official1365);
    const title = el('input', { placeholder: '내 일정 (예: 중간고사)', required: true });
    const date = el('input', { type: 'date', required: true, value: today() });
    return [
      el('div', { class: 'card row' },
        el('div', {}, el('div', { class: 'sub' }, '다음 원서접수'), el('b', {}, nextReg ? `${nextReg.title} · ${dday(nextReg.from)}` : '공개된 접수 일정이 없어요')),
        el('div', {}, el('div', { class: 'sub' }, '내 자격증'), el('b', {}, `${store.certs.length}개`)),
        el('div', {}, el('div', { class: 'sub' }, '봉사시간'), el('b', {}, `${hours} / ${store.volGoal}시간`))),
      school.error ? el('div', { class: 'card warn' }, `학사일정을 못 받았어요: ${school.error}`) : null,
      store.school ? keyNotice(school) : el('div', { class: 'card' }, '학교 탭에서 우리 학교를 고르면 학교 시험·행사와 겹치는지도 알려 줘요.'),
      ...clash.map(([a, b]) => el('div', { class: 'card warn' }, `⚠ 날짜가 겹칠 수 있어요: "${a.title}"(${range(a)}) ↔ "${b.title}"(${range(b)})`)),
      store.myRounds.length ? null : el('div', { class: 'card' }, '접수한 시험이 있으면 자격증 탭에서 "접수함"에 체크하세요. 그 회차의 시험일·발표일이 여기에 나오고, 봉사와 겹치면 알려 줘요.'),
      el('h2', {}, '다가오는 일정 (120일)'),
      el('div', { class: 'controls' }, el('button', { class: 'act', onclick: () => download('마이스터일정.ics', toICS(list), 'text/calendar') }, '전부 휴대폰 캘린더에 담기'), el('span', { class: 'sub' }, '원서접수와 지원 마감은 하루 전 알림이 들어가요')),
      ...(list.length ? list.map(eventCard) : [el('p', { class: 'sub' }, '표시할 일정이 없어요. 자격증 탭에서 등급을 고르거나 봉사·채용을 담아 보세요.')]),
      el('h2', {}, '내 일정 추가'),
      el('form', { class: 'controls', onsubmit: (ev) => { ev.preventDefault(); store.custom.push({ id: `my-${Date.now()}`, title: title.value, date: date.value }); save(); home(view); } }, title, date, el('button', { class: 'act' }, '추가')),
      ...store.custom.map((c) => el('div', { class: 'controls' }, `${c.date} ${c.title}`, el('button', { class: 'ghost', onclick: () => { store.custom = store.custom.filter((x) => x.id !== c.id); save(); home(view); } }, '삭제'))),
    ].filter(Boolean);
  });
}

export function exam(view) {
  const box = el('div', { class: 'scroll' });
  const picks = el('div', { class: 'controls' }, GRADE_LIST.map((g) => el('label', {},
    el('input', { type: 'checkbox', checked: store.grades.includes(g), onchange: (ev) => { store.grades = ev.target.checked ? [...store.grades, g] : store.grades.filter((x) => x !== g); save(); exam(view); } }), ` ${g}`)));
  view.replaceChildren(picks, el('div', { class: 'controls' }, link('https://www.q-net.or.kr', '큐넷에서 확인·접수')), box);
  loadInto(box, loadRounds, (rounds) => {
    const rows = rounds.filter((r) => store.grades.includes(r.grade)).filter((r) => [r.pracPass, r.docPass, r.pracExam, r.docExam].some((s) => s && s.to >= today()));
    if (!rows.length) return [];
    const cell = (s) => el('td', {}, s ? (s.from === s.to ? s.from.slice(2) : `${s.from.slice(2)} ~ ${s.to.slice(5)}`) : '—');
    const mineBox = (r) => el('input', { type: 'checkbox', checked: store.myRounds.includes(r.id), onchange: (ev) => {
      store.myRounds = ev.target.checked ? [...new Set([...store.myRounds, r.id])] : store.myRounds.filter((x) => x !== r.id);
      save();
    } });
    return el('table', {}, el('tr', {}, ['접수함', '시험', '필기접수', '필기', '필기발표', '실기접수', '실기', '실기발표'].map((h) => el('th', {}, h))),
      rows.map((r) => el('tr', {}, el('td', {}, mineBox(r)), el('td', {}, r.name), cell(r.docReg), cell(r.docExam), cell(r.docPass), cell(r.pracReg), cell(r.pracExam), cell(r.pracPass))));
  });
}

let watchTimer = null;
const openCount = (rows) => rows.filter((r) => /[1-9]/.test(r.open)).length;

export function seat(view) {
  clearInterval(watchTimer);
  const jongmok = el('input', { placeholder: '종목 (예: 컴퓨터응용선반)', value: store.watch.jongmok, required: true });
  const region = el('input', { placeholder: '지역 (예: 대구, 비우면 전국)', value: store.watch.region });
  const auto = el('input', { type: 'checkbox' });
  const box = el('div', { class: 'scroll' });
  let before = null;
  const check = () => loadInto(box, () => api(`/api/seats?jongmok=${encodeURIComponent(store.watch.jongmok)}&region=${encodeURIComponent(store.watch.region)}`), (data) => {
    const open = openCount(data.rows);
    if (before !== null && open > before && globalThis.Notification?.permission === 'granted') new Notification('큐넷 빈자리', { body: `${store.watch.jongmok}: 자리 있는 시험장 ${open}곳` });
    before = open;
    return [
      el('p', { class: 'sub' }, `${new Date(data.at).toLocaleTimeString('ko-KR')} 조회 · ${data.note || `시험장 ${data.rows.length}건 중 자리 있음 ${open}건`}`),
      data.rows.length ? el('table', {}, el('tr', {}, ['지역', '시험장', '시험일', '정원', '잔여'].map((h) => el('th', {}, h))),
        data.rows.map((r) => el('tr', {}, el('td', {}, r.region), el('td', {}, r.place), el('td', {}, r.date), el('td', {}, r.capacity), el('td', { class: /[1-9]/.test(r.open) ? 'ok' : '' }, r.open)))) : null,
    ].filter(Boolean);
  });
  const run = (ev) => {
    ev?.preventDefault();
    store.watch = { jongmok: jongmok.value.trim(), region: region.value.trim() };
    save();
    before = null;
    clearInterval(watchTimer);
    if (auto.checked) {
      globalThis.Notification?.requestPermission();
      watchTimer = setInterval(() => { if (!box.isConnected) clearInterval(watchTimer); else check(); }, 5 * 60_000);
    }
    check();
  };
  view.replaceChildren(
    el('div', { class: 'card' }, '알림 전용이에요. 접수는 직접 해야 해요. 큐넷에 부담을 주지 않도록 자동 확인은 5분 간격이고, 이 화면을 열어 둔 동안만 동작해요. 접수 기간이 아니면 자리 정보가 없어요.'),
    el('form', { class: 'controls', onsubmit: run }, jongmok, region, el('label', {}, auto, ' 5분마다 확인하고 알림'), el('button', { class: 'act' }, '빈자리 확인')),
    box);
}
