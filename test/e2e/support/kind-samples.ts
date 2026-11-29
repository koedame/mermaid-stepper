/*
 * Drawings of the kinds read part by part (sequence, journey, timeline, gantt, gitGraph, kanban),
 * each with what reading it must give, written from the source: for each role, the parts in the
 * order written as [ID, text] (`null` for no ID, ANY for a text that changes at each drawing),
 * what some parts are drawn within, how many elements some hide with them, and the arrows of a
 * git graph.
 */

export const ANY = '<any>';

export interface KindCase {
  kind: 'sequenceDiagram' | 'journey' | 'timeline' | 'gantt' | 'gitGraph' | 'kanban';
  name: string;
  source: string;
  /** For each role, the parts in the order written: [ID, text]. Roles left out must have no parts. */
  expect: Record<string, [string | null, string][]>;
  /** What a part (by role and number, "task:2") is drawn within; the others are not checked. */
  within?: Record<string, string | null>;
  /** How many elements hiding a part hides. */
  with?: Record<string, number>;
  /** The arrows of a git graph, as "commit:1>commit:2", in any order. */
  links?: string[];
  /** The drawing does not keep the order the parts are written in, and the reading says so. */
  doubt?: boolean;
  /** Roles whose order written the drawing does not keep: compared without their order. */
  unsure?: string[];
}

const lines = (...l: string[]) => l.join('\n');

export const KIND_CASES: KindCase[] = [
  {
    kind: 'sequenceDiagram',
    name: 'two messages',
    source: lines('sequenceDiagram', '  A->>B: hi', '  B-->>A: ok'),
    expect: { participant: [['A', 'A'], ['B', 'B']], message: [[null, 'hi'], [null, 'ok']] },
    with: { 'participant:1': 3, 'message:1': 2 },
  },
  {
    kind: 'sequenceDiagram',
    name: 'aliases, an activation, a loop and a note',
    source: lines('sequenceDiagram', '  participant C as Client', '  participant S as Server', '  participant D as Database', '  C->>S: request', '  activate S', '  S->>D: query', '  loop retry', '    D-->>S: rows', '  end', '  S-->>C: response', '  deactivate S', '  Note over C,S: done'),
    expect: { participant: [['C', 'Client'], ['S', 'Server'], ['D', 'Database']], message: [[null, 'request'], [null, 'query'], [null, 'rows'], [null, 'response']], note: [[null, 'done']] },
  },
  {
    kind: 'sequenceDiagram',
    name: 'a box, figures, a self message, nested activations, critical, a rect block, two lines, create and destroy, autonumber, repeated texts',
    source: lines('sequenceDiagram', '  autonumber', '  box Aqua Front', '    actor U as User 😀', '    participant W as "Web <App>"', '  end', '  participant DB as Database', '  U->>W: login', '  activate W', '  W->>W: self check', '  W->>+DB: query', '  DB-->>-W: rows', '  W->>DB: query', '  critical lock', '    W-)DB: async', '  option timeout', '    W-xDB: abort', '  end', '  rect rgb(200,220,255)', '    W--)U: done<br/>two lines', '  end', '  Note right of DB: note text', '  deactivate W', '  create participant L as Logger', '  W->>L: hello', '  destroy L', '  W-xL: bye'),
    expect: { participant: [['U', 'User 😀'], ['W', '"Web <App>"'], ['DB', 'Database'], ['L', 'Logger']], message: [[null, 'login'], [null, 'self check'], [null, 'query'], [null, 'rows'], [null, 'query'], [null, 'async'], [null, 'abort'], [null, 'done two lines'], [null, 'hello'], [null, 'bye']], note: [[null, 'note text']] },
    within: { 'participant:3': null, 'participant:4': null },
    with: { 'message:1': 4, 'message:8': 5, 'participant:1': 3, 'participant:4': 3 },
  },
  {
    kind: 'sequenceDiagram',
    name: 'nested frames with else and and, the same text both ways, two notes',
    source: lines('sequenceDiagram', '  participant A', '  participant B', '  loop outer', '    alt yes', '      A->>B: same', '    else no', '      B->>A: same', '    end', '    opt maybe', '      A->>B: same', '    end', '  end', '  par one', '    A->>B: x', '  and two', '    B->>A: y', '  end', '  break stop', '    A->>B: z', '  end', '  Note over A,B: across', '  Note left of A: left'),
    expect: { participant: [['A', 'A'], ['B', 'B']], message: [[null, 'same'], [null, 'same'], [null, 'same'], [null, 'x'], [null, 'y'], [null, 'z']], note: [[null, 'across'], [null, 'left']] },
  },
  {
    kind: 'sequenceDiagram',
    name: 'every participant type, with their bottom boxes',
    source: lines('sequenceDiagram', '  participant A', '  actor B', '  participant C@{ "type": "database" }', '  participant D@{ "type": "queue" }', '  participant E@{ "type": "boundary" }', '  participant F@{ "type": "control" }', '  participant G@{ "type": "entity" }', '  participant H@{ "type": "collections" }', '  A->>B: x', '  B->>C: x', '  C->>D: y', '  D->>E: z', '  E->>F: z', '  F->>G: q', '  G->>H: q'),
    expect: { participant: [['A', 'A'], ['B', 'B'], ['C', 'C'], ['D', 'D'], ['E', 'E'], ['F', 'F'], ['G', 'G'], ['H', 'H']], message: [[null, 'x'], [null, 'x'], [null, 'y'], [null, 'z'], [null, 'z'], [null, 'q'], [null, 'q']] },
    with: { 'participant:1': 3, 'participant:2': 3, 'participant:3': 3, 'participant:4': 3, 'participant:5': 3, 'participant:6': 3, 'participant:7': 3, 'participant:8': 3 },
  },
  {
    kind: 'journey',
    name: 'one task',
    source: lines('journey', '  section S', '    Do it: 5: Me'),
    expect: { section: [[null, 'S']], task: [[null, 'Do it']] },
    within: { 'task:1': 'section:1' },
  },
  {
    kind: 'journey',
    name: 'two sections, several actors',
    source: lines('journey', '  title A day', '  section Morning', '    Make tea: 5: Me', '    Commute: 2: Me, Cat', '  section Work', '    Write code: 3: Me'),
    expect: { section: [[null, 'Morning'], [null, 'Work']], task: [[null, 'Make tea'], [null, 'Commute'], [null, 'Write code']] },
    within: { 'task:1': 'section:1', 'task:2': 'section:1', 'task:3': 'section:2' },
  },
  {
    kind: 'journey',
    name: 'a section written twice apart, a repeated task, signs, a long name',
    source: lines('journey', '  title Day', '  section Morning <&>', '    Make tea: 5: Me, Cat', '    Make tea: 3: Me', '  section Work', '    Write code: 1: Me', '  section Morning <&>', '    A very long task name that keeps going and going: 4: Cat'),
    expect: { section: [[null, 'Morning <&>'], [null, 'Work'], [null, 'Morning <&>']], task: [[null, 'Make tea'], [null, 'Make tea'], [null, 'Write code'], [null, 'A very long task name that keeps going and going']] },
    within: { 'task:1': 'section:1', 'task:2': 'section:1', 'task:3': 'section:2', 'task:4': 'section:3' },
  },
  {
    kind: 'journey',
    name: 'a task before any section',
    source: lines('journey', '  title T', '  Task A: 3: Me', '  section S', '    Task B: 4: Me'),
    expect: { section: [[null, 'S']], task: [[null, 'Task A'], [null, 'Task B']] },
    within: { 'task:1': null, 'task:2': 'section:1' },
  },
  {
    kind: 'timeline',
    name: 'one time point',
    source: lines('timeline', '  2020 : a'),
    expect: { 'time point': [[null, '2020']], event: [[null, 'a']] },
    within: { 'event:1': 'time point:1' },
  },
  {
    kind: 'timeline',
    name: 'sections, a time point with two events',
    source: lines('timeline', '  title History', '  section Early', '    2021 : Founded : First hire', '    2022 : Seed round', '  section Later', '    2023 : Launch'),
    expect: { section: [[null, 'Early'], [null, 'Later']], 'time point': [[null, '2021'], [null, '2022'], [null, '2023']], event: [[null, 'Founded'], [null, 'First hire'], [null, 'Seed round'], [null, 'Launch']] },
    within: { 'time point:1': 'section:1', 'time point:2': 'section:1', 'time point:3': 'section:2', 'event:1': 'time point:1', 'event:2': 'time point:1', 'event:3': 'time point:2', 'event:4': 'time point:3' },
    with: { 'time point:1': 2, 'event:1': 1 },
  },
  {
    kind: 'timeline',
    name: 'time points before the first section, repeated texts, signs, a wrapped event',
    source: lines('timeline', '  title History', '  2021 : Founded : First hire', '  2022 : Seed round', '  section Later', '    2023 : Launch', '    2023 : Launch : Launch', '  section Much later & <x>', '    2030 : A very long event name that has to be wrapped over more than one line'),
    expect: { section: [[null, 'Later'], [null, 'Much later & <x>']], 'time point': [[null, '2023'], [null, '2023'], [null, '2030']], event: [[null, 'Launch'], [null, 'Launch'], [null, 'Launch'], [null, 'A very long event name that has to be wrapped over more than one line']] },
    within: { 'time point:3': 'section:2', 'event:3': 'time point:2', 'event:4': 'time point:3' },
  },
  {
    kind: 'timeline',
    name: 'no sections, a time point with no event',
    source: lines('timeline', '  2020 : a', '  2021 : b : c', '  2022'),
    expect: { 'time point': [[null, '2020'], [null, '2021'], [null, '2022']], event: [[null, 'a'], [null, 'b'], [null, 'c']] },
    within: { 'time point:1': null, 'event:1': 'time point:1', 'event:2': 'time point:2', 'event:3': 'time point:2' },
    with: { 'time point:3': 2 },
  },
  {
    kind: 'gantt',
    name: 'one task, no section',
    source: lines('gantt', '  dateFormat YYYY-MM-DD', '  Only :a, 2024-01-01, 1d'),
    expect: { task: [['a', 'Only']] },
    within: { 'task:1': null },
  },
  {
    kind: 'gantt',
    name: 'two sections, tasks after each other',
    source: lines('gantt', '  dateFormat YYYY-MM-DD', '  section Build', '    Design :t1, 2024-01-01, 3d', '    Code :t2, after t1, 4d', '  section Ship', '    Release :t3, after t2, 1d'),
    expect: { section: [[null, 'Build'], [null, 'Ship']], task: [['t1', 'Design'], ['t2', 'Code'], ['t3', 'Release']] },
    within: { 'task:1': 'section:1', 'task:2': 'section:1', 'task:3': 'section:2' },
  },
  {
    kind: 'gantt',
    name: 'written out of time order, tasks with no ID, a milestone, done and crit, a repeated text, five sections',
    source: lines('gantt', '  title Plan', '  dateFormat YYYY-MM-DD', '  section Build', '    Design :a1, 2024-01-03, 2d', '    Code :done, a2, 2024-01-01, 1d', '    Review :crit, after a2, 1d', '    Ship it :milestone, m1, 2024-01-06, 0d', '  section Build 2', '    Design :active, d2, 2024-01-02, 1d', '  section Five', '    t5 : 2024-01-02, 1d', '  section Six', '    t6 : 2024-01-02, 1d', '  section Seven', '    t7 : 2024-01-02, 1d'),
    expect: { section: [[null, 'Build'], [null, 'Build 2'], [null, 'Five'], [null, 'Six'], [null, 'Seven']], task: [['a1', 'Design'], ['a2', 'Code'], ['task1', 'Review'], ['m1', 'Ship it'], ['d2', 'Design'], ['task2', 't5'], ['task3', 't6'], ['task4', 't7']] },
    within: { 'task:4': 'section:1', 'task:5': 'section:2', 'task:8': 'section:5' },
  },
  {
    kind: 'gantt',
    name: 'displayMode compact, where rows do not keep the order written',
    source: lines('---', 'displayMode: compact', '---', 'gantt', '  dateFormat YYYY-MM-DD', '  section A', '    one :a, 2024-01-01, 2d', '    two :b, 2024-01-01, 3d', '    three :c, 2024-01-04, 1d'),
    expect: { section: [[null, 'A']], task: [['a', 'one'], ['b', 'two'], ['c', 'three']] },
    doubt: true,
    unsure: ['task'],
  },
  {
    kind: 'gantt',
    name: 'a vertical marker',
    source: lines('gantt', '  dateFormat YYYY-MM-DD', '  section A', '    one :a, 2024-01-01, 2d', '    Cutoff :vert, v1, 2024-01-02, 0d'),
    expect: { section: [[null, 'A']], task: [['a', 'one']] },
  },
  {
    kind: 'gantt',
    name: 'a section with no task',
    source: lines('gantt', '  dateFormat YYYY-MM-DD', '  section Empty', '  section Full', '    One :a, 2024-01-01, 1d', '  section Also', '    Two :b, 2024-01-02, 1d'),
    expect: { section: [[null, 'Full'], [null, 'Also']], task: [['a', 'One'], ['b', 'Two']] },
    within: { 'task:1': 'section:1', 'task:2': 'section:2' },
  },
  {
    kind: 'gitGraph',
    name: 'two commits',
    source: lines('gitGraph', '  commit id: "a"', '  commit id: "b"'),
    expect: { branch: [[null, 'main']], commit: [['a', 'a'], ['b', 'b']] },
    links: ['commit:1>commit:2'],
  },
  {
    kind: 'gitGraph',
    name: 'a branch and a merge',
    source: lines('gitGraph', '  commit id: "c1"', '  branch develop', '  checkout develop', '  commit id: "c2"', '  checkout main', '  merge develop id: "m1"', '  commit id: "c3"'),
    expect: { branch: [[null, 'main'], [null, 'develop']], commit: [['c1', 'c1'], ['c2', 'c2'], ['m1', 'm1'], ['c3', 'c3']] },
    within: { 'commit:2': 'branch:2', 'commit:3': 'branch:1' },
    links: ['commit:1>commit:2', 'commit:1>commit:3', 'commit:2>commit:3', 'commit:3>commit:4'],
  },
  {
    kind: 'gitGraph',
    name: 'an ID with a space, no ID, a slash in a branch, tags, HIGHLIGHT, REVERSE, cherry-pick',
    source: lines('gitGraph', '  commit id: "c 1"', '  commit', '  branch "feat/x"', '  checkout "feat/x"', '  commit id: "f1" tag: "v0"', '  commit id: "f2" type: HIGHLIGHT', '  checkout main', '  commit id: "r1" type: REVERSE', '  merge "feat/x" id: "m1" tag: "v1"', '  branch hot', '  commit id: "h1"', '  checkout main', '  cherry-pick id: "h1"'),
    expect: { branch: [[null, 'main'], [null, 'feat/x'], [null, 'hot']], commit: [['c 1', 'c 1'], [null, ANY], ['f1', 'f1'], ['f2', 'f2'], ['r1', 'r1'], ['m1', 'm1'], ['h1', 'h1'], [null, '']] },
    within: { 'commit:7': 'branch:3', 'commit:8': 'branch:1' },
    with: { 'commit:3': 5, 'commit:4': 3, 'commit:6': 6, 'commit:8': 8 },
    links: ['commit:1>commit:2', 'commit:2>commit:3', 'commit:3>commit:4', 'commit:2>commit:5', 'commit:5>commit:6', 'commit:4>commit:6', 'commit:6>commit:7', 'commit:6>commit:8', 'commit:7>commit:8'],
  },
  {
    kind: 'gitGraph',
    name: 'top to bottom',
    source: lines('gitGraph TB:', '  commit id: "a"', '  branch b', '  commit id: "b1"', '  checkout main', '  commit id: "a2"', '  merge b id: "m"'),
    expect: { branch: [[null, 'main'], [null, 'b']], commit: [['a', 'a'], ['b1', 'b1'], ['a2', 'a2'], ['m', 'm']] },
    links: ['commit:1>commit:2', 'commit:1>commit:3', 'commit:3>commit:4', 'commit:2>commit:4'],
  },
  {
    kind: 'gitGraph',
    name: 'bottom to top (drawn last first)',
    source: lines('gitGraph BT:', '  commit id: "a"', '  branch b', '  commit id: "b1"', '  checkout main', '  merge b id: "m" tag: "v"'),
    expect: { branch: [[null, 'main'], [null, 'b']], commit: [['a', 'a'], ['b1', 'b1'], ['m', 'm']] },
    links: ['commit:1>commit:2', 'commit:1>commit:3', 'commit:2>commit:3'],
  },
  {
    kind: 'gitGraph',
    name: 'parallel commits, where x does not keep the order written',
    source: lines('---', 'config:', '  gitGraph:', '    parallelCommits: true', '---', 'gitGraph', '  commit id: "a"', '  branch b', '  commit id: "b1"', '  checkout main', '  commit id: "a2"', '  checkout b', '  commit id: "b2"'),
    expect: { branch: [[null, 'main'], [null, 'b']], commit: [['a', 'a'], ['b1', 'b1'], ['a2', 'a2'], ['b2', 'b2']] },
    links: ['commit:1>commit:2', 'commit:1>commit:3', 'commit:2>commit:4'],
  },
  {
    kind: 'gitGraph',
    name: 'branches put in another order with order:',
    source: lines('gitGraph', '  commit id: "a"', '  branch zz order: 1', '  branch yy order: 3', '  branch xx order: 2', '  checkout yy', '  commit id: "y1"', '  checkout xx', '  commit id: "x1"', '  checkout zz', '  commit id: "z1"'),
    expect: { branch: [[null, 'main'], [null, 'zz'], [null, 'yy'], [null, 'xx']], commit: [['a', 'a'], ['y1', 'y1'], ['x1', 'x1'], ['z1', 'z1']] },
    links: ['commit:1>commit:2', 'commit:1>commit:3', 'commit:1>commit:4'],
    // Branches are drawn in the order of \`order:\`, not as written; they are not numbered.
    unsure: ['branch'],
  },
  {
    kind: 'kanban',
    name: 'one card',
    source: lines('kanban', '  todo[To do]', '    t1[One]'),
    expect: { column: [['todo', 'To do']], card: [['t1', 'One']] },
    within: { 'card:1': 'column:1' },
  },
  {
    kind: 'kanban',
    name: 'two columns',
    source: lines('kanban', '  todo[To do]', '    t1[Write docs]', '    t2[Fix bug]', '  done[Done]', '    t3[Release]'),
    expect: { column: [['todo', 'To do'], ['done', 'Done']], card: [['t1', 'Write docs'], ['t2', 'Fix bug'], ['t3', 'Release']] },
    within: { 'card:1': 'column:1', 'card:2': 'column:1', 'card:3': 'column:2' },
  },
  {
    kind: 'kanban',
    name: 'a repeated text, metadata, no IDs (with a space), signs, an empty column',
    source: lines('kanban', '  todo[To do]', '    t1[Write docs]', '    t2[Fix bug]@{ ticket: MC-1, assigned: me, priority: High }', '  Doing', '    t3[Write docs]', '    Plain card', '  done[Done & <ok>]'),
    expect: { column: [['todo', 'To do'], ['Doing', 'Doing'], ['done', 'Done &']], card: [['t1', 'Write docs'], ['t2', 'Fix bug'], ['t3', 'Write docs'], ['Plain card', 'Plain card']] },
    within: { 'card:1': 'column:1', 'card:2': 'column:1', 'card:3': 'column:2', 'card:4': 'column:2' },
  },
  {
    kind: 'kanban',
    name: 'an empty first column',
    source: lines('kanban', '  a[A]', '  b[B]', '    c[C]'),
    expect: { column: [['a', 'A'], ['b', 'B']], card: [['c', 'C']] },
    within: { 'card:1': 'column:2' },
  },
];
