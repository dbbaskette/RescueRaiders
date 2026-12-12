'use strict';
const HUD_BOTTOM={cargo:{x:24,y:650,w:315,h:48},command:{x:1032,y:650,w:224,h:48}};
const GROUPS=['all','infantry','armor','support'];
const ORDERS=['advance','hold','rally'];
const PURCHASES=[['INF','Infantry'],['TANK','Tank'],['AA','AA truck'],['VAN','Demo Van'],['ENG','Engineer']];
function plate(x,y,w,h,fill='rgba(11,30,36,.9)',radius=10){
  cx.fillStyle=fill;cx.beginPath();cx.roundRect(x,y,w,h,radius);cx.fill();
}
function label(text,x,y,size=15,color='#f5f5e8',align='left',weight=650){
  cx.fillStyle=color;cx.textAlign=align;cx.textBaseline='middle';
  cx.font=weight+' '+size+'px system-ui, sans-serif';cx.fillText(text,x,y);
}
function flightTag(text,x,y,color){
  cx.save();
  const size=TOUCH.active?21:15;
  cx.font='650 '+size+'px system-ui, sans-serif';
  const width=cx.measureText(text).width+30;
  x=clamp(x,width/2+6,W-width/2-6);
  plate(x-width/2,y-size/2-9,width,size+18);
  label(text,x,y,size,color,'center');
  cx.restore();
}
function cycleVolume(key){
  SETTINGS[key]=SETTINGS[key]>=1?0:Math.min(1,SETTINGS[key]+.25);
  saveProgress();syncAudioBus();tone(440,660,.25,'sine',.15,undefined,key==='music');
}
function volumeLabel(key){return key[0].toUpperCase()+key.slice(1)+' · '+Math.round(SETTINGS[key]*100)+'%';}
function canCommand(){return !G.firstLight&&(!G.tutorial||G.tutorial.advanced);}
function toggleCommand(){
  if(!canCommand()||G.state!=='play')return;
  G.command=!G.command;G.paused=G.command;G.bombAiming=false;
  G.commandFeedback='';invalidateScene();
}
function flightWarning(p){
  if(p.dead)return 'Aircraft down · '+Math.max(0,Math.ceil(p.respawn))+' s';
  if(incomingMissile())return !p.flares?'MISSILE · NO FLARES':TOUCH.active?'MISSILE · FLARE':'MISSILE · C for flares';
  if(G.cableWarning>.05)return 'CABLE · CLIMB';
  if(p.fuel<=0)return p.reserve>0?'RESERVE '+Math.ceil(p.reserve)+'s · LAND':'ENGINE OUT';
  if(p.hp<p.maxhp*.25)return 'HULL CRITICAL · LAND';
  if(p.fuel<LOW_FUEL)return 'LOW FUEL · LAND';
  return '';
}
function seatName(item){return !item?'Empty':item.rescue?'Rescued':item.pilot?'Pilot':item.type;}
function drawHUD(){
  G.buttons=[];
  if(G.state!=='play'||G.paused)return;
  const p=G.helis[0];
  cx.save();
  if(G.firstLight){
    plate(24,24,242,78);
    label('FIRST LIGHT',44,48,14,'#ffca78');
    label(p.cargo+' / 2 aboard',44,77,22);
    for(let i=0;i<2;i++){
      const x=213+i*23;
      cx.fillStyle=i<p.cargo?'#98f3c4':'#597477';
      cx.beginPath();cx.arc(x,60,5,0,7);cx.fill();plate(x-8,67,16,13,cx.fillStyle,4);
    }
    experienceButton('pause','Ⅱ   Pause',1146,24,110,togglePause,false,{h:42});
    if(G.time<7)flightTag('Two survivors east of base. Bring them home.',W/2,63,'#fff4d9');
    const text=missionText();
    plate(370,644,540,54);
    label(text,W/2,671,21,'#ffda93','center');
  }else{
    plate(18,18,265,84);
    for(const [i,name] of ['Hull','Fuel'].entries()){
      const value=i?p.fuel:p.hp,y=40+i*22;
      label(name,34,y,13);
      plate(80,y-3,125,6,'#405759',3);
      plate(80,y-3,Math.max(0,value)*1.25,6,value<25?'#ff946e':'#99e4c2',3);
      label(Math.ceil(Math.max(0,value))+'%',268,y,13,'#e5f0eb','right');
    }
    label(G.lives+' aircraft     '+G.score+' pts',34,85,13,'#b2cac7');
    const nav=returnGuidance();
    if(nav)flightTag(nav.label,155,124,nav.warning?'#ffb580':'#dfede8');
    if(canBailout())experienceButton('bailout','Bail out [J]',25,150,132,bailout);
    drawRadarPanel();
    experienceButton('pause','Ⅱ',835,18,48,togglePause,false,{h:40});
    const warning=flightWarning(p);
    const alert=G.bannerAlert?.title||G.msgs.find(m=>m.kind!=='routine')?.text||G.radio?.text;
    if(!G.tutorial)flightTag(missionText(),562,41,'#ffdc96');
    if(G.tutorial)flightTag(tutorialHint(),W/2,93,'#edfff0');
    if(!incomingMissile()&&(warning||alert))flightTag(warning||alert,W/2,G.tutorial?138:89,warning?'#ffab89':'#f8f5e5');
    drawThreats(p);
    const bay=cargoManifest(p);
    const {cargo,command}=HUD_BOTTOM;
    plate(cargo.x,cargo.y,cargo.w,cargo.h);
    label('BAY',40,674,13,'#b3d5cc');
    for(let i=0;i<4;i++){
      const item=bay[i];
      experienceButton('cargo_'+i,item?seatName(item):'–',80+i*63,658,59,()=>selectCargo(i),!!item&&G.selectedCargo===i,{disabled:!item,h:32,size:12});
    }
    plate(354,650,460,48);
    label('Space  Fire     B  '+Math.floor(p.bombs)+' bombs     M  '+Math.floor(p.mis)+' missiles     C  '+Math.floor(p.flares)+' flares',584,674,14,'#e5eee5','center');
    if(canCommand()){
      const summary=G.group+' · '+activeOrder().mode;
      flightTag(summary,920,674,'#e5eeed');
      experienceButton('command','Command  [R]     $'+G.funds,command.x,command.y,command.w,toggleCommand,false,{primary:true,h:command.h,size:16});
    }
  }
  cx.restore();
}
function drawCommand(){
  dim();cx.save();plate(200,70,880,580,'#0c2129',18);
  label('Field command',240,119,32);
  label('$'+G.funds+'    +$'+incomeFor(1)+' / 3s',1040,119,21,'#a4e4bd','right');
  label(missionText(),240,165,17,'#ffcd7c');
  plate(240,193,800,48,'#07171d');
  const mx=x=>246+x/WORLD*788;
  for(const b of G.bunkers){
    cx.fillStyle=b.owner===1?'#83dcca':b.owner===-1?'#f09483':'#a6adab';
    cx.fillRect(mx(b.x)-5,207,10,10);
  }
  for(const u of G.units){
    if(u.side<0&&radarJammed())continue;
    cx.fillStyle=u.type==='VAN'?'#ffcb73':u.side===1?'#83dcca':'#f09483';
    cx.fillRect(mx(u.x),222,u.type==='VAN'?8:3,7);
  }
  label('▼',mx(G.helis[0].x),202,12,'white','center');
  label(G.tutorial&&!G.tutorial.combat?'Practice with the supplied units':'REINFORCEMENTS',240,268,13,'#9dc3bb');
  PURCHASES.forEach(([type,name],i)=>{
    const cost=UT[type].cost,active=type==='VAN'&&G.units.some(u=>u.type==='VAN'&&u.side===1);
    if(G.tutorial&&!G.tutorial.combat||type==='VAN'&&!escortMission())return;
    const caption=active?'Active':'$'+cost;
    experienceButton('buy_'+type,name+' · '+caption,240+i*162,285,151,()=>{
      buy(1,type);G.commandFeedback=G.msgs[0]?.text;
    },false,{h:46,disabled:active||cost>G.funds});
  });
  label('GROUND ORDERS',240,360,13,'#9dc3bb');
  GROUPS.forEach((group,i)=>experienceButton('group_'+group,group.toUpperCase(),240+i*203,377,191,()=>selectGroup(group),G.group===group,{h:36}));
  ORDERS.forEach((mode,i)=>experienceButton('order_'+mode,['Advance [Z]','Hold [X]','Rally here [V]'][i],240+i*203,425,191,()=>{
    setOrder(mode);G.commandFeedback=G.group.toUpperCase()+' · '+mode;
  },activeOrder().mode===mode,{h:36}));
  experienceButton('formation','Escorts '+(G.formation?'on':'off'),849,425,191,()=>G.formation=!G.formation,G.formation,{h:36});
  label('PASSENGERS',240,490,13,'#9dc3bb');
  const p=G.helis[0],bay=cargoManifest(p);
  for(let i=0;i<4;i++)experienceButton('seat_'+i,seatName(bay[i]),240+i*148,507,139,()=>selectCargo(i),!!bay[i]&&G.selectedCargo===i,{disabled:!bay[i],h:36});
  experienceButton('deploy','Deploy selected',849,507,191,()=>troopTransfer(p,true),false,{disabled:!bay.length||p.dead,h:36});
  label(G.commandFeedback||'Flight paused',240,595,15,'#a4e4bd');
  experienceButton('close_command','Back to flight  [R]',785,570,255,toggleCommand,false,{primary:true,h:48});
  cx.restore();
}
function drawMenu(){
  const primary=primarySortie();
  cx.save();
  plate(54,45,542,625,'rgba(10,29,35,.95)',18);
  label('RESCUE RAIDERS',91,106,48,'#ffcb7d','left',900);
  experienceButton('start_btn',primary.label+'    ↵',92,161,466,()=>primary.start(),false,{h:55,primary:true,size:21});
  label('SORTIES',92,250,14,'#9ec5be');
  const rows=[
    ['rescue','First Light',startFirstLight],['quick','Quick battle  [Q]',startQuickBattle],
    ['campaign','New campaign  [C]',()=>startCampaign()],['resume','Resume  [U]',resumeCampaign],
    ['training','Training  [T]',startTutorial],['academy','Flight academy  [Y]',startAcademy],
    ['combat','Combat school  [K]',startCombatSchool],['controls','Controls  [H]',()=>OVERLAY='controls']
  ];
  const duplicate=primary.id==='campaign'&&PROGRESS.checkpoint!==null?'resume':primary.id;
  rows.filter(([id])=>id!==duplicate).forEach(([id,name,action],i)=>experienceButton(id,name,92+i%2*238,271+46*Math.floor(i/2),228,action,false,{h:38,disabled:id==='resume'&&PROGRESS.checkpoint===null}));
  label('FLIGHT SETTINGS',92,480,14,'#9ec5be');
  Object.entries(DIFFICULTIES).forEach(([id,mode],i)=>experienceButton('mode_'+id,mode.name,92+i*159,503,148,()=>setDifficulty(id),SETTINGS.difficulty===id,{h:36}));
  experienceButton('weather',weatherLabel(),92,550,148,cycleWeather,false,{h:36});
  experienceButton('night',SETTINGS.night?'Night':'Day',251,550,148,toggleNight,false,{h:36});
  experienceButton('fullscreen','Fullscreen',410,550,148,toggleFullscreen,false,{h:36,disabled:!fullscreenAvailable()});
  experienceButton('menu_audio',AUDIO_MUTED?'Muted':'Sound on',92,598,100,toggleAudio,false,{h:36});
  ['master','music','effects'].forEach((key,i)=>experienceButton(key,volumeLabel(key),200+i*122,598,114,()=>cycleVolume(key),false,{h:36,size:13}));
  if(PROGRESS.sessionOnly)label('Progress available for this session only',92,652,12);
  cx.restore();
}
function drawDebrief(){
  const win=G.state==='win',p=G.helis[0];
  cx.save();cx.fillStyle='rgba(5,20,28,.38)';cx.fillRect(0,0,W,H);
  plate(300,126,680,442,'rgba(8,30,36,.97)',18);
  label(G.firstLight?'FIRST LIGHT':G.tutorial?'FLIGHT SCHOOL':MISSIONS[G.campaign]?.name.toUpperCase()||'QUICK BATTLE',640,173,16,'#9bc4bd','center');
  label(win?(G.firstLight?'Both survivors home':'Mission accomplished'):'Mission failed',640,225,38,win?'#a0edc8':'#ffaf8c','center',800);
  label(win?'★'.repeat(sortieRating().stars)+'    '+formatETA(G.time)+'   ·   '+G.score+' pts':G.endMsg,640,278,17,'#ffd185','center');
  const condition=Math.max(0,Math.ceil(p.hp))+'% hull';
  if(G.firstLight){
    label(condition+'    ·    '+G.stats.hardLandings+' hard landings',640,332,18,'#f2f2e9','center');
    label('Next flight    /    '+MISSIONS[PROGRESS.checkpoint??0].name,640,370,16,'#a5bfbb','center');
  }else{
    label(G.stats.rescued+' rescued     ·     '+condition+'     ·     '+G.stats.bunkersCap+' bases secured',640,332,18,'#f2f2e9','center');
    label(G.stats.pilotsRescued+' pilots home     ·     '+G.stats.convoyLost+' vehicles lost     ·     Last loss: '+G.stats.lastLoss,640,370,14,'#a5bfbb','center');
  }
  experienceButton('debrief_fly_again',sortieLabel()+'   ↵',356,409,568,nextSortie,false,{h:54,primary:true,size:18});
  experienceButton('debrief_menu','Main menu',356,478,176,quitToMenu,false,{h:40});
  if(win&&(G.firstLight||G.campaign!==null||G.tutorial))experienceButton('retry','Fly again',552,478,176,restartMission,false,{h:40});
  if(G.replayFrames.length>1)experienceButton('replay','Replay  [R]',748,478,176,startReplay,false,{h:40});
  cx.restore();
}
