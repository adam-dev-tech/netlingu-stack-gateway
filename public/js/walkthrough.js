import { html } from "./ui.js";

const TONES = ["mint", "green", "violet", "orange", "sand", "mint"];
let sceneCount = 0;

function clampIndex(index, count) {
  const numeric = Number(index);
  const rounded = Number.isFinite(numeric) ? Math.round(numeric) : 0;
  return Math.max(0, Math.min(count - 1, rounded));
}

function pad(value) {
  return String(value).padStart(2, "0");
}

/**
 * Lay out up to six isometric nodes along the same diagonal used by the
 * landing walkthrough. Returns plain data so it can be tested without a DOM.
 */
export function walkGeometry(count) {
  const total = Math.max(1, Math.min(6, Math.round(Number(count) || 1)));
  if (total === 1) {
    return { count: 1, nodes: [{ x: 320, y: 150 }], path: "M 320 150" };
  }

  const left = 96;
  const right = 544;
  const top = 74;
  const bottom = 224;
  const nodes = [];

  for (let index = 0; index < total; index += 1) {
    const fraction = index / (total - 1);
    nodes.push({
      x: Math.round(left + (right - left) * fraction),
      y: Math.round(bottom - (bottom - top) * fraction),
    });
  }

  let path = `M ${nodes[0].x} ${nodes[0].y}`;
  for (let index = 1; index < nodes.length; index += 1) {
    const from = nodes[index - 1];
    const to = nodes[index];
    const delta = to.x - from.x;
    path += ` C ${Math.round(from.x + delta * 0.42)} ${from.y}, ${Math.round(
      to.x - delta * 0.42,
    )} ${to.y}, ${to.x} ${to.y}`;
  }

  return { count: total, nodes, path };
}

export function walkthroughProgress(index, count) {
  const total = Math.max(1, Math.round(Number(count) || 1));
  const current = clampIndex(index, total);
  return {
    current,
    total,
    fraction: total === 1 ? 1 : current / (total - 1),
    percent: total === 1 ? 100 : Math.round((current / (total - 1)) * 100),
  };
}

/**
 * Isometric stage shared by lesson walkthroughs and the exam brief.
 * The caller advances the active node; this only renders the scene.
 */
export function walkScene(count, { label = "Step map", active = -1 } = {}) {
  const geometry = walkGeometry(count);
  const activeIndex = Number.isFinite(Number(active))
    ? clampIndex(active, geometry.count)
    : -1;
  const first = geometry.nodes[0];
  sceneCount += 1;
  const uid = `nl-walk-scene-${sceneCount}`;

  return html`
    <svg
      class="nl-walk-scene"
      viewBox="0 0 640 300"
      role="img"
      aria-label="${label}"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <pattern id="${uid}-grid" width="48" height="28" patternUnits="userSpaceOnUse">
          <path d="M0 14 L24 0 L48 14 L24 28 Z" fill="none" stroke="currentColor" stroke-width="1" />
        </pattern>
        <radialGradient id="${uid}-fade" cx="50%" cy="48%" r="62%">
          <stop offset="52%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </radialGradient>
        <mask id="${uid}-mask">
          <rect x="0" y="0" width="640" height="300" fill="url(#${uid}-fade)" />
        </mask>
      </defs>

      <g class="nl-walk-grid" aria-hidden="true" mask="url(#${uid}-mask)">
        <rect x="0" y="0" width="640" height="300" fill="url(#${uid}-grid)" />
      </g>

      <g class="nl-walk-path-group" aria-hidden="true">
        <path class="nl-walk-path-base" d="${geometry.path}" />
        <path class="nl-walk-path-fill" data-walk-path d="${geometry.path}" />
      </g>

      <g
        class="nl-walk-packet"
        data-walk-packet
        transform="translate(${first.x} ${first.y})"
        aria-hidden="true"
      >
        <circle class="nl-walk-packet-halo" r="13" />
        <circle class="nl-walk-packet-core" r="5" />
      </g>

      <g aria-hidden="true">
        ${geometry.nodes.map(
          (node, index) => html`
            <g
              class="nl-walk-node tone-${TONES[index % TONES.length]}${index === activeIndex ? " is-current" : ""}"
              data-walk-node="${index}"
              transform="translate(${node.x} ${node.y})"
            >
              <ellipse class="nl-walk-node-shadow" cy="31" rx="31" ry="9" />
              <path class="nl-walk-node-face" d="M-31 0 L0 16 L0 28 L-31 12 Z" />
              <path class="nl-walk-node-face nl-walk-node-face-right" d="M31 0 L0 16 L0 28 L31 12 Z" />
              <path class="nl-walk-node-top" d="M0 -16 L31 0 L0 16 L-31 0 Z" />
              <circle class="nl-walk-node-ping" cy="0" r="6" />
              <text class="nl-walk-node-number" x="0" y="5">${index + 1}</text>
            </g>
          `,
        )}
      </g>
    </svg>
  `;
}

function fallbackTitle(timeline, index) {
  const button = timeline[index];
  return button?.textContent?.replace(/\s+/g, " ").trim() || `Part ${index + 1}`;
}

/**
 * Advance a rendered walkthrough. The lesson explainer lets the controller
 * update its live caption; the exam runner passes onSelect so it can render a
 * question while the controller keeps the chips, rail, and node map in sync.
 */
export function bindWalkthrough(root, options = {}) {
  if (!root) return null;

  let query = () => null;
  let queryAll = () => [];
  try {
    query = (selector) => root.querySelector?.(selector) || null;
    queryAll = (selector) => Array.from(root.querySelectorAll?.(selector) || []);
  } catch {
    query = () => null;
    queryAll = () => [];
  }

  const timeline = queryAll("[data-walk-step]");
  const steps = Array.isArray(options.steps)
    ? options.steps.filter((step) => step && step.title)
    : [];
  const count = Math.max(1, steps.length || timeline.length || 1);
  root.setAttribute?.("data-walk-total", String(count));
  const autoPlay = Boolean(options.autoPlay);
  const interval = Math.max(1800, Number(options.interval) || 4600);

  const countLabel = query("[data-walk-count]") || query("[data-explainer-count]");
  const titleLabel = query("[data-walk-title]") || query("[data-explainer-title]");
  const detailLabel = query("[data-walk-detail]") || query("[data-explainer-detail]");
  const partChip = query("[data-walk-chip-part]");
  const focusChip = query("[data-walk-chip-focus]");
  const progressChip = query("[data-walk-chip-progress]");
  const timelineCount = query("[data-walk-timeline-count]");
  const live = query("[data-walk-announce]");
  const panel = query("[data-walk-panel]");
  const nodes = queryAll("[data-walk-node]");
  const path = query("[data-walk-path]");
  const packet = query("[data-walk-packet]");
  const previous = query("[data-walk-prev]") || query("[data-explainer-previous]");
  const next = query("[data-walk-next]") || query("[data-explainer-next]");
  const replay = query("[data-walk-replay]");
  const pause = query("[data-walk-pause]");
  const panels = queryAll("[data-walk-panel]").filter(
    (element) => typeof element?.hidden === "boolean",
  );

  const motionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const prefersReducedMotion = () => Boolean(motionQuery?.matches);
  const hasWindow = typeof window !== "undefined";

  let index = clampIndex(options.initialIndex ?? 0, count);
  let paused = !autoPlay || prefersReducedMotion();
  let hoverPaused = false;
  let timer;
  let swapTimer;
  let firstPaint = true;
  let observer;
  let inView = typeof IntersectionObserver === "undefined";

  const details = root.closest?.("details");
  if (details && !details.open) inView = false;

  function clearTimer() {
    if (timer) {
      window.clearTimeout(timer);
      timer = undefined;
    }
  }

  function queueAdvance() {
    clearTimer();
    if (!hasWindow || !autoPlay || paused || hoverPaused || !inView) return;
    if (prefersReducedMotion() || document.hidden) return;
    if (index >= count - 1) return;
    timer = window.setTimeout(() => {
      if (!paused && !hoverPaused && inView && !document.hidden) {
        goTo(index + 1, { source: "auto" });
      }
    }, interval);
  }

  function updatePauseButton() {
    if (!pause) return;
    if (!autoPlay) {
      pause.disabled = true;
      pause.textContent = "Manual";
      pause.setAttribute("aria-label", "Automatic advance is off for this walkthrough");
      return;
    }
    if (prefersReducedMotion()) {
      pause.disabled = true;
      pause.textContent = "Auto-play off";
      pause.setAttribute(
        "aria-label",
        "Automatic walkthrough is off because reduced motion is enabled",
      );
      return;
    }
    pause.disabled = false;
    pause.textContent = paused ? "Play" : "Pause";
    pause.setAttribute(
      "aria-label",
      paused ? "Resume the automatic walkthrough" : "Pause the automatic walkthrough",
    );
  }

  function goTo(nextIndex, { source = "user" } = {}) {
    index = clampIndex(nextIndex, count);
    const step = steps[index] || {
      title: fallbackTitle(timeline, index),
      detail: "",
    };
    const progress = walkthroughProgress(index, count);

    if (panels.length > 1) {
      panels.forEach((element, panelIndex) => {
        element.hidden = panelIndex !== index;
      });
    }

    if (countLabel) countLabel.textContent = `PART ${index + 1} OF ${count}`;
    if (titleLabel) titleLabel.textContent = step.title;
    if (detailLabel) detailLabel.textContent = step.detail || "";
    if (partChip) partChip.textContent = `${pad(index + 1)} / ${pad(count)}`;
    if (focusChip) focusChip.textContent = step.title;
    if (progressChip) progressChip.textContent = `${progress.percent}%`;
    if (timelineCount) timelineCount.textContent = `${pad(index + 1)} / ${pad(count)}`;
    if (live) live.textContent = `Part ${index + 1} of ${count}: ${step.title}`;

    root.style?.setProperty("--step-progress", String(progress.fraction));
    root.style?.setProperty("--step-count", String(count));

    timeline.forEach((button, buttonIndex) => {
      const isCurrent = buttonIndex === index;
      button.classList?.toggle("is-current", isCurrent);
      button.classList?.toggle("is-complete", buttonIndex < index);
      button.setAttribute?.("aria-pressed", String(isCurrent));
      if (isCurrent) button.setAttribute?.("aria-current", "step");
      else button.removeAttribute?.("aria-current");
    });

    nodes.forEach((node, nodeIndex) => {
      node.classList?.toggle("is-current", nodeIndex === index);
      node.classList?.toggle("is-done", nodeIndex < index);
    });

    if (panel && hasWindow) {
      panel.classList?.remove("is-swap");
      void panel.offsetWidth;
      panel.classList?.add("is-swap");
      if (swapTimer) window.clearTimeout(swapTimer);
      swapTimer = window.setTimeout(
        () => panel.classList?.remove("is-swap"),
        360,
      );
    }

    if (path && typeof path.getTotalLength === "function") {
      const length = path.getTotalLength();
      if (firstPaint) path.style.transition = "none";
      path.style.strokeDasharray = String(length);
      path.style.strokeDashoffset = String(
        length * (1 - (count === 1 ? 1 : index / (count - 1))),
      );
    }

    if (
      packet &&
      path &&
      typeof path.getPointAtLength === "function" &&
      typeof path.getTotalLength === "function"
    ) {
      const length = path.getTotalLength();
      const point = path.getPointAtLength(
        length * (count === 1 ? 1 : index / (count - 1)),
      );
      if (firstPaint) packet.style.transition = "none";
      packet.style.transform = `translate(${point.x}px, ${point.y}px)`;
    }

    if (firstPaint) {
      firstPaint = false;
      if (hasWindow && typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          if (path) path.style.transition = "";
          if (packet) packet.style.transition = "";
        });
      }
    }

    if (previous) previous.disabled = index === 0;
    if (next) next.disabled = index === count - 1;

    options.onSelect?.(index, { count, step, source });
    queueAdvance();
  }

  function setPaused(nextPaused) {
    paused = Boolean(nextPaused);
    if (paused) clearTimer();
    else queueAdvance();
    updatePauseButton();
  }

  timeline.forEach((button, buttonIndex) => {
    button.addEventListener?.("click", () => goTo(buttonIndex));
  });
  previous?.addEventListener?.("click", () => goTo(index - 1));
  next?.addEventListener?.("click", () => goTo(index + 1));
  replay?.addEventListener?.("click", () => {
    goTo(0);
    if (autoPlay && !prefersReducedMotion()) setPaused(false);
  });
  pause?.addEventListener?.("click", () => {
    if (!autoPlay || prefersReducedMotion()) return;
    setPaused(!paused);
  });

  root.addEventListener?.("pointerenter", () => {
    hoverPaused = true;
    clearTimer();
  });
  root.addEventListener?.("pointerleave", () => {
    hoverPaused = false;
    queueAdvance();
  });
  root.addEventListener?.("focusin", () => {
    hoverPaused = true;
    clearTimer();
  });
  root.addEventListener?.("focusout", (event) => {
    if (!root.contains?.(event.relatedTarget)) {
      hoverPaused = false;
      queueAdvance();
    }
  });

  if (options.keyboard !== false) {
    root.addEventListener?.("keydown", (event) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
        return;
      }
      const tag = event.target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        event.target?.isContentEditable
      ) {
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(index + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(index - 1);
      }
    });
  }

  details?.addEventListener("toggle", () => {
    if (details.open) {
      inView = true;
      queueAdvance();
    } else {
      clearTimer();
    }
  });

  if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver(
      (entries) => {
        if (!root.isConnected) {
          observer?.disconnect();
          clearTimer();
          return;
        }
        inView = entries.some((entry) => entry.isIntersecting);
        if (inView) queueAdvance();
        else clearTimer();
      },
      { threshold: 0.2 },
    );
    observer.observe(root);
  }

  const handleMotionPreference = () => {
    if (prefersReducedMotion()) {
      paused = true;
      clearTimer();
    }
    updatePauseButton();
    goTo(index);
  };

  if (motionQuery?.addEventListener) {
    motionQuery.addEventListener("change", handleMotionPreference);
  } else {
    motionQuery?.addListener?.(handleMotionPreference);
  }

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearTimer();
      else queueAdvance();
    });
  }

  updatePauseButton();
  goTo(index);

  return {
    goTo,
    setPaused,
    get index() {
      return index;
    },
    get count() {
      return count;
    },
    destroy() {
      clearTimer();
      if (swapTimer) window.clearTimeout(swapTimer);
      observer?.disconnect();
      motionQuery?.removeEventListener?.("change", handleMotionPreference);
    },
  };
}
