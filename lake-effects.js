'use strict';

function createLakeEffects(ctx,reduced) {
  const sprays=[];
  const kicks=[null,null];
  let reward=null;
  let burst=null;
  const power={splash:.35,bite:.54,bump:.92,knot:.75,foul:.8,score:1};
  const blurFrame=document.createElement('canvas');
  blurFrame.width=480;
  blurFrame.height=270;
  const blurCtx=blurFrame.getContext('2d');
  // Project a stack of rotating, tapered water ribbons around the hook.
  function vortex(x,y,age,power,sign) {
    const height=power*224;
    const width=power*114;
    const spin=age*sign*15;
    const light=ctx.createRadialGradient(x,y-42,6,x,y-42,160);
    light.addColorStop(0,'#b4ffffaa');
    light.addColorStop(.55,'#39faff55');
    light.addColorStop(1,'#47eaff00');
    ctx.fillStyle=light;
    ctx.fillRect(x-160,y-202,320,320);
    ctx.translate(x,y);
    for (const front of [false,true]) {
      for (let band=0;band<6;band++) {
        const phase=spin+band*1.8;
        const radius=width*(.25+.75*band/5);
        const base=-height*band/6;
        const water=ctx.createLinearGradient(-radius,0,radius,0);
        water.addColorStop(0,'#7deffb');
        water.addColorStop(.42,front?'#148bc7':'#13599e');
        water.addColorStop(.84,'#90fffb');
        water.addColorStop(1,'#e9ffff');
        ctx.fillStyle=water;
        ctx.globalAlpha=front ? .96 : .68;
        ctx.beginPath();
        for(let j=0;j<=24;j++) {
          const a=j*Math.PI/24;
          const px=Math.cos(a)*radius;
          const py=base+Math.sin(a)*(front?1:-1)*radius*.25+px*.12;
          if (j===0) ctx.moveTo(px,py);
          else ctx.lineTo(px,py);
          if(j===24) {
            for(let k=24;k>=0;k--) {
              const b=k*Math.PI/24;
              const bx=Math.cos(b)*radius;
              const by=base+Math.sin(b)*(front?1:-1)*radius*.25+bx*.12;
              ctx.lineTo(bx,by-(.65+.35*Math.cos(b*3+phase))*power*(20+band*3));
            }
          }
        }
        ctx.fill();
        ctx.strokeStyle='#f1ffff';
        ctx.lineWidth=2;
        ctx.beginPath();
        ctx.ellipse(0,base,radius,radius*.28,.12,phase,phase+1.9);
        ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
    for(let n=0;n<28;n++) {
      const u=(age*1.9+n*.137)%1;
      const angle=spin+n*2.4;
      const r=width*(.38+u);
      const px=Math.cos(angle)*r;
      const py=-u*height+Math.sin(angle)*r*.25;
      ctx.fillStyle=n%3?'#cbffff':'#fff6bc';
      ctx.beginPath();
      ctx.ellipse(px,py,2+3*(1-u),1.5+2*(1-u),angle,0,Math.PI*2);
      ctx.fill();
    }
  }
  function stormFx(storm,clock,cast,seat) {
    const incoming=storm.seat!==seat;
    const age=clock-storm.at;
    const after=clock-storm.impact;
    if (age<0 || after>.91) return;
    const live=!storm.result;
    const point=live && cast?.seq===storm.seq?pond.hook(1-storm.seat,cast.angle,cast.length):storm;
    const sign=storm.seat?-1:1;
    const u=Math.min(1,age/(storm.until-storm.at));
    const x=point.x;
    const y=Math.max(315,point.y);
    ctx.save();
    if (!reduced && live) {
      const origin=pond.tips[storm.seat];
      const progress=1-(1-u)**2;
      const path=new Path2D();
      path.moveTo(origin,201);
      path.quadraticCurveTo((origin+x)/2,142,x,y);
      ctx.lineCap='round';
      ctx.setLineDash([progress*690,900]);
      ctx.lineDashOffset=-Math.max(0,progress-.32)*690;
      for(const [width,color] of [[22,'#53ffff38'],[10,'#82fffec0'],[3,'#ffffed']]) {
        ctx.strokeStyle=color;
        ctx.lineWidth=width;
        ctx.stroke(path);
      }
      ctx.setLineDash([]);
    }
    if (!reduced && storm.result!=='blocked') {
      ctx.save();
      const power=live ? .22+.62*u : Math.max(0,1-after/.78);
      if (power>0 && (storm.hooked || storm.result==='freed')) vortex(x,y,age,power,sign);
      else if (power>0) {
        ctx.translate(x,y);
        ctx.scale(sign,1);
        ctx.rotate(-.25);
        for (let i=0;i<5;i++) {
          const spread=power*(62+i*11);
          const offset=Math.sin(age*20+i)*16;
          ctx.strokeStyle=i%2?'#83efff':'#e6ffff';
          ctx.lineWidth=3+power*4;
          ctx.beginPath();
          ctx.moveTo(-spread+offset,(i-2)*15);
          ctx.quadraticCurveTo(0,(i-2)*22-28,spread+offset,(i-2)*15);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (!live && !reduced && after<.56) {
      ctx.save();
      ctx.translate(x,y);
      ctx.globalAlpha=1-after/.56;
      for(let i=0;i<18;i++) {
        const angle=i*2.4;
        const r=40+after*(160+35*(i%5));
        ctx.fillStyle=i%2?'#faffff':'#8feaff';
        ctx.beginPath();
        ctx.ellipse(Math.cos(angle)*r,Math.sin(angle)*r+after*after*180,11-13*after,3,angle,0,Math.PI*2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.strokeStyle=live?'#ffde74':storm.result==='blocked'?'#ffe394':'#a3fbff';
    ctx.lineWidth=5;
    ctx.beginPath();
    ctx.arc(x,y,live?64:65+after*100,-Math.PI/2,Math.PI*2*(live?u:1)-Math.PI/2);
    ctx.stroke();
    const label=live?(incoming?(cast?.fish?'Reel on gold!':'Pull back!'):'Incoming!'):
      storm.result==='blocked'?'Blocked!':storm.result==='freed'?'Fish free!':'Gust hit!';
    ctx.font='bold 31px Trebuchet MS, sans-serif';
    ctx.textAlign='center';
    ctx.lineJoin='round';
    ctx.lineWidth=7;
    ctx.strokeStyle='#103858';
    ctx.fillStyle='#fff6b7';
    const labelY=Math.max(315,y-92);
    const labelX=Math.max(145,Math.min(1135,x+sign*155));
    ctx.strokeText(label,labelX,labelY);
    ctx.fillText(label,labelX,labelY);
    ctx.restore();
  }
  const colors={
    splash:['#f1fbff','#8bdff9'], bite:['#fff5ae','#a4f3fa'],
    bump:['#fff1ae','#ffa94d'], knot:['#7ce4ff','#ffafca'],
    foul:['#ffe9bf','#ff8e79'], score:['#fff6bc','#ffbc4e']
  };
  const duration={splash:.48,bite:.35,bump:.39,knot:.48,foul:.52,score:.57};
  return {
    speedTrail(point,angle,distance,side,boost,time) {
      ctx.save();
      ctx.translate(point.x,point.y);
      ctx.rotate(-angle);
      const length=Math.abs(distance);
      const sign=Math.sign(distance);
      const color=boost?'#ffda58':side?'#ff9ed3':'#77dcff';
      const fade=ctx.createLinearGradient(0,0,0,distance);
      fade.addColorStop(0,'#fffef2');
      fade.addColorStop(.27,color);
      fade.addColorStop(1,'#ffffff00');
      ctx.fillStyle=fade;
      for (let i=-2;i<=2;i++) {
        const x=i*(boost?12:6);
        const width=i===0?8:2;
        const far=distance*(.6+.4*Math.cos(i*1.9+time*15)**2);
        ctx.globalAlpha=i===0 ? .66 : .88;
        ctx.beginPath();
        ctx.moveTo(x-width,0);
        ctx.quadraticCurveTo(x-width*1.4,far*.25,x*1.45,far);
        ctx.quadraticCurveTo(x+width,far*.25,x+width,0);
        ctx.fill();
      }
      ctx.globalAlpha=.7;
      for (let i=0;i<9;i++) {
        const progress=(time*4+i*.36)%1;
        ctx.fillStyle=i%2?color:'#fff';
        ctx.beginPath();
        ctx.ellipse(Math.sin(i*7)*progress*24,sign*progress*length,2,5*(1-progress),0,0,Math.PI*2);
        ctx.fill();
      }
      ctx.restore();
    },
    accelerate(at,power) {
      if (reduced) return;
      if (burst && at-burst.at<.19 && burst.power>power) return;
      burst={at,power};
    },
    rush(time,viewport) {
      if (!burst) return;
      const age=time-burst.at;
      if (age<0 || age>.38) return;
      const strength=burst.power*(1-age/.38);
      const width=viewport.right-viewport.left;
      const height=viewport.bottom-viewport.top;
      if (strength>.24) {
        blurCtx.drawImage(ctx.canvas,0,0,blurFrame.width,blurFrame.height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(viewport.left,viewport.top,width,height);
        ctx.ellipse(640,365,470,285,0,0,Math.PI*2);
        ctx.clip('evenodd');
        ctx.translate(640,360);
        for(let pass=1;pass<=4;pass++) {
          const zoom=1+pass*.012*strength;
          ctx.globalAlpha=.18*strength;
          ctx.drawImage(blurFrame,-width*zoom/2,-height*zoom/2,width*zoom,height*zoom);
        }
        ctx.restore();
      }
      ctx.save();
      ctx.translate(640,360);
      ctx.globalAlpha=.82*strength;
      for(let i=0;i<24;i++) {
        const angle=i*2.4;
        const dx=Math.cos(angle);
        const dy=Math.sin(angle);
        const radius=Math.min((viewport.right-640)/Math.abs(dx),(viewport.bottom-360)/Math.abs(dy));
        const start=radius*(.66+age*.85);
        ctx.save();
        ctx.rotate(angle);
        const fade=ctx.createLinearGradient(start,0,start+radius*.34,0);
        fade.addColorStop(0,'#ffffff00');
        fade.addColorStop(1,i%2?'#fff8ab':'#b7fcff');
        ctx.fillStyle=fade;
        ctx.beginPath();
        ctx.moveTo(start,0);
        ctx.lineTo(start+radius*.34,-4);
        ctx.lineTo(start+radius*.34,4);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    },
    storm:stormFx,
    emit(type,x,y,at) {
      if (reduced) return;
      if (type!=='score') this.accelerate(at,power[type]);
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
      burst=null;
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
          const trail=ctx.createLinearGradient(x,y,px,py);
          trail.addColorStop(0,'#ffc14b00');
          trail.addColorStop(1,'#fff5b2');
          ctx.strokeStyle=trail;
          ctx.lineWidth=9*(1-u);
          ctx.beginPath();
          ctx.moveTo(x,y);
          ctx.quadraticCurveTo((px+x)/2,(y+py)/2-55,px,py);
          ctx.stroke();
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
