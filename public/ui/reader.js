// 합격 사례 읽기: 회사를 누르면 바로 목록, 글은 그 자리에서 펼친다.
import { el, store, save, api, link, loadInto } from '../ui.js';
import { chips, button, empty } from './kit.js';
import { COMPANIES } from './catalog.js';
import { carry } from './jobs.js';

function card(item, company) {
  const body = el('div', { class: 'detail', hidden: true });
  const open = button('읽기', () => {
    body.hidden = !body.hidden;
    open.textContent = body.hidden ? '읽기' : '접기';
    if (!body.hidden && !body.childNodes.length) {
      loadInto(body, () => api(`/api/ext/essays/detail?id=${item.id}`), (d) => [el('p', { class: 'pre' }, d.text), el('p', { class: 'sub' }, '출처: ', link(d.url, '링커리어 원문', 'textlink'), ' · 구성만 참고하고 문장은 옮겨 쓰지 마세요.')]);
    }
  }, 'btn ghost');
  return el('article', { class: 'card' },
    el('h3', {}, item.title),
    el('p', { class: 'sub' }, [item.passed && `합격 ${item.passed}`, item.snippet].filter(Boolean).join(' · ')),
    el('div', { class: 'actions' }, open, button('✍ 이 회사 자소서 쓰기', () => carry('#essay/write', { company }), 'btn quiet')),
    body);
}

export function reader(view) {
  let company = store.focus?.company || store.readerCompany || (store.targets || [])[0] || '';
  delete store.focus;
  save();
  const box = el('div');
  let run = 0;
  const load = async () => {
    if (!company) { box.replaceChildren(empty('위에서 회사를 누르면 합격 자기소개서가 바로 나와요.')); return; }
    store.readerCompany = company;
    save();
    const mine = ++run;
    const path = `/api/ext/essays/list?q=${encodeURIComponent(company)}`;
    const name = company;
    await loadInto(box, () => api(path), (data) => {
      if (mine !== run) return [];
      const list = el('div', {}, data.items.map((i) => card(i, name)));
      let page = data.page || 1;
      const next = button('더 보기', async () => {
        next.disabled = true;
        try {
          const more = await api(`${path}&field=${data.field}&page=${++page}`);
          list.append(...more.items.map((i) => card(i, name)));
          next.hidden = !more.more;
        } catch { page--; }
        next.disabled = false;
      }, 'btn wide ghost');
      next.hidden = !data.more;
      return [el('p', { class: 'sub' }, data.scope), data.note ? el('p', { class: 'note' }, data.note) : null, list, next].filter(Boolean);
    });
  };
  const options = [...new Set([...(company ? [company] : []), ...(store.targets || []), ...COMPANIES])];
  view.replaceChildren(
    el('div', { class: 'card' }, chips({ label: '회사', options: options.map((c) => [c, (store.targets || []).includes(c) ? `🎯 ${c}` : c]), value: company, custom: '회사 이름', onChange: (v) => { company = v; load(); } })),
    box);
  load();
}
