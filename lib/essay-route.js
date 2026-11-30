// POST /api/ai/essay — 합격 사례를 읽고 초안을 만들며, 진행 상황과 글자를 오는 대로 흘려보낸다.
import { cleanRequest, buildMessages, checkDraft, streamChat, MODEL } from './ai.js';

const MAX_BODY = 20_000;

export async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('보낸 내용이 너무 커요');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** 목표 기업의 공개 합격 글을 최대 2편. 못 읽어도 초안은 만든다. */
export async function findReferences(company, essays, onItem) {
  if (!essays) return [];
  const references = [];
  try {
    const { items } = await essays.routes.list({ q: company }, essays.ctx);
    for (const item of items.slice(0, 3)) {
      if (references.length >= 2) break;
      try {
        const detail = await essays.routes.detail({ id: item.id }, essays.ctx);
        const reference = { title: item.title, url: item.url, passed: item.passed, text: detail.text };
        references.push(reference);
        onItem?.(reference);
      } catch { /* 한 편 실패는 건너뛴다 */ }
    }
  } catch { /* 사례 없이 진행 */ }
  return references;
}

export async function essayStream(req, res, essays, { chat = streamChat } = {}) {
  const request = cleanRequest(await readBody(req));
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' });
  const send = (type, data) => res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  try {
    send('status', { text: `${request.company} 합격 사례를 찾는 중…` });
    const references = await findReferences(request.company, essays, (r) => send('reference', { title: r.title, url: r.url, passed: r.passed }));
    send('status', { text: references.length ? `사례 ${references.length}편을 참고해 쓰는 중…` : '참고할 사례가 없어 내 정보만으로 쓰는 중…', model: MODEL });
    const draft = await chat(buildMessages(request, references), (text) => send('delta', { text }), { signal: abort.signal });
    send('done', checkDraft(draft, request, references));
  } catch (error) {
    send('error', { text: error.message });
  }
  res.end();
}
