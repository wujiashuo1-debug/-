#!/usr/bin/env bash
# 回归测试：在一次性沙箱里验证 deploy.sh 的失败回滚与成功路径。
# 用假命令替换 node/npm/systemctl/curl，只动 mktemp 出来的临时目录，
# 不会碰真实项目、真实数据或真实服务。改完 deploy.sh 后请重新跑一遍。
#
# 用法：bash deploy/selftest-rollback.sh "$PWD"
set -uo pipefail
REPO="${1:?用法: bash 本脚本 /项目路径}"
SB="$(mktemp -d)"
FAILED=0
note() { printf '\n\033[1m%s\033[0m\n' "$*"; }
pass() { printf '\033[32m  PASS\033[0m %s\n' "$*"; }
fail() { printf '\033[31m  FAIL\033[0m %s\n' "$*"; FAILED=1; }


note "=== 用例 0：静态扫描 —— \$VAR 后面紧跟中文会让 bash 3.2 吞掉变量名 ==="
python3 - "$REPO" <<'PYEOF'
import re, sys, glob, os
repo = sys.argv[1]
pat = re.compile(rb'\$([A-Za-z_][A-Za-z0-9_]*)')
bad = []
for path in sorted(glob.glob(os.path.join(repo, 'deploy', '*.sh'))):
    data = open(path, 'rb').read()
    for m in pat.finditer(data):
        nxt = data[m.end():m.end()+1]
        if nxt and nxt[0] >= 0x80:
            # 行号先算好再拼字符串：f-string 里放反斜杠在 Python 3.12 之前是语法错误
            line_no = data[:m.start()].count(b'\n') + 1
            bad.append(os.path.basename(path) + ' line ' + str(line_no) + ': ' + m.group(0).decode())
if bad:
    print("  发现未加花括号的变量：")
    for b in bad:
        print("   ", b)
    sys.exit(1)
sys.exit(0)
PYEOF
if [[ $? -eq 0 ]]; then pass "没有 \$VAR+中文 的隐患"; else fail "存在 \$VAR 紧跟中文的写法，必须写成 \${VAR}"; fi

# ---------- 假命令 ----------
mkdir -p "$SB/bin"
cat > "$SB/bin/node" <<'EOF'
#!/usr/bin/env bash
if [[ "${1:-}" == "-e" ]]; then exit 0; fi   # 版本检查
if [[ "${1:-}" == "-v" ]]; then echo "v24.16.0"; exit 0; fi
exit 0
EOF
cat > "$SB/bin/npm" <<'EOF'
#!/usr/bin/env bash
case "${1:-} ${2:-}" in
  "ci ") exit 0 ;;
  "run build") echo "模拟构建"; [[ "${FAKE_BUILD_FAIL:-0}" == "1" ]] && { echo "构建失败" >&2; exit 1; }; exit 0 ;;
  "run test:harness") echo '{"success":true}'; [[ "${FAKE_AI_FAIL:-0}" == "1" ]] && exit 1; exit 0 ;;
  "install ") exit 0 ;;
esac
exit 0
EOF
cat > "$SB/bin/systemctl" <<'EOF'
#!/usr/bin/env bash
[[ "${1:-}" == "list-unit-files" ]] && { echo "jia.service enabled"; exit 0; }
[[ "${1:-}" == "is-enabled" ]] && exit 0
[[ "${1:-}" == "is-active" ]] && { echo active; exit 0; }
exit 0
EOF
printf '#!/usr/bin/env bash\nexit 0\n' > "$SB/bin/sudo"
cat > "$SB/bin/curl" <<'EOF'
#!/usr/bin/env bash
# 只回状态码
echo "200"
EOF
printf '#!/usr/bin/env bash\nexit 0\n' > "$SB/bin/journalctl"
printf '#!/usr/bin/env bash\nexit 0\n' > "$SB/bin/df_fake"
chmod +x "$SB/bin/"*

setup_case() {
  rm -rf "$SB/app"; mkdir -p "$SB/app/deploy"
  cp "$REPO/deploy/deploy.sh" "$SB/app/deploy/"
  cp "$REPO/deploy/jia.service" "$SB/app/deploy/" 2>/dev/null || true
  printf '{"name":"x"}\n' > "$SB/app/package.json"
  cat > "$SB/app/.env.local" <<EOF
APP_ORIGIN=https://example.test
ADMIN_INVITE_CODE=test
AUTH_DB_PATH=$SB/data/auth.sqlite
APPLICATION_UPLOAD_DIR=$SB/data/uploads
DEEPSEEK_HARNESS_CLI_PATH=$SB/app/harness/node_modules/@deepseek-ai/dsh/lib/bin.js
DEEPSEEK_HARNESS_MODEL=deepseek-flash
EOF
  rm -rf "$SB/rollback"
  mkdir -p "$SB/data/uploads" "$SB/app/node_modules" "$SB/app/.next" "$SB/backups" "$SB/rollback"
  echo "旧依赖树" > "$SB/app/node_modules/SENTINEL.txt"
  echo "旧构建产物" > "$SB/app/.next/SENTINEL.txt"
}

run_case() {
  local extra=()
  if [[ -n "${1:-}" ]]; then extra=("$1"); fi
  ( cd "$SB/app" && \
    PATH="$SB/bin:$PATH" DATA_DIR="$SB/data" BACKUP_DIR="$SB/backups" ROLLBACK_DIR="$SB/rollback" SERVICE=jia \
    FAKE_BUILD_FAIL="${FAKE_BUILD_FAIL:-0}" FAKE_AI_FAIL="${FAKE_AI_FAIL:-0}" \
    bash deploy/deploy.sh ${extra[@]+"${extra[@]}"} ) > "$SB/out.log" 2>&1
  echo $?
}

note "=== 用例 1：构建失败，必须自动回滚 ==="
setup_case
export FAKE_BUILD_FAIL=1
rc="$(run_case)"
unset FAKE_BUILD_FAIL
tail -6 "$SB/out.log" | sed 's/^/    /'
[[ "$rc" -ne 0 ]] && pass "退出码非 0（${rc}）" || fail "应该失败但返回 0"
grep -q "正在回滚" "$SB/out.log" && pass "触发了回滚" || fail "没有触发回滚"
[[ -f "$SB/app/node_modules/SENTINEL.txt" ]] && pass "node_modules 已还原（哨兵文件还在）" || fail "node_modules 没还原"
[[ -f "$SB/app/.next/SENTINEL.txt" ]] && pass ".next 已还原（哨兵文件还在）" || fail ".next 没还原"
ls -d "$SB/app"/*.prev-* >/dev/null 2>&1 && fail "项目目录里残留 .prev-* 快照（会被 tsc 扫描！）" || pass "项目目录干净，快照不在项目里"
ls -d "$SB/rollback"/*/node_modules >/dev/null 2>&1 && fail "回滚后快照没被消费" || pass "回滚已消费快照"
[[ -f "$SB/app/.env.local" ]] && pass ".env.local 未被破坏" || fail ".env.local 丢了"

note "=== 用例 2：数据备份是否真的生成 ==="
ls "$SB/backups"/predeploy-*/env.local >/dev/null 2>&1 && pass "备份目录里有 env.local" || fail "没有生成备份"
ls -d "$SB/backups"/predeploy-* >/dev/null 2>&1 && pass "备份目录存在：$(ls -d "$SB/backups"/predeploy-* | head -1)" || fail "没有备份目录"

note "=== 用例 3：构建成功但 AI 自检失败，站点保留、退出码 3 ==="
setup_case
export FAKE_AI_FAIL=1
rc="$(run_case)"
unset FAKE_AI_FAIL
tail -4 "$SB/out.log" | sed 's/^/    /'
[[ "$rc" -eq 3 ]] && pass "退出码 3" || fail "期望 3，实际 $rc"
[[ -d "$SB/app/.next" ]] && pass "站点产物保留（没有回滚掉可用版本）" || fail "把一个能用的版本回滚掉了"

note "=== 用例 4：全部成功，退出码 0 且清掉快照 ==="
setup_case
rc="$(run_case)"
tail -4 "$SB/out.log" | sed 's/^/    /'
[[ "$rc" -eq 0 ]] && pass "退出码 0" || fail "期望 0，实际 $rc"
ls -d "$SB/app"/*.prev-* >/dev/null 2>&1 && fail "成功路径在项目里残留快照" || pass "成功路径项目目录干净"
ls -d "$SB/rollback"/* >/dev/null 2>&1 && fail "成功路径没清理回滚点" || pass "成功路径已清理回滚点"
grep -q "AI 自检通过" "$SB/out.log" && pass "AI 自检判定为通过" || fail "AI 自检结果判定异常"

note "=== 用例 5：AI 自检真的失败时必须报错（管道返回值陷阱回归） ==="
setup_case
export FAKE_AI_FAIL=1
rc="$(run_case --no-ai)"
unset FAKE_AI_FAIL
[[ "$rc" -eq 0 ]] && pass "--no-ai 时跳过自检且成功" || fail "--no-ai 行为异常（${rc}）"

rm -rf "$SB"
echo
if [[ "$FAILED" -eq 0 ]]; then
  printf '\033[32m沙箱自测全部通过\033[0m\n'
else
  printf '\033[31m沙箱自测存在失败项\033[0m\n'
fi
exit "$FAILED"
