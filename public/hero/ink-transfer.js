/*
 * The two isolated concept prints are tiled in their original pixel space.
 * An intact tile samples the print at full texture resolution. As the same
 * moving fracture crosses both sheets, each tile detaches, contracts into
 * one of its own ink colours and settles onto the live map's projection.
 */
(() => {
  'use strict';
  const canvas = document.getElementById('hero-transfer');
  const art = document.getElementById('hero-art');
  const stage = canvas?.closest('.cinema-stage');
  if (!canvas || !art || !stage) return;

  const start = .042, finish = .70;
  const tile = 4, targetCount = 1536;
  const projected = new Float32Array(targetCount * 2);
  const assets = ['./public/hero/flag-print.png', './public/hero/mugabe-reference-print.png'];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  canvas.style.visibility = 'hidden';

  const vertex = `#version 300 es
    precision highp float;
    in vec2 aTile;
    in vec4 aInk;
    in vec4 aSeeds;
    uniform vec4 uRect;
    uniform vec2 uPixels, uStage;
    uniform float uTile, uTop, uP;
    uniform sampler2D uMap;
    out vec2 vUv;
    out vec2 vSource;
    flat out vec3 vInk;
    flat out float vCollapse, vOpacity;

    void main() {
      vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2);
      vec2 extent = min(vec2(uTile), uPixels - aTile);
      vec2 centre = (aTile + extent*.5) / uPixels;
      vec2 source = uRect.xy + centre * uRect.zw;
      vec2 artSpace = vec2(source.x/uStage.x,
          (source.y-uTop)/max(1.,uStage.y-uTop));
      // Broad, continuous front: lower-left fabric and shoulders unravel first.
      float front = .68*(1.-artSpace.y) + .32*artSpace.x;
      front += .049*sin(artSpace.x*16.+artSpace.y*7.) +
               .024*sin(artSpace.y*35.-artSpace.x*12.);
      float departure = .055 + .225*clamp(front,0.,1.) + .018*aSeeds.x;
      float raw = clamp((uP-departure)/(.20+.076*aSeeds.z),0.,1.);
      float travel = raw*raw*(3.-2.*raw);
      float lift = 4.*travel*(1.-travel);
      int index = int(aSeeds.w);
      vec2 target = texelFetch(uMap,ivec2(index,0),0).rg;
      target += (aSeeds.xy-.5)*1.3;
      vec2 direction = target-source;
      vec2 normal = normalize(vec2(-direction.y,direction.x)+vec2(.0001));
      float wave = sin(artSpace.x*7.+artSpace.y*5.);
      vec2 flow = normal * lift * min(uStage.y,uStage.x) *
                  (.072*wave+.038*(aSeeds.y-.5)+.029*sin(raw*6.+front*11.));
      vec2 centrePx = mix(source,target,travel) + flow;
      vec2 initialSize = uRect.zw*extent/uPixels;
      float cellSize = clamp(min(initialSize.x,initialSize.y)*(.35+.25*aSeeds.y),.86,2.45);
      vCollapse = smoothstep(.025,.45,raw);
      vec2 span = mix(initialSize,vec2(cellSize),vCollapse);
      float spin = lift * ((aSeeds.z-.5)*1.6+wave*.3);
      mat2 rot = mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
      vec2 xy = centrePx + rot*((corner-.5)*span);
      gl_Position = vec4(xy.x/uStage.x*2.-1.,1.-xy.y/uStage.y*2.,0.,1.);
      vUv = (aTile + corner*extent)/uPixels;
      vSource = uRect.xy + vUv*uRect.zw;
      vInk = aInk.rgb;
      // Small flecks recede progressively. A thinner line of ink survives until
      // the matching map points have established their position and outline.
      float carry = 1.-smoothstep(.36+.27*aSeeds.y,.74+.23*aSeeds.y,raw)
                    * (.55+.43*aSeeds.x);
      vOpacity = mix(1.,aInk.a*carry,vCollapse) * (1.-smoothstep(.51,.70,uP));
    }`;
  const fragment = `#version 300 es
    precision highp float;
    uniform sampler2D uPrint, uPortrait;
    uniform vec4 uPortraitRect;
    uniform vec2 uStage;
    uniform float uTop, uRear;
    in vec2 vUv, vSource;
    flat in vec3 vInk;
    flat in float vCollapse, vOpacity;
    out vec4 outputColor;
    void main(){
      // Invisible source pixels, including any flag underneath the jacket,
      // cannot be released into the field.
      if(vSource.y < uTop || vSource.x < 0. || vSource.x > uStage.x ||
         vSource.y > uStage.y) discard;
      vec4 stamp=texture(uPrint,vUv);
      float behind=1.;
      if(uRear>.5){
        vec2 uv=(vSource-uPortraitRect.xy)/uPortraitRect.zw;
        if(all(greaterThanEqual(uv,vec2(0.))) && all(lessThanEqual(uv,vec2(1.)))) {
          behind=1.-texture(uPortrait,uv).a;
        }
      }
      float alpha=mix(stamp.a,1.,vCollapse)*vOpacity*behind;
      if(alpha<.008) discard;
      vec3 pigment=mix(stamp.rgb,vInk,vCollapse);
      outputColor=vec4(pigment*alpha,alpha);
    }`;

  function loadPlate(src) {
    return new Promise((resolve,reject)=>{
      const img=new Image();
      img.onload=()=>resolve(img);
      img.onerror=reject;
      img.src=src;
    });
  }

  // Deterministic weighted reservoir selects an actual printed pixel. It
  // favours ink with a visible colour while preserving dark printed cells.
  function makeTiles(img, salt) {
    const copy = document.createElement('canvas');
    copy.width=img.naturalWidth; copy.height=img.naturalHeight;
    const ctx=copy.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0);
    const {data}=ctx.getImageData(0,0,copy.width,copy.height);
    const values=[];
    let s=salt;
    function random(){ s=(Math.imul(s,1664525)+1013904223)>>>0; return s/4294967296; }
    for(let y=0;y<copy.height;y+=tile) {
      for(let x=0;x<copy.width;x+=tile) {
        let best=0, total=0, coverage=0, count=0;
        for(let by=y;by<Math.min(y+tile,copy.height);by++){
          for(let bx=x;bx<Math.min(x+tile,copy.width);bx++){
            const i=4*(by*copy.width+bx), a=data[i+3]/255;
            const pigment=(.25*data[i]+.55*data[i+1]+.20*data[i+2])/255;
            const weight=(.015+pigment)*a;
            total+=weight;coverage+=a;count++;
            if(random()*total<weight) best=i;
          }
        }
        if(!coverage)continue;
        const opacity=(coverage/count)*Math.min(1,(total/coverage)*3.);
        values.push(x,y,data[best]/255,data[best+1]/255,data[best+2]/255,opacity,
          random(),random(),random(),Math.floor(random()*targetCount));
      }
    }
    return new Float32Array(values);
  }

  function initialise(images) {
    const gl=canvas.getContext('webgl2',{
      alpha:true,antialias:false,depth:false,stencil:false,
      premultipliedAlpha:true,preserveDrawingBuffer:false
    });
    if(!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE)<targetCount || !window.heroMapTransfer) return;
    function shader(kind,src) {
      const handle=gl.createShader(kind);
      gl.shaderSource(handle,src);gl.compileShader(handle);
      if(!gl.getShaderParameter(handle,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(handle));
      return handle;
    }
    const prog=gl.createProgram();
    gl.attachShader(prog,shader(gl.VERTEX_SHADER,vertex));
    gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const u={};
    for(const key of ['uStage','uPixels','uRect','uPortraitRect','uTop','uRear',
      'uMap','uPrint','uPortrait','uTile','uP']){
      u[key]=gl.getUniformLocation(prog,key);
    }
    gl.uniform1i(u.uPrint,0); gl.uniform1i(u.uPortrait,1); gl.uniform1i(u.uMap,2);
    gl.uniform1f(u.uTile,tile);
    function texture(unit,filter) {
      gl.activeTexture(gl.TEXTURE0+unit);
      const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      return t;
    }
    const mapTexture=texture(2,gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,targetCount,1,0,gl.RG,gl.FLOAT,null);
    const plates=images.map((img,n)=>{
      const t=texture(n,gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
      const vertices=makeTiles(img,2002+n*101);
      const vao=gl.createVertexArray();gl.bindVertexArray(vao);
      const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
      for(const [name,size,offset] of [['aTile',2,0],['aInk',4,8],['aSeeds',4,24]]){
        const i=gl.getAttribLocation(prog,name);gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i,size,gl.FLOAT,false,40,offset);
        gl.vertexAttribDivisor(i,1);
      }
      return {t,vao,count:vertices.length/10,width:img.naturalWidth,height:img.naturalHeight};
    });
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0,0,0,0);
    let raf=0, visible=true, lost=false;
    function staticView() {
      art.removeAttribute('data-transfer-hidden');
      canvas.style.visibility='hidden';
      canvas.dataset.phase='reduced';
    }
    function render(){
      raf=0;
      if(motion.matches){staticView();return;}
      if(lost || !visible || document.hidden) return;
      const p=Number(window.heroProgress)||0;
      if(p<=start || p>=finish) {
        art.toggleAttribute('data-transfer-hidden',p>=finish);
        canvas.style.visibility='hidden';
        canvas.dataset.phase=p>=finish ? 'map' : 'print';
        return;
      }
      const flag=art.querySelector('.flag-print'),face=art.querySelector('.hero-portrait-plate');
      if(!flag || !face)return;
      const view=canvas.getBoundingClientRect();
      const w=view.width, h=view.height;
      if(w<1||h<1)return;
      const dpr=Math.min(window.devicePixelRatio||1,1.45);
      const width=Math.round(w*dpr),height=Math.round(h*dpr);
      if(width!==canvas.width||height!==canvas.height){
        canvas.width=width;canvas.height=height;
      }
      gl.viewport(0,0,width,height);
      const screenRect=(node)=>{
        const r=node.getBoundingClientRect();
        return [r.left-view.left,r.top-view.top,r.width,r.height];
      };
      const boxes=[screenRect(flag),screenRect(face)];
      if(boxes.some(b=>b[2]<1||b[3]<1))return;
      window.heroMapTransfer.project(p,w,h,projected);
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,mapTexture);
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,targetCount,1,gl.RG,gl.FLOAT,projected);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u.uStage,w,h);gl.uniform4fv(u.uPortraitRect,boxes[1]);
      gl.uniform1f(u.uTop,Math.max(0,art.getBoundingClientRect().top-view.top));
      gl.uniform1f(u.uP,p);
      for(let n=0;n<plates.length;n++) {
        const plate=plates[n];
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,plate.t);
        gl.uniform4fv(u.uRect,boxes[n]);gl.uniform2f(u.uPixels,plate.width,plate.height);
        gl.uniform1f(u.uRear,n===0?1:0);gl.bindVertexArray(plate.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,plate.count);
      }
      canvas.style.visibility='visible';
      art.setAttribute('data-transfer-hidden','');
      canvas.dataset.phase='transfer';
    }
    function schedule(){
      if(motion.matches){
        if(canvas.dataset.phase!=='reduced')staticView();
        return;
      }
      if(!raf && visible && !document.hidden && !lost)raf=requestAnimationFrame(render);
    }
    canvas.dataset.ready='true';
    window.addEventListener('hero:progress',schedule);
    window.addEventListener('pageshow',schedule);
    motion.addEventListener('change',schedule);
    document.addEventListener('visibilitychange',schedule);
    // The browser may restore a mid-scroll position before React commits its
    // print tableau or before the SVG/PNG dimensions are known. Watch those
    // exact elements and redraw the restored frame even if nobody scrolls.
    const sizes=new ResizeObserver(schedule);
    sizes.observe(stage);sizes.observe(art);
    const watched=new WeakSet();
    function watchTableau(){
      for(const node of art.querySelectorAll('.print-tableau,.flag-print,.hero-portrait-plate')){
        if(!watched.has(node)){watched.add(node);sizes.observe(node);}
      }
      schedule();
    }
    new MutationObserver(watchTableau).observe(art,{childList:true,subtree:true});
    watchTableau();
    art.addEventListener('load',schedule,true);
    art.addEventListener('portrait-ready',schedule);
    const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule();});
    visibility.observe(stage);
    canvas.addEventListener('webglcontextlost',(event)=>{
      event.preventDefault();lost=true;art.removeAttribute('data-transfer-hidden');
      canvas.style.visibility='hidden';delete canvas.dataset.ready;
    });
    schedule();
  }
  let started=false;
  function activate(){
    if(motion.matches || started) return;
    started=true;
    Promise.all(assets.map(loadPlate)).then(initialise).catch((error)=>{
      art.removeAttribute('data-transfer-hidden');
      canvas.style.visibility='hidden';
      canvas.dataset.fallback='true';
      if(error instanceof Error)console.warn('Print-to-map layer unavailable:', error.message);
    });
  }
  motion.addEventListener('change',activate);
  activate();
})();
