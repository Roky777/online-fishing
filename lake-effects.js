'use strict';

function createLakeEffects(ctx,reduced) {
  const sprays=[];
  const kicks=[null,null];
  let reward=null;
  const colors={
    splash:['#f1fbff','#8bdff9'], bite:['#fff5ae','#a4f3fa'],
    bump:['#fff1ae','#ffa94d'], knot:['#7ce4ff','#ffafca'],
    foul:['#ffe9bf','#ff8e79'], score:['#fff6bc','#ffbc4e']
  };
  const duration={splash:.48,bite:.35,bump:.39,knot:.48,foul:.52,score:.57};
  return {
    emit(type,x,y,at) {
      if (reduced) return;
      if (sprays.length>=10) sprays.shift();
      sprays.push({type,x,y,at});
    },
    kick(index,at,force) {
      if (!reduced) kicks[index]={at,force};
    },
    recoil(index,time) {
      const kick=kicks[index];
      if (!kick) return 0;
      const age=time-kick.at;
      if (age<0) return 0;
      if (age>=.45) {
        kicks[index]=null;
        return 0;
      }
      return Math.cos(age*26)*Math.exp(-age*12)*kick.force;
    },
    score(letter,x,y,target,at) {
      if (!reduced) reward={letter,x,y,target,at:at+.33};
    },
    reset() {
      sprays.length=0;
      kicks.fill(null);
      reward=null;
    },
    paint(time) {
      ctx.save();
      ctx.lineCap='round';
      for(let i=sprays.length-1;i>=0;i--) {
        const fx=sprays[i];
        const age=time-fx.at;
        const u=age/duration[fx.type];
        if (u>=1) {
          sprays.splice(i,1);
          continue;
        }
        if (u<0) continue;
        const [bright,shade]=colors[fx.type];
        const water=fx.type==='splash';
        const strength=fx.type==='score'?1.35:fx.type==='bite' ? .72 : 1;
        ctx.save();
        ctx.translate(fx.x,fx.y);
        for(let ring=0;ring<2;ring++) {
          const travel=Math.max(0,(u-ring*.12)/(1-ring*.12));
          const spread=(1-(1-travel)**2)*57*strength;
          ctx.globalAlpha=(1-travel)**2*.76;
          ctx.strokeStyle=ring?shade:bright;
          ctx.lineWidth=3.8*(1-travel)+.5;
          ctx.beginPath();
          ctx.ellipse(0,0,8+spread,5+spread*(water ? .27 : .74),0,0,Math.PI*2);
          ctx.stroke();
        }
        const count=fx.type==='score'?15:water?11:8;
        for(let n=0;n<count;n++) {
          const angle=water?Math.PI+(n+.5)*Math.PI/count:n*2.4;
          const speed=(.66+(n*7%11)/17)*103*strength;
          const dx=Math.cos(angle)*speed*u;
          const dy=Math.sin(angle)*speed*u+(water?74*u*u:0);
          ctx.globalAlpha=(1-u)*.9;
          ctx.strokeStyle=n%2?shade:bright;
          ctx.lineWidth=1.2+(1-u)*(n%3+1);
          ctx.beginPath();
          ctx.moveTo(dx*.82,dy*.82-(water?4:0));
          ctx.lineTo(dx,dy);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (reward && time>=reward.at) {
        const {letter,x,y,target,at}=reward;
        const u=(time-at)/.49;
        if (u>=1) reward=null;
        else {
          const progress=u*u*(3-2*u);
          const px=x+(target.x-x)*progress;
          const py=y+(target.y-y)*progress-Math.sin(u*Math.PI)*45;
          ctx.translate(px,py);
          ctx.scale(1-progress*.64,1-progress*.64);
          ctx.fillStyle='#fff1bc';
          ctx.strokeStyle='#e1a335';
          ctx.lineWidth=4;
          ctx.beginPath();
          ctx.arc(0,0,21,0,Math.PI*2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle='#193658';
          ctx.font='bold 28px Trebuchet MS, sans-serif';
          ctx.textAlign='center';
          ctx.textBaseline='middle';
          ctx.fillText(letter.toUpperCase(),0,1);
        }
      }
      ctx.restore();
    }
  };
}
