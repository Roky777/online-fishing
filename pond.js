'use strict';

const tips = [407,873];
const tipY = 235;
const rest = 38;
const dropSpeed = 780;
const castDelay = .15;
const reelSpeed = 1120;
const maxAngle = .74;
const goal = 3;
const letters = 'fishwave';

function aim(dx,dy) {
  return Math.max(-maxAngle,Math.min(maxAngle,Math.atan2(dx,Math.max(1,dy))));
}

function hook(seat,angle,length) {
  return {x:tips[seat]+length*Math.sin(angle),y:tipY+length*Math.cos(angle)};
}

function spawnFish(match) {
  const direction=(match.round+(match.offset||0))%2 ? -1 : 1;
  match.fish=[{id:match.round,kind:0,letter:match.word,direction,x:640,y:520,
    speed:148+match.round*14,spawnAt:match.t}];
}

function startRound(match) {
  match.phase='countdown';
  match.t=0;
  match.round=0;
  match.winner=null;
  match.left=3;
  match.word=letters[(match.offset||0)%letters.length];
  match.collision=null;
  for(const p of match.players) {
    p.wins=0;
    p.cast=null;
    p.event=null;
  }
  spawnFish(match);
}

function cast(match,seat,seq,angle=0) {
  const p=match.players[seat];
  if (match.phase!=='play' || p.cast) return false;
  if (!Number.isFinite(angle) || Math.abs(angle)>maxAngle) return false;
  p.cast={seq,angle,length:rest,down:true,at:match.t};
  return true;
}

function pull(match,seat,seq) {
  const c=match.players[seat].cast;
  if (match.phase!=='play' || !c?.down || c.seq!==seq || c.length<=rest) return false;
  c.down=false;
  return true;
}

// First contact during the tick, including hooks moving in opposite directions.
function contact(a,b,first,last,rx,ry) {
  const x=(a.x-first.x)/rx;
  const y=(a.y-first.y)/ry;
  const vx=(b.x-last.x)/rx-x;
  const vy=(b.y-last.y)/ry-y;
  const outside=x*x+y*y-1;
  if (outside<=0) return 0;
  const speed=vx*vx+vy*vy;
  const dot=x*vx+y*vy;
  const discriminant=dot*dot-speed*outside;
  if (!speed || discriminant<0 || dot>=0) return Infinity;
  const time=(-dot-Math.sqrt(discriminant))/speed;
  return time<=1?time:Infinity;
}

function crossing(a,b) {
  const dx=a.x-tips[0],dy=a.y-tipY;
  const ex=b.x-tips[1],ey=b.y-tipY;
  const det=dx*ey-dy*ex;
  if (det<=0) return null;
  const u=(tips[1]-tips[0])*ey/det;
  const v=(tips[1]-tips[0])*dy/det;
  if (u>1 || v>1) return null;
  return {x:tips[0]+dx*u,y:tipY+dy*u};
}

function collide(match,paths,point,type) {
  const duration=type==='knot' ? .48 : .2;
  match.collision={...point,type,at:match.t,until:match.t+duration};
  for (const {cast:c} of paths) {
    if (c.fish) {
      const fish=c.fish;
      fish.x=Math.max(455,Math.min(825,point.x));
      fish.y=point.y;
      fish.direction=point.x<640?1:-1;
      fish.dash=match.t;
      fish.spawnAt=match.t;
      match.fish=[fish];
      c.fish=null;
    }
    c.down=false;
    c.lockedUntil=match.t+duration;
  }
}

function swim(match,dt) {
  const fish=match.fish[0];
  if (!fish) return;
  const old={x:fish.x,y:fish.y};
  const age=match.t-fish.spawnAt;
  const boost=fish.dash===undefined?0:Math.max(0,1-(match.t-fish.dash)/.45);
  fish.x+=fish.direction*(fish.speed+boost*260)*dt;
  if (fish.x<450 || fish.x>830) {
    fish.x=Math.max(450,Math.min(830,fish.x));
    fish.direction*=-1;
    fish.turn=match.t;
  }
  const target=520+Math.sin(age*2.35)*48+Math.sin(age*4.1)*12;
  fish.y+=(target-fish.y)*Math.min(1,dt*8);
  return old;
}

function land(match,seat) {
  const player=match.players[seat];
  const cast=player.cast;
  player.cast=null;
  if (!cast.fish) return;
  player.wins++;
  player.event={...cast.fish,correct:true,delta:1,at:match.t,angle:cast.angle};
  match.winner=seat;
  match.phase=player.wins===goal?'finished':'round';
  match.left=1.25;
  for (const p of match.players) p.cast=null;
}

function update(match,dt) {
  if (match.players.length!==2 || match.players.some(p=>!p.socket)) return;
  if (match.phase==='countdown' || match.phase==='round') {
    match.left-=dt;
    if (match.left<=0) {
      if (match.phase==='round') {
        match.round++;
        match.collision=null;
        match.winner=null;
        spawnFish(match);
      }
      match.phase='play';
    }
    return;
  }
  if (match.phase!=='play') return;
  match.t+=dt;
  const previousFish=swim(match,dt);
  const fish=match.fish[0];
  const paths=match.players.map(({cast:c},seat)=>{
    if (!c || match.t-c.at<castDelay || match.t<c.lockedUntil) return null;
    const prev=hook(seat,c.angle,c.length);
    c.length=Math.max(rest,c.length+dt*(c.down?dropSpeed:-reelSpeed));
    const next=hook(seat,c.angle,c.length);
    if (next.y>=647) c.down=false;
    const hit=fish?contact(prev,next,previousFish,fish,55,42):Infinity;
    return {cast:c,prev,next,hit};
  });
  const [a,b]=paths;
  if (a && b && !a.cast.lockedUntil && !b.cast.lockedUntil) {
    const hit=contact(a.prev,a.next,b.prev,b.next,32,32);
    const knot=crossing(a.next,b.next);
    if (hit!==Infinity || knot) {
      const point=hit!==Infinity?{x:(a.next.x+b.next.x)/2,y:(a.next.y+b.next.y)/2}:knot;
      collide(match,paths,point,hit!==Infinity?'bump':'knot');
      return;
    }
  }
  if (fish) {
    const left=a?.hit??Infinity;
    const right=b?.hit??Infinity;
    if (left!==Infinity && Math.abs(left-right)<.001) {
      collide(match,paths,fish,'bump');
      return;
    }
    const winner=paths[left<right?0:1];
    if (winner && winner.hit!==Infinity) {
      winner.cast.fish=fish;
      winner.cast.bite=match.t;
      winner.cast.down=false;
      match.fish=[];
    }
  }
  for (let seat=0;seat<2;seat++) {
    const c=paths[seat]?.cast;
    if (c && !c.down && c.length===rest) land(match,seat);
  }
}

const pond={tips,tipY,rest,dropSpeed,castDelay,reelSpeed,maxAngle,goal,aim,hook,startRound,cast,pull,update};
if (typeof module!=='undefined') module.exports=pond;
