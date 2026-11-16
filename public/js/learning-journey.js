import { html, raw } from "./ui.js";

const STEPS = [
  { id: "review", label: "Review" },
  { id: "quiz", label: "Quiz" },
  { id: "exam", label: "Timed exam" },
];

const VISUAL_TOPICS = [
  {
    id: "subnetting",
    label: "subnetting",
    match: /\bsubnet(?:ting)?\b|\bsubnet mask\b|\bprefix length\b|\bwildcard mask\b/i,
  },
  {
    id: "vlan",
    label: "VLAN",
    match: /\bVLAN\b|\b802\.1q\b|\btrunk(?:ing)?\b|\bnative VLAN\b/i,
  },
  {
    id: "handshake",
    label: "TCP handshake",
    match: /\bTCP handshake\b|\bSYN-?ACK\b|\bthree-way handshake\b|\bsequence number\b/i,
  },
  {
    id: "ospf",
    label: "OSPF",
    match: /\bOSPF\b|\bLSA\b/i,
  },
  {
    id: "encapsulation",
    label: "encapsulation",
    match: /\bencapsulation\b|\bOSI model\b|\bEthernet frame\b|\bdata link layer\b/i,
  },
];

function boundedMeter(value, max) {
  const maxValue = Math.max(1, Math.floor(Number(max) || 1));
  const numericValue = Number(value);
  const currentValue = Number.isFinite(numericValue)
    ? Math.max(0, Math.min(maxValue, Math.floor(numericValue)))
    : 0;
  const fraction = currentValue / maxValue;
  const scale = Math.max(0.02, fraction);
  return {
    currentValue,
    maxValue,
    fraction,
    scale,
    transform: `scaleX(${scale})`,
  };
}

export function learningJourney(currentStep, guidance) {
  const activeIndex = Math.max(
    0,
    STEPS.findIndex((step) => step.id === currentStep),
  );
  const activeStep = STEPS[activeIndex];
  const progress = activeIndex === 0 ? 0.02 : activeIndex / (STEPS.length - 1);

  return html`
    <section class="learning-journey" aria-label="Suggested learning journey">
      <div class="learning-journey-heading">
        <p class="mono small mb-0">A SIMPLE STUDY ROUTE</p>
        <p class="learning-journey-current">Step ${activeIndex + 1} of ${STEPS.length}: ${activeStep.label}</p>
      </div>
      <div class="learning-journey-track">
        <span class="learning-journey-rail" aria-hidden="true"></span>
        <span class="learning-journey-fill" aria-hidden="true" data-scale="${progress}"></span>
        <ol aria-label="Review, quiz, then exam">
          ${STEPS.map(
            (step, index) => html`
              <li class="${index === activeIndex ? "is-current" : ""}" ${raw(index === activeIndex ? 'aria-current="step"' : "")}>
                <span class="learning-journey-node" aria-hidden="true">${index + 1}</span>
                <span>${step.label}</span>
              </li>
            `,
          )}
        </ol>
      </div>
      <p class="learning-journey-guidance muted mb-0">${guidance}</p>
    </section>
  `;
}

export function visualModuleForText(value) {
  const text = String(value || "");
  return VISUAL_TOPICS.find((topic) => topic.match.test(text)) || null;
}

export function visualStudyLink(value) {
  const topic = visualModuleForText(value);
  if (!topic) return "";
  return html`
    <a class="visual-study-link" href="/app/visuals?module=${topic.id}" data-link>
      Open the ${topic.label} visual
    </a>
  `;
}

export function learningMeter(id, label, value, max) {
  const meter = boundedMeter(value, max);
  return html`
    <div class="learning-meter" data-learning-meter="${id}">
      <div class="learning-meter-label">
        <span>${label}</span>
        <span data-meter-value>${meter.currentValue} of ${meter.maxValue}</span>
      </div>
      <div
        class="learning-meter-track"
        role="progressbar"
        aria-label="${label}"
        aria-valuemin="0"
        aria-valuemax="${meter.maxValue}"
        aria-valuenow="${meter.currentValue}"
        aria-valuetext="${meter.currentValue} of ${meter.maxValue}"
      >
        <span
          class="learning-meter-fill"
          data-meter-fill
          aria-hidden="true"
          data-scale="${meter.scale}"
        ></span>
      </div>
    </div>
  `;
}

export function updateLearningMeter(root, id, value, max) {
  const meterElement = root.querySelector(`[data-learning-meter="${id}"]`);
  if (!meterElement) return;
  const progressBar = meterElement.querySelector('[role="progressbar"]');
  const valueElement = meterElement.querySelector("[data-meter-value]");
  const fill = meterElement.querySelector("[data-meter-fill]");
  const meter = boundedMeter(value, max);
  if (!progressBar || !valueElement || !fill) return;

  valueElement.textContent = `${meter.currentValue} of ${meter.maxValue}`;
  progressBar.setAttribute("aria-valuemax", String(meter.maxValue));
  progressBar.setAttribute("aria-valuenow", String(meter.currentValue));
  progressBar.setAttribute(
    "aria-valuetext",
    `${meter.currentValue} of ${meter.maxValue}`,
  );
  fill.style.transform = meter.transform;
}

export function learningScore(value, label) {
  const numericValue = Number(value);
  const score = Number.isFinite(numericValue)
    ? Math.max(0, Math.min(100, Math.round(numericValue)))
    : 0;
  const meter = boundedMeter(score, 100);

  return html`
    <div class="learning-score">
      <div class="learning-meter-label">
        <span>${label}</span>
        <strong>${score}%</strong>
      </div>
      <div
        class="learning-meter-track"
        role="progressbar"
        aria-label="${label}"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow="${score}"
        aria-valuetext="${score}%"
      >
        <span
          class="learning-meter-fill"
          aria-hidden="true"
          data-scale="${meter.scale}"
        ></span>
      </div>
    </div>
  `;
}
