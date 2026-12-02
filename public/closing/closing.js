const panorama = document.querySelector("#tableau");
const canvas = panorama.querySelector("canvas");
const toggle = document.querySelector(".tableau-toggle");
const preference = matchMedia("(prefers-reduced-motion: reduce)");
let paused = preference.matches;
let visible = false;
let started = false;
let engine;

function updatePlayback() {
  if (!engine) return;
  engine.setPaused(paused || !visible);
  const label = paused ? "播放插画动画" : "暂停插画动画";
  toggle.title = label;
  toggle.setAttribute("aria-label", label);
  toggle.firstElementChild.textContent = paused ? "▷" : "Ⅱ";
}

async function start() {
  started = true;
  const images = [...panorama.querySelectorAll("img")];
  try {
    const [{ TableauMotion, panels }] = await Promise.all([
      import("./tableau-motion.js"),
      Promise.all(images.map(image => image.decode())),
    ]);
    engine = new TableauMotion(canvas, images, panels, {
      stageWidth: 2400, stageHeight: 700, loopSeconds: 12,
    });
    canvas.addEventListener("webglcontextlost", () => panorama.removeAttribute("data-motion-ready"));
    canvas.addEventListener("webglcontextrestored", () => panorama.setAttribute("data-motion-ready", ""));
    panorama.setAttribute("data-motion-ready", "");
    toggle.hidden = false;
    updatePlayback();
  } catch {
    // Keep the original four transparent layers visible when rendering is unavailable.
    panorama.removeAttribute("data-motion-ready");
  }
}

new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  if (visible && !started) start();
  else updatePlayback();
}).observe(panorama);

toggle.addEventListener("click", () => {
  paused = !paused;
  if (!paused && engine.reducedMotion) engine.setReducedMotion(false);
  updatePlayback();
});
preference.addEventListener("change", event => {
  paused = event.matches;
  updatePlayback();
});
