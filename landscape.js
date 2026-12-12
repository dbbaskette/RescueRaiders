'use strict';
// A two-by-two painted atlas. Keep each panel's aspect ratio, including shake overscan.
function drawBackdrop(){
  const image=SPR.backdrop;
  if(!image.complete||!image.naturalWidth)return;
  const scene=G.environment.night?3:G.campaign===0?1:G.campaign===1?2:0;
  const width=image.width/2,height=image.height/2;
  const span=W+180,scale=span/(width-8);
  const x=-24-132*G.camX/(WORLD-W);
  cx.drawImage(image,scene%2*width+4,Math.floor(scene/2)*height+4,width-8,height-8,
    x,GROUND+10-(height-8)*scale,span,(height-8)*scale);
}

const woods=new Map();
function treeLine(layer,night){
  const key=layer+Number(night)*2;
  if(woods.has(key))return woods.get(key);
  const canvas=document.createElement('canvas');
  canvas.width=1600;canvas.height=160;
  const c=canvas.getContext('2d');
  const palette=night?['#163454','#142f48','#0f243b','#102139']:
    layer?['#425c42','#3b563e','#304a3c','#233e35']:['#748954','#657d53','#567655','#55715a'];
  for(let i=0;i<400;i++){
    const x=i*4,y=140+14*Math.sin(x/85)+9*Math.sin(x/41);
    const h=10+hash(i+215)*34*(1+Math.sin(x/134));
    c.fillStyle=palette[Math.floor(hash(i*3)*4)];
    for(const offset of [-1600,0,1600]){
      const tx=x+offset;
      if(tx< -26||tx>1626)continue;
      c.fillRect(tx-6,y,14,160-y);
      for(let j=0;j<7;j++){
        const r=4+hash(i+30*j)*11;
        c.beginPath();c.ellipse(tx+Math.sin(j*3.5)*8,y-h*j/8,r,r+4,0,0,7);c.fill();
      }
    }
  }
  woods.set(key,canvas);
  return canvas;
}
function drawHills(){
  if(!document.createElement)return;
  const night=G.environment.night;
  cx.save();
  for(let layer=0;layer<2;layer++){
    const line=treeLine(layer,night),height=layer?95:123;
    const shift=(G.camX*(layer?.55:.26)+layer*431)%line.width;
    cx.globalAlpha=layer?.96:.73;
    for(let x=-shift-line.width;x<W+24;x+=line.width)cx.drawImage(line,x,GROUND-height+6,line.width+1,height);
  }
  cx.globalAlpha=1;
  cx.fillStyle=sceneGradient('lane');cx.fillRect(-24,GROUND-130,W+48,130);
  if(!G.firstLight&&!G.tutorial)drawLandmarks(night);
  // A low fence gives the landing strip a continuous scale reference.
  const offset=G.camX*.82;
  cx.fillStyle=night?'#172535':'#49432d';
  for(let x=-(offset%76)-76;x<W+24;x+=76){
    cx.fillRect(x,GROUND-17,3,18);
    cx.fillRect(x,GROUND-13,76,2);
  }
  cx.restore();
}
function drawLandmarks(night){
  for(const [i,stop] of ROUTE.entries()){
    const x=(stop.x-G.camX-W/2)*.76+W/2;
    if(x< -450||x>W+450)continue;
    cx.save();cx.translate(x,GROUND);
    cx.fillStyle=night?'#132639':'#343e37';
    cx.strokeStyle=night?'#355068':'#5b6559';cx.lineWidth=4;
    if(i===1){
      cx.fillStyle=night?'#204465':'#568e99';cx.fillRect(-255,-32,510,34);
      cx.fillStyle=night?'#17263b':'#414745';cx.fillRect(-255,-44,510,12);
      for(let j=-240;j<240;j+=60){
        cx.fillRect(j,-44,8,44);
        cx.beginPath();cx.moveTo(j,-44);cx.lineTo(j+30,-80);cx.lineTo(j+60,-44);cx.stroke();
      }
    }else if(i===2||G.campaign===null){
      for(let j=0;j<7;j++){
        const bx=j*50-170,h=32+hash(j+18)*53;
        cx.fillStyle=night?'#182a3b':'#47524c';cx.fillRect(bx,-h,54,h);
        cx.fillStyle=night?'#ffca79':'#91a59c';
        for(let k=0;k<4;k++)cx.fillRect(bx+5+k*11,7-h,6,9);
      }
      for(const bx of [-115,-85,105]){
        cx.fillStyle=night?'#142637':'#424544';cx.fillRect(bx,-149,12,112);
        cx.fillStyle='#d68759';cx.fillRect(bx,-146,12,6);
        for(let j=0;j<9;j++){
          const age=(G.time*.18+j/9)%1;
          cx.globalAlpha=.55*(1-age);
          drawGlow('light','#b0b5af',bx+6+age*65,-150-age*76,14+age*32);
        }
        cx.globalAlpha=1;
      }
    }else{
      for(const side of [-1,1]){
        cx.beginPath();cx.moveTo(25*side,0);cx.lineTo(5*side,-133);cx.stroke();
      }
      for(let j=0;j<5;j++)cx.fillRect(-20+j*2,-24*j-22,40-j*4,3);
      drawGlow('light','#ff904e',0,-134,8);
    }
    cx.restore();
  }
}
function drawRescueSignals(){
  if(!G.firstLight&&G.campaign!==1)return;
  const unit=G.units.find(u=>u.rescue);
  if(!unit)return;
  const x=(G.firstLight?PICKUP:unit.x)-G.camX;
  if(x< -150||x>W+150)return;
  cx.save();
  const wind=windAt(G.time);
  for(let i=0;i<24;i++){
    const age=(G.time*.32+i/24)%1;
    const drift=age*(wind*2+Math.sin(age*10+G.time)*15);
    cx.globalAlpha=.85*(1-age);
    drawGlow('light',i%3?'#ff5a16':'#ffaf31',x+drift,GROUND-10-170*age,12+age*36,20+age*36);
  }
  cx.restore();
}
// Source strips in fleet.webp. Draw all aircraft from the same landing contact
// point so the larger touch sprite still sits on the pad.
const FLEET={
  utility:{y:4,height:161},medevac:{y:160,height:162},
  assault:{y:315,height:158},woodland:{y:471,height:156}
};
function sortieAircraft(){
  if(G.firstLight)return 'rescue';
  if(G.tutorial)return 'utility';
  return MISSIONS[G.campaign]?.aircraft||'woodland';
}
function menuAircraft(){
  const hovered=G.buttons.find(b=>!b.disabled&&insideRect(mouse.x,mouse.y,b))?.id;
  if(hovered==='campaign')return MISSIONS[0].aircraft;
  if(['training','academy','combat'].includes(hovered))return 'utility';
  const id=['rescue','quick','resume'].includes(hovered)?hovered:primarySortie().id;
  if(id==='rescue')return 'rescue';
  if(id==='quick')return 'woodland';
  if(id==='resume'||id==='campaign')return MISSIONS[PROGRESS.checkpoint??0].aircraft;
  return 'utility';
}
function drawHullWear(h){
  const health=h.hp/h.maxhp;
  if(health>=.75)return;
  // Fixed locations keep the scars stable in replays. Repairs clear each stage.
  function scar(x,y,r){
    cx.fillStyle='rgba(21,21,19,.72)';
    cx.beginPath();cx.ellipse(x,y,r,r*.63,-.35,0,Math.PI*2);cx.fill();
    cx.strokeStyle='#dfb97b';cx.lineWidth=.85;
    cx.beginPath();cx.moveTo(x-r,y+1);cx.lineTo(x-1,y-1);cx.lineTo(x+1,y);cx.stroke();
  }
  scar(-8,8,3);
  if(health<.5){scar(-32,10,4);scar(15,3,2);}
  if(health<.25){
    scar(-5,-3,6);scar(-18,7,3);
    drawGlow('exhaust','',-5,-4,9+Math.sin(G.anim*24),6);
  }
}
function drawPlayerAircraft(h,phase,aircraft){
  const row=FLEET[aircraft],img=sprImg(row?'fleet':'rescue');
  if(!img)return false; // drawHeli can still use the original helicopter.
  const scale=TOUCH.active?170/154:1;
  cx.save();cx.translate(0,22);
  cx.scale(scale,scale*(1-.055*(h.settle||0)));
  cx.translate(0,-22);
  if(row){
    // In the packed atlas, wheels share scanlines with the next tail fin.
    cx.save();cx.beginPath();
    cx.rect(-77,-15,154,33);
    cx.rect(-77,18,100,4);
    cx.rect(45,-19,32,4);
    cx.clip();
    cx.drawImage(img,24,row.y,589,row.height,-77,-19,154,41);
    cx.restore();
  }else cx.drawImage(img,-77,-28,154,51);
  drawHullWear(h);
  const rpm=h.rotorSpeed??1,mast=row?-13:-27;
  cx.lineWidth=2;
  cx.save();cx.strokeStyle=G.environment.night?'#bdd9e2':'#13252b';
  for(let j=0;j<4;j++){
    cx.globalAlpha=.62-j*.15;
    const a=phase-j*.22*rpm;
    cx.beginPath();
    for(const blade of [a,a+Math.PI/2]){
      const dx=Math.cos(blade)*76,dy=Math.sin(blade)*4;
      cx.moveTo(-26-dx,mast-dy);cx.lineTo(-26+dx,mast+dy);
    }
    cx.stroke();
  }
  cx.restore();
  cx.save();cx.translate(row?71:67,row?-17:-6);cx.rotate(-phase*1.85);
  cx.strokeStyle=G.environment.night?'#a1bdc6':'#253238';
  for(let j=0;j<3;j++){
    cx.rotate(Math.PI/3);cx.beginPath();cx.moveTo(-10,0);cx.lineTo(10,0);cx.stroke();
  }
  cx.restore();
  const lamp=h.hp<35?'#ff482b':'#6effdf',x=row?65:69,y=row?-7:-23;
  drawGlow('light',lamp,x,y,6);
  cx.fillStyle=lamp;cx.fillRect(x-1,y-1,2,2);
  if(Math.sin(G.anim*5+h.seed)>.93)drawGlow('light','#fff',-26,mast+2,6);
  if(G.environment.night)drawGlow('light','#a2f0ff',-59,row?4:-5,15,8);
  cx.restore();
  return true;
}
function drawBirds(){
  if(G.environment.night||QUALITY.level>0)return;
  cx.save();cx.lineWidth=1.6;cx.strokeStyle='#183c4b88';
  for(let i=0;i<6;i++){
    const x=((G.time*19+i*31+615-G.camX*.2)%1600+1600)%1600-100;
    const y=218+26*Math.sin(i*2.3)+14*Math.sin(G.time*.35+i);
    const flap=Math.cos(G.time*5+i)*4;
    cx.beginPath();cx.moveTo(x-7,y-flap);cx.lineTo(x,y);cx.lineTo(x+7,y-flap);cx.stroke();
  }
  cx.restore();
}
