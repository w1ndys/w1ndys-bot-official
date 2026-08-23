// 命令层：只做参数解析与消息回复，业务逻辑全部委托给 Service。

import type { PluginContext } from "../../core/plugin.js";
import type { PointsService } from "./service.js";

export function registerCommands(ctx: PluginContext, service: PointsService): void {
  ctx.registerCommand({
    name: "签到",
    aliases: ["sign"],
    usage: "每日签到得随机积分",
    async run(c) {
      const result = service.signIn(
        c.msg.group_openid,
        c.msg.author.member_openid ?? "",
        c.msg.author.username ?? "?",
      );
      if ("error" in result) {
        await c.reply(result.error);
        return;
      }
      await c.reply(`签到成功！+${result.points} 积分`);
    },
  });

  ctx.registerCommand({
    name: "积分",
    aliases: ["查积分", "points"],
    usage: "查看自己的积分",
    async run(c) {
      const points = service.getPoints(
        c.msg.group_openid,
        c.msg.author.member_openid ?? "",
      );
      await c.reply(points > 0 ? `你当前有 ${points} 积分` : "还没有积分，先「签到」吧～");
    },
  });

  ctx.registerCommand({
    name: "积分排行",
    aliases: ["top"],
    usage: "本群积分排行榜",
    async run(c) {
      const top = service.topN(c.msg.group_openid, 10);
      if (top.length === 0) {
        await c.reply("本群还没有人签到过～");
        return;
      }
      const lines = top
        .map((r, i) => `${i + 1}. ${r.username}: ${r.points} 分`)
        .join("\n");
      await c.reply(`积分排行：\n${lines}`);
    },
  });
}
