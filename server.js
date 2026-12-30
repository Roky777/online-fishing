'use strict';

const http = require('node:http');
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {randomBytes} = require('node:crypto');
const {WebSocketServer,WebSocket} = require('ws');
const pond = require('./pond');

const files = new Map([
  ['/','index.html'],['/index.html','index.html'],['/battle.css','battle.css'],
  ['/battle.js','battle.js'],['/pond.js','pond.js'],['/lake-sound.js','lake-sound.js'],
  ['/fishing-sea.webp','fishing-sea.webp'],['/fishing-parts.webp','fishing-parts.webp'],
  ['/pilots.webp','pilots.webp'],['/pilots-hd.webp','pilots-hd.webp'],['/arena.webp','arena.webp'],
  ['/throw.webp','throw.webp'],
  ['/reef.webp','reef.webp'],['/isles.webp','isles.webp'],
  ['/creatures.webp','creatures.webp'],['/sunfish.webp','sunfish.webp'],
  ['/arena.mp3','arena.mp3'],['/water.js','water.js'],['/lake-effects.js','lake-effects.js'],
  ['/Last_Stand_at_Sunset.mp3','Last_Stand_at_Sunset.mp3']
]);
for (const name of ['deck-card','deck-card-compact','score-blue','score-rose','button-gold','button-gold-wide',
    'button-blue','button-blue-small','button-teal','input-ivory']) {
  const file=`ui-art/${name}.webp`;
  files.set(`/${file}`,file);
}
const types = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',webp:'image/webp',mp3:'audio/mpeg'};
const cache = new Map();
const server = http.createServer(async (req,res)=>{
  const file = files.get(req.url?.split('?')[0]);
  if (!file || !['GET','HEAD'].includes(req.method)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const editable=/\.(html|js|css)$/.test(file);
    if (!editable && !cache.has(file)) cache.set(file,await readFile(join(__dirname,file)));
    const body=editable?await readFile(join(__dirname,file)):cache.get(file);
    res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)],'Content-Length':body.length,
      'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:body);
  } catch {
    res.writeHead(500).end('Game file missing');
  }
});
const sockets = new WebSocketServer({noServer:true,maxPayload:1024,
  perMessageDeflate:{threshold:256,concurrencyLimit:6}});
server.on('upgrade',(req,socket,head)=>{
  const origin=req.headers.origin;
  const allowed=origin && (origin===process.env.PAGES_ORIGIN ||
    ['http://','https://'].some(scheme=>origin===scheme+req.headers.host));
  if (req.url!=='/match' || !allowed) {
    socket.destroy();
    return;
  }
  sockets.handleUpgrade(req,socket,head,client=>sockets.emit('connection',client));
});

const rooms = new Map();
const grace = 30000;
const maxIdle = 15*60*1000;
let queue;

function send(socket,data) {
  if (socket?.readyState===WebSocket.OPEN && socket.bufferedAmount<128000) socket.send(JSON.stringify(data));
}

function addPlayer(room,socket) {
  const seat=room.players.length;
  const p={token:randomBytes(24).toString('base64url'),socket,ready:false,wins:0,cast:null,event:null,seen:Date.now()};
  room.players.push(p);
  attach(room,seat,socket);
}

function attach(room,seat,socket) {
  const p=room.players[seat];
  socket.room=room;
  socket.seat=seat;
  p.socket=socket;
  p.until=null;
  p.seen=Date.now();
  send(socket,{type:'seat',seat,room:room.code,token:p.token,quick:room.quick});
}

function createRoom(quick) {
  let code;
  do { code=randomBytes(3).toString('hex').toUpperCase(); } while(rooms.has(code));
  const room={code,quick,phase:'lobby',players:[],round:0,offset:Math.floor(Math.random()*8),t:0,left:0,fish:[],word:'',winner:null};
  rooms.set(code,room);
  return room;
}

function leave(socket,expires=false) {
  if (queue===socket) queue=null;
  const room=socket.room;
  if (!room) return;
  const seat=socket.seat;
  const p=room.players[seat];
  socket.room=null;
  if (p.socket!==socket) return;
  p.socket=null;
  p.until=expires ? Date.now()+grace : Date.now();
}

sockets.on('connection',socket=>{
  socket.alive=true;
  socket.on('pong',()=>{socket.alive=true;});
  socket.on('error',()=>socket.terminate());
  socket.on('close',()=>leave(socket,true));
  socket.on('message',raw=>{
    let data;
    try { data=JSON.parse(raw); } catch { return; }
    if (!data || typeof data.type!=='string') return;
    const now=Date.now();
    if (data.type==='aim') {
      const room=socket.room;
      if (room?.phase==='countdown' && Number.isFinite(data.angle) && Math.abs(data.angle)<=pond.maxAngle &&
          (!socket.lastAim || now-socket.lastAim>=45)) {
        room.players[socket.seat].angle=data.angle;
        socket.lastAim=now;
      }
      return;
    }
    if (socket.lastMessage && now-socket.lastMessage<28) return;
    socket.lastMessage=now;
    const room=socket.room;
    if (data.type==='leave') return leave(socket);
    if (room) {
      const p=room.players[socket.seat];
      p.seen=now;
      if (data.type==='ready' && ['lobby','finished'].includes(room.phase) && !room.forfeit) {
        p.ready=true;
        if (room.players.length===2 && room.players.every(seat=>seat.ready && seat.socket)) {
          room.players.forEach(seat=>{seat.ready=false;seat.wins=0;});
          room.round=0;
          room.winner=null;
          pond.startRound(room);
        }
      }
      if (data.type==='cast' && Number.isSafeInteger(data.seq) && room.players.every(p=>p.socket)) {
        const accepted=pond.cast(room,socket.seat,data.seq,data.angle);
        send(socket,{type:'cast',seq:data.seq,accepted});
      }
      if (data.type==='pull' && room.players.every(p=>p.socket)) pond.pull(room,socket.seat,data.seq);
      if (data.type==='strike' && room.players.every(p=>p.socket)) pond.strike(room,socket.seat,data.seq);
      if (data.type==='reel' && room.players.every(p=>p.socket)) {
        pond.reel(room,socket.seat,data.seq,Number.isFinite(data.at)?data.at:room.t);
      }
      return;
    }
    if (data.type==='hello') {
      if (queue===socket) queue=null;
      const existing=rooms.get(String(data.room||'').toUpperCase());
      if (data.token) {
        const seat=existing?.players.findIndex(p=>!p.socket && p.until>now && p.token===data.token);
        if (seat>=0) return attach(existing,seat,socket);
        return send(socket,{type:'problem',message:'Your reconnect window has ended. Start a new match.'});
      }
      if (!existing || existing.quick || existing.players.length>=2 || existing.phase!=='lobby') {
        return send(socket,{type:'problem',message:'That room is full or closed. Check the code or create a new room.'});
      }
      return addPlayer(existing,socket);
    }
    if (data.type==='create') {
      if (queue===socket) queue=null;
      if (rooms.size>=256) return send(socket,{type:'problem',message:'The lake is full. Try again shortly.'});
      return addPlayer(createRoom(false),socket);
    }
    if (data.type==='quick') {
      if (queue===socket) return;
      if (rooms.size>=256) return send(socket,{type:'problem',message:'The lake is full. Try again shortly.'});
      if (queue?.readyState===WebSocket.OPEN) {
        const fresh=createRoom(true);
        addPlayer(fresh,queue);
        addPlayer(fresh,socket);
        queue=null;
        pond.startRound(fresh);
      } else {
        queue=socket;
        send(socket,{type:'queued'});
      }
    }
  });
});

function state(room) {
  return {type:'state',phase:room.phase,t:room.t,left:Math.max(0,room.left),round:room.round,
    arena:true,manualAim:true,duel:true,chain:true,single:true,tug:true,castDelay:pond.castDelay,collision:room.collision,
    word:room.word,winner:room.winner,forfeit:!!room.forfeit,
    fish:room.fish,foul:room.foul,storm:room.storm,powers:true,
    hazards:room.hazards?.map(({id,kind,x,y,direction,speed})=>({id,kind,x,y,direction,speed})),
    players:room.players.map(({ready,socket,until,wins,cast,event,angle,spent,stunned})=>
      ({ready,online:!!socket,until,wins,cast,event,angle,spent,stunned}))};
}

let last=performance.now();
let carry=0;
let lastSnapshot=0;
setInterval(()=>{
  const now=Date.now();
  const tick=performance.now();
  carry+=Math.min(.12,(tick-last)/1000);
  last=tick;
  while (carry>=1/60) {
    for (const room of rooms.values()) pond.update(room,1/60);
    carry-=1/60;
  }
  if (tick-lastSnapshot<64) return;
  lastSnapshot=tick;
  for (const [code,room] of rooms) {
    const connected=room.players.filter(p=>p.socket);
    if (!connected.length && room.players.every(p=>p.until<=now)) {
      rooms.delete(code);
      continue;
    }
    const gone=room.players.findIndex(p=>!p.socket && p.until<=now);
    if (gone>=0 && !room.forfeit) {
      room.forfeit=true;
      if (room.phase!=='finished') room.winner=room.phase==='lobby'?null:1-gone;
      room.phase='finished';
    }
    if (room.phase==='lobby' && room.players.every(p=>now-p.seen>maxIdle)) {
      for (const p of connected) p.socket.close(1000,'Room idle');
      rooms.delete(code);
      continue;
    }
    const snapshot=state(room);
    for (const p of connected) send(p.socket,snapshot);
  }
},1000/60);

setInterval(()=>{
  for (const socket of sockets.clients) {
    if (!socket.alive) socket.terminate();
    else {
      socket.alive=false;
      socket.ping();
    }
  }
},5000);

const port=Number(process.env.PORT)||8765;
server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log('Sparky Fishing Battle · http://localhost:'+port));
