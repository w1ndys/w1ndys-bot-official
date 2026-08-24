// w1ndys-bot-official 入口：装配框架 → 加载插件 → 启动。
//
// 基于官方 SDK @tencent-connect/qqbot-nodejs（npm 依赖，零改动）。
// 插件式设计：业务功能全部在 src/plugins/，框架在 src/core/，
// SDK 未封装的官方接口在 src/qqbot-ext/ 统一补充。
//
// 插件开关：插件默认关闭，管理员在群里「启用插件 <名字>」后才会生效。
// 框架统一拦截三处入口：命令路由、rawEvent、onGroupMessage，插件作者无感知。

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { QQBot, messageFilter } from "@tencent-connect/qqbot-nodejs";
import { CommandRegistry } from "./core/commands.js";
import { isGroupAdmin } from "./core/permissions.js";
import { PluginSwitch } from "./core/plugin-switch.js";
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
interface RawHandler {
  plugin: string;
  handler: (data: unknown) => void | Promise<void>;
}
const rawHandlers = new Map<string, RawHandler[]>();
const dataRoot = process.env.DATA_DIR ?? join(process.cwd(), "data");
const pluginSwitch = new PluginSwitch(dataRoot, plugins.map((p) => p.name));

// ---- 内置控制面命令：不受插件开关约束 ----

// 「帮助」：只汇总本群已启用插件的命令
registry.register({
  name: "帮助",
  aliases: ["help"],
  usage: "查看命令列表",
  run: async (c) => {
    const enabled = pluginSwitch.enabledPluginsFor(c.msg.group_openid);
    const body = registry.help(c.msg.author.member_role, enabled);
    await c.reply(`可用命令：\n${body}\n——\n发送「插件列表」查看插件开关状态`);
  },
});

// 「插件列表」：所有人可见；开关调整仅群主可用
registry.register({
  name: "插件列表",
  aliases: ["plugins"],
  usage: "查看本群插件启用状态",
  run: async (c) => {
    const lines = plugins.map((p) => {
      const on = pluginSwitch.isEnabled(p.name, c.msg.group_openid);
      const label = p.displayName ? `${p.name}（${p.displayName}）` : p.name;
      const desc = p.description ? ` —— ${p.description}` : "";
      return `${on ? "[已启用]" : "[未启用]"} ${label}${desc}`;
    });
    await c.reply(`插件状态（本群）：\n${lines.join("\n")}\n群主可用「启用插件 <名字>」开启`);
  },
});

// 「启用插件」/「禁用插件」：仅群主可用（ownerOnly 校验由框架统一完成）
for (const op of ["enable", "disable"] as const) {
  const verb = op === "enable" ? "启用" : "禁用";
  registry.register({
    name: `${verb}插件`,
    usage: `<插件名> [更多插件名] —— 在本群${verb}插件`,
    ownerOnly: true,
    run: async (c) => {
      if (c.args.length === 0) {
        await c.reply(`用法：${verb}插件 <插件名>，可一次多个（空格分隔）。名字见「插件列表」`);
        return;
      }
      const known = new Map(plugins.map((p) => [p.name, p]));
      const done: string[] = [];
      const skipped: string[] = [];
      for (const raw of c.args) {
        const name = raw.toLowerCase();
        const p = known.get(name);
        if (!p) {
          skipped.push(`${name}（不存在）`);
          continue;
        }
        const on = pluginSwitch.isEnabled(p.name, c.msg.group_openid);
        if (op === "enable" ? on : !on) {
          skipped.push(`${p.name}（${on ? "已启用" : "未启用"}）`);
          continue;
        }
        if (op === "enable") {
          pluginSwitch.enable(p.name, c.msg.group_openid);
        } else {
          pluginSwitch.disable(p.name, c.msg.group_openid);
        }
        done.push(p.name);
      }
      const parts: string[] = [];
      if (done.length > 0) {
        parts.push(`已${verb}：${done.join("、")}`);
      }
      if (skipped.length > 0) {
        parts.push(`跳过：${skipped.join("、")}`);
      }
      await c.reply(parts.join("\n") || "未做任何变更");
    },
  });
}

// ---- 加载插件：每个插件获得独立数据目录 + JSON 存储 + 开关感知的上下文 ----
const loaded: string[] = [];
for (const plugin of plugins) {
  const dataDir = join(dataRoot, plugin.name);
  mkdirSync(dataDir, { recursive: true });
  const ctx: PluginContext = {
    bot,
    logger: console,
    dataDir,
    storage: new JsonStore(dataDir),
    // 注册时自动打上插件归属，供开关拦截与「帮助」过滤使用
    registerCommand: (def) => registry.register({ ...def, plugin: def.plugin ?? plugin.name }),
    onRawEvent: (type, handler) => {
      const list = rawHandlers.get(type) ?? [];
      list.push({ plugin: plugin.name, handler });
      rawHandlers.set(type, list);
    },
    isEnabled: (groupOpenid) => pluginSwitch.isEnabled(plugin.name, groupOpenid),
    onGroupMessage: (handler) => {
      // 闭包捕获本次循环的 plugin.name（const 每轮独立绑定），消息到达时仍是本插件
      bot.on("message", async (_mctx, msg) => {
        if (msg.kind !== "group") {
          return;
        }
        const full = msg.raw as GroupMessageFull;
        if (!pluginSwitch.isEnabled(plugin.name, full.group_openid)) {
          return;
        }
        try {
          await handler(full, (text) => bot.sendText(msg.replyTarget, text));
        } catch (err) {
          console.error(`[onGroupMessage/${plugin.name}]`, err);
        }
      });
    },
  };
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
    return; // 非命令消息：插件可自行用 ctx.onGroupMessage 订阅（见 echo.ts）
  }
  // 插件开关：未启用的插件在本群静默忽略（不回复、不消耗被动回复额度）
  if (resolved.def.plugin && !pluginSwitch.isEnabled(resolved.def.plugin, full.group_openid)) {
    return;
  }
  const role = full.author.member_role ?? "member";
  const denied = resolved.def.ownerOnly
    ? role !== "owner"
    : resolved.def.adminOnly && !isGroupAdmin(role);
  if (denied) {
    await bot.sendText(
      msg.replyTarget,
      resolved.def.ownerOnly ? "只有群主可以使用该命令" : "只有群主/管理员可以使用该命令",
    );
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
  const groupOpenid = extractGroupOpenid(rctx.data);
  for (const { plugin, handler } of handlers) {
    // 事件带群维度时受插件开关约束；无 group_openid 的事件（如单聊）不检查
    if (plugin && groupOpenid && !pluginSwitch.isEnabled(plugin, groupOpenid)) {
      continue;
    }
    try {
      await handler(rctx.data);
    } catch (err) {
      console.error(`[rawEvent/${rctx.eventType}]`, err);
    }
  }
});

await bot.start();
console.log("[framework] started");

/** 从事件 data 中提取 group_openid（若存在）。 */
function extractGroupOpenid(data: unknown): string | null {
  if (data && typeof data === "object" && "group_openid" in data) {
    const value = (data as Record<string, unknown>).group_openid;
    if (typeof value === "string") {
      return value;
    }
  }
  return null;
}
