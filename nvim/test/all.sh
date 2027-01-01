#!/usr/bin/env bash
# Usage: NVIM=... RTLY=... SEEDS=... nvim/test/all.sh
set -euo pipefail
repo=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
nvim=${NVIM:-nvim}

mkdir "$work/standin"
(cd "$repo" && go build -o "$work/standin/rtly" ./tests/standin)
cp "$repo"/tests/standin/data/* "$work/standin/"
cp "$repo"/tests/standin/recorded/* "$work/standin/"
echo "v$(sed 's/^v//' "$repo/rtly.version")" >"$work/standin/version"
echo '{"version": "0.24.0", "exit": 1}' >"$work/standin/standin.json"

run() {
  PHASE=$1 PATH="$2:$PATH" XDG_STATE_HOME="$work/$1-state" XDG_DATA_HOME="$work/$1-data" \
    timeout 600 "$nvim" --headless -i NONE -u "$repo/nvim/test/init.lua" -c "luafile $repo/nvim/test/run.lua" -c "cquit 2"
}

run standin "$work/standin"
run real "$(dirname "$RTLY")"
