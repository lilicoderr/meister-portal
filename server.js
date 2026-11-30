// 마이스터 포털 — 의존성 없는 로컬 서버. 인증키는 서버만 쓰고, 개인 기록은 브라우저에만 저장한다.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { exams, volunteers, volunteerDetail, jobs, companies, SIDO } from './lib/data.js';
import { seats, openExams } from './lib/seats.js';
import { findSchools, schedule, highSchools } from './lib/neis.js';
import { essayStream } from './lib/essay-route.js';
import { aiKey, MODEL } from './lib/ai.js';
import { openWindow, importRecords } from './lib/my1365.js';
import { loadExtensions, queryOf } from './lib/ext.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.PORT || 8788);

const memory = new Map();
async function cached(key, ttl, load) {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const value = load();
  memory.set(key, { at: Date.now(), value });
  try { return await value; } catch (error) { memory.delete(key); throw error; }
}

const MIN = 60_000;
const text = (url, name, max = 40) => String(url.searchParams.get(name) || '').slice(0, max);

// 개인 정보를 다루거나 창을 여는 동작. POST + 전용 헤더만 받는다(다른 사이트는 이 헤더를 붙여 보낼 수 없다).
const actions = { '/api/1365/open': openWindow, '/api/1365/import': importRecords };
const HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);

const extensions = await loadExtensions();

const routes = {
  '/api/ext': async () => [...extensions.values()].map((e) => ({ id: e.id, label: e.label })),
  '/api/sido': async () => SIDO,
  '/api/high-schools': () => cached('high-schools', 24 * 60 * MIN, highSchools),
  '/api/ai/status': async () => ({ ready: Boolean(aiKey()), model: MODEL }),
  '/api/exams': (url) => {
    const year = Number(url.searchParams.get('year'));
    if (!Number.isInteger(year) || year < 2020 || year > 2035) throw new Error('연도가 잘못됐어요');
    return cached(`exams:${year}`, 360 * MIN, () => exams(year));
  },
  '/api/volunteers': (url) => {
    const query = { sido: text(url, 'sido', 7), keyword: text(url, 'keyword') };
    if (!SIDO.some((s) => s.code === query.sido)) throw new Error('지역이 잘못됐어요');
    return cached(`vol:${JSON.stringify(query)}`, 30 * MIN, () => volunteers(query));
  },
  '/api/volunteer': (url) => {
    const id = text(url, 'id', 12);
    if (!/^\d+$/.test(id)) throw new Error('번호가 잘못됐어요');
    return cached(`vol1:${id}`, 360 * MIN, () => volunteerDetail(id));
  },
  '/api/jobs': (url) => {
    const kind = url.searchParams.get('kind') === 'mma' ? 'mma' : 'public';
    return cached(`jobs:${kind}`, 60 * MIN, () => jobs(kind));
  },
  '/api/companies': async (url) => {
    const all = await cached('companies', 24 * 60 * MIN, companies);
    const region = text(url, 'region', 20).trim();
    const name = text(url, 'name', 30).trim();
    const found = all.filter((c) => (!region || c.address.includes(region)) && (!name || c.name.includes(name)));
    return { total: found.length, all: all.length, items: found.slice(0, 100) };
  },
  '/api/schools': (url) => {
    const name = text(url, 'name', 30).trim();
    if (name.length < 2) throw new Error('학교 이름을 두 글자 이상 입력해 주세요');
    return cached(`school:${name}`, 360 * MIN, () => findSchools(name));
  },
  '/api/schedule': (url) => {
    const query = { office: text(url, 'office', 3), code: text(url, 'code', 10), from: text(url, 'from', 8), to: text(url, 'to', 8) };
    if (!/^[A-Z]\d{2}$/.test(query.office) || !/^\d{5,10}$/.test(query.code) || !/^\d{8}$/.test(query.from) || !/^\d{8}$/.test(query.to)) throw new Error('학교 정보가 잘못됐어요');
    return cached(`schedule:${JSON.stringify(query)}`, 360 * MIN, () => schedule(query));
  },
  '/api/open-exams': () => cached('open-exams', 10 * MIN, openExams),
  // 큐넷에 부담을 주지 않도록 같은 조건은 3분 안에 다시 조회하지 않는다.
  '/api/seats': (url) => {
    const jongmok = text(url, 'jongmok', 30).trim();
    const region = text(url, 'region', 10).trim();
    if (!jongmok) throw new Error('종목 이름을 입력해 주세요');
    return cached(`seats:${jongmok}:${region}`, 3 * MIN, () => seats({ jongmok, region }));
  },
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, type, body) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  // 다른 도메인 이름으로 이 PC 에 접속해 오는 요청(DNS 리바인딩)을 거절한다.
  if (!HOSTS.has(req.headers.host)) return send(403, 'text/plain', 'forbidden');
  if (url.pathname === '/api/ai/essay') {
    if (req.method !== 'POST' || req.headers['x-meister'] !== '1') return send(403, 'text/plain', 'forbidden');
    try {
      await essayStream(req, res, extensions.get('essays'));
    } catch (error) {
      if (res.headersSent) res.end();
      else send(400, 'application/json; charset=utf-8', JSON.stringify({ error: error.message }));
    }
    return;
  }
  if (Object.hasOwn(actions, url.pathname)) {
    if (req.method !== 'POST' || req.headers['x-meister'] !== '1') return send(403, 'text/plain', 'forbidden');
    try {
      send(200, 'application/json; charset=utf-8', JSON.stringify(await actions[url.pathname]()));
    } catch (error) {
      send(502, 'application/json; charset=utf-8', JSON.stringify({ error: error.message }));
    }
    return;
  }
  const extPath = url.pathname.match(/^\/api\/ext\/([a-z0-9-]+)\/([a-z0-9-]+)$/);
  if (extPath) {
    const ext = extensions.get(extPath[1]);
    const route = ext && Object.hasOwn(ext.routes, extPath[2]) ? ext.routes[extPath[2]] : null;
    if (!route) return send(404, 'application/json; charset=utf-8', '{"error":"없는 기능이에요"}');
    try {
      send(200, 'application/json; charset=utf-8', JSON.stringify(await route(queryOf(url), ext.ctx)));
    } catch (error) {
      console.warn(`${url.pathname}: ${error.message}`);
      send(502, 'application/json; charset=utf-8', JSON.stringify({ error: error.message, blocked: Boolean(error.blocked) }));
    }
    return;
  }
  if (Object.hasOwn(routes, url.pathname)) {
    try {
      send(200, 'application/json; charset=utf-8', JSON.stringify(await routes[url.pathname](url)));
    } catch (error) {
      console.warn(`${url.pathname}: ${error.message}`);
      send(502, 'application/json; charset=utf-8', JSON.stringify({ error: error.message, needsApproval: Boolean(error.needsApproval) }));
    }
    return;
  }
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!/^((ext|ui)\/)?[\w-]+\.(html|js|css)$/.test(name)) return send(404, 'text/plain', 'not found');
  try { send(200, TYPES[path.extname(name)], await readFile(path.join(PUBLIC, name))); } catch { send(404, 'text/plain', 'not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`마이스터 포털: http://localhost:${PORT}`));
