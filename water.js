'use strict';

// Draw only the water. The fish, lettering and controls stay at full resolution.
function createWater() {
  const surface=document.createElement('canvas');
  surface.width=320;
  surface.height=118;
  const gl=surface.getContext('webgl',{antialias:false,depth:false,premultipliedAlpha:false,preserveDrawingBuffer:true});
  if (!gl) return null;
  const program=gl.createProgram();
  const sources=[
    [gl.VERTEX_SHADER,`
      attribute vec2 position;
      varying vec2 uv;
      void main(){
        uv=position*.5+.5;
        gl_Position=vec4(position,0.,1.);
      }`],
    [gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying vec2 uv;
      uniform float clock;
      uniform vec3 storm;
      void main(){
        vec2 p=uv;
        float t=clock;
        vec2 offset=(uv-storm.xy)*vec2(1280.,472.);
        float radius=length(offset);
        float strength=storm.z*(1.-smoothstep(30.,280.,radius));
        float twist=strength*(1.8+.5*sin(radius*.045-t*9.));
        p+=vec2(-offset.y,offset.x)*vec2(1./1280.,1./472.)*twist;
        float depth=1.-p.y;
        float wave=sin(p.x*35.+t*1.8)+sin(p.x*61.-t*1.4);
        float surge=sin(p.x*18.+t*.56+depth*11.);
        float ripple=sin(p.x*46.+depth*120.+wave*.7+surge*1.7+t*2.);
        float glint=pow(max(0.,ripple),6.)*exp(-depth*6.);
        float ray=sin(p.x*18.+depth*6.+t*.6+wave*.14);
        float light=pow(max(0.,ray),3.)*(1.-depth)*.14;
        float c1=sin(p.x*45.+depth*37.+t+wave+sin(depth*26.+t*.41)*1.6);
        float c2=sin(p.x*36.-depth*29.-t+surge+sin(p.x*21.+depth*18.+t*.55)*1.3);
        float caustic=1.-smoothstep(.025,.16,abs(c1+c2));
        float sparkle=caustic*(.05+.04*surge);
        float center=abs(p.x-.5+wave*.012);
        float reflection=exp(-center*16.)*glint;
        float foam=pow(max(0.,sin(radius*.075-t*11.+twist*3.)),7.)*strength;
        gl_FragColor=vec4(mix(vec3(.54,.95,1.),vec3(1.,.75,.39),min(1.,reflection*2.)),
          light+sparkle+glint*.32+reflection*.72+foam*.56);
      }`]
  ];
  for (const [type,source] of sources) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) return null;
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  const position=gl.getAttribLocation(program,'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
  const clock=gl.getUniformLocation(program,'clock');
  const current=gl.getUniformLocation(program,'storm');
  let lost=false;
  let last=-1;
  surface.addEventListener('webglcontextlost',()=>{ lost=true; });
  return (ctx,time,storm,now)=>{
    if (lost || gl.isContextLost()) return false;
    if (time-last>=1/24) {
      last=time;
      gl.uniform1f(clock,time%314.159);
      const energy=storm && storm.result!=='blocked' ?
        Math.max(0,Math.min(1,storm.result?1-(now-storm.impact)/.72:(now-storm.at)*2.5)):0;
      gl.uniform3f(current,(storm?.x??640)/1280,(720-(storm?.y??450))/472,energy);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    ctx.drawImage(surface,0,248,1280,472);
    return true;
  };
}
