// 학사일정 불러오기와 목록.
import { el, store, api, link, loadInto } from './ui.js';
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

/** 고른 학교의 학사일정 목록. 학교 고르기는 ui/schoolpick.js 가 맡는다. */
export function school(view) {
  loadInto(view, loadSchool, (data) => [keyNotice(data),
    ...data.events.map((e) => el('div', { class: 'card row' }, el('span', { class: 'due' }, e.date.slice(5)),
      el('div', { class: 'grow' }, e.name), el('span', { class: 'tag' }, e.off ? '쉬는 날' : e.attend ? '빠지기 어려움' : '학교 행사')))].filter(Boolean));
}
