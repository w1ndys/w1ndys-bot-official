// 数据访问层（Repository）：所有 SQL 都收口在这里，业务层不碰 SQL。

import type { DatabaseSync } from "node:sqlite";
import type { PointRecord } from "./types.js";

export class PointRepository {
  constructor(private readonly db: DatabaseSync) {}

  /** 查询某群某成员的积分记录。 */
  get(groupOpenid: string, userOpenid: string): PointRecord | undefined {
    return this.db
      .prepare("SELECT * FROM points WHERE group_openid = ? AND user_openid = ?")
      .get(groupOpenid, userOpenid) as unknown as PointRecord | undefined;
  }

  /** 写入记录（存在则更新）。 */
  upsert(rec: PointRecord): void {
    this.db
      .prepare(
        `INSERT INTO points (group_openid, user_openid, username, points, last_signin_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(group_openid, user_openid) DO UPDATE SET
           username       = excluded.username,
           points         = excluded.points,
           last_signin_at = excluded.last_signin_at`,
      )
      .run(
        rec.group_openid,
        rec.user_openid,
        rec.username,
        rec.points,
        rec.last_signin_at,
      );
  }

  /** 群内积分排行榜（前 n 名）。 */
  topN(groupOpenid: string, n: number): PointRecord[] {
    return this.db
      .prepare(
        "SELECT * FROM points WHERE group_openid = ? ORDER BY points DESC LIMIT ?",
      )
      .all(groupOpenid, n) as unknown as PointRecord[];
  }
}
