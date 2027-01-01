/** 사용자의 관절 방향을 그대로 따라 하는 3D 캐릭터. 뒤에서 보므로 내 오른팔 = 캐릭터 오른팔(화면 오른쪽)입니다. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Pt } from './motion';
import type { Kit } from './world';

const UP_ARM = 0.27, THIGH = 0.42, SHIN = 0.42, TORSO = 0.5;
const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
type Bone = 'uaR' | 'faR' | 'uaL' | 'faL' | 'thR' | 'shR' | 'thL' | 'shL' | 'torso' | 'head';
const LINKS: Record<string, [number, number]> = { uaR: [12, 14], faR: [14, 16], uaL: [11, 13], faL: [13, 15], thR: [24, 26], shR: [26, 28], thL: [23, 25], shL: [25, 27] };
const PARTS: Record<Bone, string> = { uaR: 'av_upperarm', uaL: 'av_upperarm', faR: 'av_forearm', faL: 'av_forearm', thR: 'av_thigh', thL: 'av_thigh', shR: 'av_shin', shL: 'av_shin', torso: 'av_torso', head: 'av_head' };

export interface AvatarInput { /** 의자에 앉아서 하면 날아다니는 의자를 탑니다 */ chair?: boolean; world: Pt[] | null; run: number; airborne: boolean; duck: boolean; jumpY: number; dt: number; punch: number; punchSide: 'R' | 'L'; running: boolean; cadence: number; stepAt: number; stepSide: 'R' | 'L' }

/** 의자에 탔을 때의 골반 높이 */
const SEAT = 0.74;
/** 의자에 앉아서 하는 사람이 타는 날아다니는 의자. 원점은 골반 */
function flyingChair() {
  const g = new THREE.Group(), add = (geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, glow = 0) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.5, emissive: color, emissiveIntensity: glow })); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new RoundedBoxGeometry(0.62, 0.14, 0.6, 3, 0.06), 0xffd23f, 0, -0.16, -0.08); add(new RoundedBoxGeometry(0.58, 0.5, 0.1, 3, 0.05), 0x2f6bff, 0, 0.12, 0.27); // 방석, 등받이
  add(new RoundedBoxGeometry(0.5, 0.06, 0.3, 3, 0.03), 0x1c2250, 0, -0.58, -0.5); // 발판
  for (const k of [-1, 1]) { add(new THREE.CylinderGeometry(0.1, 0.15, 0.2, 20), 0x1c2250, k * 0.2, -0.32, 0.02); add(new THREE.CylinderGeometry(0.11, 0.02, 0.24, 20), 0x3ff0d8, k * 0.2, -0.53, 0.02, 0.9).castShadow = false; }
  return g;
}

export class Avatar {
  group = new THREE.Group();
  private seat = flyingChair();
  height = 0; // 골반 높이
  private dir = {} as Record<Bone, THREE.Vector3>;
  private mesh = {} as Record<Bone, THREE.Object3D>;
  private phase = 0; private real = 0; private crouch = 0; private lastStep = -1e9;

  /** paint: 재질 이름별 색(선수 구분용) */
  constructor(kit: Kit, paint: Record<string, number> = {}) {
    this.seat.visible = false; this.group.add(this.seat);
    for (const b of Object.keys(PARTS) as Bone[]) {
      const m = kit.clone(PARTS[b]);
      m.traverse((o) => {
        o.castShadow = true; const h = o as THREE.Mesh; if (!h.isMesh) return;
        const dye = (x: THREE.Material) => { if (paint[x.name] === undefined) return x; const c = x.clone() as THREE.MeshStandardMaterial; c.color.set(paint[x.name]); return c; };
        h.material = Array.isArray(h.material) ? h.material.map(dye) : dye(h.material);
      });
      this.mesh[b] = m; this.group.add(m);
      this.dir[b] = (b === 'torso' || b === 'head' ? UP : DOWN).clone();
    }
  }

  update(i: AvatarInput) {
    const { dt } = i, target = {} as Record<Bone, THREE.Vector3>, w = i.world;
    // 내 발걸음 빠르기로 다리를 젓고, 내가 든 발과 같은 발이 올라가도록 박자를 맞춥니다.
    const rate = i.cadence > 0.8 ? Math.min(5, Math.max(1.8, i.cadence)) * Math.PI : 9;
    this.phase += i.running ? dt * rate : 0;
    if (i.running && i.stepAt !== this.lastStep) {
      this.lastStep = i.stepAt; const want = i.stepSide === 'R' ? 0.9 : 0.9 + Math.PI;
      this.phase += Math.atan2(Math.sin(want - this.phase), Math.cos(want - this.phase)) * 0.45;
    }
    this.crouch += ((i.duck ? 1 : 0) - this.crouch) * (1 - Math.exp(-dt * 16));
    // 기본(자동) 자세: 가볍게 달리기, 앉기, 점프
    const amp = i.running && !i.airborne ? 0.85 + i.run * 0.35 : 0;
    for (const [s, k] of [['R', 1], ['L', -1]] as const) {
      const ph = Math.sin(this.phase + (k > 0 ? 0 : Math.PI)), c = this.crouch, air = i.airborne ? 0.7 : 0;
      const hip = Math.max(ph * 0.75 * amp, air) * (1 - c) + 1.45 * c, knee = (0.25 * amp + Math.max(0, -Math.cos(this.phase + (k > 0 ? 0 : Math.PI))) * 1.25 * amp + air * 1.6) * (1 - c) + 2.5 * c;
      target[`th${s}`] = new THREE.Vector3(k * 0.22 * c, -Math.cos(hip), -Math.sin(hip));
      target[`sh${s}`] = new THREE.Vector3(0, -Math.cos(hip - knee), -Math.sin(hip - knee));
      const sw = -ph * 0.7 * amp;
      target[`ua${s}`] = new THREE.Vector3(k * 0.22, -Math.cos(sw), -Math.sin(sw) - 0.4 * c);
      target[`fa${s}`] = new THREE.Vector3(-k * 0.1, -Math.cos(sw + 1.4 * Math.max(amp, c, 0.2)), -Math.sin(sw + 1.4 * Math.max(amp, c, 0.2)));
    }
    target.torso = new THREE.Vector3(0, 1, -0.10 - 0.45 * this.crouch); target.head = new THREE.Vector3(0, 1, -0.05);

    if (w) {
      const at = (n: number, z = 1) => new THREE.Vector3(-w[n].x, -w[n].y, w[n].z * z);
      const seen = (n: number) => (w[n].visibility ?? 1) > 0.45;
      const legsSeen = [25, 26, 27, 28].every(seen);
      // 정면 카메라로는 앞뒤 다리 움직임이 거의 안 보이므로, 달릴 때는 박자를 맞춘 달리기 동작을 쓰고 앉기·점프·대기 때 내 다리를 그대로 따릅니다.
      const want = !i.chair && legsSeen && (i.duck || i.airborne || !i.running) ? 1 : 0;
      this.real += (want - this.real) * (1 - Math.exp(-dt * 10));
      for (const b of Object.keys(LINKS) as Bone[]) {
        const [p, q] = LINKS[b], leg = b.startsWith('th') || b.startsWith('sh');
        if (!seen(q) && !leg) continue;
        const d = at(q, 0.9).sub(at(p, 0.9));
        if (d.lengthSq() < 1e-5) continue;
        d.normalize();
        if (leg) target[b].normalize().lerp(d, this.real); else target[b] = d;
      }
      if (seen(23) && seen(24)) target.torso = at(11, 0.5).add(at(12, 0.5)).sub(at(23, 0.5)).sub(at(24, 0.5)).normalize().add(new THREE.Vector3(0, 0, -0.06));
      const ears = at(7, 0.3).add(at(8, 0.3)).multiplyScalar(0.5), sh = at(11, 0.3).add(at(12, 0.3)).multiplyScalar(0.5);
      target.head = ears.sub(sh).normalize(); target.head.z = THREE.MathUtils.clamp(target.head.z, -0.25, 0.15);
    }
    if (i.chair) { // 다리는 의자에 앉은 모양으로 두고, 숙일 때는 머리를 감싸기만 해도 몸이 함께 숙여집니다.
      for (const [s, k] of [['R', 1], ['L', -1]] as const) { target[`th${s}`] = new THREE.Vector3(k * 0.14, -0.12, -1); target[`sh${s}`] = new THREE.Vector3(0, -1, -0.12); }
      target.torso.normalize().lerp(new THREE.Vector3(target.torso.x, 0.62, -0.78), this.crouch * 0.85); target.head.normalize().lerp(new THREE.Vector3(0, 0.6, -0.8), this.crouch * 0.6);
    }
    const sincePunch = performance.now() - i.punch;
    if (sincePunch < 220) { target[`ua${i.punchSide}`] = new THREE.Vector3(0, 0.05, -1); target[`fa${i.punchSide}`] = new THREE.Vector3(0, 0.02, -1); }

    const k = 1 - Math.exp(-dt * 24);
    for (const b of Object.keys(PARTS) as Bone[]) {
      const d = this.dir[b]; d.lerp(target[b].normalize(), k);
      if (d.lengthSq() < 0.02) d.copy(target[b]); d.normalize();
      this.mesh[b].quaternion.setFromUnitVectors(b === 'torso' || b === 'head' ? UP : DOWN, d);
    }
    // 두 발 중 낮은 발이 바닥에 닿도록 골반 높이를 정합니다. 앉으면 몸이 저절로 내려갑니다.
    const drop = (s: 'R' | 'L') => -(this.dir[`th${s}`].y * THIGH + this.dir[`sh${s}`].y * SHIN);
    const h = i.chair ? SEAT + Math.sin(performance.now() / 420) * 0.02 : Math.max(drop('R'), drop('L'), 0.28) + 0.04;
    this.height += (h - this.height) * (1 - Math.exp(-dt * 26));
    const root = new THREE.Vector3(0, this.height + i.jumpY, 0);
    this.seat.visible = !!i.chair; this.seat.position.copy(root);
    this.mesh.torso.position.copy(root);
    const tq = this.mesh.torso.quaternion;
    this.mesh.head.position.copy(new THREE.Vector3(0, 0.6, 0).applyQuaternion(tq).add(root));
    for (const [s, x] of [['R', 1], ['L', -1]] as const) {
      const sh = new THREE.Vector3(x * 0.32, TORSO, 0).applyQuaternion(tq).add(root);
      this.mesh[`ua${s}`].position.copy(sh);
      this.mesh[`fa${s}`].position.copy(sh).addScaledVector(this.dir[`ua${s}`], UP_ARM);
      const hp = new THREE.Vector3(x * 0.125, -0.01, 0).add(root);
      this.mesh[`th${s}`].position.copy(hp);
      this.mesh[`sh${s}`].position.copy(hp).addScaledVector(this.dir[`th${s}`], THIGH);
    }
  }
}
