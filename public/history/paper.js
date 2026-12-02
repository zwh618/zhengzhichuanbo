(() => {
  const {gsap, ScrollTrigger} = window;
  const scene = document.getElementById('geography-sequence');
  const land = document.getElementById('land-history');
  if (!gsap || !ScrollTrigger || !scene || !land) return;
  gsap.registerPlugin(ScrollTrigger);
  scene.classList.add('has-archive');
  const rail = land.querySelector('.section-rail');
  const grid = land.querySelector('.land-grid');
  const rows = land.querySelector('.timeline');

  gsap.matchMedia().add({ quiet: '(prefers-reduced-motion: reduce)', any: 'all' }, ({conditions}) => {
    const quiet = conditions.quiet;
    const timeline = gsap.timeline({
      defaults: {ease: 'sine.inOut'},
      scrollTrigger: {id: 'country-to-history', trigger: rail, start: 'top 97%', end: 'top 66%', scrub: true}
    });
    timeline
      .fromTo(scene, {'--history-map': 1}, {'--history-map': 0, duration: .35}, 0)
      .fromTo(rail, {autoAlpha: 0, y: quiet ? 0 : 14}, {autoAlpha: 1, y: 0, duration: .75}, 0)
      .fromTo(grid, {autoAlpha: 0, y: quiet ? 0 : 22}, {autoAlpha: 1, y: 0, duration: .85}, .15);

    gsap.fromTo(rows, {'--archive-rule': 0}, {'--archive-rule': 1, ease: 'none',
      scrollTrigger: {trigger: rows, start: 'top 59%', end: 'bottom 66%', scrub: true}});
    gsap.fromTo(land.querySelector('.archive-terminal'), {opacity: .12}, {opacity: 1,
      scrollTrigger: {trigger: rows.lastElementChild, start: 'top 75%', end: 'bottom 68%', scrub: true}});
  });
  ScrollTrigger.refresh();
  if (location.hash === '#land-reading') {
    window.addEventListener('pageshow', event => {
      if (!event.persisted) document.fonts.ready.then(() => requestAnimationFrame(() => {
        ScrollTrigger.refresh();
        document.getElementById('land-reading').scrollIntoView({behavior: 'instant'});
      }));
    }, {once: true});
  }
})();
