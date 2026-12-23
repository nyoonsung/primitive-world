import asyncio,sys,json
from playwright.async_api import async_playwright
port,preset,tag=sys.argv[1:4]; V=json.loads(sys.argv[4]); ab=len(sys.argv)>5
# NaN 화소 세기: HDR 주 버퍼를 직접 읽는다
CNT="""(()=>{const G=__G,r=G.dbg.renderer(),gl=r.getContext();const out={};G.renderFrame();
 const c=document.querySelector('canvas'),t=document.createElement('canvas');t.width=96;t.height=54;G.renderFrame();const x=t.getContext('2d');x.drawImage(r.domElement,0,0,96,54);const d=x.getImageData(0,0,96,54).data;let w=0,k=0;for(let i=0;i<d.length;i+=4){if(d[i]>250&&d[i+1]>250&&d[i+2]>250)w++;if(d[i]>190&&d[i+1]<60&&d[i+2]>190)k++}
 const rt=G.world?.skyRT||null;let nan=-1;try{const W=window.__skyRT;if(W){const b=new Uint16Array(W.width*4*8);let n=0;for(const y of [0,40,90,150,220,300,400]){r.readRenderTargetPixels(W,0,y,W.width,1,b);for(let i=0;i<W.width*4;i++)if((b[i]&0x7c00)===0x7c00)n++}nan=n}}catch(e){nan='x'+e.message}
 return 'white '+(w/5184*100).toFixed(1)+'% NaN(magenta) '+(k/5184*100).toFixed(1)+'% skyNaN '+nan})()"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg=await b.new_page(viewport={'width':960,'height':540}); await pg.add_init_script(path='/tmp/strict.js')
        pg.on('pageerror',lambda e:print('ERR',str(e)[:400])); pg.on('console',lambda m:print('CON',m.text[:700]) if m.type in('error','warning') and 'ERR_' not in m.text and '404' not in m.text and 'GPU stall' not in m.text else None)
        await pg.goto(f'http://localhost:{port}/index.html'); await pg.evaluate(f"localStorage.setItem('primalwild.settings',JSON.stringify({{preset:'{preset}'}}));localStorage.setItem('primalwild.fp','{"1" if tag.endswith("fp") else "0"}')")
        await pg.reload(); await pg.wait_for_function("__G.state==='title'",timeout=90000); await pg.wait_for_timeout(4000); await pg.screenshot(path=f'/tmp/st_{tag}_title.png',timeout=90000); print('title',await pg.evaluate(CNT)); print('hook',await pg.evaluate("(()=>{const r=__G.dbg.renderer(),gl=r.getContext();const P=r.info.programs;let n=0,t=0,ex='';for(const p of P){const src=gl.getShaderSource(p.fragmentShader)||'';t++;if(/_nan/.test(src))n++;else ex=src.slice(0,200)}return n+'/'+t+' '+ex})()"))
        await pg.evaluate("document.getElementById('startBtn').click()"); await pg.wait_for_timeout(3000)
        if ab: await pg.evaluate("(()=>{const G=__G;G.tools.iron_pick=true;G.Abyss.st().open=true;G.Abyss.travel(true)})()"); await pg.wait_for_timeout(16000)
        for n,x,z,y,ph in V:
            await pg.evaluate(f"(()=>{{const G=__G;G.invuln=99;G.hp=G.maxHp;G.phase={ph};G.clock=G.DAY*{ph};G.player.pos.set({x},G.builds.groundAt({x},{z},50),{z});G.dbg.setCam({y},0.0)}})()")
            await pg.wait_for_timeout(6000); await pg.screenshot(path=f'/tmp/st_{tag}_{n}.png',timeout=90000); print(n,await pg.evaluate(CNT))
        await b.close()
asyncio.run(main())
