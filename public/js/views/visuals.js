import { html, raw, pageHead, setTitle } from "../ui.js";

function box(x, y, width, height, label, className = "") {
  return `
    <g class="visual-box ${className}" transform="translate(${x} ${y})">
      <path class="visual-box-top" d="M0 0 12 -8h${width}L${width} 0z"></path>
      <path class="visual-box-side" d="M${width} 0l12 -8v${height}l-12 8z"></path>
      <rect width="${width}" height="${height}" rx="12"></rect>
      <text x="${width / 2}" y="${height / 2 + 5}" text-anchor="middle">${label}</text>
    </g>
  `;
}

function arrow(x1, y1, x2, y2) {
  return `<line class="visual-arrow" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" marker-end="url(#visual-arrowhead)"></line>`;
}

const MODULES = [
  {
    id: "encapsulation",
    label: "Encapsulation",
    title: "What each layer wraps",
    caption:
      "Each layer adds its own header. The receiver strips exactly the headers its peer added.",
    steps: [
      {
        label: "Application",
        detail:
          "The browser produces an HTTP request. At this point it is just bytes with meaning for the application.",
        svg: `
          ${box(120, 250, 760, 90, "HTTP request", "is-accent")}
        `,
      },
      {
        label: "Transport",
        detail:
          "TCP adds source and destination ports, a sequence number, flags, and a checksum. The unit is now a segment.",
        svg: `
          ${box(120, 250, 150, 90, "TCP header")}
          ${box(280, 250, 600, 90, "HTTP request", "is-accent")}
        `,
      },
      {
        label: "Network",
        detail:
          "IP adds source and destination addresses plus a TTL. The segment becomes a packet.",
        svg: `
          ${box(120, 250, 150, 90, "IP header")}
          ${box(280, 250, 110, 90, "TCP header")}
          ${box(400, 250, 480, 90, "HTTP request", "is-accent")}
        `,
      },
      {
        label: "Data link",
        detail:
          "Ethernet adds source and destination MAC addresses and a frame check sequence. The packet becomes a frame.",
        svg: `
          ${box(60, 250, 140, 90, "Eth header")}
          ${box(210, 250, 110, 90, "IP header")}
          ${box(330, 250, 100, 90, "TCP header")}
          ${box(440, 250, 380, 90, "HTTP request", "is-accent")}
          ${box(830, 250, 110, 90, "FCS")}
        `,
      },
      {
        label: "Physical",
        detail:
          "The frame is serialised into symbols, voltage changes, light, or radio. The medium carries bits, not meaning.",
        svg: `
          <g class="visual-wave">
            <path d="M80 295 q 30 -60 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0"></path>
          </g>
          <text class="visual-note" x="500" y="380" text-anchor="middle">bits on the wire</text>
        `,
      },
    ],
  },
  {
    id: "handshake",
    label: "TCP handshake",
    title: "Three packets before data",
    caption:
      "TCP opens a connection with SYN, SYN-ACK, and ACK. Each side learns the other's starting sequence number.",
    steps: [
      {
        label: "SYN",
        detail:
          "The client chooses an initial sequence number and sends SYN. The server must be listening on the port.",
        svg: `
          ${box(110, 110, 180, 80, "Client")}
          ${box(710, 110, 180, 80, "Server")}
          ${arrow(300, 150, 700, 150)}
          <text class="visual-note" x="500" y="135" text-anchor="middle">SYN · seq=x</text>
        `,
      },
      {
        label: "SYN-ACK",
        detail:
          "The server acknowledges x and sends its own sequence number y. Both directions now have a starting point.",
        svg: `
          ${box(110, 110, 180, 80, "Client")}
          ${box(710, 110, 180, 80, "Server")}
          ${arrow(300, 150, 700, 150)}
          <text class="visual-note" x="500" y="135" text-anchor="middle">SYN · seq=x</text>
          ${arrow(700, 230, 300, 230)}
          <text class="visual-note" x="500" y="215" text-anchor="middle">SYN-ACK · seq=y, ack=x+1</text>
        `,
      },
      {
        label: "ACK",
        detail:
          "The client acknowledges y. The connection is established and application data can flow in both directions.",
        svg: `
          ${box(110, 110, 180, 80, "Client")}
          ${box(710, 110, 180, 80, "Server")}
          ${arrow(300, 140, 700, 140)}
          <text class="visual-note" x="500" y="125" text-anchor="middle">SYN · seq=x</text>
          ${arrow(700, 220, 300, 220)}
          <text class="visual-note" x="500" y="205" text-anchor="middle">SYN-ACK · seq=y, ack=x+1</text>
          ${arrow(300, 300, 700, 300)}
          <text class="visual-note" x="500" y="285" text-anchor="middle">ACK · ack=y+1</text>
          <text class="visual-ok" x="500" y="390" text-anchor="middle">established</text>
        `,
      },
    ],
  },
  {
    id: "subnetting",
    label: "Subnetting",
    title: "Borrow bits, move the boundary",
    caption:
      "A /24 has 24 network bits and 8 host bits. Borrowing two host bits creates four /26 subnets.",
    steps: [
      {
        label: "/24",
        detail:
          "255.255.255.0 leaves eight host bits. That is 256 addresses and 254 usable hosts in one broadcast domain.",
        svg: `
          ${box(80, 240, 520, 80, "network · 24 bits", "is-accent")}
          ${box(610, 240, 310, 80, "host · 8 bits")}
          <text class="visual-note" x="500" y="370" text-anchor="middle">192.168.1.0/24 · 256 addresses</text>
        `,
      },
      {
        label: "/26",
        detail:
          "Borrowing two bits creates four subnets of 64 addresses each: .0, .64, .128, .192.",
        svg: `
          ${box(80, 240, 520, 80, "network · 24 bits", "is-accent")}
          ${box(610, 240, 80, 80, "10", "is-accent")}
          ${box(700, 240, 220, 80, "host · 6 bits")}
          <text class="visual-note" x="500" y="370" text-anchor="middle">four subnets · 64 addresses each · 62 usable</text>
        `,
      },
      {
        label: "Block size",
        detail:
          "Last mask octet 192 gives a block size of 256 − 192 = 64. Subnets start on multiples of the block.",
        svg: `
          <g class="visual-ruler">
            <line x1="80" y1="280" x2="920" y2="280"></line>
            <text x="80" y="250" text-anchor="middle">.0</text>
            <text x="290" y="250" text-anchor="middle">.64</text>
            <text x="500" y="250" text-anchor="middle">.128</text>
            <text x="710" y="250" text-anchor="middle">.192</text>
            <text x="920" y="250" text-anchor="middle">.256</text>
            <text x="80" y="330" text-anchor="middle">64</text>
            <text x="290" y="330" text-anchor="middle">64</text>
            <text x="500" y="330" text-anchor="middle">64</text>
            <text x="710" y="330" text-anchor="middle">64</text>
          </g>
        `,
      },
    ],
  },
  {
    id: "vlan",
    label: "Trunks and VLANs",
    title: "Tags only where they are needed",
    caption:
      "Access ports strip tags. Trunks carry tags so one cable can serve many broadcast domains.",
    steps: [
      {
        label: "Access ports",
        detail:
          "Each access port belongs to one VLAN. Frames leave untagged, so an ordinary host never sees 802.1Q.",
        svg: `
          ${box(90, 100, 180, 70, "Host A")}
          ${box(90, 260, 180, 70, "Host B")}
          ${box(430, 180, 140, 90, "Switch")}
          ${box(760, 100, 150, 70, "VLAN 10")}
          ${box(760, 260, 150, 70, "VLAN 20")}
          ${arrow(270, 135, 430, 200)}
          ${arrow(270, 295, 430, 250)}
          ${arrow(570, 200, 760, 135)}
          ${arrow(570, 250, 760, 295)}
        `,
      },
      {
        label: "Trunk",
        detail:
          "Between switches, one trunk carries all VLANs. Each frame gets an 802.1Q tag with a 12-bit VLAN ID.",
        svg: `
          ${box(80, 180, 160, 90, "Switch A")}
          ${box(760, 180, 160, 90, "Switch B")}
          ${arrow(240, 225, 760, 225)}
          ${box(410, 120, 180, 60, "tag · VLAN 10")}
          ${box(410, 200, 180, 60, "tag · VLAN 20")}
          ${box(410, 280, 180, 60, "native · untagged")}
        `,
      },
      {
        label: "Native VLAN",
        detail:
          "The native VLAN is sent untagged. Both ends must agree, and it should be an unused VLAN, not VLAN 1.",
        svg: `
          ${box(80, 140, 160, 90, "Switch A")}
          ${box(760, 140, 160, 90, "Switch B")}
          ${arrow(240, 185, 760, 185)}
          <text class="visual-warn" x="500" y="130" text-anchor="middle">native VLAN mismatch breaks untagged traffic</text>
          ${box(360, 240, 280, 70, "VLAN 99 · unused", "is-warn")}
          <text class="visual-note" x="500" y="370" text-anchor="middle">set the same native VLAN on both ends</text>
        `,
      },
    ],
  },
  {
    id: "ospf",
    label: "OSPF neighbours",
    title: "From Hello to FULL",
    caption:
      "Neighbours exchange Hellos, compare databases, and synchronise link-state information before routes appear.",
    steps: [
      {
        label: "Hello",
        detail:
          "Routers multicast Hellos on the segment. Area, subnet, timers, and authentication must match.",
        svg: `
          ${box(120, 120, 180, 80, "R1")}
          ${box(700, 120, 180, 80, "R2")}
          ${arrow(300, 160, 700, 160)}
          <text class="visual-note" x="500" y="145" text-anchor="middle">Hello · area 0 · hello 10 / dead 40</text>
        `,
      },
      {
        label: "Database exchange",
        detail:
          "The routers compare sequence numbers and exchange database description packets, then request missing LSAs.",
        svg: `
          ${box(120, 120, 180, 80, "R1")}
          ${box(700, 120, 180, 80, "R2")}
          ${arrow(300, 160, 700, 160)}
          <text class="visual-note" x="500" y="145" text-anchor="middle">DBD / LSR / LSU</text>
          ${arrow(700, 240, 300, 240)}
          <text class="visual-note" x="500" y="225" text-anchor="middle">LSAck</text>
        `,
      },
      {
        label: "FULL",
        detail:
          "Databases are synchronised. Each router runs shortest path first and installs routes. Adjacency should stay FULL.",
        svg: `
          ${box(120, 120, 180, 80, "R1")}
          ${box(700, 120, 180, 80, "R2")}
          ${box(420, 260, 160, 70, "SPF", "is-accent")}
          ${arrow(300, 160, 420, 275)}
          ${arrow(700, 160, 580, 275)}
          <text class="visual-ok" x="500" y="390" text-anchor="middle">state FULL · routes installed</text>
        `,
      },
    ],
  },
];

export const VISUAL_MODULE_IDS = Object.freeze(
  MODULES.map((module) => module.id),
);

function defs() {
  return `
    <defs>
      <marker id="visual-arrowhead" viewBox="0 0 10 10" refX="9" refY="5"
        markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" class="visual-arrowhead"></path>
      </marker>
    </defs>
  `;
}

export function visualModuleMarkup(moduleId, stepIndex = 0, { embedded = false } = {}) {
  const module = MODULES.find((item) => item.id === moduleId);
  if (!module) throw new Error(`Unknown visual module: ${moduleId}`);
  const boundedStep = Math.max(
    0,
    Math.min(module.steps.length - 1, Math.floor(Number(stepIndex) || 0)),
  );
  const step = module.steps[boundedStep];
  const moduleHeading = embedded
    ? html`<h3>${module.title}</h3>`
    : html`<h2>${module.title}</h2>`;

  return html`
    <section class="panel visual-panel ${embedded ? "is-embedded" : ""}" data-visual-module="${module.id}">
      <div class="visual-copy">
        <span class="mono muted small">MODULE ${String(MODULES.indexOf(module) + 1).padStart(2, "0")}</span>
        ${moduleHeading}
        <p>${module.caption}</p>
        <div class="visual-step-copy">
          <span class="badge badge-public">${step.label}</span>
          <p>${step.detail}</p>
        </div>
        <div class="row wrap">
          ${module.steps.map(
            (item, index) => html`
              <button
                class="tool-chip ${index === boundedStep ? "is-active" : ""}"
                type="button"
                data-visual-step="${index}"
                aria-pressed="${index === boundedStep ? "true" : "false"}"
              >
                ${item.label}
              </button>
            `,
          )}
        </div>
        <div class="row mt-16">
          <button class="btn btn-small btn-ghost" type="button" data-visual-prev ${boundedStep === 0 ? "disabled" : ""}>
            Previous
          </button>
          <button class="btn btn-small btn-primary" type="button" data-visual-next ${boundedStep === module.steps.length - 1 ? "disabled" : ""}>
            Next step
          </button>
          <span class="small muted">Step ${boundedStep + 1} of ${module.steps.length}</span>
        </div>
      </div>
      <div class="visual-canvas">
        <svg viewBox="0 0 1000 500" role="img" aria-label="${module.title}, ${step.label}">
          ${raw(defs())}
          <path class="visual-floor" d="M54 414 856 414 910 450 108 450z"></path>
          ${raw(step.svg)}
        </svg>
      </div>
    </section>
  `;
}

export function mountVisualModule(container, moduleId, { embedded = false } = {}) {
  const module = MODULES.find((item) => item.id === moduleId);
  if (!module) throw new Error(`Unknown visual module: ${moduleId}`);
  let stepIndex = 0;

  function renderModule() {
    container.innerHTML = visualModuleMarkup(moduleId, stepIndex, { embedded });
    container.querySelectorAll("[data-visual-step]").forEach((button) => {
      button.addEventListener("click", () => {
        stepIndex = Number(button.dataset.visualStep);
        renderModule();
      });
    });
    container.querySelector("[data-visual-prev]")?.addEventListener("click", () => {
      if (stepIndex > 0) {
        stepIndex -= 1;
        renderModule();
      }
    });
    container.querySelector("[data-visual-next]")?.addEventListener("click", () => {
      if (stepIndex < module.steps.length - 1) {
        stepIndex += 1;
        renderModule();
      }
    });
  }

  renderModule();
}

export function visualModuleForQuery(query) {
  const requestedModule = query?.get("module");
  return MODULES.find((module) => module.id === requestedModule)?.id || MODULES[0].id;
}

export async function render(container, _ctx, query) {
  setTitle("VISUALS", "Visual modules");
  const initialId = visualModuleForQuery(query);

  container.innerHTML = html`
    ${pageHead(
      "Visual modules",
      "Short, animated explanations of the ideas that are hard to hold in your head. Step through each one.",
      "",
      "VISUALS",
    )}
    <div class="visual-tabs" role="tablist" aria-label="Visual modules">
      ${MODULES.map(
        (module, index) => html`
          <button
            class="visual-tab ${module.id === initialId ? "is-active" : ""}"
            type="button"
            role="tab"
            aria-selected="${module.id === initialId ? "true" : "false"}"
            data-visual-tab="${module.id}"
          >
            ${module.label}
          </button>
        `,
      )}
    </div>
    <div id="visual-stage" class="mt-16"></div>
  `;

  const stage = container.querySelector("#visual-stage");
  let activeId = initialId;

  container.querySelectorAll("[data-visual-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      activeId = button.dataset.visualTab;
      container.querySelectorAll("[data-visual-tab]").forEach((tab) => {
        const active = tab.dataset.visualTab === activeId;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
      });
      mountVisualModule(stage, activeId);
    });
  });

  mountVisualModule(stage, activeId);
}
