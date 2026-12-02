(() => {
  const {items} = window.PoliticalArchive;
  const section = document.getElementById('archive');
  const flat = section.querySelector('#gallery-flat');
  const mount = section.querySelector('#gallery-flex');
  const title = section.querySelector('#gallery-title');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const saved = history.state?.archiveReturn;
  let active = Math.max(0, items.findIndex(item => item.id === saved?.id));
  let near = false, loading = false, failed = false, ready = false, unmount = null;

  function caption(i) {
    active = i;
    const item = items[i];
    title.textContent = '';
    const label = document.createElement(item.detailRoute ? 'a' : 'span');
    label.textContent = item.title;
    if (item.detailRoute) label.href = item.detailRoute;
    title.append(label);
  }
  function remember() {
    history.replaceState({...history.state, archiveReturn:{id:items[active].id, y:window.scrollY}}, '');
  }
  section.addEventListener('click', e => {
    if (e.target.closest('a[href*="archive-detail.html"]')) remember();
  });
  function go(item) { if (item.detailRoute) { remember(); location.assign(item.detailRoute); } }
  function center(i, smooth = false) {
    const card = flat.children[i];
    if (!card) return;
    flat.scrollTo({left:card.offsetLeft + card.offsetWidth/2 - flat.clientWidth/2,
      behavior:smooth && !reduce.matches ? 'smooth' : 'instant'});
    caption(i);
  }
  for (const [i,item] of items.entries()) {
    const card = document.createElement(item.detailRoute ? 'a' : 'button');
    if (item.detailRoute) card.href=item.detailRoute;
    else { card.type='button'; card.addEventListener('click',()=>center(i,true)); }
    card.setAttribute('aria-label', item.subtitle+'，'+item.title);
    const img = new Image(); img.alt=item.alt; img.decoding='async'; img.loading='lazy'; img.draggable=false;
    img.onerror=()=>{img.onerror=null;img.src='./public/archive/missing.svg'};
    img.src=item.src; card.append(img); flat.append(card);
  }
  let scrollFrame=0;
  flat.addEventListener('scroll',()=>{
    if (ready || scrollFrame) return;
    scrollFrame=requestAnimationFrame(()=>{
      scrollFrame=0;
      const mid=flat.scrollLeft+flat.clientWidth/2;
      let closest=0, distance=Infinity;
      [...flat.children].forEach((el,i)=>{
        const d=Math.abs(el.offsetLeft+el.offsetWidth/2-mid);
        if(d<distance){closest=i;distance=d;}
      });
      caption(closest);
    });
  },{passive:true});
  // Touch and trackpads already pan the native strip. Mouse users can pull it too.
  let drag = null, skipClick = false;
  flat.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='mouse' || e.button!==0)return;
    skipClick=false;
    drag={id:e.pointerId, x:e.clientX, scroll:flat.scrollLeft, moved:false};
  });
  flat.addEventListener('pointermove',e=>{
    if(!drag || drag.id!==e.pointerId)return;
    if(!e.buttons){drag=null;return;}
    const dx=e.clientX-drag.x;
    if(!drag.moved && Math.abs(dx)<6)return;
    if(!drag.moved)flat.setPointerCapture(e.pointerId);
    drag.moved=true;flat.scrollLeft=drag.scroll-dx;
  });
  flat.addEventListener('pointerup',()=>{skipClick=!!drag?.moved;drag=null;});
  flat.addEventListener('pointercancel',()=>{drag=null;});
  flat.addEventListener('dragstart',e=>e.preventDefault());
  flat.addEventListener('click',e=>{
    if(skipClick){skipClick=false;e.preventDefault();e.stopImmediatePropagation();}
  },true);
  flat.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    const next=(active+(e.key==='ArrowLeft'?-1:1)+items.length)%items.length;
    center(next);flat.children[next].focus({preventScroll:true});
  });
  function fallback() {
    ready=false;
    delete section.dataset.webgl;
    flat.inert=false;
    if(unmount) { unmount(); unmount=null; }
    center(active);
  }
  function showFlex() {
    if (!near || reduce.matches || failed || unmount) return;
    if (!window.PoliticalFlex) {
      if(loading)return;
      loading=true;
      window.loadArchiveVisuals().then(showFlex).catch(()=>{failed=true;fallback();});
      return;
    }
    unmount=window.PoliticalFlex.mount(mount,{
      items, initialIndex:active, onChange:caption, onSelect:(_,item)=>go(item),
      onReady:()=>{ready=true;section.dataset.webgl='ready';flat.inert=true;},
      onUnavailable:()=>{failed=true;queueMicrotask(fallback);}
    });
  }
  const first=active;
  center(first);
  Promise.all([...flat.children].map(c=>c.firstChild.decode().catch(()=>{}))).then(()=>{
    if(!ready && active===first)center(first);
  });
  new IntersectionObserver(([entry])=>{near=entry.isIntersecting;showFlex();}).observe(section);
  reduce.addEventListener('change',()=>reduce.matches ? fallback() : showFlex());
  window.addEventListener('pageshow',e=>{
    if (!e.persisted && saved && performance.getEntriesByType('navigation')[0]?.type==='back_forward') {
      requestAnimationFrame(()=>window.scrollTo({top:saved.y,behavior:'instant'}));
    }
  });
})();
