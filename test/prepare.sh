#!/bin/sh
# Builds two local copies of the site for testing: preview mode (no server) and e2e (local server stand-in).
set -e
R=$(cd "$(dirname "$0")/.." && pwd)
python3 "$R/build.py" >/dev/null
for d in /tmp/lgs-preview /tmp/lgs-e2e; do mkdir -p $d; cp "$R"/index.html "$R"/supabase.js "$R"/sw.js "$R"/manifest.webmanifest "$R"/icon-*.png "$R"/apple-touch-icon.png $d/; done
echo "/* preview: no server */" > /tmp/lgs-preview/config.js
echo "window.LGS_CONFIG = { url: 'http://localhost:54321', anonKey: 'test-anon-key' };" > /tmp/lgs-e2e/config.js
