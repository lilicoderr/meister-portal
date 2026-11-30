// 홈: 처음이면 누를 것을 순서대로 알려 주고, 각 칸은 데이터가 오는 대로 따로 채운다.
import { el, store, api, loadInto } from '../ui.js';
import { today, dday, buildEvents, upcoming, conflicts, volunteerHours } from '../logic.js';
import { loadRounds } from '../views-main.js';
import { loadSchool } from '../school.js';
import { button, skeleton, empty, go } from './kit.js';
import { watch, filterJobs, sortJobs } from './jobfeed.js';
import { jobCard } from './jobs.js';
import { myFacts } from './writer.js';

function steps() {
  const list = [
    [Boolean(store.school), '우리 학교 고르기', '#plan/school'],
    [myFacts().length >= 3, '내 스펙 눌러서 채우기', '#me/profile'],
    [(store.targets || []).length > 0, '목표 기업 정하기', '#me/profile'],
    [(store.essays || []).length > 0, 'AI로 첫 자소서 만들어 보관하기', '#essay/write'],
  ];
  const done = list.filter(([ok]) => ok).length;
  if (done === list.length) return null;
  return el('section', { class: 'card start' }, el('h3', {}, `시작하기 ${done}/${list.length}`),
    el('ol', { class: 'steps' }, list.map(([ok, text, hash]) => el('li', { class: ok ? 'done' : '' }, el('button', { type: 'button', class: ok ? 'btn quiet' : 'btn', onclick: () => go(hash) }, `${ok ? '✔ ' : ''}${text}`)))));
}

const tile = (label, value, hint, hash) => el('button', { type: 'button', class: 'tile', onclick: () => go(hash) },
  el('span', { class: 'sub' }, label), el('b', {}, value), el('span', { class: 'sub' }, hint));

export function home(view) {
  const next = el('div');
  const targets = el('div');
  const soon = el('div');
  const news = el('div');
  const hours = volunteerHours(store.volLogs, store.official1365);
  view.replaceChildren(...[
    steps(),
    el('div', { class: 'tiles' },
      tile('내 자격증', `${new Set([...(store.profile?.certs || []), ...store.certs.map((c) => c.title)]).size}개`, '눌러서 고치기', '#me/profile'),
      tile('봉사시간', `${hours}시간`, `목표 ${store.volGoal}시간`, '#me/record'),
      tile('담은 공고', `${store.savedJobs.length}건`, '마감은 일정에 표시', '#plan/timeline'),
      tile('보관한 자소서', `${store.essays.length}편`, '보관함 열기', '#essay/box')),
    el('section', {}, el('h2', {}, '이번 2주 일정'), next),
    el('section', {}, el('div', { class: 'row between' }, el('h2', {}, (store.targets || []).length ? '🎯 목표 기업 공고' : '고졸 대상 공고'), button('전체 보기', () => go('#jobs/all'), 'btn quiet')), targets),
    el('section', {}, el('h2', {}, '마감이 가까운 고졸 대상 공고'), soon),
    el('section', {}, el('div', { class: 'row between' }, el('h2', {}, '새 대회·장학 공지'), button('전체 보기', () => go('#act/notices'), 'btn quiet')), news),
  ].filter(Boolean));

  loadInto(next, async () => {
    const [rounds, school] = await Promise.all([loadRounds(), loadSchool().catch(() => ({ events: [] }))]);
    return upcoming(buildEvents({ rounds, grades: store.grades, mine: store.myRounds, volunteers: store.savedVol, jobs: store.savedJobs, custom: store.custom, school: school.events }), today(), 14);
  }, (events) => {
    const clash = conflicts(events).slice(0, 3).map(([a, b]) => el('p', { class: 'note bad' }, `⚠ 겹칠 수 있어요: ${a.title} ↔ ${b.title}`));
    const rows = events.slice(0, 6).map((e) => el('div', { class: 'line' }, el('span', { class: 'due' }, e.from <= today() ? '진행중' : dday(e.from)), el('span', { class: 'tag' }, e.area), el('span', { class: 'grow' }, e.title)));
    return rows.length ? [...clash, el('div', { class: 'card' }, rows), button('내 일정 전부 보기', () => go('#plan/timeline'), 'btn quiet')] : [empty('2주 안에 예정된 일정이 없어요.')];
  });

  const cards = new Map();
  const card = (job) => { if (!cards.has(job.id)) cards.set(job.id, jobCard(job)); return cards.get(job.id); };
  targets.replaceChildren(skeleton(2));
  soon.replaceChildren(skeleton(2));
  watch(soon, (data) => {
    const mine = store.targets || [];
    const pool = mine.length ? mine.flatMap((company) => filterJobs(data.items, { level: 'all', company })) : [];
    const wanted = sortJobs([...new Map(pool.map((j) => [j.id, j])).values()]).slice(0, 3);
    const marked = sortJobs(filterJobs(data.items, { level: 'marked' }));
    targets.replaceChildren(...(wanted.length ? wanted.map(card) : data.loading ? [skeleton(2)]
      : [empty(mine.length ? '목표 기업이 낸 공고가 지금은 없어요.' : '목표 기업을 정하면 그 회사 공고를 먼저 보여 줘요.', button('목표 기업 고르기', () => go('#me/profile'), 'btn ghost'))]));
    const rest = marked.filter((j) => !wanted.some((w) => w.id === j.id)).slice(0, 4);
    soon.replaceChildren(...(rest.length ? rest.map(card) : [data.loading ? skeleton(2) : empty('지금은 해당 공고가 없어요.')]),
      data.loading ? el('p', { class: 'sub', role: 'status' }, `공고를 더 받는 중 ${data.done}/${data.total}`) : '');
  });

  loadInto(news, () => api('/api/ext/notices/list'), (data) => [el('div', { class: 'card' }, data.items.slice(0, 5).map((n) =>
    el('div', { class: 'line' }, el('span', { class: 'sub' }, n.date || ''), el('button', { type: 'button', class: 'textlink grow', onclick: () => go('#act/notices') }, n.title))))]);
}
