# 基础镜像可通过 --build-arg 指定国内镜像源，加速拉取（见 DEPLOY.md「镜像加速」）：
#   docker compose build --build-arg NODE_IMAGE=docker.1ms.run/library/node:24-alpine
ARG NODE_IMAGE=node:24-alpine

# ---- 构建阶段 ----
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- 运行阶段 ----
FROM ${NODE_IMAGE}
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# 数据目录（插件 SQLite/JSON 落盘处），归属非 root 用户
RUN mkdir -p /app/data && chown -R node:node /app/data
# 以非 root 用户运行
USER node
CMD ["node", "dist/index.js"]
