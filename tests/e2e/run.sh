#!/usr/bin/env bash
# End to end check in a throwaway n8n. Needs the n8n CLI (npm install -g n8n) and free ports 5678 and 5999.
# Imports test copies of both workflows, sends the sample leads and checks what reached every step.
set -euo pipefail
cd "$(dirname "$0")"

export N8N_USER_FOLDER="$(mktemp -d)"
export N8N_PORT=5678 N8N_LISTEN_ADDRESS=127.0.0.1 WEBHOOK_URL=http://127.0.0.1:5678/
export N8N_DIAGNOSTICS_ENABLED=false N8N_VERSION_NOTIFICATIONS_ENABLED=false N8N_LOG_LEVEL=warn

node make-test-copies.js
n8n import:workflow --input=out/test-01.json
n8n import:workflow --input=out/test-02.json
n8n publish:workflow --id=testLeadScore001
n8n publish:workflow --id=testLeadFollow02

node mock-openai.js & MOCK_PID=$!
n8n start > n8n.log 2>&1 & N8N_PID=$!
trap 'kill $MOCK_PID $N8N_PID 2>/dev/null || true' EXIT

until curl -sf http://127.0.0.1:5678/healthz/readiness > /dev/null; do sleep 2; done
node send-and-check.js
