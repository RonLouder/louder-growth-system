# Builds index.html from src/. Run: python3 build.py
import pathlib
R = pathlib.Path(__file__).parent; s = R/'src'
t = (s/'index.tpl.html').read_text()
js = '\n'.join((s/f).read_text() for f in ['core.js','auth.js','views.js','actions.js','notify.js','import.js','fun.js','main.js'])
assert '</script' not in js.lower()
out = t.replace('/*CSS*/', (s/'style.css').read_text()).replace('/*LOGO*/', (s/'logo.b64').read_text().strip()).replace('/*JS*/', js)
(R/'index.html').write_text(out)
print('index.html', len(out))
