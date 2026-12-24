/* OrbitTrack GSAP layer — mission-control personality:
   telemetry rows tick in from the left in steps, map corners snap,
   sections slide in alternating directions. No-op without GSAP or
   with reduced motion; never hides content. */
(function () {
  "use strict";
  if (!window.gsap) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

  gsap.from(".stage-head > *", {
    x: -34, opacity: 0, duration: .8, stagger: .14, ease: "power3.out", clearProps: "all"
  });
  gsap.from(".map-frame .corner", {
    scale: 2.4, opacity: 0, duration: .55, stagger: .09, ease: "back.out(2.2)", clearProps: "all"
  });
  gsap.from(".tele", {
    x: -26, opacity: 0, duration: .45, stagger: .07, ease: "steps(6)", clearProps: "all",
    scrollTrigger: window.ScrollTrigger ? { trigger: ".tele-grid", start: "top 88%" } : undefined
  });
  gsap.from(".base", {
    x: 44, opacity: 0, duration: .85, ease: "power3.out", clearProps: "all",
    scrollTrigger: window.ScrollTrigger ? { trigger: ".base", start: "top 86%" } : undefined
  });
  gsap.from(".log, .facts article", {
    y: 30, opacity: 0, duration: .7, stagger: .12, ease: "power2.out", clearProps: "all",
    scrollTrigger: window.ScrollTrigger ? { trigger: ".log", start: "top 88%" } : undefined
  });
  /* scrub thumb breathes until first touch */
  var scrub = document.getElementById("timeScrub");
  if (scrub) {
    var tween = gsap.to(scrub, { scale: 1.012, duration: .9, yoyo: true, repeat: -1, ease: "sine.inOut" });
    scrub.addEventListener("pointerdown", function () { tween.kill(); gsap.set(scrub, { scale: 1 }); }, { once: true });
  }
})();
