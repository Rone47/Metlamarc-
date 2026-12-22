#!/usr/bin/env bash
# Metlamarc server agent: sends a health heartbeat to the admin portal.
# Reports CPU, memory and disk usage, load, uptime, the state of chosen
# systemd services and, optionally, Docker containers. It never sends logs,
# files, environment variables or credentials.
#
# Settings (in /etc/metlamarc-agent.env, mode 600):
#   MM_URL=https://<your-site>/api/monitor/heartbeat/
#   MM_TOKEN=mmhb_...            (from Admin > Service Health > Install agent)
#   MM_SERVICES="wazuh-manager nginx docker"   (optional)
#   MM_DOCKER=1                  (optional) report Docker containers
#   MM_DOCKER_CONTROL=1          (optional) allow start / stop / restart requested from Admin > Containers.
#                                The agent only ever runs those three commands, never rm, prune or volume commands.
# Run every minute from cron:  * * * * * root /usr/local/bin/metlamarc-agent.sh
set -euo pipefail

ENV_FILE="${MM_ENV_FILE:-/etc/metlamarc-agent.env}"
# shellcheck disable=SC1090
[ -f "$ENV_FILE" ] && . "$ENV_FILE"
: "${MM_URL:?MM_URL is not set}"
: "${MM_TOKEN:?MM_TOKEN is not set}"

cpu_sample() { awk '/^cpu /{idle=$5+$6; total=0; for(i=2;i<=NF;i++) total+=$i; print idle, total}' /proc/stat; }
read -r idle1 total1 < <(cpu_sample)
sleep 1
read -r idle2 total2 < <(cpu_sample)
cpu=$(awk -v i1="$idle1" -v t1="$total1" -v i2="$idle2" -v t2="$total2" 'BEGIN{dt=t2-t1; if(dt<=0){print 0}else{printf "%.1f", (1-(i2-i1)/dt)*100}}')

mem=$(awk '/^MemTotal:/{t=$2} /^MemAvailable:/{a=$2} END{if(t>0) printf "%.1f", (1-a/t)*100; else print 0}' /proc/meminfo)
disk=$(df -P / | awk 'NR==2{gsub("%","",$5); print $5}')
load1=$(cut -d' ' -f1 /proc/loadavg)
uptime_s=$(cut -d' ' -f1 /proc/uptime | cut -d. -f1)

services_json=""
for svc in ${MM_SERVICES:-}; do
  name=$(printf '%s' "$svc" | tr -cd 'A-Za-z0-9_.@-')
  state=$(systemctl is-active "$svc" 2>/dev/null || true)
  state=$(printf '%s' "${state:-unknown}" | tr -cd 'A-Za-z-')
  services_json="${services_json}${services_json:+,}\"${name}\":\"${state}\""
done

# Docker containers: name, image, state, status text and CPU / memory share.
containers_field=""
if [ "${MM_DOCKER:-0}" = "1" ] && command -v docker >/dev/null 2>&1; then
  safe() { printf '%s' "$1" | tr -cd 'A-Za-z0-9 _.:/@()+,%-' | cut -c1-"$2"; }
  declare -A cpu_of mem_of
  while IFS=$'\t' read -r n c m; do
    cpu_of["$n"]="${c%\%}"; mem_of["$n"]="${m%\%}"
  done < <(timeout 20 docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemPerc}}' 2>/dev/null || true)
  items=""
  while IFS=$'\t' read -r n img st status ports; do
    [[ "$n" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$ ]] || continue
    c="${cpu_of[$n]:-}"; m="${mem_of[$n]:-}"
    [[ "$c" =~ ^[0-9.]+$ ]] || c=null
    [[ "$m" =~ ^[0-9.]+$ ]] || m=null
    items="${items}${items:+,}{\"name\":\"$n\",\"image\":\"$(safe "$img" 200)\",\"state\":\"$(safe "$st" 20)\",\"status\":\"$(safe "$status" 120)\",\"ports\":\"$(printf '%s' "$ports" | tr -cd 'A-Za-z0-9 _.:/>,-' | cut -c1-300)\",\"cpu_pct\":$c,\"mem_pct\":$m}"
  done < <(timeout 20 docker ps -a --format '{{.Names}}\t{{.Image}}\t{{.State}}\t{{.Status}}\t{{.Ports}}' 2>/dev/null || true)
  containers_field=",\"containers\":[${items}]"
fi

payload=$(printf '{"cpu_pct":%s,"mem_pct":%s,"disk_pct":%s,"load1":%s,"uptime_s":%s,"services":{%s}%s}' \
  "$cpu" "$mem" "${disk:-0}" "${load1:-0}" "${uptime_s:-0}" "$services_json" "$containers_field")

reply=$(curl -fsS --max-time 15 -X POST "${MM_URL}?format=lines" \
  -H "Authorization: Bearer ${MM_TOKEN}" \
  -H "Content-Type: application/json" \
  --data "$payload")

# Commands queued in the portal come back as: CMD <id> <start|stop|restart> <container>
[ "${MM_DOCKER_CONTROL:-0}" = "1" ] || exit 0
RESULT_URL="${MM_URL%heartbeat/}command-result/"
printf '%s\n' "$reply" | while read -r kind id action name; do
  [ "$kind" = "CMD" ] || continue
  [[ "$id" =~ ^[A-Za-z0-9-]{8,64}$ ]] || continue
  [[ "$name" =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$ ]] || continue
  case "$action" in start|stop|restart) ;; *) continue ;; esac
  if out=$(timeout 90 docker "$action" "$name" 2>&1); then ok=true; else ok=false; fi
  out=$(printf '%s' "$out" | tr -cd 'A-Za-z0-9 _.:/@()+,%=-' | cut -c1-400)
  curl -fsS --max-time 15 -X POST "$RESULT_URL" \
    -H "Authorization: Bearer ${MM_TOKEN}" \
    -H "Content-Type: application/json" \
    --data "{\"id\":\"$id\",\"ok\":$ok,\"output\":\"$out\"}" >/dev/null || true
done
