// 내 스펙: 전부 눌러서 고른다. AI 자소서와 홈 화면이 이 내용을 쓴다.
import { el, store, save } from '../ui.js';
import { chips, field, button, go } from './kit.js';
import { PROFILE_GROUPS, MAJORS, COMPANIES, emptyProfile } from './catalog.js';
import { myFacts } from './writer.js';

export function profile(view) {
  store.profile = { ...emptyProfile(), ...(store.profile || {}) };
  const summary = el('div', { class: 'card', 'aria-live': 'polite' });
  const paint = () => {
    const facts = myFacts();
    summary.replaceChildren(el('h3', {}, `지금까지 고른 내용 ${facts.length}개`),
      facts.length ? el('ul', {}, facts.map((f) => el('li', {}, f))) : el('p', { class: 'sub' }, '아래에서 해당하는 것을 눌러 보세요.'),
      el('div', { class: 'actions' }, button('✍ 이걸로 자소서 쓰기', () => go('#essay/write'), 'btn')));
  };
  const set = (key) => (value) => { store.profile[key] = value; save(); paint(); };
  view.replaceChildren(
    el('div', { class: 'card' },
      field('학년', chips({ label: '학년', options: [['1', '1학년'], ['2', '2학년'], ['3', '3학년']], value: String(store.profile.grade), onChange: set('grade') })),
      field('전공', chips({ label: '전공', options: MAJORS, value: store.profile.major, custom: '학과 계열', onChange: set('major') })),
      ...PROFILE_GROUPS.map(([key, title, options, custom]) => field(title, chips({ label: title, options, value: store.profile[key] || [], custom, onChange: set(key) }),
        key === 'stories' ? '여기 적은 일이 자소서를 가장 나답게 만들어요. 실제로 겪은 것만 적으세요.' : null)),
      field('목표 기업', chips({ label: '목표 기업', options: COMPANIES, value: store.targets || [], custom: '회사 이름', onChange: (v) => { store.targets = v; save(); } }),
        '고르면 채용 공고와 홈 화면에서 먼저 보여 줘요.')),
    summary);
  paint();
}
