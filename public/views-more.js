// 봉사 · 취업
import { el, store, save, api, link, loadInto } from './ui.js';
import { dday, today, dayStatus } from './logic.js';
import { loadSchool } from './school.js';

const toggle = (list, item) => (store[list].some((x) => x.id === item.id) ? store[list].filter((x) => x.id !== item.id) : [...store[list], item]);

function saveButton(list, item) {
  const button = el('button', { class: 'ghost' });
  const paint = () => { button.textContent = store[list].some((x) => x.id === item.id) ? '★ 담음' : '☆ 담기'; };
  button.onclick = () => { store[list] = toggle(list, item); save(); paint(); };
  paint();
  return button;
}

export function vol(view) {
  const sido = el('select');
  const keyword = el('input', { placeholder: '검색어 (선택)' });
  const box = el('div');
  const search = (ev) => {
    ev?.preventDefault();
    store.sido = sido.value;
    save();
    scan(`/api/volunteers?sido=${sido.value}&keyword=${encodeURIComponent(keyword.value.trim())}`);
  };
  let run = 0;
  // 후보를 하나씩 확인하면서, 청소년 전용인 것만 찾는 대로 화면에 올린다.
  const scan = async (path) => {
    const mine = ++run;
    const status = el('p', { class: 'sub' }, '모집 중인 공고를 찾는 중…');
    const results = el('div');
    box.replaceChildren(status, results);
    const stale = () => mine !== run || !box.isConnected;
    try {
      const { candidates } = await api(path);
      let found = 0;
      let failed = 0;
      for (let i = 0; i < candidates.length && !stale(); i++) {
        status.textContent = `청소년 전용인지 확인 중 ${i + 1}/${candidates.length} · 찾은 것 ${found}건`;
        try {
          if ((await api(`/api/volunteer?id=${candidates[i].id}`)).youthOnly) { results.append(card(candidates[i])); found++; }
        } catch { failed++; }
      }
      if (stale()) return;
      status.textContent = `모집 중 ${candidates.length}건 중 ${candidates.length - failed}건을 확인해 청소년 전용 ${found}건을 찾았어요.${failed ? ` ${failed}건은 확인하지 못했으니 잠시 뒤 다시 찾아 주세요.` : ''} (최대 120건까지 살펴봐요)`;
    } catch (error) {
      if (!stale()) status.textContent = `불러오지 못했어요: ${error.message}`;
    }
  };
  const card = (v) => {
    const detail = el('div', { class: 'sub' });
    const more = el('button', { class: 'ghost', onclick: () => loadInto(detail, () => api(`/api/volunteer?id=${v.id}`), (d) => [
      el('p', {}, `청소년 ${d.youth ? '가능' : '불가'} · ${d.time} · ${d.place || ''}${d.recruitUntil ? ` · 모집 마감 ${d.recruitUntil}` : ''}`),
      d.youth && d.adultHint ? el('p', { class: 'card warn' }, `⚠ '청소년 가능'으로 표시됐지만 본문에 "${d.adultHint}" 조건이 있어요. 신청 전에 기관에 확인하세요.`) : null,
      el('p', { style: 'white-space:pre-wrap' }, String(d.content || '').replace(/\n{2,}/g, '\n').slice(0, 600)),
      link(`https://www.1365.go.kr/vols/P9210/partcptn/timeCptn.do?type=show&progrmRegistNo=${d.id}`, '1365에서 신청'),
    ].filter(Boolean)) }, '자세히');
    const badge = el('span');
    if (store.school && v.from && v.from === v.to) {
      loadSchool().then((data) => {
        const s = dayStatus(v.from, data.events);
        if (s.busy.length) badge.replaceChildren(el('span', { class: 'tag warn' }, `학교 일정과 겹침: ${s.busy.join(', ')}`));
        else if (s.off) badge.replaceChildren(el('span', { class: 'tag ok' }, s.weekend ? '주말' : '학교 쉬는 날'));
        else badge.replaceChildren(el('span', { class: 'tag' }, '평일(수업일일 수 있음)'));
      }).catch(() => {});
    }
    return el('div', { class: 'card' }, el('div', { class: 'row' },
      el('div', { class: 'grow' }, el('div', {}, v.title), el('div', { class: 'sub' }, el('span', { class: `tag${v.open ? ' ok' : ''}` }, v.status), `${v.place} · ${v.from} ~ ${v.to} `, badge)),
      el('div', {}, more, ' ', saveButton('savedVol', { id: v.id, title: v.title, from: v.from, to: v.to }))), detail);
  };
  view.replaceChildren(el('p', { class: 'sub' }, '청소년 전용(성인 불가로 등록됐고 본문에도 성인 조건이 없는 것)만 보여 줘요.'),
    el('form', { class: 'controls', onsubmit: search }, sido, keyword, el('button', { class: 'act' }, '찾기')), box);
  api('/api/sido').then((list) => {
    sido.replaceChildren(...list.map((s) => el('option', { value: s.code }, s.name)));
    sido.value = store.sido || '6270000';
    search();
  });
}

const SEARCH_LINKS = [
  ['https://job.alio.go.kr', '잡알리오(공공기관)'],
  ['https://work.mma.go.kr', '병역일터(산업기능요원)'],
  ['https://www.work24.go.kr', '고용24'],
  ['https://www.hifive.go.kr', '하이파이브(직업계고)'],
];

function approvalHelp() {
  const ids = [['15125273', '공공기관 채용정보'], ['3065599', '병무청 병역일터 채용공고'], ['3066759', '병무청 지정업체 정보']];
  return el('div', { class: 'card warn' }, el('p', {}, '공공데이터포털에서 아래 API 를 활용신청하면 켜져요(무료·자동승인).'),
    ids.map(([id, name]) => el('p', {}, link(`https://www.data.go.kr/data/${id}/openapi.do`, `${name} 활용신청 열기`))));
}

const onError = (error) => (error.needsApproval ? approvalHelp() : null);

export function job(view) {
  const box = el('div');
  const tabs = el('div', { class: 'controls' });
  const select = (kind) => [...tabs.children].forEach((b) => { b.className = b.dataset.kind === kind ? 'act' : 'ghost'; });

  const postings = (kind) => {
    const region = el('input', { placeholder: '지역·회사·업종 거르기 (예: 대구, 기계)', value: store.jobFilter || '' });
    const list = el('div');
    const all = el('input', { type: 'checkbox' });
    box.replaceChildren(el('div', { class: 'controls' }, region, kind === 'public' ? el('label', {}, all, ' 학력무관 공고도 보기') : ''), list);
    loadInto(list, () => api(`/api/jobs?kind=${kind}`), (data) => {
      const note = el('p', { class: 'sub' });
      const items = el('div');
      const paint = () => {
        const q = region.value.trim();
        const found = data.items.filter((j) => kind !== 'public' || all.checked || j.focused).filter((j) => !q || `${j.title} ${j.org} ${j.place} ${j.tags.join(' ')}`.includes(q));
        note.textContent = `${data.source} · 공고 ${data.scanned}건을 살펴 ${found.length}건을 보여 줘요. ${kind === 'public' && !all.checked ? '제목이나 학력 조건이 고졸 대상으로 분명한 것만이에요. ' : ''}지원 자격은 원문에서 꼭 확인하세요.`;
        items.replaceChildren(...found.slice(0, 80).map((j) => el('div', { class: 'card row' },
          el('span', { class: 'dday' }, j.until ? dday(j.until) : '상시'),
          el('div', { class: 'grow' }, el('div', {}, j.title), el('div', { class: 'sub' }, `${j.org} · ${j.place}`), el('div', {}, j.tags.map((t) => el('span', { class: 'tag' }, t)))),
          el('div', {}, link(j.url, '원문'), ' ', saveButton('savedJobs', { id: j.id, title: j.title, org: j.org, until: j.until })))));
      };
      region.oninput = () => { store.jobFilter = region.value; save(); paint(); };
      all.onchange = paint;
      paint();
      return [note, items];
    }, onError);
  };

  const designated = () => {
    const region = el('input', { placeholder: '주소 (예: 대구광역시, 구미시)' });
    const name = el('input', { placeholder: '회사 이름 (선택)' });
    const list = el('div');
    const search = (ev) => {
      ev?.preventDefault();
      loadInto(list, () => api(`/api/companies?region=${encodeURIComponent(region.value.trim())}&name=${encodeURIComponent(name.value.trim())}`), (data) => [
        el('p', { class: 'sub' }, `지정업체 ${data.all.toLocaleString()}곳 중 ${data.total.toLocaleString()}곳${data.total > data.items.length ? ` (앞의 ${data.items.length}곳 표시)` : ''}. 지정업체라고 지금 뽑는 것은 아니에요.`),
        ...data.items.map((c) => el('div', { class: 'card row' }, el('div', { class: 'grow' }, el('div', {}, c.name), el('div', { class: 'sub' }, c.address)),
          el('div', {}, c.phone ? el('span', { class: 'sub' }, `${c.phone} `) : '', link(`https://www.google.com/search?q=${encodeURIComponent(`${c.name} 산업기능요원 채용`)}`, '검색')))),
      ], onError);
    };
    box.replaceChildren(el('form', { class: 'controls', onsubmit: search }, region, name, el('button', { class: 'act' }, '업체 찾기')), list);
  };

  for (const [kind, label, show] of [['public', '고졸 공공기관', () => postings('public')], ['mma', '산업기능요원 채용', () => postings('mma')], ['company', '병역지정업체', designated]]) {
    const b = el('button', { onclick: () => { select(kind); show(); } }, label);
    b.dataset.kind = kind;
    tabs.append(b);
  }
  view.replaceChildren(el('div', { class: 'controls' }, SEARCH_LINKS.map(([href, text]) => link(href, text))), tabs, box);
  select('public');
  postings('public');
}
