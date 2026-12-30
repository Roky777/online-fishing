'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const pond = require('./pond');

function duel() {
  const game={players:[{socket:{},wins:0},{socket:{},wins:0}],round:0};
  pond.startRound(game);
  game.phase='play';
  game.fish=[];
  game.hazards=[];
  return game;
}

test('a tornado slows the duel, frees the same fish, and briefly locks the rival',()=>{
  const game=duel();
  const rival=game.players[1];
  const fish={id:0,letter:game.word,speed:155,kind:0};
  rival.cast={seq:3,fish,angle:-.6,length:360,at:-.5,bite:0,down:false};
  assert.equal(pond.strike(game,0,2),false);
  assert(pond.strike(game,0,3));
  assert.equal(pond.strike(game,0,3),false);
  for(let i=0;i<18;i++) pond.update(game,1/60);
  assert(game.t<.2);
  assert.equal(rival.cast.fish,fish);
  for(let i=0;i<42;i++) pond.update(game,1/60);
  assert.equal(game.storm.result,'freed');
  assert.equal(game.fish[0],fish);
  assert.equal(rival.wins,0);
  assert.equal(pond.cast(game,1,4,0),false);
  for(let i=0;i<60;i++) pond.update(game,1/60);
  assert(pond.cast(game,1,4,0));
  assert.equal(pond.strike(game,0,4),false);
  pond.startRound(game);
  assert.equal(game.players[0].spent,false);
});

test('a gold reel and an early pullback can each defend against a strike',()=>{
  for (const hooked of [true,false]) {
    const game=duel();
    const rival=game.players[0];
    rival.cast={seq:8,angle:.5,length:hooked?390:65,at:-.6,down:!hooked};
    if (hooked) Object.assign(rival.cast,{fish:{id:0,letter:game.word},bite:0});
    assert(pond.strike(game,1,8));
    for(let i=0;i<36;i++) pond.update(game,1/60);
    assert(hooked?pond.reel(game,0,8):pond.pull(game,0,8));
    for(let i=0;i<18;i++) pond.update(game,1/60);
    assert.equal(game.storm.result,'blocked');
    assert.equal(rival.stunned,0);
  }
});

test('the server uses the released angle and rejects invalid directions',()=>{
  const game=duel();
  for (const angle of [null,NaN,Infinity,'0',-1,1]) {
    assert.equal(pond.cast(game,0,1,angle),false);
  }
  const angle=pond.aim(120,280);
  assert.equal(pond.cast(game,0,2,angle),true);
  assert.equal(game.players[0].cast.angle,angle);
  pond.update(game,1/60);
  assert.equal(game.players[0].cast.length,pond.rest);
  assert.equal(pond.cast(game,0,3,0),false);
  assert.equal(pond.aim(-500,1),-pond.maxAngle);
});

test('one letter and one fish remain in play until a boat lands it',()=>{
  const game=duel();
  const letter=game.word;
  const player=game.players[0];
  game.fish=[{id:0,letter,x:407,y:520,direction:1,kind:0,spawnAt:0,speed:0}];
  assert(pond.cast(game,0,1,0));
  for(let i=0;i<60 && !player.cast?.fish;i++) pond.update(game,1/60);
  assert.equal(game.fish.length,0);
  assert.equal(player.cast.fish.letter,letter);
  assert.equal(player.wins,0);
  for(let i=0;i<120 && game.phase==='play';i++) pond.update(game,1/60);
  assert.equal(player.wins,1);
  assert.equal(game.phase,'round');
  for(let i=0;i<60;i++) pond.update(game,1/60);
  assert.equal(game.phase,'countdown');
  assert.equal(game.fish.length,1);
  assert.equal(game.fish[0].letter,letter);
  assert.equal(player.wins,1);
  for (const digit of [3,2,1]) {
    assert.equal(Math.ceil(game.left),digit);
    assert.equal(pond.cast(game,0,2,0),false);
    for(let i=0;i<50;i++) pond.update(game,1/60);
  }
  for(let i=0;i<2;i++) pond.update(game,1/60);
  assert.equal(game.phase,'play');
  assert.equal(pond.cast(game,0,2,0),true);
});

test('a direct collision frees a hooked fish and rebounds both casts',()=>{
  const game=duel();
  const angle=.7;
  const length=233/Math.sin(angle);
  const [a,b]=game.players;
  a.cast={seq:1,angle,length,at:-1,down:false,fish:{id:0,letter:game.word,speed:150,kind:0}};
  b.cast={seq:2,angle:-angle,length,at:-1,down:true};
  pond.update(game,1/60);
  assert.equal(game.collision.type,'bump');
  assert.equal(game.collision.freed,true);
  assert.equal(game.fish.length,1);
  assert.equal(a.cast.fish,null);
  assert.equal(b.cast.down,false);
  assert.equal(a.wins,0);
  for(let i=0;i<60;i++) pond.update(game,1/60);
  assert.equal(a.cast,null);
  assert.equal(b.cast,null);
  assert.equal(game.fish.length,1);
});

test('crossed lines knot even when the hooks are far apart',()=>{
  const game=duel();
  const [a,b]=game.players;
  a.cast={seq:1,angle:.74,length:440,at:-1,down:true};
  b.cast={seq:2,angle:-.74,length:440,at:-1,down:true};
  pond.update(game,1/60);
  assert.equal(game.collision.type,'knot');
  assert.equal(game.collision.x,640);
  const length=a.cast.length;
  for(let i=0;i<20;i++) pond.update(game,1/60);
  assert.equal(a.cast.length,length);
  assert.equal(pond.pull(game,0,1),false);
  for(let i=0;i<45;i++) pond.update(game,1/60);
  assert.equal(a.cast,null);
  assert.equal(b.cast,null);
});

test('early pull works once and a third landing wins the match',()=>{
  const game=duel();
  const player=game.players[1];
  assert(pond.cast(game,1,3,0));
  for(let i=0;i<16;i++) pond.update(game,1/60);
  assert.equal(pond.pull(game,1,2),false);
  assert.equal(pond.pull(game,1,3),true);
  assert.equal(pond.pull(game,1,3),false);
  player.wins=2;
  player.cast.fish={letter:game.word,kind:0};
  for(let i=0;i<15;i++) pond.update(game,1/60);
  assert.equal(game.phase,'finished');
  assert.equal(game.winner,1);
  assert.equal(player.wins,3);
  const lastLetter=game.word;
  pond.startRound(game);
  assert.equal(player.wins,0);
  assert.equal(game.fish.length,1);
  assert.notEqual(game.word,lastLetter);
});

test('hooking a bystander gives the rival one point and clears the casts',()=>{
  for (const kind of [1,2,3,4]) {
    const game=duel();
    game.hazards=[{id:10,kind,x:407,y:340,depth:340,speed:0,direction:1,lo:200,hi:760,phase:0,turnIn:5}];
    assert(pond.cast(game,0,1,0));
    for(let i=0;i<40;i++) pond.update(game,1/60);
    assert.equal(game.foul.seat,0);
    assert.equal(game.winner,1);
    assert.equal(game.players[1].wins,1);
    assert.equal(game.players[0].wins,0);
    assert.equal(game.players[0].cast,null);
  }
});

test('bystanders move during the countdown but the target stays ready for both players',()=>{
  const game=duel();
  pond.startRound(game);
  const initial=game.hazards.map(a=>a.x);
  for(let frame=0;frame<140;frame++) {
    pond.update(game,1/60);
    for(const animal of game.hazards) {
      assert(animal.y>325 && animal.y<628);
      if (animal.kind===1) assert(animal.x<=499 || animal.x>=781);
    }
  }
  assert.equal(game.phase,'countdown');
  assert.equal(game.fish[0].x,640);
  assert.notDeepEqual(game.hazards.map(a=>a.x),initial);
  assert.equal(pond.cast(game,0,1,.4),false);
});

test('an absent opponent freezes the pond clock and keeps the hooks in place',()=>{
  const game={phase:'play',t:3,players:[{socket:{},cast:{length:140}},{socket:null}]};
  pond.update(game,1/60);
  assert.equal(game.t,3);
  assert.equal(game.players[0].cast.length,140);
});

test('a well timed pull beats the automatic reel and can only be used once',()=>{
  const game=duel();
  const player=game.players[0];
  player.cast={seq:1,angle:.55,length:300,at:-1,down:false,fish:{id:0,letter:game.word},bite:0};
  game.t=.51;
  assert.equal(pond.reelRate(player.cast,game.t),pond.tug.slow);
  assert.equal(pond.reel(game,0,2),false);
  assert.equal(pond.reel(game,0,1),true);
  assert.equal(pond.reel(game,0,1),false);
  assert.equal(pond.reelRate(player.cast,game.t),pond.tug.fast);
  for (let i=0;i<20 && game.phase==='play';i++) pond.update(game,1/60);
  assert.equal(player.wins,1);
});

test('early pulls slip and late network reports have bounded timing compensation',()=>{
  const game=duel();
  const fish={id:0,letter:game.word};
  game.t=.12;
  game.players[0].cast={seq:1,fish,bite:0};
  assert.equal(pond.reel(game,0,1,5),true);
  assert.equal(game.players[0].cast.yank.good,false);
  game.t=.91;
  game.players[0].cast={seq:2,fish,bite:0};
  assert.equal(pond.reel(game,0,2,.76),true);
  assert.equal(game.players[0].cast.yank.good,true);
  game.t=pond.tug.end+.2;
  game.players[0].cast={seq:3,fish,bite:0};
  assert.equal(pond.reel(game,0,3,.55),false);
  assert.equal(pond.reelRate(game.players[0].cast,game.t),pond.tug.steady);
});
