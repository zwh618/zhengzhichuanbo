(() => {
  const figure = document.querySelector('#history-orbit');
  const stage = figure.querySelector('.orbit-stage'), year = figure.querySelector('.orbit-year');
  const caption = figure.querySelector('figcaption p'), pages = figure.querySelector('.orbit-pages');
  const buttons = [...document.querySelectorAll('#land-history .history-period')];
  const grid = figure.closest('.land-grid');
  const periods = window.historyGalleryPeriods;
  if (!periods?.length || !buttons.length || periods.length!==buttons.length) return;
  let active = 0, choices = periods.map(()=>0), render, manualY = null, frame = 0, watching = false, lastScroll = -Infinity;
  const flatImage=stage.querySelector('img');
  const selectFromGallery = index => select(index,true);

  function paint() {
    const period = periods[active], photo = period.photos[choices[active]];
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===active)));
    year.textContent = period.year;
    caption.textContent = photo.caption;
    figure.dataset.period = String(active);
    pages.hidden = period.photos.length<2;
    // Keep the pressed photo button in the DOM so keyboard focus survives the switch.
    while (pages.childElementCount > period.photos.length) pages.lastElementChild.remove();
    period.photos.forEach((_,i)=>{
      let b = pages.children[i];
      if (!b) {
        b=document.createElement('button');b.type='button';b.textContent=String(i+1).padStart(2,'0');
        b.addEventListener('click',()=>{
          choices=choices.map((n,j)=>j===active?i:n);
          manualY=scrollY;paint();
        });pages.append(b);
      }
      b.setAttribute('aria-label',period.year+'，第 '+(i+1)+' 张图片');
      b.setAttribute('aria-pressed',String(i===choices[active]));
    });
    if (render) render({periods,activeIndex:active,photoIndices:choices,onActiveChange:selectFromGallery});
    else {flatImage.src=photo.src;flatImage.alt=photo.alt;}
  }
  function select(index,manual=false) {
    if (manual) manualY=scrollY;
    if (index!==active) {active=index;paint();}
  }
  buttons.forEach((button,index)=>{
    button.querySelector('.period-year').textContent=periods[index].year;
    button.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse' && performance.now()-lastScroll>90) select(index,true);});
    button.addEventListener('pointermove',e=>{if(e.pointerType==='mouse' && (e.movementX || e.movementY)) select(index,true);});
    button.addEventListener('focus',()=>select(index,true));
    button.addEventListener('click',()=>select(index,true));
    button.addEventListener('keydown',e=>{
      const delta={ArrowDown:1,ArrowRight:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
      if (!delta && e.key!=='Home' && e.key!=='End') return;
      e.preventDefault();
      const next=delta?Math.max(0,Math.min(buttons.length-1,index+delta)):e.key==='Home'?0:buttons.length-1;
      buttons[next].focus({preventScroll:true});
      if(buttons[next].getBoundingClientRect().bottom>innerHeight || buttons[next].getBoundingClientRect().top<75)
        buttons[next].scrollIntoView({block:'nearest',behavior:'instant'});
      select(next,true);
    });
  });
  function followScroll() {
    frame=0;
    if (manualY!==null && Math.abs(scrollY-manualY)<Math.max(55,innerHeight*.13)) return;
    manualY=null;
    if (grid.getBoundingClientRect().top > innerHeight*.1) {select(0);return;}
    const line=innerHeight*.55;
    const rects=buttons.map(b=>b.getBoundingClientRect());
    let index=0;
    for(let i=1;i<rects.length;i++) if(rects[i].top<=line) index=i;
    select(index);
  }
  addEventListener('scroll',()=>{lastScroll=performance.now();if(watching && !frame)frame=requestAnimationFrame(followScroll);},{passive:true});
  const sectionObserver=new IntersectionObserver(([entry])=>{watching=entry.isIntersecting;});
  sectionObserver.observe(grid);
  paint();
  const preload=new IntersectionObserver(([entry])=>{
    if (!entry.isIntersecting) return;
    preload.disconnect();
    window.loadArchiveVisuals().then(runtime=>{render=runtime.mountHistoryGallery(stage);paint();}).catch(()=>{});
  },{rootMargin:'320px'});
  preload.observe(figure);
})();
