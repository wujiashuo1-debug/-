#!/usr/bin/env bash
# 一次性服务器初始化（Ubuntu 22.04 / 24.04，腾讯云）。
# 用法：
#   sudo bash deploy/provision-ubuntu.sh                      # 只装 Node + 建目录 + 装服务
#   sudo bash deploy/provision-ubuntu.sh --open-port 3001      # 顺便放行 ufw 端口
#   sudo bash deploy/provision-ubuntu.sh --with-nginx          # 额外装 nginx（可选，默认不装）
#
# 为什么默认不装 nginx：本机 80 端口已经被另一个 Docker 容器（party-games）占用，
# 直接让 nginx 去抢 80 会互相打架；本方案改为让 Next.js 直接监听 3001。
# 幂等：可以重复执行，不会破坏已有数据，也不会动别人的容器。
set -euo pipefail

APP_DIR=${APP_DIR:-/home/ubuntu/jia-recruitment}
DATA_DIR=${DATA_DIR:-/home/ubuntu/jia-data}
BACKUP_DIR=${BACKUP_DIR:-/home/ubuntu/jia-backups}
SERVICE_USER=${SERVICE_USER:-ubuntu}
APP_PORT=${APP_PORT:-3001}

WITH_NGINX=0
OPEN_PORT=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --with-nginx) WITH_NGINX=1; shift ;;
    --open-port) OPEN_PORT="${2:-}"; [[ -n "$OPEN_PORT" ]] || { echo "--open-port 需要端口号" >&2; exit 64; }; shift 2 ;;
    *) echo "未知参数：$1" >&2; exit 64 ;;
  esac
done

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[31m失败：%s\033[0m\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "请用 sudo 运行：sudo bash deploy/provision-ubuntu.sh"
command -v apt-get >/dev/null || die "这个脚本只支持 Ubuntu / Debian。"

say "1/7 安装系统依赖（构建 Node 原生模块需要 make/g++）"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
PKGS="curl ca-certificates gnupg rsync git build-essential python3"
if [[ "$WITH_NGINX" -eq 1 ]]; then PKGS="$PKGS nginx"; fi
apt-get install -y -qq $PKGS

if [[ "$WITH_NGINX" -eq 1 ]]; then
  echo "注意：本机 80 端口被 Docker 占用。装好 nginx 后请立刻把 /etc/nginx/sites-enabled/default 里的"
  echo "      listen 80 改成别的端口（例如 8080），否则 nginx 起不来。本次不使用 nginx。"
fi

say "2/7 检查 Node.js 版本（本项目要求 >= 24）"
need_node_major=24
if command -v node >/dev/null; then
  current="$(node -p 'process.versions.node')"
  current_major="${current%%.*}"
else
  current_major=0
fi
if [[ "$current_major" -lt "$need_node_major" ]]; then
  echo "当前 Node: ${current:-未安装}，安装 Node ${need_node_major}.x（NodeSource）"
  curl -fsSL "https://deb.nodesource.com/setup_${need_node_major}.x" | bash -
  apt-get install -y -qq nodejs
fi
node -v
node -e 'const m=Number(process.versions.node.split(".")[0]); if(m<24){console.error("Node 版本过低");process.exit(1)}'
echo "Node 版本合格：$(node -v)"

say "3/7 建立目录（数据目录在项目之外，重新部署不会碰到它）"
install -d -m 700 -o "$SERVICE_USER" -g "$SERVICE_USER" "$APP_DIR"
install -d -m 700 -o "$SERVICE_USER" -g "$SERVICE_USER" "$DATA_DIR"
install -d -m 700 -o "$SERVICE_USER" -g "$SERVICE_USER" "$DATA_DIR/uploads"
install -d -m 700 -o "$SERVICE_USER" -g "$SERVICE_USER" "$BACKUP_DIR"
ls -ld "$APP_DIR" "$DATA_DIR" "$DATA_DIR/uploads" "$BACKUP_DIR"

say "4/7 检查 swap（小内存机器构建 Next 会 OOM）"
mem_mb=$(free -m | awk 'NR==2{print $2}')
swap_mb=$(free -m | awk 'NR==3{print $2}')
echo "内存 ${mem_mb} MB / swap ${swap_mb} MB"
if [[ "$mem_mb" -lt 3072 && "$swap_mb" -lt 4096 ]]; then
  if swapon --show | grep -q swap2; then
    echo "已有 /swap2.img，跳过"
  else
    echo "内存偏小，补一个 4 GB swap（构建与 AI 子进程都用得上）"
    fallocate -l 4G /swap2.img
    chmod 600 /swap2.img
    mkswap /swap2.img >/dev/null
    swapon /swap2.img
    grep -q swap2 /etc/fstab || echo "/swap2.img none swap sw 0 0" >> /etc/fstab
    echo "已新增 4 GB swap 并写入 fstab（重启后保留）"
  fi
fi
free -h

say "5/7 收紧凭据文件权限"
if [[ -f "$DATA_DIR/harness-credentials.yaml" ]]; then
  chown "$SERVICE_USER:$SERVICE_USER" "$DATA_DIR/harness-credentials.yaml"
  chmod 600 "$DATA_DIR/harness-credentials.yaml"
  echo "已设为 600：$DATA_DIR/harness-credentials.yaml"
else
  echo "还没有 $DATA_DIR/harness-credentials.yaml —— AI 评审需要它，或改用 .env.local 里的 DEEPSEEK_HARNESS_API_KEY"
fi
if [[ -f "$APP_DIR/.env.local" ]]; then
  chown "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/.env.local"
  chmod 600 "$APP_DIR/.env.local"
  echo "已设为 600：$APP_DIR/.env.local"
fi

say "6/7 安装 systemd 服务"
if [[ -f "$APP_DIR/deploy/jia.service" ]]; then
  sed -e "s#/home/ubuntu/jia-recruitment#$APP_DIR#g" \
      -e "s#^User=ubuntu#User=$SERVICE_USER#" \
      -e "s#^Group=ubuntu#Group=$SERVICE_USER#" \
      -e "s#--port 3001#--port $APP_PORT#" \
      -e "s#^Environment=PORT=3001#Environment=PORT=$APP_PORT#" \
      "$APP_DIR/deploy/jia.service" > /etc/systemd/system/jia.service
  systemctl daemon-reload
  systemctl enable jia >/dev/null
  echo "已注册 jia.service（监听 ${APP_PORT}）并设为开机自启"
else
  echo "还没上传源码，跳过。同步源码后重新运行本脚本即可。"
fi

say "7/7 防火墙"
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -c 'Status: active' >/dev/null; then
  if [[ -n "$OPEN_PORT" ]]; then
    ufw allow "$OPEN_PORT/tcp" >/dev/null 2>&1 || true
    echo "已放行 ufw $OPEN_PORT/tcp"
  else
    echo "ufw 是开启的，默认拒绝入站。要让外网访问，请加 --open-port ${APP_PORT}，或手动："
    echo "  sudo ufw allow $APP_PORT/tcp"
  fi
  echo "--- 当前规则 ---"
  ufw status | head -15
  echo
  echo "提醒：ufw 之外还有腾讯云【安全组】，那是另一层防火墙，只能在控制台改。"
  echo "      80 端口之所以能访问，是因为 Docker 直接写了 iptables 绕过了 ufw。"
else
  echo "ufw 未启用（或未安装）。"
fi

echo
df -h "$APP_DIR" | tail -1
free -h | head -2
cat <<EOF

初始化完成。接下来：
  1) 本地同步源码：bash deploy/upload-from-mac.sh --go
  2) 服务器上创建 .env.local（参照 deploy/.env.production.example）
  3) 服务器上发布：bash $APP_DIR/deploy/deploy.sh
EOF
