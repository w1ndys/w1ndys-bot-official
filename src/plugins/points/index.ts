// 积分插件（复杂插件示例）：目录式结构 + SQLite 持久化。
//
// 模块职责：
//   index.ts      装配入口：开库 → 建 Repository → 建 Service → 注册命令
//   commands.ts   命令层：解析参数、回复消息
//   service.ts    业务层：签到冷却、积分规则
//   repository.ts 数据访问层：所有 SQL 收口在这里
//   db.ts         连接与版本化迁移
//   types.ts      数据结构
//
// 数据库文件：data/points/points.db（插件专属数据目录 ctx.dataDir）。

import type { Plugin } from "../../core/plugin.js";
import { openDb } from "./db.js";
import { PointRepository } from "./repository.js";
import { PointsService } from "./service.js";
import { registerCommands } from "./commands.js";

export const pointsPlugin: Plugin = {
  name: "points",
  version: "0.1.0",
  displayName: "积分",
  description: "签到、查积分、本群排行",
  setup(ctx) {
    const db = openDb(ctx.dataDir);
    const repo = new PointRepository(db);
    const service = new PointsService(repo);
    registerCommands(ctx, service);
    process.once("exit", () => db.close());
    ctx.logger.info("[points] 数据库就绪:", `${ctx.dataDir}/points.db`);
  },
};
