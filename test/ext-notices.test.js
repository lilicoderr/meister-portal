import { test } from 'node:test';
import assert from 'node:assert/strict';
import ext, { parseMeister, parseKosaf, parseBody, maskPII, normalizeDate, detailUrl, idOf } from '../lib/ext/notices.js';

// 전부 가상의 샘플 HTML 이다. 실제 게시물 글이나 사람 이름을 넣지 않는다.
const MEISTER_LIST = `
<table><tbody>
<tr>
  <td><img src="/images/x.gif" alt="알림" /></td>
  <td class="txtL">
    &nbsp;&nbsp;
    <span class="tag">[샘플태그]</span>
    <a href="20160429084837254100_view.do?article_id=20260101000000001100">샘플 공지 제목 하나</a>
  </td>
  <td>샘플부서</td>
  <td>2026-11-26 13:10:10.0</td>
  <td>494</td>
</tr>
<tr>
  <td>2</td>
  <td class="txtL"><a href="20160429084837254100_view.do?article_id=20260101000000002100">샘플 두 번째 글</a></td>
  <td>샘플부서 2</td>
  <td>2026-11-02 09:00:00.0</td>
  <td>10</td>
</tr>
</tbody></table>`;

const KOSAF_LIST = `
<table class="t-viewz"><tbody>
<tr>
  <td class="num ">4862</td>
  <td class="subject ">
    <a href="?mode=view&amp;searchStr=&amp;page=1&amp;seqNo=21539" title="상세보기">
      샘플 장학 안내 공지
    </a>
  </td>
  <td class="day ">2026.11.30</td>
  <td class="search ">770</td>
</tr>
</tbody></table>`;

test('마이스터넷 목록: 태그, 제목, 날짜, 부서, 상세 주소를 읽는다', () => {
  const base = 'https://meister.hrdkorea.or.kr/bbs/5/1/1/20160429084837254100_list.do?page=1';
  const items = parseMeister(MEISTER_LIST, base);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '샘플 공지 제목 하나');
  assert.equal(items[0].tag, '샘플태그');
  assert.equal(items[0].date, '2026-11-26');
  assert.equal(items[0].dept, '샘플부서');
  assert.equal(items[0].url, 'https://meister.hrdkorea.or.kr/bbs/5/1/1/20160429084837254100_view.do?article_id=20260101000000001100');
  assert.equal(items[1].tag, '');
});

test('장학재단 목록: 제목 링크의 seqNo 와 날짜(점 표기)를 읽는다', () => {
  const [item] = parseKosaf(KOSAF_LIST);
  assert.equal(item.title, '샘플 장학 안내 공지');
  assert.equal(item.date, '2026-11-30');
  assert.equal(item.url, 'https://www.kosaf.go.kr/ko/notice.do?mode=view&searchStr=&page=1&seqNo=21539');
  assert.equal(idOf(item.url), '21539');
});

test('목록에 제목 링크가 없으면 그 줄은 건너뛴다', () => {
  assert.deepEqual(parseMeister('<table><tr><td>1</td><td class="txtL">링크 없음</td></tr></table>'), []);
  assert.deepEqual(parseKosaf('<table><tr><td class="subject">링크 없음</td></tr></table>'), []);
});

test('날짜 형식을 YYYY-MM-DD 로 맞춘다', () => {
  assert.equal(normalizeDate('2026.11.30'), '2026-11-30');
  assert.equal(normalizeDate('2026/1/5'), '2026-01-05');
  assert.equal(normalizeDate('2026-11-26 13:10:10.0'), '2026-11-26');
  assert.equal(normalizeDate('날짜 없음'), null);
});

test('이메일과 전화번호는 가린다', () => {
  assert.equal(maskPII('연락 user@example.com 또는 010-1234-5678'), '연락 ***@*** 또는 010-****-****');
  assert.equal(maskPII('문의 02-123-4567'), '문의 ***-****-****');
});

test('본문: 마이스터넷과 장학재단 본문 칸에서 글자만 꺼내고 가린다', () => {
  const meister = '<table><tr><td colspan="6" class="txtview br_l_n"><p>샘플 본문 첫 줄</p><p>문의 tester@example.com</p><img src="x.png" alt="그림" /></td></tr></table>';
  const kosaf = '<table><tr><td colspan="2" id="VIEW_MCONTENT"><p>샘플 장학 본문</p><p>전화 010-9876-5432</p></td></tr></table>';
  assert.match(parseBody(meister, 'meister'), /샘플 본문 첫 줄/);
  assert.ok(!parseBody(meister, 'meister').includes('tester@'));
  assert.equal(parseBody(kosaf, 'kosaf'), '샘플 장학 본문\n전화 010-****-****');
});

test('본문이 이미지뿐이면 빈 글자를 돌려준다', () => {
  assert.equal(parseBody('<td class="txtview"><img src="a.png" /></td>', 'meister'), '');
});

test('상세 주소는 허용된 출처와 숫자 번호로만 만든다', () => {
  assert.equal(detailUrl('kosaf', '21539'), 'https://www.kosaf.go.kr/ko/notice.do?mode=view&page=1&seqNo=21539');
  assert.equal(detailUrl('unknown', '1'), null);
  assert.equal(detailUrl('kosaf', '../../etc'), null);
  assert.equal(detailUrl('kosaf', ''), null);
});

test('목록 경로: 한 출처가 막혀도 나머지 출처는 보인다', async () => {
  const blocked = Object.assign(new Error('막힘'), { blocked: true });
  const fetchPage = async (url) => {
    if (url.includes('kosaf')) throw blocked;
    return MEISTER_LIST;
  };
  const data = await ext.routes.list({}, { fetchPage });
  const kosaf = data.sources.find((s) => s.id === 'kosaf');
  assert.equal(kosaf.ok, false);
  assert.match(kosaf.note, /자동 수집을 막아/);
  assert.ok(data.sources.filter((s) => s.id.startsWith('meister')).every((s) => s.ok));
  assert.ok(data.items.length > 0);
  assert.ok(data.items.every((it) => it.source !== 'kosaf'));
});

test('상세 경로: 허용되지 않은 출처는 거절한다', async () => {
  await assert.rejects(ext.routes.detail({ source: 'evil', seq: '1' }, { fetchPage: async () => '' }), /없는 글/);
});

test('마이스터넷의 20자리 글 번호로 상세 주소를 만든다', async () => {
  const { detailUrl } = await import('../lib/ext/notices.js');
  assert.ok(detailUrl('meister-skill', '2'.repeat(20)));
  assert.equal(detailUrl('meister-skill', '2'.repeat(40)), null);
  assert.equal(detailUrl('meister-skill', '1&x=1'), null);
});

test('본문 안에 표가 있어도 끝까지 읽는다', async () => {
  const { parseBody } = await import('../lib/ext/notices.js');
  const html = '<table><tr><td colspan="6" class="txtview br_l_n"><p>앞글</p><table><tr><td>표칸</td></tr></table><p>뒷글</p></td></tr></table><td>바깥</td>';
  const body = parseBody(html, 'meister');
  assert.ok(body.includes('앞글') && body.includes('표칸') && body.includes('뒷글'));
  assert.ok(!body.includes('바깥'));
});
