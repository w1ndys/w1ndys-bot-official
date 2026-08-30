// w1ndys-bot-official 入口：装配框架 → 加载插件 → 启动。
//
// 基于官方 SDK @tencent-connect/qqbot-nodejs（npm 依赖，零改动）。
// 插件式设计：业务功能全部在 src/plugins/，框架在 src/core/，
// SDK 未封装的官方接口在 src/qqbot-ext/ 统一补充。
//
// 插件开关：插件默认关闭，管理员在群里「启用插件 <名字>」后才会生效。
// 框架统一拦截三处入口：命令路由、rawEvent、onGroupMessage，插件作者无感知。

import { join } from "node:path";
import { QQBot, messageFilter } from "@tencent-connect/qqbot-nodejs";
import { PluginHost } from "./core/plugin-host.js";
import { plugins } from "./plugins/index.js";

const appId = process.env.QQBOT_APP_ID;
const appSecret = process.env.QQBOT_APP_SECRET;
if (!appId || !appSecret) {
  console.error("请先设置环境变量 QQBOT_APP_ID 和 QQBOT_APP_SECRET");
  process.exit(1);
}

// Intent：1<<25 群聊+单聊事件；1<<24 群成员进出事件（独立位）
const GROUP_AND_C2C_EVENT = 1 << 25;
const GROUP_MEMBER_EVENT = 1 << 24;

const bot = new QQBot({
  appId,
  appSecret,
  logger: console,
  // 平台 2026-08-10 起统一接口域名；SDK 默认仍是旧域名，这里框架层覆盖（不改 SDK）
  baseUrl: "https://api.bot.qq.com",
  tokenBaseUrl: "https://api.bot.qq.com",
  // 只订阅自己需要的 intents：订阅无权限的事件会导致鉴权失败断开连接
  intents: GROUP_AND_C2C_EVENT | GROUP_MEMBER_EVENT,
});

// 防止自己的消息形成回环 + 短窗口去重
bot.use(messageFilter({ skipSelfEcho: true, dedup: { windowMs: 3000 } }));
bot.on("error", (err) => console.error("[qqbot] error:", err));

const dataRoot = process.env.DATA_DIR ?? join(process.cwd(), "data");
// 插件清单由宿主按顺序装配；入口不再负责上下文、控制命令和事件路由。
const host = new PluginHost({ bot, dataRoot, plugins, logger: console });
const loaded = await host.load();
console.log(`[framework] 已加载插件: ${loaded.join(", ")}`);

await bot.start();
console.log("[framework] started");
