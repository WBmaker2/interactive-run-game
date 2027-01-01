import { expect, it } from 'vitest';
import { after, before, english, pickVoice } from '../src/say';
const v = (name: string, lang: string, localService = true) => ({ name, lang, localService, default: false });
it('글자를 서버로 보내는 음성과 장난 음성은 고르지 않는다', () => {
  expect(pickVoice([v('Google US English', 'en-US', false), v('Yuna', 'ko-KR')])).toBeNull();
  expect(pickVoice([v('Albert', 'en-US'), v('Daniel', 'en-GB'), v('Reed', 'en-US'), v('Samantha', 'en-US')])?.name).toBe('Samantha');
  expect(pickVoice([v('Bells', 'en-US'), v('Daniel', 'en_GB')])?.name).toBe('Daniel');
});
it('정답이 영어면 문을 지나기 전에는 읽지 않는다', () => {
  const ko = { q: '개', ask: '', left: 'cat', right: 'dog', answer: 1 as const }, en = { q: 'dog', ask: '', left: '개', right: '소', answer: -1 as const };
  expect(before(ko)).toBeNull(); expect(after(ko)).toBe('dog'); expect(before(en)).toBe('dog'); expect(after(en)).toBeNull();
  expect(english('7 × 8')).toBe(false); expect(english('ice cream')).toBe(true); expect(english('A')).toBe(false); expect(english('big 반대말')).toBe(false);
});
