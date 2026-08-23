// 插件列表：增删改功能 = 在这里增删改一行。
// 新增插件：在 src/plugins/ 下新建 xxx.ts（参考 group-manage.ts / welcome.ts），
// 然后在这里 import 并加入数组。

import type { Plugin } from "../core/plugin.js";
import { groupManagePlugin } from "./group-manage.js";
import { pointsPlugin } from "./points/index.js";
import { welcomePlugin } from "./welcome.js";
// import { echoPlugin } from "./echo.js"; // 示例插件：取消注释启用回显

export const plugins: Plugin[] = [
  groupManagePlugin,
  pointsPlugin,
  welcomePlugin,
  // echoPlugin,
];
