// 插件宿主：集中处理插件装配、命令路由和事件路由。
// 入口只负责创建 Bot 与宿主；插件仍通过显式清单加载，便于排查加载顺序。

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { QQBot } from "@tencent-connect/qqbot-nodejs";
import { CommandRegistry } from "./commands.js";
import { isGroupAdmin } from "./permissions.js";
import { PluginSwitch } from "./plugin-switch.js";
import type { Plugin, PluginContext } from "./plugin.js";
import { JsonStore } from "./storage.js";
import type { GroupMessageFull } from "../qqbot-ext/events.js";

interface RawHandler {
  plugin: string;
  handler: (data: unknown) => void | Promise<void>;
}

export interface PluginHostOptions {
  bot: QQBot;
  dataRoot: string;
  plugins: readonly Plugin[];
  logger?: Pick<Console, "log" | "info" | "warn" | "error">;
}

/**
 * 插件运行时：插件只声明 setup，宿主负责把它接入统一路由。
 * 一个宿主实例对应一个 Bot 进程，插件状态和数据目录由 dataRoot 隔离。
 */
export class PluginHost {
  private readonly bot: QQBot;
  private readonly dataRoot: string;
  private readonly plugins: readonly Plugin[];
  private readonly logger: Pick<Console, "log" | "info" | "warn" | "error">;
  private readonly registry = new CommandRegistry();
  private readonly rawHandlers = new Map<string, RawHandler[]>();
  private readonly pluginSwitch: PluginSwitch;

  constructor(options: PluginHostOptions) {
    this.bot = options.bot;
    this.dataRoot = options.dataRoot;
    this.plugins = options.plugins;
    this.logger = options.logger ?? console;
    this.pluginSwitch = new PluginSwitch(
      this.dataRoot,
      this.plugins.map((plugin) => plugin.name),
    );
    this.registerControlCommands();
  }

  /** 按清单顺序初始化插件，并在最后接入统一消息/原始事件路由。 */
  async load(): Promise<string[]> {
    const loaded: string[] = [];
    for (const plugin of this.plugins) {
      await this.loadOne(plugin);
      loaded.push(plugin.name);
    }
    this.bindMessageRoute();
    this.bindRawEventRoute();
    return loaded;
  }

  private async loadOne(plugin: Plugin): Promise<void> {
    const dataDir = join(this.dataRoot, plugin.name);
    mkdirSync(dataDir, { recursive: true });
    await plugin.setup(this.createContext(plugin, dataDir));
  }

  private createContext(plugin: Plugin, dataDir: string): PluginContext {
    return {
      bot: this.bot,
      logger: this.logger,
      dataDir,
      storage: new JsonStore(dataDir),
      registerCommand: (def) => {
        this.registry.register({ ...def, plugin: def.plugin ?? plugin.name });
      },
      onRawEvent: (eventType, handler) => {
        const handlers = this.rawHandlers.get(eventType) ?? [];
        handlers.push({ plugin: plugin.name, handler });
        this.rawHandlers.set(eventType, handlers);
      },
      isEnabled: (groupOpenid) =>
        this.pluginSwitch.isEnabled(plugin.name, groupOpenid),
      onGroupMessage: (handler) => this.bindGroupMessage(plugin, handler),
    };
  }

  private bindGroupMessage(
    plugin: Plugin,
    handler: (
      msg: GroupMessageFull,
      reply: (text: string) => Promise<unknown>,
    ) => void | Promise<void>,
  ): void {
    this.bot.on("message", async (_mctx, msg) => {
      if (msg.kind !== "group") {
        return;
      }
      const full = msg.raw as GroupMessageFull;
      if (!this.pluginSwitch.isEnabled(plugin.name, full.group_openid)) {
        return;
      }
      try {
        await handler(full, (text) => this.bot.sendText(msg.replyTarget, text));
      } catch (err) {
        this.logger.error(`[onGroupMessage/${plugin.name}]`, err);
      }
    });
  }

  private registerControlCommands(): void {
    this.registry.register({
      name: "帮助",
      aliases: ["help"],
      usage: "查看命令列表",
      run: async (context) => {
        const enabled = this.pluginSwitch.enabledPluginsFor(
          context.msg.group_openid,
        );
        const body = this.registry.help(context.msg.author.member_role, enabled);
        await context.reply(`可用命令：\n${body}\n——\n发送「插件列表」查看插件开关状态`);
      },
    });

    this.registry.register({
      name: "插件列表",
      aliases: ["plugins"],
      usage: "查看本群插件启用状态",
      run: async (context) => {
        const lines = this.plugins.map((plugin) => {
          const enabled = this.pluginSwitch.isEnabled(
            plugin.name,
            context.msg.group_openid,
          );
          const label = plugin.displayName
            ? `${plugin.name}（${plugin.displayName}）`
            : plugin.name;
          const description = plugin.description ? ` —— ${plugin.description}` : "";
          return `${enabled ? "[已启用]" : "[未启用]"} ${label}${description}`;
        });
        await context.reply(
          `插件状态（本群）：\n${lines.join("\n")}\n群主可用「启用插件 <名字>」开启`,
        );
      },
    });

    this.registerPluginToggle("enable");
    this.registerPluginToggle("disable");
  }

  private registerPluginToggle(operation: "enable" | "disable"): void {
    const verb = operation === "enable" ? "启用" : "禁用";
    this.registry.register({
      name: `${verb}插件`,
      usage: `<插件名> [更多插件名] —— 在本群${verb}插件`,
      ownerOnly: true,
      run: async (context) => {
        if (context.args.length === 0) {
          await context.reply(
            `用法：${verb}插件 <插件名>，可一次多个（空格分隔）。名字见「插件列表」`,
          );
          return;
        }
        const result = this.togglePlugins(
          operation,
          context.args,
          context.msg.group_openid,
        );
        const parts: string[] = [];
        if (result.changed.length > 0) {
          parts.push(`已${verb}：${result.changed.join("、")}`);
        }
        if (result.skipped.length > 0) {
          parts.push(`跳过：${result.skipped.join("、")}`);
        }
        await context.reply(parts.join("\n") || "未做任何变更");
      },
    });
  }

  private togglePlugins(
    operation: "enable" | "disable",
    names: string[],
    groupOpenid: string,
  ): { changed: string[]; skipped: string[] } {
    const known = new Map(this.plugins.map((plugin) => [plugin.name, plugin]));
    const changed: string[] = [];
    const skipped: string[] = [];
    for (const raw of names) {
      const name = raw.toLowerCase();
      const plugin = known.get(name);
      if (!plugin) {
        skipped.push(`${name}（不存在）`);
        continue;
      }
      const enabled = this.pluginSwitch.isEnabled(plugin.name, groupOpenid);
      if (operation === "enable" ? enabled : !enabled) {
        skipped.push(`${plugin.name}（${enabled ? "已启用" : "未启用"}）`);
        continue;
      }
      if (operation === "enable") {
        this.pluginSwitch.enable(plugin.name, groupOpenid);
      } else {
        this.pluginSwitch.disable(plugin.name, groupOpenid);
      }
      changed.push(plugin.name);
    }
    return { changed, skipped };
  }

  private bindMessageRoute(): void {
    this.bot.on("message", async (_mctx, msg) => {
      if (msg.kind !== "group") {
        return;
      }
      const full = msg.raw as GroupMessageFull;
      const resolved = this.registry.resolve(msg.content ?? "", msg.mentions ?? []);
      if (!resolved) {
        return;
      }
      if (
        resolved.def.plugin &&
        !this.pluginSwitch.isEnabled(resolved.def.plugin, full.group_openid)
      ) {
        return;
      }
      const role = full.author.member_role ?? "member";
      const denied = resolved.def.ownerOnly
        ? role !== "owner"
        : resolved.def.adminOnly && !isGroupAdmin(role);
      if (denied) {
        await this.bot.sendText(
          msg.replyTarget,
          resolved.def.ownerOnly
            ? "只有群主可以使用该命令"
            : "只有群主/管理员可以使用该命令",
        );
        return;
      }
      try {
        await resolved.def.run({
          bot: this.bot,
          msg: full,
          args: resolved.args,
          target: resolved.target,
          reply: (text) => this.bot.sendText(msg.replyTarget, text),
        });
      } catch (err) {
        this.logger.error(`[command/${resolved.def.name}]`, err);
        await this.bot.sendText(
          msg.replyTarget,
          `命令执行失败：${(err as Error).message}`,
        );
      }
    });
  }

  private bindRawEventRoute(): void {
    this.bot.on("rawEvent", async (context) => {
      const handlers = this.rawHandlers.get(context.eventType);
      if (!handlers?.length) {
        return;
      }
      const groupOpenid = extractGroupOpenid(context.data);
      for (const item of handlers) {
        if (
          groupOpenid &&
          !this.pluginSwitch.isEnabled(item.plugin, groupOpenid)
        ) {
          continue;
        }
        try {
          await item.handler(context.data);
        } catch (err) {
          this.logger.error(`[rawEvent/${context.eventType}]`, err);
        }
      }
    });
  }
}

/** 从事件 data 中提取 group_openid；单聊等无群维度事件返回 null。 */
function extractGroupOpenid(data: unknown): string | null {
  if (data && typeof data === "object" && "group_openid" in data) {
    const value = (data as Record<string, unknown>).group_openid;
    if (typeof value === "string") {
      return value;
    }
  }
  return null;
}
