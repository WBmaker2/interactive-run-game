/** 카메라 연결 + MediaPipe 관절 인식 + 몸만 오려낸 이미지 만들기. 영상은 이 브라우저 밖으로 나가지 않습니다. */
import { sameBody, type Spot } from './motion';
import { Flow } from './alive';
import { FilesetResolver, PoseLandmarker, type NormalizedLandmark, type Landmark, type MPMask } from '@mediapipe/tasks-vision';

const LOCAL = 'models/pose_landmarker_full.task';
const REMOTE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';

/** 카메라 영상 하나. 2인 대결에서는 두 '눈'이 이 영상을 반씩 나누어 봅니다. */
export class Camera {
  video = document.createElement('video');
  private flow = new Flow(this.video); private stream: MediaStream | null = null;
  async open(deviceId?: string, testVideo?: string | null, wide = false) {
    this.stop();
    const v = this.video;
    v.muted = true; v.playsInline = true;
    if (testVideo) { v.src = testVideo; v.loop = true; }
    else {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: wide ? 1280 : 640 }, height: { ideal: wide ? 720 : 480 }, frameRate: { ideal: 30 }, ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'user' }) },
      });
      v.srcObject = this.stream;
    }
    this.flow.reset(); await v.play();
  }
  /** 카메라가 켜져 있는지 */
  get live() { return !!this.stream?.active; }
  /** 켜 둔 카메라의 연결이 끊어졌는지(선이 빠지거나 다른 앱이 가져간 경우) */
  get ended() { return !!this.stream && !this.stream.active; }
  /** 연결은 살아 있는데 화면만 멈췄는지. 카메라를 쓰는 동안 매 화면마다 봅니다. */
  get stuck() { return !!this.stream?.active && this.flow.stuck(performance.now()); }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.video.srcObject = null; }
  async devices() { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'); }
}
/** 영상에서 볼 부분. 거울에 비친 모습을 기준으로 왼쪽/오른쪽입니다. */
export type Part = 'full' | 'left' | 'right';

/** 가운데 선 너머로 더 보는 폭(자기 칸 폭 기준) */
const OVER = 0.4;

/** 한 사람을 따라가며 관절을 읽습니다. */
export class PoseEye {
  part: Part = 'full';
  private crop = document.createElement('canvas');
  /** 대결 상대의 눈. 옆 선수를 자기로 착각하지 않도록 서로 위치를 확인합니다. */
  other: PoseEye | null = null;
  spot: (Spot & { t: number }) | null = null;
  constructor(private cam: Camera) {}
  /** 원본 영상에서 보는 구간(px). 거울에서 왼쪽 = 원본의 오른쪽 절반 */
  get region() { const w = this.cam.video.videoWidth, h = this.cam.video.videoHeight; return this.part === 'full' ? { x: 0, w, h } : { x: this.part === 'left' ? w / 2 : 0, w: w / 2, h }; }
  /** 실제로 분석하는 구간. 옆 칸으로 크게 비켜서도 몸이 잘리지 않게 가운데 선 너머까지 봅니다. */
  get wide() { const r = this.region, e = this.part === 'full' ? 0 : Math.round(r.w * OVER); return { x: this.part === 'left' ? r.x - e : r.x, w: r.w + e, h: r.h }; }
  /** 관절 좌표. x 는 자기 칸 기준(0~1)이고, 칸을 벗어나면 0 보다 작거나 1 보다 큽니다. */
  landmarks: NormalizedLandmark[] | null = null;
  world: Landmark[] | null = null;
  /** 거울 방향으로 뒤집은, 배경이 투명한 내 모습 */
  cutout = document.createElement('canvas');
  cutoutVersion = 0;
  cost = 0;
  private lm: PoseLandmarker | null = null;
  private masks = false;
  private lastTime = -1;
  private glCanvas = document.createElement('canvas');
  private painter: MaskPainter | null = null; private source: CanvasImageSource = this.crop;
  private maskCanvas = document.createElement('canvas');
  private body = document.createElement('canvas');

  get aspect() { const r = this.region; return r.h ? r.w / r.h : 4 / 3; }
  get ready() { return !!this.lm && this.cam.video.readyState >= 2; }
  reset() { this.landmarks = this.world = this.spot = null; }

  async loadModel() {
    if (this.lm) return;
    const files = await FilesetResolver.forVisionTasks(new URL('wasm', document.baseURI).href);
    const local = await fetch(LOCAL, { method: 'HEAD' }).then((r) => r.ok && !r.headers.get('content-type')?.includes('html')).catch(() => false);
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: local ? new URL(LOCAL, document.baseURI).href : REMOTE, delegate },
      canvas: this.glCanvas, runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: this.masks,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    this.lm = await make('GPU').catch(() => make('CPU'));
  }

  async setMasks(on: boolean) {
    if (on === this.masks) return;
    this.masks = on;
    await this.lm?.setOptions({ outputSegmentationMasks: on });
  }

  /** 새 카메라 프레임이 있으면 분석하고 true 를 돌려줍니다. */
  detect(now: number): boolean {
    const v = this.cam.video;
    if (!this.lm || !this.ready || v.currentTime === this.lastTime) return false;
    this.lastTime = v.currentTime;
    const t0 = performance.now(), r = this.region, f = this.wide, rival = this.other?.spot && now - this.other.spot.t < 400 ? this.other.spot : null;
    let src: HTMLVideoElement | HTMLCanvasElement = v;
    if (this.part !== 'full') {
      const c = src = this.crop, h = Math.min(480, r.h), w = Math.round((f.w / f.h) * h), k = h / f.h, g = c.getContext('2d')!;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      g.drawImage(v, f.x, 0, f.w, f.h, 0, 0, w, h);
      if (!this.landmarks) { // 나를 새로 찾는 중에는 내 칸만 보고, 넘어온 옆 선수는 가립니다.
        g.fillStyle = '#888'; g.fillRect(this.part === 'left' ? 0 : r.w * k, 0, (f.w - r.w) * k, h);
        if (rival) g.fillRect((rival.x - rival.torso * 0.8 - f.x) * k, 0, rival.torso * 1.6 * k, h);
      }
    }
    this.source = src;
    this.lm.detectForVideo(src, now, (res) => {
      let lm: NormalizedLandmark[] | null = res.landmarks[0] ?? null;
      if (lm && this.part !== 'full') {
        const X = (i: number) => f.x + lm![i].x * f.w, Y = (i: number) => lm![i].y * f.h;
        const width = Math.abs(X(11) - X(12)), spot = { x: (X(11) + X(12)) / 2, torso: Math.max(width, Math.abs(Y(23) + Y(24) - Y(11) - Y(12)) / 2), home: r.x + r.w / 2 };
        if (rival && sameBody(spot, this.landmarks ? this.spot : null, rival)) lm = null;
        else { this.spot = { ...spot, t: now }; lm = lm.map((p) => ({ ...p, x: (f.x + p.x * f.w - r.x) / r.w })); }
      }
      this.landmarks = lm;
      this.world = lm ? res.worldLandmarks[0] ?? null : null;
      const m = res.segmentationMasks?.[0];
      if (m) { if (lm || this.part === 'full') this.buildCutout(m); res.segmentationMasks!.forEach((x) => x.close()); }
    });
    this.cost += (performance.now() - t0 - this.cost) * 0.1;
    return true;
  }

  private buildCutout(m: MPMask) {
    const w = m.width, h = m.height, mc = this.maskCanvas, b = this.body, c = this.cutout;
    if (mc.width !== w || mc.height !== h) { mc.width = b.width = c.width = w; mc.height = b.height = c.height = h; }
    const g = mc.getContext('2d')!;
    if (m.hasWebGLTexture()) {
      // GPU 결과를 CPU 로 읽으면 0 만 나오는 브라우저가 있어, 같은 GPU 화면에 그린 뒤 복사합니다.
      this.painter ??= new MaskPainter(this.glCanvas);
      this.painter.paint(m.getAsWebGLTexture(), w, h);
      g.clearRect(0, 0, w, h); g.drawImage(this.glCanvas, 0, 0, w, h);
    } else {
      const mask = m.getAsFloat32Array(), img = g.createImageData(w, h);
      for (let i = 0; i < mask.length; i++) img.data[i * 4 + 3] = Math.min(1, Math.max(0, (mask[i] - 0.35) / 0.35)) * 255;
      g.putImageData(img, 0, 0);
    }
    const bg = b.getContext('2d')!;
    bg.save(); bg.clearRect(0, 0, w, h); bg.translate(w, 0); bg.scale(-1, 1);
    bg.drawImage(mc, 0, 0); bg.globalCompositeOperation = 'source-in'; bg.drawImage(this.source, 0, 0, w, h); bg.restore();
    // 스티커처럼 흰 테두리를 둘러 3D 배경 위에서도 또렷하게
    g.globalCompositeOperation = 'source-in'; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
    const cg = c.getContext('2d')!;
    cg.clearRect(0, 0, w, h);
    cg.save(); cg.translate(w, 0); cg.scale(-1, 1);
    const r = h / 110;
    for (let i = 0; i < 10; i++) cg.drawImage(mc, Math.cos(i / 10 * 6.283) * r, Math.sin(i / 10 * 6.283) * r);
    cg.restore();
    cg.drawImage(b, 0, 0);
    this.cutoutVersion++;
  }
}

/** 동작 인식 엔진의 GPU 텍스처(사람 영역)를 투명도 그림으로 그립니다. */
class MaskPainter {
  private gl: WebGL2RenderingContext; private prog: WebGLProgram; private vao: WebGLVertexArrayObject;
  constructor(private canvas: HTMLCanvasElement) {
    const gl = this.gl = canvas.getContext('webgl2')!, p = this.prog = gl.createProgram()!;
    const add = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); };
    add(gl.VERTEX_SHADER, `#version 300 es
      out vec2 uv; void main(){ vec2 q = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.); uv = vec2(q.x * .5 + .5, .5 - q.y * .5); gl_Position = vec4(q, 0., 1.); }`);
    add(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 uv; uniform sampler2D m; out vec4 o; void main(){ o = vec4(clamp((texture(m, uv).r - .35) / .35, 0., 1.)); }`);
    gl.linkProgram(p); this.vao = gl.createVertexArray()!;
  }
  paint(tex: WebGLTexture, w: number, h: number) {
    const gl = this.gl, keep = {
      prog: gl.getParameter(gl.CURRENT_PROGRAM), vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING), fb: gl.getParameter(gl.FRAMEBUFFER_BINDING),
      unit: gl.getParameter(gl.ACTIVE_TEXTURE), vp: gl.getParameter(gl.VIEWPORT) as Int32Array, blend: gl.isEnabled(gl.BLEND),
    };
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.activeTexture(gl.TEXTURE0); const old = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND);
    gl.useProgram(this.prog); gl.bindVertexArray(this.vao); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, old); gl.activeTexture(keep.unit); gl.useProgram(keep.prog); gl.bindVertexArray(keep.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, keep.fb); gl.viewport(keep.vp[0], keep.vp[1], keep.vp[2], keep.vp[3]); if (keep.blend) gl.enable(gl.BLEND);
  }
}
