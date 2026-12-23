#!/usr/bin/env bash
# Publish the current branch to the test site (never the live site).
#   tools/publish-preview.sh [path-to-makemeproto-preview-clone]
# Result: https://makemeproto.github.io/makemeproto-preview/<branch-name>/
set -euo pipefail
SITE="$(cd "$(dirname "$0")/.." && pwd)"
PREVIEW="${1:-$SITE/../makemeproto-preview}"
BRANCH="$(git -C "$SITE" rev-parse --abbrev-ref HEAD)"
SLUG="$(echo "$BRANCH" | tr '/' '-' | tr -cd 'a-zA-Z0-9._-')"
SHA="$(git -C "$SITE" rev-parse --short HEAD)"
[ "$BRANCH" = "main" ] && { echo "main is the live site; nothing to preview."; exit 1; }
OUT="$PREVIEW/$SLUG"

rm -rf "$OUT" && mkdir -p "$OUT"
cp -r "$SITE"/*.html "$SITE/css" "$SITE/js" "$SITE/assets" "$OUT/"
for f in sw.js manifest.webmanifest; do [ -f "$SITE/$f" ] && cp "$SITE/$f" "$OUT/"; done     # no CNAME: a preview can never take the domain
# one page per product (shop/<name>.html); test sites use the sample products
python3 "$SITE/tools/build-products.py" --sample --out "$OUT" >/dev/null

# every page: hidden from Google + a TEST SITE banner
for f in "$OUT"/*.html "$OUT"/shop/*.html; do
  python3 - "$f" "$BRANCH" "$SHA" "$SLUG" <<'PY'
import sys, re
f, branch, sha, slug = sys.argv[1:5]
s = open(f, encoding="utf-8").read()
# link previews (WhatsApp etc.) on a test link should use this test site's own images and address
test = f"https://makemeproto.github.io/makemeproto-preview/{slug}/"
s = re.sub(r'(<meta (?:property="og:(?:image|url)"|name="twitter:image") content=")https://makemeproto\.com/', lambda m: m.group(1) + test, s)
s = s.replace("<head>", '<head>\n  <meta name="robots" content="noindex, nofollow">', 1)
banner = (f'<div style="position:fixed;left:50%;transform:translateX(-50%);bottom:0;z-index:9999;'
          f'background:#141414;color:#fffdf8;font:600 12px/1.4 monospace;padding:5px 12px;border-radius:8px 8px 0 0;'
          f'pointer-events:none">TEST SITE · {branch} · {sha} · live site is makemeproto.com</div>')
s = s.replace("</body>", banner + "\n</body>", 1)
open(f, "w", encoding="utf-8").write(s)
PY
done

printf 'User-agent: *\nDisallow: /\n' > "$PREVIEW/robots.txt"
touch "$PREVIEW/.nojekyll"
# index of all previews
{
  echo '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>MakeMeProto test sites</title></head>'
  echo '<body style="font:16px/1.6 system-ui;max-width:640px;margin:40px auto;padding:0 16px"><h1>MakeMeProto test sites</h1><p>Not the live site. Live: <a href="https://makemeproto.com">makemeproto.com</a></p><ul>'
  for d in "$PREVIEW"/*/; do n="$(basename "$d")"; echo "<li><a href=\"$n/\">$n</a></li>"; done
  echo '</ul></body></html>'
} > "$PREVIEW/index.html"

# GitHub Pages only uses the 404 page at the very top of a site. Send a wrong address on a test site
# to that test site's own Proto 404 page (like makemeproto.com does), or to the list of test sites.
cat > "$PREVIEW/404.html" <<'HTML'
<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><title>Page not found | MakeMeProto test site</title>
<script>
  var m = location.pathname.match(/^\/makemeproto-preview\/([^\/]+)\//);
  if (m && !/\/404\.html$/.test(location.pathname)) location.replace("/makemeproto-preview/" + m[1] + "/404.html");
  else location.replace("/makemeproto-preview/");
</script></head>
<body style="font:16px/1.6 system-ui;margin:40px">Page not found. <a href="/makemeproto-preview/">See all test sites</a>.</body></html>
HTML

git -C "$PREVIEW" add -A
git -C "$PREVIEW" commit -q -m "preview: $BRANCH @ $SHA" || echo "nothing changed"
echo "Committed in $PREVIEW. Push it, then open: https://makemeproto.github.io/makemeproto-preview/$SLUG/"
