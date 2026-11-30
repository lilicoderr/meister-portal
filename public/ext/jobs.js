// 채용 상세: 목록에서 누르면 그 자리에서 공고 내용을 읽는다. 원문 링크는 출처로만 작게 둔다.
// 외부에서 온 글자는 el() 의 자식(textContent)으로만 넣는다.
import { dday, today } from '../logic.js';

const SOURCE = { public: '공공기관 채용정보(공공데이터포털)', mma: '병역일터(병무청)' };

/** 글 한 덩이: 이름표 + 본문. 본문이 없으면 아무것도 그리지 않는다. */
const block = (el, label, text) => (text ? el('div', { class: 'card' }, el('div', { class: 'sub' }, label), el('p', { style: 'white-space:pre-wrap' }, text)) : null);

/** 공공기관 상세 화면 조각 */
export function publicRows(el, link, j, d) {
  return [
    el('p', { class: 'sub' }, `${j.type || '채용'} · 학력 ${j.edu || '미기재'} · 인원 ${j.headcount ?? '미기재'}명`),
    d.period[0] || d.period[1] ? el('p', { class: 'sub' }, `접수 기간 ${d.period[0] || '?'} ~ ${d.period[1] || '?'}`) : null,
    block(el, '지원 자격', d.qualification),
    block(el, '우대 사항', d.preference),
    block(el, '결격 사유', d.disqualification),
    block(el, '전형 절차', d.selection),
    d.steps.length ? el('div', { class: 'card' }, el('div', { class: 'sub' }, '전형 단계'),
      ...d.steps.map((s) => el('p', {}, `${s.name || '단계'} · 인원 ${s.headcount ?? '-'} · 신청 ${s.applicants ?? '-'}`))) : null,
    d.files.length ? el('div', { class: 'card' }, el('div', { class: 'sub' }, '첨부파일'),
      ...d.files.map((f) => el('p', {}, f.url ? link(f.url, f.name) : f.name))) : null,
    block(el, '접수 방법', d.noAttachReason),
  ];
}

/** 병역일터 공고 화면 조각(목록에 이미 있는 값만 쓴다) */
export function mmaRows(el, link, j) {
  return [
    el('p', { class: 'sub' }, `${j.dept ? `담당 업무 ${j.dept} · ` : ''}학력 ${j.edu || '미기재'} · ${j.type || ''} · 모집 ${j.headcount || '미기재'}`),
    el('p', { class: 'sub' }, `급여 ${j.salary || '미기재'} · 마감 ${j.until || '미기재'}`),
    block(el, '근무지', j.region),
    block(el, '접수 방법', j.apply),
    block(el, '복리후생', j.welfare),
    j.phone ? el('p', {}, `회사 대표 연락처: ${j.phone}`) : null,
    j.homepage ? el('p', {}, link(j.homepage, '회사 홈페이지')) : null,
  ];
}

/** 목록 한 줄의 태그 */
export const tagsOf = (el, j) => [j.industry, j.type, j.edu].filter(Boolean).map((t) => el('span', { class: 'tag' }, t));

export default function render(view, { el, api, link, loadInto, store, save }) {
  store.ext ??= {};
  const mine = store.ext.jobs?.mine || {};
  const state = { kind: mine.kind === 'mma' ? 'mma' : 'public' };
  let data = null;
  const details = new Map();

  const region = el('input', { placeholder: '지역 (예: 대구, 부산)', value: mine.region || '' });
  const industry = el('input', { placeholder: '업종 (예: 기계)', value: mine.industry || '' });
  const keyword = el('input', { placeholder: '검색어 (제목·회사)', value: mine.keyword || '' });
  // 기본은 켜짐: 공공기관은 '학력무관'만으로는 고졸 대상이라 보지 않는다.
  const high = el('input', { type: 'checkbox', checked: mine.highSchoolOnly ?? true });
  const note = el('p', { class: 'sub' });
  const msg = el('p', { class: 'sub' });
  const items = el('div');
  const wrap = el('div');
  let run = 0;
  const tabs = el('div', { class: 'controls' });

  /** 담기: store.savedJobs 에 {id,title,org,until} 을 넣거나 뺀다(홈 탭에 보인다). */
  function saveButton(j) {
    const button = el('button', { class: 'ghost' });
    const paint = () => { button.textContent = store.savedJobs.some((x) => x.id === j.id) ? '★ 담음' : '☆ 담기'; };
    button.onclick = () => {
      store.savedJobs = store.savedJobs.some((x) => x.id === j.id)
        ? store.savedJobs.filter((x) => x.id !== j.id)
        : [...store.savedJobs, { id: j.id, title: j.title, org: j.org, until: j.until }];
      save();
      paint();
    };
    paint();
    return button;
  }

  /** 공공기관은 상세를 한 번만 받아 두고, 병역일터는 목록에 이미 있는 값을 쓴다. */
  const detailOf = (j) => {
    if (j.kind === 'mma') return Promise.resolve(j);
    if (!details.has(j.id)) {
      details.set(j.id, api(`/api/ext/jobs/detail?kind=public&id=${j.sn}`).catch((error) => { details.delete(j.id); throw error; }));
    }
    return details.get(j.id);
  };

  function card(j) {
    const body = el('div', { class: 'sub' });
    let open = false;
    const more = el('button', { class: 'ghost' }, '자세히');
    more.onclick = () => {
      open = !open;
      more.textContent = open ? '접기' : '자세히';
      if (!open) { body.replaceChildren(); return; }
      loadInto(body, () => detailOf(j), (d) => {
        const rows = j.kind === 'mma' ? mmaRows(el, link, j) : publicRows(el, link, j, d);
        return [...rows, el('p', { class: 'sub' }, `출처: ${SOURCE[j.kind]} · `, j.url ? link(j.url, '원문 보기') : '', ' · 지원 자격과 마감은 원문에서 꼭 확인하세요.')];
      });
    };
    return el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('span', { class: 'dday' }, j.until ? dday(j.until) : '상시'),
        el('div', { class: 'grow' }, el('div', {}, j.title), el('div', { class: 'sub' }, `${j.org} · ${j.region}`), el('div', {}, tagsOf(el, j))),
        el('div', {}, more, ' ', saveButton(j))),
      body);
  }

  /** 거르기는 받아 둔 목록 안에서만 한다(서버에는 다시 묻지 않는다). */
  function paint() {
    if (!data) return;
    const r = region.value.trim();
    const ind = industry.value.trim();
    const kw = keyword.value.trim().toLowerCase();
    const found = data.items
      .filter((j) => !j.until || j.until >= today())
      .filter((j) => !r || j.region.includes(r))
      .filter((j) => !ind || j.industry.includes(ind))
      .filter((j) => !kw || `${j.title} ${j.org} ${j.dept || ''} ${j.industry}`.toLowerCase().includes(kw))
      .filter((j) => !high.checked || (j.kind === 'public' ? j.focused : j.highSchool))
      .sort((a, b) => (a.until || '9999').localeCompare(b.until || '9999'));
    note.textContent = `${data.source} · 살펴본 공고 ${data.scanned}건 중 ${found.length}건을 마감이 가까운 순으로 보여 줘요.`;
    items.replaceChildren(...found.slice(0, 100).map(card), found.length > 100 ? el('p', { class: 'sub' }, '앞의 100건만 보여 줘요. 조건을 좁혀 보세요.') : null);
  }

  // 탭을 빨리 바꾸면 이전 응답이 늦게 와도 화면을 덮지 않도록, 호출마다 새 칸을 쓰고 최신 호출만 반영한다.
  function load() {
    const mine = ++run;
    data = null;
    const holder = el('div');
    wrap.replaceChildren(holder);
    loadInto(holder, () => api(`/api/ext/jobs/list?kind=${state.kind}`), (d) => {
      if (mine !== run) return [];
      data = d;
      paint();
      return [note, items];
    });
  }

  function setKind(kind) {
    state.kind = kind;
    for (const b of tabs.children) b.className = b.dataset.kind === kind ? 'act' : 'ghost';
    details.clear();
    load();
  }

  function saveMine() {
    store.ext.jobs = { ...(store.ext.jobs || {}), mine: { kind: state.kind, region: region.value.trim(), industry: industry.value.trim(), keyword: keyword.value.trim(), highSchoolOnly: high.checked } };
    save();
    msg.textContent = '내 조건을 저장했어요. 다음에 이 탭을 열면 자동으로 채워져요.';
  }

  for (const [kind, label] of [['public', '공공기관'], ['mma', '산업기능요원(병역일터)']]) {
    const b = el('button', { onclick: () => setKind(kind) }, label);
    b.dataset.kind = kind;
    tabs.append(b);
  }
  for (const input of [region, industry, keyword]) input.oninput = paint;
  high.onchange = paint;

  view.replaceChildren(
    el('p', { class: 'sub' }, '목록에서 자세히를 누르면 그 자리에서 공고 내용을 읽을 수 있어요. 접수와 지원은 원문에서 하세요.'),
    tabs,
    el('div', { class: 'controls' }, region, industry, keyword, el('label', {}, high, ' 고졸 대상만(끄면 학력무관까지 전부)')),
    el('div', { class: 'controls' }, el('button', { class: 'ghost', onclick: saveMine }, '현재 조건을 내 조건으로 저장'), msg),
    wrap);
  setKind(state.kind);
}
