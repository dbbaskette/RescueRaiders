'use strict';
// Shared operations layer: no browser UI dependencies in simulation or persistence.
function initOperations(g){
  g.group='all';g.groupOrders={infantry:{mode:'advance',x:0},armor:{mode:'advance',x:0},support:{mode:'advance',x:0}};
  g.formation=true;g.environment={weather:SETTINGS.weather||'clear',night:!!SETTINGS.night};
  g.nextReplayId=1;g.enemyMuster=0;g.radio=null;g.radioUntil=0;
  g.stats.pilotsRescued=0;g.academyEvents={};
}
// lastMode and lessons let the menu point a first-time player at training and a returning one at what they flew last.
const MODES=['quick','campaign','training','academy','combat'];
function loadProgress(){
  const fallback={version:1,checkpoint:null,lastMode:null,lessons:0};
  try{
    const data=JSON.parse(localStorage.getItem('rescue-raiders.operations.v1'));
    if(!data||data.version!==1)return fallback;
    const prefs=data.preferences||{};
    if(['recruit','normal','veteran'].includes(prefs.difficulty))SETTINGS.difficulty=prefs.difficulty;
    if([0,.35,1].includes(prefs.shake))SETTINGS.shake=prefs.shake;
    if(['clear','gusts','rain'].includes(prefs.weather))SETTINGS.weather=prefs.weather;
    for(const key of ['master','music','effects'])if(Number.isFinite(prefs[key]))SETTINGS[key]=clamp(prefs[key],0,1);
    SETTINGS.floating=prefs.floating===true;
    if(typeof prefs.night==='boolean')SETTINGS.night=prefs.night;
    if(typeof prefs.muted==='boolean')AUDIO_MUTED=prefs.muted;
    return {version:1,firstLight:data.firstLight===true,checkpoint:Number.isInteger(data.checkpoint)&&data.checkpoint>=0&&data.checkpoint<3?data.checkpoint:null,complete:data.complete===true,
      lastMode:MODES.includes(data.lastMode)?data.lastMode:null,lessons:Number.isInteger(data.lessons)?clamp(data.lessons,0,3):0};
  }catch{return fallback;}
}
const PROGRESS=loadProgress();
function saveProgress(){
  try{localStorage.setItem('rescue-raiders.operations.v1',JSON.stringify({...PROGRESS,preferences:{master:SETTINGS.master,music:SETTINGS.music,effects:SETTINGS.effects,floating:SETTINGS.floating,difficulty:SETTINGS.difficulty,shake:SETTINGS.shake,weather:SETTINGS.weather||'clear',night:!!SETTINGS.night,muted:AUDIO_MUTED}}));PROGRESS.sessionOnly=false;return true;}
  catch{PROGRESS.sessionOnly=true;return false;}
}
function setDifficulty(id){if(Object.hasOwn(DIFFICULTIES,id)){SETTINGS.difficulty=id;saveProgress();}}
function saveCheckpoint(index,complete=false){PROGRESS.checkpoint=index;PROGRESS.complete=complete;saveProgress();}
function resumeCampaign(){if(PROGRESS.checkpoint!==null)startCampaign(PROGRESS.checkpoint);}
function rememberMode(mode){if(PROGRESS.lastMode!==mode){PROGRESS.lastMode=mode;saveProgress();}}
function startQuickBattle(){newGame();G.state='play';rememberMode('quick');}
const LESSONS=[
  {id:'training',name:'Training sortie',short:'Training',key:'T',start:()=>startTutorial()},
  {id:'academy',name:'Flight academy',short:'Academy',key:'Y',start:()=>startAcademy()},
  {id:'combat',name:'Combat school',short:'Combat',key:'K',start:()=>startCombatSchool()}
];
function lessonIndex(){return !G.tutorial?-1:G.tutorial.combat?2:G.tutorial.advanced?1:0;}
function completeLesson(){const done=lessonIndex()+1;if(done>PROGRESS.lessons){PROGRESS.lessons=done;saveProgress();}}
function primarySortie(){
  const campaign=PROGRESS.checkpoint!==null?{id:'campaign',label:'Resume campaign · mission '+(PROGRESS.checkpoint+1),start:resumeCampaign}:{id:'campaign',label:'Start campaign',start:()=>startCampaign()};
  if(PROGRESS.lastMode==='quick')return {id:'quick',label:'Quick battle',start:startQuickBattle};
  if(PROGRESS.lastMode==='campaign')return campaign;
  if(!PROGRESS.lastMode&&(PROGRESS.firstLight||PROGRESS.checkpoint!==null))return campaign;
  if(!PROGRESS.lastMode&&!PROGRESS.lessons)return {id:'rescue',label:'First Light',start:startFirstLight};
  const lesson=LESSONS[PROGRESS.lessons];
  return lesson?{id:lesson.id,label:PROGRESS.lessons?'Next lesson: '+lesson.name:'Start training',start:lesson.start}:campaign;
}
function cycleWeather(){const options=['clear','gusts','rain'];SETTINGS.weather=options[(options.indexOf(SETTINGS.weather||'clear')+1)%options.length];saveProgress();}
function toggleNight(){SETTINGS.night=!SETTINGS.night;saveProgress();}
function weatherLabel(){return {clear:'Clear',gusts:'Gusty',rain:'Rain'}[SETTINGS.weather||'clear'];}
function environmentWind(time){
  const weather=G.environment?.weather||'clear';
  if(weather==='gusts')return 32+Math.sin(time*.23)*22+Math.sin(time*1.1)*7;
  if(weather==='rain')return -28+Math.sin(time*.19)*14;
  return 16+Math.sin(time*.17)*9;
}
function applyWind(h,dt){
  if(h.y>=GROUND-24)return;
  // Modest lateral aerodynamic force; touch hover assist still requires pilot correction in weather.
  const factor=G.environment?.weather==='clear'?.12:.65;
  h.vx+=windAt(G.time)*factor*dt;
}
function returnGuidance(p=G.helis[0]){
  if(p.dead||G.firstLight||G.tutorial&&!G.tutorial.combat)return null;
  const pads=[{x:HOME_PAD,name:'HQ',kind:'hq'},...G.bunkers.filter(b=>b.owner===1).map(b=>({x:forwardPadX(b),name:'Forward pad',kind:'forward'}))];
  const pad=pads.sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
  const distance=Math.abs(pad.x-p.x),direction=Math.sign(pad.x-p.x)||-1;
  const speed=clamp(170+direction*windAt(G.time)*.25,110,195);
  const seconds=distance/speed+Math.max(0,GROUND-22-p.y)/110+5;
  const fuel=seconds*FUEL_BURN*(1+speed/430),warning=p.fuel<=fuel+8;
  if(distance<=4&&p.service===pad.kind)return {...pad,distance,seconds:0,fuel:0,warning:false,label:pad.name+' · Servicing'};
  if(distance<=4)return {...pad,distance,seconds,fuel,warning,label:pad.name+' · Descend to service'};
  return {...pad,distance,seconds,fuel,warning,label:`${direction<0?'◀':'▶'} ${pad.name} ${Math.round(distance)}m · ~${Math.ceil(fuel)}% fuel${warning?' · RETURN':''}`};
}
function unitGroup(u){return ['INF','ENG'].includes(u.type)?'infantry':u.type==='TANK'?'armor':'support';}
function selectGroup(group){if(['all','infantry','armor','support'].includes(group))G.group=group;}
function cycleGroup(){const groups=['all','infantry','armor','support'];selectGroup(groups[(groups.indexOf(G.group)+1)%groups.length]);}
function activeOrder(){
  if(G.group!=='all')return G.groupOrders[G.group];
  const orders=Object.values(G.groupOrders),first=orders[0];
  return orders.every(order=>order.mode===first.mode&&(order.mode!=='rally'||order.x===first.x))?first:{mode:'mixed'};
}
function orderFor(u){return G.groupOrders[unitGroup(u)]||G.orders;}
function formationRank(u){return {TANK:4,INF:3,ENG:3,AA:2,VAN:1}[u.type];}
// Escorts stop to fight short of the opposing HQ, so a Van inside its final run leaves formation and may pass them.
const VAN_DASH=680;
function vanDash(u){return u.type==='VAN'&&(u.side>0?ENEMY_X-70-u.x:u.x-(PLAYER_X+70))<VAN_DASH;}
// The escort setting is the player's; the enemy column always keeps formation.
function formationOn(side){return side!==1||G.formation;}
function canPass(u,o){return u.side===o.side&&(vanDash(u)||formationOn(u.side)&&formationRank(u)>formationRank(o)&&!(u.side===1&&orderFor(u).mode!=='advance'));}
function convoyLeaders(){
  const sides={1:{},'-1':{}};
  for(const u of G.units){
    if(u.rescue||u.pilot||u.awaitingPickup||u.side===-1&&!u.aiReleased)continue;
    const role=u.type==='TANK'?'tank':u.type==='INF'||u.type==='AA'?'escort':null;
    if(!role)continue;
    const leaders=sides[u.side],prior=leaders[role];
    if(!prior||(u.x-prior.x)*u.side>=0)leaders[role]=u;
  }
  return sides;
}
function convoyMovement(u,leads){
  if(vanDash(u)||!formationOn(u.side)||u.type==='TANK'||u.type==='ENG')return {move:true,dir:u.side};
  const leaders=(leads||convoyLeaders())[u.side];
  if(!leaders.tank&&u.type!=='VAN')return {move:true,dir:u.side};
  const lead=leaders.tank||leaders.escort;
  if(!lead)return {move:false,dir:u.side};
  const gap=(lead.x-u.x)*u.side,spacing={INF:65,AA:125,VAN:210}[u.type]||65;
  return {move:gap>spacing,dir:u.side,speed:Math.min(UT[u.type].spd,UT[lead.type].spd+Math.max(0,gap-spacing-20)*.2)};
}
function enemyMovement(u,leads){
  if(u.type==='ENG'){
    const target=G.turrets.filter(t=>(t.side!==-1||t.hp<t.maxhp)&&Math.abs(t.x-u.x)<1400).sort((a,b)=>Math.abs(a.x-u.x)-Math.abs(b.x-u.x))[0];
    if(target)return {move:Math.abs(target.x-u.x)>45,dir:Math.sign(target.x-u.x)||-1};
  }
  if(!u.aiReleased)return {move:false,dir:-1};
  return convoyMovement(u,leads);
}
function radio(message){if(G.time<G.radioUntil)return;G.radio={text:message,until:G.time+5};G.radioUntil=G.time+9;if(AC){noise(.16,2300,.045);SFX.blip();}}
const ROUTE=[
  {x:1700,name:'Pine Ridge'},{x:3600,name:'River Bridge'},
  {x:5350,name:'Mill Works'},{x:7100,name:'East Junction'}
];
function updateOperations(dt){
  if(escortMission()){
    const van=G.units.find(u=>u.side===1&&u.type==='VAN');
    const sector=van&&ROUTE.findLast(stop=>van.x>=stop.x);
    if(sector&&G.sector!==sector.name&&G.time>=G.radioUntil){
      G.sector=sector.name;
      radio('Convoy passing '+sector.name);
    }
  }
  const waiting=G.units.filter(u=>u.side===-1&&!u.aiReleased&&u.type!=='ENG');
  G.enemyMuster=waiting.length?G.enemyMuster+dt:0;
  if(waiting.length&&((waiting.some(u=>u.type==='TANK')&&waiting.some(u=>u.type==='AA')&&waiting.filter(u=>u.type==='INF').length>=3)||G.enemyMuster>45)){
    waiting.forEach(u=>u.aiReleased=true);G.enemyMuster=0;radio('RADIO · Enemy column advancing');
  }
  const p=G.helis[0];
  if(!p.dead&&p.service==='hq'){
    const manifest=cargoManifest(p),pilots=manifest.filter(c=>c.pilot).length;
    if(pilots){p.cargoUnits=manifest.filter(c=>!c.pilot);p.cargo=p.cargoUnits.length;selectCargo(0);G.funds+=pilots*150;G.score+=pilots*250;G.stats.pilotsRescued+=pilots;radio('RESCUE · Pilot home · $150 recovery bonus');}
  }
  if(G.radio&&G.time>G.radio.until)G.radio=null;
}
function canBailout(){const p=G.helis[0];return G.state==='play'&&!G.firstLight&&!G.tutorial&&!p.dead&&p.hp<=35&&p.y<GROUND-130&&G.lives>1;}
function bailout(){
  if(!canBailout())return false;
  const p=G.helis[0],x=p.x,y=p.y,vx=p.vx;
  while(p.cargo)troopTransfer(p,true);
  const pilot=spawnUnit(1,'INF');G.units.splice(G.units.indexOf(pilot),1);
  Object.assign(pilot,{x,y:y+20,vx:vx*.5,vy:70,pilot:true,chuteAge:0});G.paratroopers.push(pilot);
  hurtHeli(p,10000,{x,y,cause:'Pilot bailed out'});p.respawn=5;G.academyEvents.bailout=true;
  radio('MAYDAY · Pilot under canopy · Recover on your next helicopter');return true;
}
function recoveryMarker(){
  const pilot=G.units.find(u=>u.pilot)||G.paratroopers.find(u=>u.pilot);
  if(!pilot||G.replayView)return;
  const screenX=pilot.x-G.camX;
  const margin=TOUCH.active?208:95;
  const x=clamp(screenX,margin,W-margin);
  const direction=screenX<margin?'◀ Pilot':screenX>W-margin?'Pilot ▶':'Recover pilot';
  flightTag(direction,x,(pilot.y??GROUND)-65,'#ffe2a1');
}

function startAcademy(){
  startTutorial();G.tutorial={advanced:true,step:0};G.environment={weather:'clear',night:false};
  G.bunkers=[];G.turrets=[{x:1080,y:GROUND-22,type:'TURRET',side:0,hp:0,maxhp:100,cd:1}];
  const p=G.helis[0];Object.assign(p,{x:650,y:GROUND-22});
  const engineer=spawnUnit(1,'ENG');engineer.x=630;const infantry=spawnUnit(1,'INF');infantry.x=610;
  rememberMode('academy');
}
// Combat school covers what the first two lessons leave out: buying units, refuelling, flares and balloon cables.
function startCombatSchool(){
  startTutorial();G.tutorial={advanced:true,combat:true,step:0,missileAt:0};G.environment={weather:'clear',night:false};
  G.turrets=[];G.funds=200;G.groupOrders.infantry={mode:'hold',x:0};
  // One hostile balloon over an empty bunker: a live cable to cross and nothing that shoots back.
  G.bunkers=[{x:900,y:GROUND-20,type:'BUNKER',owner:-1,side:-1,hp:0,maxhp:90,garrison:0,cd:2,capPulse:0,
    balloonHp:40,balloonMax:40,balloonDead:false,balloonRespawn:0,cableHp:30,cableBroken:false}];
  rememberMode('combat');
}
function combatHint(){
  return [
    TOUCH.active?'1/4 · Open COMMAND and deploy Infantry from HQ':'1/4 · Reinforce: press 1 or use Command to deploy from HQ',
    '2/4 · Low fuel: land on the HQ pad and stay until fuel passes 60%',
    TOUCH.active?'3/4 · Climb. When MISSILE shows, tap FLARE':'3/4 · Climb. When MISSILE INBOUND shows, press C for flares',
    '4/4 · Balloon ahead: fly over it or shoot its cable, then pass it'
  ][G.tutorial.step];
}
function updateCombatSchool(){
  const t=G.tutorial,p=G.helis[0];
  if(t.step===0&&Object.values(G.stats.deployed).some(Boolean)){t.step=1;p.fuel=Math.min(p.fuel,LOW_FUEL-4);SFX.blip();}
  else if(t.step===1&&p.service==='hq'&&p.fuel>=60){t.step=2;t.missileAt=G.time+2;SFX.blip();}
  else if(t.step===2){
    if(G.academyEvents.decoyed){t.step=3;p.hp=p.maxhp;SFX.blip();}
    // A training round is relaunched until one is decoyed; hull and flares are restored so a miss costs nothing.
    else if(p.y<GROUND-150&&G.time>=t.missileAt&&!incomingMissile()){
      t.missileAt=G.time+7;p.hp=p.maxhp;p.flares=FLARES;
      G.missiles.push(mkMissile(Math.min(p.x+700,1480),170,p,-1));SFX.missile(p.x+700);
    }
  }else if(t.step===3&&p.x>=G.bunkers[0].x+200)endGame(true,'COMBAT SCHOOL COMPLETE — READY FOR THE CAMPAIGN');
}
function academyHint(){
  if(G.tutorial.combat)return combatHint();
  return [
    '1/5 · Land at 650m; board both troops',
    TOUCH.active?'2/5 · Climb above 130m; COMMAND → select ENG → Deploy selected near 1050m':'2/5 · Climb >130m; Q: engineer · F: drop near 1050m',
    '3/5 · Engineer: land and capture turret at 1080m',
    '4/5 · Let the engineer finish repairing the turret',
    TOUCH.active?'5/5 · COMMAND → select Armor → Hold, then Rally at helicopter':'5/5 · Tab: Armor · X: Hold · V: Rally'
  ][G.tutorial.step];
}
function updateAcademy(){
  if(G.tutorial.combat){updateCombatSchool();return;}
  const t=G.tutorial,p=G.helis[0],turret=G.turrets[0];
  if(t.step===0&&cargoManifest(p).some(c=>c.type==='ENG')&&p.cargo>=2)t.step=1;
  if(t.step===1&&G.academyEvents.engineerDrop)t.step=2;
  if(t.step===2&&turret.side===1)t.step=3;
  if(t.step===3&&turret.hp>=100){t.step=4;const tank=spawnUnit(1,'TANK');tank.x=800;}
  if(t.step===4&&G.academyEvents.armorHold&&G.academyEvents.armorRally)endGame(true,'FLIGHT ACADEMY COMPLETE');
}

// A fuselage rectangle rotates with the same pitch as its rendered sprite. Skids sit 22px below its center.
function heliBodyHit(h,x,y,padding=0){
  const dx=x-h.x,dy=y-h.y,c=Math.cos(h.pitch||0),s=Math.sin(h.pitch||0);
  return Math.abs(dx*c+dy*s-h.dir*8)<32+padding&&Math.abs(-dx*s+dy*c-3)<12+padding;
}
function heliCableHit(h,b){
  const pitch=h.pitch||0,halfWidth=Math.abs(Math.cos(pitch))*32+Math.abs(Math.sin(pitch))*12;
  return Math.abs(h.x+h.dir*8-b.x)<halfWidth&&h.y+15>BALLOON_Y+20&&h.y-12<GROUND-26;
}
function drawWeather(){
  if(G.environment?.weather!=='rain')return;
  cx.save();cx.fillStyle='rgba(111,132,142,.13)';cx.fillRect(0,0,W,GROUND);
  const flash=G.time%19;
  if(flash>16&&flash<16.18&&SETTINGS.shake){
    cx.fillStyle='rgba(217,237,255,.14)';cx.fillRect(0,0,W,H);
  }
  const wind=windAt(G.time),count=TOUCH.active?65:160;
  cx.strokeStyle='rgba(197,215,215,.23)';cx.lineWidth=.8;cx.beginPath();
  for(let i=0;i<count;i++){
    const x=((hash(i+301)*W+G.time*wind*2-G.camX*.1)%W+W)%W,y=(hash(i+812)*GROUND+G.time*440)%GROUND;
    cx.moveTo(x,y);cx.lineTo(x+wind*.06,y+14);
  }cx.stroke();
  for(let i=Math.floor(G.camX/110);i<(G.camX+W)/110;i++){
    const x=i*110+hash(i+77)*45-G.camX;
    cx.fillStyle='rgba(168,191,187,.18)';cx.beginPath();cx.ellipse(x,GROUND+4+hash(i)*20,12+hash(i+6)*24,1.3,0,0,7);cx.fill();
    const phase=(G.time*2.2+hash(i+42))%1;
    drawRipple(x,GROUND+4+hash(i)*20,phase);
  }
  for(const h of G.helis)if(!h.dead&&enginePowered(h)&&h.y>GROUND-100&&onScreen(h.x)){
    const reach=1-(GROUND-h.y)/100;
    for(const dir of [-1,1]){
      cx.globalAlpha=reach*.35;
      drawGlow('light','#cddada',h.x-G.camX+dir*(28+reach*28),GROUND-4,38,5+reach*7);
    }
  }
  cx.restore();
  function drawRipple(x,y,phase){
    cx.strokeStyle='rgba(199,216,217,'+((1-phase)*.45)+')';
    cx.beginPath();cx.ellipse(x,y,1+phase*16,1+phase*1.8,0,0,7);cx.stroke();
  }
}
let nightSurfaces;
function nightLighting(){
  if(nightSurfaces)return nightSurfaces;
  if(typeof document.createElement!=='function')return null;
  const mask=document.createElement('canvas');mask.width=W/2;mask.height=H/2;
  const c=mask.getContext('2d');c.scale(.5,.5);
  const ambient=c.createLinearGradient(0,0,0,H);
  ambient.addColorStop(0,'rgba(5,12,30,.08)');ambient.addColorStop(.6,'rgba(8,18,36,.16)');ambient.addColorStop(1,'rgba(7,16,26,.48)');
  const beam=document.createElement('canvas');beam.width=64;beam.height=128;
  const beamCtx=beam.getContext('2d'),pixels=beamCtx.createImageData(64,128);
  for(let y=0;y<128;y++)for(let x=0;x<64;x++){
    const depth=(y+1)/128,across=(x-31.5)/(2+29*depth);
    pixels.data[(y*64+x)*4+3]=145*Math.exp(-across*across*3.5)*(1-depth*.55)*Math.min(1,(1-depth)*12);
  }
  beamCtx.putImageData(pixels,0,0);
  return nightSurfaces={mask,c,ambient,beam};
}
function drawNight(){
  if(!G.environment?.night)return;
  const lighting=nightLighting();
  if(!lighting){cx.fillStyle=sceneGradient('night');cx.fillRect(-24,-24,W+48,H+48);return;}
  const {mask,c,ambient,beam}=lighting;
  c.globalCompositeOperation='copy';c.fillStyle=ambient;c.fillRect(0,0,W,H);
  c.globalCompositeOperation='destination-out';
  const pool=glowSprite('light','#fff');
  function light(x,y,rx,ry,strength){
    c.globalAlpha=strength;c.drawImage(pool,x-rx,y-ry,rx*2,ry*2);
  }
  function cone(x,y,dx,dy,width){
    c.save();c.globalAlpha=.92;c.translate(x,y);c.rotate(Math.atan2(-dx,dy));
    c.drawImage(beam,-width/2,0,width,Math.hypot(dx,dy));c.restore();
  }
  for(const h of G.helis)if(!h.dead&&onScreen(h.x)){
    const x=h.x-G.camX+h.dir*29,y=h.y+8,dy=Math.max(7,GROUND-y),dx=h.dir*dy*.42;
    light(h.x-G.camX,h.y,96,44,.9);cone(x,y,dx,dy,dy*.66);light(x+dx,GROUND,dy*.36+20,19,.74);
  }
  for(const t of G.turrets)if(t.hp>0&&onScreen(t.x)){
    const angle=-1.57+Math.sin(G.time*.45+t.x)*.8;
    cone(t.x-G.camX,GROUND-24,Math.cos(angle)*320,Math.sin(angle)*320,105);
  }
  function pad(wx){if(onScreen(wx))light(wx-G.camX,GROUND-8,96,55,.9);}
  pad(PLAYER_X+137);pad(ENEMY_X+137);
  for(const b of G.bunkers)if(b.owner===1)pad(forwardPadX(b));
  for(const u of G.units)if(u.fireFlash>0&&onScreen(u.x))light(u.x-G.camX,GROUND-18,60,45,.8);
  for(let i=G.parts.length-1,pools=0;i>=0&&pools<32;i--){
    const part=G.parts[i];if(!part.add||part.streak||!onScreen(part.x))continue;
    const r=Math.min(95,(part.s||4)*4);light(part.x-G.camX,part.y,r,r,.7);pools++;
  }
  c.globalAlpha=1;cx.drawImage(mask,-1,-1,W+2,H+2);
  cx.save();cx.globalCompositeOperation='lighter';
  // The player's navigation lamp is attached to the selected aircraft.
  for(const h of G.helis)if(h.side<0&&!h.dead&&onScreen(h.x)){
    cx.save();cx.translate(h.x-G.camX,h.y+(h.settle||0)*2);cx.rotate(h.pitch||0);
    drawGlow('light','#fd7354',-h.dir*42,3,6);cx.restore();
  }
  for(const wx of [PLAYER_X,ENEMY_X])if(onScreen(wx)){
    for(let i=-2;i<=2;i++)drawGlow('light','rgba(255,187,112,.32)',wx-G.camX+i*54,GROUND-94,9,13);
  }
  for(const p of G.parts)if(p.bounce&&onScreen(p.x))drawGlow('muzzle','',p.x-G.camX,p.y,p.s);
  cx.restore();
}
initOperations(G);
