'use strict';

const tips = [407,873];
const tipY = 235;
const rest = 38;
const dropSpeed = 690;
const castDelay = .15;
const reelSpeed = 980;
const maxAngle = .74;
const goal = 3;
const letters = 'fishwave';
const tug = {open:.24, close:1.02, end:1.25, slow:88, steady:630, fast:1250};
const stormTime=.62;

function pace(match) {
  const storm=match?.storm;
  if (!storm || storm.result || match.phase!=='play') return 1;
  return match.t-storm.at<.2 ? .48 : 1;
}

function strike(match,seat,seq) {
  const player=match.players[seat];
  const rival=match.players[1-seat];
  const cast=rival.cast;
  if (match.phase!=='play' || player.spent || player.stunned>match.t || player.cast?.fish ||
      !cast || cast.seq!==seq || cast.lockedUntil || cast.boost || (!cast.down && !cast.fish) ||
      match.storm && !match.storm.result) return false;
  player.spent=true;
  match.storm={seat,seq,at:match.t,until:match.t+stormTime,hooked:!!cast.fish,
    ...hook(1-seat,cast.angle,cast.length)};
  return true;
}

function resolveStorm(match) {
  const storm=match.storm;
  if (!storm || storm.result || match.t<storm.until) return;
  const rival=match.players[1-storm.seat];
  const cast=rival.cast;
  storm.impact=match.t;
  if (!cast || cast.seq!==storm.seq || cast.boost || cast.lockedUntil || !cast.down && !cast.fish) {
    storm.result='blocked';
    return;
  }
  const point=hook(1-storm.seat,cast.angle,cast.length);
  Object.assign(storm,point);
  storm.result=cast.fish?'freed':'gust';
  if (cast.fish) {
    const fish=cast.fish;
    fish.x=Math.max(450,Math.min(830,point.x));
    fish.y=Math.max(388,Math.min(587,point.y+33));
    fish.direction=storm.seat?-1:1;
    fish.spawnAt=fish.dash=match.t;
    match.fish=[fish];
  }
  rival.cast=null;
  rival.stunned=match.t+.9;
}

function reelRate(cast,time) {
  if (!cast.fish || cast.bite===undefined) return reelSpeed;
  if (cast.boost) return tug.fast;
  if (cast.slipUntil>time) return tug.slow;
  return time-cast.bite<tug.end ? tug.slow : tug.steady;
}

function aim(dx,dy) {
  return Math.max(-maxAngle,Math.min(maxAngle,Math.atan2(dx,Math.max(1,dy))));
}

function hook(seat,angle,length) {
  return {x:tips[seat]+length*Math.sin(angle),y:tipY+length*Math.cos(angle)};
}

function spawnFish(match) {
  match.storm=null;
  for (const player of match.players) {
    player.spent=false;
    player.stunned=0;
  }
  const direction=(match.round+(match.offset||0))%2 ? -1 : 1;
  const depths=[511,554,486];
  const depth=depths[match.round%depths.length];
  match.fish=[{id:match.round,kind:0,letter:match.word,direction,x:640,y:depth,depth,
    speed:102+Math.min(4,match.round)*12,spawnAt:match.t}];
  match.hazards=[
    {id:10,kind:1,y:359,speed:116,lo:198,hi:760},
    {id:11,kind:2,y:432,speed:96,lo:540,hi:1070},
    {id:12,kind:3,y:590,speed:58,lo:255,hi:522},
    {id:13,kind:4,y:567,speed:69,lo:758,hi:1040}
  ];
  for (const animal of match.hazards) {
    animal.depth=animal.y+(Math.random()-.5)*24;
    animal.y=animal.depth;
    animal.x=animal.lo+(animal.hi-animal.lo)*(.1+.8*Math.random());
    animal.speed*=.62+Math.random()*.42;
    animal.direction=Math.random()<.5?1:-1;
    animal.turnIn=1.3+Math.random()*2.8;
    animal.phase=Math.random()*Math.PI*2;
    if (direction<0) {
      animal.x=1280-animal.x;
      animal.direction*=-1;
      [animal.lo,animal.hi]=[1280-animal.hi,1280-animal.lo];
    }
  }
  // Reserve the center for the countdown until both boats can cast.
  const shallow=match.hazards[0];
  if (direction>0) shallow.readyHi=499;
  else shallow.readyLo=781;
  shallow.x=Math.max(shallow.readyLo??shallow.lo,Math.min(shallow.readyHi??shallow.hi,shallow.x));
}

function startRound(match) {
  if (match.phase==='finished') match.offset=((match.offset||0)+1)%letters.length;
  match.phase='countdown';
  match.t=0;
  match.round=0;
  match.winner=null;
  match.left=3;
  match.word=letters[(match.offset||0)%letters.length];
  match.collision=null;
  match.foul=null;
  for(const p of match.players) {
    p.wins=0;
    p.angle=0;
    p.cast=null;
    p.event=null;
  }
  spawnFish(match);
}

function cast(match,seat,seq,angle=0) {
  const p=match.players[seat];
  if (match.phase!=='play' || p.cast || p.stunned>match.t) return false;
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

function reel(match,seat,seq,now=match.t) {
  const c=match.players[seat].cast;
  if (match.phase!=='play' || !c?.fish || c.seq!==seq || c.bite===undefined || c.yank) return false;
  const age=Math.max(match.t-.16,Math.min(match.t,now))-c.bite;
  if (age<0 || age>=tug.end) return false;
  c.yank={at:match.t,good:age>=tug.open && age<=tug.close};
  c.boost=c.yank.good;
  if (!c.boost) c.slipUntil=match.t+.58;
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
      match.collision.freed=true;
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
  const target=(fish.depth??519)+Math.sin(age*2.35)*31+Math.sin(age*4.1)*9;
  fish.y+=(target-fish.y)*Math.min(1,dt*8);
  return old;
}

function swimHazards(match,dt) {
  for (const animal of match.hazards) {
    const ready=match.phase==='countdown';
    const lo=ready?animal.readyLo??animal.lo:animal.lo;
    const hi=ready?animal.readyHi??animal.hi:animal.hi;
    animal.old={x:animal.x,y:animal.y};
    animal.turnIn-=dt;
    animal.x+=animal.direction*animal.speed*dt;
    if (animal.x<lo || animal.x>hi || animal.turnIn<=0) {
      animal.direction*=-1;
      animal.x=Math.max(lo,Math.min(hi,animal.x));
      animal.turnIn=1.5+Math.random()*3;
      animal.speed=(animal.kind<3?105:65)*(.62+.48*Math.random());
    }
    animal.phase+=dt*(animal.kind<3?1.8:2.3);
    const amplitude=animal.kind===1?13:animal.kind===2?17:18;
    animal.y=animal.depth+Math.sin(animal.phase)*amplitude;
  }
}

function award(match,seat) {
  if (!match.storm?.result) match.storm=null;
  const player=match.players[seat];
  player.wins++;
  match.winner=seat;
  match.phase=player.wins===goal?'finished':'round';
  match.left=.84;
  for (const p of match.players) p.cast=null;
}

function land(match,seat) {
  const player=match.players[seat];
  const cast=player.cast;
  player.cast=null;
  if (!cast.fish) return;
  player.event={...cast.fish,correct:true,delta:1,at:match.t,angle:cast.angle};
  award(match,seat);
}

function checkHazards(match,paths) {
  const hits=[];
  paths.forEach((path,seat)=>{
    if (!path || path.cast.fish || path.cast.lockedUntil) return;
    for(const animal of match.hazards) {
      const at=contact(path.prev,path.next,animal.old,animal,animal.kind<3?38:32,30);
      if (at<path.hit) hits.push({at,seat,animal});
    }
  });
  if (!hits.length) return false;
  hits.sort((a,b)=>a.at-b.at);
  const {seat,animal}=hits[0];
  const tie=hits.some(h=>h.seat!==seat && Math.abs(h.at-hits[0].at)<.001);
  match.foul={seat:tie?null:seat,animal:animal.id,x:animal.x,y:animal.y,at:match.t};
  for (const p of match.players) {
    if (p.cast?.fish) match.fish=[p.cast.fish];
  }
  if (tie) {
    match.phase='round';
    match.left=.84;
    for (const p of match.players) p.cast=null;
  } else award(match,1-seat);
  return true;
}

function update(match,dt) {
  if (match.players.length!==2 || match.players.some(p=>!p.socket)) return;
  if (match.phase==='countdown' || match.phase==='round') {
    if (match.phase==='countdown') swimHazards(match,dt);
    // Keep all three beats, but get back to the action faster after the first point.
    const cadence=match.phase==='countdown' && match.round>0 ? 1.2 : 1;
    match.left-=dt*cadence;
    if (match.left<=0) {
      if (match.phase==='round') {
        match.round++;
        match.collision=null;
        match.foul=null;
        match.winner=null;
        spawnFish(match);
        match.left=3;
        match.phase='countdown';
        for (const player of match.players) {
          player.event=null;
          player.angle=0;
        }
      } else {
        match.phase='play';
        match.left=0;
      }
    }
    return;
  }
  if (match.phase!=='play') return;
  dt*=pace(match);
  match.t+=dt;
  resolveStorm(match);
  swimHazards(match,dt);
  const previousFish=swim(match,dt);
  const fish=match.fish[0];
  const paths=match.players.map(({cast:c},seat)=>{
    if (!c || match.t-c.at<castDelay || match.t<c.lockedUntil) return null;
    const prev=hook(seat,c.angle,c.length);
    c.length=Math.max(rest,c.length+dt*(c.down?dropSpeed:-reelRate(c,match.t)));
    const next=hook(seat,c.angle,c.length);
    if (next.y>=647) c.down=false;
    const hit=fish?contact(prev,next,previousFish,fish,63,47):Infinity;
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
  if (checkHazards(match,paths)) return;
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
      winner.cast.biteLength=winner.cast.length;
      winner.cast.down=false;
      match.fish=[];
    }
  }
  for (let seat=0;seat<2;seat++) {
    const c=paths[seat]?.cast;
    if (c && !c.down && c.length===rest) land(match,seat);
  }
}

const pond={tips,tipY,rest,dropSpeed,castDelay,reelSpeed,maxAngle,goal,tug,aim,hook,startRound,cast,pull,reel,reelRate,update,strike,pace};
if (typeof module!=='undefined') module.exports=pond;
