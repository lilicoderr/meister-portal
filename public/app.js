import { home, exam, seat } from './views-main.js';
import { vol, job } from './views-more.js';
import { essay, me } from './views-me.js';
import { school } from './school.js';

const VIEWS = { home, school, exam, seat, vol, job, essay, me };
const view = document.getElementById('view');
const tabs = [...document.querySelectorAll('#tabs button')];

function open(name) {
  const key = Object.hasOwn(VIEWS, name) ? name : 'home';
  for (const t of tabs) t.classList.toggle('on', t.dataset.tab === key);
  // 탭마다 새 칸을 써서, 늦게 도착한 이전 탭의 결과가 섞이지 않게 한다.
  const page = document.createElement('div');
  view.replaceChildren(page);
  VIEWS[key](page);
}
for (const t of tabs) t.onclick = () => { location.hash = t.dataset.tab; };
addEventListener('hashchange', () => open(location.hash.slice(1)));
open(location.hash.slice(1));
