'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const pond = require('./pond');

function duel() {
  const game={players:[{socket:{},wins:0},{socket:{},wins:0}],round:0};
  pond.startRound(game);
  game.phase='play';
  game.fish=[];
  return game;
}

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

function launch(game,fish) {
  game.fish=fish.map(([letter,kind],id)=>({
    id,letter,kind,lane:id,x:pond.tips[0],y:340+id*56,depth:340+id*56,
    speed:0,direction:1,spawnAt:0
  }));
  assert.equal(pond.cast(game,0,7,0),true);
}

function land(game) {
  for(let i=0;i<100 && game.players[0].cast;i++) pond.update(game,1/60);
  assert.equal(game.players[0].cast,null);
}

test('the automatic return lands three different letters and counts a gold fish twice',()=>{
  const game=duel();
  const player=game.players[0];
  launch(game,[['s',2],['s',0],['i',0],['h',1],['f',0]]);
  land(game);
  assert.equal(player.points,50);
  assert.deepEqual(player.letters,[false,true,true,true]);
  assert.equal(player.event.catch.length,3);
  assert.equal(player.index,3);
  launch(game,[['f',0]]);
  land(game);
  assert.equal(player.points,75);
  assert.equal(player.event.complete,true);
  assert.equal(player.index,0);
  assert.equal(game.phase,'play');
});

test('a second tap turns the hook around early and ignores stale commands',()=>{
  const game=duel();
  launch(game,[['f',0],['i',1]]);
  const player=game.players[0];
  for(let i=0;i<40 && !player.cast.catch.length;i++) pond.update(game,1/60);
  assert.equal(player.cast.catch.length,1);
  assert.equal(pond.pull(game,0,6),false);
  assert.equal(pond.pull(game,0,7),true);
  assert.equal(pond.pull(game,0,7),false);
  const before=player.cast.length;
  pond.update(game,1/60);
  assert(player.cast.length<before);
  land(game);
  assert.equal(player.points,10);
  assert(game.t<.6);
});

test('an automatic return keeps moving through a catch on the way up',()=>{
  const game=duel();
  launch(game,[['h',0]]);
  const player=game.players[0];
  player.cast.down=false;
  player.cast.length=130;
  pond.update(game,1/60);
  assert.equal(player.cast.catch.length,1);
  const before=player.cast.length;
  pond.update(game,1/60);
  assert(player.cast.length<before);
  land(game);
  assert.equal(player.points,10);
});

test('a wrong-only cast loses five points once and can immediately cast again',()=>{
  const game=duel();
  launch(game,[['p',0],['m',1]]);
  land(game);
  assert.equal(game.players[0].points,-5);
  assert.equal(pond.cast(game,0,8),true);
});

test('the clock awards a lead or sends a tie to the next correct catch',()=>{
  const game=duel();
  game.t=pond.roundTime;
  game.players[1].index=1;
  game.players[1].points=0;
  game.players[0].points=-5;
  pond.update(game,1/60);
  assert.equal(game.winner,1);
  assert.equal(game.phase,'round');
  const tied=duel();
  tied.t=pond.roundTime;
  pond.update(tied,1/60);
  assert.equal(tied.overtime,true);
  tied.players[0].cast={seq:1,catch:[{letter:'f'}],bite:tied.t-1,length:pond.rest+1,angle:0,down:false};
  pond.update(tied,1/60);
  assert.equal(tied.winner,0);
  assert.equal(tied.players[0].points,10);
  assert.equal(tied.players[0].event.delta,10);
  assert.equal(tied.phase,'round');
});

test('the earlier hook takes a contested fish even when both reach it in the same tick',()=>{
  const player=()=>({socket:{},wins:0,index:0});
  const game={players:[player(),player()],round:0};
  pond.startRound(game);
  game.phase='play';
  const angle=.72;
  const x=640;
  const distance=(x-pond.tips[0])/Math.sin(angle);
  const {y}=pond.hook(0,angle,distance);
  game.fish=[{id:0,x,y,depth:y,lane:0,letter:'s',kind:0,speed:0,direction:1,spawnAt:0}];
  game.players[0].cast={seq:1,angle,length:distance-40,down:true,catch:[],at:-pond.castDelay};
  game.players[1].cast={seq:2,angle:-angle,length:distance-35,down:true,catch:[],at:-pond.castDelay};
  pond.update(game,1/60);
  assert.equal(game.players[0].cast.catch.length,0);
  assert.equal(game.players[1].cast.catch[0].letter,'s');
  assert(game.fish[0].spawnAt>game.t);
  assert.equal(game.players[0].cast.contested,true);
  const length=game.players[1].cast.length;
  pond.update(game,1/60);
  assert(game.players[1].cast.length>length);
  assert.equal(pond.pull(game,1,2),true);
  for (let i=0;i<8;i++) pond.update(game,1/60);
  assert(game.players[1].cast.length<length);
});

test('an absent opponent freezes the pond clock and keeps the hooks in place',()=>{
  const game={phase:'play',t:3,players:[{socket:{},cast:{length:140}},{socket:null}]};
  pond.update(game,1/60);
  assert.equal(game.t,3);
  assert.equal(game.players[0].cast.length,140);
});
