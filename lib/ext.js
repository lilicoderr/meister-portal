// lib/ext/<id>.js 를 읽어 기능을 붙인다. 하나가 깨져도 포털은 뜬다.
import { readdir } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { politeFetcher } from './polite.js';
import { datago } from './data.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ext');

export async function loadExtensions(dir = DIR) {
  const found = new Map();
  let files = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith('.js')).sort(); } catch { return found; }
  for (const file of files) {
    try {
      const ext = (await import(pathToFileURL(path.join(dir, file)))).default;
      if (!ext || ext.id !== file.slice(0, -3) || !ext.label || !ext.routes || !Array.isArray(ext.hosts)) throw new Error('형식이 다름');
      found.set(ext.id, { ...ext, ctx: { fetchPage: politeFetcher(ext.hosts), datago } });
    } catch (error) {
      console.warn(`lib/ext/${file} 를 건너뜀: ${error.message}`);
    }
  }
  return found;
}

/** 쿼리 문자열을 길이를 제한한 평범한 객체로 */
export const queryOf = (url) => Object.fromEntries([...url.searchParams].slice(0, 12).map(([k, v]) => [k, v.slice(0, 200)]));
