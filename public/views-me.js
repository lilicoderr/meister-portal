// 자소서 보관함 · 내 스펙
import { el, store, save, restore, download, link } from './ui.js';
import { checkEssay, companyName, totalHours, today } from './logic.js';

const searchUrl = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

export function essay(view, editing = null) {
  const current = store.essays.find((e) => e.id === editing) || { id: `es-${Date.now()}`, company: '', year: today().slice(0, 4), question: '', answer: '', limit: '', from: '나' };
  const input = (key, placeholder, extra = {}) => el('input', { placeholder, value: current[key], oninput: (ev) => { current[key] = ev.target.value; paint(); }, ...extra });
  const answer = el('textarea', { placeholder: '답변을 쓰세요', value: current.answer, oninput: (ev) => { current.answer = ev.target.value; paint(); } });
  const report = el('div');
  function paint() {
    const r = checkEssay(current, store.essays, Number(current.limit) || 0);
    report.replaceChildren(el('p', { class: 'sub' }, `공백 포함 ${r.withSpace}자 · 공백 제외 ${r.noSpace}자`), ...r.problems.map((p) => el('div', { class: 'card warn' }, `⚠ ${p}`)));
  }
  const submit = (ev) => {
    ev.preventDefault();
    store.essays = [...store.essays.filter((e) => e.id !== current.id), current];
    save();
    essay(view);
  };

  const company = el('input', { placeholder: '회사 이름으로 합격 사례 찾기' });
  const finder = el('form', { class: 'controls', onsubmit: (ev) => {
    ev.preventDefault();
    window.open(searchUrl(`${companyName(company.value)} 고졸 합격 자소서 후기`), '_blank', 'noopener');
  } }, company, el('button', { class: 'act' }, '원문 사이트에서 찾기'));

  // 선배 자료: 본인이 동의한 것만, 이름·연락처를 지운 것만.
  const consent = el('input', { type: 'checkbox' });
  const file = el('input', { type: 'file', accept: '.json', onchange: async (ev) => {
    if (!consent.checked) { alert('작성자 동의와 개인정보 삭제를 먼저 확인해 주세요.'); ev.target.value = ''; return; }
    try {
      const list = JSON.parse(await ev.target.files[0].text()).filter((e) => e.company && e.answer)
        .map((e, i) => ({ id: `sn-${Date.now()}-${i}`, company: String(e.company), year: String(e.year || ''), question: String(e.question || ''), answer: String(e.answer), limit: '', from: '선배' }));
      store.essays.push(...list);
      save();
      essay(view);
    } catch { alert('파일 형식이 달라요. [{"company","year","question","answer"}] 모양이어야 해요.'); }
  } });

  const sorted = [...store.essays].sort((a, b) => String(b.year).localeCompare(String(a.year)) || a.company.localeCompare(b.company));
  view.replaceChildren(
    el('h2', {}, '합격 사례 찾기'),
    el('p', { class: 'sub' }, '남의 합격 자소서는 저작물이라 가져와 싣지 않고, 원문이 있는 곳으로 연결해요.'),
    finder,
    el('h2', {}, editing ? '자소서 고치기' : '새 자소서'),
    el('form', { onsubmit: submit },
      el('div', { class: 'controls' }, input('company', '지원 회사', { required: true }), input('year', '연도'), input('limit', '글자 수 제한', { type: 'number' })),
      el('div', { class: 'controls' }, input('question', '문항 (예: 지원 동기)', { style: 'flex:1' })),
      answer, report, el('button', { class: 'act' }, '저장')),
    el('h2', {}, `보관함 (${sorted.length})`),
    ...sorted.map((e) => el('div', { class: 'card row' },
      el('div', { class: 'grow' }, el('div', {}, `${e.year} ${e.company} · ${e.question}`), el('div', { class: 'sub' }, el('span', { class: 'tag' }, e.from), `${[...e.answer].length}자`,
        checkEssay(e, store.essays).problems.length && e.from === '나' ? ' · ⚠ 점검 필요' : '')),
      el('div', {}, el('button', { class: 'ghost', onclick: () => essay(view, e.id) }, '열기'), ' ',
        el('button', { class: 'ghost', onclick: () => { if (confirm('지울까요?')) { store.essays = store.essays.filter((x) => x.id !== e.id); save(); essay(view); } } }, '삭제')))),
    el('div', { class: 'card' }, el('b', {}, '선배 자료 넣기'), el('p', {}, el('label', {}, consent, ' 작성자가 공유에 동의했고, 이름·연락처 같은 개인정보를 지운 파일이에요.')), file,
      el('p', { class: 'sub' }, '파일은 이 브라우저에만 저장되고 서버로 보내지 않아요.')));
  paint();
}

export function me(view) {
  const certName = el('input', { placeholder: '자격증 이름', required: true });
  const certDate = el('input', { type: 'date', required: true, value: today() });
  const volTitle = el('input', { placeholder: '봉사 내용', required: true });
  const volDate = el('input', { type: 'date', required: true, value: today() });
  const hours = el('input', { type: 'number', min: 0.5, step: 0.5, placeholder: '시간', required: true, style: 'width:90px' });
  const goal = el('input', { type: 'number', min: 1, value: store.volGoal, style: 'width:90px', onchange: (ev) => { store.volGoal = Number(ev.target.value) || 1; save(); me(view); } });
  const sum = totalHours(store.volLogs);
  const add = (list, item) => (ev) => { ev.preventDefault(); store[list].push({ id: `${list}-${Date.now()}`, ...item() }); save(); me(view); };
  const rows = (list, describe) => [...store[list]].sort((a, b) => b.date.localeCompare(a.date)).map((x) => el('div', { class: 'card row' }, el('span', { class: 'grow' }, describe(x)),
    el('button', { class: 'ghost', onclick: () => { store[list] = store[list].filter((y) => y.id !== x.id); save(); me(view); } }, '삭제')));

  view.replaceChildren(
    el('h2', {}, `자격증 ${store.certs.length}개`),
    el('form', { class: 'controls', onsubmit: add('certs', () => ({ title: certName.value, date: certDate.value })) }, certName, certDate, el('button', { class: 'act' }, '추가')),
    ...rows('certs', (c) => `🏅 ${c.title} (${c.date} 취득)`),
    el('h2', {}, `봉사 ${sum}시간`),
    el('div', { class: 'card' }, el('div', { class: 'controls' }, '목표', goal, '시간'), el('div', { class: 'bar' }, el('i', { style: `width:${Math.min(100, (sum / store.volGoal) * 100)}%` })),
      el('p', { class: 'sub' }, '직접 적는 기록이에요. 공식 인정 시간은 1365에서 확인하세요.')),
    el('form', { class: 'controls', onsubmit: add('volLogs', () => ({ title: volTitle.value, date: volDate.value, hours: Number(hours.value) })) }, volTitle, volDate, hours, el('button', { class: 'act' }, '기록')),
    ...rows('volLogs', (v) => `${v.date} ${v.title} · ${v.hours}시간`),
    el('h2', {}, '백업'),
    el('div', { class: 'controls' },
      el('button', { class: 'act', onclick: () => download(`마이스터기록-${today()}.json`, JSON.stringify(store, null, 2), 'application/json') }, '내 기록 파일로 저장'),
      el('label', {}, '불러오기 ', el('input', { type: 'file', accept: '.json', onchange: async (ev) => { try { restore(await ev.target.files[0].text()); me(view); } catch { alert('백업 파일이 아니에요.'); } } })),
      el('button', { class: 'ghost', onclick: () => print() }, '인쇄')),
    el('p', {}, link('https://www.1365.go.kr', '1365 자원봉사포털'), ' ', link('https://www.q-net.or.kr', '큐넷')));
}
