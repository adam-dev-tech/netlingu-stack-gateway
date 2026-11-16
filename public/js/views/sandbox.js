import { html, raw, pageHead, setTitle, toast } from "../ui.js";

const STORAGE_KEY = "netlingu.sandbox.v1";
const SVG_NS = "http://www.w3.org/2000/svg";

const DEVICE_TYPES = [
  { id: "router", label: "Router", icon: "R" },
  { id: "switch", label: "Switch", icon: "SW" },
  { id: "firewall", label: "Firewall", icon: "FW" },
  { id: "pc", label: "PC", icon: "PC" },
  { id: "server", label: "Server", icon: "SV" },
  { id: "ap", label: "Access point", icon: "AP" },
];

const TYPE_LABELS = Object.fromEntries(
  DEVICE_TYPES.map((type) => [type.id, type.label]),
);

const PRESETS = {
  branch: {
    label: "Branch office",
    devices: [
      { type: "router", name: "Edge-R1", x: 140, y: 120 },
      { type: "firewall", name: "FW-Edge", x: 380, y: 120 },
      { type: "switch", name: "SW-Core", x: 620, y: 120 },
      { type: "pc", name: "Desk-01", x: 520, y: 330 },
      { type: "pc", name: "Desk-02", x: 680, y: 330 },
      { type: "ap", name: "AP-Staff", x: 840, y: 200 },
      { type: "server", name: "SRV-File", x: 840, y: 330 },
    ],
    links: [
      [0, 1],
      [1, 2],
      [2, 3],
      [2, 4],
      [2, 5],
      [2, 6],
    ],
  },
  small: {
    label: "Small office",
    devices: [
      { type: "router", name: "R1", x: 220, y: 180 },
      { type: "switch", name: "SW1", x: 480, y: 180 },
      { type: "pc", name: "PC-1", x: 400, y: 380 },
      { type: "pc", name: "PC-2", x: 560, y: 380 },
      { type: "ap", name: "AP1", x: 700, y: 180 },
    ],
    links: [
      [0, 1],
      [1, 2],
      [1, 3],
      [1, 4],
    ],
  },
  dc: {
    label: "Data centre",
    devices: [
      { type: "firewall", name: "FW-DC", x: 160, y: 160 },
      { type: "switch", name: "SW-Leaf1", x: 440, y: 120 },
      { type: "switch", name: "SW-Leaf2", x: 440, y: 320 },
      { type: "server", name: "APP-01", x: 720, y: 100 },
      { type: "server", name: "APP-02", x: 720, y: 220 },
      { type: "server", name: "DB-01", x: 720, y: 340 },
    ],
    links: [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
      [2, 5],
      [1, 2],
    ],
  },
};

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

let devices = [];
let links = [];
let tool = "select";
let linkSource = null;
let selected = null;
let dragState = null;

function loadState() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.devices) && Array.isArray(saved.links)) {
      devices = saved.devices;
      links = saved.links;
      return;
    }
  } catch {
    // fall through to the preset
  }
  loadPreset("branch");
}

function saveState() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ devices, links }),
    );
  } catch {
    // Local persistence is optional.
  }
}

function loadPreset(key) {
  const preset = PRESETS[key];
  if (!preset) return;
  const ids = preset.devices.map(() => uid());
  devices = preset.devices.map((device, index) => ({
    id: ids[index],
    type: device.type,
    name: device.name,
    x: device.x,
    y: device.y,
  }));
  links = preset.links.map(([from, to]) => ({
    id: uid(),
    from: ids[from],
    to: ids[to],
  }));
  selected = null;
  linkSource = null;
}

function deviceAt(id) {
  return devices.find((device) => device.id === id) || null;
}

export async function render(container) {
  setTitle("SANDBOX", "Topology sandbox");
  loadState();

  container.innerHTML = html`
    ${pageHead(
      "Topology sandbox",
      "Place devices, draw links, and validate the design. Your topology is stored in this browser.",
      html`
        <button class="btn btn-small btn-ghost" type="button" id="load-preset">Load preset</button>
        <button class="btn btn-small btn-ghost" type="button" id="clear-topology">Clear</button>
      `,
      "SANDBOX",
    )}

    <section class="panel mt-24 sandbox-panel">
      <div class="sandbox-toolbar" role="toolbar" aria-label="Topology tools">
        <div class="sandbox-tools" role="group" aria-label="Device tools">
          <button class="tool-chip is-active" type="button" data-tool="select">Select</button>
          <button class="tool-chip" type="button" data-tool="link">Link</button>
          ${DEVICE_TYPES.map(
            (type) => html`
              <button class="tool-chip" type="button" data-tool="${type.id}" title="Add ${type.label}">
                ${type.label}
              </button>
            `,
          )}
          <button class="tool-chip tool-chip-danger" type="button" data-tool="delete">Delete</button>
        </div>
        <div class="sandbox-actions">
          <button class="btn btn-small btn-primary" type="button" id="validate-topology">Validate</button>
        </div>
      </div>

      <div class="sandbox-stage">
        <svg
          id="topology"
          class="topology"
          viewBox="0 0 1000 640"
          role="img"
          aria-label="Network topology canvas"
        ></svg>
        <p class="sandbox-hint small muted" id="sandbox-hint">
          Select a device type, then click the canvas to place it.
        </p>
      </div>

      <div class="sandbox-report" id="sandbox-report" aria-live="polite"></div>
    </section>

    <section class="panel mt-24">
      <div class="panel-head">
        <div>
          <h2>How to use it</h2>
          <p>Keep the diagram honest, then validate before you screenshot it.</p>
        </div>
      </div>
      <div class="grid-2">
        <ul class="plain-list">
          <li><strong>Place:</strong> choose router, switch, firewall, PC, server, or AP and click the canvas.</li>
          <li><strong>Link:</strong> choose Link, click the first device, then the second.</li>
          <li><strong>Move:</strong> with Select active, drag a device.</li>
          <li><strong>Delete:</strong> choose Delete and click a device; its links go too.</li>
        </ul>
        <ul class="plain-list">
          <li>Validation checks for a router, an isolated device, duplicate names, and unlinked PCs.</li>
          <li>Presets cover a branch, a small office, and a two-leaf data centre.</li>
          <li>The topology is saved in this browser, not on the server.</li>
          <li>Use it to plan a lab before you configure the real thing.</li>
        </ul>
      </div>
    </section>
  `;

  const svg = container.querySelector("#topology");
  const hint = container.querySelector("#sandbox-hint");
  const report = container.querySelector("#sandbox-report");

  const HINTS = {
    select: "Drag a device to move it. Click a device to select it.",
    link: "Click the first device, then the second device to create a link.",
    delete: "Click a device to remove it and its links.",
  };

  function setTool(next) {
    tool = next;
    linkSource = null;
    container.querySelectorAll("[data-tool]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.tool === tool);
    });
    hint.textContent = HINTS[tool] || "Click the canvas to place a device.";
    renderCanvas();
  }

  container.querySelectorAll("[data-tool]").forEach((button) => {
    button.addEventListener("click", () => setTool(button.dataset.tool));
  });

  function svgPoint(event) {
    const rect = svg.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1000,
      y: ((event.clientY - rect.top) / rect.height) * 640,
    };
  }

  function renderCanvas() {
    svg.textContent = "";
    const grid = document.createElementNS(SVG_NS, "g");
    grid.setAttribute("class", "topo-links");
    for (const link of links) {
      const from = deviceAt(link.from);
      const to = deviceAt(link.to);
      if (!from || !to) continue;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", from.x);
      line.setAttribute("y1", from.y);
      line.setAttribute("x2", to.x);
      line.setAttribute("y2", to.y);
      line.setAttribute("class", "topo-link");
      grid.appendChild(line);
    }
    svg.appendChild(grid);

    for (const device of devices) {
      const group = document.createElementNS(SVG_NS, "g");
      group.setAttribute("class", `topo-node topo-${device.type}`);
      group.setAttribute("data-id", device.id);
      group.setAttribute("tabindex", "0");
      group.setAttribute("role", "button");
      group.setAttribute(
        "aria-label",
        `${TYPE_LABELS[device.type] || device.type} ${device.name}`,
      );
      group.setAttribute("transform", `translate(${device.x} ${device.y})`);

      const body = document.createElementNS(SVG_NS, "rect");
      body.setAttribute("x", -34);
      body.setAttribute("y", -22);
      body.setAttribute("width", 68);
      body.setAttribute("height", 44);
      body.setAttribute("rx", 10);
      body.setAttribute("class", "topo-body");
      group.appendChild(body);

      if (selected === device.id) {
        const halo = document.createElementNS(SVG_NS, "rect");
        halo.setAttribute("x", -39);
        halo.setAttribute("y", -27);
        halo.setAttribute("width", 78);
        halo.setAttribute("height", 54);
        halo.setAttribute("rx", 13);
        halo.setAttribute("class", "topo-halo");
        group.insertBefore(halo, body);
      }
      if (linkSource === device.id) {
        group.classList.add("is-link-source");
      }

      const icon = document.createElementNS(SVG_NS, "text");
      icon.setAttribute("class", "topo-icon");
      icon.setAttribute("text-anchor", "middle");
      icon.setAttribute("y", 5);
      icon.textContent =
        DEVICE_TYPES.find((type) => type.id === device.type)?.icon || "?";
      group.appendChild(icon);

      const label = document.createElementNS(SVG_NS, "text");
      label.setAttribute("class", "topo-label");
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("y", 42);
      label.textContent = device.name;
      group.appendChild(label);

      group.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
        if (tool === "delete") {
          removeDevice(device.id);
          return;
        }
        if (tool === "link") {
          pickLink(device.id);
          return;
        }
        selected = device.id;
        const point = svgPoint(event);
        dragState = {
          id: device.id,
          offsetX: point.x - device.x,
          offsetY: point.y - device.y,
        };
        svg.setPointerCapture?.(event.pointerId);
        renderCanvas();
      });

      group.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (tool === "link") pickLink(device.id);
          else {
            selected = device.id;
            renderCanvas();
          }
        }
        if (event.key === "Delete" || event.key === "Backspace") {
          removeDevice(device.id);
        }
      });

      svg.appendChild(group);
    }
  }

  function pickLink(id) {
    if (!linkSource) {
      linkSource = id;
      hint.textContent = `Start: ${deviceAt(id)?.name}. Click the second device.`;
      renderCanvas();
      return;
    }
    if (linkSource === id) {
      linkSource = null;
      hint.textContent = HINTS.link;
      renderCanvas();
      return;
    }
    const exists = links.some(
      (link) =>
        (link.from === linkSource && link.to === id) ||
        (link.from === id && link.to === linkSource),
    );
    if (!exists) {
      links.push({ id: uid(), from: linkSource, to: id });
      saveState();
    } else {
      toast("Those devices are already linked.", "info");
    }
    linkSource = null;
    hint.textContent = HINTS.link;
    renderCanvas();
  }

  function removeDevice(id) {
    devices = devices.filter((device) => device.id !== id);
    links = links.filter((link) => link.from !== id && link.to !== id);
    if (selected === id) selected = null;
    if (linkSource === id) linkSource = null;
    saveState();
    renderCanvas();
  }

  svg.addEventListener("pointermove", (event) => {
    if (!dragState) return;
    const point = svgPoint(event);
    const device = deviceAt(dragState.id);
    if (!device) return;
    device.x = Math.max(44, Math.min(956, point.x - dragState.offsetX));
    device.y = Math.max(44, Math.min(600, point.y - dragState.offsetY));
    renderCanvas();
  });

  svg.addEventListener("pointerup", () => {
    if (dragState) {
      dragState = null;
      saveState();
    }
  });

  svg.addEventListener("pointerleave", () => {
    if (dragState) {
      dragState = null;
      saveState();
    }
  });

  svg.addEventListener("click", (event) => {
    if (!DEVICE_TYPES.some((type) => type.id === tool)) return;
    if (event.target !== svg) return;
    const point = svgPoint(event);
    const type = tool;
    const sameType = devices.filter((device) => device.type === type).length + 1;
    devices.push({
      id: uid(),
      type,
      name: `${type.toUpperCase()}-${sameType}`,
      x: Math.max(44, Math.min(956, point.x)),
      y: Math.max(44, Math.min(600, point.y)),
    });
    saveState();
    renderCanvas();
  });

  container.querySelector("#validate-topology")?.addEventListener("click", () => {
    const findings = [];
    const routers = devices.filter((device) => device.type === "router");
    if (!devices.length) {
      findings.push({ level: "bad", text: "The canvas is empty. Add devices first." });
    }
    if (!routers.length) {
      findings.push({ level: "warn", text: "No router in the topology. Add one if the design needs layer-3 routing." });
    }
    const linked = new Set();
    for (const link of links) {
      linked.add(link.from);
      linked.add(link.to);
    }
    for (const device of devices) {
      if (!linked.has(device.id)) {
        findings.push({ level: "warn", text: `${device.name} has no links.` });
      }
      if (device.type === "pc" && !linked.has(device.id)) {
        findings.push({ level: "bad", text: `${device.name} (PC) cannot reach anything.` });
      }
    }
    const names = new Map();
    for (const device of devices) {
      const key = device.name.trim().toLowerCase();
      names.set(key, (names.get(key) || 0) + 1);
    }
    for (const [name, count] of names) {
      if (count > 1) {
        findings.push({ level: "bad", text: `Duplicate device name: ${name}.` });
      }
    }
    if (!findings.length) {
      findings.push({ level: "ok", text: "No structural issues found. Check addressing and policy in the lab." });
    }
    report.innerHTML = html`
      <ul class="sandbox-findings" role="list">
        ${findings.map(
          (finding) => html`
            <li class="sandbox-finding is-${finding.level}">
              <span class="badge ${finding.level === "ok" ? "badge-ok" : finding.level === "bad" ? "badge-warn" : ""}">
                ${finding.level}
              </span>
              <span>${finding.text}</span>
            </li>
          `,
        )}
      </ul>
    `;
  });

  container.querySelector("#clear-topology")?.addEventListener("click", () => {
    if (!window.confirm("Clear the topology and start over?")) return;
    devices = [];
    links = [];
    selected = null;
    linkSource = null;
    saveState();
    renderCanvas();
    report.innerHTML = "";
  });

  const presetButton = container.querySelector("#load-preset");
  presetButton?.addEventListener("click", () => {
    const keys = Object.keys(PRESETS);
    const list = keys.map((key, index) => `${index + 1}. ${PRESETS[key].label}`).join("\n");
    const answer = window.prompt(`Load which preset?\n\n${list}`, "1");
    if (!answer) return;
    const index = Number(answer) - 1;
    const key = keys[index];
    if (!key) {
      toast("Choose a number from the list.", "error");
      return;
    }
    if (
      devices.length &&
      !window.confirm("Replace the current topology with the preset?")
    ) {
      return;
    }
    loadPreset(key);
    saveState();
    setTool("select");
    report.innerHTML = "";
    toast(`${PRESETS[key].label} loaded.`, "success");
  });

  renderCanvas();
}
