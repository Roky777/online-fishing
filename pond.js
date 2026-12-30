'use strict';

const tips = [407,873];
const tipY = 235;
const rest = 38;
const dropSpeed = 570;
const castDelay = .15;
const reelSpeed = 850;
const bitePause = .115;
const roundTime = 45;
const boostWindow = .65;
const maxAngle = .74;
const correctPoints = 10;
const wrongPoints = -5;
function reelRate(c,time) {
  if (c.boost) return 1450;
  if (!c.fish) return reelSpeed;
  return reelSpeed*Math.min(1,.48+Math.max(0,time-c.bite-bitePause)*1.85);
}
const words = ['fish','wave','shell'];

function aim(dx,dy) {
  return Math.max(-maxAngle,Math.min(maxAngle,Math.atan2(dx,Math.max(1,dy))));
}

function hook(seat,angle,length) {
  return {x:tips[seat]+length*Math.sin(angle),y:tipY+length*Math.cos(angle)};
}

function startRound(match) {
  match.phase = 'countdown';
  match.t = 0;
  match.overtime = false;
  match.left = 3;
  match.word = words[match.round];
  match.fish = [];
  match.players.forEach(p=>{
    p.index=0;
    p.points=0;
    p.streak=0;
    p.cooldown=0;
    p.cast=null;
    p.event=null;
  });
  const letters = [...new Set(match.word)];
  const pool = [...letters,...'mpckg'.split('').filter(letter=>!letters.includes(letter)).slice(0,2+match.round),...letters];
  match.fish = pool.map((letter,id)=>{
    const lane = id%6;
    const depth=338+lane*(54+match.round*2);
    const right = (id+match.round+Math.floor(id/6))%2===0;
    return {id,letter,lane,direction:right?1:-1,x:235+((id*287+match.round*177)%810),kind:id%3,
      depth,y:depth,
      speed:155+match.round*33+(id%4)*13,spawnAt:0};
  });
}

function cast(match,seat,seq,angle=0) {
  const p = match.players[seat];
  if (match.phase!=='play' || p.cast || p.cooldown>match.t) return false;
  if (!Number.isFinite(angle) || Math.abs(angle)>maxAngle) return false;
  p.cast = {seq,angle,length:rest,down:true,fish:null,at:match.t};
  return true;
}

function boost(match,seat,seq) {
  const p=match.players[seat];
  const c=p.cast;
  if (match.phase!=='play' || !c?.fish || c.seq!==seq || c.boost ||
      match.t-c.bite>boostWindow || c.fish.letter!==match.word[p.index]) return false;
  c.boost=true;
  return true;
}

function winRound(match,seat) {
  const winner=match.players[seat];
  winner.wins++;
  match.winner=seat;
  match.phase=winner.wins===2?'finished':'round';
  match.left=3.25;
  for (const player of match.players) player.cast=null;
}

// A swept ellipse finds the first contact within the tick, including when two
// hooks cross the same fish before the next state broadcast.
function contact(prev,next,fish) {
  const x = (prev.x-fish.oldX)/44;
  const y = (prev.y-fish.oldY)/27;
  const vx = (next.x-fish.x)/44-x;
  const vy = (next.y-fish.y)/27-y;
  const c = x*x+y*y-1;
  if (c<=0) return 0;
  const a = vx*vx+vy*vy;
  const b = x*vx+y*vy;
  const d = b*b-a*c;
  if (!a || d<0 || b>=0) return Infinity;
  const at = (-b-Math.sqrt(d))/a;
  return at>=0 && at<=1 ? at : Infinity;
}

function update(match,dt) {
  if (match.players.length!==2 || match.players.some(p=>!p.socket)) return;
  if (match.phase==='countdown' || match.phase==='round') {
    match.left -= dt;
    if (match.left<=0) {
      if (match.phase==='round') {
        match.round++;
        startRound(match);
      } else match.phase='play';
    }
    return;
  }
  if (match.phase!=='play') return;
  match.t+=dt;
  if (!match.overtime && match.t>=roundTime) {
    const lead=match.players[0].points-match.players[1].points;
    if (lead!==0) return winRound(match,lead>0?0:1);
    match.overtime=true;
  }
  for (const fish of match.fish) {
    if (fish.spawnAt>match.t) continue;
    fish.oldX=fish.x;
    fish.oldY=fish.y;
    fish.x+=fish.direction*fish.speed*dt;
    const edge=fish.depth>550 ? 290 : 124;
    if (fish.x<edge || fish.x>1280-edge) {
      fish.x=Math.max(edge,Math.min(1280-edge,fish.x));
      fish.direction*=-1;
    }
    fish.y=fish.depth+Math.sin(match.t*(2+match.round*.33)+fish.lane*.45)*8;
  }
  // Keep fish in the same lane from covering each other's letters.
  for (let i=0;i<match.fish.length;i++) {
    const first=match.fish[i];
    const second=match.fish[i+6];
    if (!second || first.spawnAt>match.t || second.spawnAt>match.t) continue;
    const distance=Math.abs(first.x-second.x);
    if (distance>=105) continue;
    const left=first.x<second.x ? first : second;
    const right=left===first ? second : first;
    left.direction=-1;
    right.direction=1;
  }
  const hits=[];
  const arrivals=[];
  match.players.forEach((p,seat)=>{
    const c=p.cast;
    if (!c) return;
    if (c.down && match.t-c.at<castDelay) return;
    const oldLength=c.length;
    const prev=hook(seat,c.angle,oldLength);
    if (c.fish && match.t-c.bite<bitePause) return;
    // Keep the first shallow catches playable even on a slower connection.
    if (c.fish && !c.boost && c.fish.letter===match.word[p.index] &&
        match.t-c.bite<boostWindow && c.length<=rest+55) return;
    const speed=c.down ? dropSpeed : -reelRate(c,match.t);
    c.length=Math.max(rest,oldLength+dt*speed);
    if (c.fish && !c.boost && c.fish.letter===match.word[p.index] && match.t-c.bite<boostWindow) {
      c.length=Math.max(rest+55,c.length);
    }
    const next=hook(seat,c.angle,c.length);
    if (next.y>=647) c.down=false;
    if (!c.fish) {
      for (const fish of match.fish) {
        if (fish.spawnAt>match.t) continue;
        const at=contact(prev,next,fish);
        if (at!==Infinity) hits.push({at,seat,c,fish,length:oldLength+(c.length-oldLength)*at});
      }
    }
    if (!c.down && c.length===rest) arrivals.push({p,seat,c,at:(oldLength-rest)/-speed});
  });
  hits.sort((a,b)=>a.at-b.at || a.c.at-b.c.at || (a.seat-b.seat)*(match.round%2? -1:1));
  for (const {c,fish,length} of hits) {
    if (c.fish) continue;
    if (fish.spawnAt>match.t) {
      if (fish.claimedAt===match.t) c.contested=true;
      continue;
    }
    c.fish={id:fish.id,letter:fish.letter,kind:fish.kind};
    c.bite=match.t;
    c.length=length;
    c.down=false;
    fish.claimedAt=match.t;
    fish.spawnAt=match.t+.45;
    const edge=fish.depth>550 ? 290 : 124;
    fish.x=fish.direction>0 ? edge : 1280-edge;
  }
  arrivals.sort((a,b)=>a.at-b.at);
  for (const {p,seat,c} of arrivals) {
    if (c.length!==rest) continue;
    p.cast=null;
    if (!c.fish) {
      p.streak=0;
      continue;
    }
    const correct=c.fish.letter===match.word[p.index];
    const delta=correct?correctPoints:wrongPoints;
    p.points+=delta;
    p.event={...c.fish,correct,delta,boost:!!c.boost,at:match.t,angle:c.angle};
    if (!correct) {
      p.streak=0;
      p.cooldown=match.t+.65;
      continue;
    }
    p.streak++;
    p.index++;
    if (match.overtime || p.index===match.word.length) return winRound(match,seat);
  }
}

const pond = {tips,tipY,rest,dropSpeed,castDelay,reelSpeed,reelRate,bitePause,roundTime,boostWindow,maxAngle,aim,hook,startRound,cast,boost,update};
if (typeof module!=='undefined') module.exports=pond;
