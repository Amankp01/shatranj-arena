import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../public/stockfish');
fs.mkdirSync(outDir, { recursive: true });

const RELEASE_BASE = 'https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2';
const JS_URL = `${RELEASE_BASE}/stockfish-19-lite-single.js`;
const WASM_URL = `${RELEASE_BASE}/stockfish-19-lite-single.wasm`;

const jsDest = path.join(outDir, 'stockfish.js');
const wasmDest = path.join(outDir, 'stockfish.wasm');

async function download(url, dest) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
  return buf.length;
}

async function main() {
  if (fs.existsSync(jsDest) && fs.existsSync(wasmDest) && fs.statSync(wasmDest).size > 100_000) {
    console.log('[stockfish] Single-threaded Stockfish 19 lite WASM already present.');
    return;
  }

  try {
    console.log('[stockfish] Downloading Stockfish 19 lite single-threaded (~1.7 MB)...');
    const jsBytes = await download(JS_URL, jsDest);
    const wasmBytes = await download(WASM_URL, wasmDest);
    console.log(`[stockfish] Ready: stockfish.js (${(jsBytes / 1024).toFixed(0)} KB), stockfish.wasm (${(wasmBytes / 1024).toFixed(0)} KB)`);
  } catch (err) {
    console.warn('[stockfish] Could not auto-download Stockfish WASM:', err?.message ?? err);
    console.warn('[stockfish] App will use built-in JS fallback evaluator until assets are placed in web/public/stockfish/.');
  }
}

await main();
