(function () {
  "use strict";

  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var opening = document.getElementById("opening");
  var regionalMap = document.getElementById("regional-map");
  var progressLine = document.getElementById("progress-line");
  var openingStage = document.querySelector(".cinema-stage");
  var quiz = document.querySelector(".geo-copy");
  var mast = document.querySelector(".hero-mast");
  var heroTitle = document.querySelector("#hero-title span");
  var reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  function sizeMasthead() {
    if (!heroTitle) return;
    var ctx = document.createElement("canvas").getContext("2d");
    ctx.font = "400 100px " + getComputedStyle(heroTitle).fontFamily;
    var box = heroTitle.parentElement;
    var size = Math.min(box.clientWidth * 0.935 / ctx.measureText(heroTitle.textContent).width * 100, box.clientHeight * 1.18);
    heroTitle.style.fontSize = size + "px";
    // The two independent axes keep the headline's margins constant on wide projectors.
    var natural = heroTitle.offsetWidth;
    if (natural > 0) heroTitle.style.setProperty("--type-fit", (box.clientWidth * .935 / natural).toFixed(4));
  }
  new ResizeObserver(sizeMasthead).observe(heroTitle.parentElement);
  document.fonts.ready.then(sizeMasthead);
  sizeMasthead();
  var fadingSections = Array.from(document.querySelectorAll("[data-scroll-fade]"));
  var ticking = false;

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function smoothstep(value) { return value * value * (3 - 2 * value); }
  function setHeroProgress(progress) {
    var p = clamp(progress, 0, 1);
    window.heroProgress = p;
    var phase = function(start, end) {
      return smoothstep(clamp((p - start) / (end - start), 0, 1));
    };
    var away = phase(0, .52);
    var quiet = reducedQuery.matches;
    openingStage.style.setProperty("--mast-shift", (quiet ? 0 : -33 * away) + "vh");
    openingStage.style.setProperty("--mast-scale", quiet ? "1" : (1 - .14 * away).toFixed(4));
    openingStage.style.setProperty("--mast-alpha", (1 - phase(.12,.5)).toFixed(4));
    openingStage.style.setProperty("--art-alpha", (1 - phase(.46,.69)).toFixed(4));
    openingStage.style.setProperty("--quiz-alpha", phase(.65,.91).toFixed(4));
    openingStage.style.setProperty("--quiz-rise", (quiet ? 0 : 25 * (1 - phase(.65,.91))) + "px");
    var ready = p >= .78;
    quiz.inert = !ready;
    quiz.setAttribute("aria-hidden", String(!ready));
    mast.inert = p > .49;
    mast.style.visibility = p > .54 ? "hidden" : "visible";
    window.dispatchEvent(new CustomEvent("hero:progress", { detail: p }));
  }
  function sectionProgress(element) {
    if (!element) return 0;
    var rect = element.getBoundingClientRect();
    var distance = Math.max(1, element.offsetHeight - window.innerHeight);
    return clamp(-rect.top / distance, 0, 1);
  }
  // Use the same scroll position in both directions, including direct chapter links.
  function updateSectionFades() {
    if (reducedQuery.matches) return;
    var height = Math.max(1, window.innerHeight);
    var opacities = fadingSections.map(function (section) {
      var rect = section.getBoundingClientRect();
      var mode = section.dataset.scrollFade;
      var enter = mode === "exit" ? 1 : clamp((.96 - rect.top / height) / .49, 0, 1);
      var exit = mode === "enter" ? 1 : clamp((rect.bottom / height - .07) / .64, 0, 1);
      return smoothstep(Math.min(enter, exit)).toFixed(3);
    });
    fadingSections.forEach(function (section, index) {
      if (section.style.getPropertyValue("--section-opacity") !== opacities[index]) {
        section.style.setProperty("--section-opacity", opacities[index]);
      }
    });
  }
  var heroTween;
  function updateScrollState() {
    ticking = false;
    updateSectionFades();
    var total = document.documentElement.scrollHeight - window.innerHeight;
    if (progressLine) progressLine.style.width = ((total > 0 ? window.scrollY / total : 0) * 100).toFixed(2) + "%";
    var position = sectionProgress(opening);
    // Browser scroll restoration can happen between ScrollTrigger's refresh and
    // its first tick. Reconcile the tween with the actual sticky-track position.
    if (heroTween) {
      if (Math.abs(heroTween.progress() - position) > .001) heroTween.progress(position);
    }
    if (Math.abs((window.heroProgress || 0) - position) > .001) setHeroProgress(position);
  }
  function requestScrollUpdate() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(updateScrollState);
  }

  function initScrollMotion() {
    if (!reducedMotion && window.gsap && window.ScrollTrigger) {
      window.gsap.registerPlugin(window.ScrollTrigger);
      var heroState = { progress: 0 };
      heroTween = window.gsap.fromTo(heroState, { progress: 0 }, {
        progress: 1,
        ease: "none",
        onUpdate: function () {
          setHeroProgress(heroState.progress);
        },
        scrollTrigger: {
          trigger: opening,
          start: "top top",
          end: "bottom bottom",
          scrub: true,
          invalidateOnRefresh: false
        }
      });
      window.ScrollTrigger.refresh();
    } else {
      window.addEventListener("scroll", requestScrollUpdate, { passive: true });
    }
    requestScrollUpdate();
  }
  setHeroProgress(sectionProgress(opening));
  initScrollMotion();
  new ResizeObserver(requestScrollUpdate).observe(document.querySelector("main"));
  reducedQuery.addEventListener("change", requestScrollUpdate);
  window.addEventListener("resize", requestScrollUpdate);
  window.addEventListener("pageshow", function () {
    requestAnimationFrame(function () { requestAnimationFrame(updateScrollState); });
  });
  document.querySelectorAll('.mastnav a[href^="#"], .register-enter').forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      var destination = document.querySelector(link.hash);
      if (!destination) return;
      event.preventDefault();
      history.pushState(null, "", link.hash);
      destination.scrollIntoView({ behavior: reducedQuery.matches ? "instant" : "smooth" });
    });
  });
  window.addEventListener("scroll", requestScrollUpdate, { passive: true });

  var revealButton = document.getElementById("reveal-neighbours");
  if (revealButton) {
    revealButton.addEventListener("click", function () {
      var open = revealButton.getAttribute("aria-pressed") !== "true";
      window.dispatchEvent(new CustomEvent("hero:neighbours", {detail:open}));
      revealButton.setAttribute("aria-pressed", String(open));
      revealButton.innerHTML = open ? "收起答案 <span aria-hidden='true'>−</span>" : "查看邻国 <span aria-hidden='true'>+</span>";
      var note = document.getElementById("map-note");
      if (note) note.textContent = open ? "赞比亚、莫桑比克、南非、博茨瓦纳" : "";
    });
  }

})();
