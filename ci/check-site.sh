#!/bin/sh
# Builds the image that Coolify publishes, starts it and opens the page. Leaves nothing behind.
set -eu
container='' image='' id=$(mktemp)
clean() {
  [ -z "$container" ] || docker rm -f "$container" >/dev/null
  [ -z "$image" ] || docker rmi "$image" >/dev/null || true
  rm -f "$id"
}
trap clean EXIT

# With NODE_ENV as Coolify can set it.
docker build --build-arg NODE_ENV=production --iidfile "$id" .
image=$(cat "$id")
container=$(docker run -d "$image")

status=''
for _ in $(seq 45); do
  status=$(docker inspect -f '{{.State.Health.Status}}' "$container")
  [ "$status" != healthy ] || break
  sleep 1
done
[ "$status" = healthy ] || { echo "The container is $status"; docker logs "$container"; exit 1; }

# From inside the container, so it does not matter whether Jenkins itself runs in one.
docker exec "$container" sh -euc '
  curl -fsS -o /tmp/page http://127.0.0.1/
  grep -q "A spreadsheet you can read" /tmp/page
  curl -fsS http://127.0.0.1/demo/ | grep -q calcdown-editor
  curl -fsS http://127.0.0.1/guide/start/ | grep -q calc-example
  curl -fsS -H "Accept-Encoding: gzip" -D /tmp/headers -o /tmp/page.gz http://127.0.0.1/
  cat /tmp/headers
  grep -qi "content-encoding: gzip" /tmp/headers
  gunzip -c /tmp/page.gz | cmp - /tmp/page
  # Search engines may only have the real address, and never a preview.
  curl -fsSI http://127.0.0.1/ | grep -qi "x-robots-tag: noindex"
  curl -fsSI -H "Host: calcdown.woutervm.com" http://127.0.0.1/ > /tmp/real
  if grep -qi "x-robots-tag" /tmp/real; then echo "The real address is hidden from search engines"; exit 1; fi
  curl -fsS http://127.0.0.1/robots.txt | grep -q sitemap-index.xml
  curl -fsS http://127.0.0.1/sitemap-0.xml | grep -q /demo/
  curl -fsSI http://127.0.0.1/guide/start.md | grep -qi "content-type: text/markdown"
  curl -fsSI http://127.0.0.1/og/home.png | grep -qi "content-type: image/png"
'
echo 'The site works'
