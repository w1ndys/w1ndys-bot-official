// 群管理插件：禁言 / 解禁。
// 演示「注册命令」的插件写法：registerCommand + adminOnly 权限。

import type { Plugin } from "../core/plugin.js";
import { muteMember, unmuteMember } from "../qqbot-ext/group-manage.js";

export const groupManagePlugin: Plugin = {
  name: "group-manage",
  version: "0.1.0",
  displayName: "群管理",
  description: "禁言/解禁指定成员（需机器人是群管理员）",
  setup(ctx) {
    ctx.registerCommand({
      name: "禁言",
      aliases: ["ban"],
      usage: "@成员 [分钟，默认 1] —— 禁言指定成员",
      adminOnly: true,
      async run(c) {
        const target = c.target;
        if (!target?.member_openid) {
          await c.reply("请 @ 要操作的成员，例如：禁言 @xxx 10");
          return;
        }
        let minutes = 1;
        for (const tok of c.args) {
          const n = Number(tok);
          if (Number.isInteger(n) && n > 0) {
            minutes = n;
            break;
          }
        }
        try {
          await muteMember(c.bot, c.msg.group_openid, target.member_openid, minutes);
          await c.reply(`已禁言 ${target.username ?? target.member_openid} ${minutes} 分钟`);
        } catch (err) {
          await c.reply(
            `操作失败：${(err as Error).message}\n提示：机器人需是群管理员，且不能禁言群主/管理员`,
          );
        }
      },
    });

    ctx.registerCommand({
      name: "解禁",
      aliases: ["unban"],
      usage: "@成员 —— 解除禁言",
      adminOnly: true,
      async run(c) {
        const target = c.target;
        if (!target?.member_openid) {
          await c.reply("请 @ 要解禁的成员");
          return;
        }
        try {
          await unmuteMember(c.bot, c.msg.group_openid, target.member_openid);
          await c.reply(`已解禁 ${target.username ?? target.member_openid}`);
        } catch (err) {
          await c.reply(`操作失败：${(err as Error).message}`);
        }
      },
    });
  },
};
