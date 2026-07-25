/* FaceMetric — landing stage.
 *
 * Four transparent mosaic frames replace the old procedural 3-D canvas.
 * Scroll position selects a frame directly: there is deliberately no morph,
 * crossfade, interpolation, or animated transform between views.
 */
(function () {
  'use strict';

  var root = document.querySelector('.lp');
  var stage = document.querySelector('.lp-stage');
  var flow = document.querySelector('.lp-flow') || root;
  var angleEl = document.getElementById('lpAngle');
  var frames = Array.prototype.slice.call(document.querySelectorAll('[data-head-frame]'));
  if (!root || !stage || !flow || frames.length !== 4) return;

  var angles = [90, 60, 30, 0];
  var activeFrame = -1;

  function clamp(x, min, max) {
    return x < min ? min : x > max ? max : x;
  }

  function progress() {
    var rect = flow.getBoundingClientRect();
    var span = rect.height - window.innerHeight;
    if (span <= 0) return 0;
    return clamp(-rect.top / span, 0, 1);
  }

  function selectFrame(index) {
    index = clamp(Math.round(index), 0, frames.length - 1);
    if (index === activeFrame) return;
    activeFrame = index;

    frames.forEach(function (frame, frameIndex) {
      frame.classList.toggle('is-active', frameIndex === index);
    });

    stage.setAttribute('data-frame', String(index));
    root.style.setProperty('--t', (index / (frames.length - 1)).toFixed(4));
    if (angleEl) angleEl.textContent = angles[index] + '\u00b0';
  }

  function frameForProgress(value) {
    if (value >= 0.76) return 3;
    if (value >= 0.51) return 2;
    if (value >= 0.26) return 1;
    return 0;
  }

  var queued = false;
  function onScroll() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () {
      queued = false;
      selectFrame(frameForProgress(progress()));
    });
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  /* Content stays visible by default; the observer only adds a short arrival
     settle for readers who have not requested reduced motion. */
  var reduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var acts = document.querySelectorAll('.lp [data-reveal]');
  if (!reduced && 'IntersectionObserver' in window) {
    acts.forEach(function (act) { act.classList.add('pending'); });
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.remove('pending');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
    acts.forEach(function (act) { observer.observe(act); });
  }

  selectFrame(frameForProgress(progress()));

  window.FM_LANDING = {
    refresh: onScroll,
    setT: function (value) {
      selectFrame(frameForProgress(clamp(value, 0, 1)));
    }
  };
})();
