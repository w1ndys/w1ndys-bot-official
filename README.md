# w1ndys-bot-official

> 基于 QQ 官方机器人 API 的**插件式快捷开发框架**。开发者只需写插件即可快速增删改功能，无需关心协议细节。

- 底层：[`@tencent-connect/qqbot-nodejs`](https://github.com/tencent-connect/qqbot-nodejs)（官方 SDK，npm 依赖，**零改动**）
- 协议：直连 [QQ 机器人官方 API v2](https://bot.q.qq.com/wiki/develop/api-v2/autogen/)，无需 OneBot 转换
- 特性：插件式架构 / 命令注册表（自动帮助、管理员权限）/ rawEvent 事件直通 / 内置扩展层补齐 SDK 未封装的官方接口

## 目录结构

```
src/
├── index.ts              # 入口：装配框架 → 加载插件 → 启动
├── core/                 # 框架核心（一般不用动）
│   ├── plugin.ts         # Plugin / PluginContext / CommandDef 类型
│   └── commands.ts       # 命令注册表：解析、权限、自动帮助
├── qqbot-ext/            # 内置扩展层：SDK 未封装的官方接口
│   ├── events.ts         # 对齐官方文档的完整事件类型
│   └── group-manage.ts   # 禁言/解禁、入群审批、群状态
└── plugins/              # 插件目录（你的业务都写这里）
    ├── index.ts          # 插件列表：增删改 = 这里增删改一行
    ├── group-manage.ts   # 禁言/解禁命令插件
    ├── welcome.ts        # 新人欢迎插件（rawEvent 示例）
    └── echo.ts           # 回显插件（默认禁用，示例）
```

## 快速开始

```bash
git clone https://github.com/w1ndys/w1ndys-bot-official.git
cd w1ndys-bot-official
npm install
$env:QQBOT_APP_ID="你的AppID"        # PowerShell
$env:QQBOT_APP_SECRET="你的AppSecret"

npm run dev        # 开发：tsx 直接跑 TS 源码（热改动需重启）
# 或
npm run build && npm run start   # 生产：编译到 dist/ 后用 node 运行
```

生产环境部署（Docker / systemd / Windows）见 [DEPLOY.md](./DEPLOY.md)。

## 群内配置（跑通的前提）

1. 群聊设置 → 机器人管理 → 你的机器人：消息范围设为 **获取群内全部消息**，开启 **主动发言**
2. 把机器人**设为群管理员**（禁言/入群审批的前提）

## 三分钟写一个插件

1. 新建 `src/plugins/你的插件.ts`：

```ts
import type { Plugin } from "../core/plugin.js";

export const 你的插件: Plugin = {
  name: "my-plugin",
  setup(ctx) {
    // 方式一：注册命令（自动进「帮助」列表，支持别名、管理员权限）
    ctx.registerCommand({
      name: "签到",
      aliases: ["sign"],
      usage: "每日签到",
      async run(c) {
        await c.reply("签到成功！");
      },
    });

    // 方式二：订阅 SDK 未封装的事件（成员进出、入群申请等）
    ctx.onRawEvent("GROUP_MEMBER_REMOVE", async (data) => {
      ctx.logger.info("有人退群了:", data);
    });

    // 方式三：直接订阅消息事件（适合需要看每条消息的场景）
    ctx.bot.on("message", async (_mctx, msg) => {
      ctx.logger.info(msg.kind, msg.content);
    });
  },
};
```

2. 在 `src/plugins/index.ts` 里 import 并加进数组：

```ts
import { 你的插件 } from "./你的插件.js";
export const plugins: Plugin[] = [..., 你的插件];
```

3. 重启即可。删除插件 = 数组里删一行 + 删文件。

## 命令语法约定

- 首 token 为命令名/别名，支持 `禁言 @xxx 10` 与 `禁言@xxx 10` 两种写法
- `@` 目标取自官方 mentions（消息里真实 @ 的人），文本中的 QQ 号无法映射为 member_openid
- `adminOnly: true` 的命令按 `author.member_role` 校验（群主/管理员），未授权自动拒绝
- 所有回复默认走**被动回复**（自动携带 msg_id，5 分钟内有效，不受主动消息频控）

## 内置扩展层

官方 SDK 尚未封装的平台接口已封装在 `src/qqbot-ext/`，插件直接 import 使用：

| 函数 | 说明 |
| --- | --- |
| `muteMember` / `unmuteMember` | 禁言/解禁（机器人需群管理员） |
| `approveJoinRequest` | 入群申请审批（通过/拒绝/拉黑） |
| `getGroupMuteState` / `getBotGroupState` | 群禁言状态 / 机器人群内状态 |

## 平台限制速查

- **被动回复**：每条消息 5 分钟内最多回复 5 次（命令响应都算被动，够用）
- **主动消息**：未认证 30 条/分钟、单群 20 条/分钟、**1000 条/群/天**；用户/群可关闭开关
- **禁言**：上限 30 天，不能禁群主/管理员
- **官方没有**：踢人、全员禁言、改群名片/头衔、群成员列表（截至 2026-08 文档）
- 变更追踪：https://bot.q.qq.com/wiki/develop/api-v2/changelog.html

## 升级纪律（防止和官方分叉）

- SDK 锁精确版本（`package.json` 中 `"1.0.4"`），升级前先看官方变更记录
- 永远不修改 `node_modules`；SDK 未封装的接口补在 `src/qqbot-ext/`
- 上游停摆兜底：业务只依赖 `bot.api` + 事件回调，可平移至自实现客户端
