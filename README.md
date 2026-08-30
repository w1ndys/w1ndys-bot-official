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
│   ├── plugin-host.ts    # 插件宿主：装配上下文、控制命令与事件路由
│   ├── commands.ts       # 命令注册表：解析、权限、自动帮助
│   ├── plugin-switch.ts  # 插件开关：插件 × 群 的启用状态（默认关闭）
│   ├── permissions.ts    # 群内角色判定（群主/管理员）
│   └── storage.ts        # JsonStore：零依赖 JSON 文件存储
├── qqbot-ext/            # 内置扩展层：SDK 未封装的官方接口
│   ├── events.ts         # 对齐官方文档的完整事件类型
│   └── group-manage.ts   # 禁言/解禁、入群审批、群状态
└── plugins/              # 插件目录（你的业务都写这里）
    ├── index.ts          # 插件列表：增删改 = 这里增删改一行
    ├── group-manage.ts   # 禁言/解禁命令插件（单文件，简单功能）
    ├── welcome.ts        # 新人欢迎插件（单文件，事件订阅）
    ├── echo.ts           # 回显插件（默认禁用，示例）
    └── points/           # 积分插件（目录式，复杂功能 + SQLite）
        ├── index.ts      #   装配入口：开库 → Repository → Service → 命令
        ├── commands.ts   #   命令层：参数解析、消息回复
        ├── service.ts    #   业务层：规则逻辑（不含 SQL）
        ├── repository.ts #   数据访问层：SQL 全部收口在这里
        ├── db.ts         #   数据库连接 + 版本化迁移
        └── types.ts      #   数据结构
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

## 插件目录规范

- **简单功能**（几个命令/一个事件）：单文件插件，如 `group-manage.ts`、`welcome.ts`
- **复杂功能**（需要持久化/多模块）：目录式插件，如 `points/`，模块职责：

| 文件              | 职责       | 规则                                                |
| ----------------- | ---------- | --------------------------------------------------- |
| `index.ts`      | 装配入口   | 只做组装：开库 → Repository → Service → 注册命令 |
| `commands.ts`   | 命令层     | 解析参数、回复消息；业务全部委托给 Service          |
| `service.ts`    | 业务层     | 规则逻辑（冷却、计算），不含 SQL、不碰消息          |
| `repository.ts` | 数据访问层 | 所有 SQL 收口在这里，业务层不写 SQL                 |
| `db.ts`         | 连接与迁移 | 建表、版本化迁移（加字段 = 版本 +1 + 一个 if）      |
| `types.ts`      | 类型       | 数据结构与表结构一一对应                            |

新增插件三步：新建插件文件 → 在 `src/plugins/index.ts` import 并加入数组 → 重启。

插件加载使用显式清单：`src/plugins/index.ts` 里的数组就是唯一加载入口，宿主按数组顺序调用
每个插件的 `setup`。这样加载顺序、插件名称和启停范围都能直接查到；不扫描目录，也不会把
测试文件或临时文件误当成插件。

## 数据持久化

框架提供两层存储，按需选择：

### 1. `ctx.storage`（内置，零依赖，开箱即用）

每个插件自动获得独立数据目录 `data/<插件名>/` 和 JSON 存储：

```ts
// 适合：开关、配置、冷却时间、计数等小数据
ctx.storage.set("config", { welcomeText: "欢迎新同学" });
const config = ctx.storage.get("config", { welcomeText: "默认值" });
```

内存缓存 + 防抖落盘 + 原子写入，进程退出自动保存，无需任何依赖。

### 2. SQLite（复杂数据，见 `src/plugins/points` 完整示例）

需要关系查询、排行榜、大量记录时用 SQLite——使用 **Node 内置的
`node:sqlite`**（Node ≥ 22.5，零原生依赖，跨平台开箱即用）：

```ts
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(`${ctx.dataDir}/xxx.db`);
db.prepare("INSERT INTO t VALUES (?)").run(1);
```

- 数据文件落在插件自己的 `ctx.dataDir`，互不干扰，`data/` 已在 .gitignore
- 迁移模式见 `points/db.ts`：版本号存 meta 表，加字段 = 版本 +1 + 追加 if
- 需要 MySQL/Redis 等外部库：插件里自己装驱动即可，框架不绑定任何数据库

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

    // 方式三：订阅群消息（带插件开关检查，推荐写法）
    ctx.onGroupMessage(async (msg, reply) => {
      ctx.logger.info(msg.author.username, msg.content);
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
- `ownerOnly: true` 的命令仅群主可用（管理员也会被拒绝），如「启用插件/禁用插件」
- 所有回复默认走**被动回复**（自动携带 msg_id，5 分钟内有效，不受主动消息频控）

## 插件开关（按群启停）

所有插件**默认关闭**，需群主在群里手动启用后才生效：

| 命令                  | 权限          | 说明                               |
| --------------------- | ------------- | ---------------------------------- |
| `插件列表`            | 所有人        | 查看本群各插件的启用状态           |
| `启用插件 <插件名>`   | 群主          | 在本群启用（可一次多个，空格分隔） |
| `禁用插件 <插件名>`   | 群主          | 在本群禁用                         |

规则：

- 状态按「插件 × 群」存储于 `data/plugin-switch/`，与插件自身数据隔离（删插件不带走开关状态）
- 未启用插件的命令被触发时**静默忽略**（不回复、不消耗被动回复额度）
- 「帮助」只显示本群已启用插件的命令；框架内置命令（帮助/插件列表/启用/禁用）始终可用
- 插件注册的命令、`onRawEvent` 订阅自动受开关约束，**插件作者无需关心**
- 直接 `ctx.bot.on("message")` 的裸订阅**不受**开关约束，请改用 `ctx.onGroupMessage`（见 echo.ts）

## 内置扩展层

官方 SDK 尚未封装的平台接口已封装在 `src/qqbot-ext/`，插件直接 import 使用：

| 函数                                         | 说明                           |
| -------------------------------------------- | ------------------------------ |
| `muteMember` / `unmuteMember`            | 禁言/解禁（机器人需群管理员）  |
| `approveJoinRequest`                       | 入群申请审批（通过/拒绝/拉黑） |
| `getGroupMuteState` / `getBotGroupState` | 群禁言状态 / 机器人群内状态    |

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
