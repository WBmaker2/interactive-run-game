/** 영어 낱말 읽어 주기. 글자를 서버로 보내는 음성(localService 가 아닌 것)은 쓰지 않고, 이 컴퓨터에 들어 있는 음성만 씁니다. */
import type { Question } from './quiz';
type Voice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'default'>;
const GOOD = ['Samantha', 'Ava', 'Allison', 'Susan', 'Zoe', 'Alex', 'Microsoft Zira', 'Microsoft Jenny', 'Microsoft Aria', 'Microsoft David', 'Karen', 'Daniel', 'Moira'];
/** 맥에 들어 있는 장난스러운 음성들. 발음을 배우기에 알맞지 않아 뺍니다. */
const ODD = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Deranged|Fred|Good News|Hysterical|Jester|Junior|Kathy|Organ|Pipe Organ|Princess|Ralph|Superstar|Trinoids|Whisper|Wobble|Zarvox)/;
export function pickVoice<V extends Voice>(all: V[]): V | null {
  const list = all.filter((v) => v.localService && /^en([-_]|$)/i.test(v.lang) && !ODD.test(v.name)), rank = (v: V) => { const g = GOOD.findIndex((n) => v.name.startsWith(n)); return (g < 0 ? 50 : g) + (/^en[-_]US/i.test(v.lang) ? 0 : 100); };
  return list.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
/** 읽어 줄 만한 영어인지. 한글이나 숫자가 섞이면 읽지 않습니다. */
export const english = (s: string) => /^[A-Za-z][A-Za-z '’.,!?-]*[A-Za-z.!?]$/.test(s.trim());
/** 문제가 나올 때 읽을 말: 화면에 이미 영어로 적힌 문제만. 답은 정답을 알려 주게 되므로 여기서 읽지 않습니다. */
export const before = (q: Question) => (english(q.q) ? q.q : null);
/** 문을 지난 뒤 읽을 말: 정답이 영어일 때 */
export const after = (q: Question) => { const a = q.answer < 0 ? q.left : q.right; return english(a) ? a : null; };

const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis;
let voice: SpeechSynthesisVoice | null = null, on = typeof localStorage === 'undefined' || localStorage.getItem('say') !== '0';
const load = () => { voice = synth ? pickVoice(synth.getVoices()) : null; };
load(); synth?.addEventListener?.('voiceschanged', load);
/** 쓸 수 있는 영어 음성이 이 컴퓨터에 있는지 */
export const ready = () => { if (!voice) load(); return !!voice; };
export const enabled = () => on && ready();
export function setEnabled(v: boolean) { on = v; localStorage.setItem('say', v ? '1' : '0'); if (!v) hush(); }
/** busy: 읽는 동안 배경음악을 줄이는 데 씁니다. */
export function say(text: string, busy: (b: boolean) => void = () => {}) {
  if (!synth || !ready()) return;
  const u = new SpeechSynthesisUtterance(text); u.voice = voice; u.lang = voice!.lang; u.rate = 0.85;
  u.onstart = () => busy(true); u.onend = u.onerror = () => busy(false); synth.speak(u);
}
export const hush = () => synth?.cancel();
