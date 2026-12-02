/* Small, dependency-free puppet renderer. Panel boxes use stage pixels, with
   (0,0) at the top left. Motion regions use fractions of the source image. */

const TAU = 2 * Math.PI;

function makeMesh(image, data, columns, rows) {
  const count = (columns + 1) * (rows + 1);
  const rest = new Float32Array(count * 2);
  const indices = new Uint16Array(columns * rows * 6);
  const active = new Uint8Array(count);
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x <= columns; x++) {
      const offset = 2 * (y * (columns + 1) + x);
      rest[offset] = x / columns;
      rest[offset + 1] = y / rows;
    }
  }

  const parts = (data.parts || []).map(part => {
    const affected = [];
    for (let i = 0; i < rest.length; i += 2) {
      const nx = (rest[i] - part.x) / part.rx;
      const ny = (rest[i + 1] - part.y) / part.ry;
      const radius = Math.hypot(nx, ny);
      if (radius >= 1) continue;
      const edge = Math.min(1, (1 - radius) / .55);
      const weight = edge * edge * (3 - 2 * edge);
      affected.push({i, nx, ny, weight});
      active[i / 2] = 1;
    }
    return {kind: "breathe", phase: 0, strength: 1, direction: 1, ...part, affected};
  });
  const movingCells = [];
  let nextIndex = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const a = y * (columns + 1) + x;
      const b = a + 1, c = a + columns + 1, d = c + 1;
      indices.set([a,b,c,b,d,c], nextIndex);
      nextIndex += 6;
      if (active[a] || active[b] || active[c] || active[d]) {
        movingCells.push({a,b,c,d,x,y});
      }
    }
  }
  return {image, box:data.box, rest, warped:rest.slice(), parts, indices,
    movingCells, columns, rows};
}

/* Motion units are fractions of each part's radius. All beats repeat after
   one shared loop. Weighted local rotation holds facial proportions intact. */
function deform(mesh, angle) {
  const {rest, warped, parts, box} = mesh;
  warped.set(rest);
  for (const part of parts) {
    const {rx, ry, direction, strength, phase, kind} = part;
    const beat = (n, shift = 0) => Math.sin(n * angle + phase + shift);
    let dx = 0, dy = 0, rotation = 0, jaw = 0, finger = 0, lean = 0;
    switch (kind) {
      case "type": {
        const burst = .46 + .54 * (.5 + .5 * beat(2, .7));
        dx = .023 * beat(5);
        dy = -.115 * beat(12) * burst;
        finger = .102 * beat(18, .6) * burst;
        rotation = .037 * beat(12, 1.1) * burst;
        break;
      }
      case "talk": {
        const phrase = .5 + .5 * beat(2, -.6);
        dy = .035 * beat(3);
        jaw = phrase * (.11 + .105 * beat(15) + .045 * beat(21, 1.2));
        rotation = .025 * beat(3);
        break;
      }
      case "listen":
        rotation = .055 * beat(2) + .014 * beat(5, .4);
        dx = .024 * beat(2, -.9);
        dy = .050 * beat(3);
        break;
      case "nod":
        rotation = .036 * beat(3, .4);
        dy = .095 * beat(3) + .023 * beat(6, 1.1);
        lean = .035 * beat(3);
        break;
      case "gesture":
        dx = .140 * beat(2) + .027 * beat(4, .6);
        dy = -.145 * beat(3, .2);
        rotation = .105 * beat(2, .9);
        break;
      case "write":
        dx = .110 * beat(3) + .060 * beat(10, .9);
        dy = .055 * beat(12) - .024 * beat(3, .8);
        rotation = .045 * beat(10);
        break;
      default:
        dy = -.050 * beat(2);
        dx = .012 * beat(2, .8);
        lean = .025 * beat(2);
    }
    const aspect = (ry * box[3]) / (rx * box[2]);
    for (const v of part.affected) {
      const scale = strength * v.weight;
      const xMotion = direction * (dx - rotation * (v.ny - .52) * aspect);
      const yMotion = dy + direction * rotation * v.nx / aspect
        + lean * v.ny + jaw * Math.max(0, .52 + .65 * v.ny)
        + finger * v.nx;
      warped[v.i] += rx * xMotion * scale;
      warped[v.i + 1] += ry * yMotion * scale;
    }
  }
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader));
  }
  return shader;
}

export class TableauMotion {
  constructor(canvas, images, panels, options = {}) {
    if (images.length !== panels.length || images.some(im => !im.naturalWidth)) {
      throw new Error("TableauMotion needs one decoded image for every panel.");
    }
    this.canvas = canvas;
    this.panels = panels;
    this.images = images;
    this.stageWidth = options.stageWidth || 2400;
    this.stageHeight = options.stageHeight || 640;
    this.loopSeconds = options.loopSeconds || 12;
    this.staticFallback = options.staticFallback === true;
    this.paused = false;
    this.elapsed = 0;
    this.lastTime = null;
    this.raf = 0;
    this.preference = matchMedia("(prefers-reduced-motion: reduce)");
    this.reducedMotion = this.preference.matches;
    this.tick = this.tick.bind(this);
    this.onPreference = event => this.setReducedMotion(event.matches);
    this.onVisibility = () => this.schedule();
    this.onContextLost = event => { event.preventDefault(); this.lost = true; this.schedule(); };
    this.onContextRestored = () => {
      this.lost = false;
      this.setupGL();
      this.renderAt(this.elapsed);
      this.schedule();
    };
    this.gl = canvas.getContext("webgl", {alpha:true,premultipliedAlpha:true,
      antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false});
    this.mode = this.gl ? "webgl" : "canvas2d";
    this.meshes = panels.map((panel, i) => makeMesh(images[i], panel,
      this.gl ? 112 : 44, this.gl ? 80 : 32));
    if (this.gl) {
      this.setupGL();
      canvas.addEventListener("webglcontextlost", this.onContextLost);
      canvas.addEventListener("webglcontextrestored", this.onContextRestored);
    } else {
      this.ctx = canvas.getContext("2d");
      if (!this.ctx) throw new Error("Canvas is unavailable.");
      if (!this.staticFallback) this.meshes.forEach(mesh => this.makeSoftwareLayer(mesh));
    }
    this.preference.addEventListener?.("change", this.onPreference);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.resize();
    this.schedule();
  }

  setupGL() {
    const gl = this.gl;
    const vertex = compile(gl, gl.VERTEX_SHADER,
      "attribute vec2 aUV,aPoint;uniform vec4 uBox;varying vec2 vUV;" +
      "void main(){vUV=aUV;vec2 p=uBox.xy+aPoint*uBox.zw;" +
      "gl_Position=vec4(2.0*p.x-1.0,1.0-2.0*p.y,0.0,1.0);}");
    const fragment = compile(gl, gl.FRAGMENT_SHADER,
      "precision mediump float;varying vec2 vUV;uniform sampler2D uImage;" +
      "void main(){gl_FragColor=texture2D(uImage,vUV);}");
    const program = gl.createProgram();
    gl.attachShader(program,vertex);
    gl.attachShader(program,fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    this.program = program;
    this.uvLoc = gl.getAttribLocation(program,"aUV");
    this.pointLoc = gl.getAttribLocation(program,"aPoint");
    this.boxLoc = gl.getUniformLocation(program,"uBox");
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program,"uImage"),0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0,0,0,0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
    const buffer = (target, contents, usage) => {
      const id = gl.createBuffer();
      gl.bindBuffer(target,id);
      gl.bufferData(target,contents,usage);
      return id;
    };
    for (const mesh of this.meshes) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mesh.image);
      mesh.gl = {tex,uv:buffer(gl.ARRAY_BUFFER,mesh.rest,gl.STATIC_DRAW),
        point:buffer(gl.ARRAY_BUFFER,mesh.warped,gl.DYNAMIC_DRAW),
        indices:buffer(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW)};
    }
  }

  drawGL() {
    const gl = this.gl;
    gl.viewport(0,0,this.canvas.width,this.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const {x,y,w,h} = this.viewport;
    gl.viewport(x,y,w,h);
    gl.enableVertexAttribArray(this.uvLoc);
    gl.enableVertexAttribArray(this.pointLoc);
    for (const mesh of this.meshes) {
      const [x,y,w,h] = mesh.box;
      gl.uniform4f(this.boxLoc,x/this.stageWidth,y/this.stageHeight,w/this.stageWidth,h/this.stageHeight);
      gl.bindTexture(gl.TEXTURE_2D,mesh.gl.tex);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.gl.uv);
      gl.vertexAttribPointer(this.uvLoc,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,mesh.gl.point);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,mesh.warped);
      gl.vertexAttribPointer(this.pointLoc,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,mesh.gl.indices);
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    }
  }

  makeSoftwareLayer(mesh) {
    const tile = document.createElement("canvas");
    const width = Math.min(1152,mesh.image.naturalWidth);
    const height = Math.round(width * mesh.image.naturalHeight / mesh.image.naturalWidth);
    // Integer cell boundaries keep static and warped regions joined.
    tile.width = mesh.columns * Math.max(1,Math.round(width / mesh.columns));
    tile.height = mesh.rows * Math.max(1,Math.round(height / mesh.rows));
    const ctx = tile.getContext("2d");
    ctx.drawImage(mesh.image,0,0,tile.width,tile.height);
    const dw = tile.width/mesh.columns, dh = tile.height/mesh.rows;
    for (const cell of mesh.movingCells) ctx.clearRect(cell.x*dw,cell.y*dh,dw,dh);
    mesh.tile = tile;
  }

  drawSoftware(animated) {
    const ctx = this.ctx;
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,this.canvas.width,this.canvas.height);
    const {x,y,w,h} = this.viewport;
    ctx.translate(x,y);
    ctx.scale(w/this.stageWidth,h/this.stageHeight);
    for (const mesh of this.meshes) {
      const [x,y,w,h] = mesh.box;
      if (!animated || this.staticFallback) {
        ctx.drawImage(mesh.image,x,y,w,h);
        continue;
      }
      ctx.save();
      ctx.translate(x,y);
      ctx.scale(w,h);
      ctx.drawImage(mesh.tile,0,0,1,1);
      for (const cell of mesh.movingCells) {
        this.drawTriangle(ctx,mesh,cell.a,cell.b,cell.c);
        this.drawTriangle(ctx,mesh,cell.d,cell.c,cell.b);
      }
      ctx.restore();
    }
  }

  drawTriangle(ctx,mesh,a,b,c) {
    const p = mesh.warped, s = mesh.rest;
    a *= 2; b *= 2; c *= 2;
    const x = p[a], y = p[a+1], bx = p[b], by = p[b+1], cx = p[c], cy = p[c+1];
    const midX = (x+bx+cx)/3, midY = (y+by+cy)/3;
    ctx.save();
    ctx.beginPath();
    // A small overdraw covers raster antialiasing at internal triangle edges.
    const grow = 1.042;
    ctx.moveTo(midX+(x-midX)*grow, midY+(y-midY)*grow);
    ctx.lineTo(midX+(bx-midX)*grow, midY+(by-midY)*grow);
    ctx.lineTo(midX+(cx-midX)*grow, midY+(cy-midY)*grow);
    ctx.closePath();
    ctx.clip();
    const dx = s[b]-s[a], dy = s[c+1]-s[a+1];
    const aa=(bx-x)/dx, ab=(by-y)/dx, ac=(cx-x)/dy, ad=(cy-y)/dy;
    ctx.transform(aa,ab,ac,ad,x-aa*s[a]-ac*s[a+1],y-ab*s[a]-ad*s[a+1]);
    const inset = .075;
    const sx=Math.max(0,Math.min(s[a],s[b],s[c])-Math.abs(dx)*inset);
    const sy=Math.max(0,Math.min(s[a+1],s[b+1],s[c+1])-Math.abs(dy)*inset);
    const sw=Math.min(1,Math.max(s[a],s[b],s[c])+Math.abs(dx)*inset)-sx;
    const sh=Math.min(1,Math.max(s[a+1],s[b+1],s[c+1])+Math.abs(dy)*inset)-sy;
    const iw=mesh.image.naturalWidth, ih=mesh.image.naturalHeight;
    ctx.drawImage(mesh.image,sx*iw,sy*ih,sw*iw,sh*ih,sx,sy,sw,sh);
    ctx.restore();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1,2,Math.sqrt(7500000/(rect.width*rect.height)));
    const w = Math.max(1,Math.round(rect.width*dpr));
    const h = Math.max(1,Math.round(rect.height*dpr));
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    const scale = Math.min(w/this.stageWidth,h/this.stageHeight);
    const vw = Math.round(this.stageWidth*scale), vh = Math.round(this.stageHeight*scale);
    this.viewport = {x:Math.round((w-vw)/2),y:Math.round((h-vh)/2),w:vw,h:vh};
    this.renderAt(this.elapsed);
  }

  renderAt(seconds) {
    if (!this.viewport || this.lost) return;
    this.elapsed = seconds;
    const angle = TAU * (seconds % this.loopSeconds) / this.loopSeconds;
    const animated = !this.reducedMotion && !(this.staticFallback && !this.gl);
    this.meshes.forEach(mesh => animated ? deform(mesh,angle) : mesh.warped.set(mesh.rest));
    if (this.gl) this.drawGL();
    else this.drawSoftware(animated);
  }

  tick(stamp) {
    this.raf = 0;
    if (this.lastTime == null) this.lastTime = stamp;
    const dt = stamp - this.lastTime;
    const fps = this.gl ? 30 : 20;
    if (dt >= 1000/fps - 1) {
      this.renderAt(this.elapsed + Math.min(dt,120)/1000);
      this.lastTime = stamp;
    }
    this.raf = requestAnimationFrame(this.tick);
  }

  schedule() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.lastTime = null;
    if (!this.paused && !this.reducedMotion && !document.hidden && !this.lost && (this.gl || !this.staticFallback)) {
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  setPaused(value) { this.paused = Boolean(value); this.schedule(); }
  setReducedMotion(value) {
    this.reducedMotion = Boolean(value);
    this.renderAt(this.elapsed);
    this.schedule();
  }
  destroy() {
    this.paused = true;
    this.schedule();
    this.resizeObserver.disconnect();
    this.preference.removeEventListener?.("change",this.onPreference);
    document.removeEventListener("visibilitychange",this.onVisibility);
    this.canvas.removeEventListener("webglcontextlost",this.onContextLost);
    this.canvas.removeEventListener("webglcontextrestored",this.onContextRestored);
    if (this.gl && !this.lost) {
      for (const mesh of this.meshes) {
        this.gl.deleteTexture(mesh.gl.tex);
        for (const key of ["point","uv","indices"]) this.gl.deleteBuffer(mesh.gl[key]);
      }
      this.gl.deleteProgram(this.program);
    }
  }
}

// Original movement regions from 《同桌》, ordered to match the four image layers.
export const panels = [
  {
    box: [2055, 8, 281, 271],
    parts: [
      { kind: "listen", x: 0.535, y: 0.254, rx: 0.221, ry: 0.25, phase: 0.3, strength: 0.54, direction: 1 },
      { kind: "breathe", x: 0.53, y: 0.592, rx: 0.355, ry: 0.35, phase: 2.6, strength: 0.42, direction: 1 },
    ]
  },
  {
    box: [-13, 175, 849, 566],
    parts: [
      { kind: "listen", x: 0.13, y: 0.29, rx: 0.11, ry: 0.22, phase: 2.7, strength: 0.64, direction: 1 },
      { kind: "gesture", x: 0.075, y: 0.765, rx: 0.1, ry: 0.096, phase: 0.6, strength: 0.7, direction: 1 },
      { kind: "nod", x: 0.366, y: 0.28, rx: 0.12, ry: 0.24, phase: 2.1, strength: 0.6, direction: 1 },
      { kind: "type", x: 0.304, y: 0.716, rx: 0.078, ry: 0.082, phase: 0.1, strength: 1.5, direction: 1 },
      { kind: "type", x: 0.415, y: 0.715, rx: 0.066, ry: 0.079, phase: 2.55, strength: 1.65, direction: -1 },
      { kind: "listen", x: 0.628, y: 0.29, rx: 0.129, ry: 0.25, phase: 1.75, strength: 0.71, direction: 1 },
      { kind: "write", x: 0.603, y: 0.757, rx: 0.084, ry: 0.121, phase: 3.5, strength: 1.35, direction: 1 },
      { kind: "talk", x: 0.844, y: 0.404, rx: 0.064, ry: 0.063, phase: 1.15, strength: 0.85, direction: 1 },
      { kind: "nod", x: 0.853, y: 0.31, rx: 0.127, ry: 0.22, phase: 0.15, strength: 0.59, direction: 1 },
      { kind: "gesture", x: 0.814, y: 0.683, rx: 0.117, ry: 0.156, phase: 0.5, strength: 1.07, direction: 1 },
    ]
  },
  {
    box: [792, 181, 843, 562],
    parts: [
      { kind: "listen", x: 0.13, y: 0.312, rx: 0.117, ry: 0.223, phase: 2.7, strength: 0.77, direction: 1 },
      { kind: "breathe", x: 0.15, y: 0.506, rx: 0.094, ry: 0.14, phase: 2.1, strength: 0.58, direction: 1 },
      { kind: "listen", x: 0.375, y: 0.311, rx: 0.122, ry: 0.236, phase: 0.18, strength: 0.62, direction: 1 },
      { kind: "talk", x: 0.445, y: 0.423, rx: 0.05, ry: 0.071, phase: 0.2, strength: 1.05, direction: 1 },
      { kind: "gesture", x: 0.427, y: 0.64, rx: 0.14, ry: 0.125, phase: 1, strength: 1.1, direction: 1 },
      { kind: "nod", x: 0.647, y: 0.334, rx: 0.116, ry: 0.228, phase: 2.3, strength: 0.63, direction: 1 },
      { kind: "gesture", x: 0.557, y: 0.54, rx: 0.064, ry: 0.142, phase: 3.02, strength: 1, direction: -1 },
      { kind: "gesture", x: 0.657, y: 0.714, rx: 0.102, ry: 0.117, phase: 2.7, strength: 0.75, direction: 1 },
      { kind: "listen", x: 0.885, y: 0.31, rx: 0.11, ry: 0.212, phase: 4.75, strength: 0.62, direction: 1 },
      { kind: "write", x: 0.844, y: 0.76, rx: 0.088, ry: 0.118, phase: 0.16, strength: 1.2, direction: 1 },
    ]
  },
  {
    box: [1591, 186, 829, 508],
    parts: [
      { kind: "nod", x: 0.13, y: 0.335, rx: 0.117, ry: 0.213, phase: 2.7, strength: 0.65, direction: 1 },
      { kind: "gesture", x: 0.097, y: 0.808, rx: 0.105, ry: 0.105, phase: 0.87, strength: 1.05, direction: 1 },
      { kind: "nod", x: 0.366, y: 0.345, rx: 0.118, ry: 0.229, phase: 0.5, strength: 0.65, direction: 1 },
      { kind: "type", x: 0.286, y: 0.767, rx: 0.078, ry: 0.1, phase: 1.1, strength: 1.48, direction: 1 },
      { kind: "type", x: 0.422, y: 0.77, rx: 0.073, ry: 0.091, phase: 3.65, strength: 1.49, direction: -1 },
      { kind: "listen", x: 0.613, y: 0.33, rx: 0.148, ry: 0.23, phase: 1, strength: 0.56, direction: 1 },
      { kind: "talk", x: 0.662, y: 0.458, rx: 0.044, ry: 0.06, phase: 2.05, strength: 0.96, direction: 1 },
      { kind: "gesture", x: 0.642, y: 0.625, rx: 0.113, ry: 0.14, phase: 1.65, strength: 1.1, direction: 1 },
      { kind: "listen", x: 0.877, y: 0.35, rx: 0.122, ry: 0.219, phase: 2.65, strength: 0.74, direction: 1 },
      { kind: "talk", x: 0.855, y: 0.449, rx: 0.057, ry: 0.061, phase: 4.9, strength: 0.7, direction: 1 },
      { kind: "gesture", x: 0.854, y: 0.721, rx: 0.116, ry: 0.128, phase: 4, strength: 0.95, direction: -1 },
    ]
  },
];
