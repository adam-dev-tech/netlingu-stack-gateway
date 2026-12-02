const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const LAB_CURRICULUM = require("./lab-content");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  avatar_url TEXT,
  password_hash TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at INTEGER NOT NULL,
  last_login_at INTEGER
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  redirect_to TEXT
);

CREATE TABLE IF NOT EXISTS captcha_challenges (
  id TEXT PRIMARY KEY,
  answer_hash TEXT NOT NULL,
  image_data BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS captcha_challenges_expiry_idx ON captcha_challenges(expires_at);

CREATE TABLE IF NOT EXISTS decks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('public', 'private', 'admin')),
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cards_deck_idx ON cards(deck_id, status);

CREATE TABLE IF NOT EXISTS card_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  due_at INTEGER NOT NULL,
  interval_days REAL NOT NULL DEFAULT 0,
  ease REAL NOT NULL DEFAULT 2.5,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new', 'learning', 'review')),
  last_rating INTEGER,
  last_reviewed_at INTEGER,
  PRIMARY KEY (user_id, card_id)
);
CREATE INDEX IF NOT EXISTS card_progress_due_idx ON card_progress(user_id, due_at);

CREATE TABLE IF NOT EXISTS quizzes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private', 'admin')),
  mode TEXT NOT NULL DEFAULT 'quiz' CHECK (mode IN ('quiz', 'exam')),
  timed_minutes INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quiz_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  prompt TEXT NOT NULL,
  choices TEXT NOT NULL,
  correct_index INTEGER NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  order_index INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS quiz_questions_quiz_idx ON quiz_questions(quiz_id, order_index);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at INTEGER NOT NULL,
  completed_at INTEGER,
  score INTEGER,
  total INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS quiz_attempts_user_idx ON quiz_attempts(user_id, started_at);

CREATE TABLE IF NOT EXISTS quiz_answers (
  attempt_id INTEGER NOT NULL REFERENCES quiz_attempts(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
  selected_index INTEGER,
  correct INTEGER NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
);

CREATE TABLE IF NOT EXISTS labs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  difficulty TEXT NOT NULL DEFAULT 'beginner',
  description TEXT NOT NULL DEFAULT '',
  objectives TEXT NOT NULL DEFAULT '[]',
  steps TEXT NOT NULL DEFAULT '[]',
  vendor TEXT NOT NULL DEFAULT 'both',
  estimated_minutes INTEGER NOT NULL DEFAULT 30,
  cli TEXT NOT NULL DEFAULT '{}',
  verification TEXT NOT NULL DEFAULT '{}',
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private', 'admin')),
  source TEXT NOT NULL DEFAULT 'manual',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lab_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lab_id INTEGER NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  notes TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, lab_id)
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  filename TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  page_count INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'admin' CHECK (visibility IN ('public', 'private', 'admin')),
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'upload',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS document_pages (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page_no INTEGER NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (document_id, page_no)
);

CREATE VIRTUAL TABLE IF NOT EXISTS document_fts USING fts5(
  title,
  text,
  document_id UNINDEXED,
  page_no UNINDEXED
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS notes_user_idx ON notes(user_id, updated_at);

CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  filename TEXT NOT NULL,
  stored_name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  visibility TEXT NOT NULL DEFAULT 'admin' CHECK (visibility IN ('public', 'private', 'admin')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  message TEXT NOT NULL DEFAULT '',
  result_json TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  path_slug TEXT NOT NULL,
  lesson_slug TEXT NOT NULL,
  completed_at INTEGER,
  viewed_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, path_slug, lesson_slug)
);
CREATE INDEX IF NOT EXISTS lesson_progress_user_idx
  ON lesson_progress(user_id, path_slug);

CREATE TABLE IF NOT EXISTS project_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_slug TEXT NOT NULL,
  checked_json TEXT NOT NULL DEFAULT '[]',
  completed_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, project_slug)
);

CREATE TABLE IF NOT EXISTS scenario_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scenario_slug TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  solved_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, scenario_slug)
);
`;

function now() {
  return Date.now();
}

function seedInitialContent(db, libraryDir) {
  const insertDeck = db.prepare(
    "INSERT INTO decks (owner_id, name, description, visibility, source, created_at) VALUES (NULL, ?, ?, 'public', 'seed', ?)",
  );
  const insertCard = db.prepare(
    "INSERT INTO cards (deck_id, front, back, tags, status, created_by, created_at) VALUES (?, ?, ?, ?, 'published', NULL, ?)",
  );
  const insertQuiz = db.prepare(
    "INSERT INTO quizzes (owner_id, title, description, visibility, source, created_at) VALUES (NULL, ?, ?, 'public', 'seed', ?)",
  );
  const insertQuestion = db.prepare(
    "INSERT INTO quiz_questions (quiz_id, prompt, choices, correct_index, explanation, tags, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const insertLab = db.prepare(
    "INSERT INTO labs (title, topic, difficulty, description, objectives, steps, visibility, source, created_at) VALUES (?, ?, ?, ?, ?, ?, 'public', 'seed', ?)",
  );
  const insertDocument = db.prepare(
    "INSERT INTO documents (title, filename, stored_path, mime_type, size_bytes, page_count, visibility, uploaded_by, source, created_at) VALUES (?, ?, ?, 'text/plain', ?, ?, 'public', NULL, 'seed', ?)",
  );
  const insertPage = db.prepare(
    "INSERT INTO document_pages (document_id, page_no, text) VALUES (?, ?, ?)",
  );
  const insertFts = db.prepare(
    "INSERT INTO document_fts (title, text, document_id, page_no) VALUES (?, ?, ?, ?)",
  );

  db.exec("BEGIN");
  try {
    const timestamp = now();

    const cards = [
      [
        "Which OSI layer is responsible for logical addressing and routing?",
        "Layer 3 — the network layer.",
        "osi,routing",
      ],
      [
        "What are the seven OSI layers, in order from Layer 1 to Layer 7?",
        "Physical, data link, network, transport, session, presentation, application.",
        "osi",
      ],
      [
        "What is the main difference between TCP and UDP?",
        "TCP is connection-oriented and provides reliable, ordered delivery. UDP is connectionless and does not guarantee delivery or ordering.",
        "tcp,udp,transport",
      ],
      [
        "Which messages make up the TCP three-way handshake?",
        "SYN, SYN-ACK, ACK.",
        "tcp",
      ],
      [
        "Which IPv4 ranges are private?",
        "10.0.0.0/8, 172.16.0.0/12, and 192.168.0.0/16 (plus 169.254.0.0/16 link-local).",
        "ipv4,addressing",
      ],
      [
        "What is the purpose of a subnet mask?",
        "It separates the network portion of an IPv4 address from the host portion.",
        "ipv4,subnetting",
      ],
      [
        "What is a default gateway?",
        "The router address a host uses to reach destinations outside its local subnet.",
        "ipv4,routing",
      ],
      [
        "What does ARP do?",
        "Maps an IPv4 address to a MAC address on the local broadcast domain.",
        "arp,layer2",
      ],
      [
        "What is the role of DNS?",
        "It resolves human-readable names to IP addresses.",
        "dns",
      ],
      [
        "What are the four DHCP messages in the DORA process?",
        "Discover, Offer, Request, Acknowledge.",
        "dhcp",
      ],
      [
        "What is a VLAN?",
        "A logical Layer 2 broadcast domain created on a switch.",
        "vlan,switching",
      ],
      [
        "What is a trunk port?",
        "A switch port that carries traffic for multiple VLANs, usually using 802.1Q tags.",
        "vlan,switching",
      ],
      [
        "Why does Spanning Tree Protocol exist?",
        "To prevent Layer 2 loops by blocking redundant paths while keeping a loop-free topology.",
        "stp,switching",
      ],
      [
        "What information is held in a router's routing table?",
        "Destination networks, next hops, metrics, administrative distance, and outgoing interfaces.",
        "routing",
      ],
      [
        "What is administrative distance?",
        "A router's trust ranking of a route source. Lower values are preferred when routes are otherwise equal.",
        "routing",
      ],
      [
        "What kind of protocol is OSPF and what metric does it use?",
        "A link-state interior gateway protocol that uses bandwidth-based cost as its metric.",
        "ospf,routing",
      ],
      [
        "What is BGP used for?",
        "It is a path-vector exterior gateway protocol used to exchange routes between autonomous systems.",
        "bgp,routing",
      ],
      [
        "What does NAT do?",
        "It translates private IPv4 addresses to public addresses, often using PAT so many hosts share one address.",
        "nat,ipv4",
      ],
      [
        "What is an ACL?",
        "A sequential list of permit or deny rules applied to traffic entering or leaving an interface.",
        "acl,security",
      ],
      [
        "Which default ports are used by SSH, DNS, DHCP, HTTP, and HTTPS?",
        "SSH 22, DNS 53, DHCP 67/68, HTTP 80, HTTPS 443.",
        "ports",
      ],
      [
        "Which protocol does ping use?",
        "ICMP — an echo request and echo reply.",
        "icmp,troubleshooting",
      ],
      [
        "How does traceroute discover the path to a destination?",
        "It sends packets with incrementing TTL values and records the routers that return ICMP time-exceeded messages.",
        "troubleshooting",
      ],
      [
        "What is MTU?",
        "The largest IP packet a link can carry without fragmentation.",
        "mtu",
      ],
      [
        "What is the IPv4 loopback address?",
        "127.0.0.1 (the entire 127.0.0.0/8 range is loopback). IPv6 uses ::1.",
        "ipv4,ipv6",
      ],
      [
        "What is the difference between a collision domain and a broadcast domain?",
        "A collision domain is where frames can collide. A broadcast domain is where broadcasts propagate. Switches separate collision domains; VLANs separate broadcast domains.",
        "switching",
      ],
      [
        "How is a route metric used?",
        "It chooses between routes to the same destination. Lower metrics are preferred by most routing protocols.",
        "routing",
      ],
    ];

    const deckResult = insertDeck.run(
      "Networking Foundations",
      "Original starter deck covering OSI, switching, routing, addressing, and troubleshooting.",
      timestamp,
    );
    const deckId = Number(deckResult.lastInsertRowid);
    for (const [front, back, tags] of cards) {
      insertCard.run(deckId, front, back, tags, timestamp);
    }

    const quizResult = insertQuiz.run(
      "Networking Basics Checkpoint",
      "A short original checkpoint quiz on core CCNA and network fundamentals.",
      timestamp,
    );
    const quizId = Number(quizResult.lastInsertRowid);
    const questions = [
      [
        "Which OSI layer performs routing between networks?",
        ["Physical", "Data link", "Network", "Transport"],
        2,
        "Routing is a Layer 3 (network layer) function.",
        "osi,routing",
      ],
      [
        "Which transport protocol is connection-oriented?",
        ["UDP", "TCP", "ICMP", "ARP"],
        1,
        "TCP establishes a connection and provides reliable, ordered delivery.",
        "tcp",
      ],
      [
        "Which of these is a private IPv4 range?",
        ["8.8.8.0/24", "172.16.0.0/12", "192.0.2.0/24", "203.0.113.0/24"],
        1,
        "172.16.0.0/12 is one of the RFC 1918 private ranges.",
        "ipv4,addressing",
      ],
      [
        "What does a switch use to forward frames within a VLAN?",
        ["MAC address table", "Routing table", "ARP cache", "DNS cache"],
        0,
        "A Layer 2 switch forwards frames based on destination MAC addresses.",
        "switching",
      ],
      [
        "Which STP outcome prevents a Layer 2 loop?",
        [
          "A port is placed in a blocking state",
          "All ports forward immediately",
          "The MAC table is cleared",
          "The VLAN is deleted",
        ],
        0,
        "STP blocks redundant ports to create a loop-free topology.",
        "stp,switching",
      ],
      [
        "Which protocol resolves an IPv4 address to a MAC address?",
        ["DNS", "DHCP", "ARP", "ICMP"],
        2,
        "ARP maps IPv4 addresses to MAC addresses on the local segment.",
        "arp",
      ],
      [
        "Which metric does OSPF use by default?",
        ["Bandwidth-based cost", "Hop count", "Delay", "Administrative distance"],
        0,
        "OSPF uses cost, which is derived from interface bandwidth by default.",
        "ospf,routing",
      ],
      [
        "Which device separates broadcast domains by default?",
        ["Hub", "Layer 2 switch", "Router", "Repeater"],
        2,
        "Routers do not forward broadcasts between interfaces.",
        "routing,switching",
      ],
      [
        "What is the default administrative distance of a static route?",
        ["0", "1", "90", "110"],
        1,
        "A static route has an administrative distance of 1 by default.",
        "routing",
      ],
      [
        "Which port does HTTPS use by default?",
        ["22", "53", "80", "443"],
        3,
        "HTTPS uses TCP port 443 by default.",
        "ports",
      ],
      [
        "What does NAT with PAT allow?",
        [
          "Multiple private hosts to share one public address",
          "Encryption of all traffic",
          "Automatic VLAN creation",
          "Layer 2 loop prevention",
        ],
        0,
        "PAT tracks flows so multiple private hosts can share a public address.",
        "nat,ipv4",
      ],
      [
        "Which command tests reachability using ICMP?",
        ["ping", "arp", "netstat", "nslookup"],
        0,
        "ping sends ICMP echo requests and waits for echo replies.",
        "troubleshooting",
      ],
    ];
    questions.forEach((question, index) => {
      insertQuestion.run(
        quizId,
        question[0],
        JSON.stringify(question[1]),
        question[2],
        question[3],
        question[4],
        index,
      );
    });

    const labs = [
      {
        title: "Static routing between two routers",
        topic: "Routing",
        difficulty: "beginner",
        description:
          "Build two routers, two LANs, and a point-to-point link. Configure interfaces and static routes so every LAN can reach every other LAN.",
        objectives: [
          "Address four interfaces from a documented plan",
          "Configure a static route in each direction",
          "Verify end-to-end reachability with ping and traceroute",
        ],
        steps: [
          "Place two routers and two switches in the topology.",
          "Assign the first usable address in each LAN to the router interface.",
          "Configure a /30 or /24 link between the routers.",
          "Add a static route on R1 for R2's LAN and the reverse on R2.",
          "Test with ping from a host in LAN A to a host in LAN B.",
          "Inspect the routing table and explain each route.",
        ],
      },
      {
        title: "VLANs and an 802.1Q trunk",
        topic: "Switching",
        difficulty: "beginner",
        description:
          "Create two VLANs on two switches, trunk the inter-switch link, and verify that hosts in the same VLAN communicate while different VLANs stay separated.",
        objectives: [
          "Create VLAN 10 and VLAN 20 on both switches",
          "Assign access ports to the correct VLAN",
          "Configure an 802.1Q trunk between the switches",
          "Verify same-VLAN reachability and cross-VLAN isolation",
        ],
        steps: [
          "Create the VLANs and name them.",
          "Place host-facing ports in access mode and assign VLANs.",
          "Configure the inter-switch ports as trunk links.",
          "Confirm the trunk allows both VLANs.",
          "Test ping within a VLAN and across VLANs.",
        ],
      },
      {
        title: "Single-area OSPF",
        topic: "Routing",
        difficulty: "intermediate",
        description:
          "Replace static routes with single-area OSPF and verify neighbor formation, route installation, and failover.",
        objectives: [
          "Enable OSPF on all transit and LAN interfaces",
          "Confirm the neighbor relationship reaches FULL state",
          "Verify OSPF routes appear in the routing table",
          "Break a link and observe reconvergence",
        ],
        steps: [
          "Configure a unique router ID on each router.",
          "Enable OSPF process 1 and advertise the correct networks.",
          "Check neighbors with the OSPF neighbor command.",
          "Inspect the routing table for OSPF routes.",
          "Shut one link and record how long reconvergence takes.",
        ],
      },
      {
        title: "DHCP and NAT at the edge",
        topic: "Services",
        difficulty: "intermediate",
        description:
          "Configure a router to provide DHCP to a LAN and translate that LAN behind a single public address.",
        objectives: [
          "Create a DHCP pool with a gateway, DNS server, and excluded addresses",
          "Configure PAT on the outside interface",
          "Confirm a host receives a lease",
          "Confirm translated traffic leaves the edge",
        ],
        steps: [
          "Choose a LAN subnet and reserve the router address.",
          "Create the DHCP pool and exclude static addresses.",
          "Configure inside and outside NAT interfaces.",
          "Add an overload translation rule for the LAN.",
          "Renew a host lease and inspect the translation table.",
        ],
      },
      {
        title: "Standard and extended ACLs",
        topic: "Security",
        difficulty: "intermediate",
        description:
          "Use a standard ACL to restrict management access and an extended ACL to filter application traffic between two LANs.",
        objectives: [
          "Permit management access only from the admin subnet",
          "Block one application flow while allowing another",
          "Verify rule order and implicit deny behavior",
        ],
        steps: [
          "Draw the required traffic flows before writing rules.",
          "Place the standard ACL close to the destination.",
          "Place the extended ACL close to the source.",
          "Apply each ACL to the correct interface and direction.",
          "Test permitted and denied flows and inspect hit counters.",
        ],
      },
      {
        title: "Troubleshoot a trunk and VLAN mismatch",
        topic: "Troubleshooting",
        difficulty: "advanced",
        description:
          "A working lab has been deliberately broken: one trunk is misconfigured and one access port is in the wrong VLAN. Find and fix both faults with evidence.",
        objectives: [
          "Use show commands to build a fault hypothesis",
          "Compare the allowed VLAN list on both trunk ends",
          "Identify the incorrectly assigned access port",
          "Document the root cause and the fix",
        ],
        steps: [
          "Record the expected topology and addressing plan.",
          "Check interface status, trunk mode, and allowed VLANs.",
          "Check the MAC address table and VLAN assignments.",
          "Test connectivity and compare with the expected result.",
          "Apply one change at a time and retest.",
          "Write a short root-cause note.",
        ],
      },
    ];
    for (const lab of labs) {
      insertLab.run(
        lab.title,
        lab.topic,
        lab.difficulty,
        lab.description,
        JSON.stringify(lab.objectives),
        JSON.stringify(lab.steps),
        timestamp,
      );
    }

    const documentText = `NETLINGU SUBNETTING QUICK REFERENCE

An IPv4 address is 32 bits, written as four octets.
A /n prefix means that the first n bits are the network portion.

Common prefixes:

/24  255.255.255.0     256 addresses   254 usable hosts
/25  255.255.255.128   128 addresses   126 usable hosts
/26  255.255.255.192    64 addresses    62 usable hosts
/27  255.255.255.224    32 addresses    30 usable hosts
/28  255.255.255.240    16 addresses    14 usable hosts
/29  255.255.255.248     8 addresses     6 usable hosts
/30  255.255.255.252     4 addresses     2 usable hosts

Usable hosts = 2^(32 - prefix) - 2 for traditional subnets.
Remember that the network address and the broadcast address
cannot be assigned to a host.

FINDING THE SUBNET

1. Write the mask in binary, or use the block size.
2. Block size = 256 - the interesting octet of the mask.
3. Subnets begin at multiples of the block size in that octet.
4. The first address is the network address.
5. The last address is the broadcast address.
6. Addresses in between are usable hosts.

Example: 192.168.10.0/26

Block size 64, so the subnets begin at .0, .64, .128, and .192.
For the .64 subnet:
  Network address:   192.168.10.64
  First usable host: 192.168.10.65
  Last usable host:  192.168.10.126
  Broadcast address: 192.168.10.127

PRACTICE

- How many usable hosts are in a /27?
- What is the broadcast address of 10.0.0.128/25?
- Which subnet contains 172.16.4.200/26?

This quick reference is original Netlingu study content.`;
    const pages = documentText.split(/\n\s*\nFINDING THE SUBNET/);
    const pageTexts =
      pages.length === 2
        ? [pages[0].trim(), `FINDING THE SUBNET${pages[1]}`]
        : [documentText];
    const fileName = "netlingu-subnetting-quick-reference.txt";
    const storedPath = path.join("library", fileName);
    fs.writeFileSync(path.join(libraryDir, fileName), documentText, "utf8");
    const docResult = insertDocument.run(
      "Netlingu Subnetting Quick Reference",
      fileName,
      storedPath,
      Buffer.byteLength(documentText, "utf8"),
      pageTexts.length,
      timestamp,
    );
    const documentId = Number(docResult.lastInsertRowid);
    pageTexts.forEach((text, index) => {
      insertPage.run(documentId, index + 1, text);
      insertFts.run(
        "Netlingu Subnetting Quick Reference",
        text,
        documentId,
        index + 1,
      );
    });

    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('seed_version', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run();

    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

// Additional original checkpoint banks added in seed version 2. Each quiz is a
// separate blueprint so learners can focus on CCNA theory or RouterOS practice.
const EXTRA_QUIZZES = [
  {
    title: "CCNA Routing & Switching Checkpoint",
    description:
      "Original 15-question checkpoint on subnetting, OSPF, switching, STP, and security fundamentals.",
    questions: [
      [
        "Which subnet mask corresponds to a /26 prefix?",
        ["255.255.255.0", "255.255.255.128", "255.255.255.192", "255.255.255.224"],
        2,
        "/26 borrows 2 bits from the last octet, giving 255.255.255.192.",
        "subnetting,ipv4",
      ],
      [
        "How many usable host addresses does a /27 subnet provide?",
        ["14", "30", "32", "62"],
        1,
        "A /27 has 32 addresses; subtracting the network and broadcast addresses leaves 30 usable hosts.",
        "subnetting,ipv4",
      ],
      [
        "A router receives a packet with no matching route and no default route. What does it do?",
        [
          "Floods it to every interface",
          "Drops it and may send an ICMP unreachable message",
          "Sends it to the DNS server",
          "Converts it to a broadcast",
        ],
        1,
        "Without a matching route or default route, the packet is dropped and the router may return ICMP destination unreachable.",
        "routing,troubleshooting",
      ],
      [
        "Which OSPF packet discovers and maintains neighbor relationships?",
        ["Hello", "LSU", "DBD", "LSR"],
        0,
        "OSPF Hello packets discover neighbors, negotiate timers, and maintain adjacencies.",
        "ospf,routing",
      ],
      [
        "Which OSPF neighbor state means the databases are fully synchronized?",
        ["Init", "2-Way", "Exchange", "Full"],
        3,
        "Full means the two routers have exchanged and synchronized their link-state databases.",
        "ospf,routing",
      ],
      [
        "Why are a DR and BDR elected on an OSPF broadcast segment?",
        [
          "To encrypt OSPF updates",
          "To reduce the number of adjacencies and LSA flooding",
          "To assign IP addresses",
          "To replace the default gateway",
        ],
        1,
        "All other routers form adjacencies with the DR/BDR instead of with every router, reducing overhead.",
        "ospf,routing",
      ],
      [
        "Which protocol uses TCP port 179?",
        ["OSPF", "EIGRP", "BGP", "RIP"],
        2,
        "BGP peers establish a TCP session on port 179.",
        "bgp,routing",
      ],
      [
        "A packet for 10.1.1.5 matches both 10.0.0.0/8 and 10.1.1.0/24. Which route is used?",
        [
          "10.0.0.0/8 because it is older",
          "10.1.1.0/24 because it is the longest prefix match",
          "Both, via load balancing",
          "Neither; the packet is dropped",
        ],
        1,
        "Routers prefer the longest prefix match, so the /24 wins.",
        "routing",
      ],
      [
        "In Cisco IOS, what does the route code S mean in show ip route?",
        ["Connected", "Static", "OSPF", "EIGRP"],
        1,
        "S marks a static route; C is connected and O is OSPF.",
        "routing,cisco",
      ],
      [
        "What is the default VLAN on a Cisco switch?",
        ["VLAN 0", "VLAN 1", "VLAN 10", "VLAN 100"],
        1,
        "VLAN 1 is the default VLAN; all ports start there before assignment.",
        "switching,vlan",
      ],
      [
        "Which command places an access port into VLAN 10?",
        [
          "switchport trunk allowed vlan 10",
          "switchport access vlan 10",
          "vlan 10 access",
          "switchport mode trunk 10",
        ],
        1,
        "switchport access vlan 10 assigns the interface to VLAN 10 in access mode.",
        "switching,vlan,cisco",
      ],
      [
        "What does DTP negotiate between Cisco switches?",
        ["Routing metrics", "Trunking", "VLAN pruning", "Spanning tree priority"],
        1,
        "Dynamic Trunking Protocol negotiates whether a link becomes a trunk.",
        "switching,cisco",
      ],
      [
        "Which STP state neither forwards frames nor learns MAC addresses, but still listens for BPDUs?",
        ["Blocking", "Listening", "Learning", "Forwarding"],
        0,
        "Blocking ports do not forward or learn; they listen for BPDUs to detect topology changes.",
        "stp,switching",
      ],
      [
        "What does PortFast do on a switch access port?",
        [
          "Disables spanning tree entirely",
          "Skips listening and learning so the port forwards immediately",
          "Creates a trunk automatically",
          "Assigns the port to VLAN 1",
        ],
        1,
        "PortFast is for edge devices; it avoids the normal STP waiting states on access ports.",
        "stp,switching,cisco",
      ],
      [
        "Which feature helps prevent a rogue DHCP server from handing out addresses?",
        ["DHCP snooping", "Port security", "Dynamic ARP Inspection", "BPDU Guard"],
        0,
        "DHCP snooping marks trusted ports and drops DHCP offers from untrusted ports.",
        "security,switching",
      ],
    ],
  },
  {
    title: "MTCNA RouterOS Essentials Checkpoint",
    description:
      "Original 15-question checkpoint on MikroTik RouterOS addressing, firewall, NAT, bridging, and tools.",
    questions: [
      [
        "Which RouterOS command displays configured IP addresses?",
        ["/ip address print", "/ip route print", "/interface print", "/system print"],
        0,
        "/ip address print lists addresses assigned to interfaces.",
        "routeros,mtcna,addressing",
      ],
      [
        "Which command adds a static route to 192.168.20.0/24 via 10.0.0.2?",
        [
          "/ip route add dst-address=192.168.20.0/24 gateway=10.0.0.2",
          "/ip address add 192.168.20.0/24 gateway=10.0.0.2",
          "/ip firewall add dst=192.168.20.0/24",
          "/routing static add 192.168.20.0/24 10.0.0.2",
        ],
        0,
        "Static routes live under /ip route and use dst-address plus gateway.",
        "routeros,mtcna,routing",
      ],
      [
        "Which menu configures source NAT in RouterOS?",
        ["/ip firewall filter", "/ip firewall nat", "/ip firewall mangle", "/ip service"],
        1,
        "NAT rules, including masquerade, are configured under /ip firewall nat.",
        "routeros,mtcna,nat",
      ],
      [
        "What does the masquerade action do?",
        [
          "Replaces the source address with the outgoing interface address",
          "Encrypts the packet payload",
          "Blocks all inbound traffic",
          "Assigns a DHCP lease",
        ],
        0,
        "Masquerade is source NAT that uses the address of the interface the packet leaves.",
        "routeros,mtcna,nat",
      ],
      [
        "Which firewall chain handles traffic destined for the router itself?",
        ["input", "forward", "output", "prerouting"],
        0,
        "Input handles traffic to the router; forward handles traffic passing through it.",
        "routeros,mtcna,firewall",
      ],
      [
        "Which TCP port does WinBox use by default?",
        ["22", "80", "8291", "8728"],
        2,
        "WinBox connects to RouterOS on TCP 8291 by default.",
        "routeros,mtcna,management",
      ],
      [
        "Which command creates a software bridge named bridge1?",
        [
          "/interface bridge add name=bridge1",
          "/bridge create bridge1",
          "/interface add bridge name=bridge1",
          "/ip bridge add bridge1",
        ],
        0,
        "Bridges are created with /interface bridge add name=bridge1.",
        "routeros,mtcna,bridging",
      ],
      [
        "Which RouterOS menu configures DHCP service?",
        ["/ip dhcp-client", "/ip dhcp-server", "/ip pool", "/ip address"],
        1,
        "/ip dhcp-server configures the DHCP server; the client is a separate menu.",
        "routeros,mtcna,dhcp",
      ],
      [
        "What does the rule /ip firewall filter add chain=forward action=drop do?",
        [
          "Drops traffic passing through the router",
          "Drops traffic addressed to the router",
          "Drops router-generated traffic",
          "Drops only broadcast traffic",
        ],
        0,
        "The forward chain filters traffic routed between interfaces.",
        "routeros,mtcna,firewall",
      ],
      [
        "Which RouterOS tool measures throughput between two devices?",
        ["Torch", "Bandwidth Test", "Ping", "Traceroute"],
        1,
        "Bandwidth Test measures TCP/UDP throughput between a client and a RouterOS server.",
        "routeros,mtcna,tools",
      ],
      [
        "Which command saves a binary RouterOS backup?",
        [
          "/system backup save",
          "/export file=backup",
          "/file save backup",
          "/system export backup",
        ],
        0,
        "/system backup save writes a binary backup that restores the whole configuration.",
        "routeros,mtcna,backup",
      ],
      [
        "Which command exports the RouterOS configuration as readable text?",
        ["/export file=config", "/system backup save", "/file print", "/log print"],
        0,
        "/export writes the configuration as CLI commands in a text file.",
        "routeros,mtcna,backup",
      ],
      [
        "What does RouterOS Safe Mode do?",
        [
          "Encrypts all management traffic",
          "Reverts uncommitted changes if the session is lost",
          "Disables the firewall temporarily",
          "Creates a scheduled backup",
        ],
        1,
        "Safe Mode keeps changes pending until confirmed; losing the session rolls them back.",
        "routeros,mtcna,management",
      ],
      [
        "Which Wi-Fi generation does 802.11ac correspond to?",
        ["Wi-Fi 4", "Wi-Fi 5", "Wi-Fi 6", "Wi-Fi 7"],
        1,
        "802.11ac is marketed as Wi-Fi 5; 802.11ax is Wi-Fi 6.",
        "wireless,mtcna",
      ],
      [
        "Which RouterOS feature limits bandwidth for a target address or subnet?",
        ["Simple queue", "Bridge filter", "Address list", "IP pool"],
        0,
        "Simple queues provide straightforward bandwidth shaping for a target.",
        "routeros,mtcna,qos",
      ],
    ],
  },
];

function seedAdditionalQuizzes(db) {
  const version = db
    .prepare("SELECT value FROM settings WHERE key = 'seed_version'")
    .get();
  if (version && Number(version.value) >= 2) return;

  const findQuiz = db.prepare(
    "SELECT id FROM quizzes WHERE title = ? AND source = 'seed'",
  );
  const insertQuiz = db.prepare(
    "INSERT INTO quizzes (owner_id, title, description, visibility, source, created_at) VALUES (NULL, ?, ?, 'public', 'seed', ?)",
  );
  const insertQuestion = db.prepare(
    "INSERT INTO quiz_questions (quiz_id, prompt, choices, correct_index, explanation, tags, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );

  db.exec("BEGIN");
  try {
    const timestamp = now();
    for (const quiz of EXTRA_QUIZZES) {
      if (findQuiz.get(quiz.title)) continue;
      const result = insertQuiz.run(quiz.title, quiz.description, timestamp);
      const quizId = Number(result.lastInsertRowid);
      quiz.questions.forEach((question, index) => {
        insertQuestion.run(
          quizId,
          question[0],
          JSON.stringify(question[1]),
          question[2],
          question[3],
          question[4],
          index,
        );
      });
    }
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('seed_version', '2') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function seedLabCurriculum(db) {
  const version = db
    .prepare("SELECT value FROM settings WHERE key = 'seed_version'")
    .get();
  if (version && Number(version.value) >= 3) return;

  const findLab = db.prepare(
    "SELECT id FROM labs WHERE title = ? AND source = 'seed'",
  );
  const updateLab = db.prepare(
    `UPDATE labs SET vendor = ?, estimated_minutes = ?, cli = ?, verification = ?
     WHERE id = ?`,
  );
  const insertLab = db.prepare(
    `INSERT INTO labs
     (title, topic, difficulty, description, objectives, steps,
      vendor, estimated_minutes, cli, verification, visibility, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', 'seed', ?)`,
  );

  db.exec("BEGIN");
  try {
    const timestamp = Date.now();
    for (const lab of LAB_CURRICULUM) {
      const vendor = ["cisco", "mikrotik", "both"].includes(lab.vendor)
        ? lab.vendor
        : "both";
      const minutes = Number.isInteger(lab.estimated_minutes)
        ? Math.max(5, Math.min(480, lab.estimated_minutes))
        : 30;
      const cli = JSON.stringify(lab.cli || {});
      const verification = JSON.stringify(lab.verification || {});
      const existing = findLab.get(lab.title);
      if (existing) {
        updateLab.run(vendor, minutes, cli, verification, existing.id);
        continue;
      }
      insertLab.run(
        lab.title,
        lab.topic,
        lab.difficulty,
        lab.description,
        JSON.stringify(lab.objectives || []),
        JSON.stringify(lab.steps || []),
        vendor,
        minutes,
        cli,
        verification,
        timestamp,
      );
    }
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('seed_version', '3') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function seedPublicContent(db, libraryDir) {
  const version = db
    .prepare("SELECT value FROM settings WHERE key = 'seed_version'")
    .get();
  const current = version ? Number(version.value) : 0;
  if (current < 1) seedInitialContent(db, libraryDir);
  if (current < 2) seedAdditionalQuizzes(db);
  if (current < 3) seedLabCurriculum(db);
  if (current < 4) seedPracticeExams(db);
  repairExamChoices(db);
}

// Quiz choice lists are stored as JSON text. Source quizzes already provide
// JSON, while the hand-written exam bank provides arrays; accepting either
// keeps a string from being serialised twice and handed to the UI as a string.
function normaliseChoices(value) {
  let current = value;
  for (let depth = 0; depth < 3 && typeof current === "string"; depth += 1) {
    try {
      current = JSON.parse(current);
    } catch {
      break;
    }
  }
  return JSON.stringify(Array.isArray(current) ? current : []);
}

function repairExamChoices(db) {
  const rows = db
    .prepare(
      `SELECT qq.id, qq.choices
       FROM quiz_questions qq
       JOIN quizzes q ON q.id = qq.quiz_id
       WHERE q.mode = 'exam'`,
    )
    .all();
  if (!rows.length) return;
  const update = db.prepare("UPDATE quiz_questions SET choices = ? WHERE id = ?");
  for (const row of rows) {
    const normalised = normaliseChoices(row.choices);
    if (normalised !== row.choices) update.run(normalised, row.id);
  }
}

const EXAM_PLANS = [
  {
    title: "CCNA 200-301 Practice Exam",
    description:
      "Thirty mixed questions across switching, routing, security, and operations. Thirty-five minutes, no explanations until you submit.",
    minutes: 35,
    sources: [
      "Networking Basics Checkpoint",
      "CCNA Routing & Switching Checkpoint",
    ],
    extra: require("./exam-content").ccna,
  },
  {
    title: "MTCNA Practice Exam",
    description:
      "Thirty RouterOS questions covering addressing, DHCP, firewall, NAT, queues, wireless, and tunnels. Thirty minutes.",
    minutes: 30,
    sources: ["MTCNA RouterOS Essentials Checkpoint"],
    extra: require("./exam-content").mtcna,
  },
];

function seedPracticeExams(db) {
  const findQuiz = db.prepare(
    "SELECT id FROM quizzes WHERE title = ? AND source = 'seed'",
  );
  const insertQuiz = db.prepare(
    `INSERT INTO quizzes
       (owner_id, title, description, visibility, mode, timed_minutes, source, created_at)
     VALUES (NULL, ?, ?, 'public', 'exam', ?, 'seed', ?)`,
  );
  const insertQuestion = db.prepare(
    `INSERT INTO quiz_questions
       (quiz_id, prompt, choices, correct_index, explanation, tags, order_index)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const selectSource = db.prepare(
    `SELECT qq.prompt, qq.choices, qq.correct_index, qq.explanation, qq.tags
     FROM quiz_questions qq
     JOIN quizzes q ON q.id = qq.quiz_id
     WHERE q.title = ? AND q.source = 'seed'
     ORDER BY qq.order_index, qq.id`,
  );

  db.exec("BEGIN");
  try {
    const timestamp = now();
    for (const plan of EXAM_PLANS) {
      if (findQuiz.get(plan.title)) continue;
      const questions = [];
      for (const title of plan.sources) {
        for (const row of selectSource.all(title)) {
          questions.push([
            row.prompt,
            row.choices,
            Number(row.correct_index),
            row.explanation,
            row.tags,
          ]);
        }
      }
      for (const row of plan.extra) questions.push(row);
      if (questions.length < 30) {
        console.warn(
          `Skipping exam "${plan.title}": only ${questions.length} questions available.`,
        );
        continue;
      }
      const result = insertQuiz.run(
        plan.title,
        plan.description,
        plan.minutes,
        timestamp,
      );
      const quizId = Number(result.lastInsertRowid);
      questions.forEach((question, index) => {
        insertQuestion.run(
          quizId,
          question[0],
          JSON.stringify(question[1]),
          question[2],
          question[3],
          question[4],
          index,
        );
      });
    }
    db.prepare(
      "INSERT INTO settings (key, value) VALUES ('seed_version', '4') ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    ).run();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

// SQLite cannot add columns with CREATE TABLE IF NOT EXISTS on an existing
// database, so upgrade tables in place before the seed migration runs.
function ensureQuizColumns(db) {
  const columns = new Set(
    db.prepare("PRAGMA table_info(quizzes)").all().map((row) => row.name),
  );
  const additions = [
    ["mode", "TEXT NOT NULL DEFAULT 'quiz'"],
    ["timed_minutes", "INTEGER NOT NULL DEFAULT 0"],
  ];
  for (const [name, definition] of additions) {
    if (!columns.has(name)) {
      db.exec(`ALTER TABLE quizzes ADD COLUMN ${name} ${definition}`);
    }
  }
}

// SQLite cannot add columns with CREATE TABLE IF NOT EXISTS on an existing
// database, so upgrade lab tables in place before the seed migration runs.
function ensureLabColumns(db) {
  const columns = new Set(
    db.prepare("PRAGMA table_info(labs)").all().map((row) => row.name),
  );
  const additions = [
    ["vendor", "TEXT NOT NULL DEFAULT 'both'"],
    ["estimated_minutes", "INTEGER NOT NULL DEFAULT 30"],
    ["cli", "TEXT NOT NULL DEFAULT '{}'"],
    ["verification", "TEXT NOT NULL DEFAULT '{}'"],
  ];
  for (const [name, definition] of additions) {
    if (!columns.has(name)) {
      db.exec(`ALTER TABLE labs ADD COLUMN ${name} ${definition}`);
    }
  }
}

function ensureUserColumns(db) {
  const columns = new Set(
    db.prepare("PRAGMA table_info(users)").all().map((row) => row.name),
  );
  if (!columns.has("password_hash")) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT");
  }
}

// Image challenges are ephemeral, so an older challenge table can be dropped
// safely when its shape changes. This keeps upgrades from needing a backfill.
function ensureCaptchaSchema(db) {
  const columns = db.prepare("PRAGMA table_info(captcha_challenges)").all();
  if (columns.length && !columns.some((row) => row.name === "image_data")) {
    db.exec("DROP TABLE captcha_challenges");
  }
}

function createDatabase(dataDir, options = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const libraryDir = path.join(dataDir, "library");
  fs.mkdirSync(libraryDir, { recursive: true });
  // The public site keeps content in process memory: every restart re-seeds
  // from the bundled curriculum, and there is no database file to manage.
  const databasePath = options.memory
    ? ":memory:"
    : path.join(dataDir, "netlingu.db");
  const db = new DatabaseSync(databasePath);
  ensureCaptchaSchema(db);
  db.exec(SCHEMA);
  ensureLabColumns(db);
  ensureUserColumns(db);
  ensureQuizColumns(db);
  if (options.seed !== false) {
    seedPublicContent(db, libraryDir);
  }
  db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now());
  db.prepare("DELETE FROM oauth_states WHERE created_at < ?").run(
    Date.now() - 15 * 60 * 1000,
  );
  db.prepare("DELETE FROM captcha_challenges WHERE expires_at < ?").run(
    Date.now(),
  );
  return db;
}

module.exports = { createDatabase, seedPublicContent };
