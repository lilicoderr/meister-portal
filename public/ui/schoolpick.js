// 학교 고르기: 지역 → 종류 → 학교를 누른다.
import { el, store, save, api, loadInto } from '../ui.js';
import { chips, button, toast } from './kit.js';
import { school as schedule } from '../school.js';

let cache = null;
const all = () => (cache ??= api('/api/high-schools').catch((error) => { cache = null; throw error; }));

export function schoolPage(view) {
  const rerender = () => schoolPage(view);
  const detail = el('div');
  if (store.school) {
    const grade = chips({ label: '학년', options: [['', '전 학년'], ['1', '1학년'], ['2', '2학년'], ['3', '3학년']], value: store.school.grade || '', onChange: (v) => { store.school.grade = v; save(); rerender(); } });
    view.replaceChildren(el('div', { class: 'card' }, el('div', { class: 'row between' }, el('h3', {}, `🏫 ${store.school.name}`), button('학교 바꾸기', () => { store.school = null; save(); rerender(); }, 'btn quiet')), grade), detail);
    schedule(detail);
    return;
  }
  const box = el('div');
  view.replaceChildren(el('p', { class: 'sub' }, '지역과 학교 종류를 누른 뒤 우리 학교를 누르세요. 고른 학교는 이 브라우저에만 저장돼요.'), box);
  loadInto(box, all, ({ schools, hasKey }) => {
    const pick = { region: '', type: '마이스터' };
    const list = el('div', { class: 'chips' });
    const regions = [...new Set(schools.map((s) => s.region))];
    const paint = () => {
      const found = schools.filter((s) => (!pick.region || s.region === pick.region) && (pick.type === '전부' || s.type === pick.type)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      list.replaceChildren(...(!pick.region && found.length > 80 ? [el('p', { class: 'sub' }, `${found.length}곳이에요. 지역을 먼저 눌러 주세요.`)]
        : found.map((s) => el('button', { type: 'button', class: 'chip', onclick: () => { store.school = { office: s.office, code: s.code, name: s.name, type: s.type, grade: store.profile?.grade || '' }; save(); toast(`${s.name} 선택`); rerender(); } }, s.name))));
    };
    paint();
    return [
      hasKey ? null : el('p', { class: 'note bad' }, '나이스 키가 없어 학교 목록이 일부만 보여요.'),
      el('div', { class: 'card' },
        chips({ label: '지역', options: regions.map((r) => [r, r.replace(/특별자치(시|도)|특별시|광역시/, '')]), value: '', onChange: (v) => { pick.region = v; paint(); } }),
        chips({ label: '학교 종류', options: [['마이스터', '마이스터고'], ['특성화', '특성화고'], ['전부', '전부']], value: pick.type, onChange: (v) => { pick.type = v; paint(); } }),
        list),
    ].filter(Boolean);
  });
}
