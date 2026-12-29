'use strict';

const tips = [407,873];
const tipY = 235;
const rest = 38;
const dropSpeed = 570;
const reelSpeed = 720;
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
    const lane = id%5;
    const right = (id+match.round)%2===0;
    return {id,letter,lane,direction:right?1:-1,x:235+((id*287+match.round*177)%810),kind:id%3,
      depth:355+lane*(51+match.round*5),y:355+lane*(51+match.round*5),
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
    if (fish.x<124 || fish.x>1156) {
      fish.x=Math.max(124,Math.min(1156,fish.x));
      fish.direction*=-1;
    }
    fish.y=fish.depth+Math.sin(match.t*2+fish.id*1.7)*10;
  }
  const hits=[];
  const arrivals=[];
  match.players.forEach((p,seat)=>{
    const c=p.cast;
    if (!c) return;
    const oldLength=c.length;
    const prev=hook(seat,c.angle,oldLength);
    c.length=Math.max(rest,oldLength+dt*(c.down?dropSpeed:-reelSpeed));
    const next=hook(seat,c.angle,c.length);
    if (next.y>=647) c.down=false;
    if (!c.fish) {
      for (const fish of match.fish) {
        if (fish.spawnAt>match.t) continue;
        const at=contact(prev,next,fish);
        if (at!==Infinity) hits.push({at,seat,c,fish,length:oldLength+(c.length-oldLength)*at});
      }
    }
    if (!c.down && c.length===rest) arrivals.push({p,seat,c,at:(oldLength-rest)/reelSpeed});
  });
  hits.sort((a,b)=>a.at-b.at || a.c.at-b.c.at || (a.seat-b.seat)*(match.round%2? -1:1));
  for (const {c,fish,length} of hits) {
    if (c.fish || fish.spawnAt>match.t) continue;
    c.fish={id:fish.id,letter:fish.letter,kind:fish.kind};
    c.bite=match.t;
    c.length=length;
    c.down=false;
    fish.spawnAt=match.t+.85;
    fish.x=fish.direction>0 ? 124 : 1156;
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

const pond = {tips,tipY,rest,dropSpeed,reelSpeed,aim,hook,startRound,cast,update};
if (typeof module!=='undefined') module.exports=pond;
