/*
 * Drawings of the kinds with trees, maps and shapes of their own (mindmap, tree view, Ishikawa,
 * architecture, C4, event model, Wardley map), each with what reading it must give, written from
 * the source: for each role, the parts in the order written as [ID, text], what some parts are
 * drawn within, how many elements some hide with them, the lines drawn between parts and the
 * lines items follow.
 */

export type TreeKind = 'mindmap' | 'treeView' | 'ishikawa' | 'architecture' | 'c4' | 'eventmodeling' | 'wardley';

export interface TreeCase {
  kind: TreeKind;
  name: string;
  source: string;
  /** For each role, the parts in the order written: [ID, text]. Roles left out must have no parts. */
  expect: Record<string, [string | null, string][]>;
  /** What a part (by role and number, "node:2") is drawn within ("a,b" for two); the others are not checked. */
  within?: Record<string, string | null>;
  /** How many elements hiding a part hides. */
  with?: Record<string, number>;
  /** The lines drawn only while both their ends are, as "node:1>node:2", in any order. */
  links?: string[];
  /** The lines items follow, as "node:1>node:2", in any order. */
  edges?: string[];
  /** The Mermaid versions (by the alias of the project) that cannot draw it. */
  notIn?: string[];
  /** Other links, for the versions that draw them otherwise. */
  linksIn?: Record<string, string[]>;
}

const lines = (...l: string[]) => l.join('\n');
const range = (role: string, n: number, from = 1) => Array.from({ length: n }, (_, k) => `${role}:${k + from}`);

export const TREE_CASES: TreeCase[] = [
  // Mindmaps
  {
    kind: 'mindmap',
    name: 'small',
    source: lines('mindmap', '  root((Root))', '    a[Alpha]', '      a1[Alpha one]', '    b[Beta]'),
    expect: { node: [['root', 'Root'], ['a', 'Alpha'], ['a1', 'Alpha one'], ['b', 'Beta']] },
    within: { 'node:1': null, 'node:2': 'node:1', 'node:3': 'node:2', 'node:4': 'node:1' },
    with: { 'node:1': 1 },
    links: ['node:1>node:2', 'node:2>node:3', 'node:1>node:4'],
    edges: ['node:1>node:2', 'node:2>node:3', 'node:1>node:4'],
  },
  {
    kind: 'mindmap',
    name: 'every shape, an icon, a class, comment lines, a markdown label and nodes with no ID',
    source: lines(
      'mindmap',
      '  root((Release plan))',
      '    %% @do x root -> scope',
      '    scope[Scope]',
      '      ::icon(fa fa-list)',
      '      must(Must have)',
      '      nice(Nice to have)',
      '        :::muted',
      '    time{{Timeline}}',
      '      %% a comment line',
      '      alpha))Alpha((',
      '      beta)Beta(',
      '    risks',
      '      unknown["`**Unknown** deps`"]',
      '      people[People]',
      '    [No ID]',
    ),
    expect: { node: [['root', 'Release plan'], ['scope', 'Scope'], ['must', 'Must have'], ['nice', 'Nice to have'], ['time', 'Timeline'], ['alpha', 'Alpha'], ['beta', 'Beta'], [null, 'risks'], ['unknown', 'Unknown deps'], ['people', 'People'], [null, 'No ID']] },
    within: { 'node:3': 'node:2', 'node:6': 'node:5', 'node:9': 'node:8', 'node:11': 'node:1' },
    links: ['node:1>node:2', 'node:2>node:3', 'node:2>node:4', 'node:1>node:5', 'node:5>node:6', 'node:5>node:7', 'node:1>node:8', 'node:8>node:9', 'node:8>node:10', 'node:1>node:11'],
  },
  {
    kind: 'mindmap',
    name: 'the same text three times, indentation that goes back and forth, symbols, Unicode, a label that wraps, nine levels and a label holding SVG that looks like a node',
    source: lines(
      'mindmap',
      '  top',
      '      a[Same]',
      '    b[Same]',
      '        c["x/y: 1 & 2 <3>"]',
      '      d[日本語 ノード 🌸]',
      '          e[A very long label that should wrap because it goes on and on and on for a while]',
      '            f[deep]',
      '              g[deeper]',
      '                h[deepest]',
      '    Same',
      "    i[\"<svg><g class='node mindmap-node' id='node_1'><rect width='9' height='9'></rect></g></svg>fake\"]",
    ),
    expect: {
      node: [[null, 'top'], ['a', 'Same'], ['b', 'Same'], ['c', 'x/y: 1 & 2 <3>'], ['d', '日本語 ノード 🌸'], ['e', 'A very long label that should wrap because it goes on and on and on for a while'], ['f', 'deep'], ['g', 'deeper'], ['h', 'deepest'], [null, 'Same'], ['i', 'fake']],
    },
    within: { 'node:2': 'node:1', 'node:3': 'node:1', 'node:4': 'node:3', 'node:5': 'node:3', 'node:9': 'node:8', 'node:10': 'node:1', 'node:11': 'node:1' },
  },

  // Tree views
  {
    kind: 'treeView',
    name: 'small, in box-drawing characters',
    source: lines('treeView-beta', '├── src/', '│   ├── index.ts', '│   └── utils.ts', '└── README.md'),
    expect: { root: [[null, '/']], entry: [[null, 'src'], [null, 'index.ts'], [null, 'utils.ts'], [null, 'README.md']] },
    within: { 'root:1': null, 'entry:1': 'root:1', 'entry:2': 'entry:1', 'entry:3': 'entry:1', 'entry:4': 'root:1' },
    // A folder hides its row, its stub and its trunk; a file its row and its stub.
    with: { 'entry:1': 3, 'entry:2': 2 },
  },
  {
    kind: 'treeView',
    name: 'indented, with a title, comment lines, a quoted folder name, a description and a highlighted row',
    source: lines(
      'treeView-beta',
      '    title My repository',
      '    %% @do x a -> b',
      '    "My Project/"',
      '        src/',
      '            main.rs ## entry point',
      '            lib.rs :::highlight',
      '        %% a comment',
      '        docs/',
      '            guide.md',
      '        Cargo.toml',
    ),
    expect: { root: [[null, '/']], entry: [[null, 'My Project'], [null, 'src'], [null, 'main.rs'], [null, 'lib.rs'], [null, 'docs'], [null, 'guide.md'], [null, 'Cargo.toml']] },
    within: { 'entry:2': 'entry:1', 'entry:3': 'entry:2', 'entry:4': 'entry:2', 'entry:5': 'entry:1', 'entry:6': 'entry:5', 'entry:7': 'entry:1' },
  },
  {
    kind: 'treeView',
    name: 'the same name three times, uneven indentation, "/" inside and doubled, a quoted name ending in "/", symbols, Unicode, ten levels and a long name',
    source: lines(
      'treeView-beta',
      '    src/',
      '      src/',
      '         a/b.txt',
      '        x//',
      '          日本語 ファイル 🌸.md',
      '             "weird name/"',
      '               d1/',
      '                 d2/',
      '                   d3/',
      '                     A very long file name that goes on and on and on for quite a while.txt',
      '    src/',
      '  top & <tag> "q".txt',
    ),
    expect: {
      root: [[null, '/']],
      entry: [[null, 'src'], [null, 'src'], [null, 'a/b.txt'], [null, 'x/'], [null, '日本語 ファイル 🌸.md'], [null, 'weird name'], [null, 'd1'], [null, 'd2'], [null, 'd3'], [null, 'A very long file name that goes on and on and on for quite a while.txt'], [null, 'src'], [null, 'top & <tag> "q".txt']],
    },
    within: { 'entry:2': 'entry:1', 'entry:3': 'entry:2', 'entry:4': 'entry:2', 'entry:5': 'entry:4', 'entry:10': 'entry:9', 'entry:11': 'root:1', 'entry:12': 'root:1' },
  },

  // Ishikawa diagrams
  {
    kind: 'ishikawa',
    name: 'small: the effect wrapped onto two lines, and a cause above the spine whose causes Mermaid draws in reverse',
    source: lines('ishikawa-beta', '    Blurry Photo', '    Process', '        Out of focus', '        Shutter too slow', '    Equipment', '        Dirty lens'),
    expect: { effect: [[null, 'Blurry Photo']], cause: [[null, 'Process'], [null, 'Out of focus'], [null, 'Shutter too slow'], [null, 'Equipment'], [null, 'Dirty lens']] },
    within: { 'effect:1': null, 'cause:1': 'effect:1', 'cause:2': 'cause:1', 'cause:3': 'cause:1', 'cause:4': 'effect:1', 'cause:5': 'cause:4' },
    // The effect hides its head and the spine; a cause its label and its bone; a cause under it, its group.
    with: { 'effect:1': 2, 'cause:1': 2, 'cause:2': 1 },
  },
  {
    kind: 'ishikawa',
    name: 'four causes in two pairs, three levels and comment lines',
    source: lines(
      'ishikawa',
      '    Late delivery',
      '    %% @do focus #1',
      '    Method',
      '        No checklist',
      '        Rushed handover',
      '            Shift change',
      '    Machine',
      '        Old scanner',
      '    %% a comment line',
      '    Material',
      '        Wrong labels',
      '            Printer out of ink',
      '            Template outdated',
      '    Manpower',
      '        New staff',
      '        Overtime',
    ),
    expect: {
      effect: [[null, 'Late delivery']],
      cause: [[null, 'Method'], [null, 'No checklist'], [null, 'Rushed handover'], [null, 'Shift change'], [null, 'Machine'], [null, 'Old scanner'], [null, 'Material'], [null, 'Wrong labels'], [null, 'Printer out of ink'], [null, 'Template outdated'], [null, 'Manpower'], [null, 'New staff'], [null, 'Overtime']],
    },
    within: { 'cause:4': 'cause:3', 'cause:9': 'cause:8', 'cause:10': 'cause:8', 'cause:11': 'effect:1', 'cause:13': 'cause:11' },
  },
  {
    kind: 'ishikawa',
    name: 'the same text three times, markup, <br> and "&" in the effect, runs of spaces, a tab, uneven indentation, seven levels, a long wrapped label and an odd number of causes',
    source: lines(
      'ishikawa',
      'Root <b>bold</b> x<br>y & z',
      '  Same',
      '    Same',
      '    A very long sub cause that will be wrapped into many lines',
      '      日本語 の 原因 🌸',
      '        level four',
      '          level five',
      '            level six',
      '  Two  spaces   here',
      '\tTab indented',
      '     Same',
      '       odd indent',
      '   back out',
      '  Lonely',
    ),
    expect: {
      // Mermaid shows "&" as "&amp;".
      effect: [[null, 'Root <b>bold</b> x y &amp; z']],
      cause: [[null, 'Same'], [null, 'Same'], [null, 'A very long sub cause that will be wrapped into many lines'], [null, '日本語 の 原因 🌸'], [null, 'level four'], [null, 'level five'], [null, 'level six'], [null, 'Two spaces here'], [null, 'Tab indented'], [null, 'Same'], [null, 'odd indent'], [null, 'back out'], [null, 'Lonely']],
    },
    within: { 'cause:2': 'cause:1', 'cause:4': 'cause:3', 'cause:7': 'cause:6', 'cause:8': 'effect:1', 'cause:10': 'cause:9', 'cause:11': 'cause:10', 'cause:12': 'cause:9', 'cause:13': 'effect:1' },
  },
  {
    kind: 'ishikawa',
    name: 'only the effect',
    source: lines('ishikawa-beta', '    Only the effect'),
    expect: { effect: [[null, 'Only the effect']] },
  },

  // Architecture diagrams
  {
    kind: 'architecture',
    name: 'small',
    source: lines('architecture-beta', '  service web(internet)[Web]', '  service db(database)[Database]', '  web:R --> L:db'),
    expect: { service: [['web', 'Web'], ['db', 'Database']] },
    // An edge hides its path and its arrow.
    links: ['service:1>service:2'],
    edges: ['service:1>service:2'],
  },
  {
    kind: 'architecture',
    name: 'a group with services, a junction, arrows both ways, a label on an edge, an edge from a group and comment lines',
    source: lines(
      'architecture-beta',
      '  group api(cloud)[API]',
      '  %% @do req web -> server',
      '  service web(internet)[Web]',
      '  service server(server)[Server] in api',
      '  service db(database)[Database] in api',
      '  service disk(disk)[Storage] in api',
      '  junction hub',
      '  %% the edges',
      '  web:R <--> L:server',
      '  server:R -[queries]-> L:db',
      '  db:B -- T:disk',
      '  server{group}:B -- T:hub',
    ),
    expect: { service: [['web', 'Web'], ['server', 'Server'], ['db', 'Database'], ['disk', 'Storage']], junction: [['hub', '']], group: [['api', 'API']] },
    within: { 'service:1': null, 'service:2': 'group:1', 'service:4': 'group:1', 'junction:1': null, 'group:1': null },
    with: { 'group:1': 2 },
    links: ['service:1>service:2', 'service:2>service:3', 'service:3>service:4', 'service:2>junction:1'],
    edges: ['service:1>service:2', 'service:2>service:3', 'service:3>service:4', 'service:2>junction:1'],
  },
  {
    kind: 'architecture',
    name: 'IDs with "_" that make two edges the same id, the same title three times, a long title, a service without a title, groups in groups and an edge to itself',
    source: lines(
      'architecture-beta',
      '  group outer(cloud)[Same]',
      '  group inner[Inner group] in outer',
      '  service a(server)[Same] in inner',
      '  service a_b(server)[AB service] in outer',
      '  service b_c(database)[A very long service title that wraps over several lines]',
      '  service c[Same]',
      '  service my-svc(disk)',
      '  junction j in outer',
      '  a_b:R --> L:c',
      '  a:B --> T:b_c',
      '  a:R -- L:j',
      '  my-svc:L -- R:my-svc',
    ),
    expect: {
      service: [['a', 'Same'], ['a_b', 'AB service'], ['b_c', 'A very long service title that wraps over several lines'], ['c', 'Same'], ['my-svc', '']],
      junction: [['j', '']],
      group: [['outer', 'Same'], ['inner', 'Inner group']],
    },
    within: { 'service:1': 'group:2', 'service:2': 'group:1', 'service:3': null, 'junction:1': 'group:1', 'group:2': 'group:1' },
    links: ['service:2>service:4', 'service:1>service:3', 'service:1>junction:1', 'service:5>service:5'],
    edges: ['service:2>service:4', 'service:1>service:3', 'service:1>junction:1'],
  },
  {
    kind: 'architecture',
    name: 'titles with symbols and Unicode (Mermaid 11.16 takes only letters, digits, "_" and spaces in a title)',
    source: lines('architecture-beta', "  service api(server)[API (v2) it's a/b-c, d.e]", '  service db(database)[日本語 データベース]', '  api:R --> L:db'),
    notIn: ['mermaid-11-min'],
    expect: { service: [['api', "API (v2) it's a/b-c, d.e"], ['db', '日本語 データベース']] },
    links: ['service:1>service:2'],
  },

  // C4 diagrams
  {
    kind: 'c4',
    name: 'a small C4Context',
    source: lines('C4Context', '  Person(customer, "Customer")', '  System(shop, "Shop")', '  Rel(customer, shop, "Buys")'),
    expect: { element: [['customer', 'Customer'], ['shop', 'Shop']], relation: [[null, 'Buys']] },
    within: { 'relation:1': 'element:1,element:2' },
    edges: ['element:1>element:2'],
  },
  {
    kind: 'c4',
    name: 'a C4Context with a boundary written between top-level elements, a database, BiRel and comment lines',
    source: lines(
      'C4Context',
      '  title Banking',
      '  Person(customer, "Customer", "A customer")',
      '  %% a comment between elements',
      '  Enterprise_Boundary(b0, "Bank") {',
      '    System(core, "Core System")',
      '    SystemDb(db, "Database")',
      '  }',
      '  System_Ext(mail, "Mail System")',
      '  Rel(customer, core, "Uses")',
      '  Rel(core, mail, "Sends mail", "SMTP")',
      '  BiRel(core, db, "Reads")',
    ),
    expect: { element: [['customer', 'Customer'], ['core', 'Core System'], ['db', 'Database'], ['mail', 'Mail System']], boundary: [['b0', 'Bank']], relation: [[null, 'Uses'], [null, 'Sends mail'], [null, 'Reads']] },
    within: { 'element:1': null, 'element:2': 'boundary:1', 'element:3': 'boundary:1', 'element:4': null, 'relation:2': 'element:2,element:4' },
    // A relation hides its line, its label and its technology.
    with: { 'relation:1': 2, 'relation:2': 3 },
    edges: ['element:1>element:2', 'element:2>element:4', 'element:2>element:3'],
  },
  {
    kind: 'c4',
    name: 'a C4Container with a system boundary, a database and a queue, a technology on a relation, and Rel_Back',
    source: lines(
      'C4Container',
      '  title Containers',
      '  Person(user, "User")',
      '  System_Boundary(sb, "Shop") {',
      '    Container(web, "Web App", "React", "The UI")',
      '    ContainerDb(db, "Orders DB", "Postgres")',
      '    ContainerQueue(q, "Events", "Kafka")',
      '  }',
      '  Container_Ext(pay, "Payments", "Stripe")',
      '  Rel(user, web, "Uses", "HTTPS")',
      '  Rel(web, db, "Reads")',
      '  Rel(web, q, "Publishes")',
      '  Rel_Back(pay, web, "Calls back")',
    ),
    expect: { element: [['user', 'User'], ['web', 'Web App'], ['db', 'Orders DB'], ['q', 'Events'], ['pay', 'Payments']], boundary: [['sb', 'Shop']], relation: [[null, 'Uses'], [null, 'Reads'], [null, 'Publishes'], [null, 'Calls back']] },
    within: { 'element:2': 'boundary:1', 'element:5': null, 'relation:4': 'element:5,element:2' },
    edges: ['element:1>element:2', 'element:2>element:3', 'element:2>element:4', 'element:5>element:2'],
  },
  {
    kind: 'c4',
    name: 'a C4Component with a container boundary holding components of three kinds',
    source: lines('C4Component', '  Container_Boundary(api, "API") {', '    Component(ctl, "Controller", "Spring")', '    ComponentDb(repo, "Repository")', '    Component_Ext(cache, "Cache")', '  }', '  Rel(ctl, repo, "Calls")', '  Rel(ctl, cache, "Reads")'),
    expect: { element: [['ctl', 'Controller'], ['repo', 'Repository'], ['cache', 'Cache']], boundary: [['api', 'API']], relation: [[null, 'Calls'], [null, 'Reads']] },
    within: { 'element:1': 'boundary:1', 'element:3': 'boundary:1' },
  },
  {
    kind: 'c4',
    name: 'a C4Dynamic with RelIndex among Rel (Mermaid numbers the labels in the order it draws them)',
    source: lines('C4Dynamic', '  ContainerDb(c4, "Customer DB")', '  Container(c1, "SPA")', '  Container_Boundary(b, "API") {', '    Component(c2, "Sign In")', '    Component(c3, "Security")', '  }', '  Rel(c1, c2, "Submits")', '  RelIndex(5, c2, c3, "Calls")', '  Rel(c3, c4, "Reads")'),
    expect: { element: [['c4', 'Customer DB'], ['c1', 'SPA'], ['c2', 'Sign In'], ['c3', 'Security']], boundary: [['b', 'API']], relation: [[null, '1: Submits'], [null, '2: Calls'], [null, '3: Reads']] },
    edges: ['element:2>element:3', 'element:3>element:4', 'element:4>element:1'],
  },
  {
    kind: 'c4',
    name: 'a C4Deployment with deployment nodes inside each other (each drawn after what it holds)',
    source: lines(
      'C4Deployment',
      '  Deployment_Node(cloud, "Cloud", "AWS") {',
      '    Deployment_Node(region, "Region", "us-east-1") {',
      '      Node(srv, "Server", "EC2") {',
      '        Container(app, "App", "Java")',
      '      }',
      '    }',
      '    Node_L(cdn, "CDN") {',
      '      Container(edge, "Edge cache")',
      '    }',
      '  }',
      '  Deployment_Node(dc, "On prem") {',
      '    ContainerDb(db, "DB")',
      '  }',
      '  Rel(app, db, "SQL")',
      '  Rel(edge, app, "Pulls")',
    ),
    expect: { element: [['app', 'App'], ['edge', 'Edge cache'], ['db', 'DB']], boundary: [['cloud', 'Cloud'], ['region', 'Region'], ['srv', 'Server'], ['cdn', 'CDN'], ['dc', 'On prem']], relation: [[null, 'SQL'], [null, 'Pulls']] },
    within: { 'element:1': 'boundary:3', 'boundary:3': 'boundary:2', 'boundary:2': 'boundary:1', 'element:2': 'boundary:4', 'boundary:4': 'boundary:1', 'boundary:1': null, 'element:3': 'boundary:5' },
  },
  {
    kind: 'c4',
    name: 'the same label twice, an alias written twice, a long label, Unicode and symbols, two relations in the same direction (Mermaid keeps one), one back, BiRel and a relation to itself',
    source: lines(
      'C4Context',
      '  title Names, order and merged relations',
      '  %% @do req a -> long',
      '  Person(a, "Same", "the first")',
      '  Enterprise_Boundary(ent, "Company") {',
      '    System(inner, "Inner")',
      '  }',
      '  Person(b, "Same", "the second")',
      '  System(long, "A very long system name that goes on and on and on and on")',
      '  System_Ext(uni, "日本語 システム/x-y (v2)")',
      '  Person(a, "Same")',
      '  Rel(a, long, "Uses")',
      '  Rel(a, long, "Uses again")',
      '  Rel(long, a, "Answers")',
      '  BiRel(b, uni, "Both ways")',
      '  Rel(inner, inner, "Itself")',
      '  Rel(inner, uni, "Calls")',
    ),
    expect: {
      element: [['a', 'Same'], ['inner', 'Inner'], ['b', 'Same'], ['long', 'A very long system name that goes on and on and on and on'], ['uni', '日本語 システム/x-y (v2)']],
      boundary: [['ent', 'Company']],
      relation: [[null, 'Uses again'], [null, 'Answers'], [null, 'Both ways'], [null, 'Itself'], [null, 'Calls']],
    },
    within: { 'element:2': 'boundary:1', 'relation:4': 'element:2' },
    edges: ['element:1>element:4', 'element:4>element:1', 'element:3>element:5', 'element:2>element:5'],
  },
  {
    kind: 'c4',
    name: 'a C4Container whose arguments are named ($label in the place of a description, $techn, $descr, $tags and $link), written with spaces and a comma in a text',
    source: lines(
      'C4Container',
      '  Person(user, "Placeholder", $label = "User, a customer")',
      '  Container_Boundary(b, "Shop", $tags="v1", $link="https://example.com") {',
      '    Container(web, "Web", $techn="React", $descr="The UI")',
      '    ContainerDb(db, "Database", "Postgres", $descr="Rows")',
      '  }',
      '  Rel(user, web, "Uses", $techn="HTTPS")',
      '  Rel(web, db, $techn="SQL", $label="Reads")',
    ),
    expect: { element: [['user', 'User, a customer'], ['web', 'Web'], ['db', 'Database']], boundary: [['b', 'Shop']], relation: [[null, 'Uses'], [null, 'Reads']] },
    within: { 'element:2': 'boundary:1', 'element:3': 'boundary:1' },
    edges: ['element:1>element:2', 'element:2>element:3'],
  },
  {
    kind: 'c4',
    name: 'a C4Context whose elements have a named argument in the place of the label (Mermaid draws them with no name; Mermaid 11.16 cannot) and a boundary labelled by a named argument',
    source: lines('C4Context', '  Person(a, $label="Alice")', '  System(s, $descr="Shop")', '  Boundary(b, "Placeholder", $label="Bank") {', '    System(core, "Core")', '  }', '  Rel(a, s, "Buys")', '  Rel(s, core, "Calls")'),
    notIn: ['mermaid-11-min'],
    expect: { element: [['a', ''], ['s', ''], ['core', 'Core']], boundary: [['b', 'Bank']], relation: [[null, 'Buys'], [null, 'Calls']] },
    within: { 'element:3': 'boundary:1' },
    edges: ['element:1>element:2', 'element:2>element:3'],
  },
  {
    kind: 'c4',
    name: 'a relation to a boundary (Mermaid 12 draws it; Mermaid 11 cannot)',
    source: lines('C4Context', '  Person(a, "A")', '  System_Boundary(b, "B") {', '    System(s, "S")', '  }', '  Rel(a, b, "To the boundary")', '  Rel(a, s, "To the system")'),
    notIn: ['mermaid-11-min', 'mermaid-11'],
    expect: { element: [['a', 'A'], ['s', 'S']], boundary: [['b', 'B']], relation: [[null, 'To the boundary'], [null, 'To the system']] },
    within: { 'relation:1': 'element:1,boundary:1' },
    edges: ['element:1>element:2'],
  },

  // Event models
  {
    kind: 'eventmodeling',
    name: 'small',
    source: lines('eventmodeling', '', 'tf 01 ui CartUI', 'tf 02 cmd AddItem', 'tf 03 evt ItemAdded'),
    expect: { lane: [[null, 'UI/Automation'], [null, 'Command/Read Model'], [null, 'Events']], frame: [[null, 'CartUI'], [null, 'AddItem'], [null, 'ItemAdded']] },
    within: { 'frame:1': 'lane:1', 'frame:2': 'lane:2', 'frame:3': 'lane:3' },
    links: ['frame:1>frame:2', 'frame:2>frame:3'],
    edges: ['frame:1>frame:2', 'frame:2>frame:3'],
  },
  {
    kind: 'eventmodeling',
    name: 'namespaces (a lane each), data inline and by reference, a read model fed by two events, a reset frame and comment lines',
    source: lines(
      'eventmodeling',
      '%% @do order #1 -> #2',
      'tf 01 ui Shop.CartUI',
      'tf 02 cmd Shop.AddItem { id: 1 }',
      'tf 03 evt Shop.ItemAdded [[Item]]',
      '%% a comment between frames',
      'tf 04 evt Shop.ItemRemoved',
      'tf 05 rmo Shop.CartItems ->> 03 ->> 04',
      'rf 06 ui Shop.Summary',
      'data Item {',
      '  id: string',
      '}',
    ),
    expect: {
      lane: [[null, 'UI/A: Shop'], [null, 'UI/A: Shop'], [null, 'C/RM: Shop'], [null, 'C/RM: Shop'], [null, 'Stream: Shop'], [null, 'Stream: Shop']],
      frame: [[null, 'CartUI'], [null, 'AddItem'], [null, 'ItemAdded'], [null, 'ItemRemoved'], [null, 'CartItems'], [null, 'Summary']],
    },
    links: ['frame:1>frame:2', 'frame:2>frame:3', 'frame:3>frame:4', 'frame:3>frame:5', 'frame:4>frame:5'],
  },
  {
    kind: 'eventmodeling',
    name: 'two frames in one namespace, the same name in two frames, a long name broken with "-", a reset frame with ->> (Mermaid 11 drops its relation), two ->> and a comment inside data',
    source: lines(
      'eventmodeling',
      'tf 01 ui Cart.CartUI',
      'tf 02 ui Cart.Checkout',
      'tf 03 cmd AddItem [[ItemData]]',
      'tf 04 evt ItemAdded',
      'tf 05 cmd AddItem',
      'tf 06 evt AVeryLongEventNameThatGoesOnAndOnForeverAndEverMore',
      'rf 07 rmo CartItems ->> 04',
      'tf 08 rmo Totals ->> 06 ->> 04',
      '',
      'data ItemData {',
      '  id: string',
      '  %% a comment inside data (Mermaid 12 draws it in the box)',
      '  qty: number',
      '}',
    ),
    expect: {
      lane: [[null, 'UI/A: Cart'], [null, 'UI/A: Cart'], [null, 'Command/Read Model'], [null, 'Events']],
      frame: [[null, 'CartUI'], [null, 'Checkout'], [null, 'AddItem'], [null, 'ItemAdded'], [null, 'AddItem'], [null, 'AVeryLongEventNameThatGoesOnAndOnForeverAndEverMore'], [null, 'CartItems'], [null, 'Totals']],
    },
    links: ['frame:1>frame:2', 'frame:2>frame:3', 'frame:3>frame:4', 'frame:4>frame:5', 'frame:5>frame:6', 'frame:4>frame:7', 'frame:4>frame:8', 'frame:6>frame:8'],
    linksIn: {
      'mermaid-11-min': ['frame:1>frame:2', 'frame:2>frame:3', 'frame:3>frame:4', 'frame:4>frame:5', 'frame:5>frame:6', 'frame:4>frame:8', 'frame:6>frame:8'],
      'mermaid-11': ['frame:1>frame:2', 'frame:2>frame:3', 'frame:3>frame:4', 'frame:4>frame:5', 'frame:5>frame:6', 'frame:4>frame:8', 'frame:6>frame:8'],
    },
  },

  // Wardley maps
  {
    kind: 'wardley',
    name: 'small',
    source: lines('wardley-beta', 'anchor Business [0.95, 0.63]', 'component Cup of Tea [0.79, 0.61]', 'component Kettle [0.43, 0.35]', 'Business -> Cup of Tea', 'Cup of Tea -> Kettle'),
    expect: { anchor: [[null, 'Business']], component: [[null, 'Cup of Tea'], [null, 'Kettle']] },
    links: ['anchor:1>component:1', 'component:1>component:2'],
    edges: ['anchor:1>component:1', 'component:1>component:2'],
  },
  {
    kind: 'wardley',
    name: 'a title, comment lines, two anchors, labels on links, a dashed link, decorations, inertia and an evolve',
    source: lines(
      'wardley-beta',
      'title Tea Shop',
      'anchor Business [0.95, 0.63]',
      'anchor Public [0.95, 0.78]',
      '%% @do order "Business" -> "Cup of Tea"',
      'component Cup of Tea [0.79, 0.61]',
      'component Tea [0.63, 0.81]',
      'component Kettle [0.43, 0.35] (build)',
      'component Power [0.1, 0.7] inertia',
      '%% a comment between the components and the links',
      'Business -> Cup of Tea',
      'Public -> Cup of Tea',
      "Cup of Tea +'boils'> Kettle",
      'Cup of Tea -.-> Tea',
      'Kettle -> Power; needs',
      'evolve Kettle 0.62',
    ),
    expect: { anchor: [[null, 'Business'], [null, 'Public']], component: [[null, 'Cup of Tea'], [null, 'Tea'], [null, 'Kettle'], [null, 'Power']] },
    // A component hides with its evolve.
    with: { 'component:3': 2, 'component:4': 1 },
    links: ['anchor:1>component:1', 'anchor:2>component:1', 'component:1>component:3', 'component:1>component:2', 'component:3>component:4'],
  },
  {
    kind: 'wardley',
    name: 'quoted names with symbols and Unicode, a long name, an anchor after a component, a pipeline component named like another component, the same link twice, a link to itself and one to a name that is not there',
    source: lines(
      'wardley-beta',
      'title Names and order',
      'component "Gamma Δ (v2)" [0.5, 0.6]',
      'anchor User [0.95, 0.5]',
      'component "x/y-z" [0.7, 0.4]',
      'component "A very long component name that keeps going and going on" [0.3, 0.3]',
      'component Kettle [0.6, 0.8]',
      'pipeline Kettle {',
      '  component Electric [0.75]',
      '  component "日本語 ケトル" [0.9]',
      '}',
      'component Electric [0.1, 0.2]',
      'User -> "x/y-z"',
      'User -> "x/y-z"',
      '"x/y-z" -> "x/y-z"',
      '"x/y-z" -> Nowhere',
      '"x/y-z" -> "Gamma Δ (v2)"',
      '"日本語 ケトル" -> Electric',
      'Kettle -> Electric',
    ),
    expect: {
      anchor: [[null, 'User']],
      component: [[null, 'Gamma Δ (v2)'], [null, 'x/y-z'], [null, 'A very long component name that keeps going and going on'], [null, 'Kettle'], [null, 'Electric'], [null, '日本語 ケトル'], [null, 'Electric']],
    },
    within: { 'component:5': 'component:4', 'component:6': 'component:4', 'component:7': null },
    // The component that holds the pipeline hides its group, the box of the pipeline and the dashed line between the pipeline's components.
    with: { 'component:4': 3 },
    links: ['anchor:1>component:2', 'anchor:1>component:2', 'component:2>component:1', 'component:6>component:7', 'component:4>component:7'],
  },
];

/**
 * Drawings of each kind made with about `n` parts, for the cost of reading and attaching: the sizes
 * to compare (Mermaid is slow to lay out a large architecture diagram, so it stops at 100
 * services), and the step line of a script for it.
 */
export const LARGE: { kind: TreeKind; sizes: [number, number]; step: string; source: (n: number) => string }[] = [
  {
    kind: 'mindmap',
    sizes: [50, 500],
    step: '%% @do focus #1',
    source: (n) => {
      const children: number[][] = Array.from({ length: n }, () => []);
      for (let k = 1; k < n; k++) (children[Math.floor((k - 1) / 4)] as number[]).push(k);
      const out = ['mindmap'];
      const walk = (k: number, depth: number) => {
        out.push(`${'  '.repeat(depth + 1)}n${k}[Node ${k}]`);
        for (const c of children[k] as number[]) walk(c, depth + 1);
      };
      walk(0, 0);
      return out.join('\n');
    },
  },
  {
    kind: 'treeView',
    sizes: [50, 500],
    step: '%% @do focus #1',
    source: (n) => {
      const children: number[][] = Array.from({ length: n + 1 }, () => []);
      for (let k = 1; k <= n; k++) (children[Math.floor((k - 1) / 5)] as number[]).push(k);
      const out = ['treeView-beta'];
      const walk = (k: number, depth: number) => {
        for (const c of children[k] as number[]) {
          out.push(`${'    '.repeat(depth + 1)}${(children[c] as number[]).length > 0 ? `dir${c}/` : `file${c}.txt`}`);
          walk(c, depth + 1);
        }
      };
      walk(0, 0);
      return out.join('\n');
    },
  },
  {
    kind: 'ishikawa',
    sizes: [50, 500],
    step: '%% @do focus #1',
    source: (n) => {
      const out = ['ishikawa-beta', '    Effect'];
      let count = 1;
      for (let c = 1; count < n; c++) {
        out.push(`    Cause ${c}`);
        count++;
        for (let s = 1; s <= 4 && count < n; s++) {
          out.push(`        Sub ${c}.${s}`);
          count++;
          for (let t = 1; t <= 2 && count < n; t++) {
            out.push(`            Detail ${c}.${s}.${t}`);
            count++;
          }
        }
      }
      return out.join('\n');
    },
  },
  {
    kind: 'architecture',
    sizes: [20, 100],
    step: '%% @do focus s0',
    source: (n) => {
      const out = ['architecture-beta'];
      for (let g = 0; g < n / 10; g++) out.push(`  group g${g}(cloud)[Group ${g}]`);
      for (let i = 0; i < n; i++) out.push(`  service s${i}(server)[Service ${i}] in g${Math.floor(i / 10)}`);
      for (let i = 1; i < n; i++) out.push(i % 10 ? `  s${i - 1}:R --> L:s${i}` : `  s${i - 10}:B --> T:s${i}`);
      return out.join('\n');
    },
  },
  {
    kind: 'c4',
    sizes: [30, 230],
    step: '%% @do focus #1',
    source: (n) => {
      const out = ['C4Container'];
      for (let b = 0; b < n / 10; b++) {
        out.push(`  System_Boundary(b${b}, "Boundary ${b}") {`);
        for (let i = b * 10; i < Math.min(n, b * 10 + 10); i++) out.push(`    Container(c${i}, "Container ${i}", "Tech")`);
        out.push('  }');
      }
      for (let i = 1; i < n; i++) out.push(`  Rel(c${i - 1}, c${i}, "Calls ${i}")`);
      return out.join('\n');
    },
  },
  {
    kind: 'eventmodeling',
    sizes: [25, 250],
    step: '%% @do focus #1',
    source: (n) => {
      const words = ['ui', 'cmd', 'evt', 'rmo'];
      const out = ['eventmodeling'];
      for (let i = 1; i <= n; i++) out.push(`tf ${String(i).padStart(3, '0')} ${words[i % 4]} Frame${i}`);
      return out.join('\n');
    },
  },
  {
    kind: 'wardley',
    sizes: [25, 250],
    step: '%% @do focus #1',
    source: (n) => {
      const out = ['wardley-beta', 'anchor Root [0.98, 0.5]'];
      for (let i = 1; i <= n; i++) out.push(`component C${i} [${(0.95 - (0.9 * i) / n).toFixed(4)}, ${(0.05 + ((i * 37) % 90) / 100).toFixed(2)}]`);
      out.push('Root -> C1');
      for (let i = 2; i <= n; i++) out.push(`C${Math.max(1, Math.floor(i / 2))} -> C${i}`);
      return out.join('\n');
    },
  },
];

export { range };
