window.mountPosterStudy = function mountPosterStudy(content, original, target) {
  const board = content.querySelector('.poster-board');
  const sheet = board.querySelector('.poster-sheet');
  const loupe = sheet.querySelector('.poster-loupe');
  const diagram = board.querySelector('svg');
  const explanation = content.querySelector('.poster-explanation');
  const svg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const notes = [...board.querySelectorAll('.poster-callout')].map(el => {
    const button = el.querySelector('button');
    const trace = svg('g'), line = svg('path'), dot = svg('circle'), reticle = svg('path');
    trace.classList.add('poster-trace');
    line.classList.add('poster-curve');
    reticle.classList.add('poster-reticle');
    dot.setAttribute('r', '3.2');
    trace.append(line, dot, reticle);
    diagram.append(trace);
    return {
      el, button, trace, line, dot, reticle, id:button.id, paragraph:document.getElementById(button.getAttribute('aria-controls')),
      x:Number(el.dataset.x), y:Number(el.dataset.y), zoom:Number(el.dataset.zoom)
    };
  });
  const controller = new AbortController();
  const listen = (el, type, listener) => el.addEventListener(type, listener, {signal:controller.signal});
  let pinned = notes.find(note => note.id === target) || null;
  let hover = null, focused = null, active = null, timer = 0;
  loupe.style.backgroundImage = 'url("'+new URL(original, document.baseURI).href+'")';

  function layout() {
    const rect = board.getBoundingClientRect(), photo = sheet.getBoundingClientRect();
    if (!rect.width || !photo.width) return;
    const px = photo.left - rect.left, py = photo.top - rect.top;
    for (const note of notes) {
      const label = note.button.getBoundingClientRect();
      const left = note.el.dataset.side === 'left', dir = left ? 1 : -1;
      const fromX = (left ? label.right : label.left) - rect.left + dir * 5;
      const fromY = label.bottom - rect.top - Math.min(13, label.height * .22);
      const toX = px + photo.width * note.x, toY = py + photo.height * note.y;
      const mark = Math.min(22, photo.width*.052);
      const lineEnd = note===active ? toX-dir*mark : toX;
      const bow = Math.min(50, Math.abs(lineEnd-fromX)*.16);
      note.line.setAttribute('d', [
        'M',fromX,fromY,'Q',(fromX+lineEnd)/2,(fromY+toY)/2-bow,lineEnd,toY
      ].join(' '));
      note.dot.setAttribute('cx', toX);
      note.dot.setAttribute('cy', toY);
      if (note !== active) continue;
      note.reticle.setAttribute('transform','translate('+toX+' '+toY+')');
      const hMark = mark*.64;
      note.reticle.setAttribute('d', [
        'M',-mark,-hMark+4,'v',-4,'h',5,'M',mark-5,-hMark,'h',5,'v',4,
        'M',mark,hMark-4,'v',4,'h',-5,'M',-mark+5,hMark,'h',-5,'v',-4
      ].join(' '));
      explanation.style.left = (note.el.getBoundingClientRect().left - rect.left)+'px';
      explanation.style.top = (label.bottom - rect.top + 6)+'px';
      const w = photo.width, h = photo.height;
      const lensW = Math.min(w*.82, 275), lensH = lensW * (note.id==='cup' ? .69 : .49);
      const x = w*note.x, y = h*note.y;
      const leftEdge = Math.min(w-lensW, Math.max(0,x-lensW/2));
      const topEdge = Math.min(h-lensH, Math.max(0,y-lensH/2));
      Object.assign(loupe.style,{
        width:lensW+'px', height:lensH+'px', left:leftEdge+'px', top:topEdge+'px',
        backgroundSize:(w*note.zoom)+'px '+(h*note.zoom)+'px',
        backgroundPosition:(x*(1-note.zoom)-leftEdge)+'px '+(y*(1-note.zoom)-topEdge)+'px'
      });
    }
  }
  function show(note) {
    if (note === active) return;
    active = note;
    if (note) board.dataset.active = note.id;
    else delete board.dataset.active;
    for (const entry of notes) {
      const selected = entry === note;
      entry.paragraph.hidden = !selected;
      entry.button.setAttribute('aria-expanded', String(selected));
      entry.trace.classList.toggle('is-active', selected);
    }
    layout();
  }
  function update() { show(hover || focused || pinned); }
  function enter(note) { clearTimeout(timer); hover = note; update(); }
  function leave() {
    clearTimeout(timer);
    timer = setTimeout(()=>{hover=null;update();},150);
  }
  function toggle(note) {
    clearTimeout(timer);
    pinned = pinned===note ? null : note;
    hover = focused = null;
    update();
  }
  function clear() {
    clearTimeout(timer);
    pinned = hover = focused = null;
    update();
  }
  for (const note of notes) {
    listen(note.button,'pointerenter',e=>{if(e.pointerType!=='touch') enter(note);});
    listen(note.button,'pointerleave',leave);
    listen(note.button,'focus',()=>{if(note.button.matches(':focus-visible')){focused=note;update();}});
    listen(note.button,'blur',()=>{focused=null;update();});
    listen(note.button,'click',()=>toggle(note));
  }
  function hit(e) {
    const rect = sheet.getBoundingClientRect();
    const x = (e.clientX-rect.left)/rect.width, y = (e.clientY-rect.top)/rect.height;
    if (y < .115) return notes[0];
    if (y < .50) return x>=.348 && x<=.605 && y>=.218 && y<=.37 ? notes[2] : notes[1];
    return y < .786 ? notes[3] : notes[4];
  }
  listen(sheet,'pointermove',e=>{if(e.pointerType!=='touch')enter(hit(e));});
  listen(sheet,'pointerleave',leave);
  listen(sheet,'click',e=>toggle(hit(e)));
  listen(explanation,'pointerenter',()=>{if(active) enter(active);});
  listen(explanation,'pointerleave',leave);
  listen(document,'pointerdown',e=>{
    if (!e.target.closest('.poster-sheet,.poster-callout,.poster-explanation,.full-print')) clear();
  });
  listen(document,'keydown',e=>{if(e.key==='Escape' && !content.querySelector('dialog[open]'))clear();});
  const observer = new ResizeObserver(layout);
  observer.observe(board);
  for (const note of notes) observer.observe(note.button);
  show(pinned);
  layout();
  return ()=>{controller.abort();observer.disconnect();clearTimeout(timer);};
};
