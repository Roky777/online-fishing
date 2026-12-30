'use strict';

const lakeSound = (() => {
  let context, bus, noise, music, track;
  let output;
  const sides=[];
  let on=true;
  let rate=1;
  function tempo(value) {
    rate=value;
    if (track && track.playbackRate!==rate) track.playbackRate=rate;
  }
  function wake() {
    const Audio=window.AudioContext||window.webkitAudioContext;
    if (!on || !Audio) return;
    if (!context) {
      context=new Audio();
      track=new window.Audio('Last_Stand_at_Sunset.mp3');
      track.loop=true;
      track.playbackRate=rate;
      track.preservesPitch=true;
      music=context.createGain();
      music.gain.value=.23;
      context.createMediaElementSource(track).connect(music).connect(context.destination);
      document.addEventListener('visibilitychange',()=>{
        if (document.hidden) track.pause();
        else if (on) track.play().catch(()=>{});
      });
      bus=context.createGain();
      bus.gain.value=.65;
      const limiter=context.createDynamicsCompressor();
      limiter.threshold.value=-12;
      limiter.ratio.value=5;
      limiter.attack.value=.003;
      limiter.release.value=.12;
      bus.connect(limiter).connect(context.destination);
      if (context.createStereoPanner) {
        for(const pan of [-.64,.64]) {
          const channel=context.createStereoPanner();
          channel.pan.value=pan;
          channel.connect(bus);
          sides.push(channel);
        }
      }
      noise=context.createBuffer(1,context.sampleRate,context.sampleRate);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
    }
    if (context.state==='suspended') context.resume().catch(()=>{});
    if (track.paused && !document.hidden) track.play().catch(()=>{});
  }
  function enable(value) {
    on=value;
    if (music) music.gain.setTargetAtTime(on ? .23 : 0,context.currentTime,.025);
    if (bus) bus.gain.setTargetAtTime(on ? .65 : 0,context.currentTime,.015);
    if (on) wake();
    else track?.pause();
  }
  function rustle({from,to,volume,duration,band=.65},when=0) {
    const at=context.currentTime+when;
    const sample=context.createBufferSource();
    sample.buffer=noise;
    const filter=context.createBiquadFilter();
    filter.type='bandpass';
    filter.Q.value=band;
    filter.frequency.setValueAtTime(from,at);
    filter.frequency.exponentialRampToValueAtTime(to,at+duration);
    const env=context.createGain();
    env.gain.setValueAtTime(.0001,at);
    env.gain.exponentialRampToValueAtTime(volume,at+Math.min(.038,duration*.23));
    env.gain.exponentialRampToValueAtTime(.0001,at+duration);
    sample.connect(filter).connect(env).connect(output);
    sample.start(at,Math.random()*.35);
    sample.stop(at+duration);
  }
  function ping(from,to,volume,duration,when=0) {
    const at=context.currentTime+when;
    const oscillator=context.createOscillator();
    const env=context.createGain();
    oscillator.type='sine';
    oscillator.frequency.setValueAtTime(from,at);
    oscillator.frequency.exponentialRampToValueAtTime(to,at+duration*.87);
    env.gain.setValueAtTime(.0001,at);
    env.gain.exponentialRampToValueAtTime(volume,at+.009);
    env.gain.exponentialRampToValueAtTime(.0001,at+duration);
    oscillator.connect(env).connect(output);
    oscillator.start(at);
    oscillator.stop(at+duration);
  }
  function play(cue,intensity=1,side) {
    if (!on || context?.state!=='running' || document.hidden) return;
    output=sides[side]||bus;
    if (cue==='aim') {
      ping(390,570,.09,.13);
      rustle({from:1900,to:4400,volume:.1,duration:.12,band:2});
    }
    if (cue==='ready') {
      ping(610,920,.1,.1);
      ping(1060,1370,.08,.15,.06);
    }
    if (cue==='finish') {
      ping(146,53,.32,.38);
      rustle({from:2100,to:400,volume:.26,duration:.4});
      ping(880,880,.15,.46,.14);
      ping(1320,1320,.12,.52,.25);
    }
    if (cue==='tick') {
      const frequency=[0,740,555,440][intensity];
      ping(frequency,frequency*.99,.21,.22);
      ping(frequency*2,frequency*1.98,.067,.16,.018);
      rustle({from:1900,to:350,volume:.12,duration:.09});
    }
    if (cue==='go') {
      ping(168,61,.34,.28);
      ping(880,880,.18,.23);
      ping(1320,1290,.13,.26,.07);
      rustle({from:630,to:3020,volume:.21,duration:.24});
    }
    if (cue==='foul') {
      ping(155,68,.22,.25);
      rustle({from:2500,to:600,volume:.19,duration:.21});
      ping(560,390,.16,.15);
      ping(330,220,.15,.22,.14);
    }
    if (cue==='clash') {
      ping(165,108,.19,.14);
      ping(990,640,.12,.16);
      ping(1640,1140,.064,.2,.025);
      rustle({from:1800,to:700,volume:.22,duration:.18});
    }
    if (cue==='tangle') {
      ping(520,360,.12,.12);
      ping(440,620,.11,.15,.10);
      rustle({from:850,to:380,volume:.18,duration:.24,band:1.6});
    }
    if (cue==='boost') {
      rustle({from:450,to:3600,volume:.23,duration:.22});
      ping(475,920,.14,.16);
    }
    if (cue==='tight') {
      ping(210,82,.28*intensity,.2);
      rustle({from:680,to:3300,volume:.27*intensity,duration:.38,band:2.6});
      ping(870,1660,.09*intensity,.31,.06);
      rustle({from:2100,to:4300,volume:.19*intensity,duration:.2,band:1.3});
      ping(690,1000,.14*intensity,.17);
    }
    if (cue==='reelWindow') ping(810,920,.085,.095);
    if (cue==='windup') {
      rustle({from:290,to:2200,volume:.3,duration:.56,band:1.6});
      ping(205,580,.11,.49);
      music.gain.setTargetAtTime(.08,context.currentTime,.04);
      music.gain.setTargetAtTime(.23,context.currentTime+.55,.18);
    }
    if (cue==='storm') {
      ping(88,46,.23,.43);
      rustle({from:5000,to:950,volume:.21,duration:.45,band:1.7},.06);
      ping(145,52,.3,.42);
      rustle({from:3400,to:280,volume:.4,duration:.62});
      rustle({from:1600,to:460,volume:.2,duration:.32},.15);
      ping(490,170,.13,.19,.1);
    }
    if (cue==='block') {
      ping(910,780,.2,.22);
      ping(1500,1460,.13,.28,.06);
    }
    if (cue==='slip') {
      rustle({from:1350,to:350,volume:.14*intensity,duration:.24});
      ping(320,206,.12*intensity,.2);
    }
    if (cue==='bite'||cue==='round') {
      const now=context.currentTime;
      music.gain.cancelScheduledValues(now);
      music.gain.setTargetAtTime(.075,now,.02);
      music.gain.setTargetAtTime(.23,now+.42,.25);
    }
    if (cue==='wash') rustle({from:330,to:210,volume:.065,duration:.58});
    if (cue==='cast') {
      rustle({from:680,to:3100,volume:.33*intensity,duration:.23});
      rustle({from:4400,to:830,volume:.21*intensity,duration:.18,band:1.8},.1);
      ping(285,104,.21*intensity,.15,.04);
      ping(1430,980,.08*intensity,.085,.12);
    }
    if (cue==='splash' || cue==='escape') {
      rustle({from:1350,to:320,volume:(cue==='escape' ? .38 : .31)*intensity,duration:.32,band:.84});
      ping(260,107,.16*intensity,.14);
      ping(460,680,.075*intensity,.1,.093);
    }
    if (cue==='reel') {
      rustle({from:3050,to:1250,volume:.18*intensity,duration:.038,band:2.2});
      ping(1070,540,.067*intensity,.038);
    }
    if (cue==='bite') {
      ping(180,74,.33*intensity,.22);
      ping(860,440,.12*intensity,.11,.03);
      rustle({from:800,to:420,volume:.25*intensity,duration:.123});
      const pitch=260+intensity*130;
      ping(pitch,pitch*1.4,.13*intensity,.15);
    }
    if (cue==='catch') {
      ping(240,90,.23*intensity,.24);
      rustle({from:3400,to:1200,volume:.2*intensity,duration:.25},.16);
      const gain=Math.min(1,intensity);
      ping(640,605,.17*gain,.24);
      ping(1020,945,.095*gain,.18,.034);
      ping(1290,1265,.06*gain,.21,.14);
      if (intensity>=2) ping(1270,1260,.11,.21,.096);
      if (intensity>=3) ping(1560,1525,.10,.3,.18);
    }
    if (cue==='round') {
      ping(520,511,.15,.30);
      ping(770,762,.13,.29,.083);
      ping(1040,1025,.12,.31,.16);
    }
  }
  return {wake,enable,play,tempo};
})();
