// 业务逻辑层（Service）：冷却判定、积分规则等，不含 SQL、不碰消息回复。

import type { PointRepository } from "./repository.js";

export type SignInResult = { points: number } | { error: string };

const SIGNIN_COOLDOWN_MS = 24 * 3600 * 1000;

export class PointsService {
  constructor(private readonly repo: PointRepository) {}

  /** 签到：24 小时冷却，成功获得 1-10 随机积分。 */
  signIn(
    groupOpenid: string,
    userOpenid: string,
    username: string,
  ): SignInResult {
    const now = Date.now();
    const rec = this.repo.get(groupOpenid, userOpenid);

    if (rec?.last_signin_at) {
      const last = Date.parse(rec.last_signin_at);
      if (Number.isFinite(last) && now - last < SIGNIN_COOLDOWN_MS) {
        const hours = Math.ceil((SIGNIN_COOLDOWN_MS - (now - last)) / 3600 / 1000);
        return { error: `今天已经签到过啦，约 ${hours} 小时后再来～` };
      }
    }

    const gain = 1 + Math.floor(Math.random() * 10); // 1-10
    this.repo.upsert({
      group_openid: groupOpenid,
      user_openid: userOpenid,
      username: username,
      points: (rec?.points ?? 0) + gain,
      last_signin_at: new Date(now).toISOString(),
    });
    return { points: gain };
  }

  /** 查积分。 */
  getPoints(groupOpenid: string, userOpenid: string): number {
    return this.repo.get(groupOpenid, userOpenid)?.points ?? 0;
  }

  /** 排行榜。 */
  topN(groupOpenid: string, n: number) {
    return this.repo.topN(groupOpenid, n);
  }
}
