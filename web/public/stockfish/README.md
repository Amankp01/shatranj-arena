# Stockfish 19 Lite Single-Threaded WASM Assets

This directory holds the single-threaded Stockfish 19 Lite WebAssembly worker (~1.7 MB) so it runs inside **Telegram WebView** on iOS, Android, and Desktop without requiring `SharedArrayBuffer` / COOP / COEP headers.

Running `npm run dev` or `npm run build` automatically fetches:
- `stockfish.js` (from `stockfish-19-lite-single.js`)
- `stockfish.wasm` (from `stockfish-19-lite-single.wasm`)

from the official [nmrugg/stockfish.js v19.0.2 release](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2).
