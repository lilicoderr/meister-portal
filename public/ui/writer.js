// AI 자소서: 눌러서 고르고, 글은 만들어지는 대로 보여 준다.
import { el, store, save, api, link } from '../ui.js';
import { volunteerHours, today } from '../logic.js';
import { chips, field, button, toast, go, empty } from './kit.js';
import { COMPANIES, ROLES, QUESTIONS, LIMITS, factsOf } from './catalog.js';
import { watch, sortJobs } from './jobfeed.js';
import { companyOf, toggleTarget } from './jobs.js';

export const myFacts = () => factsOf(store.profile, { school: store.school, recordCerts: store.certs, volunteerHours: volunteerHours(store.volLogs, store.official1365) });

/** fetch 로 오는 SSE 를 조각마다 처리 */
export async function readEvents(response, onEvent) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop();
    for (const part of parts) if (part.startsWith('data: ')) onEvent(JSON.parse(part.slice(6)));
  }
}

export function writer(view) {
  const focus = store.focus || {};
  const state = { company: '', role: '', question: QUESTIONS[0], limit: '600', ...(store.writer || {}), ...(focus.company ? { company: focus.company, role: focus.role || '' } : {}) };
  delete store.focus;
  save();
  const off = new Set(state.off || []);
  const keep = () => { store.writer = { ...state, off: [...off] }; save(); };

  const companyBox = el('div');
  const paintCompanies = (fromJobs = []) => {
    const options = [...new Set([...(state.company ? [state.company] : []), ...(store.targets || []), ...fromJobs, ...COMPANIES])];
    companyBox.replaceChildren(chips({ label: '목표 기업', options: options.slice(0, 40).map((c) => [c, (store.targets || []).includes(c) ? `🎯 ${c}` : c]), value: state.company, custom: '회사 이름', onChange: (v) => { state.company = v; keep(); paintTargetButton(); } }));
  };
  const targetButton = button('', () => { if (!state.company) return; toggleTarget(state.company); paintTargetButton(); paintCompanies(); }, 'btn quiet');
  const paintTargetButton = () => {
    targetButton.hidden = !state.company;
    targetButton.textContent = (store.targets || []).includes(state.company) ? `🎯 ${state.company} — 목표에서 빼기` : `🎯 ${state.company} 목표 기업으로 저장`;
  };

  // 지금 고졸 공고를 낸 회사를 앞에 보여 준다(받는 대로 갱신).
  const hiring = el('span', { hidden: true });
  const facts = myFacts();
  const factBox = facts.length
    ? chips({ label: '쓸 내용', options: facts, value: facts.filter((f) => !off.has(f)), onChange: (on) => { off.clear(); facts.filter((f) => !on.includes(f)).forEach((f) => off.add(f)); keep(); } })
    : empty('아직 내 정보가 없어요. 눌러서 고르면 1분이면 끝나요.', button('내 스펙 고르러 가기', () => go('#me/profile')));

  const status = el('p', { class: 'sub', role: 'status', 'aria-live': 'polite' });
  const refs = el('div', { class: 'tags' });
  const output = el('textarea', { class: 'draft', 'aria-label': '초안', placeholder: '여기에 초안이 만들어져요. 직접 고쳐도 돼요.', rows: 14, oninput: () => count() });
  const meter = el('p', { class: 'sub' });
  const report = el('div', { 'aria-live': 'polite' });
  const after = el('div', { class: 'actions', hidden: true });
  const result = el('section', { class: 'card result', hidden: true }, status, refs, output, meter, report, after);
  const count = () => { meter.textContent = `공백 포함 ${[...output.value].length} / ${state.limit}자`; };

  let busy = null;
  const make = button('✨ 초안 만들기', () => generate(), 'btn big');
  const stop = button('멈추기', () => busy?.abort(), 'btn ghost');
  stop.hidden = true;

  async function generate(change = '') {
    const selected = facts.filter((f) => !off.has(f));
    if (!state.company) return toast('목표 기업을 먼저 눌러 주세요');
    if (!selected.length) return toast('쓸 내용을 하나 이상 골라 주세요');
    const previous = change ? output.value : '';
    busy = new AbortController();
    make.disabled = true;
    stop.hidden = false;
    result.hidden = false;
    after.hidden = true;
    refs.replaceChildren();
    report.replaceChildren();
    status.textContent = '시작하는 중…';
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    let started = false;
    try {
      const response = await fetch('/api/ai/essay', {
        method: 'POST', signal: busy.signal, headers: { 'x-meister': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ company: state.company, role: state.role, question: state.question, limit: Number(state.limit), facts: selected, previous, change }),
      });
      if (!response.ok) throw new Error((await response.json()).error || `HTTP ${response.status}`);
      await readEvents(response, (event) => {
        if (event.type === 'status') status.textContent = event.text;
        if (event.type === 'reference') refs.append(el('span', { class: 'tag' }, '참고: ', link(event.url, event.title.slice(0, 40), 'textlink')));
        if (event.type === 'delta') {
          if (!started) { output.value = ''; started = true; }
          output.value += event.text;
          output.scrollTop = output.scrollHeight;
          count();
        }
        if (event.type === 'error') throw new Error(event.text);
        if (event.type === 'done') showReport(event);
      });
    } catch (error) {
      status.textContent = error.name === 'AbortError' ? '멈췄어요.' : `만들지 못했어요: ${error.message}`;
    } finally {
      make.disabled = false;
      stop.hidden = true;
      make.textContent = '✨ 다시 만들기';
      after.hidden = !output.value;
    }
  }

  function showReport({ warnings, blanks, copied }) {
    status.textContent = '초안이 나왔어요. AI가 "배웠습니다, 해냈습니다"처럼 겪지 않은 일을 덧붙일 수 있으니, 문장마다 사실인지 확인하고 내 말로 다듬으세요.';
    report.replaceChildren(
      ...warnings.map((w) => el('p', { class: 'note bad' }, `⚠ ${w}`)),
      blanks ? el('p', { class: 'note' }, `✏ 직접 채울 빈칸이 ${blanks}개 있어요. 대괄호 부분을 내 경험으로 바꾸세요.`) : el('p', { class: 'note good' }, '✔ 빈칸 없음'),
      warnings.length ? null : el('p', { class: 'note good' }, '✔ 내가 고르지 않은 자격증·숫자, 길게 베낀 문장이 발견되지 않았어요(자동 점검이라 전부 잡지는 못해요).'),
      copied ? button('베낀 부분 다시 쓰기', () => generate('합격 사례와 똑같은 문장이 있다. 회사 소개를 포함해 그 문장들을 빼거나 완전히 새로 써라.'), 'btn') : '');
  }

  after.append(
    button('더 짧게', () => generate('더 짧고 간결하게'), 'btn ghost'),
    button('더 구체적으로', () => generate('고른 사실을 직무와 더 구체적으로 연결해서. 없는 경험은 만들지 말 것'), 'btn ghost'),
    button('더 담백하게', () => generate('과장과 미사여구를 빼고 담백하게'), 'btn ghost'),
    button('복사', async () => { await navigator.clipboard.writeText(output.value); toast('복사했어요'); }, 'btn ghost'),
    button('보관함에 저장', () => {
      store.essays.push({ id: `es-${Date.now()}`, company: state.company, year: today().slice(0, 4), question: state.question, answer: output.value, limit: state.limit, from: '나' });
      save();
      toast('보관함에 저장했어요');
    }, 'btn'));

  view.replaceChildren(
    el('div', { class: 'card' },
      field('1. 어느 회사에 낼까요?', el('div', {}, companyBox, targetButton, hiring)),
      field('2. 직무', chips({ label: '직무', options: ROLES, value: state.role, custom: '직무 이름', onChange: (v) => { state.role = v; keep(); } })),
      field('3. 문항', chips({ label: '문항', options: QUESTIONS, value: state.question, custom: '문항을 붙여 넣으세요', onChange: (v) => { state.question = v; keep(); } })),
      field('4. 분량(글자 수)', chips({ label: '분량', options: LIMITS, value: String(state.limit), onChange: (v) => { state.limit = v; keep(); } })),
      field('5. 글에 쓸 내 정보', el('div', {}, factBox, button('내 스펙 고치기', () => go('#me/profile'), 'btn quiet')), '눌러서 빼거나 넣어요. 여기 켜진 것만 AI에게 보내요.'),
      el('p', { class: 'sub' }, '만들 때 위에서 켠 내 정보, 회사·직무·문항, 공개 합격 사례 일부가 NVIDIA 의 AI 서버로 전송돼요. 이름·연락처·학교 이름은 보내지 않아요(직접 입력한 칸에는 적지 마세요).'),
      el('div', { class: 'actions' }, make, stop)),
    result);
  paintCompanies();
  paintTargetButton();
  const seen = new Set();
  watch(companyBox, (data) => {
    const fresh = sortJobs(data.items.filter((j) => j.level === 'marked')).map(companyOf).filter((c) => c && c.length <= 20);
    const next = [...new Set(fresh)].slice(0, 12);
    if (next.length && next.some((c) => !seen.has(c)) && !companyBox.contains(document.activeElement)) {
      next.forEach((c) => seen.add(c));
      paintCompanies(next);
    }
  }, 1500);
}
