// 插件开关：管理「插件 × 群」维度的启用状态，默认全部关闭。
//
// - 状态持久化：data/plugin-switch/<插件名>.json = { "<group_openid>": true }
// - 内存缓存 + JsonStore 防抖落盘（读频繁、写低频）
// - 拦截由框架统一完成（命令 / rawEvent / onGroupMessage），插件作者无需关心
//
// 设计取舍：状态放框架层独立目录，而不是插件自己的 dataDir——
// 开关是控制面，删除插件不应带走开关状态，重装插件即恢复。

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { JsonStore } from "./storage.js";

export class PluginSwitch {
  private readonly store: JsonStore;
  /** 插件名 -> 已启用该插件的群 openid 集合（懒加载 + 内存缓存） */
  private readonly cache = new Map<string, Set<string>>();
  /** 全部已知插件名：enabledPluginsFor 需要遍历全集，而非只遍历已加载进缓存的插件 */
  private readonly pluginNames: Set<string>;

  constructor(dataRoot: string, pluginNames: Iterable<string>) {
    const dir = join(dataRoot, "plugin-switch");
    mkdirSync(dir, { recursive: true });
    this.store = new JsonStore(dir);
    this.pluginNames = new Set(pluginNames);
  }

  /** 该插件在该群是否已启用。 */
  isEnabled(plugin: string, groupOpenid: string): boolean {
    return this.groupsOf(plugin).has(groupOpenid);
  }

  /** 在该群启用插件（幂等）。 */
  enable(plugin: string, groupOpenid: string): void {
    this.groupsOf(plugin).add(groupOpenid);
    this.persist(plugin);
  }

  /** 在该群禁用插件（幂等）。 */
  disable(plugin: string, groupOpenid: string): void {
    this.groupsOf(plugin).delete(groupOpenid);
    this.persist(plugin);
  }

  /** 该群已启用的插件名集合（从未启用过的插件不出现，等价于禁用）。 */
  enabledPluginsFor(groupOpenid: string): Set<string> {
    const result = new Set<string>();
    for (const plugin of this.pluginNames) {
      if (this.groupsOf(plugin).has(groupOpenid)) {
        result.add(plugin);
      }
    }
    return result;
  }

  /** 读取插件的启用群集合（懒加载 + 内存缓存）。 */
  private groupsOf(plugin: string): Set<string> {
    let groups = this.cache.get(plugin);
    if (!groups) {
      const file = this.store.get<unknown>(plugin, {});
      const keys =
        file && typeof file === "object"
          ? Object.keys(file as Record<string, unknown>)
          : [];
      groups = new Set(keys);
      this.cache.set(plugin, groups);
    }
    return groups;
  }

  /** 把某插件的启用群集合落盘。 */
  private persist(plugin: string): void {
    const file: Record<string, boolean> = {};
    for (const groupOpenid of this.groupsOf(plugin)) {
      file[groupOpenid] = true;
    }
    this.store.set(plugin, file);
  }
}
