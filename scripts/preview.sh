#!/bin/sh
# Runs CAST for development: scripts/preview.sh start|stop|status
# Reads PREVIEW_WEB_PORT, PREVIEW_API_PORT, PREVIEW_BIND and PREVIEW_ROOT from the environment (the dev environment sets them). Development settings only:
# a throwaway SQLite database and keys under .preview/, no ConnectWise, aisstream or TrackingMore credentials, no Active Directory.
set -eu

ROOT="${PREVIEW_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
WEB_PORT="${PREVIEW_WEB_PORT:-5173}"
API_PORT="${PREVIEW_API_PORT:-3001}"
BIND="${PREVIEW_BIND:-127.0.0.1}"
RUN="$ROOT/.preview"
API_PID="$RUN/api.pid"
WEB_PID="$RUN/web.pid"

# Running means a recorded process is alive or something already answers on its port, so a failed start never hides a live server.
answers() { python3 -c "import socket,sys; socket.create_connection((sys.argv[1], int(sys.argv[2])), 2).close()" "$1" "$2" 2>/dev/null; }
alive() { [ -f "$1" ] && kill -0 "$(cat "$1")" 2>/dev/null; }
api_running() { alive "$API_PID" || answers 127.0.0.1 "$API_PORT"; }
web_running() { alive "$WEB_PID" || answers "$BIND" "$WEB_PORT"; }

start_one() { # name pidfile logfile command...
  name="$1"; pidfile="$2"; log="$3"; shift 3
  setsid nohup "$@" >"$log" 2>&1 &
  pid=$!
  sleep 2
  if kill -0 "$pid" 2>/dev/null; then echo "$pid" >"$pidfile"; echo "$name started (pid $pid)"; else echo "$name failed to start: see $log" >&2; return 1; fi
}

case "${1:-}" in
  start)
    mkdir -p "$RUN/data"
    [ -f "$RUN/jwt.secret" ] || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' >"$RUN/jwt.secret"
    cd "$ROOT"
    [ -d node_modules ] || pnpm install --frozen-lockfile >"$RUN/install.log" 2>&1
    if ! api_running; then
      start_one api "$API_PID" "$RUN/api.log" env NODE_ENV=development CAST_API_PORT="$API_PORT" CAST_DATA_DIR="$RUN/data" \
        CAST_JWT_SECRET="$(cat "$RUN/jwt.secret")" pnpm --filter @cast/api start
    fi
    if ! web_running; then
      start_one web "$WEB_PID" "$RUN/web.log" env PREVIEW_WEB_PORT="$WEB_PORT" PREVIEW_API_PORT="$API_PORT" PREVIEW_BIND="$BIND" \
        pnpm --filter @cast/web dev
    fi
    echo "running: web on $BIND:$WEB_PORT, api on 127.0.0.1:$API_PORT"
    ;;
  stop)
    for f in "$WEB_PID" "$API_PID"; do
      if alive "$f"; then
        g="$(cat "$f")"
        kill -TERM "-$g" 2>/dev/null || true
        sleep 1
        kill -KILL "-$g" 2>/dev/null || true   # a dev server's children can outlive the TERM
      fi
      rm -f "$f"
    done
    echo "stopped"
    ;;
  status)
    if web_running && api_running; then echo "running: web on $BIND:$WEB_PORT, api on 127.0.0.1:$API_PORT"; else echo "not running"; exit 1; fi
    ;;
  *)
    echo "usage: scripts/preview.sh start|stop|status" >&2
    exit 2
    ;;
esac
