// 新人欢迎插件：监听 GROUP_MEMBER_ADD 事件。
// 演示「订阅 SDK 未封装事件」的插件写法：onRawEvent。

import type { Plugin } from "../core/plugin.js";
import type { GroupMemberEvent } from "../qqbot-ext/events.js";

export const welcomePlugin: Plugin = {
  name: "welcome",
  version: "0.1.0",
  displayName: "新人欢迎",
  description: "新成员入群时发送欢迎语",
  setup(ctx) {
    ctx.onRawEvent("GROUP_MEMBER_ADD", async (data) => {
      const d = data as GroupMemberEvent;
      try {
        // 主动消息：需群内开启「机器人主动在群聊内发言」，且受主动消息频控
        // （未认证 30 条/分钟、单群 20 条/分钟、1000 条/群/天）。
        await ctx.bot.sendText(
          { scope: "group", targetId: d.group_openid },
          "欢迎新同学入群～",
        );
      } catch (err) {
        ctx.logger.error("[welcome] 发送失败:", err);
      }
    });
  },
};
