import { test } from 'node:test';
import assert from 'node:assert/strict';
import hiring, {
  toIsoDate, fromEpochKst, parseAlioList, parseJobkoreaList, parseSaraminList, parseLinkareerList,
  mergeItems, filterItems, maskPersonal, detailText, detailUrl,
} from '../lib/ext/hiring.js';

// 모든 픽스처는 이 파일 안에서 만든 가짜 글자다(실제 페이지 글을 옮기지 않는다).

test('날짜 글자를 YYYY-MM-DD 로 바꾼다', () => {
  const now = new Date('2026-12-01T00:00:00+09:00');
  assert.equal(toIsoDate('26.12.31', now), '2026-12-31');
  assert.equal(toIsoDate('2027.01.15 ~', now), '2027-01-15');
  assert.equal(toIsoDate('~ 12/31(목)', now), '2026-12-31');
  assert.equal(toIsoDate('~ 1/10(토)', now), '2027-01-10');
  assert.equal(toIsoDate('상시채용', now), null);
  assert.equal(toIsoDate('', now), null);
  assert.equal(fromEpochKst(1797173999999), '2026-12-13');
  assert.equal(fromEpochKst(Number.NaN), null);
});

test('잡알리오 표: 링크 번호, 기관, 지역, 마감일을 읽는다', () => {
  const html = `<table><tbody>
    <tr><td><input value="900001"></td><td>1</td>
      <td class="left"><a href="/recruitview.do?idx=900001" target="_blank"/>가나 기술직원 채용 (가나공사)</a></td>
      <td>가나공사</td><td>경북</td><td>정규직</td><td>2026.11.01</td>
      <td>26.12.20<br><span class="orange">D-19</span></td><td><span>진행중</span></td></tr>
    <tr><td>x</td></tr>
  </tbody></table>`;
  const items = parseAlioList(html);
  assert.equal(items.length, 1);
  assert.deepEqual(
    { id: items[0].id, title: items[0].title, org: items[0].org, region: items[0].region, until: items[0].until },
    { id: '900001', title: '가나 기술직원 채용', org: '가나공사', region: '경북', until: '2026-12-20' },
  );
});

test('잡코리아 카드: 상세 번호와 제목, 기관을 읽고 마감이 없으면 비워 둔다', () => {
  const html = `<div><div data-sentry-component="CardJob"><a href="https://www.jobkorea.co.kr/Recruit/GI_Read/700100?x=1"></a>
    <a href="https://www.jobkorea.co.kr/Recruit/GI_Read/700100?x=1">시험 제조 보조 모집</a>
    <span>다라상사</span><span>경기 안성시</span><span>연봉 3,000~3,500만원</span></div>
    <div data-sentry-component="CardJob"><span>no link</span></div></div>`;
  const items = parseJobkoreaList(html);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, '700100');
  assert.equal(items[0].title, '시험 제조 보조 모집');
  assert.equal(items[0].until, null);
});

test('사람인 공고 카드: 번호, 제목 속성, 기관, 마감일을 읽는다', () => {
  const html = `<div class="item_recruit" value="800200" data-data_layer="x">
    <div class="area_job"><h2 class="job_tit"><a target="_blank" title="마바 전자 2027년 상반기 고졸 채용" href="/x">
    <span>마바 전자 2027년 상반기 고졸 채용</span></a></h2>
    <div class="job_date"><span class="date">~ 12/25(금)</span></div>
    <div class="job_condition"><span><a href="/y">대구 달서구</a></span><span>신입</span></div>
    <div class="corp_name"><a href="/z">마바전자</a></div></div></div>`;
  const items = parseSaraminList(html);
  assert.equal(items.length, 1);
  assert.deepEqual(
    { id: items[0].id, title: items[0].title, org: items[0].org, region: items[0].region, until: items[0].until },
    { id: '800200', title: '마바 전자 2027년 상반기 고졸 채용', org: '마바전자', region: '대구 달서구', until: '2026-12-25' },
  );
});

test('링커리어: 내장 데이터의 활동 항목을 읽고 마감은 밀리초에서 날짜로 바꾼다', () => {
  const state = {
    'Activity:1': { __typename: 'Activity', id: 1, title: '사아 공장 현장직 채용', organizationName: '사아공업', regions: [{ name: '서울' }], recruitType: 'NORMAL', recruitCloseAt: 1797173999999 },
    'Activity:2': { __typename: 'Activity', id: 2, title: '', organizationName: '없음' },
    'RecruitInformation:9': { id: 9 },
  };
  const next = { props: { pageProps: { __APOLLO_STATE__: state } } };
  const html = `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(next)}</script></html>`;
  const items = parseLinkareerList(html);
  assert.equal(items.length, 1);
  assert.deepEqual(
    { id: items[0].id, org: items[0].org, region: items[0].region, until: items[0].until },
    { id: '1', org: '사아공업', region: '서울', until: '2026-12-13' },
  );
  assert.deepEqual(parseLinkareerList('<html>no data</html>'), []);
});

test('여러 출처를 합치고 중복을 없애며 마감일 순으로 정렬한다', () => {
  const merged = mergeItems([
    { source: 'alio', items: [{ id: '1', title: 'B', org: '', region: '', until: '2026-12-20' }, { id: '2', title: 'C', org: '', region: '', until: null }] },
    { source: 'alio', items: [{ id: '1', title: 'B 중복', org: '', region: '', until: '2026-12-20' }] },
    { source: 'saramin', items: [{ id: '1', title: 'A', org: '', region: '', until: '2026-12-02' }] },
  ]);
  assert.deepEqual(merged.map((m) => m.key), ['saramin:1', 'alio:1', 'alio:2']);
});

test('지역과 키워드로 거른다', () => {
  const items = [
    { title: '사아 기계 채용', org: '사아공업', region: '경북 구미' },
    { title: '차카 사무 채용', org: '차카상사', region: '서울' },
  ];
  assert.equal(filterItems(items, { region: '경북' }).length, 1);
  assert.equal(filterItems(items, { q: '사무' })[0].org, '차카상사');
  assert.equal(filterItems(items, {}).length, 2);
});

test('상세 글에서 전화와 이메일을 가린다', () => {
  assert.equal(maskPersonal('문의 010-1234-5678 또는 test.user@example.com'), '문의 ***-****-**** 또는 ***@***');
});

test('상세 글은 제목이 나오는 자리부터, 허용된 번호 형식만 주소로 만든다', () => {
  const html = '<header>로그인 회원가입</header><div><p>타파 공고 제목</p><p>모집 인원 5명</p></div>';
  const text = detailText(html, '타파 공고 제목');
  assert.match(text, /^타파 공고 제목/);
  assert.doesNotMatch(text, /로그인/);
  assert.equal(detailText(html, '없는 제목'), '');
  assert.equal(detailUrl('alio', '123'), 'https://job.alio.go.kr/recruitview.do?idx=123');
  assert.equal(detailUrl('alio', '12&evil=1'), null);
  assert.equal(detailUrl('unknown', '1'), null);
});

test('경로 한 곳이 막히거나 깨져도 나머지 출처는 나온다', async () => {
  const blockedError = Object.assign(new Error('사이트가 거절했어요(HTTP 403)'), { blocked: true });
  const fetchPage = async (url) => {
    if (url.includes('job.alio.go.kr')) throw blockedError;
    if (url.includes('www.jobkorea.co.kr')) return '<p>구조가 다른 페이지</p>';
    if (url.includes('www.saramin.co.kr')) return '<div class="item_recruit" value="31"><h2 class="job_tit"><a title="하거 고졸 채용" href="/x">t</a></h2><div class="corp_name"><a>하거사</a></div><div class="job_date"><span class="date">~ 12/30(수)</span></div></div>';
    throw new Error('HTTP 500');
  };
  const result = await hiring.routes.list({ region: '', q: '' }, { fetchPage });
  const status = Object.fromEntries(result.sources.map((s) => [s.id, s.status]));
  assert.equal(status.alio, 'blocked');
  assert.equal(status.jobkorea, 'failed');
  assert.equal(status.saramin, 'ok');
  assert.equal(status.linkareer, 'failed');
  assert.equal(status.hifive, 'blocked');
  assert.equal(status.work24, 'failed');
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].title, '하거 고졸 채용');
  assert.equal(result.items[0].link, 'https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=31');
});

test('확장 기능의 형식: id, 이름, 허용 도메인, 경로', () => {
  assert.equal(hiring.id, 'hiring');
  assert.equal(hiring.label, '고졸 채용');
  assert.deepEqual(hiring.hosts, ['job.alio.go.kr', 'www.jobkorea.co.kr', 'www.saramin.co.kr', 'linkareer.com']);
  assert.equal(typeof hiring.routes.list, 'function');
  assert.equal(typeof hiring.routes.detail, 'function');
});
