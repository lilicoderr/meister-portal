import { test } from 'node:test';
import assert from 'node:assert/strict';
import ext, { maskContact, nextData, parseCoverLetterList, filterBriefs, parseCoverLetterDetail } from '../lib/ext/essays.js';

// 모든 입력은 직접 만든 가상 데이터다. 실제 글·실제 이름·실제 회사 정보가 없다.
const page = (entries) => {
  const state = { ROOT_QUERY: { __typename: 'Query' } };
  for (const [id, entry] of Object.entries(entries)) state[`CoverLetter:${id}`] = { __typename: 'CoverLetter', id, ...entry };
  return `<html><body><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { __APOLLO_STATE__: state } } })}</script></body></html>`;
};
const passed = Date.UTC(2026, 8, 1); // KST 2026-09-01 09:00
const entryA = {
  organizationName: '가나전자',
  role: '테스트 직무',
  passedAt: passed,
  'content({"length":150})': 'x'.repeat(150),
  'content({"length":190})': `가상 문장 010-1234-5678 test@example.com 끝 ${'y'.repeat(100)}`,
};
const entryB = { organizationName: '다라공사', role: '', passedAt: Date.UTC(2025, 1, 1), 'content({"length":150})': 'short' };
const entryNoCompany = { organizationName: '', role: '직무', passedAt: passed, 'content({"length":150})': 'z' };

test('연락처 가리기: 이메일과 전화번호만 가리고 점수·연도는 그대로 둔다', () => {
  assert.equal(maskContact('010-1234-5678'), '[전화번호 가림]');
  assert.equal(maskContact('02 123 4567 / 01012345678'), '[전화번호 가림] / [전화번호 가림]');
  assert.equal(maskContact('a@b.co 와 x.y+z@mail.kr'), '[이메일 가림] 와 [이메일 가림]');
  assert.equal(maskContact('토익 935, 4.33/4.5, 2025년'), '토익 935, 4.33/4.5, 2025년');
});

test('페이지 안의 데이터 상자: 없거나 깨졌으면 null', () => {
  assert.equal(nextData('<html></html>'), null);
  assert.equal(nextData('<script id="__NEXT_DATA__">{bad</script>'), null);
  assert.deepEqual(nextData('<script id="__NEXT_DATA__">{"a":1}</script>'), { a: 1 });
});

test('목록 해석: 회사 이름이 있는 글만, 긴 쪽 앞부분, 연락처 가림, 합격 시기', () => {
  const items = parseCoverLetterList(page({ 101: entryA, 102: entryB, 103: entryNoCompany }));
  assert.equal(items.length, 2);
  const [a, b] = items;
  assert.equal(a.id, '101');
  assert.equal(a.source, '링커리어');
  assert.equal(a.title, '가나전자 · 테스트 직무');
  assert.equal(a.passed, '2026-09');
  assert.equal(a.year, '2026');
  assert.equal(a.url, 'https://linkareer.com/cover-letter/101');
  assert.ok(a.snippet.startsWith('가상 문장 [전화번호 가림] [이메일 가림] 끝'));
  assert.equal(a.snippet.includes('010-1234'), false);
  assert.equal(b.title, '다라공사');
  assert.equal(b.passed, '2025-02');
  assert.equal(b.snippet, 'short');
});

test('회사 이름(공백·대소문자 무시)과 연도로 거른다', () => {
  const items = parseCoverLetterList(page({ 101: entryA, 102: entryB }));
  assert.deepEqual(filterBriefs(items, { company: '가나 전자' }).map((i) => i.id), ['101']);
  assert.deepEqual(filterBriefs(items, { year: '2025' }).map((i) => i.id), ['102']);
  assert.deepEqual(filterBriefs(items, { company: '다라', year: '2026' }), []);
  assert.deepEqual(filterBriefs(items, { company: 'ABC' }), []);
  assert.equal(filterBriefs(items).length, 2);
});

test('글 한 편: 원문 그대로, 연락처만 가린다. 없는 글은 null', () => {
  const body = '첫 줄입니다.\n연락처 010-1234-5678, 메일 a.b@example.com\n마지막 (토익 935)';
  const html = page({ 101: { ...entryA, content: body } });
  const found = parseCoverLetterDetail(html, '101');
  assert.equal(found.text, '첫 줄입니다.\n연락처 [전화번호 가림], 메일 [이메일 가림]\n마지막 (토익 935)');
  assert.equal(found.company, '가나전자');
  assert.equal(parseCoverLetterDetail(html, '999'), null);
  assert.equal(parseCoverLetterDetail(page({ 104: { ...entryA, content: '' } }), '104'), null);
});

test('기능 모양: 이름·출처 도메인·두 경로', () => {
  assert.equal(ext.id, 'essays');
  assert.equal(ext.label, '합격 후기');
  assert.deepEqual(ext.hosts, ['linkareer.com']);
  assert.equal(typeof ext.routes.list, 'function');
  assert.equal(typeof ext.routes.detail, 'function');
});

test('list 경로: 회사 이름이 없으면 읽지 않고, 있으면 회사 검색을 한 번 읽는다', async () => {
  const calls = [];
  const ctx = { fetchPage: async (url) => { calls.push(url); return page({ 101: entryA, 102: entryB }); } };
  const empty = await ext.routes.list({ q: '  ' }, ctx);
  assert.deepEqual(empty.items, []);
  assert.match(empty.note, /회사/);
  assert.equal(calls.length, 0);

  const out = await ext.routes.list({ q: '가나전자', year: '2026', page: '2' }, ctx);
  assert.deepEqual(out.items.map((i) => i.id), ['101']);
  assert.deepEqual(calls, [`https://linkareer.com/cover-letter/search?sort=PASSED_AT&organizationName=${encodeURIComponent('가나전자')}&page=2`]);

  // 회사 이름 검색 첫 쪽에 없으면 넓은 검색을 한 번 더 한다.
  calls.length = 0;
  const miss = await ext.routes.list({ q: 'ZZZ' }, ctx);
  assert.deepEqual(miss.items, []);
  assert.equal(miss.field, 'keyword');
  assert.equal(calls.length, 2);
  assert.match(miss.note, /맞는 글이 없어요/);
});

test('list 경로: 사이트가 막으면 이유를 note 로 돌려준다(우회하지 않음)', async () => {
  const ctx = { fetchPage: async () => { throw Object.assign(new Error('막아요'), { blocked: true }); } };
  const out = await ext.routes.list({ q: '가나전자' }, ctx);
  assert.deepEqual(out.items, []);
  assert.equal(out.blocked, true);
  assert.match(out.note, /가져오지 못했어요/);
});

test('detail 경로: 숫자가 아닌 번호는 거절, 숫자는 해당 글 주소만 읽는다', async () => {
  const calls = [];
  const ctx = { fetchPage: async (url) => { calls.push(url); return page({ 101: { ...entryA, content: '연락처 010-1234-5678' } }); } };
  await assert.rejects(ext.routes.detail({ id: 'abc' }, ctx), /번호가 올바르지/);
  assert.equal(calls.length, 0);
  const found = await ext.routes.detail({ id: '101' }, ctx);
  assert.equal(found.text, '연락처 [전화번호 가림]');
  assert.deepEqual(calls, ['https://linkareer.com/cover-letter/101']);
});
