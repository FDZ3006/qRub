#!/usr/bin/env bash
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
root=$(dirname -- "$here")
if [[ -f "$root/private/runtime/env.sh" ]]; then source "$root/private/runtime/env.sh"; fi
cd "$here"
mode=${1:---candidate}
if [[ $mode == --resume-candidate ]]; then export QRUB_REQUIRE_EXISTING=1; mode=--candidate; fi
if [[ $mode == --candidate ]]; then
  test -s build/index.html
  folder="$root/private/runtime/qrub-candidate-041"
  test "$(realpath "$root/private/runtime")" = "$root/private/runtime"
  test ! -L "$folder"
  mkdir -p -m 700 "$folder"
  exec 9<"$folder"
  flock -n 9 || { echo "Candidate already running."; exit 1; }
  export QRUB_CANDIDATE_LAUNCHER=1
  exec node server/candidate.ts
fi
port=4273
case "$mode" in
  --demo) port=4282 ;;
  --preview) port=4285 ;;
  42[0-9][0-9]) port=$mode ;;
  --personal|--check) ;;
  --baseline)
    cd "$root/project"
    test "$(git rev-parse HEAD)" = c745cab1863d5a37de2adfe4f8529d9c27651dea
    test -z "$(git status --porcelain)"
    ;;
  *) echo "Usage: bash run-local.sh [--personal|--demo|--preview|--check|--baseline]" >&2; exit 2 ;;
esac
output=build
if [[ $mode = --baseline ]]; then output=dist; fi
test -s "$output/index.html" || { echo "Missing production build. Run npm run build in the candidate checkout."; exit 1; }
if [[ $mode != --demo && $mode != --preview ]]; then
  exec 9<"$root"
  flock -n 9 || { echo "Another local launcher holds the library lock."; exit 1; }
fi
if ! python3 -c 'import socket,sys
with socket.socket() as s:
 s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
 try: s.bind(("127.0.0.1",int(sys.argv[1])))
 except OSError: sys.exit(1)' "$port"; then
  echo "Port $port is busy. No library opened."
  if [[ $port = 4273 ]] && [[ $(tmux list-panes -t '=qrub-personal-4273' -F '#{pane_current_path}' 2>/dev/null || true) = "$root/project" ]]; then
    echo 'To switch, close qRub tabs and run tmux attach -t qrub-personal-4273'
    echo 'Verify the original qRub server, press Ctrl+C there, then repeat this command.'
  else
    echo 'Stop only your own qRub server with Ctrl+C in its terminal, then retry.'
  fi
  exit 1
fi
if [[ $mode = --demo || $mode = --preview ]]; then
  echo "qRub demo http://localhost:$port"
  exec node tests/fixture.mts "$mode"
fi
db="$root/private/runtime/qrub-data/library.sqlite"
test -f "$db" && test ! -L "$db" || { echo "Expected existing local library."; exit 1; }
command -v fuser >/dev/null
if fuser -s "$db"; then
  echo "The database is in use. Close the previous qRub process before switching."
  exit 1
fi
[[ $mode != --check ]] || { echo "Ready. No library opened."; exit 0; }
export QRUB_LOCAL_LAUNCHER=1
exec node server/http.ts "$port"
