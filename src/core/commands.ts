// 命令注册表：插件的命令统一注册到这里，框架负责解析、权限校验与自动帮助。

import type { CommandDef } from "./plugin.js";
import type { GroupUserFull } from "../qqbot-ext/events.js";

interface Resolved {
  def: CommandDef;
  args: string[];
  target?: GroupUserFull;
}

export class CommandRegistry {
  private readonly map = new Map<string, CommandDef>();

  /** 注册命令：主名 + 别名（小写匹配），重复注册抛错。 */
  register(def: CommandDef): void {
    const names = [def.name, ...(def.aliases ?? [])].map((n) => n.toLowerCase());
    for (const n of names) {
      if (this.map.has(n)) {
        throw new Error(`命令重复注册: ${n}`);
      }
      this.map.set(n, def);
    }
  }

  /**
   * 解析消息文本：首个 token 匹配命令名/别名。
   * 支持「禁言 @xxx 10」与「禁言@xxx 10」两种写法；
   * @ 目标以官方 mentions 为准（文本中的 QQ 号无法直接映射为 member_openid）。
   */
  resolve(text: string, mentions: GroupUserFull[] = []): Resolved | null {
    const tokens = text.trim().split(/\s+/);
    const first = tokens[0] ?? "";
    const lower = first.toLowerCase();
    let def = this.map.get(lower);
    const atIdx = lower.indexOf("@");
    if (!def && atIdx > 0) {
      def = this.map.get(lower.slice(0, atIdx));
    }
    if (!def) {
      return null;
    }
    return { def, args: tokens.slice(1), target: mentions[0] };
  }

  /** 自动生成帮助文案；adminOnly 命令仅对群主/管理员展示。 */
  help(isAdmin: boolean): string {
    const seen = new Set<CommandDef>();
    const lines: string[] = [];
    for (const def of this.map.values()) {
      if (seen.has(def)) {
        continue;
      }
      seen.add(def);
      if (def.adminOnly && !isAdmin) {
        continue;
      }
      const names = [def.name, ...(def.aliases ?? [])].join("/");
      lines.push(`${names} ${def.usage ?? ""}`.trim());
    }
    return lines.length ? lines.join("\n") : "（暂无命令）";
  }
}
