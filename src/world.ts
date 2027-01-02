/** 3D 세계: 하늘, 길, 장애물, 장식, 카메라, 내 몸 합성판 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { flipArms, POSES, type PoseDef, type PoseName } from './motion';
import { settled, sway, TILE, rng, type Obstacle, type Verdict } from './course';

export function createRenderer(canvas: HTMLCanvasElement) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.shadowMap.enabled = true; return r; // 선명도는 main.ts 의 layout 이 그림 품질에 맞춰 정합니다.
}
export type ViewMode = 'avatar' | 'me' | 'fps';
export class Kit {
  private src = new Map<string, THREE.Object3D>();
  async load() { const g = await new GLTFLoader().loadAsync('assets/kit.glb'); g.scene.children.forEach((c) => this.src.set(c.name, c)); }
  clone(name: string) { const o = this.src.get(name); if (!o) throw new Error(`모델 없음: ${name}`); const c = o.clone(true); c.position.set(0, 0, 0); return c; }
  mesh(name: string) { let m: THREE.Mesh | null = null; this.src.get(name)!.traverse((o) => { if (!m && (o as THREE.Mesh).isMesh) m = o as THREE.Mesh; }); return m! as THREE.Mesh; }
}
interface Theme { top: number; bottom: number; cloud: number; clouds: number; stars: number; road: number[]; light: number; amb: number }
export const THEMES: Theme[] = [
  { top: 0x1f8fff, bottom: 0xa9ecff, cloud: 0xffffff, clouds: 1, stars: 0, road: [0xff5a3c, 0x2f6bff, 0xffc52e, 0x39c46b], light: 2.6, amb: 1.7 },
  { top: 0x3aa0ff, bottom: 0xffe3f1, cloud: 0xfff4fa, clouds: 1, stars: 0, road: [0xff6fb1, 0x3f7bff, 0xa7e02a, 0xff8a3c], light: 2.6, amb: 1.7 },
  { top: 0xff7a59, bottom: 0xffe09a, cloud: 0xfff0d0, clouds: 0.9, stars: 0, road: [0x7a4dff, 0xff4d7d, 0x18b7a6, 0xffc52e], light: 2.5, amb: 1.6 },
  { top: 0x0f9f9a, bottom: 0xd6ffe0, cloud: 0xffffff, clouds: 0.8, stars: 0, road: [0x27315f, 0xff7a2f, 0x2f7bff, 0xe8edf7], light: 2.6, amb: 1.6 },
  { top: 0x140a3a, bottom: 0x6a2aa8, cloud: 0x8b48d8, clouds: 0.35, stars: 1, road: [0xff4133, 0x2447ff, 0xd63bff, 0x12b5c9], light: 2.2, amb: 1.5 },
];
const BLOCK = 24; // 같은 색 길의 길이(m)

/** 포즈 벽: 사람 모양 구멍이 뚫린 그림 */
export function drawPoseFigure(g: CanvasRenderingContext2D, pose: PoseName, cx: number, foot: number, s: number, width = 1, flip = false) {
  const p: PoseDef = POSES[pose], a = flip ? flipArms(p.arms) : p.arms, k0 = flip ? -1 : 1; const line = (pts: number[][], w: number) => { g.lineWidth = w * s * width; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x * s, foot - y * s) : g.moveTo(cx + x * s, foot - y * s))); g.stroke(); };
  g.lineCap = g.lineJoin = 'round';
  if (p.legs === 'wide') line([[-0.62, 0.12], [-0.14, 0.95], [0.14, 0.95], [0.62, 0.12]], 0.26);
  else if (p.legs === 'up') { line([[-k0 * 0.12, 0.12], [-k0 * 0.12, 0.95], [k0 * 0.12, 0.95], [k0 * 0.5, 0.78], [k0 * 0.3, 0.42]], 0.26); }
  else line([[-0.3, 0.12], [-0.14, 0.95], [0.14, 0.95], [0.3, 0.12]], 0.26);
  line([[0, 0.95], [0, 1.42]], 0.5);
  for (const [k, u, f] of [[1, a[0], a[1]], [-1, a[2], a[3]]]) {
    const ex = k * (0.24 + Math.cos(u / 57.3) * 0.34), ey = 1.45 + Math.sin(u / 57.3) * 0.34;
    line([[k * 0.2, 1.45], [ex, ey], [ex + k * Math.cos(f / 57.3) * 0.36, ey + Math.sin(f / 57.3) * 0.36]], 0.22);
  }
  g.beginPath(); g.arc(cx, foot - 1.92 * s, 0.24 * s * (0.5 + width / 2), 0, 7); g.fill();
}
function poseWallTexture(pose: PoseName, flip: boolean) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!;
  g.fillStyle = '#FFD23F'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#F5BC16'; for (let y = 0; y < 512; y += 64) for (let x = (y / 64) % 2 ? 0 : 64; x < 1024; x += 128) g.fillRect(x, y, 64, 64);
  g.strokeStyle = g.fillStyle = '#FF5A3C'; drawPoseFigure(g, pose, 512, 500, 200, 1.35, flip);
  g.globalCompositeOperation = 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; drawPoseFigure(g, pose, 512, 500, 200, 1, flip);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** 정답 문의 간판 */
function signTexture(text: string, color: string) {
  const c = document.createElement('canvas'); c.width = 768; c.height = 320; const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, 768, 320); g.strokeStyle = '#1c2250'; g.lineWidth = 24; g.strokeRect(12, 12, 744, 296);
  let s = 220; const font = () => { g.font = `${s}px Jua, sans-serif`; }; font(); while (s > 44 && g.measureText(text).width > 660) { s -= 8; font(); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 26; g.strokeText(text, 384, 168); g.fillStyle = '#fff'; g.fillText(text, 384, 168);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** 대장 로봇이 싸우는 동안 서 있는 거리(m) */
const FIGHT = 4.2;
interface Placed { ob: Obstacle; node: THREE.Object3D; /** 대장이 맞아 밀려난 정도 */ hurt: number; vel: THREE.Vector3 | null; spin: THREE.Vector3 }

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.1, 420);
  private area = { x: 0, w: 1, h: 1 };
  player = new THREE.Group();
  me: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private meTex: THREE.CanvasTexture | null = null;
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private tiles: THREE.InstancedMesh; private steps: THREE.InstancedMesh; private lines: THREE.InstancedMesh;
  private deco: { node: THREE.Object3D; d: number; spin: number }[] = [];
  private arches: { node: THREE.Object3D; d: number }[] = [];
  private items: Placed[] = []; private gaps = new Set<number>(); private pace = 8;
  private bits: THREE.InstancedMesh; private bitData: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = []; private bitNext = 0;
  private sun = new THREE.DirectionalLight(0xffffff, 2.6); private hemi = new THREE.HemisphereLight(0xffffff, 0x9fb8ff, 1.7);
  private shadow: THREE.Mesh; private theme = THEMES[0]; private shake = 0; private poseTex = new Map<string, THREE.Texture>();
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private lineSeed: { x: number; y: number; z: number }[] = [];

  /** 그림자의 크기. 0이면 그림자를 그리지 않습니다. 이 길은 좁아서 1024면 충분합니다. */
  setShadow(size: number) { const s = this.sun.shadow, n = Math.min(1024, size); this.sun.castShadow = n > 0; if (n && s.mapSize.x !== n) { s.mapSize.set(n, n); s.map?.dispose(); s.map = null; } }
  constructor(private renderer: THREE.WebGLRenderer, private kit: Kit) {
    this.scene.fog = new THREE.Fog(0xffffff, 45, 165);
    this.sun.position.set(-7, 16, 9); this.sun.castShadow = true; this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, { left: -10, right: 10, top: 14, bottom: -14, far: 50 }); this.sun.target.position.set(0, 0, -5);
    this.scene.add(this.sun, this.sun.target, this.hemi, this.player);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 20), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, cloud: { value: new THREE.Color() }, amount: { value: 1 }, stars: { value: 0 }, time: { value: 0 } },
      vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 p; uniform vec3 top,bottom,cloud; uniform float amount,stars,time;
        float h(vec2 v){ return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5); }
        float n(vec2 v){ vec2 i=floor(v),f=fract(v); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 v){ return n(v)*.5+n(v*2.1)*.27+n(v*4.3)*.14+n(v*8.7)*.07; }
        void main(){ vec3 d=normalize(p); float y=d.y; vec3 c=mix(bottom,top,smoothstep(-.12,.62,abs(y)));
          vec2 uv=d.xz/(abs(y)+.22)*1.5+vec2(time*.015,y>0.?0.:9.); float k=fbm(uv);
          c=mix(c,cloud,smoothstep(.50,.60,k)*amount*.85*smoothstep(.02,.16,abs(y))); c=mix(c,cloud,smoothstep(.60,.63,k)*amount*.5*smoothstep(.02,.16,abs(y)));
          vec2 g=d.xy*70.+vec2(d.z>0.?90.:0.,0.); float s=h(floor(g)); vec2 q=fract(g)-.5; c+=stars*step(.965,s)*smoothstep(.22,.0,length(q))*(.6+.4*sin(time*2.+s*400.));
          gl_FragColor=vec4(c,1.); #include <colorspace_fragment>
        }`.replace('; #include <colorspace_fragment>', ';\n#include <colorspace_fragment>\n'),
    }));
    this.scene.add(this.sky);
    const tile = kit.mesh('tile');
    this.tiles = new THREE.InstancedMesh(tile.geometry, new THREE.MeshStandardMaterial({ roughness: 0.42 }), 40);
    this.tiles.receiveShadow = true; this.tiles.frustumCulled = false; this.scene.add(this.tiles);
    this.steps = new THREE.InstancedMesh(kit.mesh('deco_step').geometry, new THREE.MeshStandardMaterial({ roughness: 0.5 }), 240);
    this.steps.frustumCulled = false; this.scene.add(this.steps);
    const colors = [0xff5a3c, 0xffd23f, 0x39c46b, 0x2f7bff, 0xa63df5].map((c) => new THREE.Color(c));
    for (let i = 0; i < 240; i++) this.steps.setColorAt(i, colors[i % 5]);
    this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.025, 5), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }), 46);
    this.lines.frustumCulled = false; this.scene.add(this.lines);
    const r1 = rng(7);
    for (let i = 0; i < 46; i++) { const a = r1() * 6.28, d = 4.5 + r1() * 7; this.lineSeed.push({ x: Math.cos(a) * d, y: Math.abs(Math.sin(a)) * d * 0.8 + 0.3, z: r1() * 90 }); }
    const names = ['deco_ring', 'deco_ball', 'deco_truss', 'deco_ball'];
    for (let i = 0; i < 26; i++) {
      const n = kit.clone(names[i % 4]), side = i % 2 ? 1 : -1, s = 0.9 + r1() * 1.3;
      n.position.set(side * (9 + r1() * 16), -3 + r1() * 15, 0); n.scale.setScalar(s); n.rotation.set(r1() * 3, r1() * 3, r1() * 3);
      this.deco.push({ node: n, d: i * 8.5, spin: (r1() - 0.5) * 1.4 }); this.scene.add(n);
    }
    for (let i = 0; i < 6; i++) {
      const n = kit.clone('arch'); n.scale.setScalar(1.35);
      n.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color: i % 2 ? 0xffd23f : 0xff7a2f, roughness: 0.5 }); });
      this.arches.push({ node: n, d: 5 + i * 3.4 }); this.scene.add(n);
    }
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), new THREE.MeshStandardMaterial({ roughness: 0.5 }), 160);
    this.bits.frustumCulled = false; this.scene.add(this.bits);
    for (let i = 0; i < 160; i++) { this.bits.setColorAt(i, colors[i % 5]); this.bitData.push({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), life: 0 }); }
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), new THREE.MeshBasicMaterial({ color: 0x101433, transparent: true, opacity: 0.32, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.scene.add(this.shadow);
    this.me = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, fog: false, toneMapped: false }));
    this.me.visible = false; this.scene.add(this.me);
    this.setTheme(0);
  }

  /** 화면에서 이 세계를 그릴 자리(px) */
  layout(x: number, w: number, h: number) {
    this.area = { x, w, h };
    this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 78 : 62; this.camera.updateProjectionMatrix();
  }
  setTheme(i: number) {
    const t = this.theme = THEMES[i], u = this.sky.material.uniforms;
    u.top.value.set(t.top); u.bottom.value.set(t.bottom); u.cloud.value.set(t.cloud); u.amount.value = t.clouds; u.stars.value = t.stars;
    (this.scene.fog as THREE.Fog).color.set(t.bottom).lerp(new THREE.Color(t.top), 0.35); this.sun.intensity = t.light; this.hemi.intensity = t.amb;
  }
  setCourse(obs: Obstacle[], speed = 8) {
    this.pace = speed;
    this.items.forEach((i) => this.scene.remove(i.node)); this.items = []; this.signs.forEach((t) => t.dispose()); this.signs = []; this.gaps.clear();
    for (const ob of obs) {
      if (ob.kind === 'gap') { this.gaps.add(Math.round((ob.d - TILE / 2) / TILE)); continue; }
      const node = this.build(ob); this.scene.add(node);
      this.items.push({ ob, node, vel: null, hurt: 0, spin: new THREE.Vector3() });
    }
  }
  private signs: THREE.Texture[] = [];
  private build(ob: Obstacle): THREE.Object3D {
    if (ob.quiz) { // 정답 문: 좌우 두 개의 문 위에 답이 적힌 간판
      const g = new THREE.Group(), box = (w: number, h: number, x: number, y: number, m: THREE.Material, d = 0.3) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, 0); g.add(b); };
      const post = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.5 }); for (const x of [-3.1, 0, 3.1]) box(0.24, 2.3, x, 1.15, post);
      for (const [x, text, css, hex] of [[-1.55, ob.quiz.left, '#2f6bff', 0x2f6bff], [1.55, ob.quiz.right, '#e8590c', 0xe8590c]] as const) {
        const map = signTexture(text, css); this.signs.push(map);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.25), new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false })); sign.position.set(x, 2.9, 0.17); g.add(sign);
        box(3.08, 1.33, x, 2.9, new THREE.MeshStandardMaterial({ color: 0x1c2250 })); this.cast(g);
        const veil = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.25), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false })); veil.position.set(x, 1.15, 0); g.add(veil);
      }
      return g;
    }
    if (ob.kind === 'pose') {
      const p = `${ob.pose}${ob.flip ? '-' : ''}`; if (!this.poseTex.has(p)) this.poseTex.set(p, poseWallTexture(ob.pose!, !!ob.flip));
      const g = new THREE.Group(), geo = new THREE.PlaneGeometry(6, 3);
      for (let i = 0; i < 5; i++) { // 얇은 판을 겹쳐 구멍 난 벽의 두께를 표현
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: this.poseTex.get(p)!, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, color: i === 4 ? 0xffffff : 0xc98a10 }));
        m.position.set(0, 1.5, -0.24 + i * 0.06); m.castShadow = i === 0; g.add(m);
      }
      return g;
    }
    if (ob.kind === 'sprint') { // 뛰기 구간: 시작·끝 문과 바닥의 달리기 화살표
      const g = new THREE.Group(), len = ob.d - ob.start!;
      for (const [z, color] of [[len, 0xffd23f], [0, 0xff5a3c]]) {
        const gate = this.kit.clone('arch'); gate.position.set(0, 0.6, z); gate.scale.setScalar(1.12);
        gate.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color, roughness: 0.45, emissive: color, emissiveIntensity: 0.25 }); }); g.add(gate);
      }
      const n = Math.floor(len / 3);
      for (let i = 0; i < n; i++) {
        const a = this.kit.clone('arrow_big'); a.rotation.x = -Math.PI / 2; a.scale.set(1.9, 1.5, 0.5); a.position.set(0, 0.1, 1.5 + i * 3);
        a.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd23f, emissiveIntensity: 0.6 }); }); g.add(a);
      }
      return g;
    }
    if (ob.kind === 'boss') { // 대장 로봇: 커다란 빨간 로봇에 왕관과 화난 눈썹
      const g = new THREE.Group(), body = this.kit.clone('ob_bot'), gold = new THREE.MeshStandardMaterial({ color: 0xffc52e, roughness: 0.35, emissive: 0x6b4a00 }), ink = new THREE.MeshStandardMaterial({ color: 0x1c2250 });
      body.traverse((o) => { const m = o as THREE.Mesh, v = m.material as THREE.MeshStandardMaterial; if (m.isMesh && v.name === 'blue') { m.material = v.clone(); (m.material as THREE.MeshStandardMaterial).color.set(0xd6242f); } });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.38, 0.2, 20), gold); band.position.y = 2.78; g.add(body, band);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, c = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 10), gold); c.position.set(Math.sin(a) * 0.34, 3.0, Math.cos(a) * 0.34); g.add(c); }
      for (const k of [-1, 1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.1), ink); b.position.set(k * 0.24, 2.55, 0.42); b.rotation.z = k * 0.42; g.add(b); }
      g.scale.setScalar(1.5); return this.cast(g);
    }
    if (ob.kind === 'blockL' || ob.kind === 'blockR') {
      const g = new THREE.Group(), k = ob.kind === 'blockL' ? 1 : -1, b = this.kit.clone('ob_block'), a = this.kit.clone('arrow_big');
      b.position.x = -k * 1.05; a.position.set(-k * 1.05, 1.5, 0.56); a.rotation.z = -k * Math.PI / 2; g.add(b, a);
      if (ob.move) { a.name = 'arrow'; this.dye(b, 0x12a594); }
      return this.cast(g);
    }
    if (ob.kind === 'lowL' || ob.kind === 'lowR') { // 한쪽은 막히고, 반대쪽은 아래에만 구멍
      const g = new THREE.Group(), k = ob.kind === 'lowL' ? 1 : -1, wall = this.kit.clone('ob_block'), top = this.kit.clone('ob_block'), side = this.kit.clone('arrow_big'), down = this.kit.clone('arrow_big');
      wall.position.x = -k * 1.05; top.scale.set(2.1 / 3.9, 1.55 / 3, 0.96); top.position.set(k * 1.95, 1.45, 0); this.dye(wall, 0xf08a00); this.dye(top, 0xe0357f);
      side.position.set(-k * 1.05, 1.5, 0.56); side.rotation.z = -k * Math.PI / 2; down.position.set(k * 1.95, 2.2, 0.56); down.rotation.z = Math.PI; down.scale.set(0.5, 0.5, 1); g.add(wall, top, side, down); return this.cast(g);
    }
    return this.cast(this.kit.clone(`ob_${ob.kind}`));
  }
  private dye(o: THREE.Object3D, color: number) { o.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh) return; const on = (v: THREE.Material) => { const n = (v as THREE.MeshStandardMaterial).clone(); n.color.set(color); if (v.name === 'block_in') n.color.lerp(new THREE.Color(0xffffff), 0.3); return n; }; m.material = Array.isArray(m.material) ? m.material.map(on) : on(m.material); }); }
  private cast(o: THREE.Object3D) { o.traverse((c) => { c.castShadow = true; }); return o; }

  resolve(ob: Obstacle, v: Verdict) {
    if (v === 'miss') this.shake = 0.45;
    const it = this.items.find((i) => i.ob === ob); if (!it) return;
    if (ob.kind === 'bot' && v !== 'miss') { it.vel = new THREE.Vector3((Math.random() - 0.5) * 8, 9, -26); it.spin.set(-9, 3, 5); this.burst(new THREE.Vector3(0, 1.4, it.node.position.z), 40); }
    else if (ob.kind === 'boss') { // 쓰러지면 뒤로 날아가고, 아니면 훌쩍 뛰어 도망갑니다.
      if (v === 'perfect') { this.shake = 0.3; it.vel = new THREE.Vector3(1.5, 10, -17); it.spin.set(-7, 1, 3); this.burst(new THREE.Vector3(0, 3, it.node.position.z), 70); } else { it.vel = new THREE.Vector3(v === 'good' ? 12 : 0, 15, -12); it.spin.set(0, v === 'good' ? 4 : 0, 0); }
    }
    else if (v === 'miss' && ob.kind !== 'face' && ob.kind !== 'laser' && ob.kind !== 'sprint' && ob.kind !== 'quiz') { it.vel = new THREE.Vector3((Math.random() - 0.5) * 6, 9, -14); it.spin.set(-6, 2, 4); }
  }
  /** 대장 로봇이 한 대 맞음 */
  hit(ob: Obstacle) { const it = this.items.find((i) => i.ob === ob); if (!it) return; it.hurt = 1; this.shake = Math.max(this.shake, 0.14); this.burst(new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.4, it.node.position.z + 0.8), 10); }
  burst(at: THREE.Vector3, n: number) {
    for (let i = 0; i < n; i++) { const b = this.bitData[this.bitNext = (this.bitNext + 1) % 160]; b.p.copy(at); b.v.set((Math.random() - 0.5) * 9, 3 + Math.random() * 6, (Math.random() - 0.5) * 6 - 4); b.life = 1; }
  }

  /** 웹캠에서 오려낸 내 모습을 3D 길 위에 세웁니다. over: 오려낸 그림이 자기 칸보다 더 넓은 만큼(+ 오른쪽, - 왼쪽) */
  updateMe(cut: HTMLCanvasElement, base: { x: number; torso: number; foot: number } | null, aspect: number, over: number, px: number, offset: number, lift: number) {
    if (!cut.width || !base) return;
    if (!this.meTex || this.meTex.image !== cut || this.me.userData.w !== cut.width) {
      this.meTex?.dispose(); this.meTex = new THREE.CanvasTexture(cut); this.meTex.colorSpace = THREE.SRGBColorSpace; this.meTex.generateMipmaps = false; this.meTex.minFilter = THREE.LinearFilter;
      this.me.material.map = this.meTex; this.me.material.needsUpdate = true; this.me.userData.w = cut.width;
    }
    this.meTex.needsUpdate = true;
    const h = 0.56 / base.torso; // 화면 높이 1 이 3D 에서 몇 m 인지
    this.me.scale.set(h * aspect * (1 + Math.abs(over)), h, 1);
    this.me.position.set(px + (over / 2 * aspect - base.x - offset * base.torso) * h, (base.foot - 0.5) * h + lift, 0);
  }

  update(o: { dist: number; dt: number; time: number; px: number; jumpY: number; bodyH: number; view: ViewMode; speed: number; menu: boolean }) {
    const { dist, dt, view } = o, first = Math.floor(dist / TILE) - 3, c = new THREE.Color();
    for (let i = 0; i < 40; i++) {
      const t = first + i, gone = this.gaps.has(t);
      this.m4.makeTranslation(0, gone ? -200 : 0, dist - (t * TILE + TILE / 2)); this.tiles.setMatrixAt(i, this.m4);
      this.tiles.setColorAt(i, c.set(this.theme.road[(Math.floor((t * TILE) / BLOCK) % 4 + 4) % 4]));
    }
    this.tiles.instanceMatrix.needsUpdate = true; if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
    const span = 220, one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
    for (let i = 0; i < 240; i++) {
      const s = i % 2 ? 1 : -1, base = (i >> 1) * (span / 120), z = ((base - dist * 0.9) % span + span) % span - 12, a = base * 0.23 * (1 + (i % 2) * 0.0);
      const ring = 13 + 4 * Math.sin(a * 0.7);
      pos.set(s * (ring + Math.cos(a * 2) * 4), 2.5 + Math.sin(a * 2) * 6.5, -z); this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a * 2); this.steps.setMatrixAt(i, this.m4.compose(pos, this.q, one));
    }
    this.steps.instanceMatrix.needsUpdate = true;
    for (const d of this.deco) { d.node.position.z = -(((d.d - dist * 0.95) % span + span) % span - 14); d.node.rotation.y += d.spin * dt; d.node.rotation.x += d.spin * dt * 0.5; }
    for (const a of this.arches) { a.node.position.z = dist - a.d; a.node.visible = !o.menu && a.node.position.z < 12; }
    this.lines.visible = o.speed > 0;
    this.q.identity();
    for (let i = 0; i < 46; i++) { const l = this.lineSeed[i]; l.z -= o.speed * 3.4 * dt; if (l.z < -10) l.z += 100; this.lines.setMatrixAt(i, this.m4.makeTranslation(l.x, l.y, -l.z)); }
    this.lines.instanceMatrix.needsUpdate = true;
    for (const it of this.items) {
      const z = dist - it.ob.d, n = it.node; n.visible = z > -150 && z < 9;
      if (it.vel) { it.vel.y -= 22 * dt; n.position.x += it.vel.x * dt; n.position.y += it.vel.y * dt; n.position.z += it.vel.z * dt; n.rotation.x += it.spin.x * dt; n.rotation.y += it.spin.y * dt; n.rotation.z += it.spin.z * dt; if (n.position.y < -40) n.visible = false; }
      else if (it.ob.kind === 'boss') { it.hurt = Math.max(0, it.hurt - dt * 4); const on = dist >= it.ob.start!, t = o.time * (on ? 9 : 5); n.visible = it.ob.start! - dist < 120; n.position.set(on ? Math.sin(o.time * 3) * 0.25 : 0, Math.abs(Math.sin(t)) * 0.18, Math.min(0, dist - it.ob.start!) - FIGHT - it.hurt * 0.9); n.rotation.set(-it.hurt * 0.35, 0, Math.sin(t) * 0.05); }
      else { n.position.z = z; if (it.ob.move) { const k = it.ob.kind === 'blockL' ? 1 : -1; n.position.x = k * 1.05 * (1 - sway(it.ob, dist, this.pace)); n.getObjectByName('arrow')!.visible = settled(it.ob, dist, this.pace); } if (it.ob.kind === 'bot') { n.position.y = Math.abs(Math.sin(o.time * 6)) * 0.12; n.rotation.z = Math.sin(o.time * 6) * 0.06; } if (it.ob.kind === 'face') n.scale.y = 1 + Math.sin(o.time * 7) * 0.012; }
    }
    for (let i = 0; i < 160; i++) {
      const b = this.bitData[i]; if (b.life > 0) { b.life -= dt * 0.9; b.v.y -= 16 * dt; b.p.addScaledVector(b.v, dt); }
      const s = Math.max(0, b.life); this.q.setFromAxisAngle(new THREE.Vector3(0.6, 0.8, 0), b.life * 12); this.bits.setMatrixAt(i, this.m4.compose(b.p, this.q, new THREE.Vector3(s, s, s)));
    }
    this.bits.instanceMatrix.needsUpdate = true; this.q.identity();

    this.player.position.x = o.px; this.player.visible = view === 'avatar' || o.menu; this.me.visible = view === 'me' && !o.menu && !!this.meTex;
    const overGap = this.gaps.has(Math.floor(dist / TILE));
    this.shadow.position.set(o.px, 0.075, 0); this.shadow.visible = view === 'me' && !o.menu && !overGap; this.shadow.scale.setScalar(1 / (1 + o.jumpY * 0.7));
    this.shake = Math.max(0, this.shake - dt * 1.1);
    const sx = (Math.random() - 0.5) * this.shake * 0.5, sy = (Math.random() - 0.5) * this.shake * 0.5, cam = this.camera, k = 1 - Math.exp(-dt * 9);
    const want = new THREE.Vector3(), look = new THREE.Vector3();
    if (o.menu) { const far = cam.aspect < 1.3 ? 1.5 : 1; want.set((1.6 + Math.sin(o.time * 0.4) * 0.5) * far, 1.55, -4.1 * far); look.set(cam.aspect < 1.3 ? 1.5 : 1.35, 1.2, 0); }
    else if (view === 'fps') { want.set(o.px, 0.85 + o.bodyH + o.jumpY, 0.2); look.set(o.px, 0.55 + o.bodyH + o.jumpY * 0.8, -12); }
    else { want.set(o.px * 0.55, 3.35 + o.jumpY * 0.2, 5.6); look.set(o.px * 0.4, 1.35 + o.jumpY * 0.15, -7); }
    const jump = cam.userData.view !== (o.menu ? 'menu' : view); cam.userData.view = o.menu ? 'menu' : view;
    cam.userData.look ??= look.clone();
    if (jump) { cam.position.copy(want); cam.userData.look.copy(look); } else { cam.position.lerp(want, view === 'fps' ? 1 - Math.exp(-dt * 22) : k); cam.userData.look.lerp(look, view === 'fps' ? 1 - Math.exp(-dt * 22) : k); }
    cam.lookAt(cam.userData.look); cam.position.x += sx; cam.position.y += sy;
    this.sky.material.uniforms.time.value = o.time; this.sky.position.copy(cam.position);
    const a = this.area; this.renderer.setViewport(a.x, 0, a.w, a.h); this.renderer.setScissor(a.x, 0, a.w, a.h); this.renderer.setScissorTest(true);
    this.renderer.render(this.scene, cam);
    cam.position.x -= sx; cam.position.y -= sy;
  }
}
