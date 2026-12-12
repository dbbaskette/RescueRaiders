'use strict';
// Shared mission, transport, command and presentation behavior for both interfaces.
const MISSIONS=[
  {name:'Foothold',aircraft:'utility',brief:'Capture the marked bunker.',kind:'capture',par:150,bunkers:[1500,3300],turrets:[1100,2700]},
  {name:'Bring them home',aircraft:'medevac',brief:'Recover four stranded troops and return them to HQ.',kind:'rescue',par:240,bunkers:[1300,3600,6000],turrets:[1750,3100,5200]},
  {name:'Breakthrough',aircraft:'assault',brief:'Escort your Van to enemy HQ.',kind:'escort',par:720,bunkers:[1900,3700,5500,7200],turrets:[1400,2900,4600,6300,7800]}
];
SETTINGS.shake=1;
// Three stars need a win with no helicopter lost inside the par; an escorted convoy needs about five minutes to cross the map.
const QUICK_PAR=720;
function sortiePar(){return G.firstLight||G.tutorial?null:G.campaign===null?QUICK_PAR:MISSIONS[G.campaign].par;}
function sortieRating(){
  if(G.state!=='win')return {stars:1,rank:'HONORABLE SERVICE SPECIALIST'};
  const par=sortiePar();
  return G.stats.helisLost===0&&(par===null||G.time<=par)?{stars:3,rank:'ACE FLIGHT COMMANDER'}:{stars:2,rank:'VETERAN SQUADRON LEADER'};
}
function initExperience(g){
  g.orders={mode:'advance',x:0};g.campaign=null;g.selectedCargo=0;g.casualties=[];
  g.replayFrames=[];g.replayClock=0;g.replay=null;g.cameraLead=0;
  Object.assign(g.stats,{rescued:0,convoyLost:0,lastLoss:'None',hardLandings:0});
  if(typeof initOperations==='function')initOperations(g);
}
initExperience(G);
function startCampaign(index=0){
  index=clamp(index,0,MISSIONS.length-1);newGame();G.state='play';G.campaign=index;PROGRESS.lastMode='campaign';saveCheckpoint(index);
  if(index===2)G.environment.night=true;
  const mission=MISSIONS[index],template=G.bunkers[0];
  G.bunkers=mission.bunkers.map(x=>({...template,x}));
  G.turrets=mission.turrets.map(x=>({x,y:GROUND-22,type:'TURRET',side:index===2?-1:0,hp:index===2?80:0,maxhp:100,cd:1}));
  if(index===0){G.bunkers[0].owner=0;G.bunkers[0].side=0;G.bunkers[0].hp=0;G.bunkers[0].garrison=0;G.bunkers[0].balloonDead=true;G.bunkers[0].cableBroken=true;}
  for(let i=0;i<4;i++){
    const u=spawnUnit(1,'INF');u.x=index===1?2300+i*22:250+i*24;
    if(index===0)u.awaitingPickup=true;
    if(index===1)u.rescue=true;
  }
  if(index===2)Object.assign(spawnUnit(1,'INF'),{x:950,pilot:true});
  radio(['Pick up three infantry at HQ. Fly them to the empty bunker.',
    'Four survivors are waiting by the river. Watch the cable.',
    'Escort the Van east. A stranded pilot is near Pine Ridge.'][index]);
}
// Enter and the large debrief button always mean "the next sensible sortie": lessons chain into the campaign.
function nextSortie(){
  if(G.firstLight&&G.state!=='menu'){
    if(G.state!=='win')startFirstLight();
    else if(PROGRESS.checkpoint!==null)resumeCampaign();
    else startCampaign();
    return;
  }
  if(G.state==='menu'){primarySortie().start();return;}
  if(G.tutorial){
    const next=LESSONS[lessonIndex()+1];
    if(G.state!=='win')restartMission();else if(next)next.start();else startCampaign();
    return;
  }
  if(G.campaign!==null){
    if(G.state==='win'&&G.campaign===MISSIONS.length-1){newGame();return;}
    startCampaign(G.campaign+(G.state==='win'?1:0));
  }else startQuickBattle();
}
function sortieLabel(){
  if(G.firstLight)return G.state!=='win'?'Retry rescue':PROGRESS.checkpoint!==null?'Resume campaign':'Start campaign';
  if(G.tutorial){const next=LESSONS[lessonIndex()+1];return G.state!=='win'?'Retry lesson':next?'Next lesson: '+next.name:'Start campaign';}
  return G.campaign===null?'Fly again':G.state!=='win'?'Retry mission':G.campaign===2?'Campaign complete · Menu':'Next mission';
}
const HOME_PAD=PLAYER_X+137;
const PICKUP=1090;
function startFirstLight(){
  newGame();
  G.firstLight=true;
  G.state='play';
  G.environment={night:false,weather:'clear'};
  G.bunkers=[];
  G.turrets=[];
  Object.assign(G.helis[0],{x:HOME_PAD,y:GROUND-22,rotorSpeed:.35});
  Object.assign(G.helis[1],{dead:true,respawn:Infinity});
  for(const x of [PICKUP-24,PICKUP+24])Object.assign(spawnUnit(1,'INF'),{x,rescue:true});
  radio('Two survivors east of base. Bring them home.');
}
function escortMission(){return !G.firstLight&&!G.tutorial&&(G.campaign===null||G.campaign===2);}
function vanStatus(){
  const van=G.units.find(u=>u.side===1&&u.type==='VAN');
  if(!van)return {x:HOME_PAD,label:G.stats.deployed.VAN?'Replace lost Van':'Deploy a Van',detail:'Command · $'+UT.VAN.cost};
  const order=orderFor(van);
  let label='Advancing';
  if(van.flash>0||G.time<van.underFireUntil)label='Under fire';
  else if(order.mode==='hold')label='Holding';
  else if(order.mode==='rally')label='Rallying';
  else if(vanDash(van))label='Final run';
  else if(!van.moving)label=G.formation&&!convoyLeaders()[1].tank&&!convoyLeaders()[1].escort?'Needs escort':'In formation';
  return {x:van.x,label:'Van · '+label,detail:Math.ceil(ENEMY_X-70-van.x)+' m to HQ'};
}
function rescueTarget(){
  const p=G.helis[0],waiting=G.units.filter(u=>u.rescue).concat(G.paratroopers.filter(u=>u.rescue));
  const aboard=cargoManifest(p).filter(c=>c.rescue).length;
  const nearest=waiting.sort((a,b)=>Math.abs(a.x-p.x)-Math.abs(b.x-p.x))[0];
  const home=p.cargo===4||!nearest||(aboard&&Math.abs(nearest.x-p.x)>240&&!G.firstLight);
  if(home)return {x:HOME_PAD,label:'Return to HQ',home:true,aboard};
  return {x:G.firstLight?PICKUP:nearest.x,label:'Recover troops',aboard};
}
function rescueHint(){
  const p=G.helis[0],target=rescueTarget(),dx=target.x-p.x;
  const stick=TOUCH.active||PAD.active;
  const lift=stick?'Push stick up':'W / ↑';
  if(p.boardingTimer>0)return 'Stay still · Boarding '+(G.stats.rescued+p.cargo+1)+' of 2';
  if(Math.abs(dx)<85){
    if(Math.abs(p.vx)>45)return 'Release to brake';
    return (stick?'Stick down':'S / ↓')+(target.home?' · Land on the lit pad':' · Land beside the smoke');
  }
  if(p.y>=GROUND-30)return lift+' · Lift off';
  const direction=dx>0?(stick?'Fly right':'D / →'):(stick?'Fly left':'A / ←');
  return direction+(target.home?' · Return to base':' · Follow the orange smoke');
}
function missionText(){
  if(G.firstLight)return rescueHint();
  if(G.tutorial)return tutorialHint();
  if(escortMission()){
    const van=vanStatus();
    return van.label+'  ·  '+van.detail;
  }
  if(G.campaign===1){
    const target=rescueTarget();
    return G.stats.rescued+'/4 home · '+target.aboard+' aboard · '+target.label;
  }
  const p=G.helis[0],key=TOUCH.active?'Cargo':PAD.active?'RB':'E';
  if(p.cargo>=3)return Math.abs(p.x-G.bunkers[0].x)<80?key+' · Unload low at the bunker':'Foothold · Fly to the marked bunker';
  const team=G.units.filter(u=>u.type==='INF'&&u.side===1);
  if(team.length+p.cargo<3)return 'Order infantry from Command';
  return team.some(u=>u.awaitingPickup)?'Foothold · Hover low at HQ · '+key+' to board':'Foothold · Pick up infantry or escort them to the bunker';

}
function objectiveLocation(){
  if(G.firstLight||G.campaign===1)return rescueTarget();
  if(G.campaign===0){
    const infantry=G.units.find(u=>u.awaitingPickup);
    if(G.helis[0].cargo<3&&infantry)return {x:infantry.x,label:'Board infantry'};
    return {x:G.bunkers[0].x,label:'Capture'};
  }
  return escortMission()?vanStatus():null;
}
function drawMissionMarker(){
  const objective=objectiveLocation();if(!objective||G.state!=='play'||G.replayView)return;
  const actual=objective.x-G.camX,margin=TOUCH.active?220:112,x=clamp(actual,margin,W-margin);
  if(Math.abs(G.helis[0].x-objective.x)<120&&G.helis[0].y>GROUND-195)return;
  const label=G.firstLight?(objective.home?'Home pad':'Pick up '+(2-G.stats.rescued-objective.aboard)):objective.label;
  flightTag((actual<margin?'◀ ':'')+label+(actual>W-margin?' ▶':''),x,GROUND-136,'#ffdf97');
  if(x!==actual)return;
  cx.fillStyle='#ffcc6b';cx.beginPath();cx.moveTo(x-7,GROUND-112);cx.lineTo(x,GROUND-103);cx.lineTo(x+7,GROUND-112);cx.fill();
}
function downedParatrooper(u){
  G.casualties.push({x:u.x,y:u.y,vy:40,side:u.side,life:9});if(G.casualties.length>30)G.casualties.shift();
}
function updateMission(){
  if((G.campaign===null&&!G.firstLight)||G.state!=='play')return;
  const m=MISSIONS[G.campaign],p=G.helis[0];
  if(m?.kind==='capture'&&G.bunkers[0].owner===1){endGame(true,'FORWARD BASE SECURED');return;}
  if(G.firstLight||m.kind==='rescue'){
    const required=G.firstLight?2:4;
    if(!p.dead&&p.service==='hq'&&(!G.firstLight||(settled(p)&&Math.abs(p.x-HOME_PAD)<85))){
      const passengers=cargoManifest(p),delivered=passengers.filter(c=>c.rescue).length;
      if(delivered){G.stats.rescued+=delivered;p.cargoUnits=passengers.filter(c=>!c.rescue);p.cargo=p.cargoUnits.length;G.selectedCargo=0;}
    }
    if(G.stats.rescued>=required){
      if(G.firstLight){PROGRESS.firstLight=true;saveProgress();}
      endGame(true,G.firstLight?'Both survivors are home':'All four survivors are home');
      return;
    }
    const available=G.units.filter(u=>u.rescue).length+G.paratroopers.filter(u=>u.rescue).length+(!p.dead?cargoManifest(p).filter(c=>c.rescue).length:0);
    if(available+G.stats.rescued<required)endGame(false,'RESCUE TEAM LOST · RETRY THE SORTIE');
  }
}
function cargoManifest(p){
  return Array.from({length:p.cargo},(_,i)=>p.cargoUnits?.[i]||{type:'INF',hp:UT.INF.hp});
}
function selectCargo(index){G.selectedCargo=clamp(index,0,Math.max(0,G.helis[0].cargo-1));}
function cycleCargo(){selectCargo((G.selectedCargo+1)%Math.max(1,G.helis[0].cargo));}
function setOrder(mode){
  if(!['advance','hold','rally'].includes(mode)||G.tutorial&&!G.tutorial.advanced)return;
  const order={mode,x:clamp(G.helis[0].x,80,WORLD-80)};
  if(G.group==='all'||G.group==='infantry'){
    for(const u of G.units)if(u.awaitingPickup)u.awaitingPickup=false;
  }
  if(G.group==='all'){G.orders=order;for(const group in G.groupOrders)G.groupOrders[group]={...order};}
  else G.groupOrders[G.group]=order;
  if(G.tutorial?.advanced&&G.group==='armor'){if(mode==='hold')G.academyEvents.armorHold=true;if(mode==='rally'&&G.academyEvents.armorHold)G.academyEvents.armorRally=true;}
}
function commandMovement(u,leads){
  if(u.rescue||u.pilot||u.awaitingPickup)return {move:false,dir:u.side};
  if(G.tutorial&&!G.tutorial.advanced)return {move:true,dir:u.side};
  if(u.side!==1)return enemyMovement(u,leads);
  const order=orderFor(u);
  if(order.mode==='advance')return convoyMovement(u,leads);
  if(order.mode==='hold')return {move:false,dir:u.side};
  const delta=order.x-u.x;return {move:Math.abs(delta)>45,dir:Math.sign(delta)||u.side};
}
function landingCue(p){
  if(p.dead||p.y<GROUND-160)return null;
  const hazard=G.units.some(u=>u.side!==p.side&&Math.abs(u.x-p.x)<180)||G.turrets.some(t=>t.hp>0&&t.side!==p.side&&Math.abs(t.x-p.x)<180)||G.bunkers.some(t=>t.garrison>0&&t.hp>0&&t.side!==p.side&&Math.abs(t.x-p.x)<180);
  const nearby=G.units.filter(u=>passengerNearby(p,u));
  const aligned=nearby.some(u=>inPickupZone(p,u));
  const ready=boardingReady(p)&&aligned;
  const fast=Math.abs(p.vx)>=18||p.vy>85;
  let label='Clear landing';
  if(hazard)label='Contested landing';
  else if(p.boardingInhibit)label='Lift off to board again';
  else if(p.cargo===4)label='Cargo full';
  else if(ready)label='Boarding';
  else if(fast)label=Math.abs(p.vx)>=18?'Brake':'Slow descent';
  else if(nearby.length&&!aligned)label=nearby[0].x>p.x?'Move right →':'← Move left';
  else if(aligned)label='Descend to board';
  else if(p.rearming)label='Servicing';
  return {safe:!hazard&&!fast,nearby:nearby.length,seats:4-p.cargo,ready,
    progress:clamp((p.boardingTimer||0)/boardingInterval(),0,1),label};
}
function drawLandingCue(){
  if(G.state!=='play'||G.replayView)return;
  const p=G.helis[0],cue=landingCue(p);
  if(!cue)return;
  const x=p.x-G.camX;
  cx.save();
  cx.strokeStyle=cue.safe?'#a5ffdb':'#ffd37e';
  cx.lineWidth=2;
  cx.beginPath();cx.ellipse(x,GROUND-2,55,7,0,0,7);cx.stroke();
  if(!G.firstLight&&(!p.rearming||cue.nearby)){
    flightTag(cue.label, x, Math.min(p.y-68,GROUND-95),cue.safe?'#c2ffe2':'#ffdb92');
  }
  if(cue.progress){
    cx.fillStyle='#172e34';cx.fillRect(x-36,GROUND+8,72,6);
    cx.fillStyle='#85ffc3';cx.fillRect(x-36,GROUND+8,72*cue.progress,6);
  }
  cx.restore();
}
function landingImpact(h,speed){
  const damage=clamp((speed-95)*.3,0,60);h.settle=Math.min(1,speed/130);
  if(speed>20)noise(.16,380,.09,h.x);
  if(speed>20)emitGroundWash(h.x,clamp(speed/120,.2,1));
  if(damage>0){if(h.side===1)G.stats.hardLandings++;hurtHeli(h,damage,{x:h.x,y:GROUND,cause:'Hard landing'});}
}
function updateCamera(p,dt){
  const desired=clamp(p.vx*1.15,-165,165)*clamp((GROUND-p.y)/145,.22,1);
  G.cameraLead+=(desired-G.cameraLead)*(1-Math.exp(-2*dt));
  const delta=p.x-W/2+G.cameraLead-G.camX;
  if(Math.abs(delta)>3)G.camX+=delta*(1-Math.exp(-3.2*dt));
  G.camX=clamp(G.camX,0,WORLD-W);
}
function cycleShake(){SETTINGS.shake=SETTINGS.shake===1?.35:SETTINGS.shake===.35?0:1;saveProgress();}
function shakeLabel(){return SETTINGS.shake===1?'Full':SETTINGS.shake===0?'Off':'Reduced';}
function impactEffect(x,y,kind){
  const armor=kind==='armor',grass=terrainAt(x)==='grass';
  for(let i=0;i<(TOUCH.active?5:9);i++)G.parts.push({x,y,vx:rnd(-70,70),vy:rnd(-110,-30),life:rnd(.18,.48),
    c:armor?'#efc986':grass?'#7a8055':'#9a846a',s:armor?1.3:rnd(1,3),g:1,streak:armor,add:armor,grow:armor?0:4,wind:armor?0:.4});
}
function updateAtmosphere(dt){
  for(const c of G.casualties){c.life-=dt;if(c.y!==undefined&&c.y<GROUND){c.vy=(c.vy||0)+220*dt;c.y=Math.min(GROUND,c.y+c.vy*dt);}}G.casualties=G.casualties.filter(c=>c.life>0);
  for(const u of G.units){
    if(['INF','ENG'].includes(u.type))continue;
    u.exhaust=(u.exhaust||0)-dt;
    if(u.exhaust<=0&&onScreen(u.x)&&(u.moving||u.hp<u.maxhp*.5)){
      u.exhaust=u.hp<u.maxhp*.5?.16:.4;
      G.parts.push({x:u.x-u.side*UT[u.type].w*.4,y:GROUND-10,vx:-u.side*8,vy:-10,life:1.3,c:u.hp<u.maxhp*.5?'#454643':'#787b72',s:2,g:-.05,grow:5,wind:.65});
    }
  }
}
function drawClouds(){
  cx.save();
  if(G.environment?.night&&G.environment.weather!=='rain'){
    for(let i=0;i<56;i++){
      const x=(hash(i+411)*W-G.camX*.03+W)%W,y=20+hash(i+731)*195;
      cx.globalAlpha=.5+.4*Math.sin(G.time*1.6+i);cx.fillStyle='#d2e2f1';cx.fillRect(x,y,1.6,1.6);
    }
    cx.globalAlpha=1;
  }
  // Thin, slow-moving banks stay translucent so they never conceal hazards.
  for(let i=0;i<5;i++){
    const wx=i*2200+((G.time*5+i*93)%2200),x=wx-G.camX*.6,y=180+hash(i+81)*190;
    if(x<-300||x>W+300)continue;
    drawGlow('light','rgba(203,197,180,.10)',x,y,230,46);
  }cx.restore();
}
function drawWindsock(wx){
  if(!onScreen(wx))return;const x=wx-G.camX,wind=windAt(G.time),flutter=Math.sin(G.time*6+wx)*2;
  cx.save();cx.strokeStyle='#909183';cx.lineWidth=1;cx.beginPath();cx.moveTo(x,GROUND);cx.lineTo(x,GROUND-32);cx.stroke();
  for(let i=0;i<5;i++){cx.fillStyle=i%2?'#c7bda3':'#b4744e';cx.beginPath();cx.moveTo(x+i*4,GROUND-33+i*.7+flutter*i/5);cx.lineTo(x+(i+1)*4,GROUND-33+(i+1)*.7+flutter*(i+1)/5);cx.lineTo(x+(i+1)*4,GROUND-27+(i+1)*.2+flutter*(i+1)/5+(25-wind)*.08);cx.lineTo(x+i*4,GROUND-27+i*.2+flutter*i/5);cx.closePath();cx.fill();}cx.restore();
}
function drawRemnants(){
  for(const c of G.casualties){if(!onScreen(c.x))continue;cx.save();cx.globalAlpha=Math.min(1,c.life/2)*.7;
    drawSprite('soldier',c.side,c.x-G.camX,(c.y??GROUND)-2,12,c.side<0,Math.PI/2,false);cx.restore();}
}
function drawTracks(u,x){
  if(u.type!=='TANK')return;
  cx.save();cx.strokeStyle='#393d33';cx.lineWidth=1;
  for(let i=0;i<6;i++){const offset=(i*5+(u.phase||0)*2)%30;cx.beginPath();cx.moveTo(x-15+offset,GROUND-3);cx.lineTo(x-13+offset,GROUND-1);cx.stroke();}cx.restore();
}
// Snapshots contain only scalar rendering inputs. Live target and cargo object graphs stay in the simulation.
const REPLAY_FIELDS={
  helis:'side x y dir hp maxhp dead fuel reserve pitch settle rotorSpeed rotorPhase seed cdGun cargo rearming service mis cdMis',
  units:'side type rescue pilot x hp maxhp moving phase landing work fireFlash flash aimDir moveDir',
  bunkers:'x y type hp owner side cd garrison balloonDead cableBroken balloonRespawn capPulse',
  turrets:'x y type hp maxhp side aim cd',paratroopers:'x y vx phase chuteAge side',canopies:'x side life',
  wrecks:'type x side life',decals:'x y r life',parts:'x y vx vy c s add streak ring life r bounce puff rot',
  bullets:'x y vx vy',shells:'x y',bombs:'x y vx vy',missiles:'x y vx vy',flares:'x y life',casualties:'x y side life'
};
const REPLAY_GROUPS=Object.entries(REPLAY_FIELDS).map(([name,fields])=>[name,fields.split(' ')]);
function recordReplay(dt,force=false){
  if(G.tutorial||G.replay)return;G.replayClock+=dt;
  if(!force&&G.replayClock<.125)return;G.replayClock=0;
  const frame={camX:G.camX,time:G.time,anim:G.anim};
  const previous=G.replayFrames.at(-1);frame.at=previous?previous.at+Math.max(.001,G.time-previous.time):0;
  for(const [name,fields] of REPLAY_GROUPS){
    const items=G[name],copies=frame[name]=[];
    for(let i=name==='parts'?Math.max(0,items.length-100):0;i<items.length;i++){
      const item=items[i];if(!item.replayId)item.replayId=G.nextReplayId++;
      const copy={replayId:item.replayId};
      for(const key of fields)if(item[key]!==undefined)copy[key]=item[key];
      copies.push(copy);
    }
  }
  G.replayFrames.push(frame);if(G.replayFrames.length>64)G.replayFrames.shift();
}
function replayDuration(){const frames=G.replayFrames;return frames.length>1?frames.at(-1).at-frames[0].at:0;}
function replayFocus(){
  for(const frame of [...G.replayFrames].reverse()){
    const van=frame.units.find(u=>u.type==='VAN'&&(u.side===1?u.x>ENEMY_X-110:u.x<PLAYER_X+110));
    if(van)return {name:'units',id:van.replayId,label:'Van',x:van.x};
    for(const name of ['missiles','bombs','shells']){
      const projectile=frame[name].at(-1);if(projectile)return {name,id:projectile.replayId,label:'Ordnance',x:projectile.x};
    }
  }
  return {name:'helis',id:G.replayFrames[0].helis[0].replayId,label:'Helicopter',x:G.helis[0].x};
}
function startReplay(){
  if(!['win','over'].includes(G.state)||G.replayFrames.length<2)return;
  if(TOUCH.reset)TOUCH.reset();G.replay={time:0,speed:1,follow:true,focus:replayFocus()};syncAudioBus();
}
function stopReplay(){G.replay=null;}
function toggleReplaySpeed(){if(G.replay)G.replay.speed=G.replay.speed===1?.35:1;}
function toggleReplayFocus(){if(G.replay)G.replay.follow=!G.replay.follow;}
const REPLAY_MOTION=['x','y','vx','vy','pitch','rotorPhase','phase','chuteAge','life','r','s','rot'];
let replaySegment;
function prepareReplaySegment(a,b){
  const frame={at:a.at},tracks=[];
  for(const [name] of REPLAY_GROUPS){
    const next=new Map(b[name].map(item=>[item.replayId,item]));
    frame[name]=a[name].map(before=>{
      const output={...before},after=next.get(before.replayId);
      if(after)for(const key of REPLAY_MOTION){
        if(!Number.isFinite(before[key])||!Number.isFinite(after[key])||before[key]===after[key])continue;
        let delta=after[key]-before[key];if(key==='rotorPhase')delta=(delta+Math.PI*2)%(Math.PI*2);
        tracks.push({output,key,start:before[key],delta});
      }
      return output;
    });
  }
  return {a,b,frame,tracks};
}
function interpolatedReplay(time){
  const frames=G.replayFrames,target=frames[0].at+Math.max(0,time);
  let i=0;while(i<frames.length-1&&frames[i+1].at<=target)i++;
  const a=frames[i],b=frames[Math.min(i+1,frames.length-1)],mix=clamp((target-a.at)/Math.max(.001,b.at-a.at),0,1);
  if(replaySegment?.a!==a||replaySegment.b!==b)replaySegment=prepareReplaySegment(a,b);
  const frame=replaySegment.frame;
  frame.camX=a.camX+(b.camX-a.camX)*mix;frame.time=a.time+(b.time-a.time)*mix;frame.anim=a.anim+(b.anim-a.anim)*mix;
  for(const track of replaySegment.tracks)track.output[track.key]=track.start+track.delta*mix;
  if(G.replay?.follow){
    const focus=G.replay.focus;
    // Retain the impact location after the tracked projectile disappears.
    let entity=frame[focus.name].find(e=>e.replayId===focus.id);
    if(!entity)for(let j=i;j>=0&&!entity;j--)entity=frames[j][focus.name].find(e=>e.replayId===focus.id);
    if(entity)frame.camX=clamp(entity.x-W/2,0,WORLD-W);
  }
  return frame;
}
function renderReplay(){
  const live=G,frame=interpolatedReplay(live.replay.time);
  cx.save();
  try{
    G={...live,...frame,replayView:true,paused:true,buttons:[]};
    drawSky();drawBackdrop();drawHills();drawClouds();drawBirds();drawRescueSignals();drawGround();drawDecals();drawGroundLight();drawWrecks();drawBases();
    for(const b of G.bunkers)drawBunker(b);drawEmplacements();drawRemnants();
    for(const u of G.units)drawUnit(u);for(const h of G.helis)if(!h.dead)drawHeli(h);drawProjectiles();drawParts();drawWeather();drawNight();
  }finally{G=live;cx.restore();}
  G.buttons=[];
  if(!TOUCH.active){cx.save();
    experienceButton('replay_close','Back to debrief [Esc]',300,18,220,stopReplay);
    experienceButton('replay_speed',G.replay.speed===1?'Slow motion [Space]':'Speed: 0.35× [Space]',530,18,220,toggleReplaySpeed);
    experienceButton('replay_focus',G.replay.follow?'Follow '+G.replay.focus.label+' [F]':'Original camera [F]',760,18,220,toggleReplayFocus);
    cx.restore();
  }
  if(TOUCH.active&&TOUCH.render)TOUCH.render(false);
}
function debriefDetails(){return `${G.stats.rescued} troops + ${G.stats.pilotsRescued} pilots rescued · ${G.stats.bunkersCap} bases · ${G.stats.convoyLost} convoy losses · Last helicopter loss: ${G.stats.lastLoss}`;}
// One button style for every desktop control. opts: h, size, primary, danger, disabled.
function experienceButton(id,label,x,y,w,action,active=false,opts={}){
  const h=opts.h||28,disabled=!!opts.disabled,hover=!disabled&&mouse.x>=x&&mouse.x<=x+w&&mouse.y>=y&&mouse.y<=y+h;
  G.buttons.push(disabled?{id,x,y,w,h,disabled:true}:{id,x,y,w,h,onClick:action});
  const [fill,edge,ink]=disabled?['#0e111a','#222a3a','#5a6478']:
    opts.primary?[hover?'#ffdc91':'#ffba55','#ffda91','#14252b']:
    opts.danger?[hover?'#442222':'#2a1616',hover?'#ff7766':'#aa4444','#ff8877']:
    active?['#265952','#83d3bb','#ffffff']:[hover?'#254549':'#142b32',hover?'#8fc7ba':'#375158',hover?'#ffffff':'#e2efea'];
  cx.save();cx.fillStyle=fill;cx.strokeStyle=edge;cx.lineWidth=hover||active?1.8:1.2;
  cx.beginPath();cx.roundRect(x,y,w,h,4);cx.fill();cx.stroke();
  cx.fillStyle=ink;cx.font=(opts.primary?'bold ':'')+(opts.size||14)+'px system-ui,sans-serif';cx.textAlign='center';cx.textBaseline='middle';
  cx.fillText(label,x+w/2,y+h/2+1);cx.restore();
}
