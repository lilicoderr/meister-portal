import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRobots, allowed, politeFetcher, htmlToText } from '../lib/polite.js';

const robots = `User-agent: Googlebot
Disallow:

User-agent: *
Disallow: /private
Allow: /private/open
Disallow: /*.pdf$
`;

test('robots.txt: 우리에게는 * 묶음이 적용되고, 구체적인 규칙이 이긴다', () => {
  const rules = parseRobots(robots);
  assert.equal(allowed(rules, '/list'), true);
  assert.equal(allowed(rules, '/private/x'), false);
  assert.equal(allowed(rules, '/private/open/1'), true);
  assert.equal(allowed(rules, '/a/b.pdf'), false);
  assert.equal(allowed(parseRobots('User-agent: *\nDisallow: /'), '/'), false);
});

const respond = (status, text = '', headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers), text: async () => text, arrayBuffer: async () => new TextEncoder().encode(text).buffer });

test('막힌 주소, 허용 밖 도메인, 로그인 이동, 쿠키는 거절한다', async () => {
  const fetchImpl = async (url) => {
    if (url.endsWith('/robots.txt')) return respond(200, 'User-agent: *\nDisallow: /no');
    if (url.endsWith('/move')) return respond(302, '', { location: '/member/login' });
    return respond(200, '<p>ok</p>');
  };
  const get = politeFetcher(['a.test'], { fetchImpl, cacheMs: 0 });
  assert.equal(await get('https://a.test/yes'), '<p>ok</p>');
  await assert.rejects(get('https://a.test/no/1'), (e) => e.blocked === true);
  await assert.rejects(get('https://b.test/'), /허용하지 않은/);
  await assert.rejects(get('https://a.test/move'), (e) => e.blocked === true);
  await assert.rejects(get('https://a.test/yes', { headers: { Cookie: 'x=1' } }), /쿠키/);
});

test('HTML 을 읽을 글자로 바꾼다', () => {
  assert.equal(htmlToText('<script>x()</script><p>가&amp;나</p><div>다<br>라&#46;</div>'), '가&나\n다\n라.');
});
