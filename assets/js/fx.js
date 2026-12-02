/* GThrift: home page motion.
   - sections fade up as they scroll into view
   - the hero glow and cards drift a little with the pointer
   Nothing is hidden unless this script runs, and nothing runs for people who prefer reduced motion. */
(function () {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // ---------- scroll reveal ----------
  const targets = [];
  document.querySelectorAll("[data-reveal]").forEach((el) => targets.push(el));
  document.querySelectorAll("[data-reveal-children]").forEach((parent) => {
    Array.from(parent.children).forEach((child, i) => {
      child.style.setProperty("--i", i);
      targets.push(child);
    });
  });

  // only things below the fold start hidden, so the first screen never flashes
  const fold = () => window.innerHeight * 0.92;
  let pending = targets.filter((el) => el.getBoundingClientRect().top > fold());
  pending.forEach((el) => el.classList.add("reveal"));

  // Reveal whatever has scrolled into view. A plain position check on scroll, on resize and on a
  // short timer, so a missed event can never leave content hidden.
  function check() {
    const line = fold();
    pending = pending.filter((el) => {
      if (el.getBoundingClientRect().top > line) return true;
      el.classList.add("in");
      return false;
    });
    if (!pending.length) stop();
  }
  let timer = setInterval(check, 150);
  function stop() {
    clearInterval(timer);
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", onScroll);
  }
  let raf = 0;
  function onScroll() {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; check(); });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  check();

  // ---------- hero pointer drift ----------
  const hero = document.querySelector(".hero-v2");
  const art = document.querySelector(".hero-art");
  if (hero && art && window.matchMedia("(hover: hover)").matches) {
    let pr = 0;
    hero.addEventListener("pointermove", (e) => {
      cancelAnimationFrame(pr);
      pr = requestAnimationFrame(() => {
        const r = hero.getBoundingClientRect();
        art.style.setProperty("--px", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        art.style.setProperty("--py", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
      });
    });
    hero.addEventListener("pointerleave", () => {
      art.style.setProperty("--px", 0);
      art.style.setProperty("--py", 0);
    });
  }
})();
