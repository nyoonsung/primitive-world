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

const A=G.Abyss,Y=()=>A.st(),w=ms=>new Promise(r=>setTimeout(r,ms));home();for(const [k,x,z] of [['bench',11.5,-6.5],['anvil',9,-11.5],['furnace',11,-9],['pot',9,-6.5],['tanner',7,-9]])B.addPlace(k,x,z,B.groundAt(x,z,60),{});G.flags.furnace=G.flags.anvilBuilt=true;G.quest=21;
const Aat=(n,f)=>{const q=Y().stage;try{f()}catch(e){log.push('EX '+n+' '+e.stack.slice(0,300))}st(40);log.push(n+' '+q+'>'+Y().stage)};
Aat('locked',()=>{tp(104,80);st(3);G.player.setWeapon('fist');log.push(D.refresh()?.label);D.interact()});
Aat('break',()=>{G.tools.iron_pick=true;G.player.setWeapon('iron_pick');for(let i=0;i<4;i++){D.refresh();D.interact();st(2)}log.push(D.refresh()?.label);D.interact()});
await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();Aat('arrive',()=>{st(5);log.push('under '+G.under+' '+P.x.toFixed(0)+' y'+P.y.toFixed(1))});
Aat('wood',()=>{gather('glowcap','glowcap',6,'iron_pick');gather('glowmoss','glow_silk',4,'iron_pick')});
Aat('ores',()=>{gather('moon','moon_ore',8,'iron_pick');gather('lumen','lumen',6,'iron_pick')});
D.writeSave();const sv=JSON.parse(localStorage['primalwild.save.v3']||localStorage[Object.keys(localStorage).find(k=>k.startsWith('primalwild.save'))]);log.push('saved pos '+sv.pos.map(v=>v|0)+' abyss '+JSON.stringify(sv.flags.abyss));
Aat('up',()=>{tp(1000,88);st(3);log.push(D.refresh()?.label);D.interact()});await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();st(3);log.push('under '+G.under);
Aat('forge',()=>{home();G.inv.moon_ore=99;G.inv.lumen=99;G.inv.glow_silk=99;G.inv.glowcap=99;craft('moon_ingot',4);for(const id of ['moon_pick','moon_sword','moon_spear','moon_bow','moon_arrow','moon_shield','moon_armor','lumen_lantern','glow_stew','glow_tonic']){G.inv.moon_ingot=50;craft(id)}});
Aat('down',()=>{tp(104,80);st(3);D.refresh();D.interact()});await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();
Aat('steles',()=>{for(const [x,z] of [[946,6],[1074,40],[986,-70]]){tp(x+1.6,z);st(3);log.push(D.refresh()?.label);D.interact();st(3)}});
Aat('brazier',()=>{for(let i=0;i<3;i++){const b=A._O.braz[i];tp(b.x+1.8,b.z);st(2);log.push(D.refresh()?.label);D.interact()}});
// 실제 전투: 달은 검으로 근접 공격만 해서 깬다
let T=0,hits=0,dmg=0;const hp0=[];Aat('golem',()=>{st(200);const e=A._O.golem;G.player.setWeapon('moon_sword');while(!e.dead&&T<60*300){let tg=e;if(e.shielded&&A._O.pillars.length)tg=A._O.pillars[0];const dx=tg.pos.x-P.x,dz=tg.pos.z-P.z,d=Math.hypot(dx,dz);if(d>tg.r+1.6){P.x+=dx/d*0.09;P.z+=dz/d*0.09}G.dbg.setCam(Math.atan2(dx,dz),0);G.player.yaw=Math.atan2(dx,dz);D.mouse.l=true;const h=G.hp;G.st=100;G.hunger=90;G.invuln=Math.min(G.invuln,0.3);G.hitStop=0;D.step(1/60);if(G.hp<h-1){hits++;dmg+=h-G.hp}G.hp=G.maxHp;T++}D.mouse.l=false;log.push('fight '+(T/60).toFixed(0)+'s hits '+hits+' dmg '+dmg.toFixed(0)+' dead '+e.dead);st(300)});
Aat('charm',()=>{log.push('heart '+G.inv.abyss_heart);tp(1000,86);G.inv.abyss_heart=Math.max(1,G.inv.abyss_heart);D.refresh();const l=D.refresh();log.push(l&&l.label);D.interact()});await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();
Aat('charm2',()=>{home();G.inv.moon_ingot=9;const h=G.maxHp;craft('heart_charm');st(5);log.push('maxHp '+h+'>'+G.maxHp)});st(60);
tp(104,80);st(3);D.refresh();D.interact();await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();st(3);
Aat('spring',()=>{const m=A._O.springs[0];tp(m.x+6,m.z);st(5);P.x=m.x;P.z=m.z;let top=0;const hp=G.hp;for(let i=0;i<140;i++){D.step(1/60);P.x+=(m.x+(i>3?0:0)-P.x)*.2;P.z+=(m.z-P.z)*.2;top=Math.max(top,P.y-m.y);if(i>90)P.x+=3}log.push('top '+top.toFixed(1)+' hp '+hp.toFixed(0)+'>'+G.hp.toFixed(0)+' wisps '+A.st().wisps.filter(Boolean).length)});
Aat('wisps',()=>{A._O.wisps.forEach((q,i)=>{if(i<8){const m=A._O.springs[i];tp(m.x,m.z);for(let k=0;k<70;k++){G.invuln=9;D.step(1/60)}tp(m.x+5,m.z);st(5)}else{tp(q.x,q.z);st(5)}});log.push('wisps '+JSON.stringify(A.st().wisps)+' wings '+G.flags.wings)});
Aat('djump',()=>{tp(1000,60);st(30);const y0=P.y;D.pressed.add('Space');let t=0;for(let i=0;i<60;i++){if(i==18)D.pressed.add('Space');D.step(1/60);t=Math.max(t,P.y-y0)}log.push('jump top '+t.toFixed(2)+' (한 번이면 1.2)')});
Aat('reso',()=>{A._O.resT=0;st(3);const b=G.inv.glowcap||0;gather('glowcap','glowcap',12,'iron_pick');log.push('res '+A._O.res.toFixed(0)+' n '+A.st().resN)});
Aat('chests',()=>{for(const c of A._O.chests){tp(c.x+1.6,c.z);st(3);log.push(D.refresh()?.label);D.interact();st(2)}});
Aat('lord',()=>{tp(962,-24);st(20);const e=A._O.lord;log.push('lord '+(e&&e.name)+' hp '+(e&&e.hp));if(e){for(let i=0;i<400&&!e.dead;i++){G.invuln=9;e.damage(80,P);D.step(1/60)}log.push('dead '+e.dead)}});st(60);Aat('rest',()=>{A.st().resN=6;st(120)});st(60);log.push('final stage '+A.st().stage+' maxHp '+G.maxHp);
tp(1000,88);st(3);D.refresh();D.interact();await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();st(3);
// 심연에서 쓰러지면 섬으로
tp(104,80);st(3);D.refresh();D.interact();await (async()=>{for(let k=0;k<80;k++){await w(500);if(!A._O.busy)break}})();st(3);G.invuln=0;G.hp=0.1;G.hurtPlayer(50,null,0);for(let i=0;i<260;i++)D.step(1/60);log.push('after death under '+G.under+' x'+P.x.toFixed(0)+' hp '+G.hp.toFixed(0));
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
