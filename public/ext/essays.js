// 합격 후기 화면. 외부 글은 항상 el() 의 자식(textContent)으로만 넣는다.
export default function render(view, { el, api, link, loadInto, store, save }) {
  const company = el('input', { class: 'grow', placeholder: '회사 이름 (예: 삼성전자)', maxLength: 60, required: true });
  const year = el('input', { placeholder: '연도(선택)', inputMode: 'numeric', maxLength: 4, size: 8 });
  const box = el('div', {}, el('p', { class: 'sub' }, '회사 이름을 넣고 찾기를 누르세요.'));

  const isSaved = (url) => Array.isArray(store.ext?.essays) && store.ext.essays.some((s) => s.url === url);

  function saveItem(item, button) {
    store.ext ??= {};
    const list = Array.isArray(store.ext.essays) ? store.ext.essays : [];
    if (!list.some((s) => s.url === item.url)) list.push({ title: item.title, url: item.url, company: item.company, year: item.year });
    store.ext.essays = list;
    save();
    button.textContent = '저장됨';
  }

  function card(item) {
    const open = el('div', { hidden: true });
    const toggle = el('button', { class: 'ghost', type: 'button' }, '펼쳐 읽기');
    const saveButton = el('button', { class: 'ghost', type: 'button' }, isSaved(item.url) ? '저장됨' : '저장');
    let loaded = false;

    toggle.onclick = async () => {
      if (!open.hidden) { open.hidden = true; toggle.textContent = '펼쳐 읽기'; return; }
      open.hidden = false;
      toggle.textContent = '접기';
      if (loaded) return;
      open.replaceChildren(el('p', { class: 'sub' }, '불러오는 중…'));
      try {
        const detail = await api(`/api/ext/essays/detail?id=${encodeURIComponent(item.id)}`);
        loaded = true;
        open.replaceChildren(
          el('div', { style: 'white-space:pre-wrap; margin-top:8px' }, detail.text),
          el('div', { class: 'controls' }, el('span', { class: 'sub' }, '출처'), link(detail.url, `${item.source || '링커리어'} 원문`)),
        );
      } catch (error) {
        open.replaceChildren(el('div', { class: 'card warn' }, `불러오지 못했어요: ${error.message}`));
      }
    };
    saveButton.onclick = () => saveItem(item, saveButton);

    const meta = [item.source || '링커리어', item.passed && `합격 ${item.passed}`].filter(Boolean).join(' · ');
    return el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('div', { class: 'grow' }, el('b', {}, item.title), el('div', { class: 'sub' }, meta)),
        el('div', { class: 'controls' }, toggle, saveButton)),
      el('p', { class: 'sub' }, item.snippet),
      open);
  }

  const showList = (data, path) => {
    const nodes = [el('p', { class: 'sub' }, data.scope)];
    if (data.note) nodes.push(el(data.blocked ? 'div' : 'p', { class: data.blocked ? 'card warn' : 'sub' }, data.note));
    const listBox = el('div', {}, (data.items || []).map(card));
    nodes.push(listBox);
    let page = data.page || 1;
    if (data.more) {
      const next = el('button', { class: 'ghost', type: 'button' }, '더 보기');
      next.onclick = async () => {
        next.disabled = true;
        try {
          const more = await api(`${path}&field=${data.field}&page=${page + 1}`);
          page += 1;
          listBox.append(...(more.items || []).map(card));
          next.disabled = false;
          if (!more.more) next.replaceWith(el('p', { class: 'sub' }, '마지막까지 봤어요.'));
        } catch (error) {
          next.disabled = false;
          next.textContent = `다시 시도 (${error.message})`;
        }
      };
      nodes.push(next);
    }
    return nodes;
  };

  function search() {
    const name = company.value.trim();
    if (!name) { box.replaceChildren(el('p', { class: 'sub' }, '회사 이름을 넣어 주세요.')); return; }
    const path = `/api/ext/essays/list?q=${encodeURIComponent(name)}&year=${encodeURIComponent(year.value.trim())}`;
    loadInto(box, () => api(path), (data) => showList(data, path));
  }

  const form = el('form', { class: 'controls', onsubmit: (ev) => { ev.preventDefault(); search(); } },
    company, year, el('button', { class: 'act', type: 'submit' }, '찾기'));

  view.replaceChildren(
    el('p', { class: 'sub' }, '회사 이름으로 링커리어에 공개된 합격 자기소개서를 찾아요. 글은 원문 그대로 보여 주고, 이메일과 전화번호만 가려요.'),
    form,
    box,
  );
}
