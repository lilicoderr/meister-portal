// 큐넷 빈자리 조회. 우리 qnet-seat-alert 의 읽기 전용 조회 코드를 그대로 쓴다(로그인·접수·결제는 호출하지 않는다).
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = process.env.QNET_ALERT_DIR || path.join(HERE, '..', '..', 'qnet-seat-alert');
const load = async (file) => {
  try { return await import(pathToFileURL(path.join(DIR, 'src', file))); } catch {
    throw new Error('qnet-seat-alert 를 찾지 못했어요. 옆 폴더에 받아 두거나 QNET_ALERT_DIR 을 지정하세요');
  }
};

async function fetchText({ url, method = 'GET', body, headers = {} }) {
  const { POLITE_UA } = await load('polite.js');
  const res = await fetch(url, { method, body, headers: { 'User-Agent': POLITE_UA, ...headers }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  // 일부 응답은 EUC-KR 이다.
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  return utf8.includes('�') ? new TextDecoder('euc-kr').decode(bytes) : utf8;
}

export async function openExams() {
  const { listExams } = await load('qnet-chain.js');
  return { exams: (await listExams(fetchText)).map((e) => ({ name: e.name, start: e.start, end: e.end })) };
}

/** rowsToHtml 이 만든 표 → 객체 배열 */
export function parseSeatTable(html) {
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  return [...String(html).matchAll(/<tr>((?:<td>[\s\S]*?<\/td>)+)<\/tr>/g)].map((m) => {
    const [region, place, date, capacity, open] = [...m[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) => decode(c[1]));
    return { region, place, date, capacity, open };
  });
}

export async function seats({ jongmok, region }) {
  const { fetchQnetSeats } = await load('qnet-chain.js');
  const result = await fetchQnetSeats({ examPattern: '기능사', jongmok, region, maxPages: 3 }, fetchText);
  return { at: Date.now(), note: result.note, rows: parseSeatTable(result.text) };
}
