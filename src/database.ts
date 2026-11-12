import type { Snapshot } from './repository';

const key = (userId: string) => `medcare:account:${userId}:cache:v1`;
export function readCache(userId: string): Snapshot | null {
  try {
    const raw = globalThis.localStorage?.getItem(key(userId));
    return raw ? JSON.parse(raw) as Snapshot : null;
  } catch { return null; }
}
export function writeCache(userId: string, snapshot: Snapshot) {
  globalThis.localStorage?.setItem(key(userId), JSON.stringify(snapshot));
}
export function clearCache(userId: string) {
  globalThis.localStorage?.removeItem(key(userId));
}
