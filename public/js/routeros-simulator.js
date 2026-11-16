const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const ACTIONS = new Set(["print", "add", "set", "remove", "disable", "enable"]);

function makeInterfaces() {
  const interfaces = new Map();
  for (let index = 1; index <= 5; index += 1) {
    const name = `ether${index}`;
    interfaces.set(name, {
      name,
      originalName: name,
      type: "ether",
      disabled: false,
      comment: "",
      mtu: 1500,
    });
  }
  interfaces.set("wlan1", {
    name: "wlan1",
    originalName: "wlan1",
    type: "wlan",
    disabled: true,
    comment: "",
    mtu: 1500,
  });
  interfaces.set("lo", {
    name: "lo",
    originalName: "lo",
    type: "loopback",
    disabled: false,
    comment: "",
    mtu: 65536,
  });
  return interfaces;
}

export function createRouterOsSession() {
  return {
    identity: "MikroTik",
    interfaces: makeInterfaces(),
    bridgePorts: [],
    vlans: [],
    addresses: [],
    routes: [],
    dns: { servers: [], allowRemoteRequests: false },
    pools: [],
    dhcpServers: [],
    dhcpNetworks: [],
    firewallFilters: [],
  };
}

export function routerOsPrompt(session) {
  return `[admin@${session.identity}] >`;
}

function tokenize(input) {
  const tokens =
    input.match(
      /(?:[^\s=]+=(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s]+)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\S+)/g,
    ) || [];
  return tokens.map((token) => {
    const equals = token.indexOf("=");
    const key = equals < 0 ? "" : token.slice(0, equals + 1);
    const value = equals < 0 ? token : token.slice(equals + 1);
    return `${key}${value.replace(/^["']|["']$/g, "").replace(/\\(["'\\])/g, "$1")}`;
  });
}

function parseCommand(input) {
  const tokens = tokenize(input);
  const actionIndex = tokens.findIndex((token, index) =>
    index > 0 && ACTIONS.has(token.toLowerCase()),
  );
  if (actionIndex < 0) return null;
  const path = tokens
    .slice(0, actionIndex)
    .join(" ")
    .replace(/^\/+/, "")
    .toLowerCase();
  const action = tokens[actionIndex].toLowerCase();
  const args = tokens.slice(actionIndex + 1);
  const options = {};
  const positional = [];
  for (const arg of args) {
    const match = arg.match(/^([a-z][a-z0-9-]*)=(.*)$/i);
    if (match) options[match[1].toLowerCase()] = match[2];
    else positional.push(arg);
  }
  return { path, action, options, positional };
}

function ipv4Number(address) {
  if (!IPV4.test(address)) return null;
  return address.split(".").reduce((number, octet) => number * 256 + Number(octet), 0);
}

function ipv4FromNumber(value) {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
}

function parseCidr(value) {
  const match = String(value || "").match(/^([^/]+)\/(\d{1,2})$/);
  if (!match || ipv4Number(match[1]) === null) return null;
  const prefix = Number(match[2]);
  if (prefix < 0 || prefix > 32) return null;
  return { address: match[1], prefix };
}

function parseRange(value) {
  const match = String(value || "").match(/^([^-]+)-([^-]+)$/);
  if (!match) return null;
  const start = ipv4Number(match[1]);
  const end = ipv4Number(match[2]);
  if (start === null || end === null || end < start) return null;
  return { start: match[1], end: match[2] };
}

function readOptions(options, required) {
  const missing = required.filter((name) => !options[name]);
  return missing.length ? `Missing required value: ${missing.join(", ")}.` : null;
}

function table(rows) {
  return rows.length ? rows.join("\n") : "No entries.";
}

function printInterfaces(session, filter) {
  const interfaces = [...session.interfaces.values()].filter(
    (item) => !filter || item.type === filter,
  );
  const rows = ["Flags: X - disabled"];
  rows.push(" #   NAME        TYPE      MTU");
  interfaces.forEach((item, index) => {
    rows.push(
      `${item.disabled ? "X" : " "} ${String(index).padEnd(3)} ${item.name.padEnd(11)} ${item.type.padEnd(9)} ${item.mtu}`,
    );
  });
  return rows.join("\n");
}

function printIndexed(items, headings, format) {
  return table([headings, ...items.map((item, index) => format(item, index))]);
}

function indexFrom(command, items) {
  const raw = command.options.numbers || command.positional[0] || "";
  const index = Number(raw);
  return Number.isInteger(index) && index >= 0 && index < items.length ? index : -1;
}

function setInterface(session, command) {
  const name = command.positional[0]?.toLowerCase();
  const item = session.interfaces.get(name);
  if (!item) return `Failure: interface ${name || "(missing)"} not found.`;
  const { options } = command;
  if (options.name) {
    const nextName = options.name.toLowerCase();
    if (
      !/^[a-z][a-z0-9-]{0,31}$/.test(nextName) ||
      (nextName !== name && session.interfaces.has(nextName))
    ) {
      return "Failure: interface name is invalid or already in use.";
    }
  }
  if (options.disabled && !["yes", "no"].includes(options.disabled.toLowerCase())) {
    return "Failure: disabled must be yes or no.";
  }
  if (options.mtu) {
    const mtu = Number(options.mtu);
    if (!Number.isInteger(mtu) || mtu < 576 || mtu > 65535) {
      return "Failure: mtu must be an integer from 576 to 65535.";
    }
  }
  if (options.name && options.name.toLowerCase() !== name) {
    const nextName = options.name.toLowerCase();
    session.interfaces.delete(name);
    item.name = nextName;
    session.interfaces.set(nextName, item);
    for (const port of session.bridgePorts) {
      if (port.interface === name) port.interface = nextName;
      if (port.bridge === name) port.bridge = nextName;
    }
    for (const address of session.addresses) {
      if (address.interface === name) address.interface = nextName;
    }
    for (const vlan of session.vlans) {
      if (vlan.name === name) vlan.name = nextName;
      if (vlan.interface === name) vlan.interface = nextName;
    }
    for (const server of session.dhcpServers) {
      if (server.interface === name) server.interface = nextName;
    }
  }
  if (options.disabled) {
    item.disabled = options.disabled.toLowerCase() === "yes";
  }
  if (options.comment) item.comment = options.comment.slice(0, 80);
  if (options.mtu) {
    item.mtu = Number(options.mtu);
  }
  return "";
}

function exportConfig(session) {
  const rows = [`/system identity set name="${session.identity}"`];
  for (const item of session.interfaces.values()) {
    if (item.type === "bridge") {
      rows.push(`/interface bridge add name=${item.name}`);
      const options = [
        item.disabled ? "disabled=yes" : "",
        item.comment ? `comment="${item.comment}"` : "",
        item.mtu !== 1500 ? `mtu=${item.mtu}` : "",
      ].filter(Boolean);
      if (options.length) rows.push(`/interface set ${item.name} ${options.join(" ")}`);
    }
  }
  for (const item of session.interfaces.values()) {
    if (["ether", "wlan", "loopback"].includes(item.type)) {
      const options = [
        item.name !== item.originalName ? `name=${item.name}` : "",
        item.disabled ? "disabled=yes" : "",
        item.comment ? `comment="${item.comment}"` : "",
        item.mtu !== 1500 ? `mtu=${item.mtu}` : "",
      ].filter(Boolean);
      if (options.length) {
        rows.push(`/interface set ${item.originalName} ${options.join(" ")}`);
      }
    }
  }
  for (const port of session.bridgePorts) {
    rows.push(`/interface bridge port add bridge=${port.bridge} interface=${port.interface}`);
  }
  for (const vlan of session.vlans) {
    rows.push(
      `/interface vlan add name=${vlan.name} interface=${vlan.interface} vlan-id=${vlan.vlanId}`,
    );
    const item = session.interfaces.get(vlan.name);
    const options = [
      item?.disabled ? "disabled=yes" : "",
      item?.comment ? `comment="${item.comment}"` : "",
      item && item.mtu !== 1500 ? `mtu=${item.mtu}` : "",
    ].filter(Boolean);
    if (options.length) rows.push(`/interface set ${vlan.name} ${options.join(" ")}`);
  }
  for (const address of session.addresses) {
    rows.push(`/ip address add address=${address.address} interface=${address.interface}`);
  }
  for (const route of session.routes) {
    rows.push(`/ip route add dst-address=${route.destination} gateway=${route.gateway}`);
  }
  if (session.dns.servers.length) {
    rows.push(
      `/ip dns set servers=${session.dns.servers.join(",")} allow-remote-requests=${session.dns.allowRemoteRequests ? "yes" : "no"}`,
    );
  } else if (session.dns.allowRemoteRequests) {
    rows.push("/ip dns set allow-remote-requests=yes");
  }
  for (const pool of session.pools) {
    rows.push(`/ip pool add name=${pool.name} ranges=${pool.ranges}`);
  }
  for (const server of session.dhcpServers) {
    rows.push(
      `/ip dhcp-server add name=${server.name} interface=${server.interface} address-pool=${server.pool}${server.disabled ? " disabled=yes" : ""}`,
    );
  }
  for (const network of session.dhcpNetworks) {
    rows.push(
      `/ip dhcp-server network add address=${network.address} gateway=${network.gateway}${network.dns ? ` dns-server=${network.dns}` : ""}`,
    );
  }
  for (const rule of session.firewallFilters) {
    rows.push(
      `/ip firewall filter add chain=${rule.chain} action=${rule.action}${rule.protocol ? ` protocol=${rule.protocol}` : ""}${rule.comment ? ` comment="${rule.comment}"` : ""}`,
    );
  }
  return rows.join("\n");
}

function executeParsedCommand(session, command) {
  const { path, action, options, positional } = command;

  if (path === "system identity" && action === "print") {
    return `name: ${session.identity}`;
  }
  if (path === "system identity" && action === "set") {
    const name = options.name;
    if (!name || !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(name)) {
      return "Failure: name must start with a letter and contain up to 32 letters, numbers, underscores, or hyphens.";
    }
    session.identity = name;
    return "";
  }
  if (path === "system resource" && action === "print") {
    return [
      "                   uptime: 00:00:00 (simulated)",
      "                  version: Netlingu RouterOS practice simulator",
      "               board-name: Generic Router",
      "             architecture: browser-only",
      "  connected-to-real-device: no",
    ].join("\n");
  }
  if (path === "interface" && action === "print") return printInterfaces(session);
  if (path === "interface ethernet" && action === "print") {
    return printInterfaces(session, "ether");
  }
  if (path === "interface bridge" && action === "add") {
    const error = readOptions(options, ["name"]);
    if (error) return error;
    const name = options.name.toLowerCase();
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(name) || session.interfaces.has(name)) {
      return "Failure: bridge name is invalid or already exists.";
    }
    session.interfaces.set(name, {
      name,
      originalName: name,
      type: "bridge",
      disabled: false,
      comment: "",
      mtu: 1500,
    });
    return "";
  }
  if (path === "interface bridge" && action === "print") {
    return printInterfaces(session, "bridge");
  }
  if (path === "interface bridge" && action === "remove") {
    const bridges = [...session.interfaces.values()].filter((item) => item.type === "bridge");
    const index = indexFrom(command, bridges);
    if (index < 0) return "Failure: valid numbers value required.";
    const bridge = bridges[index];
    if (
      session.bridgePorts.some((port) => port.bridge === bridge.name) ||
      session.addresses.some((address) => address.interface === bridge.name) ||
      session.dhcpServers.some((server) => server.interface === bridge.name)
    ) {
      return "Failure: remove bridge ports and addresses before deleting this bridge.";
    }
    session.interfaces.delete(bridge.name);
    return "";
  }
  if (path === "interface bridge port" && action === "add") {
    const error = readOptions(options, ["bridge", "interface"]);
    if (error) return error;
    const bridge = session.interfaces.get(options.bridge.toLowerCase());
    const iface = session.interfaces.get(options.interface.toLowerCase());
    if (!bridge || bridge.type !== "bridge") return "Failure: bridge interface not found.";
    if (!iface) return "Failure: member interface not found.";
    if (iface.type === "bridge") return "Failure: a bridge cannot be added as its own port.";
    if (session.bridgePorts.some((port) => port.interface === iface.name)) {
      return "Failure: interface is already a bridge port.";
    }
    session.bridgePorts.push({ bridge: bridge.name, interface: iface.name });
    return "";
  }
  if (path === "interface bridge port" && action === "print") {
    return printIndexed(
      session.bridgePorts,
      " #   INTERFACE   BRIDGE",
      (item, index) => ` ${index}   ${item.interface.padEnd(11)} ${item.bridge}`,
    );
  }
  if (path === "interface bridge port" && action === "remove") {
    const index = indexFrom(command, session.bridgePorts);
    if (index < 0) return "Failure: valid numbers value required.";
    session.bridgePorts.splice(index, 1);
    return "";
  }
  if (path === "interface vlan" && action === "add") {
    const error = readOptions(options, ["name", "interface", "vlan-id"]);
    if (error) return error;
    const name = options.name.toLowerCase();
    const parent = session.interfaces.get(options.interface.toLowerCase());
    const vlanId = Number(options["vlan-id"]);
    if (session.interfaces.has(name) || !/^[a-z][a-z0-9-]{0,31}$/.test(name)) {
      return "Failure: VLAN interface name is invalid or already in use.";
    }
    if (!parent) return "Failure: parent interface not found.";
    if (!Number.isInteger(vlanId) || vlanId < 1 || vlanId > 4094) {
      return "Failure: vlan-id must be between 1 and 4094.";
    }
    const vlan = { name, originalName: name, interface: parent.name, vlanId };
    session.vlans.push(vlan);
    session.interfaces.set(name, {
      name,
      originalName: name,
      type: "vlan",
      disabled: false,
      comment: "",
      mtu: 1500,
    });
    return "";
  }
  if (path === "interface vlan" && action === "print") {
    return printIndexed(
      session.vlans,
      " #   NAME        VLAN-ID  INTERFACE",
      (item, index) =>
        ` ${index}   ${item.name.padEnd(11)} ${String(item.vlanId).padEnd(8)} ${item.interface}`,
    );
  }
  if (path === "interface vlan" && action === "remove") {
    const index = indexFrom(command, session.vlans);
    if (index < 0) return "Failure: valid numbers value required.";
    const [vlan] = session.vlans.splice(index, 1);
    if (
      session.addresses.some((address) => address.interface === vlan.name) ||
      session.dhcpServers.some((server) => server.interface === vlan.name)
    ) {
      session.vlans.splice(index, 0, vlan);
      return "Failure: remove addresses and DHCP servers from this VLAN interface first.";
    }
    session.interfaces.delete(vlan.name);
    return "";
  }
  if (path === "interface" && ["set", "disable", "enable"].includes(action)) {
    if (action === "set") return setInterface(session, command);
    const name = positional[0]?.toLowerCase();
    const item = session.interfaces.get(name);
    if (!item) return `Failure: interface ${name || "(missing)"} not found.`;
    item.disabled = action === "disable";
    return "";
  }
  if (path === "interface ethernet" && action === "set") {
    return setInterface(session, command);
  }
  if (path === "ip address" && action === "add") {
    const error = readOptions(options, ["address", "interface"]);
    if (error) return error;
    const cidr = parseCidr(options.address);
    const iface = session.interfaces.get(options.interface.toLowerCase());
    if (!cidr) return "Failure: address must be a valid IPv4 address with prefix, such as 192.0.2.1/24.";
    if (!iface) return "Failure: interface not found.";
    session.addresses.push({ address: `${cidr.address}/${cidr.prefix}`, interface: iface.name });
    return "";
  }
  if (path === "ip address" && action === "print") {
    return printIndexed(
      session.addresses,
      " #   ADDRESS          NETWORK         INTERFACE",
      (item, index) => {
        const cidr = parseCidr(item.address);
        const mask = cidr.prefix === 0 ? 0 : (0xffffffff << (32 - cidr.prefix)) >>> 0;
        const network = ipv4FromNumber((ipv4Number(cidr.address) & mask) >>> 0);
        return ` ${index}   ${item.address.padEnd(16)} ${network.padEnd(15)} ${item.interface}`;
      },
    );
  }
  if (path === "ip address" && action === "remove") {
    const index = indexFrom(command, session.addresses);
    if (index < 0) return "Failure: valid numbers value required.";
    session.addresses.splice(index, 1);
    return "";
  }
  if (path === "ip route" && action === "add") {
    const error = readOptions(options, ["dst-address", "gateway"]);
    if (error) return error;
    const destination = parseCidr(options["dst-address"]);
    if (!destination) return "Failure: dst-address must be a valid IPv4 prefix.";
    if (ipv4Number(options.gateway) === null) return "Failure: gateway must be a valid IPv4 address.";
    session.routes.push({
      destination: `${destination.address}/${destination.prefix}`,
      gateway: options.gateway,
    });
    return "";
  }
  if (path === "ip route" && action === "print") {
    return printIndexed(
      session.routes,
      " #   DST-ADDRESS      GATEWAY",
      (item, index) => ` ${index}   ${item.destination.padEnd(16)} ${item.gateway}`,
    );
  }
  if (path === "ip route" && action === "remove") {
    const index = indexFrom(command, session.routes);
    if (index < 0) return "Failure: valid numbers value required.";
    session.routes.splice(index, 1);
    return "";
  }
  if (path === "ip dns" && action === "set") {
    const servers = options.servers?.split(",").map((item) => item.trim());
    if (!servers && !options["allow-remote-requests"]) {
      return "Failure: specify servers or allow-remote-requests.";
    }
    if (servers?.some((item) => ipv4Number(item) === null)) {
      return "Failure: every DNS server must be a valid IPv4 address.";
    }
    if (options["allow-remote-requests"] && !["yes", "no"].includes(options["allow-remote-requests"])) {
      return "Failure: allow-remote-requests must be yes or no.";
    }
    if (servers) session.dns.servers = servers;
    if (options["allow-remote-requests"]) {
      session.dns.allowRemoteRequests = options["allow-remote-requests"] === "yes";
    }
    return "";
  }
  if (path === "ip dns" && action === "print") {
    return [
      `servers: ${session.dns.servers.join(",") || "none"}`,
      `allow-remote-requests: ${session.dns.allowRemoteRequests ? "yes" : "no"}`,
    ].join("\n");
  }
  if (path === "ip pool" && action === "add") {
    const error = readOptions(options, ["name", "ranges"]);
    if (error) return error;
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(options.name)) {
      return "Failure: pool name must be 1-32 letters, numbers, underscores, or hyphens.";
    }
    if (session.pools.some((pool) => pool.name === options.name)) {
      return "Failure: pool name already exists.";
    }
    if (!parseRange(options.ranges)) return "Failure: ranges must be an ascending IPv4 range.";
    session.pools.push({ name: options.name, ranges: options.ranges });
    return "";
  }
  if (path === "ip pool" && action === "print") {
    return printIndexed(
      session.pools,
      " #   NAME          RANGES",
      (item, index) => ` ${index}   ${item.name.padEnd(13)} ${item.ranges}`,
    );
  }
  if (path === "ip pool" && action === "remove") {
    const index = indexFrom(command, session.pools);
    if (index < 0) return "Failure: valid numbers value required.";
    const pool = session.pools[index];
    if (session.dhcpServers.some((server) => server.pool === pool.name)) {
      return "Failure: remove DHCP servers using this pool first.";
    }
    session.pools.splice(index, 1);
    return "";
  }
  if (path === "ip dhcp-server" && action === "add") {
    const error = readOptions(options, ["name", "interface", "address-pool"]);
    if (error) return error;
    if (!session.interfaces.has(options.interface.toLowerCase())) {
      return "Failure: DHCP server interface not found.";
    }
    if (!session.pools.some((pool) => pool.name === options["address-pool"])) {
      return "Failure: address-pool not found.";
    }
    if (session.dhcpServers.some((server) => server.name === options.name)) {
      return "Failure: DHCP server name already exists.";
    }
    session.dhcpServers.push({
      name: options.name,
      interface: options.interface.toLowerCase(),
      pool: options["address-pool"],
      disabled: options.disabled === "yes",
    });
    return "";
  }
  if (path === "ip dhcp-server" && action === "print") {
    return printIndexed(
      session.dhcpServers,
      " #   NAME       INTERFACE   ADDRESS-POOL  DISABLED",
      (item, index) =>
        ` ${index}   ${item.name.padEnd(10)} ${item.interface.padEnd(11)} ${item.pool.padEnd(13)} ${item.disabled ? "yes" : "no"}`,
    );
  }
  if (path === "ip dhcp-server" && action === "remove") {
    const index = indexFrom(command, session.dhcpServers);
    if (index < 0) return "Failure: valid numbers value required.";
    session.dhcpServers.splice(index, 1);
    return "";
  }
  if (path === "ip dhcp-server" && ["disable", "enable"].includes(action)) {
    const index = indexFrom(command, session.dhcpServers);
    if (index < 0) return "Failure: valid numbers value required.";
    session.dhcpServers[index].disabled = action === "disable";
    return "";
  }
  if (path === "ip dhcp-server network" && action === "add") {
    const error = readOptions(options, ["address", "gateway"]);
    if (error) return error;
    if (!parseCidr(options.address)) return "Failure: address must be a valid IPv4 prefix.";
    if (ipv4Number(options.gateway) === null) return "Failure: gateway must be a valid IPv4 address.";
    session.dhcpNetworks.push({
      address: options.address,
      gateway: options.gateway,
      dns: options["dns-server"] || "",
    });
    return "";
  }
  if (path === "ip dhcp-server network" && action === "print") {
    return printIndexed(
      session.dhcpNetworks,
      " #   ADDRESS           GATEWAY       DNS-SERVER",
      (item, index) =>
        ` ${index}   ${item.address.padEnd(17)} ${item.gateway.padEnd(13)} ${item.dns}`,
    );
  }
  if (path === "ip dhcp-server network" && action === "remove") {
    const index = indexFrom(command, session.dhcpNetworks);
    if (index < 0) return "Failure: valid numbers value required.";
    session.dhcpNetworks.splice(index, 1);
    return "";
  }
  if (path === "ip firewall filter" && action === "add") {
    const error = readOptions(options, ["chain", "action"]);
    if (error) return error;
    if (!["input", "forward", "output"].includes(options.chain)) {
      return "Failure: chain must be input, forward, or output.";
    }
    if (!["accept", "drop", "reject"].includes(options.action)) {
      return "Failure: action must be accept, drop, or reject.";
    }
    session.firewallFilters.push({
      chain: options.chain,
      action: options.action,
      protocol: options.protocol || "",
      comment: (options.comment || "").slice(0, 80),
    });
    return "";
  }
  if (path === "ip firewall filter" && action === "print") {
    return printIndexed(
      session.firewallFilters,
      " #   CHAIN    ACTION  PROTOCOL  COMMENT",
      (item, index) =>
        ` ${index}   ${item.chain.padEnd(8)} ${item.action.padEnd(7)} ${item.protocol.padEnd(9)} ${item.comment}`,
    );
  }
  if (path === "ip firewall filter" && action === "remove") {
    const index = indexFrom(command, session.firewallFilters);
    if (index < 0) return "Failure: valid numbers value required.";
    session.firewallFilters.splice(index, 1);
    return "";
  }
  return null;
}

export function executeRouterOsCommand(session, input) {
  const raw = String(input || "").trim();
  if (!raw) return "";
  const normalized = raw.toLowerCase().replace(/\s+/g, " ");
  if (["clear", "cls"].includes(normalized)) return "\u0000clear";
  if (["help", "?", "/?"].includes(normalized)) {
    return [
      "RouterOS commands supported by this browser-only learning simulator:",
      "/system identity print | set name=NAME",
      "/system resource print",
      "/interface print | ethernet print | bridge add name=NAME",
      "/interface bridge port add bridge=NAME interface=NAME",
      "/interface vlan add name=NAME interface=NAME vlan-id=ID",
      "/interface set NAME disabled=yes|no",
      "/ip address add address=IP/PREFIX interface=NAME | print | remove numbers=N",
      "/ip route add dst-address=PREFIX gateway=IP | print | remove numbers=N",
      "/ip dns set servers=IP[,IP] | print",
      "/ip pool add name=NAME ranges=START-END | print",
      "/ip dhcp-server add name=NAME interface=NAME address-pool=NAME | print",
      "/ip dhcp-server network add address=PREFIX gateway=IP | print",
      "/ip firewall filter add chain=input|forward|output action=accept|drop|reject | print",
      "/ping IP (syntax check only; no packets are sent)",
      "/export, clear",
      "Configuration is kept only in this page session; no real router or network is connected.",
    ].join("\n");
  }
  if (normalized === "/export" || normalized === "export") return exportConfig(session);
  if (/^\/?ping(?:\s|$)/i.test(raw)) {
    const destination = raw.replace(/^\/?ping\s*/i, "");
    if (ipv4Number(destination) === null) return "failure: invalid IPv4 destination.";
    return `simulated ping to ${destination}: command accepted; no packets are sent by this browser simulator.`;
  }
  const command = parseCommand(raw);
  if (!command) return "failure: unknown command. Type `help` to list supported commands.";
  return executeParsedCommand(session, command) ??
    "failure: this command or parameter is not implemented in the learning simulator.";
}

export function runRouterOsVerification(session, commands) {
  return commands.map((command) => {
    const output = executeRouterOsCommand(session, command);
    return {
      command,
      output,
      status:
        /^(?:failure:|unknown command\.)/i.test(output) ? "unsupported" : "executed",
    };
  });
}
