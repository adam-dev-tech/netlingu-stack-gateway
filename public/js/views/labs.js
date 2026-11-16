import { html, pageHead, emptyState, statusBadge, difficultyBadge, setTitle, toast } from "../ui.js";
import {
  createIosSession,
  executeIosCommand,
  iosPrompt,
  runIosVerification,
} from "../ios-simulator.js";
import {
  createRouterOsSession,
  executeRouterOsCommand,
  routerOsPrompt,
  runRouterOsVerification,
} from "../routeros-simulator.js";

const STATUS_OPTIONS = [
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
];

const VENDORS = [
  { value: "all", label: "All" },
  { value: "cisco", label: "Cisco" },
  { value: "mikrotik", label: "MikroTik" },
];

const VENDOR_LABELS = {
  cisco: "Cisco IOS",
  mikrotik: "MikroTik RouterOS",
  both: "Cisco + MikroTik",
};

const DEVICE_TYPES = [
  { value: "switch", label: "Switch Console" },
  { value: "router", label: "Router Console" },
];

const TAB_LABELS = [
  { id: "instructions", label: "Instructions" },
  { id: "concept", label: "Concept & Purpose" },
  { id: "reference", label: "Reference" },
];

function terminalWelcome(platform) {
  return [
    `Netlingu ${platform === "cisco" ? "Cisco IOS" : "MikroTik RouterOS"} practice console`,
    "Offline simulator · commands run only in this browser",
    'Type "help" to see supported commands.',
    "",
  ].join("\n");
}

function commandGroups(lab, vendor) {
  return lab.cli?.[vendor] || [];
}

function verificationCommands(lab, vendor) {
  return lab.verification?.[vendor] || [];
}

function allCommands(lab, vendor) {
  return [
    ...commandGroups(lab, vendor).flatMap((group) => group.commands || []),
    ...verificationCommands(lab, vendor),
  ].filter((command) => String(command).trim());
}

function labSearchText(lab) {
  return [
    lab.title,
    lab.topic,
    lab.difficulty,
    lab.description,
    ...(lab.objectives || []),
    ...(lab.steps || []),
    ...["cisco", "mikrotik"].flatMap((vendor) => [
      ...(lab.cli?.[vendor] || []).flatMap((group) => [
        group.label || "",
        ...(group.commands || []),
      ]),
      ...(lab.verification?.[vendor] || []),
    ]),
    VENDOR_LABELS[lab.vendor] || "",
  ]
    .join(" ")
    .toLowerCase();
}

function topicGroups(labs) {
  const groups = new Map();
  for (const lab of labs) {
    const topic = String(lab.topic || "Other");
    if (!groups.has(topic)) groups.set(topic, []);
    groups.get(topic).push(lab);
  }
  return groups;
}

function catalogMarkup(labs) {
  const groups = topicGroups(labs);
  return [...groups].map(
    ([topic, topicLabs]) => html`
      <section class="lab-topic" data-topic-group="${topic}" aria-label="${topic}">
        <div class="lab-topic-head">
          <h3>${topic}</h3>
          <span class="lab-topic-progress mono" data-topic-progress="${topic}"></span>
        </div>
        <ul class="lab-topic-list">
          ${topicLabs.map(
            (lab) => html`
              <li>
                <button
                  class="lab-select"
                  type="button"
                  data-lab-select="${lab.id}"
                  data-status="${lab.status}"
                  aria-pressed="false"
                >
                  <span class="lab-select-title">${lab.title}</span>
                  <span class="lab-select-meta">
                    <span>${lab.difficulty || "Unspecified"}</span>
                    <span data-lab-status-label>${STATUS_OPTIONS.find((option) => option.value === lab.status)?.label || "Not started"}</span>
                  </span>
                </button>
              </li>
            `,
          )}
        </ul>
      </section>
    `,
  );
}

function commandGroupMarkup(group, index) {
  const commands = group.commands || [];
  return html`
    <section class="lab-command-group">
      <div class="lab-command-head">
        <h4>${group.label || `Configuration ${index + 1}`}</h4>
        <button class="btn btn-small btn-ghost" type="button" data-copy-group="${index}" aria-label="Copy ${group.label || "configuration commands"}">
          Copy
        </button>
      </div>
      <pre class="cli-block"><code>${commands.join("\n")}</code></pre>
    </section>
  `;
}

function commandReferenceMarkup(lab, vendor) {
  const groups = commandGroups(lab, vendor);
  const checks = verificationCommands(lab, vendor);
  if (!groups.length && !checks.length) {
    return html`<p class="small muted">No ${VENDOR_LABELS[vendor] || vendor} commands are listed for this lab.</p>`;
  }
  return html`
    ${groups.length
      ? groups.map(commandGroupMarkup)
      : html`<p class="small muted">No configuration commands are listed for this vendor.</p>`}
    ${checks.length
      ? html`
          <section class="lab-command-group">
            <div class="lab-command-head">
              <h4>Verification commands</h4>
              <button class="btn btn-small btn-ghost" type="button" data-copy-verification aria-label="Copy verification commands">
                Copy
              </button>
            </div>
            <pre class="cli-block"><code>${checks.join("\n")}</code></pre>
          </section>
        `
      : html`<p class="small muted">No verification commands are listed for this vendor.</p>`}
  `;
}

function tabButton(tab, active, panelId) {
  return html`
    <button
      class="lab-detail-tab${active ? " is-active" : ""}"
      type="button"
      role="tab"
      id="${panelId}-tab-${tab.id}"
      aria-controls="${panelId}-panel-${tab.id}"
      aria-selected="${active ? "true" : "false"}"
      tabindex="${active ? "0" : "-1"}"
      data-detail-tab="${tab.id}"
    >${tab.label}</button>
  `;
}

function detailMarkup(lab, vendor) {
  const panelId = `lab-${lab.id}`;
  const activeTab = "instructions";
  const objectives = lab.objectives || [];
  const steps = lab.steps || [];
  const checks = verificationCommands(lab, vendor);
  const hasChecks = checks.length > 0;

  return html`
    <header class="lab-detail-head">
      <p class="eyebrow mono">${lab.topic || "LAB"}</p>
      <h2>${lab.title}</h2>
      <div class="lab-detail-meta">
        ${difficultyBadge(lab.difficulty)}
        <span class="tag">${VENDOR_LABELS[lab.vendor] || lab.vendor}</span>
        <span class="tag tag-mono">${lab.estimated_minutes || 30} min</span>
        ${statusBadge(lab.status)}
      </div>
    </header>

    <div class="lab-detail-tabs" role="tablist" aria-label="Lab information">
      ${TAB_LABELS.map((tab) => tabButton(tab, tab.id === activeTab, panelId))}
    </div>

    <section
      class="lab-detail-panel"
      role="tabpanel"
      id="${panelId}-panel-instructions"
      aria-labelledby="${panelId}-tab-instructions"
      data-detail-panel="instructions"
    >
      <section>
        <h3>Objectives</h3>
        ${objectives.length
          ? html`<ul class="lab-content-list">${objectives.map((item) => html`<li>${item}</li>`)}</ul>`
          : html`<p class="small muted">No objectives are listed for this lab.</p>`}
      </section>
      <section>
        <h3>Steps</h3>
        ${steps.length
          ? html`<ol class="lab-content-list">${steps.map((item) => html`<li>${item}</li>`)}</ol>`
          : html`<p class="small muted">No steps are listed for this lab.</p>`}
      </section>
    </section>

    <section
      class="lab-detail-panel"
      role="tabpanel"
      id="${panelId}-panel-concept"
      aria-labelledby="${panelId}-tab-concept"
      data-detail-panel="concept"
      hidden
    >
      <h3>Concept &amp; Purpose</h3>
      ${lab.description
        ? html`<p class="lab-description">${lab.description}</p>`
        : html`<p class="small muted">No concept or purpose description is provided for this lab.</p>`}
      ${objectives.length
        ? html`
            <h3>Learning objectives</h3>
            <ul class="lab-content-list">${objectives.map((item) => html`<li>${item}</li>`)}</ul>
          `
        : ""}
    </section>

    <section
      class="lab-detail-panel lab-reference-panel"
      role="tabpanel"
      id="${panelId}-panel-reference"
      aria-labelledby="${panelId}-tab-reference"
      data-detail-panel="reference"
      hidden
    >
      <div class="lab-reference-toolbar">
        <div class="lab-reference-vendors" role="group" aria-label="Command reference vendor">
          ${["cisco", "mikrotik"].map(
            (option) => html`
              <button
                class="lab-vendor-tab${option === vendor ? " is-active" : ""}"
                type="button"
                data-reference-vendor="${option}"
                aria-pressed="${option === vendor ? "true" : "false"}"
              >${VENDOR_LABELS[option]}</button>
            `,
          )}
        </div>
        <button class="btn btn-small btn-ghost" type="button" data-copy-all ${allCommands(lab, vendor).length ? "" : "disabled"}>
          Copy All
        </button>
      </div>
      <p class="small muted lab-reference-count" data-command-count>
        ${commandGroups(lab, vendor).reduce((sum, group) => sum + (group.commands || []).length, 0)} configuration commands
        · ${checks.length} verification commands
      </p>
      <div class="lab-reference-commands" data-reference-commands>
        ${commandReferenceMarkup(lab, vendor)}
      </div>
      <p class="lab-offline-note">
        Verification runs only in the selected browser-only simulator. It does not validate a live device or network.
      </p>
    </section>

    <form class="lab-progress-form" data-progress-form>
      <label class="field">
        <span>Status</span>
        <select data-status-select>
          ${STATUS_OPTIONS.map(
            (option) => html`<option value="${option.value}" ${option.value === lab.status ? "selected" : ""}>${option.label}</option>`,
          )}
        </select>
      </label>
      <label class="field">
        <span>Your notes</span>
        <textarea data-notes rows="3" maxlength="5000" placeholder="Commands, observations, or notes">${lab.notes || ""}</textarea>
      </label>
      <button class="btn btn-primary" type="submit" data-save>Save progress</button>
    </form>

    <div class="lab-verify-row">
      <button
        class="btn btn-small btn-ghost"
        type="button"
        data-run-verification
        ${hasChecks ? "" : "disabled"}
      >Run verification in ${VENDOR_LABELS[vendor] || vendor} simulator</button>
      <p class="small muted" data-verify-message role="status" aria-live="polite">
        ${hasChecks
          ? `Runs the listed ${VENDOR_LABELS[vendor] || vendor} verification commands against this browser-only simulator session.`
          : `No ${VENDOR_LABELS[vendor] || vendor} verification commands are listed for this lab.`}
      </p>
    </div>
  `;
}

async function copyText(text) {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through when clipboard permissions are unavailable.
    }
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.className = "copy-helper";
  document.body.appendChild(area);
  area.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  area.remove();
  return copied;
}

export async function render(container, ctx) {
  setTitle("LABS", "Lab workspace");
  const { labs = [] } = await ctx.api("/api/labs");
  if (!labs.length) {
    container.innerHTML = html`
      ${pageHead("Lab workspace", "Select a lab to view instructions and practice locally.", "", "HANDS-ON")}
      ${emptyState("No labs available", "An admin can import labs from structured JSON or publish a seed lab.")}
    `;
    return;
  }

  const stats = {
    complete: labs.filter((lab) => lab.status === "completed").length,
    active: labs.filter((lab) => lab.status === "in_progress").length,
    minutes: labs.reduce((sum, lab) => sum + (lab.estimated_minutes || 30), 0),
  };
  const percent = Math.round((stats.complete / labs.length) * 100);
  const firstLab = labs[0];
  let selectedLab = firstLab;
  let selectedVendor = firstLab.vendor === "mikrotik" ? "mikrotik" : "cisco";
  let platform = selectedVendor;
  let session = platform === "cisco" ? createIosSession("switch") : createRouterOsSession();
  let transcript = terminalWelcome(platform);
  let vendorFilter = "all";
  let statusFilter = "all";
  let searchTerm = "";

  container.innerHTML = html`
    ${pageHead(
      "Lab workspace",
      "Browse labs, practice in the local IOS simulator, and keep your progress.",
      "",
      "HANDS-ON",
    )}

    <div class="lab-workspace">
      <aside class="lab-workspace-panel lab-catalog" aria-labelledby="lab-catalog-title">
        <header class="lab-panel-head">
          <div>
            <p class="eyebrow mono">CATALOG</p>
            <h2 id="lab-catalog-title">Labs</h2>
          </div>
          <span class="lab-total mono">${stats.complete}/${labs.length}</span>
        </header>
        <label class="field lab-workspace-search">
          <span class="sr-only">Search labs by title, topic, or command</span>
          <input type="search" data-lab-search placeholder="Search labs…" autocomplete="off">
        </label>
        <div class="lab-catalog-filters">
          <div class="lab-filter-group" role="group" aria-label="Filter labs by vendor">
            ${VENDORS.map(
              (option) => html`
                <button
                  class="lab-filter-button${option.value === vendorFilter ? " is-active" : ""}"
                  type="button"
                  data-vendor-filter="${option.value}"
                  aria-pressed="${option.value === vendorFilter ? "true" : "false"}"
                >${option.label}</button>
              `,
            )}
          </div>
          <label class="field lab-status-filter">
            <span class="sr-only">Filter labs by progress</span>
            <select data-status-filter>
              <option value="all">Any progress</option>
              ${STATUS_OPTIONS.map((option) => html`<option value="${option.value}">${option.label}</option>`)}
            </select>
          </label>
        </div>
        <p class="lab-catalog-count small muted" data-lab-count role="status"></p>
        <nav class="lab-catalog-list" aria-label="Labs grouped by topic" data-lab-list>
          ${catalogMarkup(labs)}
        </nav>
        <div class="lab-catalog-empty" data-lab-empty hidden>
          <strong>No labs match those filters</strong>
          <p>Change the search or filters to see more labs.</p>
        </div>
        <div class="lab-catalog-progress" aria-label="Overall lab progress">
          <div class="lab-catalog-progress-label">
            <span>Completed</span>
            <span data-completion-label>${stats.complete} of ${labs.length}</span>
          </div>
          <div class="progress-track" role="progressbar" aria-label="Labs completed" aria-valuemin="0" aria-valuemax="${labs.length}" aria-valuenow="${stats.complete}">
            <span class="progress-fill" data-completion-bar data-progress="${percent}"></span>
          </div>
          <div class="lab-progress-summary">
            <span><strong data-progress-active>${stats.active}</strong><small>in progress</small></span>
            <span><strong data-progress-remaining>${labs.length - stats.complete}</strong><small>labs remaining</small></span>
            <span><strong data-progress-minutes>${stats.minutes}</strong><small>min of lab work</small></span>
          </div>
        </div>
      </aside>

      <section class="lab-workspace-panel lab-console-panel" aria-labelledby="lab-console-title">
        <header class="lab-panel-head lab-console-head">
          <div>
            <p class="eyebrow mono">OFFLINE · LOCAL ONLY</p>
            <h2 id="lab-console-title">Device console</h2>
            <p class="small muted" data-console-lab>${selectedLab.title}</p>
          </div>
          <div class="lab-console-actions">
            <button class="btn btn-small btn-ghost" type="button" data-clear-terminal>Clear output</button>
            <button class="btn btn-small btn-ghost" type="button" data-reset-device>Reset device</button>
          </div>
        </header>

        <div class="lab-device-switch" role="group" aria-label="Simulator platform">
          <button
            class="lab-device-button${platform === "cisco" ? " is-active" : ""}"
            type="button"
            data-platform="cisco"
            aria-pressed="${platform === "cisco" ? "true" : "false"}"
          >Cisco IOS</button>
          <button
            class="lab-device-button${platform === "mikrotik" ? " is-active" : ""}"
            type="button"
            data-platform="mikrotik"
            aria-pressed="${platform === "mikrotik" ? "true" : "false"}"
          >MikroTik RouterOS</button>
        </div>
        <div class="lab-device-switch" data-ios-devices role="group" aria-label="Cisco IOS device type" ${platform === "cisco" ? "" : "hidden"}>
          ${DEVICE_TYPES.map(
            (device) => html`
              <button
                class="lab-device-button${device.value === "switch" ? " is-active" : ""}"
                type="button"
                data-device="${device.value}"
                aria-pressed="${device.value === "switch" ? "true" : "false"}"
              >${device.label}</button>
            `,
          )}
        </div>
        <p class="lab-offline-note lab-console-offline">
          This browser-only simulator does not connect to real devices or networks.
        </p>

        <pre class="lab-terminal" data-terminal role="log" aria-live="polite" aria-relevant="additions text"></pre>
        <form class="lab-terminal-form" data-terminal-form>
          <label for="lab-terminal-input" data-command-label>${platform === "cisco" ? "IOS command" : "RouterOS command"}</label>
          <div class="lab-terminal-input-row">
            <span class="lab-terminal-prompt" data-terminal-prompt aria-hidden="true">Switch&gt;</span>
            <textarea id="lab-terminal-input" data-terminal-input rows="1" maxlength="4000" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="lab-terminal-hint"></textarea>
            <button class="btn btn-primary" type="submit">Run</button>
          </div>
          <p class="small muted" id="lab-terminal-hint">Enter runs a command; Shift+Enter adds a line. Unsupported commands are reported by the simulator.</p>
        </form>
        <div class="lab-verification-output" data-verification-output hidden aria-live="polite"></div>
      </section>

      <section class="lab-workspace-panel lab-detail-panel-wrap" aria-label="Selected lab details">
        <div data-lab-details>${detailMarkup(selectedLab, selectedVendor)}</div>
      </section>
    </div>
  `;

  const catalog = container.querySelector("[data-lab-list]");
  const selectButtons = Array.from(container.querySelectorAll("[data-lab-select]"));
  const searchInput = container.querySelector("[data-lab-search]");
  const statusInput = container.querySelector("[data-status-filter]");
  const countLabel = container.querySelector("[data-lab-count]");
  const emptyLabel = container.querySelector("[data-lab-empty]");
  const details = container.querySelector("[data-lab-details]");
  const terminal = container.querySelector("[data-terminal]");
  const terminalInput = container.querySelector("[data-terminal-input]");
  const terminalPrompt = container.querySelector("[data-terminal-prompt]");
  const commandLabel = container.querySelector("[data-command-label]");
  const iosDeviceGroup = container.querySelector("[data-ios-devices]");
  const verificationOutput = container.querySelector("[data-verification-output]");
  const labById = new Map(labs.map((lab) => [String(lab.id), lab]));
  const searchIndex = new Map(labs.map((lab) => [String(lab.id), labSearchText(lab)]));

  function updateTerminal() {
    terminal.textContent = transcript;
    terminal.scrollTop = terminal.scrollHeight;
    terminalPrompt.textContent =
      platform === "cisco" ? iosPrompt(session) : routerOsPrompt(session);
  }

  function updateReferenceVendor(vendor) {
    selectedVendor = vendor;
    const reference = details.querySelector('[data-detail-panel="reference"]');
    if (!reference) return;
    reference.querySelectorAll("[data-reference-vendor]").forEach((item) => {
      const active = item.dataset.referenceVendor === vendor;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const groupCount = commandGroups(selectedLab, vendor).reduce(
      (sum, group) => sum + (group.commands || []).length,
      0,
    );
    const checks = verificationCommands(selectedLab, vendor);
    reference.querySelector("[data-command-count]").textContent =
      `${groupCount} configuration commands · ${checks.length} verification commands`;
    reference.querySelector("[data-reference-commands]").innerHTML =
      commandReferenceMarkup(selectedLab, vendor);
    reference.querySelector("[data-copy-all]").disabled =
      allCommands(selectedLab, vendor).length === 0;
    const runButton = details.querySelector("[data-run-verification]");
    runButton.disabled = checks.length === 0;
    runButton.textContent = `Run verification in ${VENDOR_LABELS[vendor] || vendor} simulator`;
    details.querySelector("[data-verify-message]").textContent = checks.length
      ? `Runs the listed ${VENDOR_LABELS[vendor] || vendor} verification commands against this browser-only simulator session.`
      : `No ${VENDOR_LABELS[vendor] || vendor} verification commands are listed for this lab.`;
  }

  function setPlatform(nextPlatform) {
    platform = nextPlatform;
    selectedVendor = nextPlatform;
    session =
      platform === "cisco"
        ? createIosSession("switch")
        : createRouterOsSession();
    transcript = terminalWelcome(platform);
    container.querySelectorAll("[data-platform]").forEach((button) => {
      const active = button.dataset.platform === platform;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    container.querySelectorAll("[data-device]").forEach((button) => {
      const active = button.dataset.device === "switch";
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    iosDeviceGroup.hidden = platform !== "cisco";
    commandLabel.textContent = platform === "cisco" ? "IOS command" : "RouterOS command";
    verificationOutput.hidden = true;
    updateTerminal();
    updateReferenceVendor(platform);
  }

  function updateSelected() {
    selectButtons.forEach((button) => {
      const active = Number(button.dataset.labSelect) === Number(selectedLab.id);
      button.classList.toggle("is-selected", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    container.querySelector("[data-console-lab]").textContent = selectedLab.title;
    details.innerHTML = detailMarkup(selectedLab, selectedVendor);
    setPlatform(selectedVendor);
    verificationOutput.hidden = true;
  }

  function updateTopicCounts() {
    for (const [topic, topicLabs] of topicGroups(labs)) {
      const complete = topicLabs.filter((lab) => lab.status === "completed").length;
      const count = Array.from(container.querySelectorAll("[data-topic-progress]")).find(
        (item) => item.dataset.topicProgress === topic,
      );
      if (count) count.textContent = `${complete}/${topicLabs.length}`;
    }
    const complete = labs.filter((lab) => lab.status === "completed").length;
    const active = labs.filter((lab) => lab.status === "in_progress").length;
    const remaining = labs.length - complete;
    const minutes = labs.reduce((sum, lab) => sum + (lab.estimated_minutes || 30), 0);
    const label = container.querySelector("[data-completion-label]");
    const bar = container.querySelector("[data-completion-bar]");
    const progress = bar?.parentElement;
    if (label) label.textContent = `${complete} of ${labs.length}`;
    if (bar) bar.style.width = `${Math.round((complete / labs.length) * 100)}%`;
    if (progress) progress.setAttribute("aria-valuenow", String(complete));
    container.querySelector("[data-progress-active]").textContent = String(active);
    container.querySelector("[data-progress-remaining]").textContent = String(remaining);
    container.querySelector("[data-progress-minutes]").textContent = String(minutes);
    const total = container.querySelector(".lab-total");
    if (total) total.textContent = `${complete}/${labs.length}`;
  }

  function applyFilters() {
    const terms = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let visible = 0;
    for (const button of selectButtons) {
      const lab = labById.get(button.dataset.labSelect);
      const matchesVendor =
        vendorFilter === "all" ||
        lab.vendor === vendorFilter ||
        lab.vendor === "both";
      const matchesStatus = statusFilter === "all" || lab.status === statusFilter;
      const text = searchIndex.get(String(lab.id)) || "";
      const matchesQuery = terms.every((term) => text.includes(term));
      const show = matchesVendor && matchesStatus && matchesQuery;
      button.closest("li").hidden = !show;
      if (show) visible += 1;
    }
    catalog.querySelectorAll("[data-topic-group]").forEach((group) => {
      group.hidden = !group.querySelector("li:not([hidden])");
    });
    countLabel.textContent = `${visible} of ${labs.length} labs`;
    emptyLabel.hidden = visible > 0;
  }

  function updateSavedProgress(lab, status, notes) {
    lab.status = status;
    lab.notes = notes;
    const button = container.querySelector(`[data-lab-select="${lab.id}"]`);
    if (button) {
      button.dataset.status = status;
      const label = button.querySelector("[data-lab-status-label]");
      if (label) label.textContent = STATUS_OPTIONS.find((item) => item.value === status)?.label || status;
    }
    const badge =
      Number(selectedLab.id) === Number(lab.id)
        ? details.querySelector(".lab-detail-meta .badge:last-child")
        : null;
    if (badge) {
      badge.textContent = STATUS_OPTIONS.find((item) => item.value === status)?.label || status;
      badge.className =
        status === "completed"
          ? "badge badge-ok"
          : status === "in_progress"
            ? "badge badge-warn"
            : "badge";
    }
    updateTopicCounts();
    applyFilters();
  }

  function resetDevice(deviceType = session.deviceType) {
    const activeDevice = deviceType === "router" ? "router" : "switch";
    session = platform === "cisco"
      ? createIosSession(activeDevice)
      : createRouterOsSession();
    container.querySelectorAll("[data-device]").forEach((button) => {
      const active = button.dataset.device === activeDevice;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    transcript = terminalWelcome(platform);
    verificationOutput.hidden = true;
    updateTerminal();
    terminalInput.focus();
  }

  searchInput.addEventListener("input", () => {
    searchTerm = searchInput.value;
    applyFilters();
  });
  statusInput.addEventListener("change", () => {
    statusFilter = statusInput.value;
    applyFilters();
  });

  container.querySelector(".lab-catalog-filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-vendor-filter]");
    if (!button) return;
    vendorFilter = button.dataset.vendorFilter;
    container.querySelectorAll("[data-vendor-filter]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", active ? "true" : "false");
    });
    applyFilters();
  });

  catalog.addEventListener("click", (event) => {
    const button = event.target.closest("[data-lab-select]");
    if (!button || button.closest("li").hidden) return;
    selectedLab = labById.get(button.dataset.labSelect);
    selectedVendor = selectedLab.vendor === "mikrotik" ? "mikrotik" : "cisco";
    updateSelected();
  });
  catalog.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    const current = event.target.closest("[data-lab-select]");
    if (!current) return;
    const visible = selectButtons.filter((button) => !button.closest("li").hidden);
    const index = visible.indexOf(current);
    const targetIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? visible.length - 1
          : (index + (event.key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length;
    event.preventDefault();
    visible[targetIndex]?.focus();
  });

  details.addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-detail-tab]");
    if (tab) {
      details.querySelectorAll("[data-detail-tab]").forEach((item) => {
        const active = item === tab;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-selected", active ? "true" : "false");
        item.tabIndex = active ? 0 : -1;
      });
      details.querySelectorAll("[data-detail-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.detailPanel !== tab.dataset.detailTab;
      });
      return;
    }

    const referenceVendor = event.target.closest("[data-reference-vendor]");
    if (referenceVendor) {
      setPlatform(referenceVendor.dataset.referenceVendor);
      return;
    }

    const copyGroup = event.target.closest("[data-copy-group]");
    const copyVerification = event.target.closest("[data-copy-verification]");
    const copyAll = event.target.closest("[data-copy-all]");
    if (copyGroup || copyVerification || copyAll) {
      const vendor = selectedVendor;
      const commands = copyGroup
        ? commandGroups(selectedLab, vendor)[Number(copyGroup.dataset.copyGroup)]?.commands || []
        : copyVerification
          ? verificationCommands(selectedLab, vendor)
          : allCommands(selectedLab, vendor);
      const copied = await copyText(commands.join("\n"));
      const button = copyGroup || copyVerification || copyAll;
      const label = button.textContent;
      button.textContent = copied ? "Copied" : "Copy failed";
      window.setTimeout(() => {
        if (button.isConnected) button.textContent = label;
      }, 1400);
    }
  });

  details.addEventListener("keydown", (event) => {
    const tab = event.target.closest("[data-detail-tab]");
    if (!tab || !["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    const tabs = Array.from(details.querySelectorAll("[data-detail-tab]"));
    const index = tabs.indexOf(tab);
    const targetIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[targetIndex]?.focus();
    tabs[targetIndex]?.click();
  });

  details.addEventListener("submit", async (event) => {
    if (!event.target.matches("[data-progress-form]")) return;
    event.preventDefault();
    const labToSave = selectedLab;
    const status = event.target.querySelector("[data-status-select]").value;
    const notes = event.target.querySelector("[data-notes]").value;
    const saveButton = event.target.querySelector("[data-save]");
    saveButton.disabled = true;
    try {
      await ctx.api(`/api/labs/${labToSave.id}/progress`, {
        method: "PUT",
        body: { status, notes },
      });
      updateSavedProgress(labToSave, status, notes);
      toast("Lab progress saved.", "success");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      saveButton.disabled = false;
    }
  });

  details.addEventListener("click", (event) => {
    const runButton = event.target.closest("[data-run-verification]");
    if (!runButton || runButton.disabled) return;
    const commands = verificationCommands(selectedLab, selectedVendor);
    if (!commands.length) return;
    if (platform === "cisco") {
      if (session.mode === "user") executeIosCommand(session, "enable");
      if (["config", "interface", "vlan", "router"].includes(session.mode)) {
        executeIosCommand(session, "end");
      }
    }
    const results =
      platform === "cisco"
        ? runIosVerification(session, commands)
        : runRouterOsVerification(session, commands);
    let ran = 0;
    let unsupported = 0;
    for (const result of results) {
      const prompt =
        platform === "cisco" ? iosPrompt(session) : routerOsPrompt(session);
      transcript += `${prompt} ${result.command}\n`;
      if (result.output) transcript += `${result.output}\n`;
      if (result.status === "unsupported") unsupported += 1;
      else ran += 1;
    }
    transcript = transcript.split("\n").slice(-140).join("\n");
    updateTerminal();
    const summary = `${ran} ${VENDOR_LABELS[platform]} command${ran === 1 ? "" : "s"} ran in the local simulator; ${unsupported} unsupported. This is not live-device validation.`;
    const verifyMessage = details.querySelector("[data-verify-message]");
    if (verifyMessage) verifyMessage.textContent = summary;
    verificationOutput.hidden = false;
    verificationOutput.textContent = summary;
    terminal.scrollIntoView({ block: "nearest" });
  });

  container.querySelector("[data-terminal-form]").addEventListener("submit", (event) => {
    event.preventDefault();
    const commands = terminalInput.value.split(/\r?\n/);
    for (const command of commands) {
      if (!command.trim()) continue;
      const prompt =
        platform === "cisco" ? iosPrompt(session) : routerOsPrompt(session);
      const output =
        platform === "cisco"
          ? executeIosCommand(session, command)
          : executeRouterOsCommand(session, command);
      if (output === "\u0000clear") {
        transcript = terminalWelcome(platform);
        continue;
      }
      transcript += `${prompt} ${command.trim()}\n`;
      if (output) transcript += `${output}\n`;
    }
    transcript = transcript.split("\n").slice(-140).join("\n");
    terminalInput.value = "";
    updateTerminal();
    terminalInput.focus();
  });

  terminalInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      container.querySelector("[data-terminal-form]").requestSubmit();
    }
  });

  container.querySelector("[data-clear-terminal]").addEventListener("click", () => {
    transcript = "";
    updateTerminal();
    terminalInput.focus();
  });
  container.querySelector("[data-reset-device]").addEventListener("click", () => resetDevice());
  container.querySelectorAll("[data-platform]").forEach((button) => {
    button.addEventListener("click", () => {
      setPlatform(button.dataset.platform);
      terminalInput.focus();
    });
  });
  container.querySelectorAll("[data-device]").forEach((button) => {
    button.addEventListener("click", () => {
      container.querySelectorAll("[data-device]").forEach((item) => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", active ? "true" : "false");
      });
      resetDevice(button.dataset.device);
    });
  });

  updateSelected();
  applyFilters();
  updateTopicCounts();
  updateTerminal();
}
