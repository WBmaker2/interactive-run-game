import { cpSync, mkdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
/** 동작 인식 엔진(wasm)을 인터넷이 아닌 이 컴퓨터에서 바로 불러오도록 복사합니다. */
const copyWasm = (): Plugin => ({
  name: 'copy-mediapipe-wasm',
  buildStart() {
    mkdirSync('public/wasm', { recursive: true });
    for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(`node_modules/@mediapipe/tasks-vision/wasm/${f}`, `public/wasm/${f}`);
  },
});
export default defineConfig({ base: './', plugins: [copyWasm()], server: { port: 5188, strictPort: true }, preview: { port: 5188 }, build: { chunkSizeWarningLimit: 1500 } });
