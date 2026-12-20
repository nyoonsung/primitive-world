import json
html=open('server/gm.html').read().replace('__GM_DATA__', open('server/gmdata.json').read().strip())
w=open('server/worker.js').read().replace('__GM_HTML__', json.dumps(html, ensure_ascii=False))
open('server/worker.built.js','w').write(w)
print(len(w))
