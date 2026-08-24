// 插件系统核心类型：插件 = 一个独立功能模块，增删改互不影响。
// 插件通过 PluginContext 获得命令注册、事件订阅、机器人实例三大能力。

import type { QQBot } from "@tencent-connect/qqbot-nodejs";
import type { GroupMessageFull, GroupUserFull } from "../qqbot-ext/events.js";
import type { JsonStore } from "./storage.js";

/** 命令执行上下文。 */
export interface CommandContext {
  bot: QQBot;
  /** 触发命令的群消息（完整字段，对齐官方文档）。 */
  msg: GroupMessageFull;
  /** 除命令词外的参数，如「禁言 @xxx 10」→ ["10"]。 */
  args: string[];
  /** 被 @ 的第一个成员（官方 mentions 解析；未 @ 时为 undefined）。 */
  target?: GroupUserFull;
  /** 被动回复（自动携带 msg_id，5 分钟内有效，不受主动消息频控）。 */
  reply(text: string): Promise<unknown>;
}

/** 命令定义。 */
export interface CommandDef {
  /** 主命令名，如「禁言」。 */
  name: string;
  /** 别名，如 ["ban"]。 */
  aliases?: string[];
  /** 帮助文案（一行，自动出现在「帮助」命令里）。 */
  usage?: string;
  /** 仅群主/管理员可用（按 author.member_role 判定）。 */
  adminOnly?: boolean;
  /** 仅群主可用（比 adminOnly 更严格：设置后管理员也会被拒绝）。 */
  ownerOnly?: boolean;
  /**
   * 归属插件名（框架注入，插件无需手动填写）。
   * 无此字段的命令是框架内置命令（帮助/插件列表/启用插件等），不受插件开关约束。
   */
  plugin?: string;
  run(ctx: CommandContext): void | Promise<void>;
}

/** 插件开发上下文：setup 时注入。 */
export interface PluginContext {
  bot: QQBot;
  logger: Pick<Console, "log" | "info" | "warn" | "error">;
  /** 插件专属数据目录（自动创建：data/<插件名>/），放 SQLite 文件、缓存等。 */
  dataDir: string;
  /** 零依赖 JSON 存储（基于 dataDir）：配置、计数、小型状态。 */
  storage: JsonStore;
  /** 注册一个命令（重复注册会报错）。 */
  registerCommand(def: CommandDef): void;
  /** 订阅任意官方事件：SDK 未封装的事件（如 GROUP_MEMBER_ADD）走这里。 */
  onRawEvent(eventType: string, handler: (data: unknown) => void | Promise<void>): void;
  /** 本插件在该群是否已启用（插件开关，默认关闭，管理员用「启用插件」打开）。 */
  isEnabled(groupOpenid: string): boolean;
  /**
   * 订阅群消息（带插件开关检查）：只有本群启用该插件后才触发。
   * 相比直接 ctx.bot.on("message")，这是推荐写法——裸订阅不受开关约束。
   */
  onGroupMessage(
    handler: (
      msg: GroupMessageFull,
      reply: (text: string) => Promise<unknown>,
    ) => void | Promise<void>,
  ): void;
}

/** 插件：一个独立的功能模块。 */
export interface Plugin {
  /** 插件名（唯一，用于日志与排查）。 */
  name: string;
  version?: string;
  /** 展示名（可选），「插件列表」里显示为 name（displayName）。 */
  displayName?: string;
  /** 一句话描述（可选），「插件列表」里展示。 */
  description?: string;
  setup(ctx: PluginContext): void | Promise<void>;
}
