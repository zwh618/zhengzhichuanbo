(() => {
  // The gallery and the titles share one locally bundled copy of React.
  const url = new URL('flex.js', document.currentScript.src);
  let loading;
  window.loadArchiveVisuals = () => loading ??= new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = () => resolve(window.PoliticalFlex);
    script.onerror = reject;
    document.head.append(script);
  });
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const visible = new Set();
  const mounted = new WeakSet();
  const land = document.querySelector('#land-question');
  const grid = land.closest('.land-grid');
  const reveal = new MutationObserver(() => { if (visible.has(land)) mount(land); });
  function mount(title) {
    if (quiet.matches || mounted.has(title)) return;
    if (title === land && (getComputedStyle(grid).visibility==='hidden' || Number(getComputedStyle(grid).opacity)<.12)) return;
    mounted.add(title);
    window.loadArchiveVisuals().then(runtime => {
      const source = title.querySelector('.heading-copy');
      const host = document.createElement('span');
      host.className = 'heading-effect';
      host.setAttribute('aria-hidden','true');
      source.after(host);
      runtime.mountHeading(host, source);
      if (title===land) reveal.disconnect();
      observer.unobserve(title);
      visible.delete(title);
    }).catch(() => { /* The original heading remains visible if loading fails. */ });
  }
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (isIntersecting) { visible.add(target); mount(target); }
      else visible.delete(target);
    }
  },{threshold:.35});
  reveal.observe(grid,{attributes:true,attributeFilter:['style']});
  document.querySelectorAll('[data-particle-heading]').forEach(title=>observer.observe(title));
  quiet.addEventListener('change',()=>visible.forEach(mount));
})();
