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
const parts=new Image();
const pilots=new Image();
const throws=new Image();
const reef=new Image();
const creatures=new Image();
const artwork=[[sea,'isles.webp'],[parts,'fishing-parts.webp'],[pilots,'pilots-hd.webp'],[throws,'throw.webp'],[reef,'sunfish.webp'],[creatures,'creatures.webp']];
// Far palm in each 384-pixel Spark Toss frame, in the same order as the atlas.
const grips=[[244,278],[221,284],[209,288],[220,291],[266,276],[283,249],[282,232],[272,259]];
const water=reduced?null:createWater();
const vibration=document.querySelector('#vibrate');
let boostedCast,practice;
let drag,aimAngle=0;
vibration.hidden=typeof navigator.vibrate!=='function';
vibration.onclick=()=>{
  const enabled=vibration.getAttribute('aria-pressed')!=='true';
  vibration.setAttribute('aria-pressed',String(enabled));
  vibration.textContent=enabled?'Haptics on':'Haptics off';
  navigator.vibrate(enabled?18:0);
};
function pulse(pattern) {
  if (!document.hidden && vibration.getAttribute('aria-pressed')==='true') navigator.vibrate?.(pattern);
}
const retry=document.querySelector('#retry');
let assetsReady=false;

const savedKey='sparky.fishing.battle.seat';
let socket,seat,room,token,state,pending,intent,retryTimer,quickMatch,leaveId=0,sequence=0;
let uiKey='',receivedAt=0,phaseAt=0,queued=false,connecting=false;
let heardCast=null,heardBite=null,heardCatch=null,reelBeat=0,nextWash=0;
const displayedFish=new Map();
const lines=[null,null];
let pulling=null;
let heardCollision;
let heardFoul;
let lastCount=0;
let goAt=0;
const lineColors=['#1f64b2','#a62d64'];
const initials=['Blue','Pink'];
const boats=[289,991];
const hulls=[];
const sky=ctx.createLinearGradient(0,0,0,250);
sky.addColorStop(0,'#76559b');
sky.addColorStop(.46,'#f68085');
sky.addColorStop(.85,'#ffb65f');
sky.addColorStop(1,'#ffe69d');
const sunset=ctx.createRadialGradient(640,207,25,640,207,210);
sunset.addColorStop(0,'#fff1ae');
sunset.addColorStop(.5,'#ffdf7bad');
sunset.addColorStop(1,'#ffd57c00');
const waterGrade=ctx.createLinearGradient(0,250,0,720);
waterGrade.addColorStop(0,'#ec8a84');
waterGrade.addColorStop(.1,'#8f78b3');
waterGrade.addColorStop(.31,'#387ca4');
waterGrade.addColorStop(.64,'#146b92');
waterGrade.addColorStop(1,'#104367');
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
  if (practice) {
    if (data.type==='cast') return pond.cast(practice,0,data.seq,data.angle);
    if (data.type==='pull') return pond.pull(practice,0,data.seq);
    if (data.type==='ready') startPractice();
    return true;
  }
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
  lastCount=goAt=0;
  drag=null;
  aimAngle=0;
  lobby.hidden=false;
  message.hidden=true;
  score.hidden=true;
  castButton.hidden=true;
  leaveButton.hidden=true;
  error.textContent=text;
  uiKey='';
}

function leave(text) {
  pulling=null;
  lines.fill(null);
  practice=null;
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
  let deadline=request.deadline ?? Date.now()+(token?30000:75000);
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
      deadline=null;
      ({seat,room,token}=data);
      quickMatch=data.quick;
      queued=connecting=false;
      saveSeat();
    }
    if (data.type==='cast' && data.seq===pending?.seq && !data.accepted) pending=null;
    if (data.type==='state') acceptState(data);
    drawUi();
  };
  peer.onclose=()=>{
    if (id!==leaveId) return;
    pending=null;
    deadline ??= Date.now()+30000;
    if (Date.now()>=deadline || (!token && (!onPages || queued))) {
      return leave('Connection lost. Tap Play Online to try again.');
    }
    connecting=true;
    drawUi();
    retryTimer=setTimeout(()=>connect({...intent,deadline}),token?1200:4500);
  };
}

function acceptState(data) {
      if (data.phase!==state?.phase || practice) {
        phaseAt=performance.now();
        if (data.phase==='countdown') {
          lastCount=0;
          goAt=0;
        }
        if (data.phase==='play' && lastCount && data.single) {
          goAt=phaseAt;
          lakeSound.play('go');
          pulse([28,35,60]);
          lastCount=0;
        }
        if (data.winner===seat && ['round','finished'].includes(data.phase) && !data.forfeit) {
          lakeSound.play('round');
          pulse([35,50,35,60,90]);
        }
      }
      if (data.round!==state?.round || data.phase==='countdown'&&(practice || state?.phase!=='countdown')) {
        lines.fill(null);
        pulling=null;
        drag=null;
        aimAngle=0;
        displayedFish.clear();
        heardBite=heardCatch=heardFoul=null;
        nextWash=0;
      }
      state=data;
      if (state.players[seat]?.cast?.seq!==pulling || !state.players[seat]?.cast?.down) pulling=null;
      if (state.players[seat]?.cast?.seq!==boostedCast) boostedCast=null;
      if (state.players[seat]?.cast?.seq===pending?.seq) pending=null;
      receivedAt=performance.now();
}

function startPractice() {
  lakeSound.wake();
  seat=0;
  room='practice';
  practice={arena:true,manualAim:true,duel:true,chain:true,single:true,castDelay:pond.castDelay,round:0,
    offset:Math.floor(Math.random()*8),players:[0,1].map(()=>({socket:true,online:true,wins:0})),
    last:performance.now(),carry:0,nextCast:1};
  pond.startRound(practice);
  acceptState(practice);
  drawUi();
}
document.querySelector('#practice').onclick=startPractice;

function advancePractice(now) {
  const game=practice;
  game.carry+=Math.min(.1,(now-game.last)/1000);
  game.last=now;
  while (game.carry>=1/60) {
    const rival=game.players[1];
    if (game.phase==='play' && !rival.cast && game.t>=game.nextCast) {
      const target=game.fish[0];
      if (target) {
        const travel=pond.castDelay+(target.y-pond.tipY)/pond.dropSpeed;
        const dx=target.x+target.speed*target.direction*travel-pond.tips[1]+Math.sin(game.t*3)*36;
        const angle=pond.aim(dx,target.y-pond.tipY);
        const blocked=game.hazards.some(animal=>{
          if (animal.y>target.y+32) return false;
          const seconds=pond.castDelay+(animal.y-pond.tipY)/pond.dropSpeed;
          const x=animal.x+seconds*animal.speed*animal.direction;
          return Math.abs(pond.tips[1]+Math.tan(angle)*(animal.y-pond.tipY)-x)<58;
        });
        if (!blocked) pond.cast(game,1,game.t,angle);
        else game.nextCast=game.t+.24;
      }
      if (rival.cast || !target) game.nextCast=game.t+1.5;
    }
    const phase=game.phase;
    pond.update(game,1/60);
    if (phase!==game.phase) {
      game.nextCast=1;
      acceptState(game);
    }
    game.carry-=1/60;
  }
  receivedAt=now;
  drawUi();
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

function canBoost(player) {
  const cast=player?.cast;
  return !state?.duel && state?.arena && cast?.fish && cast.fish.letter===state.word[player.index] &&
    !cast.boost && cast.seq!==boostedCast && visualTime()-cast.bite<.65;
}

function drawUi() {
  lobby.hidden=!!(room||connecting||queued);
  leaveButton.hidden=!lobby.hidden;
  const pause=!!state?.players.some(p=>!p.online);
  castButton.hidden=state?.phase!=='play'||pause||connecting;
  const player=state?.players[seat];
  const boost=!!canBoost(player);
  const pull=state?.chain && player?.cast?.down && player.cast.length>pond.rest && pulling!==player.cast.seq;
  castButton.disabled=!!(pending||player?.cast&&!boost&&!pull);
  castButton.classList.toggle('reel',!!pull);
  castButton.classList.toggle('boost',boost);
  if (castButton.hidden || castButton.disabled || boost) drag=null;
  castButton.classList.toggle('aiming',!!drag);
  let action=state?.manualAim?'Hold':'Cast';
  if (drag) action='Release';
  if (player?.cast) action=player.cast.lockedUntil>state.t?(state.collision?.type==='knot'?'Tangled':'Bump!'):pull?'Pull!':'Reel';
  if (boost) action='Reel!';
  if (castButton.textContent!==action) castButton.textContent=action;
  score.hidden=!state?.word;
  const key=JSON.stringify([room,connecting,queued,state?.phase,state?.round,state?.word,state?.winner,state?.forfeit,
    state?.phase==='countdown'?Math.ceil(state.left):0,
    state?.players.map(p=>[p.ready,p.online,p.index,p.wins,p.points,p.letters])]);
  if (uiKey===key) return;
  uiKey=key;
  if (!score.hidden) {
    score.innerHTML=state.players.map((p,i)=>{
      if (state.single) {
        const name=i===seat?'You':practice?'CPU':initials[i];
        const marks=Array.from({length:pond.goal},(_,j)=>'<i class="'+(j<p.wins?'won':'')+'"></i>').join('');
        return '<div class="score '+(i?'rose':'blue')+'"><span class="name">'+name+' · '+p.wins+' / '+pond.goal+'</span><div class="marks">'+marks+'</div></div>';
      }
      const letters=[...state.word].map((l,j)=>{
        const caught=p.letters?.[j]??j<p.index;
        return '<b class="'+(caught?'caught':state.duel||j===p.index?'pending':'')+'">'+l.toUpperCase()+'</b>';
      }).join('');
      const combo=Number.isFinite(p.points)?' · '+p.points+' pts':p.streak>1?' · '+p.streak+' in a row':'';
      return '<div class="score '+(i?'rose':'blue')+'"><span class="name">'+(i===seat?'You':practice?'CPU':initials[i])+' · '+p.wins+' wins'+combo+'</span><div class="letters">'+letters+'</div></div>';
    }).join('<span class="round">Round '+(state.round+1)+'</span>');
  }
  const playing=state?.phase==='play' || state?.single && ['round','countdown'].includes(state.phase);
  message.hidden=(!connecting&&!queued&&!room)||playing&&!pause&&!connecting;
  message.classList.toggle('result',!connecting && ['round','finished'].includes(state?.phase));
  if (connecting) return panel(token?'Reconnecting…':'Connecting…',token?'Your seat is held for 30 seconds.':'The lake may take a minute to wake up.');
  if (queued) return panel('Finding an opponent…','The match starts automatically when the next player joins.', 'leave','Cancel');
  if (!state) return;
  if (pause && !state.forfeit) return panel('Opponent reconnecting','The fish will wait. Their seat is held for up to 30 seconds.');
  if (state.phase==='lobby') {
    const ready=state.players[seat]?.ready;
    if (state.players.length===2) return panel(ready?'You’re ready!':'Both boats are here!',ready?'Waiting for your opponent.':'Race for the fish. First to 3 catches wins.',ready?null:'ready','Ready');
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
  message.classList.toggle('duel',state.phase==='countdown');
  if (state.phase==='countdown' && !state.single) panel(String(Math.max(1,Math.ceil(state.left))),
    state.single?'Catch the letter! Hit anything else and your rival scores.':
    state.chain?'Hold to aim. Lift to cast. Tap again to pull early!':
    state.duel?'Hold Reel, let go on red!':
    state.manualAim?'Hold to aim. Lift to cast. Tap Reel on a bite!':
    state.arena?'Tap Reel on a bite for a speed boost!':'Get ready to cast!');
  if (state.phase==='round' && !state.single) panel(state.winner===seat?'You got it!':(practice?'CPU':initials[state.winner])+' got it!',state.players[seat].wins+' – '+state.players[1-seat].wins);
  if (state.phase==='finished') {
    const youWon=state.winner===seat;
    const ready=state.players[seat]?.ready;
    panel(state.winner===null?'Room closed':youWon?'You win!':'Good catch!',
      state.forfeit?'Your opponent left the lake.':state.players[seat].wins+'–'+state.players[1-seat].wins+' · '+(ready?'Waiting for your opponent.':state.foul?'Wrong catch! Point to the rival.':'Want to fish again?'),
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
  const player=state.players[seat];
  if (canBoost(player)) {
    if (send({type:'boost',seq:player.cast.seq})) {
      boostedCast=player.cast.seq;
      pulse(22);
      drawUi();
    }
    return;
  }
  if (player?.cast) {
    if (state.chain && player.cast.down && send({type:'pull',seq:player.cast.seq})) {
      pulling=player.cast.seq;
      drawUi();
      pulse(15);
      lakeSound.play('boost');
    }
    return;
  }
  const t=visualTime();
  const seq=++sequence;
  const angle=state.manualAim?aimAngle:legacySwing(t,seat);
  if (send({type:'cast',seq,angle})) {
    pending={seq,at:t,angle,sent:performance.now()};
    lakeSound.play('cast');
    pulse(12);
    drawUi();
  }
}
// Older match servers choose their own angle until the new server is deployed.
function legacySwing(time,index) {
  const round=state?.round||0;
  return Math.sin(time*(1.65+round*.22)+(index?Math.PI:0))*(.74+round*.09);
}

function updateAim(event) {
  const bounds=canvas.getBoundingClientRect();
  const dx=(event.clientX-drag.x)*canvas.width/bounds.width;
  if (!drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<8) return;
  drag.moved=true;
  if (drag.button) {
    aimAngle=Math.max(-pond.maxAngle,Math.min(pond.maxAngle,drag.angle+dx/330));
  } else {
    const x=(event.clientX-bounds.left)*canvas.width/bounds.width;
    const y=(event.clientY-bounds.top)*canvas.height/bounds.height;
    aimAngle=pond.aim(x-pond.tips[seat],Math.max(65,y-pond.tipY));
  }
}

function startAim(event) {
  if (drag || event.button!==0 || castButton.hidden || castButton.disabled) return;
  event.preventDefault();
  if (!state.manualAim || state.players[seat].cast) return tryCast();
  lakeSound.wake();
  const button=event.currentTarget===castButton;
  drag={id:event.pointerId,button,x:event.clientX,y:event.clientY,angle:aimAngle,start:performance.now()};
  event.currentTarget.setPointerCapture(event.pointerId);
  drawUi();
}

function finishAim(event) {
  if (event.pointerId!==drag?.id) return;
  const release=event.type==='pointerup';
  if (release) updateAim(event);
  else aimAngle=drag.angle;
  drag=null;
  if (release) tryCast();
  drawUi();
}
for (const control of [canvas,castButton]) {
  control.onpointerdown=startAim;
  control.onpointermove=event=>{ if (drag?.id===event.pointerId) updateAim(event); };
  control.onpointerup=control.onpointercancel=control.onlostpointercapture=finishAim;
}
castButton.onclick=event=>{ if (!event.detail && !drag) tryCast(); };
document.addEventListener('keydown',event=>{
  if (castButton.hidden || drag || event.target.closest('input')) return;
  if (state.manualAim && ['ArrowLeft','ArrowRight'].includes(event.code)) {
    event.preventDefault();
    const step=event.code==='ArrowLeft'?-.06:.06;
    aimAngle=Math.max(-pond.maxAngle,Math.min(pond.maxAngle,aimAngle+step));
    return;
  }
  if (!['Space','ArrowDown'].includes(event.code) || event.repeat || event.target.closest('button')) return;
  event.preventDefault();
  tryCast();
});

function visualTime() {
  if (practice) return practice.t+practice.carry;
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
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,1280,250);
  ctx.fillStyle=sunset;
  ctx.fillRect(420,0,440,250);
  ellipse(640,199,70,70,'#fff3b3');
  const drift=reduced?0:Math.sin(t*.18)*26;
  for (const x of [70,464,835,1140]) {
    const y=x<500?154:142;
    ellipse(x+drift,y,74,9,'#ffe4bb');
    ellipse(x+drift-15,y-7,30,15,'#ffe4bb');
    ellipse(x+drift+21,y-5,25,11,'#ffe4bb');
  }
  ctx.save();
  ctx.filter='brightness(.74) saturate(.74)';
  ctx.drawImage(sea,0,-14,1280,327);
  ctx.restore();
  ctx.fillStyle=waterGrade;
  ctx.fillRect(0,250,1280,470);
  ctx.fillStyle='#ffdaa2';
  ctx.fillRect(0,250,1280,4);
  const wave=reduced?0:t;
  for (let row=0;row<15;row++) {
    const y=255+row*6;
    const wobble=Math.sin(wave*2.3+row*1.74);
    const width=(1-row/16)*(84+21*wobble);
    const x=640+Math.sin(row*4.2+wave*1.7)*18;
    ellipse(x,y,width,2.2,'#ffdb88b5');
    ellipse(x+width*.7,y+2,width*.55,1.2,'#fff5cb80');
  }
  if (reduced) return;
  ctx.save();
  ctx.globalAlpha=.52;
  water?.(ctx,t);
  ctx.restore();
  for(let layer=0;layer<3;layer++) {
    ctx.beginPath();
    const base=262+layer*13;
    ctx.moveTo(0,base);
    for(let x=0;x<=1280;x+=16) {
      const y=base+Math.sin(x*.021+t*(1.8+layer*.2))*4+Math.sin(x*.035-t*2.8)*2;
      ctx.lineTo(x,y);
    }
    ctx.strokeStyle=['#fff3ce94','#ffc2ac66','#acc7f05c'][layer];
    ctx.lineWidth=2.4-layer*.44;
    ctx.stroke();
  }
  ctx.save();
  ctx.lineCap='round';
  for(let i=0;i<8;i++) {
    const x=(i*199+t*(9+i%3))%1300;
    const y=335+i*61%320;
    const shimmer=.068+.055*Math.sin(t*2.2+i);
    ctx.strokeStyle='rgba(204,255,239,'+shimmer+')';
    ctx.lineWidth=1.8;
    ctx.beginPath();
    ctx.moveTo(x-16,y+4);
    ctx.quadraticCurveTo(x-7,y-4,x+12,y);
    ctx.quadraticCurveTo(x+35,y+9,x+49,y+3);
    ctx.stroke();
  }
  ctx.restore();
  for (let i=0;i<9;i++) {
    const drift=t*(13+i%4*5)+i*173;
    const x=drift%1280;
    const y=272+i*29%42;
    ellipse(x,y,14+i%5*6,1.5,'#dbfff188');
  }
  for (let i=0;i<7;i++) {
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
  paint.filter='none';
  if (index) {
    // A high stern and scalloped gold rail distinguish the pink boat.
    const stern=new Path2D('M12 22 Q44 75 147 79 L151 100 Q35 97 12 22');
    paint.fillStyle='#ad3157';
    paint.fill(stern);
    paint.strokeStyle='#ffdc84';
    paint.lineWidth=5;
    paint.stroke(new Path2D('M12 22 Q44 75 147 79 Q181 97 222 79 Q263 97 304 79'));
  } else {
    paint.fillStyle='#f6e7b5';
    for (const x of [107,162,217]) {
      paint.beginPath();
      paint.arc(x,77,9,0,Math.PI*2);
      paint.fill();
    }
  }
  hulls[index]=sprite;
  return sprite;
}

function paintWake(hull,x,bob,t,hullColor,tug,impact,index) {
  ctx.save();
  ctx.globalAlpha=.15;
  ctx.beginPath();
  ctx.rect(x-154,285,308,27);
  ctx.clip();
  ctx.translate(x,299+bob);
  ctx.scale(index?-1:1,-.42);
  for (let row=0;row<120;row+=12) {
    const shift=Math.sin(t*3+row*.13)*(3+impact*14);
    ctx.drawImage(hull,0,row,456,12,-152+shift,row*.66-38,304,8);
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle=hullColor;
  ctx.lineWidth=2;
  ctx.globalAlpha=.28;
  for (let i=0;i<3;i++) {
    const width=64+i*30+Math.sin(t*2.6+i)*11+Math.abs(tug)*17+impact*18;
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
  if (state.foul && heardFoul!==state.foul.at) {
    heardFoul=state.foul.at;
    lakeSound.play('foul');
    pulse(state.foul.seat===seat?[60,35,55]:20);
  }
  if (state.collision && state.collision.at!==heardCollision) {
    heardCollision=state.collision.at;
    lakeSound.play('clash');
    pulse([24,35,45]);
  }
  if (cast) {
    if (cast.seq!==heardCast && clock-cast.at>=(state.castDelay||0)+.065 && clock-cast.at<.46) {
      heardCast=cast.seq;
      lakeSound.play('splash',.8);
    }
    if (cast.bite!==undefined && cast.bite!==heardBite) {
      heardBite=cast.bite;
      lakeSound.play('bite',cast.catch?.length||1);
      pulse(22);
    }
    if (!cast.down && state.phase==='play' && clock>=reelBeat && !(cast.lockedUntil>clock)) {
      reelBeat=clock+.075;
      lakeSound.play('reel',cast.fish||cast.catch?.length?1:.59);
    }
  } else reelBeat=0;
  const event=player?.event;
  if (event && event.at!==heardCatch) {
    heardCatch=event.at;
    if (clock-event.at<.32) {
      const count=event.catch?.length||1;
      lakeSound.play(event.correct?'catch':'escape',count);
      pulse(event.correct?(count>1?[24,35,28,38,52]:[20,40,45]):65);
    }
  }
}

function fishSprite(fish,x,y,t,size=.73,label=true) {
  ctx.save();
  ctx.translate(x,y);
  const face=fish.direction||1;
  const beat=reduced?0:Math.sin(t*(fish.speed ? fish.speed*.065 : 10)+fish.id*2);
  ctx.scale(face*size,size);
  if (reef.naturalWidth) {
    const sx=fish.kind*384;
    const hero=fish.kind===0 && label;
    ctx.save();
    ctx.translate(-36,10);
    ctx.rotate(beat*.31);
    ctx.scale(1-.19*Math.cos(t*8+fish.id),1);
    // Leave out the previous row's lower edge when rotating the tail.
    ctx.drawImage(reef,sx,448,384,320,-46,-22,61,54);
    ctx.restore();
    ctx.drawImage(reef,sx,0,384,384,-55,-63,110,100);
    ctx.save();
    ctx.translate(18,19);
    ctx.rotate(beat*.39);
    ctx.drawImage(reef,sx,768,384,384,-24,-10,31,32);
    ctx.restore();
    if (!reduced && Math.sin(t*1.8+fish.id)>.994) {
      const eyes=hero?[21,41]:[13,34];
      for(const eye of eyes) {
        ellipse(eye,1,5.1,5.1,['#ff6600','#19a8fb','#5fe2a1'][fish.kind]);
        ellipse(eye,2,4,1.1,'#243447');
      }
    }
    if (hero && !reduced) {
      const sparkle=Math.max(0,Math.sin(t*3.2))**4;
      ellipse(18,-33,2*sparkle,7*sparkle,'#fff9ae');
      ellipse(18,-33,7*sparkle,2*sparkle,'#fff9ae');
    }
  } else ellipse(0,0,56,34,'#ffc85c');
  if (label) {
    ctx.scale(face,1);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.font='bold 40px Trebuchet MS, sans-serif';
    ctx.fillStyle='#193658';
    ctx.fillText(fish.letter.toUpperCase(),-face*12,11);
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

// Keep the rendered line continuous across snapshots. Only the server awards catches.
function lineLength(index,cast,local,clock,angle) {
  const shot=cast||local;
  if (!shot) {
    lines[index]=null;
    return pond.rest;
  }
  const start=shot.at+(state?.castDelay||0);
  const limit=(647-pond.tipY)/Math.cos(angle);
  const down=cast ? cast.down && !(index===seat && pulling===cast.seq) : true;
  if (cast?.lockedUntil>clock) {
    lines[index]={seq:cast.seq,now:performance.now(),length:cast.length};
    return cast.length;
  }
  const speed=down?pond.dropSpeed:-pond.reelSpeed;
  const source=cast?cast.length:pond.rest;
  const origin=cast?Math.max(state.t,start,cast.lockedUntil||0):start;
  const target=Math.max(pond.rest,Math.min(limit,source+Math.max(0,clock-origin)*speed));
  const previous=lines[index];
  const now=performance.now();
  if (!previous || previous.seq!==shot.seq) {
    lines[index]={seq:shot.seq,now,length:target};
    return target;
  }
  if (connecting || state.players.some(player=>!player.online)) {
    previous.now=now;
    return previous.length;
  }
  const dt=Math.min(.1,Math.max(0,(now-previous.now)/1000),Math.max(0,clock-start));
  const predicted=previous.length+speed*dt;
  const correction=(target-predicted)*(1-Math.exp(-dt*12));
  const maxCorrection=Math.abs(speed)*dt*.35;
  const adjusted=predicted+Math.max(-maxCorrection,Math.min(maxCorrection,correction));
  const length=Math.max(pond.rest,Math.min(limit,adjusted));
  lines[index]={seq:shot.seq,now,length};
  return length;
}

function paintBoat(index,t,clock) {
  const p=state?.players[index];
  const direction=index?-1:1;
  const x=boats[index];
  const tip=pond.tips[index];
  const cast=p?.cast;
  const local=index===seat && !cast && pending;
  const elapsed=cast?clock-cast.at:local?clock-local.at:0;
  const delay=state?.castDelay||0;
  const flight=Math.max(0,elapsed-delay);
  const ready=state?.single && state.phase==='countdown';
  const holding=ready || index===seat && drag && !cast && !local;
  const windup=ready?Math.min(1,(3-state.left)*2.4):holding?Math.min(1,(performance.now()-drag.start)/170):0;
  const action=ready || !reduced && (holding || (cast||local) && elapsed<.44);
  const pose=ready?6:holding?Math.min(2,Math.floor(windup*3)):elapsed<.045?3:elapsed<.09?4:elapsed<.15?5:elapsed<.26?6:7;
  const flick=action?(holding?-windup:Math.sin(Math.min(1,elapsed/.38)*Math.PI)):0;
  const pull=holding?windup:action?Math.max(0,1-elapsed/.11):0;
  const beat=ready&&!reduced?Math.sin(Math.PI*(Math.ceil(state.left)-state.left))*windup:0;
  const settle=!reduced && !drag && !cast && !local && goAt?Math.max(0,1-(performance.now()-goAt)/230):0;
  const rodX=ready?104-beat*7:118+flick*26-pull*30-14*settle;
  const rodY=ready?-100-windup*24-beat*12:pond.tipY-270-48*Math.max(0,flick)-46*pull-89*settle;
  const impactAge=state?.collision?clock-state.collision.at:1;
  const tug=!reduced && impactAge<.46?Math.sin(impactAge*25)*Math.exp(-5*impactAge)*1.6:
    cast?.bite && !reduced?Math.sin((clock-cast.bite)*24)*Math.exp(-5*(clock-cast.bite)):0;
  const bob=reduced?0:3*Math.sin(t*2.1+index)+tug*5;
  const idleAngle=state?.manualAim?(index===seat?aimAngle:0):legacySwing(clock,index);
  const angle=cast?.angle ?? local?.angle ?? idleAngle;
  const length=lineLength(index,cast,local,clock,angle);
  const active=!!(state?.word && state.phase!=='finished');
  const endpoint=pond.hook(index,angle,length);
  if (ready || settle) {
    endpoint.x=x+direction*(rodX+(reduced?0:Math.sin(t*5)*5));
    endpoint.y=270+bob+rodY+pond.rest;
  } else if (action && (holding || elapsed<delay)) {
    const swing=holding?1:1-elapsed/delay;
    endpoint.x+=direction*(rodX-118)*swing;
    endpoint.y+=(rodY+35+bob)*swing-36*Math.sin(Math.PI*swing);
  }
  ellipse(x,284,130,9,'#046d9438');
  const hull=getHull(index);
  const impact=cast||local?Math.max(0,1-Math.abs(elapsed-.08)*3):0;
  if (hull && !reduced) paintWake(hull,x,bob,t,'#d9fff2',tug,impact,index);
  if (state?.phase==='play' && index===seat && !cast && !local && !castButton.disabled) {
    // The dots show the casting line without covering any of the letters.
    const range=(647-pond.tipY)/Math.cos(angle);
    for(let d=rest+24;d<range;d+=24) {
      const point=pond.hook(index,angle,d);
      ellipse(point.x,point.y,drag?4:3,drag?4:3,drag?'#ffed76':'#ffffffad');
    }
    if (drag) {
      const target=pond.hook(index,angle,range);
      ctx.strokeStyle='#ffed76';
      ctx.lineWidth=4;
      ctx.beginPath();
      ctx.arc(target.x,target.y,15,0,Math.PI*2);
      ctx.stroke();
    }
  }
  if (!reduced && (cast||local) && !(cast?.lockedUntil>clock)) {
    const distance=cast?.boost?138:65;
    const returning=cast && (!cast.down || index===seat && pulling===cast.seq);
    const trail=pond.hook(index,angle,Math.max(pond.rest,length+(returning?distance:-distance)));
    const blur=ctx.createLinearGradient(trail.x,trail.y,endpoint.x,endpoint.y);
    blur.addColorStop(0,'#ffffff00');
    blur.addColorStop(1,cast?.boost?'#ffdf6d':'#e3ffffb0');
    ctx.strokeStyle=blur;
    ctx.lineWidth=cast?.boost?18:9;
    ctx.lineCap='round';
    ctx.beginPath();
    ctx.moveTo(trail.x,trail.y);
    ctx.lineTo(endpoint.x,endpoint.y);
    ctx.stroke();
  }
  const locked=cast?.lockedUntil>clock;
  if (locked && !reduced) {
    const rebound=state.collision?.type==='bump'?Math.sin(Math.min(1,impactAge/.2)*Math.PI):0;
    endpoint.x+=direction*(Math.sin(impactAge*26)*6-rebound*32);
    endpoint.y+=Math.sin(impactAge*21)*4-rebound*16;
  }
  ctx.strokeStyle=locked?'#ffdb54':lineColors[index];
  ctx.lineWidth=3;
  ctx.beginPath();
  ctx.moveTo(x+direction*rodX,270+bob+rodY);
  if (locked && state.collision?.type==='knot') {
    ctx.lineTo(state.collision.x,state.collision.y);
    ctx.lineTo(endpoint.x,endpoint.y);
  } else {
    ctx.quadraticCurveTo((tip+endpoint.x)/2+direction*flick*35,(pond.tipY+endpoint.y)/2,endpoint.x,endpoint.y);
  }
  ctx.stroke();
  ctx.strokeStyle='#17374b';
  ctx.lineWidth=4.5;
  ctx.beginPath();
  ctx.arc(endpoint.x,endpoint.y+5,8,-.4,Math.PI);
  ctx.stroke();
  ellipse(endpoint.x,endpoint.y-5,5,7,index?'#d63f84':'#267fde');
  const caught=cast?.catch || (cast?.fish?[cast.fish]:[]);
  if (caught.length) {
    caught.forEach((fish,i)=>{
      const dx=(i-(caught.length-1)/2)*74;
      const dy=state.single?33:18+(i%2)*32;
      ctx.beginPath();
      ctx.moveTo(endpoint.x,endpoint.y+5);
      ctx.lineTo(endpoint.x+dx,endpoint.y+dy);
      ctx.strokeStyle='#f6fcff';
      ctx.lineWidth=2;
      ctx.stroke();
      ctx.save();
      ctx.translate(endpoint.x+dx,endpoint.y+dy);
      const pop=reduced?0:Math.max(0,1-(clock-cast.bite)/.24);
      if (!reduced) ctx.rotate(Math.sin(t*17+i)*.16);
      fishSprite({...fish,direction},0,0,t*1.6,state.single?1.28+pop*.12:.66);
      ctx.restore();
    });
    ripple(endpoint.x,endpoint.y,clock-cast.bite,'#f5ffdf');
    if (caught.length>1) {
      ctx.font='bold 30px Trebuchet MS, sans-serif';
      ctx.textAlign='center';
      ctx.lineWidth=5;
      ctx.strokeStyle='#12304a';
      ctx.fillStyle='#ffe96a';
      const cue=caught.length===3?'Triple!':'Double!';
      ctx.strokeText(cue,endpoint.x,endpoint.y-28);
      ctx.fillText(cue,endpoint.x,endpoint.y-28);
    }
  }
  if (cast||local) {
    const splashAt=.065;
    const splashX=tip+Math.tan(angle)*(286-pond.tipY);
    ripple(splashX,286,flight-splashAt,'#e4fff6');
  }

  ctx.save();
  ctx.translate(x,270+bob);
  ctx.rotate(tug*.07);
  ctx.scale(direction,1);
  const celebrating=state?.winner===index&&['round','finished'].includes(state.phase);
  const winAge=(performance.now()-phaseAt)/1000;
  const combo=p?.event?.complete || p?.event?.catch?.length>1;
  const comboAge=combo && !cast && !local && state.phase==='play'?clock-p.event.at:1;
  const jump=celebrating&&!reduced&&winAge<.85?Math.sin(winAge*Math.PI/.85)*28:
    !reduced && comboAge<.5?Math.sin(comboAge*Math.PI/.5)*13:0;
  if (action || settle) {
    ctx.drawImage(throws,(settle?7:pose)*384,index*384,384,384,-103,-158,158,162);
  } else if (pilots.naturalWidth) {
    const cheering=(celebrating || comboAge<.5)&&!reduced;
    const frame=reduced?0:cheering?Math.min(7,Math.floor(celebrating?winAge*7:comboAge*16)):Math.floor(t*2)%8;
    const row=index*2+Number(cheering);
    ctx.drawImage(pilots,frame*384,row*384,384,384,-103,-158-jump,158,162);
  }
  const grip=settle?grips[7]:action?grips[pose]:[254,278];
  const handX=-103+grip[0]*158/384;
  const handY=-158+grip[1]*162/384;
  const rod=new Path2D();
  rod.moveTo(handX,handY);
  rod.quadraticCurveTo((handX+rodX)/2,Math.min(handY,rodY)-39+pull*24+tug*18+caught.length*9,rodX,rodY);
  ctx.lineCap='round';
  for(const [stroke,color] of [[8,'#422c30'],[5,index?'#e095b5':'#dfa059'],[1.5,'#ffe8a4']]) {
    ctx.lineWidth=stroke;
    ctx.strokeStyle=color;
    ctx.stroke(rod);
  }
  const reelX=handX+16;
  const reelY=handY-4;
  ellipse(reelX,reelY,9,9,lineColors[index]);
  const reel=reduced ? 0 : length/9;
  for (let i=0;i<3;i++) {
    const a=reel+i*Math.PI*2/3;
    ellipse(reelX+6*Math.cos(a),reelY+6*Math.sin(a),1.8,1.8,'#fff4c7');
  }
  ellipse(reelX,reelY,3,3,'#ffe4ac');
  if (hull) ctx.drawImage(hull,-152,-41,304,79);
  ctx.restore();
  if (cast?.contested && clock-cast.at<1.5) {
    ctx.font='bold 24px Trebuchet MS, sans-serif';
    ctx.textAlign='center';
    ctx.fillStyle=lineColors[1-index];
    ctx.fillText(initials[1-index]+' got it!',x,316);
  }
  if (p?.event && (!state.single || celebrating)) {
    const event=p.event;
    const age=clock-event.at+(['round','finished'].includes(state.phase)?winAge:0);
    if (event.delta && age<.9) {
      ctx.save();
      ctx.font='bold 38px Trebuchet MS, sans-serif';
      ctx.textAlign='center';
      ctx.lineWidth=6;
      ctx.strokeStyle='#142d4d';
      ctx.fillStyle=event.correct?'#ffed76':'#ff8a8a';
      const label=event.complete?'Word! ':event.catch?.length===3?'Triple! ':event.catch?.length===2?'Double! ':'';
      const text=event.correct?label+'+'+event.delta:String(event.delta);
      const y=338-(reduced?0:age*52);
      ctx.strokeText(text,x,y);
      ctx.fillText(text,x,y);
      ctx.restore();
    }
    if (age<.56 && !reduced) {
      const k=age/.56;
      const start=pond.hook(index,event.angle,event.length||pond.rest);
      const tx=event.correct?x-direction*70:tip+direction*124;
      const ty=event.correct?244:399;
      const fx=start.x+(tx-start.x)*k;
      const fy=start.y+(ty-start.y)*k-93*Math.sin(Math.PI*k)+ (state.single?33*(1-k):0);
      const haul=event.catch||[event];
      haul.forEach((fish,i)=>{
        const dx=(i-(haul.length-1)/2)*68;
        fishSprite({...fish,direction},fx+dx*(1-k),fy-Math.sin(k*Math.PI)*i*25,t,(state.single?1.28:.69)-.25*k);
      });
      if (!event.correct) ripple(fx,fy,age-.13,'#e0ffff');
      else if (k>.68) {
        const count=haul.length>1?14:7;
        for (let i=0;i<count;i++) {
          const a=i*Math.PI*2/count;
          const radius=(k-.68)*(haul.length>1?150:78);
          const sx=tx+Math.cos(a)*radius,sy=ty+Math.sin(a)*radius;
          const size=(1-k)*22;
          ellipse(sx,sy,size,size*.32,'#fff2a0');
          ellipse(sx,sy,size*.32,size,'#fff2a0');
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

function paintHazards(time) {
  for (const animal of state?.hazards||[]) {
    const {x,y,kind}=animal;
    const pulse=reduced?0:Math.sin(time*3+animal.id);
    ctx.save();
    ctx.translate(x,y);
    if (kind<3) {
      if (!reduced) ctx.rotate(animal.direction*pulse*.08);
      fishSprite(animal,0,-2,time,.9,false);
    } else {
      const sx=(kind-3)*384;
      ctx.save();
      ctx.translate(0,5);
      ctx.rotate(.14*pulse);
      ctx.scale(1+.09*pulse,1-.14*pulse);
      ctx.drawImage(creatures,sx,384,384,384,-48,-19,96,83);
      ctx.restore();
      ctx.translate(0,pulse*3);
      ctx.scale(1-.05*pulse,1+.05*pulse);
      ctx.drawImage(creatures,sx,0,384,384,-47,-55,94,70);
      if (!reduced && Math.sin(time*1.6+animal.id)>.993) {
        for (const eye of [-14,14]) {
          ellipse(eye,-12,4,4,kind===3?'#ff1260':'#ad75ff');
          ellipse(eye,-12,3.1,1.1,'#243447');
        }
      }
    }
    if (!reduced) {
      const lift=(time*.7+animal.id*.24)%1;
      const side=kind<3?-animal.direction:1;
      for(let i=0;i<3;i++) {
        const age=(lift+i*.33)%1;
        const px=side*(38+age*28)+Math.sin(age*6)*4;
        const py=12-age*54;
        const radius=(1-age)*(2+i);
        ellipse(px,py,radius,radius,'#e8feff99');
      }
    }
    if (drag && Math.abs((x-pond.tips[seat])*Math.cos(aimAngle)-(y-pond.tipY)*Math.sin(aimAngle))<46) {
      ctx.strokeStyle='#ff725b';
      ctx.lineWidth=4;
      ctx.beginPath();
      ctx.arc(0,0,48,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function paintFoul() {
  if (!state?.foul || state.phase!=='round') return;
  const {x,y,seat:loser}=state.foul;
  const age=(performance.now()-phaseAt)/1000;
  ctx.save();
  ctx.translate(x,y);
  ctx.lineWidth=6;
  ctx.strokeStyle='#ffe9ba';
  ctx.beginPath();
  ctx.arc(0,0,50+Math.min(1,age*5)*7,0,Math.PI*2);
  ctx.stroke();
  ctx.lineWidth=4;
  ctx.strokeStyle='#fa5345';
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.textAlign='center';
  ctx.font='bold 34px Trebuchet MS, sans-serif';
  ctx.lineWidth=7;
  ctx.strokeStyle='#143451';
  ctx.fillStyle='#fff2ba';
  const label=loser===null?'Both hit a bystander!':loser===seat?'Wrong catch! Rival +1':'Wrong catch! You +1';
  ctx.strokeText(label,640,315);
  ctx.fillText(label,640,315);
  ctx.restore();
}

function paintCollision(clock) {
  const collision=state?.collision;
  if (!collision || state.phase!=='play') return;
  const age=clock-collision.at;
  if (age<0 || age>.66) return;
  const {x,y,type}=collision;
  const knot=type==='knot';
  ctx.save();
  ctx.translate(x,y);
  if (knot && clock<collision.until) {
    ctx.rotate(reduced?0:age*12);
    ctx.lineWidth=5;
    for (const side of [0,1]) {
      ctx.strokeStyle=lineColors[side];
      ctx.beginPath();
      ctx.ellipse(0,0,27,14,side*Math.PI/2,0,Math.PI*2);
      ctx.stroke();
    }
    ctx.rotate(reduced?0:-age*12);
  }
  if (!reduced) {
    const size=Math.max(0,1-age/.46);
    for(let i=0;i<12;i++) {
      const angle=i*Math.PI/6;
      const distance=16+age*(130+i%3*58);
      ctx.save();
      ctx.rotate(angle);
      ellipse(distance,0,12*size,3*size,i%2?'#fff4b7':'#ffca42');
      ctx.restore();
    }
    ripple(0,0,age,'#e9fffd');
  }
  ctx.textAlign='center';
  ctx.font='bold 34px Trebuchet MS, sans-serif';
  ctx.lineWidth=6;
  ctx.strokeStyle='#173454';
  ctx.fillStyle='#fff28c';
  const label=knot?'Tangled!':'Bump!';
  const rise=reduced?0:age*55;
  ctx.strokeText(label,0,-48-rise);
  ctx.fillText(label,0,-48-rise);
  ctx.restore();
}

function paintCountdown(now) {
  if (!state?.single || connecting || state.players.some(p=>!p.online)) return;
  const counting=state.phase==='countdown';
  const goAge=(now-goAt)/1000;
  if (!counting && (state.phase!=='play' || !goAt || goAge>.42)) return;
  const digit=Math.max(1,Math.ceil(state.left));
  if (counting && digit!==lastCount) {
    lastCount=digit;
    lakeSound.play('tick',digit);
    pulse(digit===1?34:19);
  }
  const age=counting?digit-state.left:goAge;
  const pop=reduced?0:Math.max(0,1-age*3.6);
  ctx.save();
  ctx.translate(640,374);
  ctx.scale(1+pop*.28,1+pop*.28);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='bold 106px Trebuchet MS, sans-serif';
  ctx.lineJoin='round';
  ctx.strokeStyle='#293458';
  ctx.lineWidth=14;
  ctx.fillStyle=counting?'#fff6bc':'#b8ff90';
  const text=counting?String(digit):'GO!';
  ctx.strokeText(text,0,0);
  ctx.fillText(text,0,0);
  if (!reduced) {
    const radius=62+age*90;
    ctx.globalAlpha=Math.max(0,1-age*2.6);
    ctx.strokeStyle='#ffe585';
    ctx.lineWidth=5;
    ctx.beginPath();
    ctx.arc(0,0,radius,0,Math.PI*2);
    ctx.stroke();
    for (let i=0;i<8;i++) {
      ctx.rotate(Math.PI/4);
      ellipse(radius+10,0,10,3,'#fff5ab');
    }
  }
  ctx.restore();
}

function paintVersus(time) {
  const intro=!lobby.hidden;
  const t=reduced?0:time;
  const elapsed=intro?time:(performance.now()-phaseAt)/1000;
  const slide=reduced?0:Math.pow(Math.max(0,1-elapsed/.48),3);
  ctx.save();
  ctx.fillStyle='#0a254764';
  ctx.fillRect(0,0,1280,720);
  for(const i of [0,1]) {
    ctx.save();
    ctx.translate(i?1280:0,0);
    ctx.scale(i?-1:1,1);
    const tint=i?'#ed3979':'#0284ec';
    const gradient=ctx.createLinearGradient(0,100,510,530);
    gradient.addColorStop(0,i?'#71145f':'#0f3077');
    gradient.addColorStop(.65,tint);
    gradient.addColorStop(1,i?'#ff586a':'#18e4fc');
    ctx.fillStyle=gradient;
    ctx.beginPath();
    ctx.moveTo(0,0);
    ctx.lineTo(444,0);
    ctx.lineTo(277,720);
    ctx.lineTo(0,720);
    ctx.fill();
    ctx.clip();
    ctx.fillStyle='#ffffff30';
    for(let n=0;n<18;n++) {
      const x=(t*210+n*123)%650-295;
      const y=80+(n*67)%610;
      ctx.fillRect(x,y,145+n%4*42,2+n%3*2);
    }
    const size=intro?362:294;
    const x=(intro?177:230)-slide*400;
    const y=366+Math.sin(t*3+i)*9;
    ctx.translate(x,y);
    ctx.rotate(-.06+Math.sin(t*2+i)*.025);
    ctx.shadowColor=i?'#720b4e':'#0a3079';
    ctx.shadowBlur=18;
    ctx.shadowOffsetY=12;
    const frame=Math.floor(t*3)%8;
    ctx.drawImage(pilots,frame*384,i*768,384,384,-size/2,-size/2,size,size);
    ctx.restore();
  }
  ctx.restore();
}

function frame(now) {
  if (practice) advancePractice(now);
  if (drag && !drag.moved) {
    const phase=Math.asin(drag.angle/pond.maxAngle);
    const direction=seat===0?1:-1;
    aimAngle=pond.maxAngle*Math.sin(phase+direction*(now-drag.start)*.002);
  }
  if (pending && now-pending.sent>800) { pending=null; drawUi(); }
  if (!assetsReady) {
    requestAnimationFrame(frame);
    return;
  }
  const time=now/1000;
  const clock=visualTime();
  if (state?.arena && state.word) {
    const timer=score.querySelector('.round');
    const label=state.single?'VS':state.overtime?'Sudden catch':(state.round+1)+' / 3 · '+Math.ceil(Math.max(0,45-clock))+'s';
    if (timer && timer.textContent!==label) timer.textContent=label;
    if (castButton.classList.contains('boost')) {
      const remaining=1-(clock-state.players[seat].cast.bite)/.65;
      castButton.style.setProperty('--charge',Math.max(0,remaining)*100+'%');
      if (remaining<=0) drawUi();
    }
  }
  syncCatchSound(clock);
  paintSea(time);
  paintHazards(time);
  const live=new Set();
  for (const fish of state?.fish||[]) {
    if (fish.spawnAt>clock) continue;
    live.add(fish.id);
    const last=displayedFish.get(fish.id);
    const next=fish.x+fish.direction*fish.speed*(clock-state.t);
    const x=last ? last.x+(next-last.x)*.46 : fish.x;
    const y=last ? last.y+(fish.y-last.y)*.34 : fish.y;
    const turn=last && last.direction!==fish.direction ? time : last?.turn ?? -1;
    displayedFish.set(fish.id,{x,y,direction:fish.direction,turn});
    if (!reduced && time-turn<.16) ellipse(x-fish.direction*46,y,19,4,'#dbfffa80');
    const turnScale=reduced ? 1 : 1-.54*Math.max(0,1-(time-turn)/.19);
    ctx.save();
    ctx.translate(x,y);
    if (state.single && !reduced) {
      const dash=fish.dash===undefined?0:Math.max(0,1-(clock-fish.dash)/.45);
      const squash=Math.sin(time*8)*.038;
      ctx.rotate(fish.direction*Math.sin(time*2.35)*.13);
      ctx.scale(1+squash+dash*.15,1-squash-dash*.09);
      for(let i=0;i<5;i++) {
        const phase=(time*1.5+i*.2)%1;
        const px=-fish.direction*(78+phase*(64+dash*95));
        const py=12+Math.sin(i*4+time*6)*15-phase*35;
        const r=(1-phase)*(3+i%3);
        ellipse(px,py,r,r,'#d6fffd90');
      }
      if (time-turn<.2) ripple(0,0,time-turn,'#e0ffff');
      if (fish.dash!==undefined) ripple(0,0,clock-fish.dash,'#e0ffff');
      const entry=clock-fish.spawnAt;
      if (entry<.32 && state.phase==='play') {
        const k=Math.max(0,entry/.32);
        const scale=1-.24*Math.cos(k*Math.PI*1.5)*(1-k);
        ctx.scale(scale,scale);
        ripple(0,0,entry,'#dffffa');
      }
    }
    ctx.scale(turnScale,1);
    if (!reduced && fish.kind===1) {
      const trail=ctx.createLinearGradient(-fish.direction*115,0,0,0);
      trail.addColorStop(0,'#c7ffff00');
      trail.addColorStop(1,'#a4fffda8');
      ctx.fillStyle=trail;
      for (let n=-1;n<=1;n++) ctx.fillRect(-fish.direction*45,n*9+9, -fish.direction*(fish.speed*.18+Math.abs(n)*9),2);
    }
    fishSprite(fish,0,0,time,state.single?1.28:.81);
    if (drag && state?.chain && (state.single || !state.players[seat].letters?.[state.word.indexOf(fish.letter)])) {
      const dx=x-pond.tips[seat],dy=y-pond.tipY;
      if (Math.abs(dx*Math.cos(aimAngle)-dy*Math.sin(aimAngle))<55) {
        ctx.strokeStyle='#ffed76';
        ctx.lineWidth=3;
        ctx.beginPath();
        ctx.ellipse(0,7,80,56,0,0,Math.PI*2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  for (const id of displayedFish.keys()) if (!live.has(id)) displayedFish.delete(id);
  for(const index of [0,1]) paintBoat(index,time,clock);
  paintCollision(clock);
  paintFoul();
  paintCountdown(now);
  if (!lobby.hidden || state?.phase==='countdown' && !message.hidden) paintVersus(time);
  if (!reduced && state?.phase==='finished' && !state.forfeit) {
    const age=(now-phaseAt)/1000;
    const x=boats[state.winner];
    for(let n=0;n<40 && age<2;n++) {
      const speed=130+(n%7)*31;
      const dx=Math.cos(n*2.4)*speed*age;
      const dy=age*(age*260-180-(n%8)*28);
      ctx.save();
      ctx.translate(x+dx,157+dy);
      ctx.rotate(n+age*5);
      ctx.fillStyle=['#ffed71','#fff','#ff678a','#50f5ff'][n%4];
      ctx.fillRect(-4,-6,8,12);
      ctx.restore();
    }
  }
  requestAnimationFrame(frame);
}
async function loadLake() {
  retry.hidden=true;
  error.textContent='Loading the lake…';
  const results=await Promise.allSettled(artwork.map(async ([image,url])=>{
    if (!image.naturalWidth) image.src=url;
    await image.decode();
  }));
  if (results.some(result=>result.status==='rejected')) {
    error.textContent='Some artwork could not load. Check your connection and retry.';
    retry.hidden=false;
    return;
  }
  assetsReady=true;
  document.body.classList.add('loaded');
  error.textContent='';
  for (const button of lobby.querySelectorAll('button')) button.disabled=false;
  try {
    const saved=JSON.parse(sessionStorage.getItem(savedKey)||'null');
    if (saved?.room && saved?.token && (!invite || invite===saved.room)) {
      ({room,token}=saved);
      connect({type:'hello',room});
    }
  } catch {}
}
retry.onclick=loadLake;
loadLake();
requestAnimationFrame(frame);
