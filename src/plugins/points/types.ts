// 积分记录：与数据库表结构一一对应。

export interface PointRecord {
  group_openid: string;
  user_openid: string;
  username: string;
  points: number;
  last_signin_at: string | null;
}
