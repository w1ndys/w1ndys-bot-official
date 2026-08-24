// 示例插件：回显每条群消息。
// 演示「订阅群消息」的推荐写法：ctx.onGroupMessage —— 自动受插件开关约束，
// 只有本群启用该插件后才会触发（裸 ctx.bot.on("message") 订阅不受开关约束）。
// 默认未启用，在 src/plugins/index.ts 取消注释即可加载。

import type { Plugin } from "../core/plugin.js";

export const echoPlugin: Plugin = {
  name: "echo",
  version: "0.1.0",
  displayName: "回显",
  description: "回显每条群消息（示例插件）",
  setup(ctx) {
    ctx.onGroupMessage(async (msg, reply) => {
      await reply(`收到（${msg.author.username ?? "?"}）：${msg.content}`);
    });
  },
};
