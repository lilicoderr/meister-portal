// 화면 이동. 주소는 #묶음/화면. 화면마다 새 칸을 써서 늦게 도착한 이전 결과가 섞이지 않게 한다.
import { el, api, link, loadInto, store, save } from './ui.js';
import { timeline, exam, seat } from './views-main.js';
import { vol, job as companies } from './views-more.js';
import { essay as vault, me as record } from './views-me.js';
import { home } from './ui/home.js';
import { jobs } from './ui/jobs.js';
import { writer } from './ui/writer.js';
import { reader } from './ui/reader.js';
import { profile } from './ui/profile.js';
import { schoolPage } from './ui/schoolpick.js';
import { startFeed } from './ui/jobfeed.js';
import notices from './ext/notices.js';

const SECTIONS = [
  { id: 'home', icon: '🏠', label: '홈', pages: [['main', '홈', home]] },
  { id: 'plan', icon: '📅', label: '일정·자격', pages: [['timeline', '내 일정', timeline], ['exam', '시험 일정', exam], ['seat', '빈자리', seat], ['school', '학교', schoolPage]] },
  { id: 'jobs', icon: '💼', label: '취업', pages: [['all', '채용 공고', jobs], ['company', '병역지정업체', companies]] },
  { id: 'essay', icon: '✍️', label: '자소서', pages: [['write', 'AI로 쓰기', writer], ['read', '합격 사례', reader], ['box', '보관함', vault]] },
  { id: 'act', icon: '🏅', label: '활동', pages: [['vol', '봉사', vol], ['notices', '대회·장학', (view) => notices(view, { el, api, link, loadInto, store, save })]] },
  { id: 'me', icon: '🙂', label: '내 정보', pages: [['profile', '내 스펙', profile], ['record', '기록·1365·백업', record]] },
];

const nav = document.getElementById('nav');
const subnav = document.getElementById('subnav');
const main = document.getElementById('view');
const heading = document.getElementById('title');

function open() {
  const [sectionId, pageId] = location.hash.slice(1).split('/');
  const section = SECTIONS.find((s) => s.id === sectionId) || SECTIONS[0];
  const page = section.pages.find((p) => p[0] === pageId) || section.pages[0];
  for (const item of nav.children) {
    if (item.dataset.id === section.id) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  }
  heading.textContent = section.id === 'home' ? '오늘의 나' : section.label;
  document.title = `${section.label} · 마이스터 포털`;
  subnav.hidden = section.pages.length < 2;
  subnav.replaceChildren(...section.pages.map(([id, label]) => {
    const a = el('a', { href: `#${section.id}/${id}` }, label);
    if (id === page[0]) a.setAttribute('aria-current', 'page');
    return a;
  }));
  const box = document.createElement('div');
  main.replaceChildren(box);
  page[2](box);
  window.scrollTo(0, 0);
}

nav.replaceChildren(...SECTIONS.map((s) => {
  const a = el('a', { href: `#${s.id}/${s.pages[0][0]}` }, el('span', { class: 'icon' }, s.icon), el('span', {}, s.label));
  a.dataset.id = s.id;
  a.firstChild.setAttribute('aria-hidden', 'true');
  return a;
}));
addEventListener('hashchange', open);
open();
startFeed(); // 취업 탭을 열기 전에 미리 받아 둔다.
