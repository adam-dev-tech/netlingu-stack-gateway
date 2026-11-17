import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

import {
  escapeHtml,
  formatRelative,
  html,
  pageHead,
  raw,
  visibilityBadge,
} from "../public/js/ui.js";
import {
  createIosSession,
  executeIosCommand,
  iosPrompt,
  runIosVerification,
} from "../public/js/ios-simulator.js";
import {
  createRouterOsSession,
  executeRouterOsCommand,
  routerOsPrompt,
  runRouterOsVerification,
} from "../public/js/routeros-simulator.js";
import {
  learningJourney,
  learningMeter,
  learningScore,
  visualModuleForText,
  visualStudyLink,
} from "../public/js/learning-journey.js";
import {
  bindLessonExplainer,
  EXPLAINED_LESSON_COUNT,
  lessonExplanation,
  renderLessonExplainer,
} from "../public/js/lesson-explainer.js";
import { visualModulesForLesson } from "../public/js/views/paths.js";
import {
  mountVisualModule,
  visualModuleMarkup,
  visualModuleForQuery,
  VISUAL_MODULE_IDS,
} from "../public/js/views/visuals.js";

function relativeLuminance(hex) {
  const [red, green, blue] = hex.match(/[a-f\d]{2}/gi).map((value) => {
    const channel = parseInt(value, 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground, background) {
  const [lighter, darker] = [
    relativeLuminance(foreground),
    relativeLuminance(background),
  ].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

test("nested html fragments compose instead of being escaped", () => {
  const inner = html`<span>${"<script>"}</span>`;
  const outer = html`<div>${inner}</div>`;
  assert.equal(String(outer), "<div><span>&lt;script&gt;</span></div>");
});

test("nested fragments from helpers render as markup", () => {
  const actions = html`<a class="btn" href="/app/review">Review</a>`;
  const head = pageHead("Dashboard", "Your study queue.", actions, "OVERVIEW");
  const output = String(head);
  assert.match(output, /<header class="page-head">/);
  assert.match(output, /<a class="btn" href="\/app\/review">Review<\/a>/);
  assert.doesNotMatch(output, /&lt;header/);
  assert.doesNotMatch(output, /&lt;a class/);
});

test("values are escaped unless wrapped in raw()", () => {
  assert.equal(String(html`<p>${"<b>bold</b>"}</p>`), "<p>&lt;b&gt;bold&lt;/b&gt;</p>");
  assert.equal(String(html`<p>${raw("<b>bold</b>")}</p>`), "<p><b>bold</b></p>");
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
});

test("badge helpers return safe fragments", () => {
  const badge = visibilityBadge("admin");
  assert.equal(String(badge), '<span class="badge badge-admin">Admin only</span>');
  const combined = html`<div>${badge}</div>`;
  assert.equal(String(combined), '<div><span class="badge badge-admin">Admin only</span></div>');
});

test("relative-time formatting follows the active language", () => {
  const previousWindow = globalThis.window;
  const timestamp = Date.now() - 5 * 60 * 1000;

  try {
    globalThis.window = { NetlinguI18n: { locale: "en" } };
    assert.match(formatRelative(timestamp), /5 minutes ago/);

    globalThis.window.NetlinguI18n.locale = "id";
    assert.match(formatRelative(timestamp), /5 menit/);
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test("Indonesian UI catalog parses and contains no duplicate keys", async () => {
  const source = await readFile(
    new URL("../public/locales/id.json", import.meta.url),
    "utf8",
  );
  const locale = JSON.parse(source);
  const uiSource = source.match(/"ui"\s*:\s*\{([\s\S]*?)\n  \},\s*"api"/)?.[1];
  assert.ok(locale.ui);
  assert.ok(uiSource, "UI catalog is present");

  const keys = [...uiSource.matchAll(/^\s{4}("(?:\\.|[^"\\])*")\s*:/gm)]
    .map(([, key]) => JSON.parse(key));
  assert.equal(new Set(keys).size, keys.length, "UI keys must be unique");
});

test("dark theme text tokens keep WCAG AA contrast on every base surface", async () => {
  const css = await readFile(
    new URL("../public/theme-apple.css", import.meta.url),
    "utf8",
  );
  const darkTheme = css.match(/html\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1];
  assert.ok(darkTheme, "dark-theme token block exists");
  const colorToken = (name) =>
    darkTheme.match(new RegExp(`--${name}:\\s*(#[\\da-f]{6})`, "i"))?.[1];
  const surfaces = ["bg", "bg-soft", "panel", "panel-2", "panel-3"].map(
    (name) => colorToken(name),
  );
  const textColors = ["text", "muted", "faint"].map((name) =>
    colorToken(name),
  );

  assert.ok(surfaces.every(Boolean));
  assert.ok(textColors.every(Boolean));
  for (const foreground of textColors) {
    for (const background of surfaces) {
      assert.ok(
        contrastRatio(foreground, background) >= 4.5,
        `${foreground} on ${background} must meet WCAG AA`,
      );
    }
  }
});

test("desktop layout expands and 3D teaching motion respects reduced motion", async () => {
  const [baseCss, themeCss] = await Promise.all([
    readFile(new URL("../public/styles.css", import.meta.url), "utf8"),
    readFile(new URL("../public/theme-apple.css", import.meta.url), "utf8"),
  ]);
  assert.match(baseCss, /\.view\s*\{\s*width:\s*min\(1920px,\s*100%\)/);
  assert.match(baseCss, /width:\s*min\(1440px,\s*calc\(100% - 48px\)\)/);
  assert.match(themeCss, /perspective\(1100px\) rotateX\(3deg\) rotateY\(-2deg\)/);
  assert.match(themeCss, /visual-canvas svg\s*\{[^}]*rotateX\(6deg\) rotateY\(-2deg\)/);
  assert.match(
    themeCss,
    /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.lesson-explainer-current,\s*\.visual-canvas svg\s*\{\s*transform:\s*none;\s*transition:\s*none;/,
  );
});

test("learning journey marks the current study stage accessibly", () => {
  const output = String(
    learningJourney("quiz", "Use the explanations to decide what to review next."),
  );
  assert.match(output, /Step 2 of 3: Quiz/);
  assert.match(output, /aria-current="step"/);
  assert.match(output, /Review, quiz, then exam/);
  assert.match(output, /Use the explanations to decide what to review next/);
});

test("learning meters clamp values and expose progress to assistive technology", () => {
  const output = String(learningMeter("quiz", "Questions answered", 8, 5));
  assert.match(output, /aria-valuemax="5"/);
  assert.match(output, /aria-valuenow="5"/);
  assert.match(output, />5 of 5</);
});

test("learning score visualization clamps scores and names the progress", () => {
  const output = String(learningScore(120, "Checkpoint score"));
  assert.match(output, /Checkpoint score/);
  assert.match(output, /aria-valuenow="100"/);
  assert.match(output, />100%</);
});

test("study material links to an existing matching visual module", () => {
  assert.equal(visualModuleForText("What does a VLAN trunk carry?")?.id, "vlan");
  assert.equal(visualModuleForText("How does DNS resolve a name?"), null);
  assert.match(
    String(visualStudyLink("Explain the TCP three-way handshake.")),
    /href="\/app\/visuals\?module=handshake"/,
  );
});

test("every published lesson has a curated multi-part explanation", async () => {
  const paths = ["ccna", "mtcna", "security"];
  let lessonCount = 0;

  for (const pathSlug of paths) {
    const manifest = JSON.parse(
      await readFile(
        new URL(`../content/paths/${pathSlug}/path.json`, import.meta.url),
        "utf8",
      ),
    );
    for (const lesson of manifest.lessons) {
      const steps = lessonExplanation(pathSlug, lesson);
      assert.ok(
        steps.length >= 4,
        `${pathSlug}/${lesson.slug} should have a curated explanation`,
      );
      assert.ok(steps.every(({ title, detail }) => title && detail));
      lessonCount += 1;
    }
  }

  assert.equal(lessonCount, 18);
  assert.equal(EXPLAINED_LESSON_COUNT, lessonCount);
});

test("lesson explanation renders a keyboard-accessible stepper", () => {
  const steps = lessonExplanation("ccna", { slug: "how-networks-move-data" });
  const output = String(renderLessonExplainer(steps));

  assert.match(output, /<details class="lesson-explainer">/);
  assert.match(output, /aria-label="Explanation parts"/);
  assert.match(output, /aria-current="step"/);
  assert.match(output, /aria-pressed="false"/);
  assert.match(output, /aria-live="polite"/);
  assert.match(output, /data-explainer-next/);
  assert.match(output, /Application/);
  assert.match(output, /Physical/);
});

test("unmapped lessons still get a safe, useful explanation", () => {
  const steps = lessonExplanation("new-path", {
    slug: "future-lesson",
    title: "Future lesson",
    summary: "<img src=x onerror=alert(1)>",
    headings: [{ text: "<script>unsafe</script>" }],
  });
  const output = String(renderLessonExplainer(steps));

  assert.equal(steps.length, 3);
  assert.match(output, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(steps[1].detail, /<script>unsafe<\/script>/);
  assert.doesNotMatch(output, /<img src=x|<script>/);
});

test("relevant visual modules are available inside their lessons", () => {
  assert.deepEqual(
    visualModulesForLesson("ccna", "how-networks-move-data"),
    ["encapsulation", "handshake"],
  );
  assert.deepEqual(visualModulesForLesson("ccna", "ipv4-addressing"), ["subnetting"]);
  assert.deepEqual(visualModulesForLesson("ccna", "switching-and-vlans"), ["vlan"]);
  assert.deepEqual(
    visualModulesForLesson("ccna", "routing-static-and-ospf"),
    ["ospf"],
  );
  assert.deepEqual(visualModulesForLesson("security", "threat-model-for-networks"), []);
  for (const moduleId of visualModulesForLesson("ccna", "how-networks-move-data")) {
    assert.ok(VISUAL_MODULE_IDS.includes(moduleId));
  }
});

test("standalone visual links open the requested module", () => {
  assert.equal(
    visualModuleForQuery(new URLSearchParams("module=handshake")),
    "handshake",
  );
  assert.equal(
    visualModuleForQuery(new URLSearchParams("module=unknown")),
    "encapsulation",
  );
});

test("embedded visual module retains its step controls and SVG explanation", () => {
  const output = String(visualModuleMarkup("handshake", 1, { embedded: true }));

  assert.match(output, /data-visual-module="handshake"/);
  assert.match(output, /<h3>Three packets before data<\/h3>/);
  assert.match(output, /SYN-ACK · seq=y, ack=x\+1/);
  assert.match(output, /role="img" aria-label="Three packets before data, SYN-ACK"/);
  assert.match(output, /data-visual-prev/);
  assert.match(output, /data-visual-next/);
  assert.match(output, /class="visual-box-top"/);
  assert.match(output, /class="visual-box-side"/);
  assert.match(output, /class="visual-floor"/);
});

test("mounted visual modules advance and reverse their SVG steps", () => {
  const makeButton = (dataset = {}) => {
    const listeners = new Map();
    return {
      dataset,
      addEventListener(name, callback) {
        listeners.set(name, callback);
      },
      click() {
        listeners.get("click")?.();
      },
    };
  };
  const stepButtons = [
    makeButton({ visualStep: "0" }),
    makeButton({ visualStep: "1" }),
    makeButton({ visualStep: "2" }),
  ];
  const previous = makeButton();
  const next = makeButton();
  let markup = "";
  const container = {
    set innerHTML(value) {
      markup = String(value);
    },
    querySelectorAll: () => stepButtons,
    querySelector(selector) {
      return selector === "[data-visual-prev]" ? previous : next;
    },
  };

  mountVisualModule(container, "handshake", { embedded: true });
  assert.match(markup, /Step 1 of 3/);
  next.click();
  assert.match(markup, /Step 2 of 3/);
  assert.match(markup, /SYN-ACK/);
  previous.click();
  assert.match(markup, /Step 1 of 3/);
  stepButtons[2].click();
  assert.match(markup, /Step 3 of 3/);
  assert.match(markup, /established/);
});

test("lesson explanation controls update stage, progress, and navigation state", () => {
  const steps = lessonExplanation("ccna", { slug: "how-networks-move-data" });
  const makeButton = () => {
    const attributes = new Map();
    const classes = new Set();
    const listeners = new Map();
    return {
      attributes,
      classes,
      listeners,
      disabled: false,
      classList: {
        toggle(name, enabled) {
          if (enabled) classes.add(name);
          else classes.delete(name);
        },
      },
      addEventListener(name, callback) {
        listeners.set(name, callback);
      },
      click() {
        listeners.get("click")?.();
      },
      setAttribute(name, value) {
        attributes.set(name, value);
      },
      removeAttribute(name) {
        attributes.delete(name);
      },
    };
  };
  const buttons = steps.map(() => makeButton());
  const previous = makeButton();
  const next = makeButton();
  const count = { textContent: "" };
  const title = { textContent: "" };
  const detail = { textContent: "" };
  const progressValues = new Map();
  const explainer = {
    querySelectorAll: () => buttons,
    querySelector(selector) {
      return {
        "[data-explainer-previous]": previous,
        "[data-explainer-next]": next,
        "[data-explainer-count]": count,
        "[data-explainer-title]": title,
        "[data-explainer-detail]": detail,
      }[selector];
    },
    style: {
      setProperty(name, value) {
        progressValues.set(name, value);
      },
    },
  };

  bindLessonExplainer(
    { querySelector: () => explainer },
    steps,
  );
  next.click();
  assert.equal(title.textContent, "Transport");
  assert.equal(count.textContent, "PART 2 OF 5");
  assert.equal(previous.disabled, false);
  assert.equal(buttons[1].attributes.get("aria-current"), "step");
  assert.equal(buttons[0].attributes.has("aria-current"), false);
  assert.equal(progressValues.get("--step-progress"), "0.25");

  for (let index = 0; index < 3; index += 1) next.click();
  assert.equal(title.textContent, "Physical");
  assert.equal(next.disabled, true);
  assert.equal(progressValues.get("--step-progress"), "1");
  previous.click();
  assert.equal(title.textContent, "Data link");
  assert.equal(next.disabled, false);
});

test("IOS simulator configures and verifies a switch access VLAN", () => {
  const session = createIosSession();
  assert.equal(executeIosCommand(session, "enable"), "");
  executeIosCommand(session, "configure terminal");
  executeIosCommand(session, "vlan 20");
  executeIosCommand(session, "name STAFF");
  executeIosCommand(session, "exit");
  executeIosCommand(session, "interface gi0/1");
  executeIosCommand(session, "switchport mode access");
  executeIosCommand(session, "switchport access vlan 20");
  executeIosCommand(session, "no shutdown");
  executeIosCommand(session, "end");

  const output = executeIosCommand(session, "show vlan brief");
  assert.match(output, /20\s+STAFF\s+active\s+GigabitEthernet0\/1/);
  assert.equal(iosPrompt(session), "Switch#");
});

test("IOS simulator enforces modes and keeps router commands local", () => {
  const session = createIosSession("router");
  assert.match(executeIosCommand(session, "configure terminal"), /Privileged mode required/);
  executeIosCommand(session, "enable");
  executeIosCommand(session, "conf t");
  executeIosCommand(session, "interface g0/0");
  executeIosCommand(session, "ip address 192.0.2.1 255.255.255.0");
  executeIosCommand(session, "no shutdown");
  executeIosCommand(session, "end");

  assert.match(executeIosCommand(session, "show ip interface brief"), /192\.0\.2\.1/);
  assert.match(executeIosCommand(session, "process.exit()"), /Invalid input/);
});

test("IOS lab verification distinguishes supported and unsupported commands", () => {
  const session = createIosSession("switch");
  executeIosCommand(session, "enable");
  const results = runIosVerification(session, [
    "show vlan brief",
    "show ip bgp summary",
  ]);

  assert.deepEqual(
    results.map(({ command, status }) => ({ command, status })),
    [
      { command: "show vlan brief", status: "executed" },
      { command: "show ip bgp summary", status: "unsupported" },
    ],
  );
  assert.match(results[0].output, /VLAN Name/);
  assert.match(results[1].output, /Invalid input/);
});

test("IOS simulator configures and verifies a trunk and static route", () => {
  const switchSession = createIosSession("switch");
  executeIosCommand(switchSession, "enable");
  executeIosCommand(switchSession, "configure terminal");
  executeIosCommand(switchSession, "vlan 20");
  executeIosCommand(switchSession, "exit");
  executeIosCommand(switchSession, "interface gi0/1");
  executeIosCommand(switchSession, "switchport mode trunk");
  executeIosCommand(switchSession, "switchport trunk allowed vlan 10,20");
  executeIosCommand(switchSession, "switchport trunk native vlan 20");
  executeIosCommand(switchSession, "no shutdown");
  executeIosCommand(switchSession, "end");
  assert.match(executeIosCommand(switchSession, "show interfaces trunk"), /GigabitEthernet0\/1/);
  assert.match(executeIosCommand(switchSession, "show interfaces trunk"), /10,20/);

  const routerSession = createIosSession("router");
  executeIosCommand(routerSession, "enable");
  executeIosCommand(routerSession, "configure terminal");
  executeIosCommand(routerSession, "ip route 203.0.113.0 255.255.255.0 192.0.2.2");
  assert.match(
    executeIosCommand(routerSession, "ip route 198.51.100.0 255.0.255.0 192.0.2.2"),
    /contiguous subnet mask/,
  );
  executeIosCommand(routerSession, "router ospf 10");
  executeIosCommand(routerSession, "network 192.0.2.0 0.0.0.255 area 0");
  executeIosCommand(routerSession, "end");
  assert.match(executeIosCommand(routerSession, "show ip route"), /203\.0\.113\.0\/24/);
  assert.match(executeIosCommand(routerSession, "show ip protocols"), /192\.0\.2\.0 0\.0\.0\.255 area 0/);
});

test("IOS startup configuration changes only when explicitly saved", () => {
  const session = createIosSession("router");
  executeIosCommand(session, "enable");
  executeIosCommand(session, "configure terminal");
  executeIosCommand(session, "hostname EdgeRouter");
  executeIosCommand(session, "end");
  assert.match(executeIosCommand(session, "show startup-config"), /not saved/);
  assert.match(executeIosCommand(session, "copy running-config startup-config"), /\[OK\]/);
  assert.match(executeIosCommand(session, "show startup-config"), /hostname EdgeRouter/);
});

test("RouterOS simulator configures bridge, addresses, routes, and identity locally", () => {
  const session = createRouterOsSession();
  assert.equal(routerOsPrompt(session), "[admin@MikroTik] >");
  executeRouterOsCommand(session, "/system identity set name=EdgeLab");
  executeRouterOsCommand(session, "/interface bridge add name=bridge1");
  executeRouterOsCommand(session, "/interface bridge port add bridge=bridge1 interface=ether2");
  executeRouterOsCommand(session, "/interface set ether2 name=wan2");
  executeRouterOsCommand(session, "/ip address add address=192.168.88.1/24 interface=bridge1");
  executeRouterOsCommand(session, "/ip route add dst-address=0.0.0.0/0 gateway=192.168.88.254");

  assert.equal(routerOsPrompt(session), "[admin@EdgeLab] >");
  assert.match(executeRouterOsCommand(session, "/interface bridge port print"), /wan2\s+bridge1/);
  assert.match(executeRouterOsCommand(session, "/ip address print"), /192\.168\.88\.1\/24/);
  assert.match(executeRouterOsCommand(session, "/ip route print"), /0\.0\.0\.0\/0\s+192\.168\.88\.254/);
  const exported = executeRouterOsCommand(session, "/export");
  assert.match(exported, /\/interface bridge add name=bridge1/);
  assert.match(exported, /\/interface set ether2 name=wan2/);
  assert.match(exported, /\/ip address add address=192\.168\.88\.1\/24 interface=bridge1/);
  const replayed = createRouterOsSession();
  for (const command of exported.split("\n")) executeRouterOsCommand(replayed, command);
  assert.match(executeRouterOsCommand(replayed, "/interface bridge port print"), /wan2\s+bridge1/);
  assert.match(executeRouterOsCommand(session, "/ping 192.0.2.1"), /no packets are sent/);
});

test("RouterOS simulator validates service configuration and reports unsupported commands", () => {
  const session = createRouterOsSession();
  executeRouterOsCommand(session, "/ip pool add name=clients ranges=192.168.88.10-192.168.88.50");
  executeRouterOsCommand(
    session,
    '/ip dhcp-server add name=dhcp1 interface=ether2 address-pool=clients',
  );
  executeRouterOsCommand(
    session,
    '/ip firewall filter add chain=input action=accept protocol=icmp comment="allow ping"',
  );
  assert.match(executeRouterOsCommand(session, "/ip dhcp-server print"), /clients/);
  assert.match(executeRouterOsCommand(session, "/ip firewall filter print"), /allow ping/);
  assert.match(
    executeRouterOsCommand(session, "/ip route add dst-address=not-a-prefix gateway=192.0.2.1"),
    /valid IPv4 prefix/,
  );

  const results = runRouterOsVerification(session, [
    "/ip firewall filter print",
    "/routing bgp connection print",
  ]);
  assert.deepEqual(results.map(({ status }) => status), ["executed", "unsupported"]);
});

test("view modules emit no inline style attributes blocked by CSP", async () => {
  const files = await readdir(new URL("../public/js", import.meta.url), {
    recursive: true,
  });
  const offences = [];
  for (const file of files) {
    if (!file.endsWith(".js")) continue;
    const text = await readFile(new URL(`../public/js/${file}`, import.meta.url), "utf8");
    if (/\sstyle="/.test(text)) offences.push(file);
  }
  assert.deepEqual(offences, [], "use data-progress/data-scale and CSSOM instead");
});

test("search-param views read the query from their third argument", async () => {
  // The router calls fn(view, ctx, ...captures, searchParams). Views on routes
  // without captures therefore receive the search params as their third
  // argument; a fourth "query" parameter is always undefined.
  for (const file of ["admin.js", "library.js", "visuals.js"]) {
    const source = await readFile(
      new URL(`../public/js/views/${file}`, import.meta.url),
      "utf8",
    );
    const signature = source.match(/export (?:async )?function render\(([^)]*)\)/);
    assert.ok(signature, `${file} exports render`);
    const params = signature[1].split(",").map((value) => value.trim());
    assert.equal(params.length, 3, `${file} must take (container, ctx, query)`);
    assert.match(params[2], /query/, `${file} third argument must be the query`);
  }
});
