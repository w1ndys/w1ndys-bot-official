// w1ndys-bot-official 入口：装配框架 → 加载插件 → 启动。
//
// 基于官方 SDK @tencent-connect/qqbot-nodejs（npm 依赖，零改动）。
// 插件式设计：业务功能全部在 src/plugins/，框架在 src/core/，
// SDK 未封装的官方接口在 src/qqbot-ext/ 统一补充。

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { QQBot, messageFilter } from "@tencent-connect/qqbot-nodejs";
import { CommandRegistry } from "./core/commands.js";
import type { PluginContext } from "./core/plugin.js";
import { JsonStore } from "./core/storage.js";
import { plugins } from "./plugins/index.js";
import type { GroupMessageFull } from "./qqbot-ext/events.js";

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

// ---- 框架装配 ----
const registry = new CommandRegistry();
const rawHandlers = new Map<string, Array<(data: unknown) => void | Promise<void>>>();
const dataRoot = process.env.DATA_DIR ?? join(process.cwd(), "data");

const baseCtx = {
  bot,
  logger: console,
  registerCommand: (def: Parameters<PluginContext["registerCommand"]>[0]) =>
    registry.register(def),
  onRawEvent: (type: string, handler: (data: unknown) => void | Promise<void>) => {
    const list = rawHandlers.get(type) ?? [];
    list.push(handler);
    rawHandlers.set(type, list);
  },
};

// 内置「帮助」命令：自动汇总各插件注册的命令
registry.register({
  name: "帮助",
  aliases: ["help"],
  usage: "查看命令列表",
  run: async (c) => {
    const isAdmin = ["admin", "owner"].includes(c.msg.author.member_role ?? "");
    await c.reply(`可用命令：\n${registry.help(isAdmin)}`);
  },
});

// 加载插件：每个插件获得独立的数据目录 + JSON 存储，互不干扰
const loaded: string[] = [];
for (const plugin of plugins) {
  const dataDir = join(dataRoot, plugin.name);
  mkdirSync(dataDir, { recursive: true });
  const ctx: PluginContext = { ...baseCtx, dataDir, storage: new JsonStore(dataDir) };
  await plugin.setup(ctx);
  loaded.push(plugin.name);
}
console.log(`[framework] 已加载插件: ${loaded.join(", ")}`);

// ---- 群消息 → 命令路由 ----
bot.on("message", async (_mctx, msg) => {
  if (msg.kind !== "group") {
    return;
  }
  const full = msg.raw as GroupMessageFull;
  const resolved = registry.resolve(msg.content ?? "", msg.mentions ?? []);
  if (!resolved) {
    return; // 非命令消息：插件可自行用 bot.on("message") 订阅（见 echo.ts）
  }
  const role = full.author.member_role ?? "member";
  if (resolved.def.adminOnly && role !== "admin" && role !== "owner") {
    await bot.sendText(msg.replyTarget, "只有群主/管理员可以使用该命令");
    return;
  }
  try {
    await resolved.def.run({
      bot,
      msg: full,
      args: resolved.args,
      target: resolved.target,
      reply: (text) => bot.sendText(msg.replyTarget, text),
    });
  } catch (err) {
    console.error(`[command/${resolved.def.name}]`, err);
    await bot.sendText(msg.replyTarget, `命令执行失败：${(err as Error).message}`);
  }
});

// ---- 原始事件路由（SDK 未封装的事件） ----
bot.on("rawEvent", async (rctx) => {
  const handlers = rawHandlers.get(rctx.eventType);
  if (!handlers?.length) {
    return;
  }
  for (const handler of handlers) {
    try {
      await handler(rctx.data);
    } catch (err) {
      console.error(`[rawEvent/${rctx.eventType}]`, err);
    }
  }
});

await bot.start();
console.log("[framework] started");
