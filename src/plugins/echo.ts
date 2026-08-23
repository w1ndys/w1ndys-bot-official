// 示例插件：回显每条群消息。
// 演示「直接订阅消息事件」的插件写法：bot.on("message")。
// 默认未启用，在 src/plugins/index.ts 取消注释即可开启。

import type { Plugin } from "../core/plugin.js";

export const echoPlugin: Plugin = {
  name: "echo",
  version: "0.1.0",
  setup(ctx) {
    ctx.bot.on("message", async (_mctx, msg) => {
      if (msg.kind !== "group") {
        return;
      }
      await ctx.bot.sendText(msg.replyTarget, `收到（${msg.senderName ?? "?"}）：${msg.content}`);
    });
  },
};
