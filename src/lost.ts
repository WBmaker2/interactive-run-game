/** 놀이 중에 카메라 선이 빠지거나 다른 앱이 카메라를 가져가거나 카메라 화면이 얼어붙으면, 놀이를 세우고 그 자리에서 다시 연결하게 합니다. */
export interface LostOptions {
  /** 켜 둔 카메라의 연결이 끊어졌는지 */ ended(): boolean;
  /** 연결은 살아 있는데 화면만 멈췄는지 */ stuck(): boolean;
  /** 끊긴 순간에 할 일(놀이 멈추기, 카메라 끄기) */ lost(): void;
  /** 카메라 다시 열기 */ open(): Promise<unknown>;
  /** 처음 화면으로 */ quit(): void;
  /** 안내 판의 모양(CSS 이름) */ look: string;
}
export class LostCam {
  private el: HTMLElement | null = null;
  constructor(private o: LostOptions) {}
  /** 매 화면마다 부릅니다. watching 은 카메라를 쓰는 화면인지. 안내가 떠 있으면 true 이고, 그동안 놀이는 멈춰 있어야 합니다. */
  check(watching: boolean): boolean { if (!this.el && watching) { if (this.o.ended()) this.show('카메라 연결이 끊어졌어요'); else if (this.o.stuck()) this.show('카메라 화면이 멈췄어요'); } return !!this.el; }
  private show(title: string) {
    this.o.lost(); const el = this.el = document.createElement('div'); el.id = 'lost'; el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-labelledby', 'lost-title');
    el.innerHTML = `<section class="${this.o.look}"><h2 id="lost-title">${title}</h2><p>웹캠의 선이 잘 꽂혀 있는지, 다른 앱이 카메라를 쓰고 있지 않은지 확인해 주세요.</p><p class="err" role="alert"></p><div class="row"><button class="btn main">다시 연결하기</button><button class="btn">처음으로</button></div></section>`;
    const [again, home] = el.querySelectorAll('button'), err = el.querySelector('.err')!; let busy = false;
    again.onclick = async () => {
      if (busy) return; busy = true; again.disabled = true; err.textContent = '';
      try { await this.o.open(); if (this.el === el) this.hide(); } catch { err.textContent = '아직 카메라를 켤 수 없어요. 연결을 확인하고 다시 눌러 주세요.'; } finally { busy = false; again.disabled = false; }
    };
    home.onclick = () => { this.hide(); this.o.quit(); };
    for (const s of ['#screen', '#tools']) document.querySelector(s)?.setAttribute('inert', ''); document.body.append(el); again.focus();
  }
  private hide() { this.el?.remove(); this.el = null; for (const s of ['#screen', '#tools']) document.querySelector(s)?.removeAttribute('inert'); }
}
