#!/usr/bin/env bash
# Sends every sample lead in samples/leads.json to your n8n webhook,
# one per second, so you can watch the workflow run in n8n.
#
# Usage:
#   bash scripts/send-test-leads.sh https://YOUR-N8N-HOST/webhook/new-lead
set -euo pipefail

URL="${1:?Pass your webhook URL, for example https://you.app.n8n.cloud/webhook/new-lead}"
FILE="$(cd "$(dirname "$0")/.." && pwd)/samples/leads.json"

count=$(node -e 'console.log(require(process.argv[1]).length)' "$FILE")
for i in $(seq 0 $((count - 1))); do
  lead=$(node -e 'console.log(JSON.stringify(require(process.argv[1])[Number(process.argv[2])]))' "$FILE" "$i")
  echo "Lead $((i + 1)) of $count"
  curl -sS -X POST "$URL" -H 'Content-Type: application/json' -d "$lead"
  echo
  sleep 1
done
