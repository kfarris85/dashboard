"""Build the single-file PC copy (Sports Dashboard.html) from the split page.

Dec 15 2026: the site is index.html + app.css + app.js + arena.js. The owner's PC copy stays one file, so this inlines
the stylesheet and app.js, and carries arena.js as an inline text block that arenaLoad() runs instead of fetching.
Dec 16 2026: a second lazy file rides along the same way: props.js (Player props), run by propsLoad().

    python3 scripts/bundle_pc.py [out_path]     (default: ./Sports Dashboard.html)
"""
import re, sys, pathlib

root = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'Sports Dashboard.html'
html = (root / 'index.html').read_text(encoding='utf-8')
css = (root / 'app.css').read_text(encoding='utf-8')
app = (root / 'app.js').read_text(encoding='utf-8')
arena = (root / 'arena.js').read_text(encoding='utf-8')
props = (root / 'props.js').read_text(encoding='utf-8')
whatif = (root / 'whatif.js').read_text(encoding='utf-8')     # Dec 27 2026: the NFL what-if simulator, run by wfLoad()
for name, txt, tag in (('app.css', css, '</style'), ('app.js', app, '</script'), ('arena.js', arena, '</script'), ('props.js', props, '</script'), ('whatif.js', whatif, '</script')):
    if tag in txt.lower():
        sys.exit(f'{name} contains {tag}; cannot inline')

old = re.search(r"const s=document\.createElement\('script'\); s\.src='arena\.js\?v='\+encodeURIComponent\(BUILD\);.*?document\.head\.appendChild\(s\);", app, re.S)
if not old:
    sys.exit('arenaLoad() changed: update bundle_pc.py')
app = app[:old.start()] + ("const s=document.createElement('script'); s.textContent=document.getElementById('gc-arena-src').textContent; "
                           "document.head.appendChild(s); window.__GC_AR?res():rej(new Error('inline arena failed'));") + app[old.end():]
old = re.search(r"const s=document\.createElement\('script'\); s\.src='props\.js\?v='\+encodeURIComponent\(BUILD\);.*?document\.head\.appendChild\(s\);", app, re.S)
if not old:
    sys.exit('propsLoad() changed: update bundle_pc.py')
app = app[:old.start()] + ("const s=document.createElement('script'); s.textContent=document.getElementById('gc-props-src').textContent; "
                           "document.head.appendChild(s); window.__GC_PROPS?res():rej(new Error('inline props failed'));") + app[old.end():]

old = re.search(r"const s=document\.createElement\('script'\); s\.src='whatif\.js\?v='\+encodeURIComponent\(BUILD\);.*?document\.head\.appendChild\(s\);", app, re.S)
if not old:
    sys.exit('wfLoad() changed: update bundle_pc.py')
app = app[:old.start()] + ("const s=document.createElement('script'); s.textContent=document.getElementById('gc-whatif-src').textContent; "
                           "document.head.appendChild(s); window.__GC_WF?res():rej(new Error('inline what-if failed'));") + app[old.end():]

css_tag = re.search(r'<link rel="stylesheet" href="app\.css\?v=[^"]*">', html)
js_tag = re.search(r'<script src="app\.js\?v=[^"]*"></script>', html)
if not css_tag or not js_tag:
    sys.exit('index.html changed: update bundle_pc.py')
# Jan 1 2027: a browser won't let a page opened from disk fetch files next to it, so every data/*.json (picks, ratings, prices) failed here and the
# PC copy had scores but no model. Those requests go to the live site instead, which allows them from anywhere.
shim = """<script>/* PC copy: data comes from the live site */
if(location.protocol==='file:'){ const f0=window.fetch.bind(window); window.fetch=(u,o)=>f0(typeof u==='string'&&/^(\\.\\/)?data\\//.test(u)?'https://kfarris85.github.io/dashboard/'+u.replace(/^\\.\\//,''):u,o); }</script>
"""
html = html.replace(js_tag.group(0), shim + '<script type="text/plain" id="gc-arena-src">' + arena + '</script>\n<script type="text/plain" id="gc-props-src">' + props + '</script>\n<script type="text/plain" id="gc-whatif-src">' + whatif + '</script>\n<script>' + app + '</script>')
html = html.replace(css_tag.group(0), '<style>' + css + '</style>')
out.write_text(html, encoding='utf-8')
print(f'wrote {out} ({len(html):,} bytes)')
