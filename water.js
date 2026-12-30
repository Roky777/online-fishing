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
      void main(){
        vec2 p=uv;
        float t=clock;
        float depth=1.-p.y;
        float wave=sin(p.x*35.+t*1.8)+sin(p.x*61.-t*1.4);
        float ripple=sin(p.x*59.+depth*127.+wave+t*2.);
        float glint=pow(max(0.,ripple),5.) * exp(-depth*9.);
        float ray=sin(p.x*19.+depth*4.+t*.6+wave*.14);
        float light=pow(max(0.,ray),3.)*(1.-depth)*.1;
        float caustic=sin(p.x*49.+depth*33.+t+wave)*sin(p.x*39.-depth*25.-t);
        float sparkle=smoothstep(.78,1.,caustic)*.11;
        float reflection=exp(-abs(p.x-.5)*14.)*glint;
        gl_FragColor=vec4(mix(vec3(.78,1.,1.),vec3(1.,.78,.35),min(1.,reflection*2.)),
          light+sparkle+glint*.18+reflection*.65);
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
  let lost=false;
  let last=-1;
  surface.addEventListener('webglcontextlost',()=>{ lost=true; });
  return (ctx,time)=>{
    if (lost || gl.isContextLost()) return false;
    if (time-last>=1/24) {
      last=time;
      gl.uniform1f(clock,time%314.159);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }
    ctx.drawImage(surface,0,248,1280,472);
    return true;
  };
}
