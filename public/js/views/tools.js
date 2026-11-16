import { html, raw, pageHead, setTitle, toast } from "../ui.js";

function parseIp(value) {
  const parts = String(value || "").trim().split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    result = result * 256 + octet;
  }
  return result >>> 0;
}

function ipToString(value) {
  const number = value >>> 0;
  return [24, 16, 8, 0]
    .map((shift) => (number >>> shift) & 255)
    .join(".");
}

function maskFromPrefix(prefix) {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

function parseCidr(value) {
  const text = String(value || "").trim();
  const match = text.match(/^([\d.]+)\/(\d{1,2})$/);
  if (!match) return null;
  const ip = parseIp(match[1]);
  const prefix = Number(match[2]);
  if (ip == null || prefix < 0 || prefix > 32) return null;
  return { ip, prefix };
}

function subnetInfo(ip, prefix) {
  const mask = maskFromPrefix(prefix);
  const network = (ip & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const size = 2 ** (32 - prefix);
  const usable = prefix >= 31 ? (prefix === 32 ? 1 : 2) : Math.max(0, size - 2);
  const first = prefix >= 31 ? network : network + 1;
  const last = prefix >= 31 ? broadcast : broadcast - 1;
  return { mask, network, broadcast, size, usable, first, last };
}

function rows(entries) {
  return html`
    <table class="tool-table">
      <tbody>
        ${entries.map(
          ([label, value]) => html`
            <tr>
              <th scope="row">${label}</th>
              <td class="mono">${value}</td>
            </tr>
          `,
        )}
      </tbody>
    </table>
  `;
}

function subnetPanel() {
  return html`
    <form class="tool-form" id="subnet-form">
      <label class="field">
        <span>IPv4 address with prefix</span>
        <input type="text" name="cidr" value="192.168.10.130/26" spellcheck="false" autocomplete="off" required>
      </label>
      <button class="btn btn-primary" type="submit">Calculate</button>
    </form>
    <div id="subnet-output" class="tool-output" aria-live="polite"></div>
  `;
}

function bindSubnet(root) {
  const form = root.querySelector("#subnet-form");
  const output = root.querySelector("#subnet-output");
  function calculate() {
    const parsed = parseCidr(form.elements.cidr.value);
    if (!parsed) {
      output.innerHTML = html`<p class="notice notice-bad">Enter an address like 192.168.10.130/26.</p>`;
      return;
    }
    const { ip, prefix } = parsed;
    const info = subnetInfo(ip, prefix);
    output.innerHTML = html`
      <div class="tool-result-head">
        <strong>${ipToString(info.network)}/${prefix}</strong>
        <span class="badge badge-public">${info.usable} usable hosts</span>
      </div>
      ${rows([
        ["Subnet mask", ipToString(info.mask)],
        ["Wildcard mask", ipToString(~info.mask >>> 0)],
        ["Network address", ipToString(info.network)],
        ["First usable", ipToString(info.first)],
        ["Last usable", ipToString(info.last)],
        ["Broadcast", ipToString(info.broadcast)],
        ["Block size", String(info.size)],
        ["Total addresses", String(info.size)],
        ["Input address", Boolean(ip >= info.network && ip <= info.broadcast) ? "inside this subnet" : "outside this subnet"],
      ])}
    `;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    calculate();
  });
  calculate();
}

function wildcardPanel() {
  return html`
    <form class="tool-form" id="wildcard-form">
      <label class="field">
        <span>Subnet mask</span>
        <input type="text" name="mask" value="255.255.255.192" spellcheck="false" autocomplete="off" required>
      </label>
      <button class="btn btn-primary" type="submit">Invert</button>
    </form>
    <div id="wildcard-output" class="tool-output" aria-live="polite"></div>
  `;
}

function bindWildcard(root) {
  const form = root.querySelector("#wildcard-form");
  const output = root.querySelector("#wildcard-output");
  function calculate() {
    const mask = parseIp(form.elements.mask.value);
    if (mask == null) {
      output.innerHTML = html`<p class="notice notice-bad">Enter a dotted mask such as 255.255.255.192.</p>`;
      return;
    }
    const inverted = ~mask >>> 0;
    const binary = (value) =>
      [24, 16, 8, 0]
        .map((shift) => ((value >>> shift) & 255).toString(2).padStart(8, "0"))
        .join(".");
    output.innerHTML = html`
      <div class="tool-result-head">
        <strong>${ipToString(inverted)}</strong>
        <span class="badge">wildcard</span>
      </div>
      ${rows([
        ["Mask", ipToString(mask)],
        ["Mask binary", binary(mask)],
        ["Wildcard", ipToString(inverted)],
        ["Wildcard binary", binary(inverted)],
        ["ACL network form", `${ipToString(mask & 0xffffffff & 0)} ${ipToString(inverted)}`],
      ])}
      <p class="small muted mb-0">
        Use the wildcard after a network address: <code>permit 10.10.20.0 ${ipToString(inverted)}</code>
      </p>
    `;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    calculate();
  });
  calculate();
}

function vlsmPanel() {
  return html`
    <form class="tool-form vlsm-form" id="vlsm-form">
      <label class="field">
        <span>Base network</span>
        <input type="text" name="base" value="10.50.0.0/24" spellcheck="false" autocomplete="off" required>
      </label>
      <label class="field span-2">
        <span>Requirements (name:hosts, comma or newline separated)</span>
        <textarea name="needs" rows="4" spellcheck="false">staff:100, voice:50, guest:25, mgmt:10, p2p:2</textarea>
      </label>
      <button class="btn btn-primary" type="submit">Plan subnets</button>
    </form>
    <div id="vlsm-output" class="tool-output" aria-live="polite"></div>
  `;
}

function bindVlsm(root) {
  const form = root.querySelector("#vlsm-form");
  const output = root.querySelector("#vlsm-output");
  function calculate() {
    const parsed = parseCidr(form.elements.base.value);
    if (!parsed) {
      output.innerHTML = html`<p class="notice notice-bad">Enter a base network like 10.50.0.0/24.</p>`;
      return;
    }
    const needs = String(form.elements.needs.value || "")
      .split(/[\n,]+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^([^:]+):\s*(\d+)$/);
        return match
          ? { name: match[1].trim(), hosts: Number(match[2]) }
          : null;
      })
      .filter(Boolean);

    if (!needs.length) {
      output.innerHTML = html`<p class="notice notice-bad">Add at least one requirement, e.g. staff:100.</p>`;
      return;
    }

    const baseNetwork = (parsed.ip & maskFromPrefix(parsed.prefix)) >>> 0;
    const baseHosts = 2 ** (32 - parsed.prefix);
    const ordered = [...needs].sort((left, right) => right.hosts - left.hosts);
    let cursor = baseNetwork;
    const allocations = [];
    let error = "";

    for (const need of ordered) {
      const required = need.hosts + 2;
      let hostBits = 1;
      while (2 ** hostBits < required) hostBits += 1;
      if (need.hosts <= 2 && hostBits < 2) hostBits = 2;
      const prefix = 32 - hostBits;
      const size = 2 ** hostBits;
      if (cursor + size > baseNetwork + baseHosts) {
        error = `Not enough room for ${need.name} (${need.hosts} hosts).`;
        break;
      }
      const info = subnetInfo(cursor, prefix);
      allocations.push({
        name: need.name,
        hosts: need.hosts,
        prefix,
        network: ipToString(info.network),
        broadcast: ipToString(info.broadcast),
        first: ipToString(info.first),
        last: ipToString(info.last),
        usable: info.usable,
      });
      cursor += size;
    }

    if (error) {
      output.innerHTML = html`<p class="notice notice-bad">${error}</p>`;
      return;
    }

    const used = cursor - baseNetwork;
    const remaining = baseHosts - used;
    output.innerHTML = html`
      <div class="tool-result-head">
        <strong>${ipToString(baseNetwork)}/${parsed.prefix}</strong>
        <span class="badge badge-public">${allocations.length} subnets</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Segment</th>
              <th>Needed</th>
              <th>Subnet</th>
              <th>Usable range</th>
              <th>Broadcast</th>
            </tr>
          </thead>
          <tbody>
            ${allocations.map(
              (item) => html`
                <tr>
                  <td><strong>${item.name}</strong></td>
                  <td>${item.hosts}</td>
                  <td class="mono">${item.network}/${item.prefix}</td>
                  <td class="mono small">${item.first} – ${item.last}</td>
                  <td class="mono small">${item.broadcast}</td>
                </tr>
              `,
            )}
          </tbody>
        </table>
      </div>
      <p class="small muted mb-0">
        ${remaining > 0
          ? `${remaining} addresses remain reserved after the last allocation.`
          : "The base network is fully allocated."}
      </p>
    `;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    calculate();
  });
  calculate();
}

function basePanel() {
  return html`
    <form class="tool-form" id="base-form">
      <label class="field">
        <span>Value</span>
        <input type="text" name="value" value="192" spellcheck="false" autocomplete="off" required>
      </label>
      <label class="field">
        <span>Input base</span>
        <select name="base">
          <option value="10">Decimal</option>
          <option value="2">Binary</option>
          <option value="16">Hexadecimal</option>
        </select>
      </label>
      <button class="btn btn-primary" type="submit">Convert</button>
    </form>
    <div id="base-output" class="tool-output" aria-live="polite"></div>
  `;
}

function bindBase(root) {
  const form = root.querySelector("#base-form");
  const output = root.querySelector("#base-output");
  function calculate() {
    const rawValue = String(form.elements.value.value || "").trim();
    const base = Number(form.elements.base.value);
    if (!/^[0-9a-fA-F]+$/.test(rawValue) || rawValue.length > 16) {
      output.innerHTML = html`<p class="notice notice-bad">Enter a value using digits 0-9 and A-F.</p>`;
      return;
    }
    const value = parseInt(rawValue, base);
    if (!Number.isFinite(value) || value < 0) {
      output.innerHTML = html`<p class="notice notice-bad">That value is not valid in base ${base}.</p>`;
      return;
    }
    const groupedBinary = value.toString(2).padStart(8, "0").replace(/(.{4})(?=.)/g, "$1 ");
    output.innerHTML = html`
      <div class="tool-result-head">
        <strong>${value}</strong>
        <span class="badge">decimal</span>
      </div>
      ${rows([
        ["Decimal", String(value)],
        ["Binary", value.toString(2)],
        ["Grouped binary", groupedBinary],
        ["Hexadecimal", value.toString(16).toUpperCase()],
        ["Octal", value.toString(8)],
        ["Odd / even", value % 2 ? "odd" : "even"],
      ])}
    `;
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    calculate();
  });
  calculate();
}

const TABS = [
  { id: "subnet", label: "Subnet calculator", render: subnetPanel, bind: bindSubnet },
  { id: "vlsm", label: "VLSM planner", render: vlsmPanel, bind: bindVlsm },
  { id: "wildcard", label: "Wildcard mask", render: wildcardPanel, bind: bindWildcard },
  { id: "base", label: "Base converter", render: basePanel, bind: bindBase },
];

export async function render(container) {
  setTitle("TOOLS", "Networking tools");

  container.innerHTML = html`
    ${pageHead(
      "Networking tools",
      "Fast, offline calculators for addressing and ACL work. Nothing leaves your browser.",
      "",
      "TOOLS",
    )}
    <section class="panel mt-24">
      <div class="tool-tabs" role="tablist" aria-label="Networking tools">
        ${TABS.map(
          (tab, index) => html`
            <button
              class="tool-tab ${index === 0 ? "is-active" : ""}"
              type="button"
              role="tab"
              id="tool-tab-${tab.id}"
              aria-selected="${index === 0 ? "true" : "false"}"
              aria-controls="tool-panel-${tab.id}"
              data-tool-tab="${tab.id}"
            >
              ${tab.label}
            </button>
          `,
        )}
      </div>
      ${TABS.map(
        (tab, index) => html`
          <div
            class="tool-panel ${index === 0 ? "is-active" : ""}"
            id="tool-panel-${tab.id}"
            role="tabpanel"
            aria-labelledby="tool-tab-${tab.id}"
            data-tool-panel="${tab.id}"
          >
            ${tab.render()}
          </div>
        `,
      )}
    </section>
  `;

  const initialised = new Set();
  function activate(id) {
    container.querySelectorAll("[data-tool-tab]").forEach((button) => {
      const active = button.dataset.toolTab === id;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    container.querySelectorAll("[data-tool-panel]").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.toolPanel === id);
    });
    const tab = TABS.find((item) => item.id === id);
    if (tab && !initialised.has(id)) {
      const panel = container.querySelector(`[data-tool-panel="${id}"]`);
      tab.bind(panel);
      initialised.add(id);
    }
  }

  container.querySelectorAll("[data-tool-tab]").forEach((button) => {
    button.addEventListener("click", () => activate(button.dataset.toolTab));
  });

  activate("subnet");
}
