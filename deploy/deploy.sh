#!/usr/bin/env bash
# 服务器端发布脚本。在项目根目录运行：
#   bash deploy/deploy.sh
# 可重复执行。任何一步失败都会自动回滚到发布前的样子。
#
#   bash deploy/deploy.sh --no-ai      跳过发布后的 AI 自检
#   bash deploy/deploy.sh --skip-backup  跳过数据备份（不建议）
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

DATA_DIR="${DATA_DIR:-$HOME/jia-data}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/jia-backups}"
# 回滚快照放在项目目录之外：项目内的 node_modules.prev-xxx 会被 tsc 扫描并拖垮构建。
ROLLBACK_DIR="${ROLLBACK_DIR:-$HOME/.jia-rollback}"
SERVICE="${SERVICE:-jia}"
PORT="${PORT:-3001}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

RUN_AI_CHECK=1
RUN_BACKUP=1
for arg in "$@"; do
  case "$arg" in
    --no-ai) RUN_AI_CHECK=0 ;;
    --skip-backup) RUN_BACKUP=0 ;;
    *) echo "未知参数：$arg" >&2; exit 64 ;;
  esac
done

say() { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33m警告：%s\033[0m\n' "$*"; }
die() { printf '\n\033[31m失败：%s\033[0m\n' "$*" >&2; exit 1; }

[[ -f package.json ]] || die "请在项目根目录运行（当前：${APP_DIR}）"
[[ -f .env.local ]] || die "缺少 $APP_DIR/.env.local（参照 deploy/.env.production.example）"

# ---------- 1. 环境检查 ----------
say "1/8 环境检查"
node -e 'const m=Number(process.versions.node.split(".")[0]); if(m<24){console.error("需要 Node >= 24，当前 "+process.version);process.exit(1)}'
echo "Node：$(node -v)"
echo "目录：$APP_DIR"
if sudo -n true 2>/dev/null; then
  echo "sudo：免密可用"
else
  warn "sudo 需要密码。请直接用交互式终端登录服务器后运行本脚本；通过 ssh 非交互执行会卡在密码提示。"
fi

env_get() { grep -E "^$1=" .env.local 2>/dev/null | head -1 | cut -d= -f2- ; }
DB_PATH="$(env_get AUTH_DB_PATH)"; DB_PATH="${DB_PATH:-$APP_DIR/.local/auth.sqlite}"
UP_DIR="$(env_get APPLICATION_UPLOAD_DIR)"; UP_DIR="${UP_DIR:-$APP_DIR/.local/uploads}"
CLI_PATH="$(env_get DEEPSEEK_HARNESS_CLI_PATH)"
MODEL="$(env_get DEEPSEEK_HARNESS_MODEL)"
ORIGIN="$(env_get APP_ORIGIN)"
echo "数据库：$DB_PATH"
echo "附件：  $UP_DIR"

[[ -n "$ORIGIN" ]] || warn "APP_ORIGIN 为空。生产环境必须显式设置成浏览器实际访问的来源，否则登录会 403「请求来源无效」。"
if [[ "$(env_get AUTH_ALLOW_HTTP)" != "true" ]] && [[ "$ORIGIN" != https://* ]]; then
  warn "APP_ORIGIN 不是 https，且 AUTH_ALLOW_HTTP 不是 true。生产模式下登录 Cookie 带 Secure，明文 HTTP 访问会表现为“登录成功但立刻退出”。"
fi

avail_kb=$(df -Pk "$APP_DIR" | awk 'NR==2{print $4}')
[[ "$avail_kb" -ge 3145728 ]] || die "可用空间不足 3 GB（当前 $(df -h "$APP_DIR" | awk 'NR==2{print $4}')），构建与回滚快照都需要空间。"

# ---------- 2. 数据备份 ----------
if [[ "$RUN_BACKUP" -eq 1 ]]; then
  say "2/8 备份数据（数据库 + 附件清单 + 环境文件）"
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  DEST="$BACKUP_DIR/predeploy-$STAMP"
  mkdir -p "$DEST" && chmod 700 "$DEST"
  if [[ -f "$DB_PATH" ]]; then
    python3 - "$DB_PATH" "$DEST/auth.sqlite" <<'PY'
import sqlite3, sys
src, dst = sys.argv[1], sys.argv[2]
with sqlite3.connect(f'file:{src}?mode=ro', uri=True) as s, sqlite3.connect(dst) as d:
    s.backup(d)
print('数据库快照完成')
PY
    chmod 600 "$DEST/auth.sqlite"
  else
    warn "数据库文件不存在（${DB_PATH}），跳过快照。首次部署属正常情况。"
  fi
  if [[ -d "$UP_DIR" ]]; then
    find "$UP_DIR" -type f | wc -l | awk '{print "附件文件数："$1}'
  fi
  cp -p .env.local "$DEST/env.local"
  chmod 600 "$DEST/env.local"
  echo "备份目录：$DEST"
else
  say "2/8 已跳过数据备份（--skip-backup）"
fi

# ---------- 3. 给 node_modules 和 .next 做可回滚快照（rename，几乎瞬时） ----------
say "3/8 建立回滚点"
# 快照必须放在项目目录之外，绝不能叫 node_modules.prev-xxx 放在项目里：
# tsconfig 只 exclude 了 "node_modules"，一旦快照留在项目内，next build 的类型检查
# 会把快照里的第三方源码（zod 自带的 *.test.ts 等）一起扫，既报错又吃光内存
# （实测 "JavaScript heap out of memory"）。
SNAP_DIR="$ROLLBACK_DIR/$STAMP"
mkdir -p "$SNAP_DIR"
# 注意：不要写 `[[ -d x ]] && mv ...`。在 set -e 下这个表达式的返回值是 1，
# 目录不存在时（首次部署）会让整个脚本静默退出。
if [[ -d node_modules ]]; then mv node_modules "$SNAP_DIR/node_modules"; fi
if [[ -d .next ]]; then mv .next "$SNAP_DIR/.next"; fi
echo "回滚点：${SNAP_DIR}（node_modules：$([[ -d "$SNAP_DIR/node_modules" ]] && echo 有 || echo 无)，.next：$([[ -d "$SNAP_DIR/.next" ]] && echo 有 || echo 无)）"

restore() {
  # 回滚路径必须绝对健壮：任何一步失败都不能中断回滚本身。
  # 但必须在子 shell 里关掉 errexit —— 在 ERR trap 里直接 `set +e` 会顺带
  # 关掉父 shell 的 errexit，导致回滚之后脚本继续往下跑并返回 0，
  # 让一次失败的发布看起来像成功。子 shell 的设置不会外泄。
  (
    set +e
    printf '\n\033[31m发布失败，正在回滚…\033[0m\n'
    rm -rf node_modules
    if [[ -d "$SNAP_DIR/node_modules" ]]; then mv "$SNAP_DIR/node_modules" node_modules; fi
    rm -rf .next
    if [[ -d "$SNAP_DIR/.next" ]]; then mv "$SNAP_DIR/.next" .next; fi
    if systemctl is-enabled "$SERVICE" >/dev/null 2>&1; then
      sudo systemctl restart "$SERVICE" >/dev/null 2>&1 || systemctl restart "$SERVICE" >/dev/null 2>&1 || true
    fi
    printf '\033[31m已回到发布前的状态。日志：journalctl -u %s -n 80 --no-pager\033[0m\n' "$SERVICE" >&2
  )
  printf '\033[31m发布未完成。\033[0m\n' >&2
}
trap 'restore' ERR

# ---------- 4. 前端依赖 ----------
say "4/8 安装前端依赖（npm ci，按 package-lock.json）"
npm ci --no-audit --no-fund

# ---------- 5. 构建 ----------
say "5/8 构建生产包"
# 小内存机器（这台腾讯云是 1.9 GB）上 next build 会在 TypeScript 类型检查阶段 OOM：
# Node 在 2 GB 内存的机器上默认堆上限约 990 MB，实测直接 "JavaScript heap out of memory"。
# 1536 MB 也不够：回滚机制会把 .next 挪走，构建是冷的，类型检查要更多内存。
# 2048 MB 在冷构建下实测通过（29 秒），前提是服务器有足够 swap —— provision-ubuntu.sh
# 会在内存小于 3 GB 时自动补 4 GB swap。内存更大的机器可以直接设 NODE_OPTIONS 覆盖。
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=2048}"
echo "NODE_OPTIONS=$NODE_OPTIONS"
npm run build

# ---------- 6. Harness 运行时 ----------
say "6/8 准备 Harness 运行时（harness/ 自带，版本与 config/harness 对齐）"
if [[ -f harness/package.json ]]; then
  ( cd harness && npm install --no-audit --no-fund )
  EXPECT_CLI="$APP_DIR/harness/node_modules/@deepseek-ai/dsh/lib/bin.js"
  if [[ ! -f "$EXPECT_CLI" ]]; then
    warn "没找到 $EXPECT_CLI"
  elif [[ -n "$CLI_PATH" && "$CLI_PATH" != "$EXPECT_CLI" ]]; then
    warn ".env.local 里的 DEEPSEEK_HARNESS_CLI_PATH 指向别处：$CLI_PATH"
    warn "建议改成：$EXPECT_CLI"
  else
    echo "运行时入口正常：$EXPECT_CLI"
  fi
  [[ -n "$MODEL" ]] || warn "DEEPSEEK_HARNESS_MODEL 为空，AI 评审无法工作。"
else
  warn "缺 harness/package.json，跳过。AI 评审需要它。"
fi
chmod 600 .env.local 2>/dev/null || true

# ---------- 7. 重启并做健康检查 ----------
say "7/8 重启服务并检查"
# 不要写 `systemctl list-unit-files | grep -q`：grep 提前退出会让 systemctl 收到
# SIGPIPE（141），配合 set -o pipefail 会把"存在"误判成"不存在"。
if systemctl cat "$SERVICE" >/dev/null 2>&1 || [[ -f "/etc/systemd/system/$SERVICE.service" ]]; then
  sudo systemctl restart "$SERVICE" || systemctl restart "$SERVICE"
else
  die "没有 $SERVICE.service。先运行：sudo bash deploy/provision-ubuntu.sh"
fi

ok=0
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$PORT/login" || true)
  if [[ "$code" == "200" ]]; then ok=1; break; fi
  sleep 1
done
[[ "$ok" -eq 1 ]] || { journalctl -u "$SERVICE" -n 60 --no-pager || true; die "服务起来了但 /login 没有返回 200（最后一次：${code:-无响应}）"; }
echo "本机 /login 返回 200"

# ---------- 8. AI 自检 ----------
if [[ "$RUN_AI_CHECK" -eq 1 ]]; then
  say "8/8 AI 链路自检（真实调用模型，不含个人信息）"
  # 不能用管道判断退出码：管道的退出码永远是最后一个命令的，那样自检永远“通过”。
  mkdir -p .local
  set +e
  npm run test:harness > .local/harness-check.log 2>&1
  ai_rc=$?
  set -e
  tail -3 .local/harness-check.log || true
  if [[ "$ai_rc" -ne 0 ]]; then
    warn "AI 自检未通过（退出码 ${ai_rc}）。站点本身已上线，但 AI 评审会失败。"
    warn "完整日志：$APP_DIR/.local/harness-check.log"
    warn "排查顺序：DEEPSEEK_HARNESS_CLI_PATH 是否为项目内 harness 入口 → 凭据文件权限是否 600 且 Key 有效 → 服务器能否访问模型上游。"
    warn "先跑一次体检：bash deploy/preflight.sh"
    trap - ERR
    rm -rf "$SNAP_DIR" 2>/dev/null || true
    echo
    echo "站点已上线：$ORIGIN"
    echo "日志：journalctl -u $SERVICE -n 50 --no-pager"
    exit 3
  fi
  echo "AI 自检通过"
else
  say "8/8 已跳过 AI 自检（--no-ai）"
fi

# ---------- 清理回滚点 ----------
trap - ERR
rm -rf "$SNAP_DIR"
# 清理历史回滚点（保留最近 7 天）
find "$ROLLBACK_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +7 -exec rm -rf {} + 2>/dev/null || true
find "$BACKUP_DIR" -maxdepth 1 -type d -name 'predeploy-*' -mtime +14 -exec rm -rf {} + 2>/dev/null || true

printf '\n\033[32m发布完成。\033[0m\n'
echo "站点：$ORIGIN"
echo "日志：journalctl -u $SERVICE -f"
echo "备份：ls -1 $BACKUP_DIR"
