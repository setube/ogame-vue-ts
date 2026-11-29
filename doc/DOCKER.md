# Docker 构建说明

本项目支持本地源码构建和 GitHub Actions 自动构建两种方式。镜像使用 Nginx 提供 Web/PWA 静态页面，容器监听 `80` 端口，以下示例映射到宿主机的 `8080` 端口。

本地构建命令均在仓库根目录执行。下文的本地镜像与预构建镜像运行方式择一使用，避免容器名称和端口冲突。

## 本地构建

### 方式一：使用构建脚本（推荐）

**Linux/macOS:**

```bash
chmod +x build-docker.sh
./build-docker.sh
```

**Windows（PowerShell）:**

```powershell
.\build-docker.bat
```

### 方式二：直接使用 Docker 命令

```bash
# 构建镜像
docker build -t ogame-vue-ts:local .

# 运行容器
docker run -d --name ogame-vue-ts --restart unless-stopped -p 8080:80 ogame-vue-ts:local
```

`Dockerfile` 在构建阶段使用 Node.js 和 Bun，执行 `bun install --frozen-lockfile --ignore-scripts` 与 `bun run build`，再将生成的 `docs/` 复制到 Nginx 镜像中。本机无需单独安装 Node.js 或 Bun。

### 使用预构建镜像

```bash
# 从 GitHub Container Registry 拉取
docker pull ghcr.io/setube/ogame-vue-ts:latest

# 或从 Docker Hub 拉取
docker pull setube/ogame-vue-ts:latest

# 运行（以 GHCR 镜像为例）
docker run -d --name ogame-vue-ts --restart unless-stopped -p 8080:80 ghcr.io/setube/ogame-vue-ts:latest
```

使用 Docker Hub 时，将运行命令中的镜像地址改为 `setube/ogame-vue-ts:latest`。启动后访问 `http://localhost:8080`；从其他设备访问时，将 `localhost` 改为 Docker 宿主机的 IP 或域名。

两个镜像仓库的 `latest` 以各自最近一次成功推送为准，不保证始终同步，也不代表当前工作区代码。需要使用尚未发布的修改时，请采用本地构建。

## 文件说明

- `Dockerfile` - 本地构建用，包含完整的源代码构建流程
- `Dockerfile.ci` - GitHub Actions 构建用，使用预构建产物
- `.dockerignore` - 本地构建白名单，只发送 Web 源码及其构建配置
- `Dockerfile.ci.dockerignore` - CI 构建白名单，只发送 `docs/`、Nginx 配置和 Docker 构建文件
- `build-docker.sh` / `build-docker.bat` - 本地构建便捷脚本

指定 `-f Dockerfile.ci` 时，Docker 自动使用 `Dockerfile.ci.dockerignore`，无需覆盖根目录的 `.dockerignore`。已经在本地生成 Web/PWA 产物时，也可以直接使用 CI 构建方式：

```bash
bun run build
docker build -f Dockerfile.ci -t ogame-vue-ts:local .
```

## 镜像内容与体积

最终运行镜像使用 `nginx:alpine-slim`，只包含 Nginx 运行环境、站点配置和 `docs/` 中的 Web/PWA 文件。站点配置仅使用核心静态服务功能，无需完整版 Alpine 镜像额外安装的动态模块。Android、Electron、Go 的发行包，以及源码、`node_modules/` 和签名文件均不在构建上下文白名单中。本地源码构建阶段安装的 Node.js、Bun 和依赖只用于生成站点文件。

两个 Dockerfile 都会从基础镜像自带的 Alpine 稳定仓库升级 `zlib`，要求版本不低于 `1.4-r0`，修复 CVE-2026-4738。构建不会追加 edge 或其他发行版的软件源；若当前仓库没有符合要求的安全版本，构建会失败。CI 同时检查容器内的实际版本，并继续使用 Trivy 扫描待发布镜像。

CI 推送前会加载单架构测试镜像，验证 Nginx 配置、逐文件比较镜像内站点与 `docs/`、请求首页并核对响应内容，同时输出站点和镜像大小。通过后再发布 `linux/amd64`、`linux/arm64` 镜像。

可以分别查看最终镜像、镜像分层和本机 Docker 磁盘占用：

```bash
docker image inspect ogame-vue-ts:local --format '{{.Size}}'
docker history ogame-vue-ts:local
docker system df
```

第一条命令输出最终镜像的未压缩字节数；镜像仓库显示的通常是压缩层大小，两者口径不同。`docker system df` 还会单独列出构建缓存，多阶段构建的依赖和中间产物可能占用较多本机缓存空间。

## 配置说明

### 本地构建要求

- 已安装并运行 Docker Engine，或启用 Linux 容器模式的 Docker Desktop。
- 能访问基础镜像仓库及依赖源的网络，以及足够的构建磁盘空间。
- Linux/macOS 的便捷脚本需要 Bash；Windows 可直接使用提供的 `.bat` 脚本。

## 更新和管理容器

如果已经按上文将容器命名为 `ogame-vue-ts`，更新时需要拉取镜像并重建容器；仅重启原容器不会使用新镜像：

```bash
docker pull ghcr.io/setube/ogame-vue-ts:latest
docker stop ogame-vue-ts
docker rm ogame-vue-ts
docker run -d --name ogame-vue-ts --restart unless-stopped -p 8080:80 ghcr.io/setube/ogame-vue-ts:latest
```

使用 Docker Hub 部署时，将上述镜像地址统一改为 `setube/ogame-vue-ts:latest`。重建时沿用自己实际使用的端口映射及其他运行参数。

```bash
# 查看运行状态
docker ps --filter name=ogame-vue-ts

# 查看容器日志
docker logs --tail 100 ogame-vue-ts
```

## 快速开始

1. **本地开发测试:**

   ```bash
   ./build-docker.sh
   docker run -d --name ogame-vue-ts --restart unless-stopped -p 8080:80 ogame-vue-ts:local
   ```

2. **访问应用:**
   打开浏览器访问 `http://localhost:8080`
