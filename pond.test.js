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

function bite(game,letter='f',kind=0) {
  const player=game.players[0];
  player.cast={seq:7,fish:{letter,kind},bite:0,length:210,initialLength:210,angle:0,down:false,
    fight:true,progress:0,tension:0,held:false};
  return player;
}

test('holding through a surge breaks the line without crediting a letter',()=>{
  const game=duel();
  const player=bite(game);
  assert.equal(pond.reel(game,0,6,true),false);
  assert.equal(pond.reel(game,0,7,true),true);
  for(let i=0;i<90;i++) pond.update(game,1/60);
  assert.equal(player.event.escaped,true);
  assert.equal(player.points,0);
  assert.equal(player.index,0);
});

test('letting go on red lands a gold fish out of order and a full word pays a bonus',()=>{
  const game=duel();
  const player=bite(game,'s',2);
  for(let i=0;i<240 && player.cast;i++) {
    pond.reel(game,0,7,!player.cast.surge);
    pond.update(game,1/60);
  }
  assert.equal(player.points,20);
  assert.deepEqual(player.letters,[false,false,true,false]);
  player.letters=[true,true,true,false];
  player.index=3;
  player.cast={seq:8,fish:{letter:'h',kind:0},bite:game.t-1,length:pond.rest+1,angle:0,down:false};
  pond.update(game,1/60);
  assert.equal(player.points,45);
  assert.equal(player.event.complete,true);
  assert.equal(player.index,0);
  assert.equal(game.phase,'play');
});

test('a wrong letter costs points and briefly locks out the next cast',()=>{
  const game=duel();
  const player=game.players[0];
  player.cast={seq:1,fish:{letter:'p'},bite:0,length:pond.rest+1,angle:0,down:false};
  game.t=.3;
  assert.equal(pond.reel(game,0,1,true),false);
  pond.update(game,1/60);
  assert.equal(player.index,0);
  assert.equal(player.points,-5);
  assert.equal(player.event.delta,-5);
  assert.equal(pond.cast(game,0,2),false);
  game.t=player.cooldown;
  assert.equal(pond.cast(game,0,3),true);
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
  tied.players[0].cast={seq:1,fish:{letter:'f'},bite:tied.t-1,length:pond.rest+1,angle:0,down:false};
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
  game.players[0].cast={seq:1,angle,length:distance-40,down:true,fish:null,at:-pond.castDelay};
  game.players[1].cast={seq:2,angle:-angle,length:distance-35,down:true,fish:null,at:-pond.castDelay};
  pond.update(game,1/60);
  assert.equal(game.players[0].cast.fish,null);
  assert.equal(game.players[1].cast.fish.letter,'s');
  assert(game.fish[0].spawnAt>game.t);
  assert.equal(game.players[0].cast.contested,true);
  const length=game.players[1].cast.length;
  pond.update(game,1/60);
  assert.equal(game.players[1].cast.length,length);
  assert.equal(pond.reel(game,1,2,true),true);
  for (let i=0;i<8;i++) pond.update(game,1/60);
  assert(game.players[1].cast.length<length);
});

test('an absent opponent freezes the pond clock and keeps the hooks in place',()=>{
  const game={phase:'play',t:3,players:[{socket:{},cast:{length:140}},{socket:null}]};
  pond.update(game,1/60);
  assert.equal(game.t,3);
  assert.equal(game.players[0].cast.length,140);
});
