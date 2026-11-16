import { html, pageHead, setTitle } from "../ui.js";
import {
  createIosSession,
  executeIosCommand,
  iosPrompt,
} from "../ios-simulator.js";
import {
  createRouterOsSession,
  executeRouterOsCommand,
  routerOsPrompt,
} from "../routeros-simulator.js";

const IOS_WELCOME = [
  "Netlingu Cisco IOS practice console",
  "Offline simulator · commands run only in this browser",
  'Type "help" to see supported commands.',
  "",
].join("\n");

const ROUTEROS_WELCOME = [
  "Netlingu MikroTik RouterOS practice console",
  "Offline simulator · commands run only in this browser",
  'Type "help" to see supported commands.',
  "",
].join("\n");

export async function render(container) {
  setTitle("SIMULATOR", "Network simulator");
  let platform = "cisco";
  let session = createIosSession();
  let transcript = IOS_WELCOME;

  container.innerHTML = html`
    ${pageHead(
      "Network simulator",
      "Practice Cisco IOS and MikroTik RouterOS commands in isolated, browser-only consoles.",
      html`<a class="btn btn-small btn-ghost simulator-action" href="/app/labs" data-link>Browse guided labs</a>`,
      "PRACTICE",
    )}

    <div class="simulator-layout mt-24">
      <section class="ios-simulator" aria-labelledby="simulator-heading">
        <div class="ios-simulator-head">
          <div>
            <p class="mono small mb-0">LOCAL SESSION</p>
            <h2 id="simulator-heading">Cisco IOS console</h2>
          </div>
          <div class="row wrap">
            <label class="sim-device-field">
              <span>Platform</span>
              <select id="sim-platform">
                <option value="cisco">Cisco IOS</option>
                <option value="mikrotik">MikroTik RouterOS</option>
              </select>
            </label>
            <label class="sim-device-field">
              <span>Device type</span>
              <select id="sim-device">
                <option value="switch">Layer 2 switch</option>
                <option value="router">Router</option>
              </select>
            </label>
            <button class="btn btn-small btn-ghost" id="sim-clear" type="button">Clear output</button>
          </div>
        </div>

        <pre class="ios-transcript" id="sim-transcript" role="log" aria-live="polite" aria-relevant="additions text"></pre>

        <form class="ios-command-form" id="sim-command-form">
          <label for="sim-command" id="sim-command-label">IOS command</label>
          <div class="ios-command-row">
            <span class="ios-prompt" id="sim-prompt" aria-hidden="true">Switch&gt;</span>
            <textarea id="sim-command" rows="1" maxlength="4000" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="sim-command-hint"></textarea>
            <button class="btn btn-primary" type="submit">Run</button>
          </div>
          <p class="small muted mb-0" id="sim-command-hint">Enter to run · Shift+Enter for a new line · Paste multiple commands to run a sequence.</p>
        </form>
      </section>

      <aside class="simulator-guide panel" aria-label="Simulator quick-start guide">
        <p class="eyebrow mono">QUICK START</p>
        <section data-platform-guide="cisco">
          <h2 id="simulator-guide-heading">Try a VLAN setup</h2>
          <ol>
            <li>Enter privileged mode with <code>enable</code>.</li>
            <li>Open configuration with <code>configure terminal</code>.</li>
            <li>Create VLAN 20, then name it <code>STAFF</code>.</li>
            <li>On <code>interface gi0/1</code>, enter <code>switchport mode access</code> and <code>switchport access vlan 20</code>.</li>
            <li>Verify with <code>show vlan brief</code>. Try <code>show interfaces trunk</code> and <code>show ip route</code> too.</li>
          </ol>
        </section>
        <section data-platform-guide="mikrotik" hidden>
          <h2 id="routeros-guide-heading">MikroTik RouterOS quick start</h2>
          <ol>
            <li>Set the router name with <code>/system identity set name=LabRouter</code>.</li>
            <li>Create a bridge: <code>/interface bridge add name=bridge1</code>.</li>
            <li>Add a port: <code>/interface bridge port add bridge=bridge1 interface=ether2</code>.</li>
            <li>Assign an address: <code>/ip address add address=192.168.88.1/24 interface=bridge1</code>.</li>
            <li>Inspect the setup with <code>/interface print</code>, <code>/ip address print</code>, or <code>/export</code>.</li>
          </ol>
        </section>
        <div class="simulator-limit">
          <strong>Learning simulator</strong>
          <p class="small mb-0">Commands update an isolated in-browser model and never reach a physical device or network. Type <code>help</code> to see the implemented commands.</p>
        </div>
        <a class="btn btn-ghost mt-16" href="/app/paths/ccna" data-link>Read the switching lessons</a>
      </aside>
    </div>
  `;

  const transcriptElement = container.querySelector("#sim-transcript");
  const promptElement = container.querySelector("#sim-prompt");
  const commandInput = container.querySelector("#sim-command");
  const deviceSelect = container.querySelector("#sim-device");
  const platformSelect = container.querySelector("#sim-platform");
  const consoleHeading = container.querySelector("#simulator-heading");
  const commandLabel = container.querySelector("#sim-command-label");
  const platformGuides = container.querySelectorAll("[data-platform-guide]");

  function currentPrompt() {
    return platform === "cisco" ? iosPrompt(session) : routerOsPrompt(session);
  }

  function currentWelcome() {
    return platform === "cisco" ? IOS_WELCOME : ROUTEROS_WELCOME;
  }

  function executeCommand(command) {
    return platform === "cisco"
      ? executeIosCommand(session, command)
      : executeRouterOsCommand(session, command);
  }

  function updatePlatform() {
    const isCisco = platform === "cisco";
    session = isCisco
      ? createIosSession(deviceSelect.value)
      : createRouterOsSession();
    transcript = currentWelcome();
    consoleHeading.textContent = isCisco
      ? "Cisco IOS console"
      : "MikroTik RouterOS console";
    commandLabel.textContent = isCisco ? "IOS command" : "RouterOS command";
    deviceSelect.closest("label").hidden = !isCisco;
    for (const guide of platformGuides) {
      guide.hidden = guide.dataset.platformGuide !== platform;
    }
    renderTranscript();
  }

  function renderTranscript() {
    transcriptElement.textContent = transcript;
    transcriptElement.scrollTop = transcriptElement.scrollHeight;
    promptElement.textContent = currentPrompt();
  }

  container.querySelector("#sim-command-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const commands = commandInput.value.split(/\r?\n/);
    for (const command of commands) {
      if (!command.trim()) continue;
      const commandPrompt = currentPrompt();
      const output = executeCommand(command);
      if (output === "\u0000clear") {
        transcript = currentWelcome();
        continue;
      }
      transcript += `${commandPrompt} ${command.trim()}\n`;
      if (output) transcript += `${output}\n`;
    }
    transcript = transcript.split("\n").slice(-100).join("\n");
    commandInput.value = "";
    renderTranscript();
    commandInput.focus();
  });

  commandInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      container.querySelector("#sim-command-form").requestSubmit();
    }
  });

  container.querySelector("#sim-clear").addEventListener("click", () => {
    transcript = currentWelcome();
    renderTranscript();
    commandInput.focus();
  });

  platformSelect.addEventListener("change", () => {
    platform = platformSelect.value;
    updatePlatform();
    commandInput.focus();
  });

  deviceSelect.addEventListener("change", () => {
    session = createIosSession(deviceSelect.value);
    transcript = IOS_WELCOME;
    renderTranscript();
    commandInput.focus();
  });

  renderTranscript();
}
