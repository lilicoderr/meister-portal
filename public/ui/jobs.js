// 통합 채용 공고: 누르기만으로 거르고, 카드에서 바로 합격 사례·자소서로 넘어간다.
import { el, store, save, api, link, loadInto } from '../ui.js';
import { dday } from '../logic.js';
import { publicRows, mmaRows } from '../ext/jobs.js';
import { chips, skeleton, empty, button, toast, go } from './kit.js';
import { REGIONS, FIELDS } from './catalog.js';
import { watch, filterJobs, sortJobs, startFeed, SOURCE_NAMES } from './jobfeed.js';

const PAGE = 40;
export const companyOf = (job) => String(job.org || '').replace(/\(주\)|㈜|주식회사/g, '').trim();

/** 다른 화면(자소서, 합격 사례)으로 회사를 들고 간다. */
export function carry(hash, focus) {
  store.focus = focus;
  save();
  go(hash);
}

export function toggleTarget(company) {
  const targets = store.targets || [];
  store.targets = targets.includes(company) ? targets.filter((c) => c !== company) : [...targets, company];
  save();
  return store.targets.includes(company);
}

export async function detailNodes(job) {
  const source = el('p', { class: 'sub' }, `출처: ${SOURCE_NAMES[job.source]} · `, job.raw.url || job.raw.link ? link(job.raw.url || job.raw.link, '원문', 'textlink') : '', ' · 지원 전에 원문에서 자격과 마감을 확인하세요.');
  if (job.source === 'mma') return [...mmaRows(el, link, job.raw).filter(Boolean), source];
  if (job.source === 'public') {
    const detail = await api(`/api/ext/jobs/detail?kind=public&id=${job.raw.sn}`);
    return [...publicRows(el, link, job.raw, detail).filter(Boolean), source];
  }
  const detail = await api(`/api/ext/hiring/detail?source=${job.source}&id=${encodeURIComponent(job.raw.id)}&title=${encodeURIComponent(job.title)}`);
  return [el('p', { class: 'pre' }, detail.text || detail.note || '상세 글을 읽지 못했어요.'), source];
}

export function jobCard(job) {
  const body = el('div', { class: 'detail', hidden: true });
  const company = companyOf(job);
  const open = button('자세히', () => {
    body.hidden = !body.hidden;
    open.textContent = body.hidden ? '자세히' : '접기';
    open.setAttribute('aria-expanded', String(!body.hidden));
    if (!body.hidden && !body.childNodes.length) loadInto(body, () => detailNodes(job), (nodes) => nodes);
  }, 'btn ghost');
  open.setAttribute('aria-expanded', 'false');
  const saved = () => store.savedJobs.some((x) => x.id === job.id);
  const keep = button(saved() ? '★ 담음' : '☆ 담기', () => {
    store.savedJobs = saved() ? store.savedJobs.filter((x) => x.id !== job.id) : [...store.savedJobs, { id: job.id, title: job.title, org: job.org, until: job.until }];
    save();
    keep.textContent = saved() ? '★ 담음' : '☆ 담기';
    toast(saved() ? '마감일을 내 일정에 넣었어요' : '일정에서 뺐어요');
  }, 'btn ghost');
  const left = job.until ? dday(job.until) : job.untilText || '마감 미기재';
  const urgent = /^D-(DAY|[0-3])$/.test(left);
  return el('article', { class: 'card job' },
    el('div', { class: 'job-head' },
      el('span', { class: `due${urgent ? ' urgent' : ''}` }, left),
      el('div', { class: 'grow' },
        el('h3', {}, job.title),
        el('p', { class: 'sub' }, [job.org, job.region].filter(Boolean).join(' · ')),
        el('div', { class: 'tags' },
          job.level === 'marked' ? el('span', { class: 'tag good' }, '고졸 대상') : job.level === 'open' ? el('span', { class: 'tag' }, '고졸 지원 확인 필요') : null,
          el('span', { class: 'tag' }, SOURCE_NAMES[job.source]),
          ...job.tags.slice(0, 2).map((t) => el('span', { class: 'tag' }, String(t).slice(0, 30)))))),
    el('div', { class: 'actions' }, open, keep,
      company ? button('합격 사례', () => carry('#essay/read', { company }), 'btn ghost') : null,
      company ? button('✍ 자소서 쓰기', () => carry('#essay/write', { company, role: job.title }), 'btn') : null,
      company ? button('목표로', () => toast(toggleTarget(company) ? `${company}를 목표 기업에 넣었어요` : `${company}를 목표에서 뺐어요`), 'btn quiet') : null),
    body);
}

export function jobs(view) {
  const filter = { level: 'open', region: '전국', field: '전체', source: '전체', company: '', keyword: '', by: 'fit', ...(store.jobView || {}) };
  filter.company = '';
  filter.keyword = '';
  let limit = PAGE;
  let data = { items: [], status: {}, done: 0, total: 0, loading: true };
  const open = new Map(); // 펼쳐 둔 카드는 목록이 갱신돼도 그대로 둔다.
  const progress = el('div', { class: 'progress', role: 'status' });
  const sources = el('div', { class: 'tags' });
  const targets = el('div');
  const count = el('p', { class: 'sub', 'aria-live': 'polite' });
  const list = el('div');
  const more = button('더 보기', () => { limit += PAGE; paint(); }, 'btn wide ghost');

  const set = (key) => (value) => {
    filter[key] = value;
    limit = PAGE;
    store.jobView = { ...filter, company: '', keyword: '' };
    save();
    paint();
  };

  function paint() {
    const found = sortJobs(filterJobs(data.items, filter), filter.by);
    count.textContent = `${found.length.toLocaleString()}건 ${data.loading ? '· 계속 받는 중' : `· 전체 ${data.items.length.toLocaleString()}건 중`}`;
    progress.hidden = !data.loading;
    progress.replaceChildren(el('i', { style: `width:${data.total ? Math.round((data.done / data.total) * 100) : 5}%` }), el('span', {}, `공고를 받는 중 ${data.done}/${data.total || '…'}`));
    sources.replaceChildren(...Object.entries(data.status).map(([id, s]) => el('span', { class: `tag${s.state === 'failed' ? ' bad' : ''}`, title: s.note || '' },
      `${SOURCE_NAMES[id] || id} ${s.state === 'failed' ? '실패' : s.count.toLocaleString()}`)));
    const cards = found.slice(0, limit).map((job) => {
      if (!open.has(job.id)) open.set(job.id, jobCard(job));
      return open.get(job.id);
    });
    list.replaceChildren(...(cards.length ? cards : [data.loading ? skeleton(4) : empty('조건에 맞는 공고가 없어요. 위의 조건을 넓혀 보세요.')]));
    more.hidden = found.length <= limit;
  }

  const paintTargets = () => {
    const mine = store.targets || [];
    targets.replaceChildren(...(mine.length ? [chips({ label: '목표 기업', options: [['', '모든 회사'], ...mine.map((c) => [c, `🎯 ${c}`])], value: filter.company, onChange: set('company') })] : []));
  };

  const search = el('input', { type: 'search', placeholder: '(선택) 직접 검색', 'aria-label': '직접 검색', oninput: (ev) => { filter.keyword = ev.target.value; limit = PAGE; paint(); } });
  view.replaceChildren(
    el('div', { class: 'filters card' },
      chips({ label: '고졸 조건', options: [['marked', '고졸 대상만'], ['open', '고졸 지원 가능성까지'], ['all', '전부']], value: filter.level, onChange: set('level') }),
      chips({ label: '지역', options: ['전국', ...REGIONS], value: filter.region, onChange: set('region') }),
      chips({ label: '분야', options: ['전체', ...FIELDS.map(([name]) => name)], value: filter.field, onChange: set('field') }),
      el('details', {}, el('summary', {}, '더 보기: 출처 · 정렬 · 직접 검색'),
        chips({ label: '출처', options: [['전체', '모든 출처'], ...Object.entries(SOURCE_NAMES)], value: filter.source, onChange: set('source') }),
        chips({ label: '정렬', options: [['fit', '고졸 대상 먼저'], ['deadline', '마감 빠른 순']], value: filter.by, onChange: set('by') }),
        search),
      targets),
    progress, sources,
    el('div', { class: 'row between' }, count, button('새로 받기', () => { startFeed(true); open.clear(); toast('공고를 새로 받아요'); watch(list, (d) => { data = d; paint(); }); }, 'btn quiet')),
    list, more);
  paintTargets();
  watch(list, (d) => { data = d; paint(); });
}
