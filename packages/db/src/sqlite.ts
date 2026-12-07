/**
 * node:sqlite 的加载外壳。
 * 直接 `import { DatabaseSync } from 'node:sqlite'` 在 Vite/vitest 的模块解析里会被
 * 改写成裸包名 `sqlite` 而解析失败，所以这里用运行时 require 拿到内置模块。
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

interface SqliteStatement {
  run: (...params: unknown[]) => unknown;
  get: (...params: unknown[]) => unknown;
  all: (...params: unknown[]) => unknown[];
}
export interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

type DatabaseSyncCtor = new (path: string) => SqliteDatabase;

const sqlite = require('node:sqlite') as { DatabaseSync: DatabaseSyncCtor };

export const DatabaseSync: DatabaseSyncCtor = sqlite.DatabaseSync;
