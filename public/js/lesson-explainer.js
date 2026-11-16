import { html } from "./ui.js";

const LESSON_EXPLANATIONS = {
  "ccna/how-networks-move-data": [
    ["Application", "The browser creates a request such as HTTP. The data is meant for an application, not yet for a network device."],
    ["Transport", "TCP or UDP adds ports so the receiving computer can deliver data to the right process."],
    ["Network", "IP adds logical addresses and a TTL. Routers use the destination network to choose the next hop."],
    ["Data link", "Ethernet wraps the packet in a frame addressed to the next device on this local link."],
    ["Physical", "The frame becomes electrical, optical, or radio signals. At the far end, each layer unwraps its own header."],
  ],
  "ccna/ipv4-addressing": [
    ["32-bit address", "An IPv4 address is four octets. Each octet represents eight bits, giving a host its logical address."],
    ["Prefix boundary", "The prefix length marks which bits identify the network and which bits identify a host."],
    ["Network range", "The network address identifies the subnet; the broadcast address reaches all hosts on that subnet."],
    ["Plan usable hosts", "Use the prefix to find the usable range, then choose private or public space that fits the design."],
  ],
  "ccna/subnetting-that-sticks": [
    ["Count the hosts", "Start with the number of devices each subnet needs, including room for growth."],
    ["Choose the prefix", "Reserve enough host bits for that count. The remaining bits identify the subnet."],
    ["Find the block size", "The prefix determines the increment between network addresses and the size of each subnet."],
    ["Allocate largest first", "Place the largest subnet first, then assign smaller non-overlapping ranges and verify the boundaries."],
  ],
  "ccna/switching-and-vlans": [
    ["Frame arrives", "A switch receives a frame on a port assigned to one VLAN."],
    ["Learn the source", "The switch records the source MAC address and its incoming port in that VLAN's MAC table."],
    ["Look up the destination", "A known destination is forwarded only to its learned port; an unknown destination is flooded within the VLAN."],
    ["Keep broadcasts local", "Each VLAN is its own broadcast domain. Traffic between VLANs needs a router or Layer 3 switch."],
  ],
  "ccna/trunks-and-spanning-tree": [
    ["Access edge", "An access port places an endpoint's untagged traffic into its assigned VLAN."],
    ["Tag the trunk", "802.1Q adds a VLAN tag as frames cross a trunk, so multiple VLANs can share one link."],
    ["Choose a tree", "Spanning Tree elects a root bridge and selects forwarding and alternate paths."],
    ["Block the loop", "Redundant links remain available but selected ports block forwarding to prevent Layer 2 loops."],
  ],
  "ccna/routing-static-and-ospf": [
    ["Match the destination", "A router compares the destination IP to its routing table and chooses the longest matching prefix."],
    ["Select a route", "Connected, static, default, and dynamic routes can compete; preference and metric determine the installed path."],
    ["Exchange OSPF state", "Neighbors form adjacencies, share link-state information, and calculate paths through the area."],
    ["Verify forwarding", "Check the route, next hop, interface state, and return path rather than relying on a successful command alone."],
  ],
  "ccna/acls-and-nat": [
    ["Inspect the packet", "An access list checks fields such as protocol, addresses, and ports in rule order."],
    ["Apply the policy", "The first matching permit or deny decides the result; placement and direction determine which traffic is checked."],
    ["Translate at the edge", "PAT maps many private inside addresses to an outside address while tracking each connection."],
    ["Check both ways", "Verify ACL counters, translation state, and the return route so allowed traffic can complete."],
  ],
  "ccna/operations-and-hardening": [
    ["Provide services", "DHCP supplies host settings; DNS resolves names; NTP keeps device clocks aligned."],
    ["Protect management", "Use secure remote access, unique credentials, and only the management services the network needs."],
    ["Make changes recoverable", "Document the baseline, save backups, and use port-security or other controls where appropriate."],
    ["Observe and verify", "Check status, logs, and time synchronization after a change, then record the result."],
  ],
  "mtcna/first-contact": [
    ["Identify the device", "Confirm the RouterOS version, interfaces, management address, and how you can recover access."],
    ["Protect access", "Create a named account with only the needed group permissions and preserve a safe management path."],
    ["Capture a baseline", "Export the configuration and create a backup before making changes."],
    ["Change and verify", "Use Safe Mode for risky edits, check the resulting configuration, and document a rollback path."],
  ],
  "mtcna/addressing-and-dhcp": [
    ["Build the bridge", "Add the correct LAN interfaces to the bridge so client traffic reaches the router's LAN."],
    ["Address the LAN", "Assign the gateway address to the bridge, not an unintended member interface."],
    ["Define the pool", "Choose a non-overlapping client range and configure the matching network, gateway, and DNS options."],
    ["Serve and confirm", "Enable the DHCP server on the LAN bridge, then inspect leases and test a client address."],
  ],
  "mtcna/dns-and-firewall": [
    ["Ask the resolver", "A client sends a DNS question to its configured resolver, often the local router."],
    ["Resolve and cache", "The router answers from cache or queries an upstream resolver, then returns the result to the client."],
    ["Separate traffic paths", "RouterOS input rules protect the router itself; forward rules control traffic passing through it."],
    ["Allow deliberately", "Order established/related and required management rules before restrictive drops, then verify counters."],
  ],
  "mtcna/nat-and-routing": [
    ["Choose a route", "The routing table selects the next hop and egress interface for the destination."],
    ["Match the traffic", "A source NAT or destination NAT rule applies only to traffic that matches its chain and conditions."],
    ["Rewrite and track", "Masquerade translates outbound source addresses; destination NAT rewrites published-service destinations."],
    ["Verify the return", "Connection tracking reverses translations for replies; confirm routes, rule counters, and connection state."],
  ],
  "mtcna/queues-and-qos": [
    ["Classify traffic", "Identify the clients or traffic classes that need shaping or priority, such as guest downloads or voice."],
    ["Set queue limits", "Choose realistic maximum and limit-at rates so the policy fits the actual uplink."],
    ["Schedule fairly", "A queue tree or PCQ distributes capacity according to the policy instead of letting one flow dominate."],
    ["Measure the result", "Compare queue counters and user experience under load, then adjust the policy."],
  ],
  "mtcna/wireless-and-vpn": [
    ["Join the access point", "A wireless client discovers the SSID and authenticates with the configured security settings."],
    ["Separate guest access", "Place guest clients in their own address range and firewall policy rather than trusting the shared radio."],
    ["Establish the tunnel", "VPN peers authenticate and negotiate encrypted traffic for the documented tunnel address plan."],
    ["Limit and verify", "Route only intended networks through the tunnel and confirm peer state, routes, and access rules."],
  ],
  "security/threat-model-for-networks": [
    ["Name the assets", "List the systems, data, and services whose confidentiality, integrity, or availability matters."],
    ["Trace entry paths", "Identify likely adversaries, exposed services, trust boundaries, and ways an attacker could reach an asset."],
    ["Choose controls", "Match preventive and detective controls to specific risks instead of relying on a control that only looks reassuring."],
    ["Test the assumptions", "Record owners and residual risk, then revisit the model when the network or threat changes."],
  ],
  "security/segmentation-and-acls": [
    ["Define trust zones", "Group systems by purpose and sensitivity, such as users, servers, management, and guests."],
    ["Write explicit flows", "Describe which source, destination, and service combinations are required; deny unneeded paths."],
    ["Enforce at boundaries", "Place ACLs or firewall policy where traffic crosses between zones, with clear direction and ownership."],
    ["Prove the policy", "Test allowed and denied flows, inspect counters and logs, and update the rules when requirements change."],
  ],
  "security/vpn-and-remote-access": [
    ["Verify the person", "Authenticate the user with an appropriate identity control before granting remote access."],
    ["Check the device", "Use device posture or a managed bastion to reduce risk from untrusted endpoints."],
    ["Grant least privilege", "Limit access to the specific resources and services the session needs."],
    ["Record and revoke", "Log session activity and provide a clear way to expire credentials or terminate access."],
  ],
  "security/monitoring-and-incident-response": [
    ["Collect useful signals", "Centralize relevant logs, alerts, and time-synchronized events so activity can be correlated."],
    ["Triage the alert", "Validate scope and impact, separate evidence from assumptions, and preserve a working timeline."],
    ["Contain carefully", "Limit the affected system's access while preserving evidence and avoiding unnecessary disruption."],
    ["Recover and learn", "Restore from a trusted state, verify monitoring, and document lessons that improve detection and response."],
  ],
};

export const EXPLAINED_LESSON_COUNT = Object.keys(LESSON_EXPLANATIONS).length;

export function lessonExplanation(pathSlug, lesson) {
  const steps = LESSON_EXPLANATIONS[`${pathSlug}/${lesson.slug}`];
  if (steps) return steps.map(([title, detail]) => ({ title, detail }));

  const section = lesson.headings?.[0]?.text;
  return [
    {
      title: "Orient",
      detail: lesson.summary || `Start with the main ideas in ${lesson.title}.`,
    },
    {
      title: "Explore",
      detail: section
        ? `Work through “${section}” and connect it to the lesson's main idea.`
        : "Work through the key ideas and examples in this lesson.",
    },
    {
      title: "Apply",
      detail: "Use the lesson's commands, checks, or examples to practice the concept.",
    },
  ];
}

export function renderLessonExplainer(steps) {
  return html`
    <details class="lesson-explainer">
      <summary class="lesson-explainer-toggle">
        <span>
          <span class="mono small muted">VISUAL GUIDE</span>
          <strong>Animated explanation</strong>
        </span>
        <span class="lesson-explainer-parts">${steps.length} parts</span>
      </summary>
      <div class="lesson-explainer-body" data-lesson-explainer>
        <p class="small muted">
          Step through the key ideas. Each part highlights where it fits in the lesson.
        </p>
        <div class="lesson-flow" data-explainer-flow>
          <div class="lesson-flow-track" aria-hidden="true">
            <span class="lesson-flow-progress" data-explainer-progress></span>
          </div>
          <ol class="lesson-flow-steps" aria-label="Explanation parts">
            ${steps.map(
              (step, index) => html`
                <li>
                  <button
                    class="lesson-flow-button ${index === 0 ? "is-current" : ""}"
                    type="button"
                    data-explainer-step="${index}"
                    aria-label="Show part ${index + 1}: ${step.title}"
                    aria-pressed="${index === 0 ? "true" : "false"}"
                    ${index === 0 ? html`aria-current="step"` : ""}
                  >
                    <span class="lesson-flow-dot" aria-hidden="true">${index + 1}</span>
                    <span class="lesson-flow-label">${step.title}</span>
                  </button>
                </li>
              `,
            )}
          </ol>
        </div>
        <section class="lesson-explainer-current" aria-live="polite" aria-atomic="true">
          <p class="mono small muted" data-explainer-count>PART 1 OF ${steps.length}</p>
          <h3 data-explainer-title>${steps[0].title}</h3>
          <p class="mb-0" data-explainer-detail>${steps[0].detail}</p>
        </section>
        <div class="row lesson-explainer-controls">
          <button class="btn btn-ghost btn-small" type="button" data-explainer-previous disabled>
            Previous part
          </button>
          <button class="btn btn-primary btn-small" type="button" data-explainer-next>
            Next part
          </button>
        </div>
      </div>
    </details>
  `;
}

export function bindLessonExplainer(container, steps) {
  const explainer = container.querySelector("[data-lesson-explainer]");
  if (!explainer) return;

  const flow = explainer.querySelector("[data-explainer-flow]");
  if (flow) {
    flow.style.setProperty("--step-count", String(Math.max(1, steps.length)));
    flow.style.setProperty("--step-progress", "0");
  }

  const buttons = [...explainer.querySelectorAll("[data-explainer-step]")];
  const previous = explainer.querySelector("[data-explainer-previous]");
  const next = explainer.querySelector("[data-explainer-next]");
  const count = explainer.querySelector("[data-explainer-count]");
  const title = explainer.querySelector("[data-explainer-title]");
  const detail = explainer.querySelector("[data-explainer-detail]");
  let activeIndex = 0;

  const selectStep = (index) => {
    activeIndex = Math.max(0, Math.min(index, steps.length - 1));
    const activeStep = steps[activeIndex];

    buttons.forEach((button, buttonIndex) => {
      const isCurrent = buttonIndex === activeIndex;
      button.classList.toggle("is-current", isCurrent);
      button.classList.toggle("is-complete", buttonIndex < activeIndex);
      button.setAttribute("aria-pressed", String(isCurrent));
      if (isCurrent) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });

    count.textContent = `PART ${activeIndex + 1} OF ${steps.length}`;
    title.textContent = activeStep.title;
    detail.textContent = activeStep.detail;
    previous.disabled = activeIndex === 0;
    next.disabled = activeIndex === steps.length - 1;
    explainer.style.setProperty(
      "--step-progress",
      String(steps.length === 1 ? 1 : activeIndex / (steps.length - 1)),
    );
  };

  buttons.forEach((button, index) => {
    button.addEventListener("click", () => selectStep(index));
  });
  previous.addEventListener("click", () => selectStep(activeIndex - 1));
  next.addEventListener("click", () => selectStep(activeIndex + 1));
}
