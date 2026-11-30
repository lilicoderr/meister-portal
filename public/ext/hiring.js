// 고졸 채용 탭: 서버가 모아 준 공고를 보여 준다. 외부 글자는 textContent 로만 넣는다.
const STATUS = { ok: ['ok', '가져옴'], blocked: ['warn', '막힘'], failed: ['warn', '실패'] };

export default function render(view, { el, api, link, loadInto, store, save }) {
  const region = el('input', { placeholder: '지역(예: 경북)', 'aria-label': '지역', class: 'grow' });
  const q = el('input', { placeholder: '키워드(예: 기계)', 'aria-label': '키워드', class: 'grow' });
  const sourceBox = el('div', { class: 'controls' });
  const list = el('div');
  const note = el('p', { class: 'sub' }, '출처마다 가져온 상태를 보여 드려요. 막히거나 실패한 곳은 빠진 것이에요.');

  const isSaved = (key) => (store.savedJobs || []).some((x) => x.id === key);

  // 담기: store.savedJobs 에 {id,title,org,until} 을 넣거나 뺀다(홈 탭에 보인다).
  function toggleSave(item, button) {
    const key = `hiring-${item.key}`;
    store.savedJobs = isSaved(key)
      ? store.savedJobs.filter((x) => x.id !== key)
      : [...(store.savedJobs || []), { id: key, title: item.title, org: item.org, until: item.until || '' }];
    save();
    button.textContent = isSaved(key) ? '★ 담음' : '☆ 담기';
  }

  // 펼치기: 상세 글을 그 자리에 붙인다. 허용되지 않은 출처는 원문 링크만 남는다.
  async function expand(item, body, button) {
    if (body.dataset.open === '1') { body.replaceChildren(); body.dataset.open = ''; button.textContent = '펼치기'; return; }
    body.dataset.open = '1';
    button.textContent = '접기';
    body.replaceChildren(el('p', { class: 'sub' }, '상세를 불러오는 중…'));
    try {
      const qs = `source=${encodeURIComponent(item.source)}&id=${encodeURIComponent(item.id)}&title=${encodeURIComponent(item.title)}`;
      const d = await api(`/api/ext/hiring/detail?${qs}`);
      body.replaceChildren(
        d.text ? el('p', { style: 'white-space:pre-wrap' }, d.text) : el('p', { class: 'sub' }, d.note || '상세 글이 없어요.'),
        d.link ? el('p', { class: 'sub' }, link(d.link, '원문 보기')) : null,
      );
    } catch (error) {
      body.replaceChildren(el('p', { class: 'sub' }, `상세를 불러오지 못했어요: ${error.message}`));
    }
  }

  function card(item) {
    const body = el('div', { class: 'sub' });
    body.dataset.open = '';
    const save1 = el('button', { class: 'ghost' }, isSaved(`hiring-${item.key}`) ? '★ 담음' : '☆ 담기');
    save1.onclick = () => toggleSave(item, save1);
    const open = el('button', { class: 'ghost' }, '펼치기');
    open.onclick = () => expand(item, body, open);
    return el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('div', { class: 'grow' },
          el('div', { style: 'font-weight:700' }, item.title),
          el('div', { class: 'sub' }, [item.org, item.region, item.kind].filter(Boolean).join(' · ')),
        ),
        el('span', { class: 'dday' }, item.until ? `~ ${item.until}` : (item.untilText || '마감 미기재')),
      ),
      el('div', { class: 'controls' }, el('span', { class: 'tag' }, item.sourceLabel), open, save1, link(item.link || '#', '원문', 'ghost')),
      body,
    );
  }

  function sourceChips(sources) {
    return sources.map((s) => {
      const [cls, word] = STATUS[s.status] || ['warn', '막힘'];
      return el('span', { class: `tag ${cls}`, title: s.note || '' }, `${s.label} ${s.count ? `${s.count}건 · ` : ''}${word}`);
    });
  }

  async function search() {
    const qs = `region=${encodeURIComponent(region.value.trim())}&q=${encodeURIComponent(q.value.trim())}`;
    await loadInto(list, () => api(`/api/ext/hiring/list?${qs}`), (data) => {
      sourceBox.replaceChildren(...sourceChips(data.sources));
      const notes = data.sources.filter((s) => s.status !== 'ok' && s.note).map((s) => `${s.label}: ${s.note}`);
      note.textContent = notes.length ? `빠진 출처 — ${notes.join(' / ')}` : '모든 출처를 가져왔어요. 마감일 빠른 순이에요.';
      const results = el('div');
      const paint = () => {
        const shown = data.items.filter((x) => !onlyMarked.checked || x.focused);
        results.replaceChildren(el('p', { class: 'sub' }, `${data.items.length}건 중 ${shown.length}건 표시`), ...shown.map(card));
      };
      onlyMarked.onchange = paint;
      paint();
      return [results];
    });
  }
  // 사이트의 '고졸' 검색에는 대상이 아닌 공고도 섞여서, 제목에 고졸이라고 적힌 것만 고를 수 있게 한다.
  const onlyMarked = el('input', { type: 'checkbox' });

  const go = el('button', { class: 'act', onclick: search }, '조회');
  region.onkeydown = (e) => { if (e.key === 'Enter') search(); };
  q.onkeydown = (e) => { if (e.key === 'Enter') search(); };
  view.replaceChildren(
    el('h2', {}, '고졸 채용'),
    el('div', { class: 'controls' }, region, q, go),
    el('label', { class: 'sub' }, onlyMarked, ' 제목에 고졸·특성화·마이스터가 적힌 공고만'),
    note,
    sourceBox,
    list,
  );
  search();
}
