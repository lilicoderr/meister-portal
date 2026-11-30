// 학교 탭과 학사일정 비교.
import { el, store, save, api, link, loadInto } from './ui.js';
import { today, schoolSpan } from './logic.js';

let cache = null; // { key, promise }

/** 고른 학교의 오늘부터 6개월 학사일정(학년 반영). 학교를 안 골랐으면 빈 목록. */
export function loadSchool() {
  const school = store.school;
  if (!school) return Promise.resolve({ events: [], hasKey: true, total: 0, received: 0 });
  const [from, to] = schoolSpan(today(), school);
  const key = `${school.office}:${school.code}:${from}`;
  if (cache?.key !== key) {
    const promise = api(`/api/schedule?office=${school.office}&code=${school.code}&from=${from}&to=${to}`);
    promise.catch(() => { cache = null; });
    cache = { key, promise };
  }
  return cache.promise.then((data) => ({ ...data, events: data.events.filter((e) => !school.grade || !e.grades.length || e.grades.includes(school.grade)) }));
}

export function keyNotice(data) {
  if (data.hasKey || data.received >= data.total) return null;
  return el('div', { class: 'card warn' }, `나이스 키가 없어 학사일정 ${data.total}건 중 ${data.received}건만 받았어요. 겹침 검사가 불완전해요. `,
    link('https://open.neis.go.kr', '무료 키 발급(나이스 교육정보 개방 포털)'), ' 후 NEIS_API_KEY 또는 사용자 폴더의 .meister-portal\\neis-key.txt 에 넣고 서버를 다시 켜세요.');
}

export function school(view) {
  const name = el('input', { placeholder: '학교 이름 (예: 마이스터고)', required: true });
  const results = el('div');
  const list = el('div');
  const search = (ev) => {
    ev.preventDefault();
    loadInto(results, () => api(`/api/schools?name=${encodeURIComponent(name.value.trim())}`), (data) => [
      data.total > data.schools.length ? el('p', { class: 'sub' }, `${data.total}곳 중 ${data.schools.length}곳만 보여요. 이름을 더 정확히 입력하세요.`) : null,
      ...data.schools.map((s) => el('div', { class: 'card row' }, el('div', { class: 'grow' }, el('div', {}, s.name), el('div', { class: 'sub' }, `${s.region} · ${s.kind || ''}`)),
        el('button', { class: 'act', onclick: () => { store.school = { office: s.office, code: s.code, name: s.name, grade: store.school?.grade || '' }; save(); school(view); } }, '우리 학교'))),
    ].filter(Boolean));
  };
  const grade = el('select', { onchange: (ev) => { store.school.grade = ev.target.value; save(); school(view); } },
    [['', '전 학년'], ['1', '1학년'], ['2', '2학년'], ['3', '3학년']].map(([v, t]) => el('option', { value: v }, t)));
  grade.value = store.school?.grade || '';
  view.replaceChildren(
    el('p', { class: 'sub' }, '학교를 고르면 학사일정을 자격 시험·원서접수·봉사 날짜와 비교해요. 고른 학교는 이 브라우저에만 저장돼요.'),
    el('form', { class: 'controls', onsubmit: search }, name, el('button', { class: 'act' }, '학교 찾기')), results,
    ...(store.school ? [el('h2', {}, `${store.school.name} 학사일정`), el('div', { class: 'controls' }, grade,
      el('button', { class: 'ghost', onclick: () => { delete store.school; store.school = null; save(); school(view); } }, '학교 해제')), list] : []));
  if (store.school) {
    loadInto(list, loadSchool, (data) => [keyNotice(data),
      ...data.events.map((e) => el('div', { class: 'card row' }, el('span', { class: 'dday' }, e.date.slice(5)),
        el('div', { class: 'grow' }, e.name), el('span', { class: 'tag' }, e.off ? '쉬는 날' : e.attend ? '빠지기 어려움' : '학교 행사')))].filter(Boolean));
  }
}
