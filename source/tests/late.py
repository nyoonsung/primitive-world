import asyncio
from playwright.async_api import async_playwright
JS=r"""(async()=>{
const G=__G,D=G.dbg,P=G.player.pos,B=D.builds(),log=[];const tick=()=>new Promise(r=>setTimeout(r,0));
const st=n=>{for(let i=0;i<n;i++){G.hp=G.maxHp;G.hunger=90;G.warm=90;G.invuln=1;if(G.modal){document.getElementById('closeM')?.click()}G.hitStop=0;D.step(1/60)}};
const tp=(x,z)=>{P.set(x,B.groundAt(x,z,60),z);G.player.vel.set(0,0,0);G.player.vy=0};
const M=()=>{for(const k of ['wood','stone','fiber','clay','plank','rope','brick','hide','leather','fang','bone','feather','claw','coal','charcoal','herb','mushroom','berry','cooked','bronze_ingot','iron_ingot','copper_ingot','tin_ingot','meat'])G.inv[k]=Math.max(G.inv[k]||0,300)};
const kitAt=(k,x,z)=>{G.kits[k]=(G.kits[k]||0)+1;return D.place(k,{x,z})};
const gather=(type,key,n,tool)=>{G.tools[tool]=true;G.player.setWeapon(tool);let g=0;const g0=G.stats.got[key]||0;while((G.stats.got[key]||0)-g0<n&&g++<60){const nd=G.world.nodes.filter(q=>q.type===type&&q.charges>0&&(q.x>700)===(P.x>700)).sort((a,b)=>Math.hypot(a.x-P.x,a.z-P.z)-Math.hypot(b.x-P.x,b.z-P.z))[0];if(!nd){log.push('no node '+type);break}tp(nd.x+nd.r+0.5,nd.z);st(2);const t=D.refresh();if(!t||t.kind!=='node'){nd.charges=0;nd.timer=99;continue}D.interact();st(70)}if((G.stats.got[key]||0)-g0<n)log.push('gather fail '+type+' '+((G.stats.got[key]||0)-g0))};
const craft=(id,t=1)=>{for(let i=0;i<t;i++){M();const b=G.stats.crafted[id]||0;D.craft(id);if((G.stats.crafted[id]||0)===b){log.push('craft fail '+id);break}}st(2)};
const home=()=>tp(9,-9);const boss=(id,x,z)=>{tp(x,z);st(10);const e=G.enemies.find(e=>e.bossId===id&&!e.dead);if(!e){log.push('no boss '+id);return}e.damage(1e6,P,0);st(5)};
const at=(name,f)=>{const q=G.quest;try{f()}catch(e){log.push('EX '+name+' '+e.message)}st(30);log.push(name+' '+q+'>'+G.quest)};
M();G.quest=9;home();G.player.setWeapon('club');log.push('bench '+B.addPlace('bench',11.5,-6.5,B.groundAt(11.5,-6.5,60),{}).kind);
at('clay/furnace',()=>{gather('clay','clay',6,'club');home();kitAt('furnace',11,-9);st(5)});await tick();
at('ores',()=>{gather('copper','copper_ore',6,'stone_pick');gather('tin','tin_ore',3,'stone_pick');gather('coal','coal',6,'stone_pick')});await tick();
G.flags.furnace=true;at('ingots',()=>{home();M();G.inv.copper_ore=G.inv.tin_ore=50;craft('copper_ingot',2);craft('tin_ingot');craft('bronze_ingot')});
at('anvil',()=>{home();craft('anvil_kit');log.push(D.place('anvil',{x:9,z:-11.5}))});
at('bronze tools',()=>{home();craft('bronze_pick');craft('bronze_axe')});
at('tanner',()=>{home();kitAt('tanner',7,-9);craft('leather',6);craft('leather_armor')});
at('croc',()=>{tp(-62+10,24);st(10);boss('crocKing',-50,24)});
at('bronze war',()=>{home();craft('bronze_sword');craft('bronze_armor')});
at('kitchen',()=>{home();kitAt('pot',9,-6.5);craft('stew',2)});await tick();
at('snow',()=>{home();craft('fur_cloak');tp(-10,-125);st(10)});
at('iron ore',()=>{gather('iron','iron_ore',8,'bronze_pick')});await tick();
at('iron age',()=>{home();M();G.inv.iron_ore=50;craft('iron_ingot',4);craft('iron_pick')});
at('eagle',()=>{tp(-10,-160);st(20);boss('eagleQueen',-10,-160)});
at('iron war',()=>{home();craft('iron_sword');craft('iron_armor')});
at('volcano',()=>{tp(150,-10);st(10);gather('obsidian','obsidian',4,'bronze_pick');home();craft('obsidian_dagger')});await tick();
at('totems',()=>{kitAt('totem',14,-14);kitAt('totem',30,-30)});
at('fort',()=>{home();craft('brick',10);G.buildMat='brick';M();for(let i=0;i<8;i++)log.push(D.place('wall',{e:'h',cx:6+i,cz:8,L:0}))});
at('longbow',()=>{home();G.inv.eagle_plume=3;craft('longbow');craft('iron_arrow')});
at('sail',()=>{home();G.inv.eagle_plume=3;craft('sail')});
at('canoe',()=>{G.inv.scale=2;G.inv.sail=1;M();tp(20,170);st(3);const t=D.refresh();log.push(t&&t.kind);D.interact()});
at('beacon',()=>{M();tp(70,26);st(5);let t=D.refresh();log.push(t&&t.kind);D.interact()});await tick();
at('finale',()=>{G.clock=(Math.floor(G.clock/G.DAY)+0.7)*G.DAY;G.lastPhase=0.7;st(3);tp(70,25);st(2);const t=D.refresh();log.push(t&&t.kind);D.interact();st(20);log.push('finale '+G.finale)});
await new Promise(r=>setTimeout(r,13000));
at('alpha',()=>{st(5);log.push('alpha '+!!G.alpha);if(G.alpha)G.alpha.damage(1e6,P,0)});
at('sail off',()=>{tp(20,175);st(5);const t=D.refresh();log.push(t&&t.kind);D.interact();st(60);log.push('voyage '+!!G.voyage)});
let n=0;while(G.voyage&&!G.voyage.mon&&n++<60){st(60);await new Promise(r=>setTimeout(r,200))}log.push('mon '+!!(G.voyage&&G.voyage.mon));
if(G.voyage&&G.voyage.mon){G.voyage.mon.damage(1e6);for(let i=0;i<10;i++){st(60);await tick()}}
log.push('sailed '+G.sailed+' state '+G.state+' quest '+G.quest);
return JSON.stringify(log)})()"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg=await b.new_page(viewport={'width':320,'height':180})
        pg.on('pageerror',lambda e:print('ERR',str(e)[:600],(e.stack or '')[:500]))
        await pg.goto('http://localhost:8767/index.html?low'); await pg.wait_for_function("__G.state==='title'",timeout=90000)
        await pg.evaluate("document.getElementById('startBtn').click()"); await pg.wait_for_timeout(3000)
        import json
        for l in json.loads(await pg.evaluate(JS)): print(l)
        await b.close()
asyncio.run(main())
