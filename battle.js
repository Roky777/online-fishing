'use strict';

const canvas=document.querySelector('#view');
const ctx=canvas.getContext('2d');
const lobby=document.querySelector('#lobby');
const message=document.querySelector('#message');
const score=document.querySelector('#scoreboard');
const castButton=document.querySelector('#cast');
const leaveButton=document.querySelector('#leave');
const soundButton=document.querySelector('#sound');
const error=document.querySelector('#error');
const code=document.querySelector('#code');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const sea=new Image();
sea.src='fishing-sea.webp';
const parts=new Image();
parts.src='fishing-parts.webp';
const pilots=new Image();
pilots.src='pilots.webp';

const savedKey='sparky.fishing.battle.seat';
let socket,seat,room,token,state,pending,intent,retryTimer,quickMatch,leaveId=0,sequence=0;
let uiKey='',receivedAt=0,phaseAt=0,queued=false,connecting=false;
let heardCast=null,heardBite=null,heardCatch=null,reelBeat=0,nextWash=0;
const displayedFish=new Map();
const lineColors=['#1f64b2','#a62d64'];
const initials=['Blue','Pink'];
const boats=[289,991];
const hulls=[];
const waterGrade=ctx.createLinearGradient(0,300,0,720);
waterGrade.addColorStop(0,'#dcfff724');
waterGrade.addColorStop(.42,'#14639c07');
waterGrade.addColorStop(1,'#143e751c');
const invite=new URLSearchParams(location.search).get('room');
const matchServer=document.querySelector('meta[name="match-server"]').content.trim();
const onPages=location.hostname.endsWith('.github.io');
if (/^[0-9a-f]{6}$/i.test(invite||'')) code.value=invite.toUpperCase();

function saveSeat() {
  try {
    if (token) sessionStorage.setItem(savedKey,JSON.stringify({room,token}));
    else sessionStorage.removeItem(savedKey);
  } catch {}
}

function send(data) {
  if (socket?.readyState!==WebSocket.OPEN) return false;
  socket.send(JSON.stringify(data));
  return true;
}

soundButton.onclick=()=>{
  const on=soundButton.getAttribute('aria-pressed')!=='true';
  soundButton.setAttribute('aria-pressed',String(on));
  soundButton.textContent=on?'Sound on':'Sound off';
  lakeSound.enable(on);
};

function showLobby(text='') {
  lobby.hidden=false;
  message.hidden=true;
  score.hidden=true;
  castButton.hidden=true;
  leaveButton.hidden=true;
  error.textContent=text;
  uiKey='';
}

function leave(text) {
  leaveId++;
  clearTimeout(retryTimer);
  send({type:'leave'});
  socket?.close();
  socket=undefined;
  room=token=state=pending=intent=undefined;
  queued=connecting=false;
  displayedFish.clear();
  heardCast=heardBite=heardCatch=null;
  reelBeat=nextWash=0;
  saveSeat();
  showLobby(text);
}
leaveButton.onclick=()=>leave();

function connect(request) {
  if (onPages && !matchServer) {
    showLobby('Online play needs a match server. Set the server address in index.html.');
    return;
  }
  const endpoint=onPages ? matchServer : (location.protocol==='https:'?'wss://':'ws://')+location.host+'/match';
  if (!/^wss?:\/\//.test(endpoint) || (location.protocol==='https:' && !endpoint.startsWith('wss://'))) {
    showLobby('Check the match server address. HTTPS pages require a wss:// address.');
    return;
  }
  const id=++leaveId;
  intent=request;
  connecting=true;
  const peer=new WebSocket(endpoint);
  socket=peer;
  drawUi();
  peer.onopen=()=>{
    if (id!==leaveId) return peer.close();
    send(token?{type:'hello',room,token}:intent);
  };
  peer.onmessage=event=>{
    if (id!==leaveId) return;
    const data=JSON.parse(event.data);
    if (data.type==='problem') return leave(data.message);
    if (data.type==='queued') {
      queued=true;
      connecting=false;
    }
    if (data.type==='seat') {
      ({seat,room,token}=data);
      quickMatch=data.quick;
      queued=connecting=false;
      saveSeat();
    }
    if (data.type==='cast' && data.seq===pending?.seq && !data.accepted) pending=null;
    if (data.type==='state') {
      if (data.phase!==state?.phase) {
        phaseAt=performance.now();
        if (data.winner===seat && ['round','finished'].includes(data.phase) && !data.forfeit) lakeSound.play('round');
      }
      if (data.round!==state?.round || data.phase==='countdown'&&state?.phase!=='countdown') {
        displayedFish.clear();
        heardBite=heardCatch=null;
        nextWash=0;
      }
      state=data;
      if (state.players[seat]?.cast?.seq===pending?.seq) pending=null;
      receivedAt=performance.now();
    }
    drawUi();
  };
  peer.onclose=()=>{
    if (id!==leaveId) return;
    pending=null;
    if (!token) return leave('Could not connect. Check that the game server is running.');
    connecting=true;
    drawUi();
    retryTimer=setTimeout(()=>connect(intent),1200);
  };
}

function enter(request) {
  if (location.protocol==='file:') return showLobby('Open this game through its server to play online.');
  if (connecting || room || queued) return;
  lakeSound.wake();
  connect(request);
}
document.querySelector('#quick').onclick=()=>enter({type:'quick'});
document.querySelector('#create').onclick=()=>enter({type:'create'});
document.querySelector('#join').onsubmit=event=>{
  event.preventDefault();
  const roomCode=code.value.trim().toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(roomCode)) return showLobby('Enter the six-character room code.');
  enter({type:'hello',room:roomCode});
};

function panel(title,text,button,label) {
  message.replaceChildren();
  const h=document.createElement('h2');
  h.textContent=title;
  const p=document.createElement('p');
  p.textContent=text;
  message.append(h,p);
  if (!button) return;
  const ready=document.createElement('button');
  ready.textContent=label;
  ready.className='primary';
  ready.onclick=()=>{
    if (button==='leave') return leave();
    if (send({type:button})) ready.disabled=true;
  };
  message.append(ready);
}

function drawUi() {
  lobby.hidden=!!(room||connecting||queued);
  leaveButton.hidden=!lobby.hidden;
  const pause=!!state?.players.some(p=>!p.online);
  castButton.hidden=state?.phase!=='play'||pause||connecting;
  castButton.disabled=!!(pending||state?.players[seat]?.cast);
  score.hidden=!state?.word;
  const key=JSON.stringify([room,connecting,queued,state?.phase,state?.round,state?.word,state?.winner,state?.forfeit,
    state?.phase==='countdown'?Math.ceil(state.left):0,
    state?.players.map(p=>[p.ready,p.online,p.index,p.wins])]);
  if (uiKey===key) return;
  uiKey=key;
  if (!score.hidden) {
    score.innerHTML=state.players.map((p,i)=>{
      const letters=[...state.word].map((l,j)=>'<b class="'+(j<p.index?'caught'+(j===p.index-1?' land':''):j===p.index?'pending':'')+'">'+l.toUpperCase()+'</b>').join('');
      return '<div class="score '+(i?'rose':'blue')+'"><span class="name">'+(i===seat?'You':initials[i])+' · '+p.wins+' wins</span><div class="letters">'+letters+'</div></div>';
    }).join('<span class="round">Round '+(state.round+1)+'</span>');
  }
  message.hidden=(!connecting&&!queued&&!room)||state?.phase==='play'&&!pause&&!connecting;
  if (connecting) return panel(token?'Reconnecting…':'Connecting…',token?'Your seat is held for 30 seconds.':'Looking for the lake server.');
  if (queued) return panel('Finding an opponent…','The match starts automatically when the next player joins.', 'leave','Cancel');
  if (!state) return;
  if (pause && !state.forfeit) return panel('Opponent reconnecting','The fish will wait. Their seat is held for up to 30 seconds.');
  if (state.phase==='lobby') {
    const ready=state.players[seat]?.ready;
    if (state.players.length===2) return panel(ready?'You’re ready!':'Both boats are here!',ready?'Waiting for your opponent.':'Catch letters in order. Win two rounds.',ready?null:'ready','Ready');
    panel('Invite a friend','Share this room code.');
    const roomCode=document.createElement('strong');
    roomCode.className='room-code';
    roomCode.textContent=room;
    const copy=document.createElement('button');
    copy.textContent='Copy invite link';
    copy.onclick=async()=>{
      const link=new URL(location.pathname,location.href);
      link.searchParams.set('room',room);
      try {
        await navigator.clipboard.writeText(link.href);
        copy.textContent='Link copied';
      } catch { copy.textContent='Share code '+room; }
    };
    message.append(roomCode,copy);
  }
  if (state.phase==='countdown') panel(String(Math.max(1,Math.ceil(state.left))),'Get ready to cast!');
  if (state.phase==='round') panel(state.winner===seat?'You reeled it in!':initials[state.winner]+' wins the round!',state.word.toUpperCase()+' · Next round coming up');
  if (state.phase==='finished') {
    const youWon=state.winner===seat;
    const ready=state.players[seat]?.ready;
    panel(state.winner===null?'Room closed':youWon?'You win!':'Good catch!',
      state.forfeit?'Your opponent left the lake.':state.players[seat].wins+'–'+state.players[1-seat].wins+' · '+(ready?'Waiting for your opponent.':'Want to fish again?'),
      state.forfeit?(quickMatch?null:'leave'):ready?null:'ready',state.forfeit?'Back to lobby':'Rematch');
    if (quickMatch) {
      const next=document.createElement('button');
      next.className='new-opponent';
      next.textContent='Find another player';
      next.onclick=()=>{
        leave();
        enter({type:'quick'});
      };
      message.append(next);
    }
  }
}

function tryCast() {
  if (castButton.hidden || castButton.disabled || !state) return;
  lakeSound.wake();
  const t=visualTime();
  const seq=++sequence;
  if (send({type:'cast',seq})) {
    pending={seq,at:t,angle:pond.aim(t,seat,state.round),sent:performance.now()};
    lakeSound.play('cast');
    drawUi();
  }
}
castButton.onclick=tryCast;
canvas.onpointerdown=tryCast;
document.addEventListener('keydown',event=>{
  if (!['Space','ArrowDown'].includes(event.code) || event.repeat || event.target.closest('button,input')) return;
  if (castButton.hidden) return;
  event.preventDefault();
  tryCast();
});

function visualTime() {
  const offset=state?.phase==='play' && !connecting && state.players.every(p=>p.online)?
    Math.min(.1,(performance.now()-receivedAt)/1000):0;
  return (state?.t||0)+offset;
}

function ellipse(x,y,rx,ry,color) {
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.ellipse(x,y,Math.max(0,rx),Math.max(0,ry),0,0,Math.PI*2);
  ctx.fill();
}

function paintSea(t) {
  ctx.fillStyle='#76dbe0';
  ctx.fillRect(0,0,1280,720);
  if (sea.naturalWidth) {
    ctx.drawImage(sea,0,0,1280,720);
    if (!reduced) for (const x of [0,1030]) {
      const scale=sea.naturalWidth/1280;
      const vertical=sea.naturalHeight/720;
      for(let y=500;y<686;y+=7){
        const sway=Math.min(1,(y-500)/25)*Math.max(0,(685-y)/185)*Math.sin(t*1.7+y*.017+x)*13;
        const shift=x===0?Math.max(0,sway):Math.min(0,sway);
        ctx.drawImage(sea,x*scale,y*vertical,250*scale,7*vertical,x+shift,y,250,7.4);
      }
    }
  }
  ctx.fillStyle=waterGrade;
  ctx.fillRect(0,294,1280,426);
  if (reduced) return;
  ctx.save();
  ctx.lineCap='round';
  for(let i=0;i<17;i++) {
    const x=(i*199+t*(9+i%3))%1300;
    const y=335+i*61%320;
    const shimmer=.035+.035*Math.sin(t*2.2+i);
    ctx.strokeStyle='rgba(204,255,239,'+shimmer+')';
    ctx.lineWidth=1.8;
    ctx.beginPath();
    ctx.moveTo(x-16,y+4);
    ctx.quadraticCurveTo(x-7,y-4,x+12,y);
    ctx.quadraticCurveTo(x+35,y+9,x+49,y+3);
    ctx.stroke();
  }
  ctx.restore();
  for (let i=0;i<15;i++) {
    const drift=t*(13+i%4*5)+i*173;
    const x=drift%1280;
    const y=272+i*29%42;
    ellipse(x,y,14+i%5*6,1.5,'#dbfff188');
  }
  for (let i=0;i<11;i++) {
    const y=666-(t*(19+i%4*4)+i*73)%356;
    ellipse(30+i*118+Math.sin(t+i)*8,y,2+i%3,2+i%3,'#ccfffa59');
  }
}

function getHull(index) {
  if (hulls[index] || !parts.naturalWidth) return hulls[index];
  const sprite=document.createElement('canvas');
  sprite.width=456;
  sprite.height=120;
  const paint=sprite.getContext('2d');
  paint.filter=index?'hue-rotate(303deg) saturate(1.18)':'hue-rotate(170deg)';
  paint.drawImage(parts,0,0,1536,400,0,0,456,120);
  hulls[index]=sprite;
  return sprite;
}

function paintWake(hull,x,bob,t,hullColor,tug) {
  ctx.save();
  ctx.globalAlpha=.15;
  ctx.beginPath();
  ctx.rect(x-154,285,308,27);
  ctx.clip();
  ctx.translate(x+Math.sin(t*3)*3,299+bob);
  ctx.scale(1,-.42);
  ctx.drawImage(hull,-152,-38,304,79);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle=hullColor;
  ctx.lineWidth=2;
  ctx.globalAlpha=.28;
  for (let i=0;i<3;i++) {
    const width=64+i*30+Math.sin(t*2.6+i)*11+Math.abs(tug)*17;
    ctx.beginPath();
    ctx.ellipse(x,282+i*5,width,3+i*2,0,Math.PI*.07,Math.PI*.93);
    ctx.stroke();
  }
  ctx.restore();
}

function syncCatchSound(clock) {
  if (!state || connecting || state.players.some(p=>!p.online)) return;
  if (state.phase==='play' && clock>=nextWash) {
    lakeSound.play('wash');
    nextWash=clock+3+Math.random()*3;
  }
  const player=state.players[seat];
  const cast=player?.cast;
  if (cast) {
    if (cast.seq!==heardCast && clock-cast.at>=.065 && clock-cast.at<.36) {
      heardCast=cast.seq;
      lakeSound.play('splash',.8);
    }
    if (cast.fish && cast.bite!==heardBite) {
      heardBite=cast.bite;
      lakeSound.play('bite');
    }
    if (!cast.down && state.phase==='play' && clock>=reelBeat) {
      reelBeat=clock+.093;
      lakeSound.play('reel',cast.fish?1:.59);
    }
  } else reelBeat=0;
  const event=player?.event;
  if (event && event.at!==heardCatch) {
    heardCatch=event.at;
    if (clock-event.at<.32) lakeSound.play(event.correct?'catch':'escape');
  }
}

function fishSprite(fish,x,y,t,size=.73,label=true) {
  ctx.save();
  ctx.translate(x,y);
  const face=fish.direction||1;
  const beat=reduced?0:Math.sin(t*(fish.speed ? fish.speed*.052 : 8)+fish.id*2);
  ctx.scale(face*size,size);
  if (parts.naturalWidth) {
    const sx=fish.kind*512;
    ctx.save();
    ctx.translate(-31,0);
    ctx.rotate(beat*.2);
    ctx.drawImage(parts,sx,400,131,320,-41,-47.5,37,95);
    ctx.restore();
    ctx.drawImage(parts,sx+131,400,381,320,-35.5,-47.5,108,95);
  } else ellipse(0,0,56,34,'#ffc85c');
  if (label) {
    ctx.scale(face,1);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.font='bold 43px Trebuchet MS, sans-serif';
    ctx.fillStyle='#193658';
    ctx.fillText(fish.letter.toUpperCase(),-face*6,3);
  }
  ctx.restore();
}

function ripple(x,y,age,color) {
  if (reduced || age<0 || age>.46) return;
  const u=age/.46;
  ctx.save();
  ctx.globalAlpha=1-u;
  ctx.strokeStyle=color;
  ctx.lineWidth=3.5;
  ctx.beginPath();
  ctx.ellipse(x,y,7+u*46,3+u*8,0,0,Math.PI*2);
  ctx.stroke();
  for (let i=-2;i<=2;i++) ellipse(x+i*u*24,y-Math.sin(u*Math.PI)*(26+i*i*2),3,5,color);
  ctx.restore();
}

function paintBoat(index,t,clock) {
  const p=state?.players[index];
  const direction=index?-1:1;
  const x=boats[index];
  const tip=pond.tips[index];
  const cast=p?.cast;
  const local=index===seat && !cast && pending;
  const elapsed=cast?clock-cast.at:local?clock-local.at:0;
  const flick=reduced?0:Math.sin(Math.PI*Math.min(1,Math.max(0,elapsed)/.19));
  const tug=cast?.bite && !reduced?Math.sin((clock-cast.bite)*24)*Math.exp(-5*(clock-cast.bite)):0;
  const bob=reduced?0:3*Math.sin(t*2.1+index)+tug*5;
  const angle=cast?.angle ?? local?.angle ?? pond.aim(clock,index,state?.round||0);
  const projected=cast ? cast.length+Math.max(0,clock-state.t)*(cast.down?pond.dropSpeed:-pond.reelSpeed) : null;
  const length=projected===null ? (local?pond.rest+Math.max(0,elapsed)*pond.dropSpeed:pond.rest) :
    Math.max(pond.rest,projected);
  const active=!!(state?.word && state.phase!=='finished');
  const endpoint=pond.hook(index,angle,length);
  ellipse(x,284,130,9,'#046d9438');
  const hull=getHull(index);
  if (hull && !reduced) paintWake(hull,x,bob,t,'#d9fff2',tug);
  ctx.strokeStyle=lineColors[index];
  ctx.lineWidth=3;
  ctx.beginPath();
  ctx.moveTo(tip,pond.tipY+bob-14*flick);
  ctx.lineTo(endpoint.x,endpoint.y);
  ctx.stroke();
  ctx.strokeStyle='#17374b';
  ctx.lineWidth=4.5;
  ctx.beginPath();
  ctx.arc(endpoint.x,endpoint.y+5,8,-.4,Math.PI);
  ctx.stroke();
  ellipse(endpoint.x,endpoint.y-5,5,7,index?'#d63f84':'#267fde');
  if (cast?.fish) {
    ctx.save();
    ctx.translate(endpoint.x,endpoint.y+13);
    if (!reduced) ctx.rotate(Math.sin(t*22)*.13);
    fishSprite({...cast.fish,direction},0,0,t*2,.74);
    ctx.restore();
    ripple(endpoint.x,endpoint.y,clock-cast.bite,'#f5ffdf');
  }
  if (cast||local) {
    const splashAt=.065;
    const splashX=tip+Math.tan(angle)*(286-pond.tipY);
    ripple(splashX,286,elapsed-splashAt,'#e4fff6');
  }

  ctx.save();
  ctx.translate(x,270+bob);
  ctx.rotate(tug*.07);
  ctx.scale(direction,1);
  const celebrating=state?.winner===index&&['round','finished'].includes(state.phase);
  const winAge=(performance.now()-phaseAt)/1000;
  const jump=celebrating&&!reduced&&winAge<.85?Math.sin(winAge*Math.PI/.85)*28:0;
  if (pilots.naturalWidth) {
    const cheering=celebrating&&!reduced;
    const frame=reduced?0:cheering?Math.min(7,Math.floor(winAge*7)):Math.floor(t*2)%8;
    const row=index*2+Number(cheering);
    ctx.drawImage(pilots,frame*128,row*128,128,128,-103,-158-jump,158,162);
  }
  const rod=new Path2D();
  rod.moveTo(10,-38);
  rod.quadraticCurveTo(63,-98+tug*18,118,pond.tipY-270-14*flick);
  ctx.lineCap='round';
  for(const [stroke,color] of [[8,'#422c30'],[5,index?'#e095b5':'#dfa059'],[1.5,'#ffe8a4']]) {
    ctx.lineWidth=stroke;
    ctx.strokeStyle=color;
    ctx.stroke(rod);
  }
  ellipse(26,-42,9,9,lineColors[index]);
  ellipse(26,-42,3,3,'#ffe4ac');
  if (hull) ctx.drawImage(hull,-152,-41,304,79);
  ctx.restore();
  if (p?.event) {
    const event=p.event;
    const age=clock-event.at+(['round','finished'].includes(state.phase)?winAge:0);
    if (age<.56 && !reduced) {
      const k=age/.56;
      const start=pond.hook(index,event.angle,pond.rest);
      const tx=event.correct?x-direction*70:tip+direction*124;
      const ty=event.correct?244:399;
      const fx=start.x+(tx-start.x)*k;
      const fy=start.y+(ty-start.y)*k-93*Math.sin(Math.PI*k);
      fishSprite({...event,direction},fx,fy,t,.69-.25*k);
      if (!event.correct) ripple(fx,fy,age-.13,'#e0ffff');
      else if (k>.68) {
        for (let i=0;i<7;i++) {
          const a=i*Math.PI*2/7;
          const radius=(k-.68)*78;
          ellipse(tx+Math.cos(a)*radius,ty+Math.sin(a)*radius,4*(1-k),6*(1-k),'#fff2a0');
        }
      }
    }
  }
  if (!active && state?.phase==='finished' && state.winner===index && !reduced) {
    for(let i=0;i<12;i++) {
      const a=i*Math.PI/6+t*.8;
      ellipse(x+Math.cos(a)*108,174+Math.sin(a)*50,3+i%3,2,'#fffbb9');
    }
  }
}

function frame(now) {
  if (pending && now-pending.sent>800) { pending=null; drawUi(); }
  const time=now/1000;
  const clock=visualTime();
  syncCatchSound(clock);
  paintSea(time);
  const live=new Set();
  for (const fish of state?.fish||[]) {
    live.add(fish.id);
    const last=displayedFish.get(fish.id);
    const x=last ? last.x+(fish.x-last.x)*.28 : fish.x;
    const y=last ? last.y+(fish.y-last.y)*.28 : fish.y;
    displayedFish.set(fish.id,{x,y});
    fishSprite(fish,x,y,time);
  }
  for (const id of displayedFish.keys()) if (!live.has(id)) displayedFish.delete(id);
  for(const index of [0,1]) paintBoat(index,time,clock);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
for (const button of lobby.querySelectorAll('button')) button.disabled=false;
try {
  const saved=JSON.parse(sessionStorage.getItem(savedKey)||'null');
  if (saved?.room && saved?.token && (!invite || invite===saved.room)) {
    ({room,token}=saved);
    connect({type:'hello',room});
  }
} catch {}
