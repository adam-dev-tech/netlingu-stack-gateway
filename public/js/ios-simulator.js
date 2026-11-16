const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

function makeInterfaces(deviceType) {
  const names =
    deviceType === "router"
      ? ["GigabitEthernet0/0", "GigabitEthernet0/1", "Serial0/0/0"]
      : [
          "GigabitEthernet0/1",
          "GigabitEthernet0/2",
          "GigabitEthernet0/3",
          "GigabitEthernet0/4",
          "FastEthernet0/1",
          "FastEthernet0/2",
          "FastEthernet0/3",
          "FastEthernet0/4",
        ];
  const interfaces = new Map(
    names.map((name) => [
      name,
      {
        name,
        mode: "access",
        accessVlan: 1,
        nativeVlan: 1,
        allowedVlans: "1-4094",
        description: "",
        ipAddress: "",
        subnetMask: "",
        adminUp: false,
        switchport: deviceType === "switch",
      },
    ]),
  );
  if (deviceType === "switch") {
    interfaces.set("Vlan1", {
      name: "Vlan1",
      mode: "",
      accessVlan: 1,
      allowedVlans: "",
      description: "",
      ipAddress: "",
      subnetMask: "",
      adminUp: false,
      switchport: false,
    });
  }
  return interfaces;
}

export function createIosSession(deviceType = "switch") {
  const normalizedType = deviceType === "router" ? "router" : "switch";
  return {
    deviceType: normalizedType,
    hostname: normalizedType === "router" ? "Router" : "Switch",
    mode: "user",
    context: null,
    vlans: new Map([[1, "default"]]),
    interfaces: makeInterfaces(normalizedType),
    staticRoutes: [],
    ospf: null,
    startupConfig: null,
  };
}

export function iosPrompt(session) {
  if (session.mode === "privileged") return `${session.hostname}#`;
  if (session.mode === "config") return `${session.hostname}(config)#`;
  if (session.mode === "interface") {
    return `${session.hostname}(config-if)#`;
  }
  if (session.mode === "vlan") return `${session.hostname}(config-vlan)#`;
  if (session.mode === "router") return `${session.hostname}(config-router)#`;
  return `${session.hostname}>`;
}

function ipv4Number(address) {
  if (!IPV4.test(address)) return null;
  return address.split(".").reduce((number, octet) => number * 256 + Number(octet), 0);
}

function subnetPrefix(mask) {
  const value = ipv4Number(mask);
  if (value === null) return null;
  const inverted = (~value) >>> 0;
  if ((inverted & (inverted + 1)) !== 0) return null;
  let prefix = 0;
  for (let bit = 31; bit >= 0; bit -= 1) {
    if (((value >>> bit) & 1) === 0) break;
    prefix += 1;
  }
  return prefix;
}

function networkAddress(address, mask) {
  const ipValue = ipv4Number(address);
  const maskValue = ipv4Number(mask);
  if (ipValue === null || maskValue === null) return null;
  const network = (ipValue & maskValue) >>> 0;
  return [24, 16, 8, 0].map((shift) => (network >>> shift) & 255).join(".");
}

function normalizeInterface(name, interfaces) {
  const value = name.trim().replace(/\s+/g, "");
  const short = value.match(/^(gi|g|gigabitethernet|fa|f|fastethernet|s|se|serial)(\d+(?:\/\d+)+)$/i);
  let canonical = value;
  if (short) {
    const prefix = short[1].toLowerCase();
    const family = ["gi", "g", "gigabitethernet"].includes(prefix)
      ? "GigabitEthernet"
      : ["fa", "f", "fastethernet"].includes(prefix)
        ? "FastEthernet"
        : "Serial";
    canonical = `${family}${short[2]}`;
  } else {
    const vlan = value.match(/^vlan(\d+)$/i);
    if (vlan) canonical = `Vlan${vlan[1]}`;
  }
  return (
    [...interfaces.keys()].find(
      (interfaceName) => interfaceName.toLowerCase() === canonical.toLowerCase(),
    ) || null
  );
}

function validVlan(value) {
  const vlan = Number(value);
  return Number.isInteger(vlan) && vlan >= 1 && vlan <= 4094 ? vlan : null;
}

function showVlans(session) {
  const rows = ["VLAN Name                             Status    Ports"];
  for (const [vlan, name] of [...session.vlans].sort(([a], [b]) => a - b)) {
    const ports = [...session.interfaces.values()]
      .filter((item) => item.switchport && item.mode === "access" && item.accessVlan === vlan)
      .map((item) => item.name);
    rows.push(
      `${String(vlan).padEnd(4)} ${name.padEnd(32)} active    ${ports.join(", ")}`,
    );
  }
  return rows.join("\n");
}

function showInterfaceStatus(session) {
  const rows = [
    "Port              Name               Status       Vlan       Duplex  Speed Type",
  ];
  for (const item of session.interfaces.values()) {
    if (!item.switchport) continue;
    const status = item.adminUp ? "connected" : "disabled";
    const vlan = item.mode === "trunk" ? "trunk" : String(item.accessVlan);
    rows.push(
      `${item.name.padEnd(17)} ${(item.description || "").slice(0, 18).padEnd(18)} ${status.padEnd(12)} ${vlan.padEnd(10)} auto    auto   10/100/1000BaseTX`,
    );
  }
  return rows.join("\n");
}

function showIpInterfaces(session) {
  const rows = [
    "Interface              IP-Address      OK? Method Status                Protocol",
  ];
  for (const item of session.interfaces.values()) {
    const status = item.adminUp ? "up" : "administratively down";
    rows.push(
      `${item.name.padEnd(22)} ${(item.ipAddress || "unassigned").padEnd(15)} YES manual ${status.padEnd(21)} ${item.adminUp ? "up" : "down"}`,
    );
  }
  return rows.join("\n");
}

function runningConfig(session) {
  const rows = [
    "Building configuration...",
    "",
    "Current configuration : simulated",
    "!",
    `hostname ${session.hostname}`,
    "!",
  ];
  for (const [vlan, name] of [...session.vlans].sort(([a], [b]) => a - b)) {
    if (vlan === 1 && name === "default") continue;
    rows.push(`vlan ${vlan}`, ` name ${name}`, "!");
  }
  for (const item of session.interfaces.values()) {
    rows.push(`interface ${item.name}`);
    if (item.description) rows.push(` description ${item.description}`);
    if (item.switchport) {
      rows.push(` switchport mode ${item.mode}`);
      if (item.mode === "access") rows.push(` switchport access vlan ${item.accessVlan}`);
      if (item.mode === "trunk") {
        rows.push(` switchport trunk allowed vlan ${item.allowedVlans}`);
        rows.push(` switchport trunk native vlan ${item.nativeVlan}`);
      }
    } else if (item.ipAddress) {
      rows.push(` ip address ${item.ipAddress} ${item.subnetMask}`);
    }
    rows.push(item.adminUp ? " no shutdown" : " shutdown", "!");
  }
  for (const route of session.staticRoutes) {
    rows.push(`ip route ${route.network} ${route.mask} ${route.nextHop}`);
  }
  if (session.ospf) {
    rows.push(`router ospf ${session.ospf.processId}`);
    for (const network of session.ospf.networks) {
      rows.push(` network ${network.address} ${network.wildcard} area ${network.area}`);
    }
    rows.push("!");
  }
  rows.push("end");
  return rows.join("\n");
}

function showInterfaces(session, requestedName) {
  const selected = requestedName
    ? normalizeInterface(requestedName, session.interfaces)
    : null;
  if (requestedName && !selected) return "% Interface not found.";
  const interfaces = selected
    ? [session.interfaces.get(selected)]
    : [...session.interfaces.values()];
  return interfaces
    .map((item) => {
      const state = item.adminUp ? "up" : "administratively down";
      const protocol = item.adminUp ? "up" : "down";
      const details = [
        `${item.name} is ${state}, line protocol is ${protocol}`,
        item.description ? `  Description: ${item.description}` : null,
        item.switchport
          ? `  Switchport: ${item.mode}, VLAN ${item.mode === "trunk" ? "trunk" : item.accessVlan}`
          : `  Internet address is ${item.ipAddress || "unassigned"}${item.subnetMask ? ` ${item.subnetMask}` : ""}`,
        `  Hardware is simulated; no physical link is attached`,
      ].filter(Boolean);
      return details.join("\n");
    })
    .join("\n\n");
}

function showTrunks(session) {
  const trunks = [...session.interfaces.values()].filter(
    (item) => item.switchport && item.mode === "trunk",
  );
  const rows = [
    "Port              Mode         Encapsulation  Status        Native vlan",
  ];
  for (const item of trunks) {
    rows.push(
      `${item.name.padEnd(17)} on           802.1q         ${item.adminUp ? "trunking" : "down".padEnd(12)} ${item.nativeVlan}`,
    );
  }
  rows.push(
    "",
    "Port              Vlans allowed on trunk",
  );
  for (const item of trunks) {
    rows.push(`${item.name.padEnd(17)} ${item.allowedVlans}`);
  }
  return rows.join("\n");
}

function showRoutes(session) {
  const defaultRoute = session.staticRoutes.find(
    (route) => route.network === "0.0.0.0" && route.mask === "0.0.0.0",
  );
  const rows = [
    "Codes: C - connected, S - static, O - OSPF",
    defaultRoute
      ? `Gateway of last resort is ${defaultRoute.nextHop} to network 0.0.0.0`
      : "Gateway of last resort is not set",
  ];
  for (const item of session.interfaces.values()) {
    if (!item.adminUp || !item.ipAddress || !item.subnetMask) continue;
    const network = networkAddress(item.ipAddress, item.subnetMask);
    const prefix = subnetPrefix(item.subnetMask);
    if (network && prefix !== null) {
      rows.push(`C    ${network}/${prefix} is directly connected, ${item.name}`);
    }
  }
  for (const route of session.staticRoutes) {
    const prefix = subnetPrefix(route.mask);
    rows.push(`S    ${route.network}/${prefix} [1/0] via ${route.nextHop}`);
  }
  if (rows.length === 2) rows.push("No routes configured.");
  return rows.join("\n");
}

function showProtocols(session) {
  if (!session.ospf) return "Routing Protocol is not configured.";
  const rows = [
    `Routing Protocol is "ospf ${session.ospf.processId}"`,
    "  Router ID: not assigned (no active routed interface)",
    "  Routing for Networks:",
  ];
  if (session.ospf.networks.length) {
    for (const network of session.ospf.networks) {
      rows.push(`    ${network.address} ${network.wildcard} area ${network.area}`);
    }
  } else {
    rows.push("    No network statements configured.");
  }
  rows.push("  Routing Information Sources: none (isolated simulator)");
  return rows.join("\n");
}

function invalidInput() {
  return "% Invalid input detected. Type `help` for supported commands.";
}

export function executeIosCommand(session, command) {
  const input = String(command || "").trim();
  if (!input) return "";
  const normalized = input.toLowerCase().replace(/\s+/g, " ");

  if (normalized === "help" || normalized === "?") {
    return [
      "Supported: enable, configure terminal, interface, vlan, hostname,",
      "switchport mode/access/trunk, ip address, no shutdown, shutdown,",
      "ip route, router ospf, network, show ip route, show ip protocols,",
      "show interfaces [name], show interfaces trunk, show vlan brief,",
      "show interfaces status, show mac address-table, show spanning-tree,",
      "show ip interface brief, show ip ospf neighbor, show running-config,",
      "show startup-config, end, exit, disable, write memory, clear.",
    ].join("\n");
  }
  if (normalized === "clear") return "\u0000clear";

  if (normalized === "enable") {
    if (session.mode !== "user") return "% Already in privileged or configuration mode.";
    session.mode = "privileged";
    return "";
  }
  if (normalized === "disable") {
    if (session.mode !== "privileged") return "% Not in privileged mode.";
    session.mode = "user";
    return "";
  }
  if (normalized === "configure terminal" || normalized === "configure t" || normalized === "conf t") {
    if (session.mode !== "privileged") return "% Privileged mode required. Run `enable` first.";
    session.mode = "config";
    session.context = null;
    return "Enter configuration commands, one per line. End with CNTL/Z.";
  }
  if (normalized === "end") {
    if (!["config", "interface", "vlan", "router"].includes(session.mode)) {
      return "% Not in configuration mode.";
    }
    session.mode = "privileged";
    session.context = null;
    return "";
  }
  if (normalized === "exit") {
    if (session.mode === "interface" || session.mode === "vlan" || session.mode === "router") {
      session.mode = "config";
      session.context = null;
    } else if (session.mode === "config") {
      session.mode = "privileged";
    } else if (session.mode === "privileged") {
      session.mode = "user";
    }
    return "";
  }

  if (normalized === "show vlan brief" || normalized === "show vlan") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    if (session.deviceType !== "switch") return "% VLAN brief is available on switch devices.";
    return showVlans(session);
  }
  if (normalized === "show interfaces trunk" || normalized === "show interface trunk") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    if (session.deviceType !== "switch") return "% Trunk status is available on switch devices.";
    return showTrunks(session);
  }
  if (normalized === "show mac address-table" || normalized === "show mac-address-table") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return "          Mac Address Table\n-------------------------------------------\nNo dynamic MAC addresses learned in this isolated simulator.";
  }
  if (normalized === "show spanning-tree" || normalized.startsWith("show spanning-tree vlan ")) {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    if (session.deviceType !== "switch") return "% Spanning tree is available on switch devices.";
    const vlanId = normalized.match(/vlan\s+(\d+)$/)?.[1];
    if (vlanId && !session.vlans.has(Number(vlanId))) return `% VLAN ${vlanId} does not exist.`;
    const vlanLabel = vlanId ? `VLAN${vlanId}` : "VLANs";
    return [
      `Spanning tree enabled protocol rstp (${vlanLabel})`,
      "This simulator does not model physical links or elect a bridge root.",
      "Port state follows the configured administrative state only.",
    ].join("\n");
  }
  if (normalized === "show interfaces status" || normalized === "show interface status") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    if (session.deviceType !== "switch") return "% Interface status is available on switch devices.";
    return showInterfaceStatus(session);
  }
  if (normalized === "show ip interface brief" || normalized === "show ip int brief") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return showIpInterfaces(session);
  }
  const showInterfacesMatch = input.match(/^show\s+interfaces?(?:\s+(.+))?$/i);
  if (showInterfacesMatch) {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return showInterfaces(session, showInterfacesMatch[1]?.trim());
  }
  if (normalized === "show ip route" || normalized === "show ip route static") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return showRoutes(session);
  }
  if (normalized === "show ip protocols") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return showProtocols(session);
  }
  if (normalized === "show ip ospf neighbor") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return "Neighbor ID     State       Address         Interface\nNo OSPF neighbors in this isolated simulator.";
  }
  if (
    normalized === "show running-config" ||
    normalized === "show run" ||
    normalized === "show running configuration"
  ) {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return runningConfig(session);
  }
  if (normalized === "show startup-config" || normalized === "show start") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return session.startupConfig || "Startup configuration is not saved.";
  }
  if (normalized === "show version") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    return "Netlingu IOS practice simulator\nThis is an isolated learning environment; no device or network is connected.";
  }
  if (normalized === "write memory" || normalized === "copy running-config startup-config") {
    if (session.mode === "user") return "% Privileged mode required. Run `enable` first.";
    session.startupConfig = runningConfig(session);
    return "Building configuration...\n[OK]";
  }

  const hostname = input.match(/^hostname\s+([A-Za-z][A-Za-z0-9-]{0,31})$/i);
  if (hostname && session.mode === "config") {
    session.hostname = hostname[1];
    return "";
  }

  const vlan = normalized.match(/^vlan\s+(\d+)$/);
  if (vlan && session.mode === "config" && session.deviceType === "switch") {
    const id = validVlan(vlan[1]);
    if (!id) return "% VLAN ID must be between 1 and 4094.";
    if (!session.vlans.has(id)) session.vlans.set(id, `VLAN${id}`);
    session.mode = "vlan";
    session.context = { type: "vlan", id };
    return "";
  }
  const vlanName = input.match(/^name\s+(.+)$/i);
  if (vlanName && session.mode === "vlan") {
    const name = vlanName[1].trim().slice(0, 32);
    session.vlans.set(session.context.id, name);
    return "";
  }

  const ospfStart = normalized.match(/^router ospf (\d{1,5})$/);
  if (ospfStart && session.mode === "config" && session.deviceType === "router") {
    const processId = Number(ospfStart[1]);
    if (processId < 1 || processId > 65535) return "% OSPF process ID must be between 1 and 65535.";
    if (!session.ospf) session.ospf = { processId, networks: [] };
    else session.ospf.processId = processId;
    session.mode = "router";
    session.context = { type: "ospf", processId };
    return "";
  }
  const ospfNetwork = normalized.match(
    /^network (\S+) (\S+) area (\S+)$/,
  );
  if (ospfNetwork && session.mode === "router" && session.context?.type === "ospf") {
    if (ipv4Number(ospfNetwork[1]) === null || ipv4Number(ospfNetwork[2]) === null) {
      return "% Enter a valid IPv4 address and wildcard mask.";
    }
    const wildcard = ospfNetwork[2].split(".").map(Number);
    const inverse = wildcard.map((octet) => 255 - octet).join(".");
    if (subnetPrefix(inverse) === null) return "% OSPF wildcard mask must be contiguous.";
    const areaIsIp = ospfNetwork[3].includes(".");
    if (
      (areaIsIp && ipv4Number(ospfNetwork[3]) === null) ||
      (!areaIsIp &&
        (!/^\d+$/.test(ospfNetwork[3]) || Number(ospfNetwork[3]) > 4294967295))
    ) {
      return "% Invalid OSPF area.";
    }
    session.ospf.networks.push({
      address: ospfNetwork[1],
      wildcard: ospfNetwork[2],
      area: ospfNetwork[3],
    });
    return "";
  }

  const staticRoute = normalized.match(/^ip route (\S+) (\S+) (\S+)$/);
  if (staticRoute && session.mode === "config" && session.deviceType === "router") {
    const prefix = subnetPrefix(staticRoute[2]);
    if (
      ipv4Number(staticRoute[1]) === null ||
      prefix === null ||
      ipv4Number(staticRoute[3]) === null
    ) {
      return "% Enter a network, contiguous subnet mask, and IPv4 next hop.";
    }
    session.staticRoutes.push({
      network: staticRoute[1],
      mask: staticRoute[2],
      nextHop: staticRoute[3],
    });
    return "";
  }
  const removeStaticRoute = normalized.match(/^no ip route (\S+) (\S+) (\S+)$/);
  if (removeStaticRoute && session.mode === "config" && session.deviceType === "router") {
    const index = session.staticRoutes.findIndex(
      (route) =>
        route.network === removeStaticRoute[1] &&
        route.mask === removeStaticRoute[2] &&
        route.nextHop === removeStaticRoute[3],
    );
    if (index < 0) return "% Static route not found.";
    session.staticRoutes.splice(index, 1);
    return "";
  }

  const interfaceMatch = input.match(/^(?:interface|int)\s+(.+)$/i);
  if (interfaceMatch && session.mode === "config") {
    const name = normalizeInterface(interfaceMatch[1], session.interfaces);
    if (!name) return "% Interface not found. Use an interface listed in `show ip interface brief`.";
    session.mode = "interface";
    session.context = { type: "interface", name };
    return "";
  }

  const currentInterface =
    session.mode === "interface" ? session.interfaces.get(session.context.name) : null;
  const switchportMode = normalized.match(/^switchport mode (access|trunk)$/);
  if (switchportMode && currentInterface?.switchport) {
    currentInterface.mode = switchportMode[1];
    return "";
  }
  const accessVlan = normalized.match(/^switchport access vlan (\d+)$/);
  if (accessVlan && currentInterface?.switchport) {
    const id = validVlan(accessVlan[1]);
    if (!id) return "% VLAN ID must be between 1 and 4094.";
    if (!session.vlans.has(id)) return `% VLAN ${id} does not exist. Create it with \`vlan ${id}\`.`;
    currentInterface.accessVlan = id;
    return "";
  }
  const trunkVlans = normalized.match(/^switchport trunk allowed vlan ([\d,-]+)$/);
  if (trunkVlans && currentInterface?.switchport) {
    currentInterface.allowedVlans = trunkVlans[1];
    return "";
  }
  const nativeVlan = normalized.match(/^switchport trunk native vlan (\d+)$/);
  if (nativeVlan && currentInterface?.switchport) {
    const id = validVlan(nativeVlan[1]);
    if (!id) return "% VLAN ID must be between 1 and 4094.";
    if (!session.vlans.has(id)) return `% VLAN ${id} does not exist. Create it with \`vlan ${id}\`.`;
    currentInterface.nativeVlan = id;
    return "";
  }
  const description = input.match(/^description\s+(.+)$/i);
  if (description && currentInterface) {
    currentInterface.description = description[1].trim().slice(0, 80);
    return "";
  }
  const address = normalized.match(/^ip address (\S+) (\S+)$/);
  if (address && currentInterface && !currentInterface.switchport) {
    if (!IPV4.test(address[1]) || !IPV4.test(address[2])) {
      return "% Enter a valid IPv4 address and subnet mask.";
    }
    currentInterface.ipAddress = address[1];
    currentInterface.subnetMask = address[2];
    return "";
  }
  if (normalized === "no shutdown" && currentInterface) {
    currentInterface.adminUp = true;
    return "Interface enabled.";
  }

  if (/^(?:router ospf|network|ip route|no ip route|switchport trunk native vlan)\b/i.test(input)) {
    return "% This command is not available in the current mode or device context.";
  }
  if (normalized === "shutdown" && currentInterface) {
    currentInterface.adminUp = false;
    return "Interface disabled.";
  }

  if (/^(?:configure|conf|hostname|vlan|interface|int|switchport|ip address|no shutdown|shutdown|description)\b/i.test(input)) {
    return "% This command is not available in the current mode or device context.";
  }
  return invalidInput();
}

export function runIosVerification(session, commands) {
  return commands.map((command) => {
    const output = executeIosCommand(session, command);
    const unsupported =
      typeof output === "string" &&
      /^(?:% Invalid input detected|% This command is not available|% VLAN brief is available|% Interface status is available|% Trunk status is available|% Spanning tree is available)/i.test(
        output,
      );
    return {
      command,
      output,
      status: unsupported ? "unsupported" : "executed",
    };
  });
}
