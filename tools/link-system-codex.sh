#!/usr/bin/env bash
# 把 DSH 的 Codex 插件指向系统级 codex CLI
#
# 背景：
#   @deepseek-ai/dsh-subagent-codex 依赖 @openai/codex@0.153.4，
#   该版本的可访问模型目录里没有 gpt-6.2-sol，子代理会以
#   `stage: turn / category: product-error`（底层是 HTTP 400
#   model_not_found）失败。
#
#   插件只做 `node <pkg>/bin/codex.js app-server --stdio`，
#   而 codex.js 仅按固定路径查找原生二进制、不做版本校验。
#   所以把那个二进制换成指向系统 codex 的软链即可。
#
# 副作用：
#   - pnpm install / 插件升级 会把软链覆盖回 0.153.4，届时重跑本脚本。
#   - 首次运行会把原 0.153.4 重命名为 codex-0.153.4.bak（可回滚）。
#
# 回滚：
#   cd "$VENDOR/bin" && rm -f codex && mv codex-0.153.4.bak codex
#
set -euo pipefail

VENDOR="${DSH_CODEX_VENDOR:-$HOME/.dsh/profiles/desktop/node_modules/@openai/codex-darwin-arm64/vendor/aarch64-apple-darwin}"
SYS="${CODEX_SYSTEM_HOME:-$HOME/.codex/packages/standalone/current}"

die() { echo "✗ $*" >&2; exit 1; }

[ -d "$VENDOR" ] || die "找不到插件 vendor 目录: $VENDOR"
[ -x "$SYS/bin/codex" ] || die "找不到系统 codex: $SYS/bin/codex（先装 codex CLI）"

SYS_VER="$("$SYS/bin/codex" --version 2>/dev/null | tail -1 || true)"
echo "系统 codex : $SYS  ($SYS_VER)"
echo "插件 vendor: $VENDOR"

cd "$VENDOR/bin"

if [ -f codex ] && [ ! -L codex ]; then
  mv codex codex-0.153.4.bak
  echo "✓ 备份原二进制 → codex-0.153.4.bak"
fi

ln -sfn "$SYS/bin/codex" codex
echo "✓ bin/codex → $(readlink codex)"

for f in codex-exec-server codex-code-mode-host; do
  [ -x "$SYS/bin/$f" ] || continue
  ln -sfn "$SYS/bin/$f" "$f"
  echo "✓ $f 已链接"
done

# 同步清单里的版本号，避免后续工具误判
cd "$VENDOR"
python3 - "$VENDOR/codex-package.json" "$SYS" <<'PY'
import json, os, sys
pkg, syshome = sys.argv[1], sys.argv[2]
try:
    ver = json.load(open(os.path.join(syshome, 'codex-package.json')))['version']
except Exception:
    sys.exit(0)
d = json.load(open(pkg))
d['version'] = ver
d.setdefault('execServer', 'bin/codex-exec-server')
json.dump(d, open(pkg, 'w'), indent=2)
open(pkg, 'a').write('\n')
print(f"✓ codex-package.json → {ver}")
PY

echo
echo "验证："
node "$HOME/.dsh/profiles/desktop/node_modules/@openai/codex/bin/codex.js" --version
