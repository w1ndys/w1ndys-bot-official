# ---- 构建阶段 ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- 运行阶段 ----
FROM node:24-alpine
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
