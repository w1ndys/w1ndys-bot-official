// 数据库连接与迁移。
// 使用 Node 内置的 node:sqlite（Node >= 22.5，零原生依赖，开箱即用）。
// 数据文件位于插件专属目录：data/points/points.db。

import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

const SCHEMA_VERSION = 1;

/** 打开（不存在则创建）数据库并执行迁移。 */
export function openDb(dataDir: string): DatabaseSync {
  const db = new DatabaseSync(join(dataDir, "points.db"));
  db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  return db;
}

/** 版本化迁移：新增字段/表时 +1 版本号，追加一个 if 分支即可。 */
function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const version = Number(
    (db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as
      | { value: string }
      | undefined)?.value ?? 0,
  );

  if (version < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS points (
        group_openid   TEXT NOT NULL,
        user_openid    TEXT NOT NULL,
        username       TEXT NOT NULL DEFAULT '',
        points         INTEGER NOT NULL DEFAULT 0,
        last_signin_at TEXT,
        PRIMARY KEY (group_openid, user_openid)
      );
      CREATE INDEX IF NOT EXISTS idx_points_rank ON points (group_openid, points DESC);
    `);
    db.prepare(
      "INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run(String(SCHEMA_VERSION));
  }
  // 未来迁移示例：
  // if (version < 2) { db.exec("ALTER TABLE points ADD COLUMN xxx ..."); }
}
