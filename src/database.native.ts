import * as SQLite from 'expo-sqlite';
import type { Snapshot } from './repository';

let database: SQLite.SQLiteDatabase | undefined;
function db() {
  if (!database) {
    // Separa o cache autenticado dos dados locais de versões anteriores.
    database = SQLite.openDatabaseSync('medcare-account-cache.db');
    database.execSync(
      'CREATE TABLE IF NOT EXISTS account_cache(user_id TEXT PRIMARY KEY, payload TEXT NOT NULL)',
    );
  }
  return database;
}
export function readCache(userId: string): Snapshot | null {
  try {
    const row = db().getFirstSync<{ payload: string }>(
      'SELECT payload FROM account_cache WHERE user_id=?',
      userId,
    );
    const value = row ? (JSON.parse(row.payload) as Snapshot) : null;
    return value && Array.isArray(value.medications) && Array.isArray(value.logs) ? value : null;
  } catch {
    return null;
  }
}
export function writeCache(userId: string, snapshot: Snapshot) {
  db().runSync(
    'INSERT INTO account_cache(user_id,payload) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET payload=excluded.payload',
    userId,
    JSON.stringify(snapshot),
  );
}
export function clearCache(userId: string) {
  db().runSync('DELETE FROM account_cache WHERE user_id=?', userId);
}
