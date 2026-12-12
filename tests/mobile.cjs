const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {test}=require('node:test');
const source=readFileSync('index.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1]+'\n'+readFileSync('experience.js','utf8')+'\n'+['operations.js','landscape.js','flight-deck.js'].map(file=>readFileSync(file,'utf8')).join('\n');
function mobile(){
 const nodes=new Map(),events=new Map(),docEvents=new Map();
 const noop=()=>{},gradient={addColorStop:noop};
 const ctx=new Proxy({measureText:t=>({width:t.length*6}),createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get:(o,k)=>o[k]||noop});
 class Element{
  constructor(id=''){this.id=id;this.style={};this.handlers=new Map();this.captures=new Set();this.children=[];this.textContent='';this.hidden=false;this.disabled=false;this.classes=new Set();
   this.classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c),toggle:(c,on)=>on?this.classes.add(c):this.classes.delete(c)};
  }
  set innerHTML(html){for(const [,id] of html.matchAll(/id="([^"]+)"/g))if(!nodes.has(id))nodes.set(id,new Element(id));}
  append(child){this.children.push(child);if(child.id)nodes.set(child.id,child);}
  setAttribute(){}
  getContext(){return ctx;}
  querySelector(selector){if(!this.small)this.small=new Element();return this.small;}
  addEventListener(type,fn){if(!this.handlers.has(type))this.handlers.set(type,[]);this.handlers.get(type).push(fn);}
  dispatchEvent(e){for(const fn of this.handlers.get(e.type)||[])fn(e);}
  setPointerCapture(id){this.captures.add(id);}
  hasPointerCapture(id){return this.captures.has(id);}
  releasePointerCapture(id){this.captures.delete(id);this.dispatchEvent({type:'lostpointercapture',pointerId:id});}
  getBoundingClientRect(){return this.id==='flight-stick'?{left:24,top:246,width:124,height:124,right:148,bottom:370}:{left:670,top:200,width:80,height:100,right:750,bottom:300};}
 }
 const get=id=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id);};
 const document={body:new Element(),hidden:false,getElementById:get,createElement:()=>new Element(),addEventListener:(type,fn)=>docEvents.set(type,fn)};
 const sandbox={document,Image:class{},addEventListener:(type,fn)=>{if(!events.has(type))events.set(type,[]);events.get(type).push(fn);},requestAnimationFrame:noop,performance:{now:()=>0},location:{search:'?touch=1'},URLSearchParams,matchMedia:()=>({matches:true}),innerWidth:844,innerHeight:390,setTimeout:noop,window:{},Math,assert,
  emit:(id,type,pointerId=1,x=710,y=240)=>get(id).dispatchEvent({type,pointerId,clientX:x,clientY:y,preventDefault:noop,detail:1}),
  globalEvent:type=>{for(const fn of events.get(type)||[])fn();},docEvent:type=>docEvents.get(type)(),node:get};
 vm.createContext(sandbox);vm.runInContext(source+'\nASSETS_OK=true;AUDIO_MUTED=true;ac=()=>({state:"running"});PROGRESS.lastMode="quick";',sandbox);
 vm.runInContext(readFileSync('mobile.js','utf8'),sandbox);
 return code=>vm.runInContext(code,sandbox);
}
test('two pointers can steer and shoot; releasing stick does not release gun',()=>mobile()(`
 emit('m-primary','click');assert.equal(G.state,'play');
 emit('flight-stick','pointerdown',1,117,303);emit('touch-fire','pointerdown',2);
 assert.ok(TOUCH.x>.5);assert.equal(TOUCH.fire,true);update(.016);assert.ok(G.bullets.length>0);
 emit('flight-stick','pointerup',1);assert.equal(TOUCH.x,0);assert.equal(TOUCH.fire,true);
 emit('touch-fire','pointerup',2);assert.equal(TOUCH.fire,false);
`));
test('bomb releases once, while pointer cancel and dragging off cancel safely',()=>mobile()(`
 emit('m-primary','click');emit('touch-bomb','pointerdown',3);assert.equal(G.bombAiming,true);
 emit('touch-bomb','pointerup',3);assert.equal(G.bombs.length,1);
 emit('touch-bomb','pointerup',3);assert.equal(G.bombs.length,1);
 G.helis[0].cdBomb=0;emit('touch-bomb','pointerdown',4);emit('touch-bomb','pointercancel',4);
 assert.equal(G.bombAiming,false);assert.equal(G.bombs.length,1);
 emit('touch-bomb','pointerdown',5);emit('touch-bomb','pointerup',5,400,100);assert.equal(G.bombs.length,1);
`));
test('reinforcement tray cancels held weapons, pauses, purchases and resumes',()=>mobile()(`
 emit('m-primary','click');emit('touch-fire','pointerdown',1);emit('touch-bomb','pointerdown',2);
 emit('m-units','click');assert.equal(G.paused,true);assert.equal(TOUCH.fire,false);assert.equal(G.bombAiming,false);
 const count=G.units.length;node('m-unit-list').children[0].dispatchEvent({type:'click'});
 assert.equal(G.units.length,count+1);assert.equal(G.funds,280);
 emit('m-primary','click');assert.equal(G.paused,false);assert.equal(G.bombs.length,0);
`));
test('rotation and backgrounding clear touches and require explicit resume',()=>mobile()(`
 emit('m-primary','click');emit('touch-bomb','pointerdown',3);emit('touch-fire','pointerdown',4);
 innerWidth=390;innerHeight=844;globalEvent('resize');assert.equal(G.paused,true);
 assert.equal(TOUCH.fire,false);assert.equal(G.bombAiming,false);assert.equal(node('m-rotate').hidden,false);
 innerWidth=844;innerHeight=390;globalEvent('resize');assert.equal(G.paused,true);
 emit('touch-bomb','pointerup',3);assert.equal(G.bombs.length,0);
 emit('m-primary','click');assert.equal(G.paused,false);
 emit('touch-fire','pointerdown',4);document.hidden=true;docEvent('visibilitychange');
 assert.equal(G.paused,true);assert.equal(TOUCH.fire,false);
`));
test('hover assistance holds altitude with fuel but cannot hover with an empty tank',()=>mobile()(`
 emit('m-primary','click');const p=G.helis[0];const y=p.y;
 for(let i=0;i<60;i++)update(1/60);assert.ok(Math.abs(p.y-y)<.001);
 p.fuel=0;p.reserve=0;for(let i=0;i<60;i++)update(1/60);assert.ok(p.y>y+1);
`));
test('mobile UI renders mission, pause, cargo and debrief states',()=>mobile()(`
 TOUCH.render();assert.equal(node('m-title').textContent,'RESCUE RAIDERS');emit('m-primary','click');
 G.helis[0].y=GROUND-30;G.helis[0].cargo=3;TOUCH.render();assert.equal(node('touch-cargo').hidden,false);
 emit('m-pause','click');TOUCH.render();assert.equal(node('m-controls').hidden,true);
 G.state='win';TOUCH.render();assert.equal(node('m-title').textContent,'Mission accomplished');
`));
test('captured instant-action buttons remain enabled through pointer release',()=>mobile()(`
 emit('m-primary','click');Object.assign(G.helis[1],{x:500,y:300});
 emit('touch-missile','pointerdown',6);TOUCH.render();assert.equal(node('touch-missile').disabled,false);
 emit('touch-missile','pointerup',6);TOUCH.render();assert.equal(node('touch-missile').disabled,true);
 G.helis[0].cdMis=0;TOUCH.render();emit('touch-missile','pointerdown',7);
 assert.equal(G.missiles.length,2);
`));
test('mobile difficulty and training selection configure the next sortie',()=>mobile()(`
 node('m-options').children[0].dispatchEvent({type:'click'});emit('m-primary','click');
 assert.equal(G.difficulty,'recruit');assert.equal(G.funds,450);
 G.state='menu';emit('m-tutorial','click');assert.ok(G.tutorial);TOUCH.render();
 assert.equal(node('m-training').hidden,false);assert.ok(node('m-training').textContent.startsWith('1/4'));
`));
test('mobile routine messages stay quiet while van ETA and reserve remain visible',()=>mobile()(`
 emit('m-primary','click');buy(1,'INF');TOUCH.render();assert.equal(node('m-notice').hidden,true);
 const v=spawnUnit(-1,'VAN');v.x=PLAYER_X+70+UT.VAN.spd*20;TOUCH.render();
 assert.equal(node('m-van').textContent,'HQ breach ~0:20');assert.equal(node('m-van').hidden,false);
 G.helis[0].fuel=0;G.helis[0].reserve=12;TOUCH.render();assert.ok(node('m-notice').textContent.includes('RESERVE 12s'));
`));
test('mobile engineers can be bought and passengers parachuted at altitude',()=>mobile()(`
 emit('m-primary','click');emit('m-units','click');
 const buttons=node('m-unit-list').children;assert.equal(buttons.length,5);
 buttons[4].dispatchEvent({type:'click'});assert.equal(G.units[0].type,'ENG');
 const p=G.helis[0];p.cargo=2;p.y=300;G.paused=false;TOUCH.render();
 assert.equal(node('touch-cargo').hidden,false);assert.equal(node('touch-cargo').textContent,'Parachute 1');
`));
test('landed helicopter automatically boards troops without tapping the mobile button',()=>mobile()(`
 emit('m-primary','click');const p=G.helis[0];Object.assign(p,{x:1000,y:GROUND-16,vx:0,vy:0});
 const u=spawnUnit(1,'ENG');u.x=980;u.hp=17;
 update(.4);TOUCH.render();assert.equal(p.cargo,1);assert.equal(p.cargoUnits[0].type,'ENG');
 assert.equal(p.cargoUnits[0].hp,17);assert.equal(node('touch-cargo').textContent,'Drop 1 troops');
 emit('touch-cargo','click');update(.4);assert.equal(p.cargo,0);
`));
test('mobile command tray shares orders, passenger selection and deployment',()=>mobile()(`
 emit('m-primary','click');const p=G.helis[0];p.cargo=2;p.cargoUnits=[{type:'INF',hp:20},{type:'ENG',hp:17}];
 emit('m-units','click');emit('m-hold','click');assert.equal(G.orders.mode,'hold');assert.ok(G.paused);
 node('m-cargo-seats').children[1].dispatchEvent({type:'click'});assert.equal(G.selectedCargo,1);
 emit('m-drop-selected','click');assert.equal(G.paratroopers[0].type,'ENG');assert.equal(p.cargo,1);
 emit('m-shake','click');assert.equal(SETTINGS.shake,.35);emit('m-primary','click');assert.equal(G.paused,false);
`));
test('mobile campaign and optional replay return to the correct debrief',()=>mobile()(`
 emit('m-campaign','click');assert.equal(G.campaign,0);recordReplay(.2);recordReplay(.2);endGame(true,'Test');TOUCH.render();
 assert.equal(node('m-replay').hidden,false);emit('m-replay','click');TOUCH.render();assert.equal(node('m-modal').hidden,true);
 emit('m-replay-close','click');TOUCH.render();assert.equal(node('m-modal').hidden,false);emit('m-primary','click');assert.equal(G.campaign,1);
`));

test('mobile group controls isolate armor, preserve preferences and resume a checkpoint',()=>mobile()(`
 emit('m-weather','click');emit('m-night','click');emit('m-campaign','click');assert.equal(G.environment.weather,'gusts');assert.equal(G.environment.night,true);
 emit('m-units','click');emit('m-group-armor','click');emit('m-hold','click');
 assert.equal(G.groupOrders.armor.mode,'hold');assert.equal(G.groupOrders.infantry.mode,'advance');
 emit('m-formation','click');assert.equal(G.formation,false);emit('m-primary','click');
 endGame(true,'Captured');newGame();TOUCH.render();assert.equal(node('m-resume').disabled,false);emit('m-resume','click');assert.equal(G.campaign,1);
`));
test('mobile academy exposes engineering commands and bailout leaves the tray safely',()=>mobile()(`
 emit('m-academy','click');TOUCH.render();assert.equal(G.tutorial.advanced,true);assert.equal(node('m-units').disabled,false);
 newGame();G.state='play';G.helis[0].hp=30;emit('m-units','click');TOUCH.render();assert.equal(node('m-bailout').disabled,false);
 emit('m-bailout','click');assert.equal(G.paused,false);assert.equal(G.helis[0].dead,true);assert.equal(G.paratroopers.filter(u=>u.pilot).length,1);
`));
test('mobile replay offers slow motion and follow-camera controls without resuming battle',()=>mobile()(`
 emit('m-primary','click');G.time=1;recordReplay(.2);G.time=2;recordReplay(.2);endGame(true,'Test');emit('m-replay','click');TOUCH.render();
 assert.equal(node('m-replay-controls').hidden,false);emit('m-replay-speed','click');assert.equal(G.replay.speed,.35);
 emit('m-replay-focus','click');assert.equal(G.replay.follow,false);emit('m-replay-close','click');assert.equal(G.state,'win');
`));


test('opening a different mobile panel restores its heading without resetting an active scroll',()=>mobile()(`
 TOUCH.render();const panel=node('m-modal').querySelector('.panel');panel.scrollTop=150;TOUCH.render();assert.equal(panel.scrollTop,150);
 emit('m-primary','click');TOUCH.render();emit('m-units','click');TOUCH.render();assert.equal(panel.scrollTop,0);
 panel.scrollTop=180;TOUCH.render();assert.equal(panel.scrollTop,180);
 emit('m-primary','click');TOUCH.render();emit('m-pause','click');TOUCH.render();assert.equal(panel.scrollTop,0);
`));
test('mobile pause can quit to the menu, which offers quick battle and combat school',()=>mobile()(`
 emit('m-primary','click');assert.equal(G.state,'play');emit('m-pause','click');TOUCH.render();
 assert.equal(node('m-quit').hidden,false);emit('m-quit','click');assert.equal(G.state,'menu');TOUCH.render();assert.equal(node('m-quit').hidden,true);
 assert.equal(node('m-fullscreen').hidden,true);
 emit('m-combat','click');assert.equal(G.tutorial.combat,true);TOUCH.render();assert.ok(node('m-training').textContent.includes('COMMAND'));
 newGame();PROGRESS.lastMode='campaign';TOUCH.render();assert.equal(node('m-quick').hidden,false);emit('m-quick','click');assert.equal(G.state,'play');assert.equal(G.tutorial,null);
`));
test('a first-time mobile player is pointed at rescue, and missile warnings use the shared check',()=>mobile()(`
 PROGRESS.lastMode=null;PROGRESS.lessons=0;TOUCH.render();assert.equal(node('m-primary').textContent,'First Light');
 emit('m-primary','click');assert.ok(G.firstLight);TOUCH.render();assert.ok(node('m-weapons').hidden);
 newGame();emit('m-quick','click');const p=G.helis[0];p.hp=14;G.missiles.push(mkMissile(p.x+600,p.y,p,-1));TOUCH.render();assert.ok(node('m-notice').textContent.includes('MISSILE'));
`));
test('routine HUD updates are throttled while explicit renders and state changes flush',()=>mobile()(`
 let now=0;performance.now=()=>now;G.state='play';G.paused=false;TOUCH.render();
 const initial=node('m-funds').textContent;G.funds+=10;
 now=16;TOUCH.render(false);assert.equal(node('m-funds').textContent,initial);
 now=51;TOUCH.render(false);assert.equal(node('m-funds').textContent,'$'+G.funds);
 G.funds+=10;TOUCH.render();assert.equal(node('m-funds').textContent,'$'+G.funds);
 G.paused=true;TOUCH.render(false);assert.equal(node('m-modal').hidden,false);
`));
