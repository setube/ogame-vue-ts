# 本地构建用的 Dockerfile
# 支持完整的源代码构建流程

FROM oven/bun:1.4.5-alpine AS bun
FROM node:26.13.1-alpine AS builder

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

# 设置工作目录
WORKDIR /app

# 复制 package 文件
COPY package.json bun.lock ./

# 安装依赖
RUN bun install --frozen-lockfile --ignore-scripts

# 只复制 Web 构建输入，不携带 Android、Electron 或发行包
COPY src ./src
COPY public ./public
COPY index.html vite.config.ts tsconfig*.json ./

# 构建项目
RUN bun run build

# 生产阶段：静态站点无需完整镜像中的额外动态模块
FROM nginx:alpine-slim

# 使用镜像自身的稳定仓库安装安全修复，不混入其他 Alpine 分支的软件包。
RUN apk add --no-cache --upgrade 'zlib>=1.4-r0'

# 复制 nginx 配置文件
COPY nginx.conf /etc/nginx/conf.d/default.conf

# 清理默认的 nginx 静态文件
RUN rm -rf /usr/share/nginx/html/*

# 复制构建产物到 nginx 静态文件目录
COPY --from=builder /app/docs /usr/share/nginx/html

# 暴露端口
EXPOSE 80

# 启动 nginx
CMD ["nginx", "-g", "daemon off;"]
