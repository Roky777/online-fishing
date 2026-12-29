'use strict';

const tips = [407,873];
const tipY = 235;
const rest = 38;
const dropSpeed = 570;
const reelSpeed = 850;
const bitePause = .115;
function reelRate(c,time) {
  if (!c.fish) return reelSpeed;
  return reelSpeed*Math.min(1,.48+Math.max(0,time-c.bite-bitePause)*1.85);
}
const words = ['sun','fin','boat'];

function aim(time,seat,round) {
  return Math.sin(time*(1.47+round*.12)+(seat ? Math.PI : 0))*(.67+round*.075);
}

function hook(seat,angle,length) {
  return {x:tips[seat]+length*Math.sin(angle),y:tipY+length*Math.cos(angle)};
}

function startRound(match) {
  match.phase = 'countdown';
  match.t = 0;
  match.left = 3;
  match.word = words[match.round];
  match.fish = [];
  match.players.forEach(p=>{
    p.index=0;
    p.cast=null;
    p.event=null;
  });
  const letters = [...new Set(match.word)];
  const pool = [...letters,...'mpckg'.split('').filter(letter=>!letters.includes(letter)).slice(0,2+match.round),...letters];
  match.fish = pool.map((letter,id)=>{
    const lane = id%6;
    const depth=347+lane*(47+match.round*3);
    const right = (id+match.round+Math.floor(id/6))%2===0;
    return {id,letter,lane,direction:right?1:-1,x:235+((id*287+match.round*177)%810),kind:id%3,
      depth,y:depth,
      speed:133+match.round*26+(id%4)*14,spawnAt:0};
  });
}

function cast(match,seat,seq) {
  const p = match.players[seat];
  if (match.phase!=='play' || p.cast) return false;
  p.cast = {seq,angle:aim(match.t,seat,match.round),length:rest,down:true,fish:null,at:match.t};
  return true;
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
    fish.y=fish.depth+Math.sin(match.t*2+fish.id*1.7)*10;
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
    const oldLength=c.length;
    const prev=hook(seat,c.angle,oldLength);
    if (c.fish && match.t-c.bite<bitePause) return;
    const speed=c.down ? dropSpeed : -reelRate(c,match.t);
    c.length=Math.max(rest,oldLength+dt*speed);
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
    if (!c.fish) continue;
    const correct=c.fish.letter===match.word[p.index];
    p.event={...c.fish,correct,at:match.t,angle:c.angle};
    if (!correct) continue;
    p.index++;
    if (p.index<match.word.length) continue;
    p.wins++;
    match.winner=seat;
    match.phase=p.wins===2?'finished':'round';
    match.left=3.25;
    break;
  }
}

const pond = {tips,tipY,rest,dropSpeed,reelSpeed,reelRate,bitePause,aim,hook,startRound,cast,update};
if (typeof module!=='undefined') module.exports=pond;
