import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRequest, buildMessages, copiedParts, checkDraft, readDeltas, streamChat } from '../lib/ai.js';
import { findReferences, essayStream } from '../lib/essay-route.js';
import { toSchool } from '../lib/neis.js';

const base = { company: '가상정밀', role: '생산기술', question: '지원 동기', limit: 300, facts: ['컴퓨터응용선반기능사 취득', '봉사 12시간'] };

test('필수 항목이 없으면 거절하고 길이를 제한한다', () => {
  assert.throws(() => cleanRequest({ ...base, company: ' ' }), /목표 기업/);
  assert.throws(() => cleanRequest({ ...base, facts: [] }), /내 정보/);
  const r = cleanRequest({ ...base, limit: 99999, facts: Array(80).fill('x'.repeat(999)) });
  assert.deepEqual([r.limit, r.facts.length, r.facts[0].length], [1500, 40, 200]);
});

test('지시문에는 사실만 쓰라는 규칙, 내 사실, 참고용 사례가 들어간다', () => {
  const [system, user] = buildMessages(cleanRequest(base), [{ text: '다른 사람의 글' }]);
  assert.match(system.content, /내 사실.*만 쓴다/);
  assert.match(user.content, /컴퓨터응용선반기능사 취득/);
  assert.match(user.content, /<사례1>\n다른 사람의 글/);
});

const sample = '저는 새벽마다 선반 앞에서 공차를 확인하며 정밀 가공의 재미를 배웠습니다.';

test('사례를 베낀 문장을 띄어쓰기를 바꿔도 잡는다', () => {
  const found = copiedParts('도입. 저는 새벽마다  선반 앞에서 공차를 확인하며 정밀가공의 재미를 배웠습니다! 끝', [{ text: sample }]);
  assert.equal(found.length, 1);
  assert.deepEqual(copiedParts('전혀 다른 내용의 지원 동기를 새로 씁니다. 겹치지 않습니다.', [{ text: sample }]), []);
});

test('고르지 않은 자격증과 숫자를 경고하고, 빈칸 안의 글은 세지 않는다', () => {
  const r = cleanRequest(base);
  const bad = checkDraft('용접기능사를 따고 봉사 40시간을 했습니다.', r);
  assert.ok(bad.warnings.some((w) => w.includes('용접기능사')));
  assert.ok(bad.warnings.some((w) => w.includes('40시간')));
  const good = checkDraft('컴퓨터응용선반기능사를 취득했고 봉사 12시간을 했습니다. [직접 채우기: 3년 계획]', r);
  assert.deepEqual([good.warnings, good.blanks], [[], 1]);
});

test('흘러오는 조각이 줄 중간에서 끊겨도 글자를 잇는다', () => {
  const line = (t) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n`;
  const all = `${line('안녕')}${line('하세요')}data: [DONE]\n`;
  const a = readDeltas(all.slice(0, 40));
  const b = readDeltas(a.rest + all.slice(40));
  assert.equal(a.text + b.text, '안녕하세요');
});

test('AI 오류 응답은 이유를 알려 주고 키를 문구에 넣지 않는다', async () => {
  process.env.NVIDIA_API_KEY = 'test-key-value';
  await assert.rejects(streamChat([], () => {}, { fetchImpl: async () => ({ ok: false, status: 401 }) }), (e) => /401/.test(e.message) && !e.message.includes('test-key-value'));
  delete process.env.NVIDIA_API_KEY;
});

test('사례는 최대 2편, 실패한 글은 건너뛴다', async () => {
  const essays = { ctx: {}, routes: { list: async () => ({ items: [{ id: 1 }, { id: 2 }, { id: 3 }] }), detail: async ({ id }) => { if (id === 1) throw new Error('x'); return { text: `글${id}` }; } } };
  assert.deepEqual((await findReferences('가상', essays)).map((r) => r.text), ['글2', '글3']);
  assert.deepEqual(await findReferences('가상', { ctx: {}, routes: { list: async () => { throw new Error('막힘'); } } }), []);
});

test('초안은 진행 상황, 글자, 점검 결과 순서로 흘러간다', async () => {
  const req = (async function* body() { yield Buffer.from(JSON.stringify(base)); }());
  const events = [];
  const res = { writeHead() {}, on() {}, end() {}, write: (s) => events.push(JSON.parse(s.slice(6))) };
  await essayStream(req, res, null, { chat: async (_messages, onText) => { onText('초안'); return '초안'; } });
  assert.deepEqual(events.map((e) => e.type), ['status', 'status', 'delta', 'done']);
});

test('학교 종류를 나눈다', () => {
  assert.equal(toSchool({ SCHUL_NM: '가', SPCLY_PURPS_HS_ORD_NM: '산업수요 맞춤형 고등학교' }).type, '마이스터');
  assert.equal(toSchool({ SCHUL_NM: '나', HS_SC_NM: '특성화고' }).type, '특성화');
});
