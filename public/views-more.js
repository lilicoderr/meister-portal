// 봉사 · 병역지정업체
import { el, store, save, api, link, loadInto } from './ui.js';
import { dayStatus } from './logic.js';
import { loadSchool } from './school.js';
import { chips, field, button } from './ui/kit.js';
import { REGIONS } from './ui/catalog.js';

const toggle = (list, item) => (store[list].some((x) => x.id === item.id) ? store[list].filter((x) => x.id !== item.id) : [...store[list], item]);

function saveButton(list, item) {
  const button = el('button', { class: 'ghost' });
  const paint = () => { button.textContent = store[list].some((x) => x.id === item.id) ? '★ 담음' : '☆ 담기'; };
  button.onclick = () => { store[list] = toggle(list, item); save(); paint(); };
  paint();
  return button;
}

export function vol(view) {
  const box = el('div');
  const search = () => {
    scan(`/api/volunteers?sido=${store.sido}&keyword=`);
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
      el('p', { style: 'white-space:pre-wrap' }, String(d.content || '').replace(/\n{2,}/g, '\n')),
      link(`https://www.1365.go.kr/vols/P9210/partcptn/timeCptn.do?type=show&progrmRegistNo=${d.id}`, '1365에서 신청하기'),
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
  const places = el('div');
  view.replaceChildren(el('p', { class: 'note' }, '청소년 전용(성인 불가로 등록됐고 본문에도 성인 조건이 없는 것)만 보여 줘요. 지역을 누르면 하나씩 확인하면서 바로 보여 줘요.'),
    el('div', { class: 'card' }, field('지역', places), el('div', { class: 'actions' }, button('다시 찾기', search, 'btn ghost'))), box);
  api('/api/sido').then((list) => {
    places.replaceChildren(chips({ label: '지역', options: list.map((s) => [s.code, s.name]), value: store.sido || '', onChange: (code) => { store.sido = code; save(); search(); } }));
    if (store.sido) search();
    else box.replaceChildren(el('p', { class: 'sub' }, '위에서 지역을 눌러 주세요.'));
  });
}

// 지정업체 주소는 정식 지역 이름으로 적혀 있다.
const ADDRESS = { 서울: '서울', 경기: '경기도', 인천: '인천', 대전: '대전', 세종: '세종', 충북: '충청북도', 충남: '충청남도', 대구: '대구', 경북: '경상북도', 부산: '부산', 울산: '울산', 경남: '경상남도', 광주: '광주', 전남: '전라남도', 전북: '전', 강원: '강원', 제주: '제주' };
const addressOf = (region) => (region === '전북' ? '전북' : ADDRESS[region] || region);

export function job(view) {
  const list = el('div', { 'aria-live': 'polite' });
  let region = store.companyRegion || '';
  const name = el('input', { type: 'search', placeholder: '(선택) 회사 이름', 'aria-label': '회사 이름', onchange: () => search() });
  const search = () => {
    if (!region) { list.replaceChildren(el('p', { class: 'sub' }, '위에서 지역을 눌러 주세요.')); return; }
    loadInto(list, () => api(`/api/companies?region=${encodeURIComponent(addressOf(region))}&name=${encodeURIComponent(name.value.trim())}`), (data) => [
      el('p', { class: 'sub' }, `지정업체 ${data.all.toLocaleString()}곳 중 ${data.total.toLocaleString()}곳${data.total > data.items.length ? ` (앞의 ${data.items.length}곳 표시)` : ''}. 지정업체라고 지금 뽑는 것은 아니에요.`),
      ...data.items.map((c) => el('div', { class: 'card' }, el('h3', {}, c.name),
        el('p', { class: 'sub' }, [c.address, c.phone, c.year ? `${c.year}년 선정` : '', c.quota ? `배정 ${c.quota}명` : ''].filter(Boolean).join(' · ')),
        c.homepage ? el('p', { class: 'sub' }, c.homepage) : '')),
    ]);
  };
  view.replaceChildren(el('p', { class: 'note' }, '산업기능요원 등 병역지정업체예요. 모집 중인 공고는 "채용 공고"에 있어요.'),
    el('div', { class: 'card' }, chips({ label: '지역', options: REGIONS, value: region, onChange: (v) => { region = v; store.companyRegion = v; save(); search(); } }), name),
    list);
  search();
}
