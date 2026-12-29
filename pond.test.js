'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const pond = require('./pond');

test('the earlier hook takes a contested fish even when both reach it in the same tick',()=>{
  const player=()=>({socket:{},wins:0,index:0});
  const game={players:[player(),player()],round:0};
  pond.startRound(game);
  game.phase='play';
  const angle=.72;
  const x=640;
  const distance=(x-pond.tips[0])/Math.sin(angle);
  const {y}=pond.hook(0,angle,distance);
  game.fish=[{id:0,x,y,depth:y,letter:'s',kind:0,speed:0,direction:1,spawnAt:0}];
  game.players[0].cast={angle,length:distance-40,down:true,fish:null,at:0};
  game.players[1].cast={angle:-angle,length:distance-35,down:true,fish:null,at:0};
  pond.update(game,1/60);
  assert.equal(game.players[0].cast.fish,null);
  assert.equal(game.players[1].cast.fish.letter,'s');
  assert(game.fish[0].spawnAt>game.t);
  assert.equal(game.players[0].cast.contested,true);
  const length=game.players[1].cast.length;
  pond.update(game,1/60);
  assert.equal(game.players[1].cast.length,length);
  for (let i=0;i<8;i++) pond.update(game,1/60);
  assert(game.players[1].cast.length<length);
});

test('an absent opponent freezes the pond clock and keeps the hooks in place',()=>{
  const game={phase:'play',t:3,players:[{socket:{},cast:{length:140}},{socket:null}]};
  pond.update(game,1/60);
  assert.equal(game.t,3);
  assert.equal(game.players[0].cast.length,140);
});
