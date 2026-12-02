(() => {
  const journey = document.querySelector("[data-journey]");
  if (!journey) return;

  const panels = Array.from(journey.querySelectorAll("[data-journey-panel]"));
  const stepButtons = Array.from(journey.querySelectorAll("[data-journey-step]"));
  const stepItems = stepButtons.map((button) => button.closest("li")).filter(Boolean);
  const hopFills = Array.from(journey.querySelectorAll("[data-hop-fill]"));
  const devices = new Map(
    Array.from(journey.querySelectorAll("[data-device]")).map((device) => [
      device.dataset.device,
      device,
    ]),
  );
  const packetGroup = journey.querySelector("[data-packet]");
  const packet = packetGroup?.querySelector(".nl-packet");
  const packetHalo = packetGroup?.querySelector(".nl-packet-halo");
  const pduValue = journey.querySelector("[data-journey-pdu]");
  const layerValue = journey.querySelector("[data-journey-layer]");
  const hopValue = journey.querySelector("[data-journey-hop]");
  const countValue = journey.querySelector("[data-journey-count]");
  const backButton = journey.querySelector("[data-journey-back]");
  const nextButton = journey.querySelector("[data-journey-next]");
  const replayButton = journey.querySelector("[data-journey-replay]");
  const pauseButton = journey.querySelector("[data-journey-pause]");
  const stage = journey.querySelector(".nl-stage");

  if (panels.length < 2 || stepButtons.length !== panels.length) return;

  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  const deviceOrder = ["client", "switch", "router", "firewall", "server", "client"];
  const chipValues = [
    { pdu: "Frame", layer: "L2", hop: "Client" },
    { pdu: "Frame", layer: "L2", hop: "Switch" },
    { pdu: "Packet", layer: "L3", hop: "Router" },
    { pdu: "Packet", layer: "L3 and L4", hop: "Firewall" },
    { pdu: "Segment", layer: "L4", hop: "Server" },
    { pdu: "Data", layer: "L7", hop: "Client" },
  ];
  const STEP_DELAY = 4200;
  const PACKET_DURATION = 880;

  let index = 0;
  let paused = motionPreference.matches;
  let hoverPaused = false;
  let inView = !("IntersectionObserver" in window);
  let timer;
  let rafId;
  let animationToken = 0;

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function setChip(element, value) {
    if (!element || element.textContent === value) return;
    element.textContent = value;
    element.classList.remove("is-swap");
    void element.offsetWidth;
    element.classList.add("is-swap");
    window.setTimeout(() => element.classList.remove("is-swap"), 400);
  }

  function clearAdvance() {
    window.clearTimeout(timer);
    timer = undefined;
  }

  function queueAdvance() {
    clearAdvance();
    if (paused || hoverPaused || !inView || document.hidden || index >= panels.length - 1) return;
    timer = window.setTimeout(() => {
      if (!paused && !hoverPaused && inView && !document.hidden) goTo(index + 1);
    }, STEP_DELAY);
  }

  function setPacketVisible(visible) {
    if (!packet || !packetHalo) return;
    packet.classList.toggle("is-visible", visible);
    packetHalo.classList.toggle("is-visible", visible);
  }

  function movePacketTo(path, distance) {
    if (!packetGroup || !path) return;
    const point = path.getPointAtLength(distance);
    packetGroup.setAttribute("transform", `translate(${point.x} ${point.y})`);
  }

  function cancelPacketAnimation() {
    animationToken += 1;
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = undefined;
  }

  function showPacketAtEnd(path, isReturn) {
    if (!path || !packetGroup) return;
    packet?.classList.toggle("is-return", isReturn);
    packetHalo?.classList.toggle("is-return", isReturn);
    movePacketTo(path, path.getTotalLength());
    setPacketVisible(true);
  }

  function animatePacket(path, isReturn) {
    if (!path) {
      setPacketVisible(false);
      return;
    }
    cancelPacketAnimation();
    packet?.classList.toggle("is-return", isReturn);
    packetHalo?.classList.toggle("is-return", isReturn);

    if (motionPreference.matches) {
      showPacketAtEnd(path, isReturn);
      queueAdvance();
      return;
    }

    const token = animationToken;
    const length = path.getTotalLength();
    const start = window.performance.now();
    setPacketVisible(true);

    function frame(now) {
      if (token !== animationToken) return;
      const progress = Math.min(1, (now - start) / PACKET_DURATION);
      const eased =
        progress < 0.5
          ? 2 * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 2) / 2;
      movePacketTo(path, length * eased);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        rafId = undefined;
        queueAdvance();
      }
    }

    rafId = window.requestAnimationFrame(frame);
  }

  function setHopState(targetIndex) {
    hopFills.forEach((path) => {
      const step = Number(path.dataset.hopFill);
      const isActive = step === targetIndex;
      const isDone = step < targetIndex;
      path.classList.toggle("is-active", isActive);
      path.classList.toggle("is-done", isDone && !isActive);
      if (path.classList.contains("is-done")) {
        path.style.strokeDashoffset = "0";
        return;
      }
      if (isActive) {
        const length = path.getTotalLength();
        path.style.strokeDasharray = String(length);
        if (motionPreference.matches) {
          path.style.strokeDashoffset = "0";
        } else {
          path.style.strokeDashoffset = String(length);
          void path.getBoundingClientRect();
          path.style.strokeDashoffset = "0";
        }
        return;
      }
      const length = path.getTotalLength();
      path.style.transition = "none";
      path.style.strokeDasharray = String(length);
      path.style.strokeDashoffset = String(length);
      void path.getBoundingClientRect();
      path.style.transition = "";
    });
  }

  function goTo(nextIndex) {
    const target = Math.min(Math.max(nextIndex, 0), panels.length - 1);
    index = target;

    panels.forEach((panel, panelIndex) => {
      panel.hidden = panelIndex !== index;
    });

    stepButtons.forEach((button, buttonIndex) => {
      const current = buttonIndex === index;
      button.setAttribute("aria-current", current ? "step" : "false");
    });

    stepItems.forEach((item, itemIndex) => {
      item.classList.toggle("is-current", itemIndex === index);
      item.classList.toggle("is-done", itemIndex < index);
    });

    devices.forEach((device, name) => {
      device.classList.toggle("is-active", name === deviceOrder[index]);
    });

    const values = chipValues[index];
    setChip(pduValue, values.pdu);
    setChip(layerValue, values.layer);
    setChip(hopValue, values.hop);
    if (countValue) countValue.textContent = `${pad(index + 1)} / ${pad(panels.length)}`;

    if (backButton) backButton.disabled = index === 0;
    if (nextButton) nextButton.disabled = index === panels.length - 1;

    setHopState(index);

    if (index === 0) {
      cancelPacketAnimation();
      packet?.classList.remove("is-return");
      packetHalo?.classList.remove("is-return");
      if (packetGroup) {
        packetGroup.setAttribute("transform", "translate(108 300)");
      }
      setPacketVisible(true);
      queueAdvance();
    } else {
      const returnHop = index === panels.length - 1;
      const path = journey.querySelector(`[data-hop-fill="${index}"]`);
      animatePacket(path, returnHop);
    }
  }

  function setPaused(nextPaused) {
    paused = nextPaused;
    if (paused) {
      clearAdvance();
    } else {
      queueAdvance();
    }
    renderPauseButton();
  }

  function renderPauseButton() {
    if (!pauseButton) return;
    const reduced = motionPreference.matches;
    pauseButton.disabled = reduced;
    if (reduced) {
      pauseButton.textContent = "Auto-play off";
      pauseButton.setAttribute("aria-label", "Automatic walkthrough is off because reduced motion is enabled");
    } else if (paused) {
      pauseButton.textContent = "Play";
      pauseButton.setAttribute("aria-label", "Resume the automatic walkthrough");
    } else {
      pauseButton.textContent = "Pause";
      pauseButton.setAttribute("aria-label", "Pause the automatic walkthrough");
    }
  }

  stepButtons.forEach((button) => {
    button.addEventListener("click", () => {
      goTo(Number(button.dataset.journeyStep));
    });
  });

  backButton?.addEventListener("click", () => goTo(index - 1));
  nextButton?.addEventListener("click", () => goTo(index + 1));
  replayButton?.addEventListener("click", () => {
    goTo(0);
  });
  pauseButton?.addEventListener("click", () => setPaused(!paused));

  stage?.addEventListener("pointerenter", () => {
    hoverPaused = true;
    clearAdvance();
  });
  stage?.addEventListener("pointerleave", () => {
    hoverPaused = false;
    queueAdvance();
  });
  journey.addEventListener("focusin", () => {
    hoverPaused = true;
    clearAdvance();
  });
  journey.addEventListener("focusout", (event) => {
    if (!journey.contains(event.relatedTarget)) {
      hoverPaused = false;
      queueAdvance();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) clearAdvance();
    else queueAdvance();
  });

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
        if (inView) queueAdvance();
        else clearAdvance();
      },
      { threshold: 0.2 },
    );
    observer.observe(journey);
  }

  function handleMotionPreference() {
    if (motionPreference.matches) {
      setPaused(true);
      packet?.classList.remove("is-return");
      const path = journey.querySelector(`[data-hop-fill="${index}"]`);
      if (index > 0 && path) showPacketAtEnd(path, index === panels.length - 1);
    } else {
      setPaused(false);
      goTo(index);
    }
  }

  if (motionPreference.addEventListener) {
    motionPreference.addEventListener("change", handleMotionPreference);
  } else {
    motionPreference.addListener(handleMotionPreference);
  }

  renderPauseButton();
  goTo(0);
})();
