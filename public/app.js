import { home, exam, seat } from './views-main.js';
import { vol, job } from './views-more.js';
import { essay, me } from './views-me.js';
import { school } from './school.js';
import { el, api, link, loadInto, store, save } from './ui.js';

const VIEWS = { home, school, exam, seat, vol, job, essay, me };
const view = document.getElementById('view');
const nav = document.getElementById('tabs');

function open(name) {
  const key = Object.hasOwn(VIEWS, name) ? name : 'home';
  for (const t of nav.children) t.classList.toggle('on', t.dataset.tab === key);
  // 탭마다 새 칸을 써서, 늦게 도착한 이전 탭의 결과가 섞이지 않게 한다.
  const page = document.createElement('div');
  view.replaceChildren(page);
  VIEWS[key](page);
}
function wire() {
  for (const t of nav.children) t.onclick = () => { location.hash = t.dataset.tab; };
}

// 확장 기능(lib/ext, public/ext)은 서버가 알려 주는 대로 탭을 붙인다. 하나가 깨져도 나머지는 동작한다.
async function loadExtensions() {
  try {
    for (const { id, label } of await api('/api/ext')) {
      try {
        const render = (await import(`./ext/${id}.js`)).default;
        VIEWS[`x-${id}`] = (page) => render(page, { el, api, link, loadInto, store, save });
        const button = el('button', {}, label);
        button.dataset.tab = `x-${id}`;
        nav.insertBefore(button, nav.querySelector('[data-tab="me"]'));
      } catch (error) {
        console.warn(`확장 ${id} 화면을 못 불러왔어요: ${error.message}`);
      }
    }
  } catch { /* 확장이 없어도 된다 */ }
}

await loadExtensions();
wire();
addEventListener('hashchange', () => open(location.hash.slice(1)));
open(location.hash.slice(1));
