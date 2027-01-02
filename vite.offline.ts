import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
/** 인터넷 없이 하기: 다 만든 파일의 목록과 내용 번호를 담은 서비스 워커(src/sw.js)를 만듭니다.
 *  name 은 저장소 이름입니다(여러 게임이 같은 주소를 나누어 쓰므로 서로 달라야 합니다). models 는 밖에서 받는 인식 모델의 주소입니다. */
export function offline(name: string, models: string[] = [], old = ''): Plugin {
  let out = 'dist', skip = false;
  return {
    name: 'offline', apply: 'build', enforce: 'post',
    configResolved(c) { out = resolve(c.root, c.build.outDir); skip = c.mode === 'artifact'; },
    closeBundle: { order: 'post', sequential: true, handler() {
      if (skip) return;
      const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith('.') && !['og.jpg', 'sw.js'].includes(f.name))
        .map((f) => `${f.parentPath}/${f.name}`.slice(out.length + 1).replaceAll('\\', '/')).sort()
        .map((f) => { const b = readFileSync(`${out}/${f}`); return [f === 'index.html' ? './' : f, sha(b), b.length]; });
      const code = readFileSync('src/sw.js', 'utf8'), version = sha(JSON.stringify(files)).slice(0, 12);
      const fill: Record<string, unknown> = { FILES: files, MODELS: models, GAME: name, VERSION: version, OLD: old };
      writeFileSync(`${out}/sw.js`, code.replace(/__(FILES|MODELS|GAME|VERSION|OLD)__/g, (_, k: string) => JSON.stringify(fill[k])));
    } },
  };
}
