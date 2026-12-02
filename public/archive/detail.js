(() => {
  const {materials, folder} = window.PoliticalArchive;
  const content = document.getElementById('reader-content');
  const from = document.referrer ? new URL(document.referrer) : null;
  const index = new URL('./', location.href);
  const fromGallery = from?.origin === index.origin &&
    [index.pathname, index.pathname+'index.html'].includes(from.pathname);
  if (fromGallery) history.replaceState({...history.state, fromGallery:true},'');
  document.querySelectorAll('.archive-back').forEach(a=>a.addEventListener('click',e=>{
    if(history.state?.fromGallery && !e.metaKey && !e.ctrlKey && !e.shiftKey){e.preventDefault();history.back();}
  }));
  const template = name => document.getElementById(name+'-template').content.cloneNode(true);
  const readerBar = document.querySelector('.reader-bar');
  let soundtrack = null;
  function mountSoundtrack() {
    readerBar.insertBefore(template('mv-sound'), readerBar.lastElementChild);
    soundtrack = readerBar.querySelector('audio');
    soundtrack.volume = 0.3;
    soundtrack.addEventListener('play', () => content.querySelector('video')?.pause());
    if (!document.hidden) {
      // Browsers that require a gesture leave the visible player ready to use.
      soundtrack.play().catch(() => {});
    }
  }
  let disposeStudy = () => {};
  function release() {
    if (soundtrack) {
      soundtrack.pause();
      soundtrack.removeAttribute('src');
      soundtrack.load();
      soundtrack.closest('.mv-sound').remove();
      soundtrack = null;
    }
    disposeStudy(); disposeStudy=()=>{};
    content.querySelectorAll('video').forEach(v=>{v.pause();v.removeAttribute('src');v.load();});
    content.querySelectorAll('iframe').forEach(frame=>frame.remove());
  }
  function player(m) {
    const slot=content.querySelector('.video-slot');
    slot.replaceChildren(template('video'));
    const stage=slot.querySelector('.player-stage'), photo=stage.querySelector('img'), state=stage.querySelector('[role=status]');
    photo.src=folder+m.cover;photo.alt=m.category+'封面';
    state.textContent=m.videoSrc || m.embedUrl ? '' : m.status;
    state.hidden=!state.textContent;
    const caption=slot.querySelector('figcaption');
    caption.textContent=m===materials.mv?'片尾题字 ／ 我们的土地就是我们的繁荣':'纪录片采访静帧';
    if(m.sourceUrl || m.embedUrl) {
      const a=document.createElement('a');a.href=m.sourceUrl || m.embedUrl;a.textContent='查看来源 ↗';caption.append(a);
    }
    let video=null, embed=null, playButton=null;
    function load(time) {
      soundtrack?.pause();
      if(m.videoSrc) {
        if(!video) {
          video=document.createElement('video');video.controls=true;video.playsInline=true;video.preload='metadata';video.poster=photo.src;
          video.addEventListener('play',()=>soundtrack?.pause());
          video.addEventListener('playing',()=>{state.hidden=true});
          video.addEventListener('error',()=>{state.hidden=false;state.textContent='视频加载失败，请检查文件路径或重新打开来源。';
            if(!m.sourceUrl){const a=document.createElement('a');a.href=m.videoSrc;a.textContent=' 查看视频文件 ↗';state.append(a);}
          });
          stage.insertBefore(video,state);video.src=m.videoSrc;video.load();
        }
        if(Number.isFinite(time)) {
          const seek=()=>{video.currentTime=Math.min(time, Number.isFinite(video.duration)?video.duration:time)};
          if(video.readyState)seek();else video.addEventListener('loadedmetadata',seek,{once:true});
        }
        video.play().catch(()=>{if(!video.error){state.hidden=false;state.textContent='可用播放器控件开始播放。';}});
      } else if(m.embedUrl && !embed) {
        embed=document.createElement('iframe');embed.title=m.category+'播放器';embed.allow='autoplay; fullscreen; picture-in-picture';embed.allowFullscreen=true;
        embed.addEventListener('error',()=>{state.hidden=false;state.textContent='播放器加载失败，可通过下方来源链接观看。';});
        embed.src=m.embedUrl;stage.insertBefore(embed,state);
      }
      if(playButton)playButton.hidden=true;
    }
    if(m.videoSrc || m.embedUrl) {
      playButton=document.createElement('button');playButton.type='button';playButton.className='load-video';
      playButton.textContent='播放'+m.category;playButton.addEventListener('click',()=>load());stage.append(playButton);
    }
    for(const [id,time] of Object.entries(m.timestamps || {})) {
      if(!m.videoSrc || !Number.isFinite(time) || time<0)continue;
      const section=document.getElementById(id);if(!section)continue;
      const button=document.createElement('button');button.type='button';button.textContent='播放这段采访';
      button.onclick=()=>{stage.scrollIntoView({block:'center'});load(time);};section.lastElementChild.append(button);
    }
  }
  function poster(m,target) {
    const image=content.querySelector('.study-print'), dialog=content.querySelector('dialog');
    image.src=m.original;dialog.querySelector('img').src=m.original;
    content.querySelector('#enlarge-print').onclick=()=>dialog.showModal();
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.querySelector('[data-zoom]').onclick=e=>{
      const zoom=dialog.toggleAttribute('data-zoomed');e.target.textContent=zoom?'适合窗口':'查看原始尺寸';
    };
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
    disposeStudy=window.mountPosterStudy(content, m.original, target);
  }
  function render() {
    release();
    const [id,target]=location.hash.slice(1).split('/');
    const m=Object.hasOwn(materials,id)?materials[id]:null;
    document.body.dataset.material=m?id:'';
    if(!m){document.getElementById('reader-title').textContent='未找到这份档案';content.replaceChildren();return;}
    const title=m.category+'｜'+m.title;
    document.title=title+' · 津巴布韦 2002';
    document.getElementById('reader-title').textContent=title;
    document.getElementById('reader-number').textContent='档案 '+m.number+' ／ 政治传播档案';
    document.getElementById('reader-english').textContent=m.english;
    content.replaceChildren(template(id));
    if (id === 'mv') mountSoundtrack();
    content.querySelectorAll('img[data-file]').forEach(img=>{img.src=folder+img.dataset.file;img.loading='lazy';});
    if(m.mediaType==='video')player(m);else poster(m,target);
    const destination=(id!=='poster' || target==='poster-reading') && target && document.getElementById(target);
    if(destination && content.contains(destination))requestAnimationFrame(()=>{
      destination.scrollIntoView({block:target==='poster-reading' || matchMedia('(max-width:700px)').matches?'start':'center',behavior:'instant'});
      window.ScrollTrigger?.update();
    });
  }
  content.addEventListener('error',e=>{
    if(e.target instanceof HTMLImageElement && !e.target.src.endsWith('/missing.svg'))e.target.src='./public/archive/missing.svg';
  },true);
  window.addEventListener('hashchange',render);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) soundtrack?.pause();
  });
  window.addEventListener('pagehide',release);
  window.addEventListener('pageshow',e=>{if(e.persisted)render();});
  render();
})();
