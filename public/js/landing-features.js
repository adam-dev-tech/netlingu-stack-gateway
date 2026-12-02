(() => {
  const carousel = document.querySelector("[data-feature-carousel]");
  if (!carousel) return;

  const viewport = carousel.querySelector("[data-feature-viewport]");
  const track = carousel.querySelector("[data-feature-track]");
  const slides = Array.from(carousel.querySelectorAll("[data-feature-slide]"));
  const previousButton = carousel.querySelector("[data-feature-previous]");
  const nextButton = carousel.querySelector("[data-feature-next]");
  const toggleButton = carousel.querySelector("[data-feature-toggle]");
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (
    !viewport ||
    !track ||
    slides.length < 2 ||
    !previousButton ||
    !nextButton ||
    !toggleButton
  ) {
    return;
  }

  let activeIndex = slides.findIndex((slide) => slide.getAttribute("aria-hidden") !== "true");
  let manuallyPaused = motionPreference.matches;
  let interactionPaused = false;
  let inView = !("IntersectionObserver" in window);
  let timer;

  if (activeIndex < 0) activeIndex = 0;

  function canAutoAdvance() {
    return (
      !manuallyPaused &&
      !interactionPaused &&
      inView &&
      !document.hidden &&
      !motionPreference.matches
    );
  }

  function renderSlide() {
    slides.forEach((slide, index) => {
      const active = index === activeIndex;
      slide.setAttribute("aria-hidden", String(!active));
      if (active) {
        slide.removeAttribute("inert");
      } else {
        slide.setAttribute("inert", "");
      }
    });
    track.style.transform = `translateX(-${activeIndex * 100}%)`;
    viewport.setAttribute("aria-live", canAutoAdvance() ? "off" : "polite");
  }

  function renderControls() {
    const reducedMotion = motionPreference.matches;
    toggleButton.disabled = reducedMotion;
    toggleButton.textContent = reducedMotion
      ? "Auto-play off"
      : manuallyPaused
        ? "Play"
        : "Pause";
    toggleButton.setAttribute(
      "aria-label",
      reducedMotion
        ? "Automatic slides are off because reduced motion is enabled"
        : manuallyPaused
          ? "Resume automatic feature slides"
          : "Pause automatic feature slides",
    );
  }

  function syncTimer() {
    window.clearInterval(timer);
    if (canAutoAdvance()) {
      timer = window.setInterval(() => {
        activeIndex = (activeIndex + 1) % slides.length;
        renderSlide();
      }, 7000);
    }
    renderControls();
    renderSlide();
  }

  function moveSlide(direction) {
    activeIndex = (activeIndex + direction + slides.length) % slides.length;
    renderSlide();
    syncTimer();
  }

  previousButton.addEventListener("click", () => moveSlide(-1));
  nextButton.addEventListener("click", () => moveSlide(1));
  toggleButton.addEventListener("click", () => {
    manuallyPaused = !manuallyPaused;
    syncTimer();
  });

  carousel.addEventListener("pointerenter", () => {
    interactionPaused = true;
    syncTimer();
  });
  carousel.addEventListener("pointerleave", () => {
    interactionPaused = false;
    syncTimer();
  });
  carousel.addEventListener("focusin", () => {
    interactionPaused = true;
    syncTimer();
  });
  carousel.addEventListener("focusout", (event) => {
    if (!carousel.contains(event.relatedTarget)) {
      interactionPaused = false;
      syncTimer();
    }
  });
  document.addEventListener("visibilitychange", syncTimer);

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        syncTimer();
      },
      { threshold: 0.2 },
    );
    observer.observe(carousel);
  }

  if (motionPreference.addEventListener) {
    motionPreference.addEventListener("change", (event) => {
      manuallyPaused = event.matches;
      syncTimer();
    });
  } else {
    motionPreference.addListener((event) => {
      manuallyPaused = event.matches;
      syncTimer();
    });
  }

  syncTimer();
})();
