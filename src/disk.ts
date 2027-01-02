/** 이 브라우저에 저장하기(localStorage). 브라우저가 사이트 데이터 저장을 막아 두었으면 창을 닫을 때까지만 기억합니다. 그래도 게임은 됩니다. */
const memory = new Map<string, string>();
const real = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } }; // 막혀 있으면 읽으려는 것만으로도 오류가 납니다.

export const disk = {
  getItem(k: string): string | null { const m = memory.get(k); if (m !== undefined) return m; try { return real()?.getItem(k) ?? null; } catch { return null; } },
  /** 창을 닫아도 남게 저장했으면 true */
  setItem(k: string, v: string): boolean { try { const s = real(); if (s) { s.setItem(k, v); memory.delete(k); return true; } } catch { /* 막혔거나 가득 찼음 */ } memory.set(k, v); return false; },
  removeItem(k: string) { memory.delete(k); try { real()?.removeItem(k); } catch { /* 막힘 */ } },
};
