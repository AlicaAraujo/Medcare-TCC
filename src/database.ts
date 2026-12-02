import type { Snapshot } from './repository';

// O cache pertence à conta, mesmo quando várias pessoas usam o mesmo navegador.
const key = (userId: string) => `medcare:account:${userId}:cache:v1`;
export function readCache(userId: string): Snapshot | null {
  try {
    const raw = globalThis.localStorage?.getItem(key(userId));
    const value = raw ? (JSON.parse(raw) as Snapshot) : null;
    return value && Array.isArray(value.medications) && Array.isArray(value.logs) ? value : null;
  } catch {
    return null;
  }
}
export function writeCache(userId: string, snapshot: Snapshot) {
  globalThis.localStorage?.setItem(key(userId), JSON.stringify(snapshot));
}
export function clearCache(userId: string) {
  globalThis.localStorage?.removeItem(key(userId));
}
