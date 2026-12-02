(() => {
  const scene = document.getElementById('geography-sequence');
  const story = document.getElementById('country-introduction');
  const article = story.querySelector('.geo-context');
  const light = document.getElementById('context-lightfall');
  const { gsap, ScrollTrigger } = window;
  if (!gsap || !ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  const timeline = gsap.timeline({
    defaults: { ease: 'sine.inOut' },
    scrollTrigger: {
      id: 'map-to-context',
      trigger: story,
      start: 'top bottom',
      end: 'top 12%',
      scrub: true,
      onUpdate(self) {
        scene.toggleAttribute('data-question-past', self.progress >= .43);
        scene.toggleAttribute('data-retreat', self.progress > 0);
      }
    }
  });

  // Keep the quiz at its original landing point. Its names are drawn on the
  // same map, so they travel with Zimbabwe after the question has left.
  timeline
    .set(article, { '--region-alpha': 0, '--country-alpha': 0, '--copy-alpha': 0,
      '--region-lift': '12px', '--country-lift': '26px', '--copy-lift': '16px' }, 0)
    .to(scene, { '--frame-alpha': 0, duration: .27 }, .015)
    .to(scene, { '--question-alpha': 0, '--question-lift': '-5vh', duration: .36 }, .06)
    .to(scene, { '--atlas-scale': .955, '--atlas-x': '1.5%', '--atlas-y': '-2%', duration: .32 }, .045)
    .to(scene, { '--atlas-scale': .59, '--atlas-x': '10%', '--atlas-y': '-27%', duration: .55 }, .365)
    .to(scene, { '--atlas-edge': 0, duration: .38 }, .08)
    .to(scene, { '--atlas-alpha': .08, duration: .735 }, .265)
    .to(scene, { '--light-level': 1, duration: .42 }, .055)
    .to(scene, { '--light-level': .93, duration: .28 }, .72)
    .to(article, { '--reading-shade': .50, duration: .31 }, .69)
    .to(article, { '--region-alpha': 1, '--region-lift': '0px', duration: .30 }, .265)
    .to(article, { '--country-alpha': 1, '--country-lift': '0px', duration: .38 }, .335)
    .to(article, { '--copy-alpha': 1, '--copy-lift': '0px', duration: .36 }, .53);

  // This trigger controls rendering only. The single Lightfall instance
  // keeps its own clock and continues falling when the scroll wheel stops.
  function setLightState(trigger) {
    light.dataset.active = String(Boolean(trigger.isActive));
  }
  ScrollTrigger.create({
    trigger: story, start: 'top 99%',
    endTrigger: document.getElementById('archive-end'), end: 'bottom top',
    onToggle: setLightState, onRefresh: setLightState
  });
  window.addEventListener('pageshow', () => ScrollTrigger.update());
  ScrollTrigger.refresh();
})();
