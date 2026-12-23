import asyncio,time
from playwright.async_api import async_playwright
HOOK="""(()=>{const P=WebGL2RenderingContext.prototype;window.__d={cur:0,max:0};for(const k of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const f=P[k];P[k]=function(...a){const n=k.includes('Elements')?a[1]:a[2],c=k.includes('Instanced')?a[a.length-1]:1;window.__d.cur+=n/3*c;return f.apply(this,a)}}
 const fs=P.fenceSync;const fl=()=>{window.__d.max=Math.max(window.__d.max,window.__d.cur);window.__d.cur=0};P.fenceSync=function(...a){fl();return fs.apply(this,a)};const raf=window.requestAnimationFrame;window.requestAnimationFrame=function(f){return raf(t=>{fl();f(t)})}})()"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        async def op(port,preset='balanced',q=''):
            cx=await b.new_context(viewport={'width':1366,'height':700}); pg=await cx.new_page(); pg.on('pageerror',lambda e:print('  ERR',str(e)[:300])); pg.on('console',lambda m:print('  con',m.text[:300]) if m.type in('error','warning') and not any(k in m.text for k in('ERR_','toNonIndexed','404','KHR','GPU stall')) else None)
            await pg.add_init_script(HOOK); await pg.add_init_script(f"if(!localStorage['primalwild.settings'])localStorage.setItem('primalwild.settings',JSON.stringify({{preset:'{preset}'}}))")
            t=time.time(); await pg.goto(f'http://localhost:{port}/index.html{q}'); await pg.wait_for_function("window.__G&&__G.state==='title'&&!document.getElementById('title').classList.contains('hide')",timeout=150000); print(port,preset,q,'title %.1fs'%(time.time()-t),await pg.evaluate("'한 묶음 최대 삼각형 '+Math.round(__d.max)")); return pg
        for port in (8768,8767):
            pg=await op(port); await pg.wait_for_timeout(2500); print('  after first frames',await pg.evaluate("Math.round(__d.max)"))
        await pg.screenshot(path='/tmp/t0.png'); await pg.evaluate("document.getElementById('startBtn').click()"); await pg.wait_for_timeout(9000); await pg.screenshot(path='/tmp/t1.png')
        for i in range(3):
            await pg.evaluate("__G.dbg.renderer().getContext().getExtension('WEBGL_lose_context').loseContext()"); await pg.wait_for_timeout(900); print('lost',i,(await pg.evaluate("document.getElementById('load').innerText")).replace('\n',' ')[:260])
            if i<2:
                await pg.wait_for_timeout(3500); await pg.wait_for_function("window.__G&&__G.state==='title'&&!document.getElementById('title').classList.contains('hide')",timeout=150000); await pg.wait_for_timeout(2500); await pg.screenshot(path=f'/tmp/t{2+i}.png'); print('  reopened', await pg.evaluate("localStorage['primalwild.safe']+' '+__G.PR().pr"))
        await b.close()
asyncio.run(main())
