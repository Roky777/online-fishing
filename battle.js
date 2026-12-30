'use strict';

const canvas=document.querySelector('#view');
const ctx=canvas.getContext('2d');
const lake=document.querySelector('#lake');
const worldWidth=canvas.width;
const worldHeight=canvas.height;
const viewport={scale:1,left:0,top:0,right:worldWidth,bottom:worldHeight};
const lobby=document.querySelector('#lobby');
const message=document.querySelector('#message');
const score=document.querySelector('#scoreboard');
const guide=document.querySelector('#guide');
const tension=document.querySelector('#tension');
const tensionLabel=document.querySelector('#tension-label');
const tensionNeedle=tension.querySelector('.tension-needle');
const tensionWindow=tension.querySelector('.tension-window');
tensionWindow.style.left=`${100*pond.tug.open/pond.tug.end}%`;
tensionWindow.style.right=`${100*(1-pond.tug.close/pond.tug.end)}%`;
const castButton=document.querySelector('#cast');
const stormButton=document.querySelector('#storm');
const leaveButton=document.querySelector('#leave');
const soundButton=document.querySelector('#sound');
const fullscreenButton=document.querySelector('#fullscreen');
const screenStatus=document.querySelector('#screen-status');
const toolbar=document.querySelector('.toolbar');
const error=document.querySelector('#error');
const code=document.querySelector('#code');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const effects=createLakeEffects(ctx,reduced);
const feedbackSeen=new Map();
const sea=new Image();
const pilots=new Image();
const throws=new Image();
const reef=new Image();
const creatures=new Image();
const trimArtwork=['deck-card','deck-card-compact','score-blue','score-rose','button-gold','button-gold-wide',
  'button-blue','button-blue-small','button-teal','input-ivory'];
const artwork=[[sea,'isles.webp'],[pilots,'pilots-hd.webp'],[throws,'throw.webp'],[reef,'sunfish.webp'],[creatures,'creatures.webp'],
  ...trimArtwork.map(name=>[new Image(),`ui-art/${name}.webp`])];
// Far palm in each 384-pixel Spark Toss frame, in the same order as the atlas.
const grips=[[244,278],[221,284],[209,288],[220,291],[266,276],[283,249],[282,232],[272,259]];
const water=reduced?null:createWater();
const vibration=document.querySelector('#vibrate');
let boostedCast,cpuMatch;
let searchTimer;
let reelInput;
let drag,aimAngle=0;

function resizeLake() {
  const {width,height}=canvas.getBoundingClientRect();
  if (!width || !height) return;
  const scale=Math.min(width/worldWidth,height/worldHeight);
  const left=(worldWidth-width/scale)/2;
  const top=(worldHeight-height/scale)/2;
  const density=Math.min(window.devicePixelRatio||1,2,Math.sqrt(4500000/(width*height)));
  const pixelsWide=Math.max(1,Math.round(width*density));
  const pixelsHigh=Math.max(1,Math.round(height*density));
  if (canvas.width!==pixelsWide) canvas.width=pixelsWide;
  if (canvas.height!==pixelsHigh) canvas.height=pixelsHigh;
  if (drag && (scale!==viewport.scale || left!==viewport.left || top!==viewport.top)) {
    aimAngle=drag.angle;
    drag=null;
    drawUi();
  }
  Object.assign(viewport,{scale,left,top,right:worldWidth-left,bottom:worldHeight-top});
  const sx=pixelsWide*scale/width;
  const sy=pixelsHigh*scale/height;
  ctx.setTransform(sx,0,0,sy,-left*sx,-top*sy);
}

function worldPoint(clientX,clientY) {
  const bounds=canvas.getBoundingClientRect();
  return {
    x:viewport.left+(clientX-bounds.left)/viewport.scale,
    y:viewport.top+(clientY-bounds.top)/viewport.scale
  };
}

const enterFullscreen=lake.requestFullscreen||lake.webkitRequestFullscreen||lake.webkitRequestFullScreen;
const exitFullscreen=document.exitFullscreen||document.webkitExitFullscreen||document.webkitCancelFullScreen;
const fullscreenElement=()=>document.fullscreenElement||document.webkitFullscreenElement||document.webkitCurrentFullScreenElement;
let screenNoticeTimer;

function syncFullscreen() {
  const active=fullscreenElement()===lake;
  const label=active?'Exit fullscreen':'Enter fullscreen';
  fullscreenButton.hidden=!enterFullscreen || !exitFullscreen ||
    (document.fullscreenEnabled??document.webkitFullscreenEnabled)===false;
  fullscreenButton.classList.toggle('is-fullscreen',active);
  fullscreenButton.setAttribute('aria-label',label);
  fullscreenButton.title=label;
}

function fullscreenUnavailable() {
  clearTimeout(screenNoticeTimer);
  screenStatus.textContent='This browser could not switch to fullscreen.';
  screenStatus.hidden=false;
  screenNoticeTimer=setTimeout(()=>{ screenStatus.hidden=true; },3500);
}

fullscreenButton.onclick=async()=>{
  screenStatus.hidden=true;
  try {
    if (fullscreenElement()===lake) await exitFullscreen.call(document);
    else await enterFullscreen.call(lake);
  } catch { fullscreenUnavailable(); }
};
for (const event of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(event,syncFullscreen);
for (const event of ['fullscreenerror','webkitfullscreenerror']) document.addEventListener(event,fullscreenUnavailable);
syncFullscreen();

const layoutObserver=new ResizeObserver(()=>{
  lake.style.setProperty('--toolbar-width',`${toolbar.getBoundingClientRect().width}px`);
  resizeLake();
});
layoutObserver.observe(lake);
layoutObserver.observe(toolbar);
window.addEventListener('resize',resizeLake);
resizeLake();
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
let reelBeat=0,nextWash=0;
const displayedFish=new Map();
const lines=[null,null];
let pulling=null;
let lastCount=0;
let goAt=0;
let introAt=0;
let lastAim=-1;
let sentAngle=null;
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
waterGrade.addColorStop(.12,'#8c83b9');
waterGrade.addColorStop(.34,'#328fae');
waterGrade.addColorStop(.64,'#156887');
waterGrade.addColorStop(1,'#103951');
const waterLight=ctx.createRadialGradient(640,257,10,640,257,380);
waterLight.addColorStop(0,'#ffe6a774');
waterLight.addColorStop(.39,'#9df2df38');
waterLight.addColorStop(1,'#45dfd900');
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
  if (cpuMatch) {
    if (data.type==='strike') return pond.strike(cpuMatch,0,data.seq);
    if (data.type==='cast') return pond.cast(cpuMatch,0,data.seq,data.angle);
    if (data.type==='pull') return pond.pull(cpuMatch,0,data.seq);
    if (data.type==='reel') return pond.reel(cpuMatch,0,data.seq,data.at);
    if (data.type==='ready') startCpuMatch();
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
  lakeSound.tempo(1);
  stormButton.hidden=true;
  lastCount=goAt=0;
  drag=null;
  aimAngle=0;
  lobby.hidden=false;
  message.hidden=true;
  score.hidden=true;
  guide.hidden=tension.hidden=true;
  castButton.hidden=true;
  leaveButton.hidden=true;
  error.textContent=text;
  uiKey='';
}

function leave(text) {
  clearTimeout(searchTimer);
  quickMatch=false;
  reelInput=null;
  introAt=0;
  pulling=null;
  lines.fill(null);
  cpuMatch=null;
  leaveId++;
  clearTimeout(retryTimer);
  send({type:'leave'});
  socket?.close();
  socket=undefined;
  room=token=state=pending=intent=undefined;
  queued=connecting=false;
  displayedFish.clear();
  feedbackSeen.clear();
  effects.reset();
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
      clearTimeout(searchTimer);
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
    if (!token && intent.type==='quick') return startCpu();
    if (Date.now()>=deadline || (!token && (!onPages || queued))) {
      return leave('Connection lost. Tap Play to try again.');
    }
    connecting=true;
    drawUi();
    retryTimer=setTimeout(()=>connect({...intent,deadline}),token?1200:4500);
  };
}

function acceptState(data) {
      const points=data.players.map(player=>player.wins);
      const matchPoint=points.some(wins=>wins===pond.goal-1);
      lakeSound.tempo(matchPoint && data.phase==='play'?1.05:1);
      if (data.phase!==state?.phase || cpuMatch) {
        phaseAt=performance.now();
        if (data.phase==='countdown') {
          lastCount=0;
          goAt=0;
          if (data.round===0 && !reduced) introAt=phaseAt;
        }
        if (data.phase==='play' && lastCount && data.single) {
          goAt=phaseAt;
          effects.accelerate(goAt/1000,.94);
          lakeSound.play('go');
          pulse([28,35,60]);
          lastCount=0;
        }
        if (data.winner===seat && ['round','finished'].includes(data.phase) && !data.forfeit) {
          lakeSound.play(data.phase==='finished'?'finish':'round');
          pulse([35,50,35,60,90]);
        }
      }
      if (data.round!==state?.round || data.phase==='countdown'&&(cpuMatch || state?.phase!=='countdown')) {
        lines.fill(null);
        pulling=null;
        reelInput=null;
        drag=null;
        aimAngle=0;
        sentAngle=null;
        displayedFish.clear();
        feedbackSeen.clear();
        effects.reset();
        reelBeat=0;
        nextWash=0;
      }
      state=data;
      if (state.players[seat]?.cast?.seq!==reelInput) reelInput=null;
      if (state.players[seat]?.cast?.seq!==pulling || !state.players[seat]?.cast?.down) pulling=null;
      if (state.players[seat]?.cast?.seq!==boostedCast) boostedCast=null;
      if (state.players[seat]?.cast?.seq===pending?.seq) pending=null;
      receivedAt=performance.now();
}

function startCpuMatch() {
  lakeSound.wake();
  seat=0;
  room='cpuMatch';
  cpuMatch={arena:true,manualAim:true,duel:true,chain:true,single:true,tug:true,powers:true,castDelay:pond.castDelay,round:0,
    phase:cpuMatch?.phase,offset:cpuMatch?.offset??Math.floor(Math.random()*8),
    players:[0,1].map(()=>({socket:true,online:true,wins:0})),
    last:performance.now(),carry:0,nextCast:1,aimError:0};
  pond.startRound(cpuMatch);
  acceptState(cpuMatch);
  drawUi();
}
function startCpu() {
  if (room || (!queued && !connecting)) return;
  leave();
  quickMatch=true;
  startCpuMatch();
}

function advanceCpuMatch(now) {
  const game=cpuMatch;
  game.carry+=Math.min(.1,(now-game.last)/1000);
  game.last=now;
  while (game.carry>=1/60) {
    const rival=game.players[1];
    const playerCast=game.players[0].cast;
    if (playerCast?.fish && game.counterTarget!==playerCast.seq) {
      game.counterTarget=playerCast.seq;
      game.counterAt=Math.random()<.38 ? game.t+.55+Math.random()*.45 : Infinity;
    }
    if (playerCast?.fish && game.t>=game.counterAt && !rival.spent && !rival.cast) {
      pond.strike(game,1,playerCast.seq);
    }
    if (game.storm?.seat===0 && !game.storm.result && rival.cast?.down &&
        game.t-game.storm.at>.46 && rival.cast.length>pond.rest) {
      pond.pull(game,1,rival.cast.seq);
    }
    if (rival.cast?.fish && game.t-rival.cast.bite>game.reaction) {
      pond.reel(game,1,rival.cast.seq);
    }
    if (game.phase==='play' && !rival.cast && game.t>=game.nextCast) {
      const target=game.fish[0];
      if (target) {
        const travel=pond.castDelay+(target.y-pond.tipY)/pond.dropSpeed;
        const dx=target.x+target.speed*target.direction*travel-pond.tips[1]+game.aimError;
        const angle=pond.aim(dx,target.y-pond.tipY);
        const blocked=game.hazards.some(animal=>{
          if (animal.y>target.y+32) return false;
          const seconds=pond.castDelay+(animal.y-pond.tipY)/pond.dropSpeed;
          const x=animal.x+seconds*animal.speed*animal.direction;
          return Math.abs(pond.tips[1]+Math.tan(angle)*(animal.y-pond.tipY)-x)<58;
        });
        if (blocked) {
          game.aimTarget=undefined;
          game.nextCast=game.t+.45;
        } else if (game.aimTarget===undefined) {
          game.aimTarget=angle;
          game.nextCast=game.t+.32+Math.random()*.35;
        } else {
          game.reaction=Math.random()<.48 ? .48+Math.random()*.48 : Infinity;
          pond.cast(game,1,game.t,angle*.72+game.aimTarget*.28);
          game.aimTarget=undefined;
          game.aimError=(Math.random()-.5)*290;
        }
      }
      if (rival.cast || !target) game.nextCast=game.t+1.25+Math.random()*.8;
    }
    const phase=game.phase;
    pond.update(game,1/60);
    if (phase!==game.phase) {
      game.aimTarget=undefined;
      game.aimError=(Math.random()-.5)*290;
      game.nextCast=game.t+1.15+Math.random()*.65;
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
  if (request.type==='quick') searchTimer=setTimeout(startCpu,6000);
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

stormButton.onclick=()=>{
  const rival=state?.players[1-seat]?.cast;
  if (rival && !stormButton.disabled && send({type:'strike',seq:rival.seq})) {
    pulse(17);
    stormButton.disabled=true;
  }
};

function drawUi() {
  lobby.hidden=!!(room||connecting||queued);
  leaveButton.hidden=!lobby.hidden;
  const pause=!!state?.players.some(p=>!p.online);
  const preparing=state?.single && state.phase==='countdown';
  castButton.hidden=(!preparing && state?.phase!=='play')||pause||connecting;
  const player=state?.players[seat];
  const rival=state?.players[1-seat]?.cast;
  const stunned=player?.stunned>state?.t;
  const warning=state?.storm && !state.storm.result && state.storm.seat!==seat;
  const wasHidden=stormButton.hidden;
  stormButton.hidden=castButton.hidden || !state?.powers || preparing || !!player?.cast?.fish || stunned ||
    player?.spent || !rival || !!rival.lockedUntil || rival.boost || (!rival.down && !rival.fish) || warning;
  if (!stormButton.hidden) {
    if (wasHidden) lakeSound.play('ready',1,seat);
    const move=rival.fish?'Tornado · Free fish':'Gust · Stop hook';
    if (stormButton.textContent!==move) stormButton.textContent=move;
    stormButton.disabled=false;
  }
  const boost=!!canBoost(player);
  const tug=state?.phase==='play' && state?.tug && player?.cast?.fish && !player.cast.yank &&
    player.cast.seq!==reelInput && visualTime()-player.cast.bite<pond.tug.end;
  const pull=state?.chain && player?.cast?.down && player.cast.length>pond.rest && pulling!==player.cast.seq;
  castButton.disabled=!!(stunned||pending||player?.cast&&!boost&&!pull&&!tug);
  castButton.classList.toggle('reel',!!pull);
  castButton.classList.toggle('boost',boost);
  castButton.classList.toggle('tug',!!tug);
  if (castButton.hidden || castButton.disabled || boost) drag=null;
  castButton.classList.toggle('aiming',!!drag);
  let action=state?.manualAim?'Hold to aim':'Cast';
  if (drag) action='Release to cast';
  if (preparing) action=drag?'Aiming':'Hold to aim';
  if (player?.cast) action=player.cast.lockedUntil>state.t?(state.collision?.type==='knot'?'Tangled':'Bump!'):pull?'Pull back':'Reeling';
  if (boost) action='Reel!';
  if (tug) action='Reel!';
  if (stunned) {
    action='Stunned';
    castButton.style.setProperty('--recovery',Math.max(0,(player.stunned-state.t)/.9)*100+'%');
  }
  castButton.classList.toggle('stunned',!!stunned);
  if (castButton.textContent!==action) castButton.textContent=action;
  guide.hidden=!stormButton.hidden || !state?.single || pause || connecting || !['play','countdown'].includes(state.phase) || !!player?.cast;
  const instruction=stunned?'Hook recovering…':preparing?'Aim now. Cast on GO.':drag?'Slide to aim · Lift to cast':'Hold, aim at the crown, release';
  if (guide.textContent!==instruction) guide.textContent=instruction;
  if (!tug) tension.hidden=true;
  score.hidden=!state?.word;
  const key=JSON.stringify([room,connecting,queued,state?.phase,state?.round,state?.word,state?.winner,state?.forfeit,
    state?.phase==='countdown'?Math.ceil(state.left):0,
    state?.players.map(p=>[p.ready,p.online,p.index,p.wins,p.points,p.letters])]);
  if (uiKey===key) return;
  uiKey=key;
  if (!score.hidden) {
    score.innerHTML=state.players.map((p,i)=>{
      if (state.single) {
        const name=i===seat?'You':cpuMatch?'CPU':initials[i];
        const marks=Array.from({length:pond.goal},(_,j)=>'<i aria-hidden="true" class="'+(j<p.wins?'won':'')+'"></i>').join('');
        return '<div class="score '+(i?'rose':'blue')+'"><span class="name">'+name+' · '+p.wins+' / '+pond.goal+'</span><div class="marks">'+marks+'</div></div>';
      }
      const letters=[...state.word].map((l,j)=>{
        const caught=p.letters?.[j]??j<p.index;
        return '<b class="'+(caught?'caught':state.duel||j===p.index?'pending':'')+'">'+l.toUpperCase()+'</b>';
      }).join('');
      const combo=Number.isFinite(p.points)?' · '+p.points+' pts':p.streak>1?' · '+p.streak+' in a row':'';
      return '<div class="score '+(i?'rose':'blue')+'"><span class="name">'+(i===seat?'You':cpuMatch?'CPU':initials[i])+' · '+p.wins+' wins'+combo+'</span><div class="letters">'+letters+'</div></div>';
    }).join('<span class="round">Round '+(state.round+1)+'</span>');
  }
  const playing=state?.phase==='play' || state?.single && ['round','countdown'].includes(state.phase);
  message.hidden=(!connecting&&!queued&&!room)||playing&&!pause&&!connecting;
  message.classList.toggle('result',!connecting && ['round','finished'].includes(state?.phase));
  message.classList.toggle('searching',connecting||queued||pause&&!state?.forfeit);
  message.classList.toggle('duel',state?.phase==='countdown'&&!state.single);
  if (connecting) return panel(token?'Reconnecting…':'Connecting…',token?'Your seat is held for 30 seconds.':'The lake may take a minute to wake up.');
  if (queued || connecting && intent?.type==='quick' && !token) return panel('Finding an opponent…','A CPU rival will join if nobody is available.', 'leave','Cancel');
  if (!state) return;
  if (pause && !state.forfeit) return panel('Opponent reconnecting','The fish will wait. Their seat is held for up to 30 seconds.');
  if (state.phase==='lobby') {
    const ready=state.players[seat]?.ready;
    if (state.players.length===2) return panel(ready?'You’re ready!':'Both boats are here!',ready?'Waiting for your opponent.':'Race for the crowned fish. First to 3 points wins.',ready?null:'ready','Ready');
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
  if (state.phase==='countdown' && !state.single) panel(String(Math.max(1,Math.ceil(state.left))),
    state.single?'Catch the letter! Hit anything else and your rival scores.':
    state.chain?'Hold to aim. Lift to cast. Tap again to pull early!':
    state.duel?'Hold Reel, let go on red!':
    state.manualAim?'Hold to aim. Lift to cast. Tap Reel on a bite!':
    state.arena?'Tap Reel on a bite for a speed boost!':'Get ready to cast!');
  if (state.phase==='round' && !state.single) panel(state.winner===seat?'You got it!':(cpuMatch?'CPU':initials[state.winner])+' got it!',state.players[seat].wins+' – '+state.players[1-seat].wins);
  if (state.phase==='finished') {
    const youWon=state.winner===seat;
    const ready=state.players[seat]?.ready;
    panel(state.winner===null?'Room closed':youWon?'Victory!':'Rival wins',
      state.forfeit?'Your opponent left the lake.':ready?'Waiting for your opponent.':state.foul?'The last point came from a wrong catch.':'',
      state.forfeit?(quickMatch?null:'leave'):ready?null:'ready',state.forfeit?'Back to lobby':'Rematch');
    if (!state.forfeit) {
      const tally=document.createElement('strong');
      tally.className='final-tally';
      tally.textContent=state.players[seat].wins+' – '+state.players[1-seat].wins;
      tally.setAttribute('aria-label','You '+state.players[seat].wins+', rival '+state.players[1-seat].wins);
      message.querySelector('h2').after(tally);
    }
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
  if (castButton.hidden || castButton.disabled || state?.phase!=='play') return;
  lakeSound.wake();
  const player=state.players[seat];
  if (state.tug && player?.cast?.fish && !player.cast.yank) {
    if (send({type:'reel',seq:player.cast.seq,at:visualTime()})) {
      reelInput=player.cast.seq;
      drawUi();
    }
    return;
  }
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
      lakeSound.play('boost',1,seat);
    }
    return;
  }
  const t=visualTime();
  const seq=++sequence;
  const angle=state.manualAim?aimAngle:legacySwing(t,seat);
  if (send({type:'cast',seq,angle})) {
    pending={seq,at:t,angle,sent:performance.now()};
    lakeSound.play('cast',1,seat);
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
  const dx=(event.clientX-drag.x)/viewport.scale;
  if (!drag.moved && Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<8) return;
  drag.moved=true;
  if (drag.button) {
    aimAngle=Math.max(-pond.maxAngle,Math.min(pond.maxAngle,drag.angle+dx/330));
  } else {
    const {x,y}=worldPoint(event.clientX,event.clientY);
    aimAngle=pond.aim(x-pond.tips[seat],Math.max(65,y-pond.tipY));
  }
}

function startAim(event) {
  if (drag || event.button!==0 || castButton.hidden || castButton.disabled) return;
  event.preventDefault();
  if (!state.manualAim || state.players[seat].cast) return tryCast();
  lakeSound.wake();
  const button=event.currentTarget===castButton;
  lakeSound.play('aim',1,seat);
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
  if (cpuMatch) return cpuMatch.t+cpuMatch.carry*pond.pace(cpuMatch);
  const offset=state?.phase==='play' && !connecting && state.players.every(p=>p.online)?
    Math.min(.1,(performance.now()-receivedAt)/1000):0;
  return (state?.t||0)+offset*pond.pace(state);
}

function ellipse(x,y,rx,ry,color) {
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.ellipse(x,y,Math.max(0,rx),Math.max(0,ry),0,0,Math.PI*2);
  ctx.fill();
}

function paintSea(t) {
  ctx.save();
  // Extend scenery to the window edges while keeping a uniform scale for anything players can hit.
  const spread=(viewport.right-viewport.left)/worldWidth;
  ctx.translate(viewport.left,0);
  ctx.scale(spread,1);
  ctx.fillStyle=sky;
  ctx.fillRect(0,viewport.top,worldWidth,250-viewport.top);
  ctx.fillStyle=sunset;
  ctx.fillRect(420,0,440,250);
  ellipse(640,199,70/spread,70,'#fff3b3');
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
  ctx.fillRect(0,250,worldWidth,viewport.bottom-250);
  ctx.fillStyle=waterLight;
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
  paintReeds(wave,viewport.bottom-worldHeight);
  if (reduced) {
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.globalAlpha=.52;
  ctx.translate(0,248);
  ctx.scale(1,(viewport.bottom-248)/(worldHeight-248));
  ctx.translate(0,-248);
  water?.(ctx,t,state?.storm,visualTime());
  ctx.restore();
  for(let layer=0;layer<4;layer++) {
    ctx.beginPath();
    const base=262+layer*13;
    ctx.moveTo(0,base);
    for(let x=0;x<=1280;x+=16) {
      const y=base+Math.sin(x*.021+t*(1.8+layer*.2))*4+Math.sin(x*.035-t*2.8)*2;
      ctx.lineTo(x,y);
    }
    ctx.strokeStyle=['#fff3ce94','#ffc2ac66','#acc7f05c','#a0edf347'][layer];
    ctx.lineWidth=2.4-layer*.44;
    ctx.stroke();
  }
  ctx.save();
  ctx.lineCap='round';
  for(let i=0;i<14;i++) {
    const x=(i*199+t*(9+i%3))%1300;
    const y=335+i*61%320;
    const shimmer=.09+.08*Math.sin(t*2.2+i);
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
  ctx.restore();
}

function paintReeds(time,offset) {
  for (const [x,y,side,size] of [[8,714,1,1],[91,751,1,.77],[1240,732,-1,.93],[1172,758,-1,.63]]) {
    ctx.save();
    ctx.translate(x,y+offset);
    ctx.scale(side*size,size);
    for(let i=0;i<6;i++) {
      const root=i*10;
      const sway=Math.sin(time*1.3+i*.85)*7;
      const height=[71,117,85,152,112,68][i];
      const tip=root+22+i*5+sway;
      const blade=ctx.createLinearGradient(root,0,tip,-height);
      blade.addColorStop(0,'#10405b');
      blade.addColorStop(1,i%2?'#328d95':'#217385');
      ctx.fillStyle=blade;
      ctx.beginPath();
      ctx.moveTo(root-5,4);
      ctx.bezierCurveTo(root-3,-height*.45,tip-20,-height*.78,tip,-height);
      ctx.bezierCurveTo(tip+10,-height*.8,root+14,-height*.28,root+5,4);
      ctx.fill();
    }
    ctx.restore();
  }
}

function shipGradient(paint,top,bottom,colors) {
  const gradient=paint.createLinearGradient(0,top,0,bottom);
  colors.forEach((color,i)=>gradient.addColorStop(i/(colors.length-1),color));
  return gradient;
}

function fillShipPath(paint,path,color) {
  paint.fillStyle=color;
  paint.fill(new Path2D(path));
}

function getHull(index) {
  if (hulls[index]) return hulls[index];
  const sprite=document.createElement('canvas');
  sprite.width=640;
  sprite.height=144;
  const paint=sprite.getContext('2d');
  paint.setTransform(2,0,0,2,320,96);
  const trim=index?'#cb526f':'#2470a4';
  fillShipPath(paint,'M-155 -27 Q-102 -12 25 -18 Q111 -21 159 -48 L144 -7 Q129 25 83 25 L-111 25 Q-137 24 -145 4Z',
    shipGradient(paint,-49,26,['#fff9e7','#e4e9ed','#a9bdd1','#607795']));
  fillShipPath(paint,'M-145 -1 Q-93 9 45 4 Q113 1 146 -12 L141 1 Q119 26 83 28 L-111 28 Q-137 26 -145 -1Z',
    shipGradient(paint,-12,28,['#425c79','#18385a','#102644']));
  fillShipPath(paint,'M-154 -26 Q-99 -13 25 -18 Q110 -22 159 -47 L156 -39 Q109 -16 26 -11 Q-97 -5 -152 -20Z','#fdf9e8');
  fillShipPath(paint,'M-151 -20 Q-96 -5 26 -12 Q112 -17 156 -39 L152 -31 Q102 -11 26 -5 Q-93 1 -149 -14Z',trim);
  fillShipPath(paint,'M-143 4 Q-66 17 45 10 Q110 6 141 -2 Q120 10 45 16 Q-61 22 -140 10Z','#ffdd9766');
  for(const x of [14,48,82]) {
    paint.fillStyle='#f3e3c8';
    paint.beginPath();
    paint.ellipse(x,-1-(x-14)*.045,6.4,5.7,0,0,Math.PI*2);
    paint.fill();
    paint.fillStyle=trim;
    paint.beginPath();
    paint.ellipse(x,-1-(x-14)*.045,3.7,3.2,0,0,Math.PI*2);
    paint.fill();
  }
  hulls[index]=sprite;
  return sprite;
}

function paintShipParts(index,t,impact) {
  const tint=index?'#ca4e73':'#327db1';
  const wave=reduced?0:Math.sin(t*3.4);
  fillShipPath(ctx,'M-153 -25 Q-88 -17 19 -21 Q102 -25 154 -45 L145 -28 Q95 -8 2 -7 L-142 -12Z','#647e8f');
  fillShipPath(ctx,'M-145 -25 Q-96 -15 23 -20 Q96 -25 149 -40 L143 -33 Q91 -17 20 -14 L-140 -19Z','#afc2c8');
  // Stern wheelhouse, with window panes and a separate canopy.
  fillShipPath(ctx,'M-143 -23 L-138 -72 Q-137 -82 -126 -82 L-78 -82 Q-73 -81 -70 -73 L-61 -20Z',
    shipGradient(ctx,-84,-20,['#fff7e7','#e5e7e7','#aabbcc']));
  fillShipPath(ctx,'M-132 -72 L-108 -72 L-108 -49 L-134 -49Z M-103 -72 L-80 -72 L-75 -49 L-103 -49Z',
    shipGradient(ctx,-72,-49,['#315879','#6c9fac','#acd1d2']));
  fillShipPath(ctx,'M-130 -69 L-125 -69 L-130 -53 L-133 -53Z M-98 -69 L-93 -69 L-98 -53 L-103 -53Z','#daf1e6a0');
  fillShipPath(ctx,'M-144 -80 Q-138 -89 -125 -88 L-81 -88 Q-69 -87 -65 -80 L-65 -76 L-144 -76Z',tint);
  fillShipPath(ctx,'M-145 -79 L-64 -79 L-64 -75 L-145 -75Z','#fff4d9');
  fillShipPath(ctx,'M-127 -26 L-127 -43 L-116 -43 L-116 -24Z','#91aabc');
  ellipse(-119,-37,2,2,'#ffe3a6');
  // Mast and slung rigging use solid mounts and move with the ship.
  ctx.lineCap='round';
  ctx.strokeStyle='#526c85';
  ctx.lineWidth=5;
  ctx.beginPath();
  ctx.moveTo(-82,-87);
  ctx.lineTo(-87,-140);
  ctx.moveTo(-85,-105);
  ctx.lineTo(-139,-121);
  ctx.stroke();
  ctx.strokeStyle='#c6d3d6';
  ctx.lineWidth=1.6;
  ctx.beginPath();
  ctx.moveTo(-87,-138);
  ctx.lineTo(-139,-121);
  ctx.lineTo(-139,-92+wave*2);
  ctx.stroke();
  ellipse(-139,-91+wave*2,3.3,4.3,'#5c7484');
  ellipse(-87,-141,4.5,3.1,'#ffe49b');
  fillShipPath(ctx,'M-88 -138 Q-100 '+(-137+wave*3)+' -119 -140 Q-108 -129 -89 -126Z',tint);
  // Low rail and life ring leave the center casting deck open.
  ctx.strokeStyle='#e1e7e5';
  ctx.lineWidth=3.5;
  ctx.beginPath();
  ctx.moveTo(53,-31);
  ctx.lineTo(53,-48);
  ctx.quadraticCurveTo(84,-48,125,-60);
  ctx.lineTo(125,-38);
  ctx.moveTo(87,-53);
  ctx.lineTo(87,-36);
  ctx.stroke();
  ellipse(99,-44,10,10,'#ec7451');
  ellipse(99,-44,5.6,5.6,'#7591a5');
  ellipse(99,-52,4,2.5,'#fff5d4');
  ellipse(99,-36,4,2.5,'#fff5d4');
  if (impact>0 && !reduced) ellipse(146,-36,5+impact*4,3,'#fff0a5');
}

function paintWake(ship,x,bob,t,tug,impact,index) {
  const side=index?-1:1;
  const base=292+bob;
  ctx.save();
  ctx.translate(x,base);
  ctx.scale(side,1);
  ctx.globalAlpha=.24;
  // Break the reflection into rippling strips, with larger offsets farther down.
  for (let row=0;row<14;row++) {
    const offset=Math.sin(t*3+row*.82)*(.8+row*.73);
    ctx.globalAlpha=.34*(1-row/14);
    const width=320+row*1.4;
    ctx.drawImage(ship,0,134-row*9,640,8,-width/2+offset,row*3.5,width,4);
  }
  ctx.globalAlpha=1;
  for (let i=0;i<16;i++) {
    const age=(t*1.25+i*.31)%1;
    const px=-151-age*74;
    const py=12+Math.sin(t*4+i*2)*6+age*22;
    const size=(1-age)*(2+i%3);
    ellipse(px,py,size,size,'#e4ffff99');
  }
  for (let i=0;i<4;i++) {
    const strength=.32+.14*Math.sin(t*3+i);
    ctx.strokeStyle='rgba(239,255,255,'+strength+')';
    ctx.lineWidth=2.8-i*.4;
    const size=86+i*29+Math.abs(tug)*18+impact*22;
    ctx.beginPath();
    ctx.ellipse(0,i*5,size,4+i*2,0,Math.PI*.04,Math.PI*.94);
    ctx.stroke();
  }
  ctx.restore();
}

function paintWaterline(x,bob,t,side) {
  ctx.save();
  ctx.translate(x,291+bob);
  ctx.scale(side,1);
  const phase=reduced?0:t;
  const edge=offset=>offset+Math.sin(phase*3+offset*.05)*2;
  ctx.beginPath();
  ctx.moveTo(-178,6);
  for (let offset=-178;offset<=128;offset+=9) {
    ctx.lineTo(offset,Math.sin(edge(offset)*.04+phase*2.2)*3.4);
  }
  ctx.lineTo(128,8);
  ctx.lineTo(-178,8);
  ctx.fillStyle='#537aaf82';
  ctx.fill();
  ctx.strokeStyle='#d2f7ffe0';
  ctx.lineWidth=2;
  ctx.beginPath();
  for(let offset=-170;offset<119;offset+=9) {
    const y=Math.sin(edge(offset)*.04+phase*2.2)*3.4;
    if (offset===-170) ctx.moveTo(offset,y);
    else ctx.lineTo(offset,y);
  }
  ctx.stroke();
  for(let i=0;i<8;i++) {
    const pos=(phase*.7+i*.32)%1;
    ellipse(-148-pos*51,6+pos*8,8*(1-pos),2,'#e1ffffba');
  }
  ctx.restore();
}

function feedbackOnce(cue,id,at,clock,run) {
  const age=clock-at;
  if (age<0 || feedbackSeen.get(cue)===id) return;
  feedbackSeen.set(cue,id);
  if (age<.26) run(performance.now()/1000);
}

function scoreMarker(index,wins) {
  const marker=score.querySelectorAll('.score')[index]?.querySelectorAll('.won')[wins-1];
  if (!marker) return null;
  const bounds=marker.getBoundingClientRect();
  return worldPoint(bounds.left+bounds.width/2,bounds.top+bounds.height/2);
}

function pulseScore(index,wins) {
  if (reduced) return;
  const card=score.querySelectorAll('.score')[index];
  const pip=card?.querySelectorAll('.won')[wins-1];
  const glow=index?'#ff98bcaa':'#82f1ffab';
  card?.animate([
    {filter:'drop-shadow(0 3px 3px #231d4466)'},
    {filter:`drop-shadow(0 3px 3px #231d4466) drop-shadow(0 0 9px ${glow})`,offset:.28},
    {filter:'drop-shadow(0 3px 3px #231d4466)'}
  ],{duration:540,easing:'ease-out'});
  pip?.animate([{transform:'scale(.85)'},{transform:'scale(1.35)'},{transform:'scale(1)'}],
    {duration:340,easing:'ease-out'});
}

function syncFeedback(clock) {
  if (!state || connecting || document.hidden || state.players.some(p=>!p.online)) return;
  if (state.phase==='play' && clock>=nextWash) {
    lakeSound.play('wash');
    nextWash=clock+3+Math.random()*3;
  }
  const storm=state.storm;
  if (storm) {
    feedbackOnce('storm',storm.at,storm.at,clock,()=>{
      lakeSound.play('windup',1,storm.seat);
      pulse(storm.seat===seat?20:[15,40,22]);
    });
    if (storm.result) feedbackOnce('impact',storm.at,storm.impact,clock,at=>{
      const blocked=storm.result==='blocked';
      lakeSound.play(blocked?'block':'storm',1,1-storm.seat);
      effects.kick(1-storm.seat,at,blocked ? .6 : 2.4);
      effects.emit(blocked?'score':'splash',storm.x,storm.y,at);
      effects.accelerate(at,1);
      pulse(blocked?25:[40,35,55,40,30]);
    });
  }
  const foul=state.foul;
  if (foul) feedbackOnce('foul',foul.at,foul.at,clock,at=>{
    effects.emit('foul',foul.x,foul.y,at);
    if (foul.seat!==null) effects.kick(foul.seat,at,1.3);
    if (foul.seat!==null) pulseScore(1-foul.seat,state.players[1-foul.seat].wins);
    lakeSound.play('foul');
    pulse(foul.seat===seat?[55,36,42]:18);
  });
  const collision=state.collision;
  if (collision) feedbackOnce('collision',collision.at,collision.at,clock,at=>{
    const knot=collision.type==='knot';
    effects.emit(knot?'knot':'bump',collision.x,collision.y,at);
    for(let index=0;index<2;index++) effects.kick(index,at,knot?1.1:1.9);
    lakeSound.play(knot?'tangle':'clash');
    pulse(knot?[19,34,16,26,24]:[38,38,20]);
  });
  for(const [index,player] of state.players.entries()) {
    const cast=player.cast;
    const shot=cast||(index===seat?pending:null);
    const volume=index===seat?1:.55;
    if (shot) {
      if (index!==seat) feedbackOnce('cast'+index,shot.seq,shot.at,clock,()=>lakeSound.play('cast',.83,index));
      const when=shot.at+(state.castDelay||0)+.035;
      feedbackOnce('splash'+index,shot.seq,when,clock,at=>{
        const y=282;
        const x=pond.tips[index]+Math.tan(shot.angle)*(y-pond.tipY);
        effects.emit('splash',x,y,at);
        effects.kick(index,at,.54);
        lakeSound.play('splash',volume*.96,index);
        if(index===seat) pulse(15);
      });
    }
    if (cast?.bite!==undefined) feedbackOnce('bite'+index,cast.bite,cast.bite,clock,at=>{
      const point=pond.hook(index,cast.angle,cast.biteLength??cast.length);
      effects.emit('bite',point.x,point.y,at);
      effects.kick(index,at,.83);
      lakeSound.play('bite',volume,index);
      if(index===seat) pulse([20,26,18]);
    });
    if (cast?.yank) feedbackOnce('reel'+index,cast.seq,cast.yank.at,clock,at=>{
      const point=pond.hook(index,cast.angle,cast.length);
      effects.emit(cast.yank.good?'bite':'splash',point.x,point.y,at);
      if (cast.yank.good) effects.accelerate(at,1);
      effects.kick(index,at,cast.yank.good?1.35:.5);
      lakeSound.play(cast.yank.good?'tight':'slip',volume,index);
      if (index===seat) pulse(cast.yank.good?[23,26,44]:[27,42,14]);
    });
    if (index===seat && cast && !cast.down && state.phase==='play' &&
        clock>=reelBeat && !(cast.lockedUntil>clock)) {
      reelBeat=clock+(cast.fish&&state.tug ? .063*pond.reelSpeed/pond.reelRate(cast,clock) : .087);
      lakeSound.play('reel',cast.fish||cast.catch?.length?1:.59,index);
    }
    const event=player.event;
    if (event) feedbackOnce('land'+index,event.at,event.at,clock,at=>{
      const size=event.catch?.length||1;
      lakeSound.play(event.correct?'catch':'escape',index===seat?size:.8,index);
      if(index===seat) pulse(event.correct?[20,38,45]:65);
      if (!event.correct || !state.single) return;
      const x=boats[index]+(index?-1:1)*52;
      effects.accelerate(at,1);
      effects.emit('score',x,240,at+.34);
      effects.kick(index,at+.34,1.2);
      const marker=scoreMarker(index,player.wins);
      pulseScore(index,player.wins);
      if (marker) effects.score(event.letter,x,229,marker,at);
    });
  }
}

function paintTension(clock) {
  const cast=state?.players[seat]?.cast;
  const active=state?.tug && state.phase==='play' && !connecting && state.players.every(p=>p.online) && cast?.fish;
  const age=active?clock-cast.bite:0;
  const hint=cast?.yank && clock-cast.yank.at<.5;
  const pending=active && reelInput===cast.seq && !cast.yank;
  tension.hidden=!active || !hint && age>=pond.tug.end;
  if (tension.hidden) return;
  const sweet=age>=pond.tug.open && age<=pond.tug.close;
  if (sweet&&!hint&&!pending) feedbackOnce('reelWindow',cast.seq,cast.bite+pond.tug.open,clock,()=>{
    lakeSound.play('reelWindow',1,seat);
    pulse(14);
  });
  tension.classList.toggle('sweet',sweet&&!hint&&!pending);
  tension.classList.toggle('secured',hint&&cast.yank.good);
  tension.classList.toggle('slipping',hint&&!cast.yank.good);
  castButton.classList.toggle('sweet',sweet&&!hint&&!pending);
  tensionNeedle.style.transform=`translateX(${Math.max(0,Math.min(1,age/pond.tug.end))*100}%)`;
  const warning=state.storm && !state.storm.result && state.storm.seat!==seat;
  const label=hint?cast.yank.good?'Clean reel!':'Line slipped':pending?'Pulling…':sweet?'Reel now!':warning?'Tornado! Reel on gold':'Reel when the marker hits gold';
  if (tensionLabel.textContent!==label) tensionLabel.textContent=label;
}

function fishSprite(fish,x,y,t,size=.73,label=true) {
  ctx.save();
  ctx.translate(x,y);
  const face=fish.direction||1;
  const kind=Math.min(2,fish.kind);
  const cycle=t*(5.8+(fish.speed||130)*.013)+fish.id*1.6;
  // A quick kick and a slower glide keep the body from vibrating with the tail.
  const beat=reduced?0:Math.sin(cycle+(fish.alert||0)*Math.sin(t*15));
  const glide=reduced?0:Math.cos(cycle)*.035;
  ctx.scale(face*size,size);
  ctx.scale(1+glide,1-glide*.8);
  if (reef.naturalWidth) {
    const sx=kind*384;
    const hero=kind===0 && label;
    ctx.save();
    ctx.translate(-34-kind*5,13);
    ctx.rotate(beat*.33);
    ctx.scale(1-.16*Math.abs(beat),1);
    ctx.drawImage(reef,sx,482,384,286,-47+kind*3,-25,59,53);
    ctx.restore();
    // The artwork crosses the nominal first row. Include the complete belly and shadow.
    ctx.drawImage(reef,sx,82,384,340,-55,-49,110,97);
    ctx.save();
    ctx.translate(14,23);
    ctx.rotate(beat*.28-.12);
    ctx.drawImage(reef,sx+102-kind*21,888,211,179,-26,-5,29,26);
    ctx.restore();
    if (!reduced && (t+fish.id*.67)%3.2<.095) {
      const eyes=[[265,333],[237,311],[220,293]][kind];
      eyes.forEach((sourceX,i)=>{
        const ex=-55+sourceX*110/384;
        const ey=i===0?-.8:-2.5;
        ellipse(ex,ey,4.9,4.9,['#ff6905','#17a9f9','#5ee1a2'][kind]);
        ellipse(ex,ey,3.3,1,'#243447');
      });
    }
    if (hero && !reduced) {
      const sparkle=Math.max(0,Math.sin(t*2.7))**6;
      ellipse(13,-42,2*sparkle,8*sparkle,'#fff9ae');
      ellipse(13,-42,8*sparkle,2*sparkle,'#fff9ae');
      if (fish.alert>.32) {
        ctx.strokeStyle='#fff4c0';
        ctx.lineWidth=2.4;
        ctx.lineCap='round';
        ctx.beginPath();
        ctx.moveTo(44,-27);
        ctx.lineTo(48,-35);
        ctx.moveTo(50,-24);
        ctx.lineTo(57,-28);
        ctx.stroke();
      }
    }
  } else ellipse(0,0,56,34,'#ffc85c');
  if (label) {
    ctx.scale(face,1);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.font='bold 40px Trebuchet MS, sans-serif';
    ctx.fillStyle='#193658';
    ctx.fillText(fish.letter.toUpperCase(),-face*11,8);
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
  const speed=down?pond.dropSpeed:-(state?.tug&&cast?pond.reelRate(cast,clock):pond.reelSpeed);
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
  const predicted=previous.length+speed*dt*pond.pace(state);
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
  const ready=state?.single && state.phase==='countdown';
  const holding=ready || index===seat && drag && !cast && !local;
  const windup=ready?Math.min(1,(3-state.left)*2.4):holding?Math.min(1,(performance.now()-drag.start)/170):0;
  const storm=state?.storm;
  const launching=storm?.seat===index && !storm.result && !cast && !reduced;
  const action=ready || !reduced && (launching || holding || (cast||local) && elapsed<.44);
  const pose=launching?Math.min(7,Math.floor((clock-storm.at)*22)):ready?6:holding?Math.min(2,Math.floor(windup*3)):elapsed<.045?3:elapsed<.09?4:elapsed<.15?5:elapsed<.26?6:7;
  const flick=action?(holding?-windup:Math.sin(Math.min(1,elapsed/.38)*Math.PI)):0;
  const pull=holding?windup:action?Math.max(0,1-elapsed/.11):0;
  const beat=ready&&!reduced?Math.sin(Math.PI*(Math.ceil(state.left)-state.left))*windup:0;
  const settle=!reduced && !drag && !cast && !local && goAt?Math.max(0,1-(performance.now()-goAt)/230):0;
  const lift=launching?Math.sin(Math.PI*Math.min(1,(clock-storm.at)/.48)):0;
  const rodX=ready?104-beat*7:118+flick*26-pull*30-14*settle-lift*32;
  const rodY=ready?-100-windup*24-beat*12:pond.tipY-270-48*Math.max(0,flick)-46*pull-89*settle-lift*86;
  const impactAge=state?.collision?clock-state.collision.at:1;
  const tug=effects.recoil(index,t);
  const bob=reduced?0:3*Math.sin(t*2.1+index)+tug*5;
  const strain=cast?.fish&&!reduced?Math.sin(t*15)*Math.max(.25,1-(clock-cast.bite)*.54):0;
  const charging=storm?.seat===index&&!storm.result&&!reduced;
  const roll=tug*.07+strain*.023+(charging?direction*.08*Math.sin((clock-storm.at)*7):0);
  const rodTipX=x+direction*rodX*Math.cos(roll)-rodY*Math.sin(roll);
  const rodTipY=270+bob+direction*rodX*Math.sin(roll)+rodY*Math.cos(roll);
  const idleAngle=state?.manualAim?(index===seat?aimAngle:cpuMatch?.aimTarget??p?.angle??0):legacySwing(clock,index);
  const angle=cast?.angle ?? local?.angle ?? idleAngle;
  const length=lineLength(index,cast,local,clock,angle);
  const active=!!(state?.word && state.phase!=='finished');
  const endpoint=pond.hook(index,angle,length);
  if (ready || settle) {
    const preview=ready && index!==seat? p.angle||0 : angle;
    endpoint.x=rodTipX+pond.rest*Math.sin(preview)+(reduced?0:Math.sin(t*5)*4);
    endpoint.y=rodTipY+pond.rest;
  } else if (action && (holding || elapsed<delay)) {
    const swing=holding?1:1-elapsed/delay;
    endpoint.x+=direction*(rodX-118)*swing;
    endpoint.y+=(rodY+35+bob)*swing-36*Math.sin(Math.PI*swing);
  }
  ellipse(x,284,130,9,'#046d9438');
  const hull=getHull(index);
  const impact=cast||local?Math.max(0,1-Math.abs(elapsed-.08)*3):0;
  if (hull && !reduced) paintWake(hull,x,bob,t,tug,impact,index);
  if (launching) {
    endpoint.x=rodTipX+direction*34*lift;
    endpoint.y=rodTipY+pond.rest;
  }
  if (p?.stunned>clock && !reduced) {
    endpoint.x+=Math.sin(clock*17)*26;
    endpoint.y-=Math.abs(Math.cos(clock*17))*16;
    const recovery=(p.stunned-clock)/.9;
    for (let n=0;n<3;n++) {
      const angle=clock*7+n*Math.PI*2/3;
      const sx=x+Math.cos(angle)*47;
      const sy=116+bob+Math.sin(angle)*12;
      const radius=7*Math.min(1,recovery*4);
      ellipse(sx,sy,radius*1.45,radius*.32,'#fff7b5');
      ellipse(sx,sy,radius*.32,radius*1.45,'#fff7b5');
    }
  }
  if ((state?.phase==='play'||ready) && index===seat && !cast && !local && !castButton.disabled) {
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
    const returning=cast && (!cast.down || index===seat && pulling===cast.seq);
    const speed=returning?pond.reelRate(cast,clock):pond.dropSpeed;
    const distance=Math.min(speed*.145,returning?560-length:length-pond.rest);
    if (distance>3) effects.speedTrail(endpoint,angle,returning?distance:-distance,index,cast?.boost,t);
  }
  const locked=cast?.lockedUntil>clock;
  if (locked && !reduced) {
    const rebound=state.collision?.type==='bump'?Math.sin(Math.min(1,impactAge/.2)*Math.PI):0;
    endpoint.x+=direction*(Math.sin(impactAge*26)*6-rebound*32);
    endpoint.y+=Math.sin(impactAge*21)*4-rebound*16;
  }
  ctx.strokeStyle=locked||cast?.boost?'#ffdb54':lineColors[index];
  ctx.lineWidth=cast?.fish?4:3;
  ctx.beginPath();
  ctx.moveTo(rodTipX,rodTipY);
  if (locked && state.collision?.type==='knot') {
    ctx.lineTo(state.collision.x,state.collision.y);
    ctx.lineTo(endpoint.x,endpoint.y);
  } else {
    ctx.quadraticCurveTo((tip+endpoint.x)/2+direction*(flick*35+strain*10),(pond.tipY+endpoint.y)/2,endpoint.x,endpoint.y);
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
      if (cast.boost && !reduced) {
        const streak=Math.min(1,(clock-cast.yank.at)*12);
        ctx.globalAlpha=.16*streak;
        for (let j=3;j>0;j--) {
          ctx.drawImage(reef,0,82,384,340,-65+j*14*Math.sin(angle),-54+j*14*Math.cos(angle),130,108);
        }
        ctx.globalAlpha=1;
      }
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
  ctx.save();
  ctx.translate(x,270+bob);
  ctx.rotate(roll);
  ctx.scale(direction,1);
  paintShipParts(index,t,impact);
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
  rod.quadraticCurveTo((handX+rodX)/2,Math.min(handY,rodY)-39+pull*24+tug*18+caught.length*(19+strain*9),rodX,rodY);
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
  if (hull) {
    ctx.drawImage(hull,-160,-48,320,72);
    const glint=reduced?0:.5+.5*Math.sin(t*4+index);
    ellipse(151,-39,4+glint*2,2.4,'#ffea7fc5');
  }
  ctx.restore();
  if (hull) paintWaterline(x,bob,t,direction);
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
    const landingTime=state.single ? .4 : .56;
    if (age<landingTime && !reduced) {
      const k=age/landingTime;
      const start=pond.hook(index,event.angle,event.length||pond.rest);
      const tx=event.correct?x+direction*(state.single?52:-70):tip+direction*124;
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

function swimPose(animal,time,clock) {
  const previous=displayedFish.get(animal.id);
  const step=previous?Math.min(.07,Math.max(0,time-previous.time)):0;
  const blend=1-Math.exp(-step*26);
  const moving=!connecting && state.players.every(player=>player.online) &&
    (state.phase==='play' || state.phase==='countdown' && animal.kind!==0);
  const lead=moving?Math.min(.08,Math.max(0,(performance.now()-receivedAt)/1000))*pond.pace(state):0;
  const ahead=animal.x+animal.direction*animal.speed*lead;
  const x=previous?previous.x+(ahead-previous.x)*blend:animal.x;
  const y=previous?previous.y+(animal.y-previous.y)*blend:animal.y;
  const turned=previous && previous.direction!==animal.direction;
  const turn=turned?time:previous?.turn??-1;
  const age=time-turn;
  const facing=age<.08?-animal.direction:animal.direction;
  const width=reduced?1:.24+.76*Math.min(1,Math.abs(age-.08)/.11);
  const tilt=reduced?0:Math.max(-.2,Math.min(.2,(y-(previous?.y??y))*.045));
  displayedFish.set(animal.id,{x,y,direction:animal.direction,turn,time});
  return {x,y,age,width,tilt,direction:reduced?animal.direction:facing,
    dash:animal.dash===undefined?0:Math.max(0,1-(clock-animal.dash)/.45)};
}

function fishWake(animal,pose,time,size) {
  if (reduced) return;
  const side=-animal.direction;
  const burst=Math.max(0,1-pose.age/.24)+pose.dash;
  ctx.save();
  ctx.translate(pose.x,pose.y);
  if (burst>.08 && animal.kind===0) {
    const length=burst*95;
    const fade=ctx.createLinearGradient(0,0,side*length,0);
    fade.addColorStop(0,'#ffd88b9c');
    fade.addColorStop(1,'#ff9f5c00');
    ctx.fillStyle=fade;
    for(const y of [-25,0,26]) {
      ctx.beginPath();
      ctx.moveTo(0,y-5);
      ctx.lineTo(side*length,y);
      ctx.lineTo(0,y+5);
      ctx.fill();
    }
  }
  for(let i=0;i<6;i++) {
    const u=(time*(.8+animal.speed*.003)+i*.17+animal.id*.19)%1;
    const x=side*size*(53+u*(35+burst*44));
    const y=size*(15+Math.sin(i*3+u*4)*12-u*30);
    const r=(1-u)*size*(2+i%3);
    ellipse(x,y,r,r,'#ccfaff8c');
  }
  if (burst>0) {
    ctx.beginPath();
    ctx.ellipse(side*size*64,12,size*(29-burst*9),size*11,0,-1.24,1.3);
    ctx.lineWidth=2.4;
    ctx.strokeStyle='#a9efffa8';
    ctx.stroke();
  }
  ctx.restore();
}

function paintHazards(time,clock) {
  for (const animal of state?.hazards||[]) {
    const {kind}=animal;
    const pose=swimPose(animal,time,clock);
    const {x,y}=pose;
    const pulse=reduced?0:Math.sin(time*3+animal.id);
    if (kind<3) fishWake(animal,pose,time,.93);
    ctx.save();
    ctx.translate(x,y);
    if (kind<3) {
      ctx.rotate(pose.direction*pose.tilt);
      ctx.scale(pose.width,1);
      fishSprite({...animal,direction:pose.direction},0,-2,time,.93,false);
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
    if (!reduced && kind>=3) {
      const lift=(time*.7+animal.id*.24)%1;
      for(let i=0;i<3;i++) {
        const age=(lift+i*.33)%1;
        const px=38+age*28+Math.sin(age*6)*4;
        const py=12-age*54;
        const radius=(1-age)*(2+i);
        ellipse(px,py,radius,radius,'#e8feff99');
      }
    }
    ctx.restore();
    if (drag && Math.abs((x-pond.tips[seat])*Math.cos(aimAngle)-(y-pond.tipY)*Math.sin(aimAngle))<46) {
      ctx.strokeStyle='#ff725b';
      ctx.lineWidth=4;
      ctx.beginPath();
      ctx.arc(x,y,48,0,Math.PI*2);
      ctx.stroke();
    }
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

function paintPoint() {
  if (!state?.single || state.phase!=='round' || state.foul || state.winner===null) return;
  const age=(performance.now()-phaseAt)/1000;
  const scale=reduced?1:1+.14*Math.max(0,1-age*5);
  ctx.save();
  ctx.translate(640,363);
  ctx.scale(scale,scale);
  ctx.beginPath();
  ctx.roundRect(-148,-31,296,62,23);
  ctx.fillStyle='#152c4beb';
  ctx.fill();
  ctx.strokeStyle=state.winner===seat?'#ffe896':'#ffd0df';
  ctx.lineWidth=2;
  ctx.stroke();
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='800 34px Trebuchet MS, sans-serif';
  ctx.fillStyle='#fff1bd';
  ctx.fillText(state.winner===seat?'You landed it!':'Rival landed it!',0,1);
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
  ctx.textAlign='center';
  ctx.font='bold 34px Trebuchet MS, sans-serif';
  ctx.lineWidth=6;
  ctx.strokeStyle='#173454';
  ctx.fillStyle='#fff28c';
  const label=collision.freed?'Fish got loose!':knot?'Tangled!':'Bump!';
  const rise=reduced?0:age*55;
  ctx.strokeText(label,0,-48-rise);
  ctx.fillText(label,0,-48-rise);
  ctx.restore();
}

function paintCountdown(now,hideDigit) {
  if (!state?.single || connecting || state.players.some(p=>!p.online)) return;
  const counting=state.phase==='countdown';
  const goAge=(now-goAt)/1000;
  if (!counting && (state.phase!=='play' || !goAt || goAge>.42)) return;
  const digit=Math.max(1,Math.ceil(state.left));
  if (counting && digit!==lastCount) {
    lastCount=digit;
    lakeSound.play('tick',digit);
    effects.accelerate(now/1000,.22+(3-digit)*.12);
    pulse(digit===1?34:19);
  }
  if (hideDigit) return;
  const age=counting?digit-state.left:goAge;
  const pop=reduced?0:Math.max(0,1-age*3.6);
  ctx.save();
  ctx.translate(640,345);
  if (!reduced && pop>0) {
    ctx.save();
    ctx.rotate((1-pop)*.42);
    for (let i=0;i<12;i++) {
      ctx.rotate(Math.PI/6);
      const distance=72+(1-pop)*44;
      const gradient=ctx.createLinearGradient(distance,0,distance+64,0);
      gradient.addColorStop(0,i%2?'#ffdd78':'#d5faff');
      gradient.addColorStop(1,'#fff0');
      ctx.fillStyle=gradient;
      ctx.globalAlpha=pop*.8;
      ctx.beginPath();
      ctx.moveTo(distance,-3);
      ctx.lineTo(distance+64,0);
      ctx.lineTo(distance,3);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.scale(1+pop*.28,1+pop*.28);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.font='900 83px Trebuchet MS, sans-serif';
  ctx.lineJoin='round';
  ctx.strokeStyle='#112c48';
  ctx.lineWidth=13;
  ctx.fillStyle=counting?'#fff6bc':'#b8ff90';
  const text=counting?String(digit):'GO!';
  ctx.strokeText(text,0,0);
  ctx.fillText(text,0,0);
  if (!reduced) {
    const radius=53+age*76;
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
  const intro=!lobby.hidden || !message.hidden && score.hidden;
  const t=reduced?0:time;
  const elapsed=intro?time:(performance.now()-introAt)/1000;
  const slide=reduced?0:Math.pow(Math.max(0,1-elapsed/.48),3);
  ctx.save();
  ctx.globalAlpha=intro?1:Math.min(1,Math.max(0,(.86-elapsed)*6));
  ctx.fillStyle='#071c3e89';
  ctx.fillRect(viewport.left,viewport.top,viewport.right-viewport.left,viewport.bottom-viewport.top);
  for(const i of [0,1]) {
    ctx.save();
    ctx.translate(i?1280:0,0);
    ctx.scale(i?-1:1,1);
    const tint=i?'#ba356b':'#126cbb';
    const gradient=ctx.createLinearGradient(0,100,510,530);
    gradient.addColorStop(0,i?'#71145f':'#0f3077');
    gradient.addColorStop(.65,tint);
    gradient.addColorStop(1,i?'#ff747f':'#18b4d3');
    ctx.fillStyle=gradient;
    ctx.beginPath();
    ctx.moveTo(viewport.left,viewport.top);
    ctx.lineTo(444-viewport.top*.232,viewport.top);
    ctx.lineTo(444-viewport.bottom*.232,viewport.bottom);
    ctx.lineTo(viewport.left,viewport.bottom);
    ctx.fill();
    ctx.clip();
    const halo=ctx.createRadialGradient(174,348,35,174,348,276);
    halo.addColorStop(0,i?'#ffbcab9c':'#8af0ffb0');
    halo.addColorStop(1,'#ffffff00');
    ctx.fillStyle=halo;
    ctx.fillRect(0,35,450,620);
    ctx.fillStyle='#ffffff38';
    for(let n=0;n<10;n++) {
      const x=(t*108+n*123)%510-50;
      const y=110+(n*79)%550;
      ellipse(x,y,12+n%3*5,1.6,'#ffffff38');
    }
    const size=intro?420:360;
    const x=(intro?179:230)-slide*400;
    const y=366+Math.sin(t*3+i)*9;
    ellipse(x,y+178,97,12,i?'#43163947':'#0b174c61');
    ctx.translate(x,y);
    ctx.rotate(-.06+Math.sin(t*2+i)*.025);
    ctx.shadowColor=i?'#720b4e':'#0a3079';
    ctx.shadowBlur=18;
    ctx.shadowOffsetY=12;
    const frame=Math.floor(t*3)%8;
    ctx.drawImage(pilots,frame*384,i*768,384,384,-size/2,-size/2,size,size);
    ctx.restore();
  }
  if (!intro) {
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.font='italic 900 114px Trebuchet MS, sans-serif';
    ctx.lineJoin='round';
    ctx.strokeStyle='#142947';
    ctx.lineWidth=14;
    ctx.fillStyle='#ffdf83';
    ctx.strokeText('VS',640,350);
    ctx.fillText('VS',640,350);
  }
  ctx.restore();
}

function frame(now) {
  if (cpuMatch) advanceCpuMatch(now);
  if (drag && !drag.moved) {
    const phase=Math.asin(drag.angle/pond.maxAngle);
    const direction=seat===0?1:-1;
    aimAngle=pond.maxAngle*Math.sin(phase+direction*(now-drag.start)*.00135);
  }
  if (state?.single && state.phase==='countdown' && !cpuMatch && now-lastAim>65 && sentAngle!==aimAngle) {
    lastAim=now;
    sentAngle=aimAngle;
    send({type:'aim',angle:aimAngle});
  }
  if (pending && now-pending.sent>800) { pending=null; drawUi(); }
  if (!assetsReady) {
    requestAnimationFrame(frame);
    return;
  }
  const time=now/1000;
  const clock=visualTime();
  const intro=state?.single && state.phase==='countdown' && message.hidden && introAt && now-introAt<860;
  if (state?.arena && state.word) {
    const timer=score.querySelector('.round');
    const label=state.single?(state.players.every(p=>p.wins===pond.goal-1)?'Final point':'VS'):state.overtime?'Sudden catch':(state.round+1)+' / 3 · '+Math.ceil(Math.max(0,45-clock))+'s';
    if (timer && timer.textContent!==label) timer.textContent=label;
    if (castButton.classList.contains('boost')) {
      const remaining=1-(clock-state.players[seat].cast.bite)/.65;
      castButton.style.setProperty('--charge',Math.max(0,remaining)*100+'%');
      if (remaining<=0) drawUi();
    }
  }
  syncFeedback(clock);
  ctx.save();
  const storm=state?.storm;
  if (storm && !storm.result && !reduced) {
    const intensity=Math.sin(Math.PI*Math.min(1,(clock-storm.at)/(storm.until-storm.at)));
    const zoom=1+.048*intensity;
    ctx.translate(640,380);
    ctx.scale(zoom,zoom);
    ctx.translate(-640,-380);
  }
  if (storm?.impact && !reduced && storm.result!=='blocked') {
    const age=clock-storm.impact;
    const shake=Math.max(0,1-age/.27)**2;
    ctx.translate(Math.sin(age*65)*shake*7,Math.sin(age*49)*shake*4);
    ctx.translate(640,380);
    ctx.scale(1+shake*.025,1+shake*.025);
    ctx.translate(-640,-380);
  }
  paintSea(time);
  if (storm && state.phase==='play') effects.storm(storm,clock,state.players[1-storm.seat].cast,seat);
  paintHazards(time,clock);
  const swimmers=new Set(state?.hazards?.map(animal=>animal.id));
  for (const fish of state?.fish||[]) {
    if (fish.spawnAt>clock) continue;
    swimmers.add(fish.id);
    const pose=swimPose(fish,time,clock);
    const {x,y}=pose;
    const size=state.single?1.23:.91;
    let alert=0;
    if (state.single && state.phase==='play' && !reduced) {
      for (const [index,player] of state.players.entries()) {
        const shot=player.cast;
        if (!shot?.down || shot.lockedUntil) continue;
        const hook=pond.hook(index,shot.angle,shot.length);
        alert=Math.max(alert,1-Math.hypot(hook.x-x,hook.y-y)/125);
      }
    }
    fishWake(fish,pose,time,size);
    ctx.save();
    ctx.translate(x,y);
    const entry=clock-fish.spawnAt;
    if (!reduced && state.single) {
      const bob=state.phase==='countdown'?Math.sin(time*3)*4:0;
      ctx.translate(0,bob);
      const escape=storm?.result==='freed'?Math.max(0,1-(clock-storm.impact)/.4):0;
      ctx.rotate(pose.direction*pose.tilt+escape*Math.sin(escape*Math.PI)*.58);
      ctx.translate(0,-escape*Math.sin(escape*Math.PI)*36);
      ctx.scale(1+pose.dash*.12,1-pose.dash*.07);
      if (entry<.27 && state.phase==='play') ripple(0,0,entry,'#dffffa');
    }
    ctx.scale(pose.width,1);
    fishSprite({...fish,direction:pose.direction,alert},0,0,time,size);
    ctx.restore();
    if (state.single && !castButton.hidden && !castButton.disabled && !state.players[seat].cast) {
      const dx=x-pond.tips[seat],dy=y-pond.tipY;
      const aligned=Math.abs(dx*Math.cos(aimAngle)-dy*Math.sin(aimAngle))<55;
      ctx.save();
      ctx.strokeStyle=aligned?'#fff38a':'#ffde7fa3';
      ctx.lineWidth=aligned?5:2;
      ctx.beginPath();
      ctx.ellipse(x,y+4,81,58,0,0,Math.PI*2);
      ctx.stroke();
      ctx.restore();
      if (drag && state.phase==='play' && aligned) castButton.textContent='Release now!';
    } else if (drag && state.chain && !state.single && !state.players[seat].letters?.[state.word.indexOf(fish.letter)]) {
      const dx=x-pond.tips[seat],dy=y-pond.tipY;
      if (Math.abs(dx*Math.cos(aimAngle)-dy*Math.sin(aimAngle))<55) {
        ctx.strokeStyle='#ffed76';
        ctx.lineWidth=3;
        ctx.beginPath();
        ctx.ellipse(x,y+4,76,55,0,0,Math.PI*2);
        ctx.stroke();
      }
    }
  }
  for (const id of displayedFish.keys()) {
    if (!swimmers.has(id)) displayedFish.delete(id);
  }
  for(const index of [0,1]) paintBoat(index,time,clock);
  if (!reduced && !intro) effects.rush(time,viewport);
  paintCollision(clock);
  paintFoul();
  paintPoint();
  effects.paint(time);
  ctx.restore();
  paintCountdown(now,intro);
  if (!lobby.hidden || intro || !message.hidden && score.hidden) paintVersus(time);
  paintTension(clock);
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
