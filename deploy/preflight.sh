#!/usr/bin/env bash
# 部署前体检：只读检查，不改任何东西。服务器上运行：
#   bash deploy/preflight.sh
# 任何一项 [FAIL] 都会以非 0 退出。
set -uo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
DATA_DIR="${DATA_DIR:-$HOME/jia-data}"
SERVICE="${SERVICE:-jia}"
PORT="${PORT:-3001}"

fail=0
ok()   { printf '\033[32m[ OK ]\033[0m %s\n' "$*"; }
bad()  { printf '\033[31m[FAIL]\033[0m %s\n' "$*"; fail=1; }
warn() { printf '\033[33m[WARN]\033[0m %s\n' "$*"; }

echo "体检目录：$APP_DIR"
echo

# 权限读取兼容 Linux(GNU stat) 和 macOS(BSD stat)
perm_of() {
  stat -c '%a' "$1" 2>/dev/null || stat -f '%Lp' "$1" 2>/dev/null || echo '?'
}

# --- 运行时 ---
if command -v node >/dev/null; then
  v="$(node -v)"
  if node -e 'process.exit(Number(process.versions.node.split(".")[0])<24?1:0)'; then ok "Node $v"; else bad "Node $v 低于要求的 24"; fi
else
  bad "没有 node"
fi
command -v npm >/dev/null && ok "npm $(npm -v)" || bad "没有 npm"

# --- 环境文件 ---
if [[ -f .env.local ]]; then
  ok ".env.local 存在"
  perm="$(perm_of .env.local)"
  [[ "$perm" == "600" ]] && ok ".env.local 权限 600" || warn ".env.local 权限是 ${perm}，建议 chmod 600"
else
  bad "缺 .env.local"
fi

env_get() { grep -E "^$1=" .env.local 2>/dev/null | head -1 | cut -d= -f2- ; }

ORIGIN="$(env_get APP_ORIGIN)"
ALLOW_HTTP="$(env_get AUTH_ALLOW_HTTP)"
if [[ -z "$ORIGIN" ]]; then
  bad "APP_ORIGIN 未设置。本机 localhost 开发可以留空，但服务器上必须显式设置成浏览器实际访问的来源，否则登录/上传报 403 请求来源无效"
elif [[ "$ORIGIN" == https://* ]]; then
  ok "APP_ORIGIN=${ORIGIN}（HTTPS）"
else
  if [[ "$ALLOW_HTTP" == "true" ]]; then
    warn "APP_ORIGIN=$ORIGIN 是明文 HTTP，AUTH_ALLOW_HTTP=true —— 仅限临时使用，尽早配 HTTPS"
  else
    bad "APP_ORIGIN=$ORIGIN 是明文 HTTP 但没有 AUTH_ALLOW_HTTP=true：登录 Cookie 带 Secure，浏览器不会保存，表现为登录后立刻退出"
  fi
fi
[[ -n "$(env_get ADMIN_INVITE_CODE)" ]] && ok "ADMIN_INVITE_CODE 已设置" || warn "ADMIN_INVITE_CODE 为空：无法注册新管理员"

# --- 数据 ---
DB="$(env_get AUTH_DB_PATH)"; DB="${DB:-$APP_DIR/.local/auth.sqlite}"
UP="$(env_get APPLICATION_UPLOAD_DIR)"; UP="${UP:-$APP_DIR/.local/uploads}"
if [[ -f "$DB" ]]; then
  ok "数据库存在：${DB}（$(du -h "$DB" | cut -f1)）"
  python3 - "$DB" <<'PY' && ok "数据库可读且完整性正常" || bad "数据库无法读取或已损坏"
import sqlite3, sys
with sqlite3.connect(f'file:{sys.argv[1]}?mode=ro', uri=True) as c:
    c.execute('select count(*) from users').fetchone()
    if c.execute('pragma integrity_check').fetchone()[0] != 'ok':
        raise SystemExit(1)
PY
else
  warn "数据库还不存在：${DB}（首次部署正常）"
fi
[[ -d "$UP" ]] && ok "附件目录：${UP}（$(find "$UP" -type f 2>/dev/null | wc -l) 个文件）" || warn "附件目录不存在：$UP"
[[ -w "$(dirname "$DB")" ]] && ok "数据目录可写" || bad "数据目录不可写：$(dirname "$DB")"

# --- Harness ---
CLI="$(env_get DEEPSEEK_HARNESS_CLI_PATH)"
EXPECT="$APP_DIR/harness/node_modules/@deepseek-ai/dsh/lib/bin.js"
if [[ -z "$CLI" ]]; then
  bad "DEEPSEEK_HARNESS_CLI_PATH 未设置"
elif [[ ! -f "$CLI" ]]; then
  bad "DEEPSEEK_HARNESS_CLI_PATH 指向的文件不存在：$CLI"
else
  ok "Harness CLI：$CLI"
  [[ "$CLI" == "$EXPECT" ]] || warn "不是项目自带的运行时（建议：${EXPECT}）"
fi
[[ -n "$(env_get DEEPSEEK_HARNESS_MODEL)" ]] && ok "模型：$(env_get DEEPSEEK_HARNESS_MODEL)" || bad "DEEPSEEK_HARNESS_MODEL 未设置"

CRED="$(env_get DEEPSEEK_HARNESS_CREDENTIALS_PATH)"
KEY="$(env_get DEEPSEEK_HARNESS_API_KEY)"
# 不填 CRED 时，运行时会退回默认的 ~/.dsh/.credentials.yaml，体检要认这个默认值。
[[ -z "$CRED" ]] && CRED="$HOME/.dsh/.credentials.yaml"
if [[ -n "$KEY" ]]; then
  ok "使用 .env.local 中的 DEEPSEEK_HARNESS_API_KEY"
elif [[ -f "$CRED" ]]; then
  p="$(perm_of "$CRED")"
  ok "凭据文件：$CRED"
  [[ "$p" == "600" ]] && ok "凭据文件权限 600" || bad "凭据文件权限是 ${p}，必须是 600（插件会拒绝加载其他用户可读的文件）"
  grep -q 'DEEPSEEK_API_KEY' "$CRED" && ok "凭据文件里有 DEEPSEEK_API_KEY" || bad "凭据文件里没有 DEEPSEEK_API_KEY"
else
  bad "找不到凭据文件（${CRED}），也没有 DEEPSEEK_HARNESS_API_KEY"
fi
[[ -d harness/node_modules ]] && ok "harness/node_modules 已安装（$(du -sh harness/node_modules | cut -f1)）" || bad "harness/node_modules 缺失，先 cd harness && npm install"

# --- 构建产物与磁盘 ---
[[ -d .next/BUILD_ID || -f .next/BUILD_ID ]] && ok "已有构建产物 .next" || warn "还没有 .next，需要先 npm run build"
avail=$(df -Pk "$APP_DIR" | awk 'NR==2{print $4}')
avail_h=$(df -h "$APP_DIR" | awk 'NR==2{print $4}')
[[ "$avail" -ge 3145728 ]] && ok "可用空间 $avail_h" || bad "可用空间只有 ${avail_h}，构建 + 回滚需要 3 GB 以上"

# --- 服务与端口 ---
# 不要写 `systemctl list-unit-files | grep -q`：grep 提前退出会让 systemctl 收到
# SIGPIPE（141），配合 set -o pipefail 会把"存在"误判成"不存在"。
if systemctl cat "$SERVICE" >/dev/null 2>&1 || [[ -f "/etc/systemd/system/$SERVICE.service" ]]; then
  state="$(systemctl is-active "$SERVICE" 2>/dev/null || true)"
  case "$state" in
    active) ok "$SERVICE.service 运行中" ;;
    *) warn "$SERVICE.service 状态：${state:-未知}" ;;
  esac
else
  warn "没有 $SERVICE.service，先运行 sudo bash deploy/provision-ubuntu.sh"
fi
# 端口检查优先用 ss（Linux）；macOS 没有 ss，退回 lsof，都没有就以 HTTP 探测为准。
if command -v ss >/dev/null 2>&1; then
  if ss -ltnp 2>/dev/null | grep -c ":$PORT " >/dev/null; then
    ok "端口 $PORT 已监听"
    ss -ltnp 2>/dev/null | grep ":$PORT " | head -3
  else
    warn "端口 $PORT 没有监听"
  fi
elif command -v lsof >/dev/null 2>&1; then
  if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    ok "端口 $PORT 已监听（lsof）"
  else
    warn "端口 $PORT 没有监听"
  fi
fi
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$PORT/login" || true)
[[ "$code" == "200" ]] && ok "本机 http://127.0.0.1:$PORT/login → 200" || warn "本机 /login 返回 ${code:-无响应}"

# --- Nginx ---
if command -v nginx >/dev/null; then
  if sudo -n nginx -t >/dev/null 2>&1 || nginx -t >/dev/null 2>&1; then ok "nginx 配置语法正确"; else warn "nginx -t 未通过（可能需要 sudo 才能读取证书）"; fi
  grep -rqs 'client_max_body_size' /etc/nginx/sites-enabled/ && ok "nginx 设置了 client_max_body_size" || warn "nginx 未设置 client_max_body_size，上传大附件会 413"
else
  warn "没有安装 nginx"
fi

echo
if [[ "$fail" -eq 0 ]]; then
  printf '\033[32m体检通过。\033[0m 下一步：bash deploy/deploy.sh\n'
else
  printf '\033[31m体检未通过，先修上面标 [FAIL] 的项。\033[0m\n'
fi
exit "$fail"
