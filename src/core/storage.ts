// 零依赖 JSON 文件存储：适合配置、计数、小型状态。
//
// 特性：
//   - 内存缓存 + 防抖落盘（默认 300ms），高频读写不会频繁写磁盘
//   - 原子写入：先写临时文件再 rename，进程崩溃不会留下半截文件
//   - 进程退出时（process exit）自动同步刷新
//   - 每个 key 一个文件（<dataDir>/<key>.json），互不干扰
//
// 适用场景：开关、配置、冷却时间、计数等小数据。
// 需要关系查询 / 大量记录 / 事务时请用 SQLite（见 src/plugins/points 示例）。

import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

export class JsonStore {
  private readonly cache = new Map<string, unknown>();
  private readonly dirty = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private exitHooked = false;

  constructor(
    private readonly dir: string,
    private readonly flushDelayMs = 300,
  ) {
    this.hookExit();
  }

  private file(key: string): string {
    return join(this.dir, `${key}.json`);
  }

  /** 读取 key（缓存优先），不存在返回 fallback。 */
  get<T>(key: string, fallback: T): T {
    if (this.cache.has(key)) {
      return this.cache.get(key) as T;
    }
    try {
      const value = JSON.parse(readFileSync(this.file(key), "utf8")) as T;
      this.cache.set(key, value);
      return value;
    } catch {
      return fallback;
    }
  }

  /** 写入 key（防抖落盘）。 */
  set(key: string, value: unknown): void {
    this.cache.set(key, value);
    this.dirty.add(key);
    this.schedule();
  }

  /** 删除 key。 */
  delete(key: string): void {
    this.cache.delete(key);
    this.dirty.add(key);
    this.schedule();
  }

  private schedule(): void {
    if (this.timer) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.flushDelayMs);
  }

  /** 立即落盘（退出/停止时调用）。 */
  flush(): void {
    if (this.dirty.size === 0) {
      return;
    }
    mkdirSync(this.dir, { recursive: true });
    for (const key of this.dirty) {
      const value = this.cache.get(key);
      const file = this.file(key);
      if (value === undefined) {
        if (existsSync(file)) {
          unlinkSync(file);
        }
        continue;
      }
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, JSON.stringify(value, null, 2), "utf8");
      renameSync(tmp, file);
    }
    this.dirty.clear();
  }

  private hookExit(): void {
    if (this.exitHooked) {
      return;
    }
    this.exitHooked = true;
    process.once("exit", () => this.flush());
  }
}
