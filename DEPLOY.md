# 生产环境部署

本项目默认使用 **WebSocket 直连模式**：机器人主动向腾讯网关发起出站连接，
因此部署**不需要**公网 IP、域名、HTTPS 证书、防火墙入站放行。
一台能访问外网的服务器即可（腾讯 API 在国内，无需代理）。

## 一、平台侧准备（先做，否则部署起来也连不上）

1. **IP 白名单**：QQ 开放平台 → 机器人管理 → 开发 → 开发设置 → IP 白名单，
   填入服务器公网 IP（`curl ifconfig.me` 查看）。OpenAPI 调用受白名单限制。
2. **机器人审核**：机器人创建时需通过平台安全校验，未通过前无法正常收发。
3. **群内配置**（每个生产群）：拉机器人进群 → 群设置 → 机器人管理 →
   消息范围设为「获取群内全部消息」+ 开启「主动发言」；需要禁言再设为群管理员。

## 二、Docker 部署（推荐）

```bash
# 服务器上
git clone https://github.com/w1ndys/w1ndys-bot-official.git
cd w1ndys-bot-official
cp .env.example .env        # 编辑 .env 填入 AppID / AppSecret
docker compose up -d --build
docker compose logs -f      # 看到 [framework] started 即成功
```

更新：`git pull && docker compose up -d --build`

## 三、国内服务器镜像加速（Docker Hub 拉取慢）

镜像源经常变动，先在服务器上探测哪个当前可用（返回 401/200 即正常）：

```bash
for m in docker.1ms.run docker.m.daocloud.io docker.xuanyuan.me dockerproxy.net; do
  echo -n "$m: "; curl -o /dev/null -s -m 8 -w "HTTP %{http_code} %{time_total}s\n" https://$m/v2/
done
```

**方式 A（推荐，零配置，一次性）**：手动拉取并打回原名，构建就会命中本地缓存：

```bash
docker pull docker.1ms.run/library/node:24-alpine
docker tag docker.1ms.run/library/node:24-alpine node:24-alpine
docker compose up -d --build
```

**方式 B（一劳永逸，本项目已内置）**：`.env` 里加一行，compose 自动用镜像源构建：

```bash
echo 'NODE_IMAGE=docker.1ms.run/library/node:24-alpine' >> .env
docker compose up -d --build
```

（原理：Dockerfile 的 `ARG NODE_IMAGE=node:24-alpine`，默认行为不变，只在本机 .env 生效）

**方式 C（全局）**：配置 `/etc/docker/daemon.json` 后 `systemctl restart docker`：

```json
{ "registry-mirrors": ["https://docker.1ms.run", "https://docker.m.daocloud.io"] }
```

> 只有第一次拉基础镜像慢（约 50MB）；之后 Docker 有缓存，普通代码更新
> `docker compose up -d --build` 只重建不重拉，几十秒内完成。

## 四、裸机部署（Linux + systemd）

```bash
# 1. 安装 Node.js >= 20（推荐 24 LTS）
# 2. 构建
git clone https://github.com/w1ndys/w1ndys-bot-official.git
cd w1ndys-bot-official
npm ci && npm run build      # 产物在 dist/，运行不需要 devDependencies

# 3. 环境变量：写入 .env 或 systemd EnvironmentFile
# 4. 创建 /etc/systemd/system/w1ndys-bot.service：
```

```ini
[Unit]
Description=w1ndys-bot-official
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=bot
WorkingDirectory=/opt/w1ndys-bot-official
EnvironmentFile=/opt/w1ndys-bot-official/.env
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload
systemctl enable --now w1ndys-bot
journalctl -u w1ndys-bot -f
```

## 五、Windows 部署（开发机/Windows Server）

```powershell
npm ci
npm run build
$env:QQBOT_APP_ID="你的AppID"
$env:QQBOT_APP_SECRET="你的AppSecret"
node dist/index.js
```

进程守护可用 PM2（`pm2 start dist/index.js --name w1ndys-bot && pm2 save`）
或注册为 Windows 服务（NSSM / WinSW）。

## 六、运维要点

- **数据持久化**：默认用 named volume `bot-data`（挂到 /app/data），数据存宿主机
  Docker 存储区（Linux 下为 `/var/lib/docker/volumes/.../_data`），重建/升级容器不丢，
  仅 `docker compose down -v` 会删除。想直接在项目目录看到数据文件，可改 compose
  中的方式 B（bind mount `./data:/app/data` + `user` 覆盖）。备份：
  ```bash
  docker run --rm -v w1ndys-bot-official_bot-data:/data -v $PWD:/backup alpine \
    tar czf /backup/bot-data-backup.tar.gz -C /data .
  ```
- **崩溃自愈**：SDK 内置断线重连 + Resume；Docker `restart: unless-stopped` /
  systemd `Restart=always` 兜底进程级崩溃。
- **日志**：框架会打印插件加载、事件与命令错误；`docker compose logs` /
  `journalctl` 查看。
- **主动消息频控**：未认证 30 条/分钟、单群 20 条/分钟、1000 条/群/天。
  定时推送类功能请控制频率；被动回复（命令响应）不受此限。
- **换服务器/换 IP**：记得同步更新开放平台的 IP 白名单，否则 API 会报鉴权失败。
- **多群**：框架天然支持，事件自带 group_openid，无需额外配置。
- **多机器人**：一个 AppID 对应一个机器人；需要多个机器人就复制 service/容器，
  换一套环境变量即可。
