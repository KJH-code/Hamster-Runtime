/** 효과음. 파일 없이 Web Audio 로 합성한다. 같은 소리도 부를 때마다 높낮이가 ±4% 다르다 */
export type Sfx =
  | 'pick' | 'move' | 'rotate' | 'thud' | 'joint' | 'step' | 'sensor' | 'gear' | 'tramp' | 'cannon' | 'warp' | 'pop' | 'shoo'
  | 'seed' | 'home' | 'clear' | 'card' | 'no' | 'rewind' | 'undo' | 'place' | 'hint' | 'stop';

/** 씨앗 도-미-솔 */
const SEED_NOTES = [523.25, 659.25, 783.99];
const HOME_NOTES = [392, 440, 493.88, 587.33, 659.25, 783.99];
/** 같은 소리가 겹쳐 시끄러워지지 않게 하는 최소 간격 (초) */
const MIN_GAP: Partial<Record<Sfx, number>> = { step: 0.055, move: 0.03, joint: 0.04 };

export class Sound {
  private ac: AudioContext | null = null;
  private out: GainNode | null = null;
  private hiss: AudioBuffer | null = null;
  private readonly last = new Map<Sfx, number>();
  private on: boolean;

  constructor(on: boolean) {
    this.on = on;
  }
  /** 첫 입력에서 부른다 (브라우저는 그 전에는 소리를 막는다) */
  wake(): void {
    if (!this.on) return;
    if (!this.ac) {
      try {
        this.ac = new AudioContext();
        this.out = this.ac.createGain();
        this.out.gain.value = 0.32;
        const soft = this.ac.createDynamicsCompressor();
        this.out.connect(soft).connect(this.ac.destination);
        const n = Math.floor(this.ac.sampleRate * 0.4);
        this.hiss = this.ac.createBuffer(1, n, this.ac.sampleRate);
        const d = this.hiss.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      } catch {
        this.ac = null;
        return;
      }
    }
    if (this.ac.state === 'suspended') void this.ac.resume().catch(() => undefined);
  }
  setOn(on: boolean): void {
    this.on = on;
    if (on) this.wake();
    else void this.ac?.suspend().catch(() => undefined);
  }
  pause(hidden: boolean): void {
    if (!this.ac) return;
    void (hidden ? this.ac.suspend() : this.on ? this.ac.resume() : Promise.resolve()).catch(() => undefined);
  }
  destroy(): void {
    void this.ac?.close().catch(() => undefined);
    this.ac = null;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const a = this.ac!;
    const t = a.currentTime + delay;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out!);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  private noise(freq: number, q: number, dur: number, vol: number, delay = 0, to = freq): void {
    const a = this.ac!;
    const t = a.currentTime + delay;
    const s = a.createBufferSource();
    s.buffer = this.hiss;
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out!);
    s.start(t, Math.random() * 0.1);
    s.stop(t + dur + 0.02);
  }
  /** 두드린 나무: 짧은 울림 두 개 + 부딪히는 잡음 */
  private wood(f: number, vol: number, delay = 0): void {
    this.tone('sine', f, f * 0.72, 0.11, vol, delay);
    this.tone('triangle', f * 2.7, f * 2.2, 0.045, vol * 0.4, delay);
    this.noise(f * 5, 1.2, 0.035, vol * 0.7, delay);
  }

  /** n = 몇 번째인가 (씨앗·집·이음매의 음 높이, 달리는 칸 수) */
  play(name: Sfx, n = 0): void {
    if (!this.on || !this.ac || this.ac.state !== 'running') return;
    const now = this.ac.currentTime;
    if (now - (this.last.get(name) ?? -1) < (MIN_GAP[name] ?? 0.012)) return;
    this.last.set(name, now);
    const v = 0.96 + Math.random() * 0.08;
    switch (name) {
      case 'pick':
        this.wood(420 * v, 0.28);
        return this.tone('sine', 520 * v, 760 * v, 0.07, 0.1);
      case 'move':
        return this.wood(620 * v, 0.1);
      case 'rotate':
        this.noise(1500 * v, 1.5, 0.07, 0.16, 0, 2600 * v);
        return this.wood(540 * v, 0.12, 0.05);
      case 'thud':
        this.tone('sine', 150 * v, 58, 0.17, 0.85);
        this.wood(235 * v, 0.6);
        return this.noise(380 * v, 0.7, 0.09, 0.45);
      case 'place':
        this.wood(360 * v, 0.42);
        return this.tone('triangle', 900 * v, 900 * v, 0.06, 0.12, 0.03);
      case 'joint': {
        const f = 1180 * v * 1.12 ** Math.min(n, 6);
        this.tone('sine', f, f, 0.2, 0.17);
        return this.tone('sine', f * 2.76, f * 2.76, 0.09, 0.05);
      }
      case 'step': {
        // 유리관을 톡톡 달리는 소리. 달릴수록 조금 높아진다
        const f = (1500 + Math.min(n, 24) * 22) * v * (n % 2 ? 1.07 : 1);
        this.noise(f, 7, 0.035, 0.2);
        return this.tone('sine', f * 0.62, f * 0.6, 0.03, 0.035);
      }
      case 'sensor':
        this.noise(3200 * v, 2, 0.02, 0.4);
        return this.tone('square', 1150 * v, 1300 * v, 0.045, 0.06, 0.015);
      case 'gear':
        for (let k = 0; k < 4; k++) this.noise((2100 + (k % 2) * 500) * v, 4, 0.028, 0.32, k * 0.05);
        return;
      case 'tramp':
        this.tone('sine', 170 * v, 560 * v, 0.2, 0.42);
        return this.tone('triangle', 340 * v, 900 * v, 0.13, 0.1, 0.02);
      case 'cannon':
        this.tone('sine', 210 * v, 48, 0.24, 0.8);
        return this.noise(700 * v, 0.6, 0.2, 0.55, 0, 180);
      case 'warp':
        this.tone('sine', 880 * v, 260 * v, 0.13, 0.2);
        return this.tone('sine', 300 * v, 1040 * v, 0.15, 0.2, 0.11);
      case 'pop':
        this.tone('sine', 260 * v, 980 * v, 0.07, 0.42);
        return this.noise(900 * v, 1, 0.05, 0.4);
      case 'shoo':
        this.tone('sawtooth', 560 * v, 900 * v, 0.1, 0.07);
        return this.tone('sawtooth', 900 * v, 380 * v, 0.2, 0.07, 0.1);
      case 'seed': {
        const f = SEED_NOTES[Math.min(n, 2)]!;
        this.tone('triangle', f, f, 0.3, 0.34);
        this.tone('sine', f * 2, f * 2, 0.22, 0.13);
        return this.noise(2600 * v, 2, 0.03, 0.25);
      }
      case 'home': {
        const f = HOME_NOTES[Math.min(n, HOME_NOTES.length - 1)]!;
        this.wood(300 * v, 0.42);
        this.tone('triangle', f, f, 0.16, 0.24, 0.05);
        return this.tone('triangle', f * 1.5, f * 1.5, 0.24, 0.2, 0.13);
      }
      case 'clear':
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, k) => {
          this.tone('triangle', f, f, k === 4 ? 0.6 : 0.24, 0.26, k * 0.085);
          this.tone('sine', f / 2, f / 2, 0.24, 0.16, k * 0.085);
        });
        return;
      case 'card':
        return this.wood(330 * v, 0.35);
      case 'no':
        this.wood(170 * v, 0.4);
        return this.wood(140 * v, 0.34, 0.09);
      case 'stop':
        return this.tone('sine', 420 * v, 300 * v, 0.14, 0.13);
      case 'rewind':
        return this.noise(2400 * v, 1.2, 0.24, 0.2, 0, 620 * v);
      case 'undo':
        this.wood(300 * v, 0.24);
        return this.wood(240 * v, 0.2, 0.05);
      case 'hint':
        this.tone('sine', 880 * v, 880 * v, 0.14, 0.14);
        return this.tone('sine', 1174 * v, 1174 * v, 0.22, 0.14, 0.09);
    }
  }
}
