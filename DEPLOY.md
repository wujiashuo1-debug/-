# 部署到服务器

**状态：已部署完成并正在运行**（2026-09-12）。剩下两件事需要你在腾讯云控制台/凭据上处理，见「还差什么」。

## 服务器实况（已实地核实，不是推断）

| 项目 | 值 |
| --- | --- |
| 公网 IP | `<SERVER_IP>`（腾讯云，主机名 `<HOSTNAME>`） |
| 系统 | Ubuntu 24.04.4 LTS，内核 6.8，2 核 / 1.9 GB 内存（已加 4 GB swap，合计 5.9 GB） |
| 登录 | `ubuntu@<SERVER_IP>`，私钥 `~/Downloads/HSapple.pem`，sudo 免密 |
| 项目目录 | `/home/ubuntu/jia-recruitment` |
| 数据目录 | `/home/ubuntu/jia-data`（`auth.sqlite`、`uploads/`；**不在项目里，重新部署不会碰**） |
| 备份目录 | `/home/ubuntu/jia-backups` |
| 回滚点目录 | `/home/ubuntu/.jia-rollback`（**故意放在项目外**，见下方说明） |
| 服务 | systemd `jia.service`，`active` + `enabled`（开机自启） |
| 运行方式 | Next.js 直接监听 `0.0.0.0:3001`，**不使用 Nginx** |
| 访问地址 | `http://<SERVER_IP>:3001`（暂时只有服务器本机能访问，原因见下） |

### 为什么不用 Nginx

这台机器上 **80 端口已经被另一个项目占用**：Docker 容器 `party-games:0.11.2`
（就是「今晚玩啥」）以 `0.0.0.0:80->3001/tcp` 发布。Nginx 去抢 80 会和它打架，
所以本次让 Next.js 直接监听 3001，另一端只暴露 3001。

顺带说明一个容易混淆的点：party-games 容器**内部**用的是 3001，但那个 3001 在容器网络里，
宿主机 3001 是空闲的，所以招新系统占用宿主机 3001 不冲突。

机器上还跑着 `frps`（frp 内网穿透服务端，7000/7500 端口），与本站无关，未改动。

### 两个硬性设置（已写入服务器 `.env.local`）

明文 HTTP 下必须同时设置这两行，缺一个登录就会坏（`lib/auth/cookie-policy.ts` 里是 `and` 关系）：

```dotenv
APP_ORIGIN=http://<SERVER_IP>:3001
AUTH_ALLOW_HTTP=true
```

原因：生产模式下登录 Cookie 默认带 `Secure`，浏览器在明文 HTTP 下不会保存它，
表现就是「登录显示成功，一刷新又回到登录页」。已实测验证：带正确 `Origin` 调登录接口
返回业务校验错误，带错误 `Origin` 返回 403「请求来源无效」，说明 `APP_ORIGIN` 配置正确。

**这个组合只保证能用，不保证安全。** 明文 HTTP 下密码、邀请码、学生报名资料在网络里是明文传输的。
建议尽早补上域名 + HTTPS，那时把 `APP_ORIGIN` 改成 `https://域名`、`AUTH_ALLOW_HTTP` 改回 `false` 即可，
代码不用动（`deploy/nginx-jia.conf` 末尾已备好 HTTPS 配置）。在此之前不要用它收集身份证号一类的敏感信息。

## 部署完成情况（全部已通）

### ✅ 腾讯云安全组

服务器 ufw 已放行 3001；安全组也已在控制台放行。
**外网实测通过**：`http://<SERVER_IP>:3001/login` 返回 200，`/register` 200，
`/` 正确 307 跳到 `/login`，静态资源全部 200。

认证接口从外网真实调用也正确：带正确 `Origin` 返回业务校验错误（说明通过了来源校验），
带伪造 `Origin` 返回 403「请求来源无效」。

如果以后换机器要重来一次：控制台 → 这台机器 → 安全组 → 添加入站规则 →
TCP `3001` → 来源 `0.0.0.0/0`。（ufw 和腾讯云安全组是两层，都要放行。）

### ✅ DeepSeek API Key

已按你的要求沿用 Mac 上那份 Key：`~/.dsh/.credentials.yaml` 通过 stdin 写到服务器
`/home/ubuntu/jia-data/harness-credentials.yaml`，权限 `600`、属主 `ubuntu`，
两边 sha256 一致（`57258b6046fad070…`）。

实测结果：

- 生产环境（systemd 那套精简变量）下连续 6 次真实调用，**6 次全部成功**，
  返回 `provider: deepseek-harness` / `transport: sdk-jsonrpc` / `model: deepseek-flash` / `schemaValidated: true`。
- 完整发布流程（含第 8 步 AI 自检）**一次通过**，`发布完成`，退出码 0。

> 备注：AI 自检偶尔会返回 `SCHEMA`（模型这次输出的 JSON 不符合严格结构）。
> 这是设计内的失败方式——不保存结果、不推进流程、不回退成模拟数据，管理员重试即可。
> 实测 7 次里出现 1 次。`lib/ai/schemas.ts` 已经会剥离 markdown 代码围栏，剩下的属于模型自身波动。

### ✅ 管理员邀请码

沿用本机那个，两边指纹一致（`8a7f57b0e7bbe7d7…`），你原来的邀请码在线上可直接用。

## 首次注册管理员

服务器是全新的空库（没有任何账号）。用 `ADMIN_INVITE_CODE` 在 `/register` 注册管理员，
之后从 `/admin/settings` 建一个开放中的招新批次，学生端才能报名。

本地 Mac 上那份测试库（2 个账号、1 份报名）**没有**被上传：它的文件名是 `20070606`，
没有 `.sqlite` 后缀，通配符排除会漏掉，所以 `deploy/upload-from-mac.sh` 改成按 `AUTH_DB_PATH` 精确排除。

## 重新部署（以后更新代码）

```bash
cd ~/Desktop/招新网站开发策划
SERVER=ubuntu@<SERVER_IP> SSH_KEY=~/Downloads/HSapple.pem bash deploy/upload-from-mac.sh --go
```

一条命令搞定：同步源码 → 备份数据 → 装依赖 → 构建 → 重启 → AI 自检。
失败会自动回滚。先不加 `--go` 是演练模式，只列出会传哪些文件。


---

## 1. 需要你提供的东西

### A. 服务器登录（必需，缺这个什么都做不了）

| # | 需要什么 | 说明 |
| --- | --- | --- |
| A1 | 服务器公网 IP 或域名 | 腾讯云控制台里那台机器的 IP |
| A2 | SSH 端口 | 默认 `22`；如果你改过，告诉我改成了多少 |
| A3 | 登录用户名 | 推断是 `ubuntu`，如果不对请纠正 |
| A4 | SSH **私钥文件** | ✅ **已在本机找到：`~/Downloads/HSapple.pem`**（PEM/PKCS#1 RSA 2048，无密码短语，权限 600），不用你再做任何事 |
| A5 | 是否用密码登录 | 默认按私钥登录处理 |
| A6 | 是否有 `sudo` 权限 | 装 Node、Nginx、systemd 服务都需要；`ubuntu` 用户通常有 |

> 关于私钥格式：腾讯云给的 `.pem` 是 `-----BEGIN RSA PRIVATE KEY-----` 开头的 PEM（PKCS#1）格式，
> macOS 的 `ssh` 可以直接用，不需要转换。唯一要小心的是 PuTTY 的 `.ppk` 格式——那个不能直接用，
> 需要转换；你这份不是。另外 SSH 会拒绝任何其他用户可读的私钥，`HSapple.pem` 已经是 600，正合适。

### B. 站点对外形态 ✅ 已定：公网 IP + 明文 HTTP

| # | 需要什么 | 状态 |
| --- | --- | --- |
| B1 | 域名 + HTTPS 还是 IP + HTTP？ | ✅ **已确认：IP + HTTP** |
| B2 | 域名 | 不使用 |
| B3 | 证书 | 不申请（后续如需 HTTPS 再补，路径已写在 `deploy/nginx-jia.conf` 末尾） |
| B4 | 备案 | 本次不涉及（没有域名） |

对应设置：`APP_ORIGIN=http://你的公网IP`（不带 `:80`）+ `AUTH_ALLOW_HTTP=true`。
缺了第二行就会出现「登录显示成功、一刷新又回到登录页」；`APP_ORIGIN` 和地址栏不一致会报「请求来源无效」。

### C. AI 评审（Harness）凭据

| # | 需要什么 | 说明 |
| --- | --- | --- |
| C1 | 服务器上 `/home/ubuntu/jia-data/harness-credentials.yaml` 是否已存在？里面那个 DeepSeek Key 是否还有效、有余额？ | 从备份脚本看它应该已经存在，我想先确认能不能直接复用 |
| C2 | 如果没有或已失效：一个新的 DeepSeek API Key | 建议**单独申请一个只给服务器用**，别用你本机正在用的那个，方便单独吊销和看用量 |
| C3 | 服务器能不能访问外网模型接口 | 腾讯云一般可以，我会在服务器上实测 |

也可以不用凭据文件，直接在服务器的 `.env.local` 里写 `DEEPSEEK_HARNESS_API_KEY=`，效果一样。

### D. 数据与账号（决定要不要动线上数据）

| # | 需要什么 | 默认做法 |
| --- | --- | --- |
| D1 | 线上现有的报名数据、账号，是否保留？ | **默认全部保留，不做任何数据迁移**（推荐） |
| D2 | 你 Mac 本地这份库（2 个账号、1 份报名）要不要带到线上？ | 默认**不带**。这是本机测试数据，README 明确要求不能用它覆盖线上 |
| D3 | 管理员邀请码是否沿用线上现有的？ | 默认沿用，不修改 |

### E. 你可以直接回答的几件小事

- 服务器上现在这个站点是谁在跑？（systemd 服务 / `pm2` / 手工 `npm start` / `screen`）
- 你希望什么时候发布？（发布期间站点会中断几秒，正在填报名表的学生会受影响）

### 我不需要的东西

不需要你的 Mac 登录密码、不需要 DeepSeek 账号密码、不需要数据库文件内容、
不需要学生报名资料原文。上面清单之外的任何密钥都不要主动发。

---

## 2. 我会怎么做（你只需点头）

1. 登录服务器，把现状摸清楚（Node 版本、磁盘、内存、现有服务怎么起的、Nginx 配置、安全组）。
2. 用 `deploy/provision-ubuntu.sh` 装齐 Node 24 / Nginx / 构建工具，建好目录（幂等，不会破坏现有数据）。
3. `deploy/preflight.sh` 体检，确认数据库可读、凭据权限正确、磁盘够用。
4. `deploy/upload-from-mac.sh --go` 把源码同步上去（**不会覆盖服务器上的 `.env.local`，不会传 `node_modules`**）。
5. `deploy/deploy.sh` 在服务器上发布：**先备份数据 → 安装依赖 → 构建 → 装 Harness 运行时 → 重启 → 自检**。
   任何一步失败自动回滚到发布前状态。
6. 用浏览器实际验证：登录、注册、学生提交报名、附件上传、管理员 AI 初评跑一次真实结果。
7. 把 Nginx 配好（含 16 MB 上传上限和 300 秒超时），本次用 IP + HTTP 形态，不申请证书。
8. 实测外网能不能打开。如果 80 端口被腾讯云拦，切备用端口 8080 并同步改 `APP_ORIGIN`。

---

## 3. 三个必踩的坑（已经写进配置，列出来让你心里有数）

1. **登录后又退出** → 本次是 IP + HTTP，所以必须有 `AUTH_ALLOW_HTTP=true`；另外 `APP_ORIGIN` 要和地址栏一字不差
   （走 80 写 `http://IP` 不带端口，走 8080 写 `http://IP:8080` 必须带端口）。
   这两个值少一个或写错一个，表现都是登录坏掉，但报错不一样：
   少了 `AUTH_ALLOW_HTTP` 是「登录成功后跳回登录页」，`APP_ORIGIN` 对不上是「请求来源无效」。
2. **上传大附件失败** → Nginx 默认 `client_max_body_size` 只有 1 MB，报名附件上限是 10 MB，必须调到 16 MB。
3. **AI 评审转圈然后报错** → 三个可能：Harness 运行时入口路径不对、凭据文件权限不是 600、服务器到模型上游不通。
   `npm run test:harness` 会直接告诉你是哪一个。

另外：**3001 端口不要对公网开放**，只让 Nginx 从本机转发。腾讯云安全组只需放行 `22` 和 `80`
（若 80 被拦，再加 `8080`）。

---

## 4. 手工执行（如果你想自己敲）

```bash
# ① 服务器初始化（仅第一次）
sudo bash /home/ubuntu/jia-recruitment/deploy/provision-ubuntu.sh

# ② 在服务器创建 .env.local（参照 deploy/.env.production.example 填）
nano /home/ubuntu/jia-recruitment/.env.local
chmod 600 /home/ubuntu/jia-recruitment/.env.local

# ③ 从 Mac 传源码（先演练，再执行）
SERVER=ubuntu@你的IP SSH_KEY=~/Downloads/你的私钥.pem bash deploy/upload-from-mac.sh
SERVER=ubuntu@你的IP SSH_KEY=~/Downloads/你的私钥.pem bash deploy/upload-from-mac.sh --go

# ④ 服务器发布
ssh -i ~/Downloads/你的私钥.pem ubuntu@你的IP
cd /home/ubuntu/jia-recruitment
bash deploy/preflight.sh      # 体检
bash deploy/deploy.sh         # 发布
```

---

## 5. 回滚与备份

- 每次发布前，`deploy/deploy.sh` 自动做三件事：把 SQLite 快照到 `~/jia-backups/predeploy-<时间>/`、
  复制一份 `.env.local`、把 `node_modules` 和 `.next` 改名成 `.prev-<时间>` 作为即时回滚点。
- 构建或重启失败 → 自动还原，服务回到发布前状态，并以非 0 退出码结束（不会假装成功）。
- 发布成功后旧的 `.prev-*` 会被删除，14 天前的 `predeploy-*` 自动清理。
- 日常备份继续用你已有的 `scripts/backup-server.py`。

回滚逻辑有自带回归测试，改完 `deploy.sh` 后可以随时验证（用假命令在临时目录里跑，不碰真实数据）：

```bash
bash deploy/selftest-rollback.sh "$PWD"
```

它会验证四个场景：构建失败必须回滚且退出码非 0、数据备份确实生成、
AI 自检失败时保留可用站点并返回退出码 3、全部成功时清掉快照。

---

## 6. 常见故障对照

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| 页面 502 Bad Gateway | Next 进程没起来 | 本站没有 Nginx；直接看 `journalctl -u jia -n 80 --no-pager` |
| 本机 curl 200，外网打不开 | 腾讯云安全组没放行 3001 | 控制台加入站规则 TCP 3001（ufw 已放行，安全组是另一层） |
| 登录成功但立刻退出 | Cookie 带 Secure 但走 HTTP | 配 HTTPS，或 `APP_ORIGIN=http://IP:端口` + `AUTH_ALLOW_HTTP=true` |
| 登录/注册报「请求来源无效」 | `APP_ORIGIN` 与地址栏不一致 | 改成完全一致（协议、主机、端口；走 80 才省略端口） |
| 上传返回 413 | 反代上传上限太小 | 本站未用 Nginx，直连不存在这个限制；将来加反代时设 `client_max_body_size 16m` |
| AI 报 `AUTH` | 没有可用凭据 | 见「还差什么」第 2 条，然后 `npm run test:harness` |
| AI 报 `EXITED` | Harness 运行时版本或路径不对 | `bash deploy/preflight.sh`；确认 `DEEPSEEK_HARNESS_CLI_PATH` 指向项目内 `harness/` |
| 构建报 `JavaScript heap out of memory` | 内存只有 1.9 GB，且构建是冷缓存 | `deploy.sh` 已设 `NODE_OPTIONS=--max-old-space-size=2048`；确认服务器有 4 GB swap（`free -h`） |
| 构建报 zod 等第三方 `.test.ts` 类型错误 | 回滚快照目录留在了项目里，被 tsc 一起扫 | 快照必须在项目外：`ROLLBACK_DIR`，默认 `~/.jia-rollback` |
| `EADDRINUSE` | 3001 被别的进程占了 | `ss -ltnp \| grep 3001`，注意 Docker 容器的内部端口不算占用 |

---

## 7. 部署完成后我会交给你的东西

- 可访问地址、管理员入口、学生入口
- 这次发布改动了什么（本次是：Harness 运行时改为项目自带并锁定 0.1.5-rc.1）
- 备份文件位置和回滚命令
- Nginx 与 systemd 的实际配置路径
- 下次你自己更新的完整命令（一条 `upload-from-mac.sh --go`）
