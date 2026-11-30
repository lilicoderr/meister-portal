// 1365 내 봉사 실적 가져오기.
//  - 로그인·2단계 인증·화면 이동은 모두 사용자가 직접 한다. 비밀번호를 받지도 저장하지도 않는다.
//  - 사용자가 "가져오기"를 누른 순간에만 브라우저에 잠깐 연결해 지금 화면을 읽고 바로 끊는다. 아무것도 누르거나 이동하지 않는다.
//  - 연결을 유지하지 않으므로 1365 의 확인창을 대신 처리하는 일이 없다.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.MEISTER_1365_PORT || 9333);
const LOGIN_URL = 'https://www.1365.go.kr/vols/P9910/mber/volsLogin.do';
const PROFILE = path.join(os.homedir(), '.meister-portal', '1365-profile');

const BROWSERS = [
  process.env.BROWSER_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

async function targets() {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`, { signal: AbortSignal.timeout(2000) });
    return await res.json();
  } catch {
    return null;
  }
}

export async function openWindow() {
  if (await targets()) return { already: true };
  const browser = BROWSERS.find((p) => p && existsSync(p));
  if (!browser) throw new Error('Edge 나 Chrome 을 찾지 못했어요. BROWSER_PATH 로 지정하세요');
  mkdirSync(PROFILE, { recursive: true });
  spawn(browser, [`--user-data-dir=${PROFILE}`, `--remote-debugging-port=${PORT}`, '--remote-debugging-address=127.0.0.1', '--no-first-run', '--no-default-browser-check', LOGIN_URL],
    { stdio: 'ignore', detached: true }).unref();
  return { already: false };
}

// 1365 화면 안에서 실행되는 읽기 전용 코드
const EXTRACT = `(() => {
  const text = (root, selector) => (root.querySelector(selector)?.innerText || '').replace(/\\s+/g, ' ').trim();
  const numbers = [...document.querySelectorAll('.my_data p.pwrap')].map((p) => [...p.querySelectorAll('span')].map((s) => s.innerText.trim()));
  return JSON.stringify({
    path: location.pathname,
    totals: numbers,
    items: [...document.querySelectorAll('ul.list_wrap > li.nonlist')].map((li) => ({
      title: text(li, 'dl.txts > dt a'), tag: text(li, 'dl.txts > dt .tag'),
      date: text(li, 'dl.date dd'), time: text(li, 'dl.time dd'), org: text(li, 'dl.nanmmbyNm dd'),
    })),
  });
})()`;

/** 한 페이지에서 JavaScript 를 한 번 실행하고 연결을 끊는다 */
function evaluate(socketUrl, expression) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl);
    const timer = setTimeout(() => { socket.close(); reject(new Error('1365 창이 응답하지 않아요')); }, 10000);
    const done = (fn, value) => { clearTimeout(timer); socket.close(); fn(value); };
    socket.onopen = () => socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
    socket.onerror = () => done(reject, new Error('1365 창에 연결하지 못했어요'));
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id !== 1) return;
      if (message.result?.exceptionDetails || !message.result?.result) done(reject, new Error('1365 화면을 읽지 못했어요'));
      else done(resolve, message.result.result.value);
    };
  });
}

const toNumber = (s) => Number(String(s || '').replace(/[^\d]/g, '')) || 0;

/** "09:00~12:00 (3시간 0분)" → 분. 괄호 안의 인정 시간만 읽는다. */
export function minutesOf(text) {
  const inside = String(text).match(/\(([^)]*)\)/)?.[1] || '';
  return toNumber(inside.match(/(\d+)\s*시간/)?.[1]) * 60 + toNumber(inside.match(/(\d+)\s*분/)?.[1]);
}

/** 화면에서 읽은 글자 → 기록. 날짜가 없는 항목은 버린다. */
export function toRecords(raw) {
  const [time = [], count = []] = raw.totals || [];
  const records = (raw.items || []).flatMap((item) => {
    const date = String(item.date).match(/(\d{4})\.(\d{2})\.(\d{2})/);
    if (!date) return [];
    const minutes = minutesOf(item.time);
    return [{ date: `${date[1]}-${date[2]}-${date[3]}`, title: item.title, org: item.org, tag: item.tag, minutes, hours: Math.round((minutes / 60) * 100) / 100 }];
  });
  return { totalMinutes: toNumber(time[0]) * 60 + toNumber(time[1]), totalCount: toNumber(count[0]), records };
}

export async function importRecords() {
  const list = await targets();
  if (!list) throw new Error('1365 창이 없어요. 먼저 "1365 창 열기"를 누르세요');
  const page = list.find((t) => t.type === 'page' && /^https:\/\/www\.1365\.go\.kr\/.*partcptnAcmslt/.test(t.url));
  if (!page) throw new Error('1365 창에서 로그인한 뒤 "나의 자원봉사 → 봉사참여 실적" 화면을 열어 주세요');
  const raw = JSON.parse(await evaluate(page.webSocketDebuggerUrl, EXTRACT));
  if (!raw.totals?.length) throw new Error('실적 화면의 모양이 달라 읽지 못했어요');
  return { at: Date.now(), ...toRecords(raw) };
}
