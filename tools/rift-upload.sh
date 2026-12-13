REPO=airehtuele-txt/rift-scanner
SITE=https://airehtuele-txt.github.io/rift-scanner
DL="$HOME/Downloads"
say() { printf '%s\n' "$*"; }
fail() { say "✗ $*"; exit 1; }

[ -n "$ZSH_VERSION" ] && setopt NULL_GLOB
ZIP=""
for z in "$DL"/rift-scanner*.zip; do
  case "$z" in *icon*) continue ;; esac
  if [ -f "$z" ] && { [ -z "$ZIP" ] || [ "$z" -nt "$ZIP" ]; }; then ZIP="$z"; fi
done
if [ -z "$ZIP" ]; then
  VER=$(gh api "repos/$REPO/contents/version.json" -H "Accept: application/vnd.github.raw" 2>/dev/null | sed -E 's/.*"version" *: *"([^"]+)".*/\1/')
  [ -n "$VER" ] || fail "No rift-scanner zip in Downloads, and GitHub didn't answer (signed in? try: gh auth status)"
  say "No zip in Downloads: making sure the site serves what GitHub has (v$VER)…"
  SHA=$(gh api "repos/$REPO/commits/main" -q .sha 2>/dev/null)
else
VER=$(unzip -p "$ZIP" scanner/version.json 2>/dev/null | sed -E 's/.*"version" *: *"([^"]+)".*/\1/')
[ -n "$VER" ] || fail "$(basename "$ZIP") doesn't look like a Rift Scanner zip."
say "Uploading $(basename "$ZIP") (version $VER)…"

cd "$DL" || fail "Can't open Downloads"
rm -rf rs-repo rs-new
gh repo clone "$REPO" rs-repo -- -q || fail "Couldn't download the repository from GitHub (signed in? try: gh auth status)"
unzip -oq "$ZIP" -d rs-new || fail "Couldn't unzip $ZIP"
rsync -a --exclude usage.json rs-new/scanner/ rs-repo/
cd rs-repo || fail "Clone missing"
mkdir -p .github/workflows
[ -f tools/update.yml ] && mv -f tools/update.yml .github/workflows/update.yml
git add -A
if git diff --cached --quiet; then
  say "GitHub already has exactly these files."
else
  git commit -qm "Version $VER" || fail "Couldn't commit"
  git push -q || fail "Couldn't push to GitHub (if it mentions the workflow scope: gh auth refresh -s workflow -h github.com)"
  say "✓ Uploaded to GitHub."
fi
SHA=$(git rev-parse HEAD)
cd "$DL" && rm -rf rs-repo rs-new
find "$DL" -maxdepth 1 -name 'rift-scanner*.zip' -delete
fi

watch_run() {
  gh run watch "$1" -R "$REPO" --exit-status --interval 5 >/dev/null 2>&1
}
live_version() {
  curl -fsS "$SITE/version.json?t=$(date +%s)" 2>/dev/null | sed -E 's/.*"version" *: *"([^"]+)".*/\1/'
}

RUN=""
for i in $(seq 1 20); do
  RUN=$(gh run list -R "$REPO" --commit "$SHA" -L 1 --json databaseId -q '.[0].databaseId' 2>/dev/null)
  [ -n "$RUN" ] && break
  sleep 3
done

LIVE=$(live_version)
if [ "$LIVE" = "$VER" ]; then
  say "✓ The site already serves $VER."
else
  OK=no
  if [ -n "$RUN" ]; then
    say "Publishing (run $RUN)… about a minute."
    watch_run "$RUN" && OK=yes
  fi
  if [ "$OK" = no ]; then
    say "The publish run didn't finish cleanly. Starting it again…"
    BEFORE=$(gh run list -R "$REPO" -w update.yml -e workflow_dispatch -L 1 --json databaseId -q '.[0].databaseId' 2>/dev/null)
    gh workflow run update.yml -R "$REPO" >/dev/null || fail "Couldn't start the publish run"
    RUN2=""
    for i in $(seq 1 20); do
      RUN2=$(gh run list -R "$REPO" -w update.yml -e workflow_dispatch -L 1 --json databaseId -q '.[0].databaseId' 2>/dev/null)
      [ -n "$RUN2" ] && [ "$RUN2" != "$BEFORE" ] && break
      sleep 3
    done
    [ -n "$RUN2" ] && [ "$RUN2" != "$BEFORE" ] || fail "The new publish run didn't show up. Check: gh run list -R $REPO -L 3"
    say "Publishing again (run $RUN2)…"
    watch_run "$RUN2" || fail "Publishing failed twice. Send Claude: gh run view $RUN2 -R $REPO --log-failed | tail -40"
  fi
  say "Checking the live site…"
  for i in $(seq 1 20); do
    LIVE=$(live_version)
    [ "$LIVE" = "$VER" ] && break
    sleep 6
  done
  [ "$LIVE" = "$VER" ] || fail "GitHub says it published, but the site still says ${LIVE:-nothing}. Wait a few minutes, then run: rift-check"
fi
say "✓ Live: v$VER. On the phone, open Rift Scanner and tap Update (or close and reopen it)."
