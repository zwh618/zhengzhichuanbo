/* Each triangle pair carries one patch of the photographed face. The same
   per-patch seed is used in both scroll directions. */
(() => {
  const section = document.getElementById('leaders');
  if (!section) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const painters = [];
  let progress = 1;
  function update() { painters.forEach(paint => paint()); }

  const vertex = `
    attribute vec2 corner, centre, seed;
    uniform vec2 extent, cell;
    uniform float arrival, side;
    varying vec2 uv, screen, grainCentre;
    varying float scatter;
    void main() {
      float delay = .27 * (1. - centre.y) + .14 * seed.x;
      float settled = smoothstep(delay, delay + .58, arrival);
      float drift = 1. - settled;
      vec2 cloud = vec2(side * (.06 + .3 * seed.y) + .12 * sin(seed.x*48.),
                        (seed.x-.5)*.54 + .11*sin(centre.x*11.+seed.y*4.));
      vec2 local = corner * cell;
      vec2 pos = centre + drift * cloud + local * mix(1., .22, drift);
      pos.y += sin(settled*3.14159)*.063*cos(seed.y*35.);
      uv = centre + local;
      screen = pos; grainCentre = centre; scatter = drift;
      gl_Position = vec4(pos.x*2.-1.,1.-pos.y*2.,0.,1.);
    }`;
  const fragment = `
    precision highp float;
    uniform sampler2D photo, plate;
    uniform vec2 extent, mouse, tap;
    uniform float intensity, clickAge, arrival;
    varying vec2 uv, screen, grainCentre;
    varying float scatter;
    void main() {
      vec2 sampleAt = mix(uv,grainCentre,scatter);
      vec4 printed = texture2D(plate,sampleAt);
      vec4 pixel = texture2D(photo,sampleAt);
      float dist = length((screen-mouse)*extent);
      float reveal = intensity * (1.-smoothstep(18.,115.,dist));
      float ripple = exp(-abs(length((screen-tap)*extent)-clickAge*170.)/12.)*exp(-clickAge*2.);
      float showPhoto = clamp(max(reveal,ripple),0.,1.)*(1.-scatter);
      vec4 result = mix(vec4(printed.rgb*printed.a,printed.a),
                        vec4(pixel.rgb*pixel.a,pixel.a),showPhoto);
      gl_FragColor = result * mix(.18,1.,smoothstep(0.,.27,arrival));
    }`;

  function tiles(image, photo) {
    const sw = image.naturalWidth, sh = image.naturalHeight;
    const source = document.createElement('canvas');
    source.width = Math.ceil(sw / 6); source.height = Math.ceil(sh / 6);
    const ctx = source.getContext('2d');
    ctx.drawImage(photo, 0, 0, source.width, source.height);
    ctx.drawImage(image, 0, 0, source.width, source.height);
    const data = ctx.getImageData(0,0,source.width,source.height).data, out = [];
    const corners = [[-.5,-.5],[.5,-.5],[-.5,.5],[-.5,.5],[.5,-.5],[.5,.5]];
    let state = 2002;
    const random = () => ((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    for(let y=0;y<source.height;y++) for(let x=0;x<source.width;x++) {
      if(data[(y*source.width+x)*4+3]<2) continue;
      const a=random(), b=random(), u=(x+.5)/source.width, v=(y+.5)/source.height;
      for(const [dx,dy] of corners) out.push(dx,dy,u,v,a,b);
    }
    return {data:new Float32Array(out),dx:1/source.width,dy:1/source.height};
  }

  async function mount(frame) {
    const image=frame.querySelector('img'), canvas=frame.querySelector('canvas');
    const photo=new Image();
    photo.src=image.dataset.photo;
    try { await Promise.all([image.decode(),photo.decode()]); } catch { return; }
    const gl=canvas.getContext('webgl',{alpha:true,antialias:false,depth:false,premultipliedAlpha:true});
    if(!gl) return;
    const program=gl.createProgram();
    for(const [kind,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(kind); gl.shaderSource(shader,code); gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) return;
      gl.attachShader(program,shader);
    }
    gl.linkProgram(program); if(!gl.getProgramParameter(program,gl.LINK_STATUS)) return;
    gl.useProgram(program);
    const mesh=tiles(image,photo);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER,mesh.data,gl.STATIC_DRAW);
    ['corner','centre','seed'].forEach((name,n)=>{
      const i=gl.getAttribLocation(program,name); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i,2,gl.FLOAT,false,24,n*8);
    });
    for (const [unit, name, source] of [[0,'plate',image],[1,'photo',photo]]) {
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
      for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,param,gl.LINEAR);
      for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
      gl.uniform1i(gl.getUniformLocation(program,name),unit);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const u={};
    for(const key of ['cell','extent','arrival','side','mouse','tap','clickAge','intensity']) u[key]=gl.getUniformLocation(program,key);
    gl.uniform2f(u.cell,mesh.dx,mesh.dy); gl.uniform1f(u.side,Number(frame.dataset.side));
    let mx=-2,my=-2,tx=-2,ty=-2,click=-1e5,leave=-1e5,inside=false,visible=false,raf=0;
    let firstView=true, enteredAt=-1e5;
    function paint(now) {
      raf=0; if(!visible || document.hidden) return;
      const w=frame.clientWidth,h=frame.clientHeight,dpr=Math.min(devicePixelRatio,1.35);
      const pw=Math.max(1,Math.round(w*dpr)),ph=Math.max(1,Math.round(h*dpr));
      if(canvas.width!==pw||canvas.height!==ph){ canvas.width=pw; canvas.height=ph; gl.viewport(0,0,pw,ph); }
      const age=(now-click)/1000,trail=inside?1:Math.exp(-Math.max(0,now-leave)/210);
      gl.uniform2f(u.extent,w,h); gl.uniform2f(u.mouse,mx,my); gl.uniform2f(u.tap,tx,ty);
      const entrance=Math.min(1,(now-enteredAt)/1350);
      gl.uniform1f(u.arrival,motion.matches?1:Math.min(progress,entrance)); gl.uniform1f(u.intensity,trail); gl.uniform1f(u.clickAge,motion.matches?40:Math.min(40,age));
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES,0,mesh.data.length/6);
      frame.setAttribute('data-ready','');
      if(!motion.matches && (entrance<1||age<1.7||(!inside && trail>.007))) wake();
    }
    function wake(){if(!raf && visible && !document.hidden) raf=requestAnimationFrame(paint);}
    function pointer(e){const r=frame.getBoundingClientRect();mx=(e.clientX-r.left)/r.width;my=(e.clientY-r.top)/r.height;inside=true;wake();}
    frame.addEventListener('pointermove',pointer);
    frame.addEventListener('pointerleave',()=>{inside=false;leave=performance.now();wake();});
    frame.addEventListener('pointerdown',e=>{pointer(e);tx=mx;ty=my;click=performance.now();});
    new ResizeObserver(wake).observe(frame);
    new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      if(visible && firstView) {
        firstView=false;
        if(progress>.82) enteredAt=performance.now();
      }
      wake();
    }).observe(frame);
    document.addEventListener('visibilitychange',wake);
    canvas.addEventListener('webglcontextlost',()=>{visible=false;frame.removeAttribute('data-ready');});
    painters.push(wake);
  }
  if(window.ScrollTrigger) {
    const scene=ScrollTrigger.create({id:'leaders-assemble',trigger:section,start:'top 98%',end:'top 12%',
      onUpdate:s=>{progress=s.progress;update();},onRefresh:s=>{progress=s.progress;update();}});
    progress=scene.progress;
  }
  motion.addEventListener('change',update);
  section.querySelectorAll('.duel-portrait').forEach(mount);
})();
