#!/bin/bash
# Paza tunelului spre Qwen (PC-ul de acasă). Rulează pe Mac, cât ține hackathonul:
#   nohup scripts/tunel.sh > /tmp/tunel.log 2>&1 &
# La fiecare 15 s verifică tunelul. Dacă pică de 2 ori la rând, îl repornește și scrie adresa nouă
# în Supabase Storage (config/llm_url.txt). API-ul o citește singur în maximum 15 s, fără redeploy.
# Oprire: pkill -f scripts/tunel.sh; pkill -f "cloudflared tunnel"
set -u
cd "$(dirname "$0")/.."
set -a; . api/.env.local; set +a
PC=${PC_OLLAMA:?set PC_OLLAMA=http://<ollama-host>:11434}
LOG=/tmp/cloudflared-zerocoada.log
URL=""
fails=99

publish() {
  printf '%s' "$1" | curl -s -o /dev/null -w "%{http_code}" -X POST "$SUPABASE_URL/storage/v1/object/config/llm_url.txt" \
    -H "authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H "x-upsert: true" -H "content-type: text/plain" --data-binary @-
}

start_tunnel() {
  pkill -f "cloudflared tunnel" 2>/dev/null; sleep 1
  nohup cloudflared tunnel --no-autoupdate --protocol http2 --url "$PC" --http-host-header localhost:11434 > "$LOG" 2>&1 &
  for _ in $(seq 1 30); do
    URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG" | head -1)
    [ -n "$URL" ] && grep -q "Registered tunnel connection" "$LOG" && break
    sleep 1
  done
  sleep 3
  echo "$(date +%T) tunel nou: $URL (supabase $(publish "$URL"))"
}

# Pornim de la adresa salvată, dacă încă merge.
URL=$(curl -s "$SUPABASE_URL/storage/v1/object/config/llm_url.txt" -H "authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY")
while true; do
  if [ -n "$URL" ] && curl -s -m 8 -o /dev/null -f "$URL/api/tags"; then
    [ $fails -ne 0 ] && echo "$(date +%T) ok $URL"
    fails=0
  else
    fails=$((fails + 1))
    echo "$(date +%T) tunelul nu răspunde ($fails)"
    if [ $fails -ge 2 ]; then
      if curl -s -m 5 -o /dev/null -f "$PC/api/tags"; then start_tunnel; fails=1
      else echo "$(date +%T) nici PC-ul nu răspunde direct (Tailscale/Ollama oprit?)"; fi
    fi
  fi
  sleep 15
done
