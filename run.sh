#!/usr/bin/env bash
# Start the whole app with one command: ./run.sh
#
# It sets up anything missing, adds demo data, then runs the backend and the frontend
# until you press Ctrl+C. Run it again any time; finished steps are skipped.
#
# Needs Python 3.12 or newer and Node.js 20.19 or newer. No database install is needed.
# Ports can be changed: BACKEND_PORT=8001 FRONTEND_PORT=5174 ./run.sh

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_PORT="${BACKEND_PORT:-8000}"
FRONTEND_PORT="${FRONTEND_PORT:-5173}"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\n\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }

# 1. Check the tools.

PYTHON=""
for candidate in python3.13 python3.12 python3; do
  if command -v "$candidate" >/dev/null 2>&1 &&
    "$candidate" -c 'import sys; sys.exit(sys.version_info < (3, 12))' 2>/dev/null; then
    PYTHON="$candidate"
    break
  fi
done
[ -n "$PYTHON" ] || fail "Python 3.12 or newer is needed. Get it from https://www.python.org/downloads/"

command -v node >/dev/null 2>&1 || fail "Node.js is needed. Get it from https://nodejs.org/"
node -e '
  const [major, minor] = process.versions.node.split(".").map(Number)
  process.exit(major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19) ? 0 : 1)
' || fail "Node.js 20.19 or newer is needed. You have $(node --version)."

port_in_use() {
  "$PYTHON" -c 'import socket, sys; s = socket.socket(); sys.exit(s.connect_ex(("127.0.0.1", int(sys.argv[1]))) != 0)' "$1"
}
port_in_use "$BACKEND_PORT" && fail "Port $BACKEND_PORT is busy. Stop what uses it, or run: BACKEND_PORT=8001 ./run.sh"
port_in_use "$FRONTEND_PORT" && fail "Port $FRONTEND_PORT is busy. Stop what uses it, or run: FRONTEND_PORT=5174 ./run.sh"

# 2. Backend: a virtual environment, packages, settings and demo data.

cd "$ROOT/backend"
if [ ! -x .venv/bin/python ]; then
  say "Creating the Python environment"
  "$PYTHON" -m venv .venv
fi
# Reinstall only when requirements.txt changes.
if ! cmp -s requirements.txt .venv/installed-requirements.txt; then
  say "Installing backend packages (first run only, about a minute)"
  .venv/bin/pip install --quiet --upgrade pip
  .venv/bin/pip install --quiet -r requirements.txt
  cp requirements.txt .venv/installed-requirements.txt
fi
if [ ! -f .env ]; then
  cp .env.example .env
  say "Created backend/.env. Add a free Groq key there to turn on the AI assistant (optional)."
fi
say "Adding demo data if it is missing"
.venv/bin/python seed.py

# 3. Frontend packages.

cd "$ROOT/frontend"
if ! cmp -s package-lock.json node_modules/.installed-package-lock.json; then
  say "Installing frontend packages (first run only, a few minutes)"
  npm ci --no-audit --no-fund
  cp package-lock.json node_modules/.installed-package-lock.json
fi

# 4. Run both, and stop both on Ctrl+C.

cleanup() {
  trap - INT TERM EXIT
  kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
  wait 2>/dev/null || true
  printf '\nStopped.\n'
}
trap cleanup INT TERM EXIT

cd "$ROOT/backend"
FRONTEND_ORIGIN="http://localhost:$FRONTEND_PORT" \
  .venv/bin/uvicorn app.main:app --port "$BACKEND_PORT" --log-level warning &
BACKEND_PID=$!

cd "$ROOT/frontend"
# Started directly, not through npx, so stopping it really stops it.
VITE_API_URL="http://localhost:$BACKEND_PORT" \
  ./node_modules/.bin/vite --port "$FRONTEND_PORT" --strictPort --logLevel warn &
FRONTEND_PID=$!

# Wait until both answer, then say where to go.
for _ in $(seq 60); do
  if port_in_use "$BACKEND_PORT" && port_in_use "$FRONTEND_PORT"; then break; fi
  sleep 1
done
port_in_use "$BACKEND_PORT" || fail "The backend did not start. See the messages above."
port_in_use "$FRONTEND_PORT" || fail "The frontend did not start. See the messages above."

cat <<EOF

  The app is running.

    Open:      http://localhost:$FRONTEND_PORT
    Sign in:   reception@clinic.test / demo1234
    API docs:  http://localhost:$BACKEND_PORT/docs

  Press Ctrl+C to stop.
EOF

wait
