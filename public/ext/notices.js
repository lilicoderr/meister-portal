// 대회·장학 탭: 공지 목록 → 키워드 필터 → 제자리에서 본문 펼치기. 읽음·관심 표시는 이 브라우저에만 저장한다.
const keyOf = (it) => `${it.source}:${it.seq}`;

export default function render(view, { el, api, link, loadInto, store, save }) {
  store.ext ??= {};
  const state = (store.ext.notices ??= { read: {}, interest: {}, seen: {}, lastVisit: null });
  // 방문 기록이 없으면 처음 보는 것이라 새 글 표시를 하지 않는다.
  const prevSeen = state.seen || {};
  const hadVisit = Boolean(state.lastVisit);
  const isNew = (it) => hadVisit && !prevSeen[keyOf(it)];

  let feed = [];
  const keyword = el('input', { type: 'search', placeholder: '키워드 (예: 장학, 기능경기)', class: 'grow' });
  const onlyInterest = el('input', { type: 'checkbox', id: 'nt-interest' });
  const onlyNew = el('input', { type: 'checkbox', id: 'nt-new' });
  const status = el('div');
  const list = el('div');

  const matches = (it) => {
    const q = keyword.value.trim().toLowerCase();
    if (q && ![it.title, it.tag, it.sourceName].some((s) => String(s || '').toLowerCase().includes(q))) return false;
    if (onlyInterest.checked && !state.interest[keyOf(it)]) return false;
    if (onlyNew.checked && !isNew(it)) return false;
    return true;
  };

  function card(it) {
    const key = keyOf(it);
    const body = el('div', { class: 'sub' });
    let opened = false;
    const readBtn = el('button', { class: 'ghost', onclick: () => {
      state.read[key] = !state.read[key];
      readBtn.textContent = state.read[key] ? '읽음 취소' : '읽음';
      save();
    } }, state.read[key] ? '읽음 취소' : '읽음');
    const interestBtn = el('button', { class: 'ghost', onclick: () => {
      state.interest[key] = !state.interest[key];
      interestBtn.textContent = state.interest[key] ? '관심 해제' : '관심';
      save();
    } }, state.interest[key] ? '관심 해제' : '관심');
    const title = el('button', { class: 'ghost', onclick: async () => {
      opened = !opened;
      body.hidden = !opened;
      if (!opened || body.childNodes.length) return;
      body.replaceChildren(el('p', {}, '불러오는 중…'));
      try {
        const detail = await api(`/api/ext/notices/detail?source=${encodeURIComponent(it.source)}&seq=${encodeURIComponent(it.seq)}`);
        body.replaceChildren(el('p', { style: 'white-space: pre-wrap' }, detail.body || detail.note || '본문이 없어요.'));
        state.read[key] = true;
        save();
      } catch (error) {
        body.replaceChildren(el('p', { class: 'warn' }, `본문을 불러오지 못했어요: ${error.message}`));
      }
    } }, `▾ ${it.title}`);
    const meta = [it.sourceName, it.tag ? `[${it.tag}]` : '', it.date || '날짜 표시 없음', it.dept].filter(Boolean).join(' · ');
    return el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('div', { class: 'grow' }, isNew(it) ? el('span', { class: 'tag ok' }, '새 글') : null, title, el('div', { class: 'sub' }, meta)),
        el('div', { class: 'controls' }, readBtn, interestBtn, link(it.url, '원문', 'ghost'))),
      body);
  }

  function drawList() {
    const shown = feed.filter(matches);
    list.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'sub' }, '조건에 맞는 글이 없어요.')]));
  }

  async function load() {
    const data = await api('/api/ext/notices/list');
    feed = data.items;
    status.replaceChildren(...data.sources.map((s) => el('p', { class: s.ok ? 'sub' : 'warn' },
      `${s.name}: ${s.ok ? `${s.count}건` : s.note}`)));
    drawList();
    // 이번 방문을 기록한다(다음 방문 때 이 목록에 없던 글만 새 글로 표시).
    state.seen = Object.fromEntries(feed.map((it) => [keyOf(it), true]));
    state.lastVisit = new Date().toISOString();
    save();
    return [];
  }

  keyword.oninput = drawList;
  onlyInterest.onchange = drawList;
  onlyNew.onchange = drawList;

  view.replaceChildren(
    el('h2', {}, '대회·장학'),
    el('p', { class: 'sub' }, '마이스터넷·한국장학재단 공지에서 모았어요. 접수와 지원은 원문에서 확인하세요.'),
    el('div', { class: 'controls' }, keyword),
    el('div', { class: 'controls' },
      el('label', {}, onlyInterest, ' 관심만 '),
      el('label', {}, onlyNew, ' 새 글만')),
    status,
    el('div', { id: 'nt-list' }, list),
  );
  const box = view.querySelector('#nt-list');
  loadInto(box, load, () => list, undefined);
}
