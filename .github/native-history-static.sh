#!/usr/bin/env bash
# One release batch only. Do not invoke the full server or database installer.
set -euo pipefail
pkg="$RUNNER_TEMP/assets.tar.gz"
digest=$(sha256sum "$pkg" | cut -c1-64)
umask 077
key=$(mktemp)
known=$(mktemp)
trap 'rm -f "$key" "$known"' EXIT
printf '%s\n' "$DEPLOY_KEY" > "$key"
ssh-keyscan -T 12 -t ed25519 "$DEPLOY_HOST" > "$known" 2>/dev/null
test "$(ssh-keygen -lf "$known" | awk '{print $2}')" = "$HOST_FP"
remote=$(cat <<'REMOTE'
set -euo pipefail
root=/var/www/thingsvis-studio
widget=/var/www/thingsvis-plugins/chart/realtime-history-curve/dist
chunk=__federation_expose_Main.js
hash() { sha256sum "$1" | cut -c1-64; }
check_current() {
  test "$(hash "$root/index.html")" = "__OLD__"
  test "$(hash "$widget/remoteEntry.js")" = da78c364ccee7fdc8003e6102dc849f4cbf310ed9b6c86fb9780f4582d097be1
  test "$(hash "$widget/$chunk")" = d71d53a38a0fa015082d4fe8655118f9e4fe429e78edf0407e15d8eb3095e932
  test -s "$root/registry.json"
}
backup=/opt/thingsvis/history-backup-__RUN__
mkdir -m 700 "$backup"
cd "$backup"
cat > assets.tar.gz
echo "__SHA__  assets.tar.gz" | sha256sum -c -
tar xzf assets.tar.gz
src=apps/studio/dist
mod=packages/widgets/chart/realtime-history-curve/dist
verify() {
  local base=http://127.0.0.1:7050
  curl -fsS --max-time 12 "$base/" | cmp - "$src/index.html" || return 1
  for file in remoteEntry.js "$chunk"; do
    curl -fsS --max-time 12 "$base/widgets/chart/realtime-history-curve/dist/$file" | cmp - "$mod/$file" || return 1
  done
}
if verify 2>/dev/null; then echo "Already current"; exit 0; fi
check_current
cp -a "$root" original-studio
cp -a "$widget" original-widget
restore() {
  trap - ERR
  cp -a original-widget/. "$widget/"
  cp -a original-studio/. "$root/"
  echo "Restored previous assets" >&2
  exit 1
}
check_current
trap restore ERR
cp -a "$src/static/." "$root/static/"
for file in "$mod"/*; do
  test -f "$file"
  name=$(basename "$file")
  if [ "$name" != remoteEntry.js ]; then
    install -m 644 "$file" "$widget/.next-__RUN__"
    mv "$widget/.next-__RUN__" "$widget/$name"
  fi
done
install -m 644 "$mod/remoteEntry.js" "$widget/.next-__RUN__"
mv "$widget/.next-__RUN__" "$widget/remoteEntry.js"
install -m 644 "$src/index.html" "$root/.next-__RUN__"
mv "$root/.next-__RUN__" "$root/index.html"
verify || restore
trap - ERR
sha256sum "$root/index.html" "$widget/$chunk"
echo "Rollback copy $backup"
REMOTE
)
remote="${remote//__SHA__/$digest}"
remote="${remote//__OLD__/$OLD_INDEX}"
remote="${remote//__RUN__/$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT}"
ssh -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$known" -i "$key" "$DEPLOY_USER@$DEPLOY_HOST" \
  "bash -c $(printf '%q' "$remote")" < "$pkg"
