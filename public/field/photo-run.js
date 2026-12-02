(() => {
  const section = document.getElementById('country-photos');
  if (!section) return;
  const story = section.closest('.country-story');
  const intro = story.querySelector('.geo-context');
  const view = section.querySelector('.photo-view');
  const canvas = view.querySelector('canvas');
  const frames = [...view.querySelectorAll('figure')].map(figure => ({
    figure, subject: figure.querySelector('.silhouette'), image: figure.querySelector('img'),
    bounds: figure.dataset.bounds.split(' ').map(Number)
  }));
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  let near = false, pending = 0, renderer, preparing = false, lastKey = '';
  let geometryChanged = true;

  function ease(start, end, value) {
    const t = Math.max(0, Math.min(1, (value-start)/(end-start)));
    return t*t*(3-2*t);
  }

  // Points are sampled only inside each archival subject. Transparent texels
  // never contribute colour, even while the rest of the plate is scattered.
  const vertex = `
    precision highp float;
    attribute vec2 cell;
    uniform sampler2D plate;
    uniform vec2 grid, seed;
    uniform vec4 rect;
    uniform float gather, opacity, side, pitch;
    varying vec4 colour;
    float hash(vec2 xy) {
      vec3 p=fract(vec3(xy.xyx)*.1031);
      p+=dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    void main() {
      vec2 uv=(cell+vec2(.5+.5*mod(cell.y,2.),.5))/grid;
      vec4 sampleColour=texture2D(plate,uv);
      float grain=hash(cell+seed);
      if (sampleColour.a<.012 || grain*.92>sampleColour.a) {
        gl_Position=vec4(3.,3.,0.,1.); gl_PointSize=1.; colour=vec4(0.); return;
      }
      float seat=smoothstep(grain*.20,.77+.23*grain,gather);
      float drift=1.-seat;
      vec2 noise=vec2(hash(cell+seed+.7),hash(cell+seed+4.8))-.5;
      vec2 position=rect.xy+uv*rect.zw;
      position += drift*(noise*vec2(.30,.24)+vec2(side*.045,-.045));
      position.y += sin(uv.x*5.+grain*2.)*sin(drift*3.14159)*.032;
      gl_Position=vec4(position.x*2.-1.,1.-position.y*2.,0.,1.);
      float tone=dot(sampleColour.rgb,vec3(.299,.587,.114));
      float density=sqrt(clamp(tone,0.,1.));
      gl_PointSize=max(1.,pitch*(.53+.76*density)*(1.-.27*drift));
      vec3 hue=mix(vec3(.99,.956,.887),clamp(sampleColour.rgb/max(.10,tone),0.,1.75),.65);
      if(grain>.958 && tone<.88)
        hue*=grain>.984?vec3(1.32,.63,.58):vec3(.62,1.08,1.25);
      colour=vec4(clamp(hue*(.09+.91*density)*(.94+.09*grain),0.,1.),opacity*(.52+.48*seat));
    }`;
  const fragment = `
    precision mediump float;
    varying vec4 colour;
    void main(){
      float a=1.-smoothstep(.34,.53,length(gl_PointCoord-.5));
      gl_FragColor=vec4(colour.rgb,colour.a*a);
    }`;

  function makeRenderer() {
    const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false});
    if (!gl || !gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)) return null;
    const program=gl.createProgram();
    for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source); gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniforms=Object.fromEntries(['plate','rect','seed','gather','opacity','side','grid','pitch'].map(n=>[n,gl.getUniformLocation(program,n)]));
    gl.uniform1i(uniforms.plate,0);
    const cell=gl.getAttribLocation(program,'cell');
    gl.enableVertexAttribArray(cell);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0,0,0,0);
    const resident=new Map();
    const meshes=new Map();

    return function draw(visibleFrames,layout) {
      const dpr=Math.min(devicePixelRatio||1,1.6);
      const w=Math.max(1,Math.round(layout.width*dpr)),h=Math.max(1,Math.round(layout.height*dpr));
      if (w!==canvas.width || h!==canvas.height) { canvas.width=w; canvas.height=h; gl.viewport(0,0,w,h); }
      gl.clear(gl.COLOR_BUFFER_BIT);
      for(const [i,tex] of resident) if(!visibleFrames.some(s=>s.i===i)) {gl.deleteTexture(tex);resident.delete(i);}
      for(const {i,opacity,gather} of visibleFrames) {
        const frame=frames[i];
        if(!resident.has(i)) {
          const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,frame.plate);
          resident.set(i,texture);
        } else gl.bindTexture(gl.TEXTURE_2D,resident.get(i));
        const r=frame.rect;
        // Equal screen-space pitch in both directions preserves a round
        // halftone on tall portraits and panoramic groups alike.
        const spacing=Math.max(1.75,Math.sqrt(r.w*r.h/120000));
        const cols=Math.max(1,Math.round(r.w/spacing)),rows=Math.max(1,Math.round(r.h/spacing));
        let mesh=meshes.get(i);
        if(!mesh || mesh.cols!==cols || mesh.rows!==rows) {
          if(mesh)gl.deleteBuffer(mesh.buffer);
          mesh={buffer:gl.createBuffer(),cols,rows};meshes.set(i,mesh);
          gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
          const vertices=new Float32Array(cols*rows*2);
          for(let k=0;k<cols*rows;k++){vertices[k*2]=k%cols;vertices[k*2+1]=Math.floor(k/cols);}
          gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
        } else gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
        gl.vertexAttribPointer(cell,2,gl.FLOAT,false,0,0);
        gl.uniform2f(uniforms.grid,cols,rows);
        gl.uniform1f(uniforms.pitch,dpr*Math.sqrt((r.w/cols)*(r.h/rows)));
        gl.uniform4f(uniforms.rect,r.x/layout.width,r.y/layout.height,r.w/layout.width,r.h/layout.height);
        gl.uniform2f(uniforms.seed,i*21.3,i*3.7);
        gl.uniform1f(uniforms.side,i%2?1:-1);
        gl.uniform1f(uniforms.gather,gather); gl.uniform1f(uniforms.opacity,opacity);
        gl.drawArrays(gl.POINTS,0,cols*rows);
      }
    };
  }

  async function makePlate(frame) {
    const mask=new Image();
    mask.src=frame.figure.dataset.matte;
    frame.image.loading='eager';
    await Promise.all([frame.image.decode(),mask.decode()]);
    const [x,y,width,height]=frame.bounds;
    const buffer=document.createElement('canvas');
    const scale=Math.min(1,1350/Math.max(width,height));
    buffer.width=Math.round(width*scale);buffer.height=Math.round(height*scale);
    const ctx=buffer.getContext('2d');
    ctx.drawImage(frame.image,x,y,width,height,0,0,buffer.width,buffer.height);
    ctx.globalCompositeOperation='destination-in';
    ctx.drawImage(mask,x,y,width,height,0,0,buffer.width,buffer.height);
    frame.plate=buffer;
  }

  function paint() {
    pending=0;
    if (!near || quiet.matches) return;
    const stage=view.getBoundingClientRect(), box=section.getBoundingClientRect();
    const top=parseFloat(getComputedStyle(view).top)||0;
    const startHeight=intro.offsetHeight;
    const approach=ease(0,Math.max(1,startHeight-top),startHeight-box.top);
    const introAlpha=1-ease(.04,.81,approach);
    story.style.setProperty('--intro-visibility',introAlpha);
    intro.inert=introAlpha<.005;
    story.parentElement.style.setProperty('--field-atlas',introAlpha);
    const scroll=Math.max(0,Math.min(1,(top-box.top)/Math.max(1,box.height-stage.height)));
    const position=scroll*(frames.length-1+.24);
    const key=[position,approach,stage.width,stage.height].join('/');
    if(key===lastKey && !geometryChanged)return;
    if(geometryChanged) {
      story.style.setProperty('--intro-height',startHeight+'px');
      for(const frame of frames){
        const rect=frame.subject.getBoundingClientRect();
        frame.rect={x:rect.left-stage.left,y:rect.top-stage.top,w:rect.width,h:rect.height};
      }
      geometryChanged=false;
    }
    const plates=[];
    frames.forEach((frame,i)=>{
      const age=position-i;
      const entering=i===0?ease(.10,.98,approach):ease(-.75,.01,age);
      const departing=1-ease(.84,1.29,age);
      const gather=Math.min(entering,departing);
      const opacity=Math.min(ease(.05,.69,entering),ease(.02,.85,departing));
      const visible=opacity>.001;
      frame.figure.toggleAttribute('data-visible',visible);
      frame.figure.setAttribute('aria-hidden',String(!visible));
      if(visible){
        frame.figure.style.setProperty('--print-alpha',opacity);
        frame.figure.style.setProperty('--caption-alpha',ease(.7,.98,gather)*opacity);
        plates.push({i,opacity,gather});
      }
    });
    if(renderer){renderer(plates,stage);section.dataset.ink='ready';}
    lastKey=key;
  }
  function invalidate(){
    if(near && !quiet.matches && !pending)pending=requestAnimationFrame(paint);
  }
  async function prepare(){
    if(quiet.matches || !near || preparing)return;
    preparing=true;
    try {
      await Promise.all(frames.map(f=>f.plate?null:makePlate(f)));
      renderer=makeRenderer();lastKey='';invalidate();
    } catch {delete section.dataset.ink;}
  }
  function setMode(){
    story.toggleAttribute('data-reel',!quiet.matches);
    intro.inert=false;story.style.removeProperty('--intro-visibility');
    story.parentElement.style.removeProperty('--field-atlas');
    if(quiet.matches){
      delete section.dataset.ink;
      for(const frame of frames)frame.figure.removeAttribute('aria-hidden');
    } else {geometryChanged=true;prepare();invalidate();}
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();renderer=null;delete section.dataset.ink;
  });
  canvas.addEventListener('webglcontextrestored',()=>{preparing=false;prepare();});
  new IntersectionObserver(([e])=>{
    near=e.isIntersecting;
    if(near){prepare();invalidate();}
    else if(!quiet.matches){
      const past=e.boundingClientRect.bottom<0;
      story.style.setProperty('--intro-visibility',past?0:1);intro.inert=past;
      story.parentElement.style.setProperty('--field-atlas',past?0:1);
    }
  },{rootMargin:'90% 0px'}).observe(story);
  const resize=new ResizeObserver(()=>{geometryChanged=true;invalidate();});
  resize.observe(view);resize.observe(intro);
  quiet.addEventListener('change',setMode);
  addEventListener('scroll',invalidate,{passive:true});
  addEventListener('pageshow',invalidate);
  setMode();
})();
