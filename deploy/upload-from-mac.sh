#!/usr/bin/env bash
# 在你自己的 Mac 上运行：把源码同步到服务器，然后在服务器上发布。
#
#   先演练（只看会传什么，什么都不改）：
#     bash deploy/upload-from-mac.sh
#   确认没问题再真跑：
#     bash deploy/upload-from-mac.sh --go
#
# 需要三个变量（可以通过环境变量传，也可以直接改下面的默认值）：
#   SERVER   登录目标，例如 ubuntu@123.45.67.89
#   SSH_KEY  SSH 私钥文件，例如 ~/Downloads/tencent.pem（用密码登录时留空）
#   APP_DIR  服务器上的项目目录，默认 /home/ubuntu/jia-recruitment
set -euo pipefail

SERVER="${SERVER:-ubuntu@CHANGE_ME}"
SSH_KEY="${SSH_KEY:-}"
SSH_PORT="${SSH_PORT:-22}"
APP_DIR="${APP_DIR:-/home/ubuntu/jia-recruitment}"

GO=0
SYNC_ONLY=0
for arg in "$@"; do
  case "$arg" in
    --go) GO=1 ;;
    --sync-only) GO=1; SYNC_ONLY=1 ;;
    *) echo "未知参数：$arg" >&2; exit 64 ;;
  esac
done

if [[ "$SERVER" == *"CHANGE_ME"* ]]; then
  echo "请先设置 SERVER，例如：SERVER=ubuntu@123.45.67.89 bash deploy/upload-from-mac.sh" >&2
  exit 64
fi

SSH_OPTS=(-p "$SSH_PORT" -o ConnectTimeout=15)
if [[ -n "$SSH_KEY" ]]; then
  SSH_OPTS+=(-i "$SSH_KEY")
fi

cd "$(dirname "${BASH_SOURCE[0]}")/.."

RSYNC_ARGS=(
  -az --human-readable
  # 只传源码。这些全都不传：
  --exclude='.git/'           # 版本库元数据，服务器不需要，也没必要传上去
  --exclude='node_modules/'
  --exclude='.next/'
  --exclude='.local/'
  --exclude='harness/node_modules/'
  --exclude='*.prev-*'
  --exclude='.env.local'      # 服务器自己的环境文件，绝不能被本地覆盖
  --exclude='.env*.local'
  --exclude='.DS_Store'
  --exclude='*.sqlite'
  --exclude='*.db'
  --exclude='*.tsbuildinfo'   # 本地增量构建缓存，别覆盖服务器自己的
  --exclude='outputs/'        # 本地导出的名单、截图等，含个人信息，不上服务器
  --exclude='.workbuddy/'     # 本地工作笔记，不上服务器
  -e "ssh ${SSH_OPTS[*]}"
)

# 本地数据库不能被传上去：它含账号和密码哈希，而且线上要保留自己的库。
# AUTH_DB_PATH 可能是相对路径（例如 "20070606"，没有扩展名），所以按配置里的
# 实际值精确排除，而不是靠 *.sqlite 这种通配。
LOCAL_DB="$(grep -E '^AUTH_DB_PATH=' .env.local 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"'"'"'')"
if [[ -n "$LOCAL_DB" && "$LOCAL_DB" != /* ]]; then
  RSYNC_ARGS+=(--exclude="$LOCAL_DB")
  echo "本地数据库已排除，不会上传：$LOCAL_DB"
fi

echo "目标：$SERVER:$APP_DIR （SSH 端口 ${SSH_PORT}）"
if [[ -n "$SSH_KEY" ]]; then
  echo "私钥：$SSH_KEY"
fi
echo

if [[ "$GO" -eq 0 ]]; then
  echo "== 演练模式：下面列出会被传输/更新的文件，不会改动服务器 =="
  echo
  rsync "${RSYNC_ARGS[@]}" --dry-run --itemize-changes ./ "$SERVER:$APP_DIR/" | head -60
  echo
  echo "…（只显示前 60 行）"
  echo
  echo "确认无误后运行：bash deploy/upload-from-mac.sh --go"
  exit 0
fi

echo "== 0/3 测试 SSH 连接 =="
ssh "${SSH_OPTS[@]}" "$SERVER" "echo '连接成功：'\$(whoami)@\$(hostname); echo '项目目录：'; ls -ld $APP_DIR 2>/dev/null || echo '  还不存在，本次会创建'"

echo
echo "== 1/3 同步源码 =="
ssh "${SSH_OPTS[@]}" "$SERVER" "mkdir -p $APP_DIR"
rsync "${RSYNC_ARGS[@]}" --itemize-changes ./ "$SERVER:$APP_DIR/" | tail -25

echo
echo "== 2/3 确认服务器环境文件没被动过 =="
ssh "${SSH_OPTS[@]}" "$SERVER" "test -f $APP_DIR/.env.local && echo '.env.local 仍在（未被覆盖）' || echo '提示：服务器还没有 .env.local，请先创建，参照 deploy/.env.production.example'"

if [[ "$SYNC_ONLY" -eq 1 ]]; then
  echo
  echo "只同步（--sync-only），没有发布。发布请再运行：bash deploy/upload-from-mac.sh --go"
  exit 0
fi

echo
echo "== 3/3 在服务器上发布 =="
ssh "${SSH_OPTS[@]}" "$SERVER" "cd $APP_DIR && bash deploy/deploy.sh"

echo
echo "发布流程结束。用浏览器打开你的站点验证登录和附件上传。"
