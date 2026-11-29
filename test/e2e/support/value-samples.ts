/*
 * Drawings of the kinds that show values and regions (pie, XY, quadrant, radar, packet, Venn,
 * Cynefin, Sankey, treemap), each with what reading it must give, written from the source: for
 * each role, the parts in the order written as [ID, text] ('' for no text), what some parts are
 * drawn within, how many elements some hide with them, and the lines between parts.
 */

export type ValueKind = 'pie' | 'xychart' | 'quadrantChart' | 'radar' | 'packet' | 'venn' | 'cynefin' | 'sankey' | 'treemap';

export interface ValueCase {
  kind: ValueKind;
  name: string;
  source: string;
  /** For each role, the parts in the order written: [ID, text]. Roles left out must have no parts. */
  expect: Record<string, [string | null, string][]>;
  /** What a part (by role and number, "item:2") is drawn within, as "role:n" (several joined by ","); the others are not checked. */
  within?: Record<string, string | null>;
  /** How many elements hiding a part hides. */
  with?: Record<string, number>;
  /** The lines drawn only while both their ends are (the overlaps Mermaid adds to a Venn diagram), as "set:1>set:2". */
  links?: string[];
  /** The lines items follow, as "node:1>node:2". */
  edges?: string[];
}

const lines = (...l: string[]) => l.join('\n');
const none = (n: number, role = ''): [string | null, string][] => Array.from({ length: n }, () => [null, role]);
const texts = (...t: string[]): [string | null, string][] => t.map((x) => [null, x]);

/** The five domains every Cynefin diagram has. */
const DOMAINS = texts('Complex', 'Complicated', 'Chaotic', 'Clear', 'Confusion');

export const VALUE_CASES: ValueCase[] = [
  // Pie charts: one slice per label, in the order written; a slice too small to draw is its legend row.
  {
    kind: 'pie',
    name: 'two slices',
    source: lines('pie', '  "Dogs" : 40', '  "Cats" : 30'),
    expect: { slice: texts('Dogs', 'Cats') },
    with: { 'slice:1': 3 },
  },
  {
    kind: 'pie',
    name: 'a title, showData, values not in order, comment lines between the slices',
    source: lines('pie showData', '  title Where the time goes', '  "Meetings" : 12', '  "Code" : 30', '  %% a comment', '  "Review" : 8', '  "Email" : 15'),
    expect: { slice: texts('Meetings', 'Code', 'Review', 'Email') },
  },
  {
    kind: 'pie',
    name: 'a label written twice (the first is kept), values of 0 and under 1% (no slice), spaces, quotes, Unicode and a long label',
    source: lines('pie', '  "A b  c" : 0', '  "Same" : 5', '  "Same" : 7', '  "x/y \\"q\\"" : 5', '  "日本語 ラベル" : 5', '  "Tiny" : 0.1', '  "A very long label that goes on and on and on for quite a while" : 20'),
    expect: { slice: texts('A b c', 'Same', 'x/y "q"', '日本語 ラベル', 'Tiny', 'A very long label that goes on and on and on for quite a while') },
    with: { 'slice:1': 1, 'slice:2': 3, 'slice:5': 1 },
  },
  {
    kind: 'pie',
    name: 'fourteen slices, so that the twelve colours repeat, one of 0',
    source: lines('pie', ...Array.from({ length: 14 }, (_, i) => `  "s${i + 1}" : ${i === 12 ? 0 : 10}`)),
    expect: { slice: texts(...Array.from({ length: 14 }, (_, i) => `s${i + 1}`)) },
    with: { 'slice:13': 1, 'slice:14': 3 },
  },
  {
    kind: 'pie',
    name: 'front matter and a directive before the first line',
    source: lines('---', 'title: Pets', '---', '%%{init: {"pie": {"textPosition": 0.5}}}%%', 'pie', '  "Dogs" : 1', '  "Cats" : 1'),
    expect: { slice: texts('Dogs', 'Cats') },
  },
  // XY charts: one column per category (or value), its bars, labels and tick hidden with it.
  {
    kind: 'xychart',
    name: 'three bars',
    source: lines('xychart-beta', '  x-axis [a, b, c]', '  bar [1, 2, 3]'),
    expect: { column: texts('a', 'b', 'c') },
    with: { 'column:1': 3 },
  },
  {
    kind: 'xychart',
    name: 'a title, axis titles, a range, a bar and a line with titles, comment lines',
    source: lines('xychart-beta', '  title "Sales"', '  x-axis "Month" [jan, feb, mar, apr]', '  %% between the axes', '  y-axis "Revenue" 0 --> 100', '  bar "Plan" [30, 60, 90, 60]', '  line "Actual" [20, 50, 80, 70]'),
    expect: { column: texts('jan', 'feb', 'mar', 'apr') },
    with: { 'column:2': 3 },
  },
  {
    kind: 'xychart',
    name: 'two categories of the same text, Unicode, a slash, a long name, values of 0, four series, labels on points',
    source: lines('xychart', '  x-axis ["Same", "Same", "日本語 月", "x/y", "A very long category name that goes on"]', '  bar "Plan" [0, 10, 10, 0, 5]', '  line "Actual" [5 "five", 5, 5 "five", 5, 5]', '  bar [1, 2, 3, 4, 5]', '  line [5, 4, 3, 2, 1]'),
    expect: { column: texts('Same', 'Same', '日本語 月', 'x/y', 'A very long category name that goes on') },
    with: { 'column:1': 5, 'column:2': 4 },
  },
  {
    kind: 'xychart',
    name: 'horizontal, with the values written over the bars',
    source: lines('---', 'config:', '  xyChart:', '    showDataLabel: true', '---', 'xychart horizontal', '  x-axis "Cat" [a, "b c", d]', '  y-axis 0 --> 4', '  bar "Plan" [3, 1, 2]', '  bar [0, 2, 4]'),
    expect: { column: texts('a', 'b c', 'd') },
    with: { 'column:1': 6, 'column:2': 6 },
  },
  {
    kind: 'xychart',
    name: 'horizontal, with labels on the points of a line',
    source: lines('xychart horizontal', '  x-axis [a, b, c, d]', '  line [1 "one", 2, 3 "three", 4]', '  line [4, 3 "three", 2, 1]'),
    expect: { column: texts('a', 'b', 'c', 'd') },
    with: { 'column:1': 3, 'column:2': 3, 'column:3': 3, 'column:4': 2 },
  },
  {
    kind: 'xychart',
    name: 'a numeric x-axis: the columns have no text',
    source: lines('xychart-beta', '  x-axis 0 --> 50', '  y-axis 0 --> 30', '  line [10, 20, 30]', '  bar [5, 5, 5]'),
    expect: { column: none(3) },
    with: { 'column:1': 1 },
  },
  {
    kind: 'xychart',
    name: 'names written without quotes, which Mermaid draws without their spaces',
    source: lines('xychart-beta', '  x-axis [A long name, "Quoted one", b]', '  bar Plan A [1, 2, 3]', '  line "Real B" [3, 2, 1]'),
    expect: { column: texts('Alongname', 'Quoted one', 'b') },
  },
  // Quadrant charts: points in the order written (drawn the other way round), quadrants 1 to 4.
  {
    kind: 'quadrantChart',
    name: 'two points',
    source: lines('quadrantChart', '  A: [0.25, 0.75]', '  B: [0.75, 0.25]'),
    expect: { quadrant: none(4), point: texts('A', 'B') },
    with: { 'point:1': 1, 'quadrant:1': 0 },
  },
  {
    kind: 'quadrantChart',
    name: 'a title, both axes, the four quadrants, comment lines and three points',
    source: lines('quadrantChart', '  title Reach and engagement', '  x-axis Low Reach --> High Reach', '  y-axis Low Engagement --> High Engagement', '  quadrant-1 Expand', '  quadrant-2 Promote', '  %% between the quadrants', '  quadrant-3 Re-evaluate', '  quadrant-4 Improve', '  Alpha: [0.3, 0.6]', '  Beta: [0.45, 0.23]', '  Gamma: [0.9, 0.9]'),
    expect: { quadrant: texts('Expand', 'Promote', 'Re-evaluate', 'Improve'), point: texts('Alpha', 'Beta', 'Gamma') },
  },
  {
    kind: 'quadrantChart',
    name: 'the same text on two points and on a quadrant, Unicode, a slash, classes and styles, points on the corners, a long label',
    source: lines('quadrantChart', '  quadrant-1 Same', '  Same: [0.1, 0.1]', '  Same: [0.9, 0.9]', '  "日本語 点": [0.5, 0.5]', '  x/y q: [0, 0]', '  Point A:::cls: [0.2, 0.8]', '  Point B: [1, 1] radius: 12, color: #ff3300', '  A very long point label that goes on and on: [0.5, 0.95]', '  classDef cls color: #109060, radius : 10'),
    expect: { quadrant: [[null, 'Same'], [null, ''], [null, ''], [null, '']], point: texts('Same', 'Same', '日本語 点', 'x/y q', 'Point A', 'Point B', 'A very long point label that goes on and on') },
  },
  {
    kind: 'quadrantChart',
    name: 'markup and markdown in labels drawn as written, a quoted quadrant text, two quadrants without text',
    source: lines('quadrantChart', '  quadrant-1 "Quoted q1"', '  quadrant-3 Third only', '  "A <b>bold</b> one": [0.2, 0.2]', '  "`**md** label`": [0.4, 0.4]', '  Plain-dash_under: [0.6, 0.6]', '  "Comma, colon: here": [0.8, 0.8]'),
    expect: { quadrant: [[null, 'Quoted q1'], [null, ''], [null, 'Third only'], [null, '']], point: texts('A <b>bold</b> one', '**md** label', 'Plain-dash_under', 'Comma, colon: here') },
  },
  // Radar charts: axes and curves named by the IDs of the source; `#n` counts the curves.
  {
    kind: 'radar',
    name: 'three axes and a curve',
    source: lines('radar-beta', '  axis a, b, c', '  curve one{1, 2, 3}'),
    expect: { axis: [['a', 'a'], ['b', 'b'], ['c', 'c']], curve: [['one', 'one']] },
    with: { 'axis:1': 2, 'curve:1': 2 },
  },
  {
    kind: 'radar',
    name: 'a title, labels, two curves, comment lines, max and min',
    source: lines('radar-beta', '  title Grades', '  axis m["Math"], s["Science"], e["English"]', '  curve alice["Alice"]{85, 90, 80}', '  %% between the curves', '  curve bob["Bob"]{70, 75, 85}', '  max 100', '  min 0'),
    expect: { axis: [['m', 'Math'], ['s', 'Science'], ['e', 'English']], curve: [['alice', 'Alice'], ['bob', 'Bob']] },
  },
  {
    kind: 'radar',
    name: 'one label on two axes and two curves, values by axis name, a curve of zeros, Unicode, quotes, a long label, polygons',
    source: lines('radar-beta', '  axis a["Same"], b["Same"], u["日本語 軸"], v["x/y \\"q\\""], w["A very long axis label that goes on and on"]', '  curve z["Same"]{0, 0, 0, 0, 0}', '  curve y["Same"]{ w: 5, a: 1, v: 4, b: 2, u: 3 }', '  curve q{5, 5, 5, 5, 5}', '  graticule polygon', '  ticks 3'),
    expect: { axis: [['a', 'Same'], ['b', 'Same'], ['u', '日本語 軸'], ['v', 'x/y "q"'], ['w', 'A very long axis label that goes on and on']], curve: [['z', 'Same'], ['y', 'Same'], ['q', 'q']] },
  },
  {
    kind: 'radar',
    name: 'axes on two lines, two curves on one line, a curve with too few values (drawn as its legend row only)',
    source: lines('radar-beta', '  axis a["A"], b["B"]', '  axis c["C"]', '  curve p["P"]{1,2,3}, q["Q"]{3,2,1}', '  curve bad["Bad"]{1,2}', '  curve r{2,2,2}'),
    expect: { axis: [['a', 'A'], ['b', 'B'], ['c', 'C']], curve: [['p', 'P'], ['q', 'Q'], ['bad', 'Bad'], ['r', 'r']] },
    with: { 'curve:3': 1, 'curve:4': 2 },
  },
  {
    kind: 'radar',
    name: 'no legend: the curves show no text, and are named by ID or number',
    source: lines('radar-beta', '  axis m["Math"], s["Science"]', '  curve alice["Alice"]{1, 2}', '  curve bob["Bob"]{2, 1}', '  showLegend false'),
    expect: { axis: [['m', 'Math'], ['s', 'Science']], curve: [['alice', ''], ['bob', '']] },
    with: { 'curve:1': 1 },
  },
  // Packet diagrams: a field is one part however many rows its blocks are on.
  {
    kind: 'packet',
    name: 'three fields',
    source: lines('packet-beta', '  0-15: "Source Port"', '  16-31: "Destination Port"', '  32-63: "Sequence Number"'),
    expect: { field: texts('Source Port', 'Destination Port', 'Sequence Number') },
    with: { 'field:1': 4 },
  },
  {
    kind: 'packet',
    name: 'a title, bits written as +n, a one-bit field, a field across two rows, comment lines',
    source: lines('packet', '  title TCP header (part)', '  +16: "Source"', '  +16: "Destination"', '  %% between the fields', '  32-39: "Flags"', '  40: "U"', '  41-79: "Window, across the row"', '  +16: "Checksum"'),
    expect: { field: texts('Source', 'Destination', 'Flags', 'U', 'Window, across the row', 'Checksum') },
    with: { 'field:4': 3, 'field:5': 8 },
  },
  {
    kind: 'packet',
    name: 'the same label on fields side by side, an empty label, quotes, markup, Unicode and a label longer than its block',
    source: lines('packet-beta', '  0-15: "Same"', '  16-31: "Same"', '  32-39: "Same"', '  40-41: "A label much longer than the block it is written in"', '  42-63: "x/y \\"q\\" & <b>"', '  64-71: "日本語 ラベル"', '  72-75: ""'),
    expect: { field: texts('Same', 'Same', 'Same', 'A label much longer than the block it is written in', 'x/y "q" & <b>', '日本語 ラベル', '') },
  },
  {
    kind: 'packet',
    name: 'no bit numbers (showBits: false) and fields of one label across rows',
    source: lines('---', 'config:', '  packet:', '    showBits: false', '---', 'packet-beta', '  0-31: "Same"', '  32-47: "Same"', '  48-79: "Same"', '  80-80: "Bit"'),
    expect: { field: texts('Same', 'Same', 'Same', 'Bit') },
    with: { 'field:3': 4 },
  },
  {
    kind: 'packet',
    name: 'sixteen bits a row, drawn right to left by Mermaid 12 (bitOrder: descending)',
    source: lines('---', 'config:', '  packet:', '    bitsPerRow: 16', '    bitOrder: descending', '---', 'packet-beta', '  0-7: "A"', '  8-23: "B spans"', '  24-24: "C"', '  +7: "D"'),
    expect: { field: texts('A', 'B spans', 'C', 'D') },
    with: { 'field:2': 8 },
  },
  // Venn diagrams: sets (by ID) and the overlaps written with `union`; the overlaps Mermaid adds are lines between sets.
  {
    kind: 'venn',
    name: 'two sets and their overlap',
    source: lines('venn-beta', '  title Good features', '  set Desirable', '  set Feasible', '  union Desirable,Feasible["Buildable"]'),
    expect: { set: [['Desirable', 'Desirable'], ['Feasible', 'Feasible']], overlap: texts('Buildable') },
    within: { 'overlap:1': 'set:1,set:2' },
    with: { 'set:1': 1, 'overlap:1': 1 },
  },
  {
    kind: 'venn',
    name: 'three sets, unions written out of order, a union of three (Mermaid adds the pairs not written), text items and comment lines',
    source: lines('venn-beta', '  title Skills', '  set B["Backend"]', '  set A["Frontend"]', '    text t1["React"]', '  %% between the sets', '  union B,A["Full stack"]', '    text t2["Node"]', '  set C["Ops"]', '  union C,A', '  union A,B,C["Unicorn"]', '    text t3'),
    expect: { set: [['B', 'Backend'], ['A', 'Frontend'], ['C', 'Ops']], overlap: texts('Full stack', '', 'Unicorn') },
    within: { 'overlap:1': 'set:2,set:1', 'overlap:2': 'set:2,set:3', 'overlap:3': 'set:2,set:1,set:3' },
    with: { 'set:2': 2, 'overlap:1': 2, 'overlap:3': 2 },
    links: ['set:1>set:3'],
  },
  {
    kind: 'venn',
    name: 'a set whose ID holds "_" next to the overlap of the same letters, two sets showing the same text, a quoted ID with a space, symbols, Unicode, text that looks like markup, a set of size 0 (not drawn)',
    source: lines('venn-beta', '  set A_B', '  set A', '  set B["Same"]', '  set C["Same"]', '  set "My set"', '  set Z:0', '  union A,B', '  union A,A_B["x/y é 日本 <rect class=\'venn-area\'>"]', '  union "My set",C["a, b: c"]', '    text n1["<b>bold</b>"]'),
    expect: { set: [['A_B', 'A_B'], ['A', 'A'], ['B', 'Same'], ['C', 'Same'], ['My set', 'My set']], overlap: texts('', 'x/y é 日本 <rect class=\'venn-area\'>', 'a, b: c') },
    within: { 'overlap:1': 'set:2,set:3', 'overlap:2': 'set:2,set:1', 'overlap:3': 'set:4,set:5' },
    with: { 'overlap:3': 2 },
  },
  // Cynefin diagrams: the five domains, then the items in the order written (drawn domain by domain).
  {
    kind: 'cynefin',
    name: 'one item',
    source: lines('cynefin-beta', '  complex', '    "Probe first"'),
    expect: { domain: DOMAINS, item: texts('Probe first') },
    within: { 'item:1': 'domain:1' },
    with: { 'domain:1': 0, 'item:1': 1 },
  },
  {
    kind: 'cynefin',
    name: 'domains written out of the order Mermaid draws them, a title, comment lines and transitions (one to itself, not drawn)',
    source: lines('cynefin-beta', '  title Incident', '  clear', '    "Restart service"', '  %% between the domains', '  complex', '    "Find root cause"', '    "Add a probe"', '  chaotic', '    "Page on-call"', '  chaotic --> complex : "stabilise"', '  complex --> complicated', '  clear --> clear'),
    expect: { domain: DOMAINS, item: texts('Restart service', 'Find root cause', 'Add a probe', 'Page on-call') },
    within: { 'item:1': 'domain:4', 'item:2': 'domain:1', 'item:3': 'domain:1', 'item:4': 'domain:3' },
    edges: ['domain:3>domain:1', 'domain:1>domain:2'],
  },
  {
    kind: 'cynefin',
    name: 'the same text twice in one domain and in two, symbols, Unicode, single quotes, a long text, a domain written twice (the last is kept), five items in confusion (three are drawn)',
    source: lines('cynefin-beta', '  confusion', '    "c1"', '    "c2"', '    "c3"', '    "c4"', '    "c5"', '  complicated', '    "A"', "    'B'", '    "A"', '  complex', '    "dropped"', '  complex', '    "Same"', '  clear', '    "Same"', '  chaotic', '    "x/y: 日本語 ラベル <b>"', '    "A very long item text that is neither wrapped nor shortened by Mermaid at all"'),
    expect: { domain: DOMAINS, item: texts('c1', 'c2', 'c3', 'A', 'B', 'A', 'Same', 'Same', 'x/y: 日本語 ラベル <b>', 'A very long item text that is neither wrapped nor shortened by Mermaid at all') },
    within: { 'item:1': 'domain:5', 'item:4': 'domain:2', 'item:7': 'domain:1', 'item:8': 'domain:4', 'item:10': 'domain:3' },
  },
  // Sankey diagrams: nodes in the order first named, flows in the order of the rows.
  {
    kind: 'sankey',
    name: 'one flow',
    source: lines('sankey-beta', '', 'Source,Target,10'),
    expect: { node: texts('Source', 'Target'), flow: none(1) },
    within: { 'flow:1': 'node:1,node:2' },
    with: { 'node:1': 2, 'flow:1': 1 },
    edges: ['node:1>node:2'],
  },
  {
    kind: 'sankey',
    name: 'a budget, with comment lines, and a node first named as a target',
    source: lines('sankey-beta', '', '%% the income', 'Salary,Budget,100', 'Budget,Rent,40', 'Budget,Food,30', '%% between rows', 'Gifts,Budget,10', 'Budget,Savings,40'),
    expect: { node: texts('Salary', 'Budget', 'Rent', 'Food', 'Gifts', 'Savings'), flow: none(5) },
    within: { 'flow:4': 'node:5,node:2' },
    edges: ['node:1>node:2', 'node:2>node:3', 'node:2>node:4', 'node:5>node:2', 'node:2>node:6'],
  },
  {
    kind: 'sankey',
    name: 'quoted names with a comma and quotes, text that looks like markup, a long name, a value of 0, rows that cross',
    source: lines('sankey-beta', '', '"A, b",Same,5', 'Same,"x/y ""q""",5', 'Same,Zero,0', 'Other,Same,3', '"A, b",Other,3', '"<b>bold</b>",Other,1', 'Other,A very long node name that is neither wrapped nor shortened,1'),
    expect: { node: texts('A, b', 'Same', 'x/y "q"', 'Zero', 'Other', '<b>bold</b>', 'A very long node name that is neither wrapped nor shortened'), flow: none(7) },
    edges: ['node:1>node:2', 'node:2>node:3', 'node:2>node:4', 'node:5>node:2', 'node:1>node:5', 'node:6>node:5', 'node:5>node:7'],
  },
  {
    kind: 'sankey',
    name: 'labels drawn twice (labelStyle outlined) and without values, set by a directive',
    source: lines('%%{init: {"sankey": {"showValues": false, "labelStyle": "outlined"}}}%%', 'sankey-beta', 'a,b,1', 'b,c,2'),
    expect: { node: texts('a', 'b', 'c'), flow: none(2) },
    with: { 'node:1': 3 },
    edges: ['node:1>node:2', 'node:2>node:3'],
  },
  // Treemaps: sections and leaves in the order written (drawn largest first), each in its section.
  {
    kind: 'treemap',
    name: 'one section with two leaves',
    source: lines('treemap-beta', '"Housing"', '    "Rent": 1200', '    "Power": 150'),
    expect: { section: texts('Housing'), leaf: texts('Rent', 'Power') },
    within: { 'section:1': null, 'leaf:1': 'section:1', 'leaf:2': 'section:1' },
    with: { 'section:1': 1, 'leaf:1': 1 },
  },
  {
    kind: 'treemap',
    name: 'rows written smallest first (drawn largest first), a leaf at the top, a class, a title and comment lines',
    source: lines('treemap-beta', 'title Spending', '"Small first": 1', '%% between the rows', '"Big"', '    "b1": 3', '    "b2": 7:::hot', '    %% inside a section', '"Mid"', '    "m1": 2', '    "m2": 2', '    "m3": 1', 'classDef hot fill:#f96'),
    expect: { section: texts('Big', 'Mid'), leaf: texts('Small first', 'b1', 'b2', 'm1', 'm2', 'm3') },
    within: { 'leaf:1': null, 'leaf:2': 'section:1', 'leaf:3': 'section:1', 'leaf:4': 'section:2', 'leaf:6': 'section:2' },
  },
  {
    kind: 'treemap',
    name: 'the same name twice with the same value, a value of 0, Unicode and symbols, a long leaf name, a section with nothing under it (drawn as a leaf), three levels',
    source: lines('treemap-beta', '"Root"', '    "A"', '        "Same": 10', '        "Same": 10', '    "B"', '        "Zero": 0', '        "x/y 日本語 <b>": 5', '        "A very long leaf name that goes on and on and on and on": 30', '        "Deep"', '            "d1": 4', '    "Empty"'),
    expect: { section: texts('Root', 'A', 'B', 'Deep'), leaf: texts('Same', 'Same', 'Zero', 'x/y 日本語 <b>', 'A very long leaf name that goes on and on and on and on', 'd1', 'Empty') },
    within: { 'section:2': 'section:1', 'leaf:1': 'section:2', 'leaf:3': 'section:3', 'section:4': 'section:3', 'leaf:6': 'section:4', 'leaf:7': 'section:1' },
  },
  {
    kind: 'treemap',
    name: 'a long section name in a narrow section (Mermaid cuts it to "A section with a v..."), named by the name written',
    source: lines('treemap-beta', '"Large"', '    "l1": 82', '"A section with a very long name indeed"', '    "s1": 18'),
    expect: { section: texts('Large', 'A section with a very long name indeed'), leaf: texts('l1', 's1') },
    within: { 'leaf:2': 'section:2' },
  },
];

/** For each kind, a source whose drawing its source does not match (another order, other parts), and the source drawn. */
export const MISMATCHED: { kind: ValueKind; drawn: string; read: string }[] = [
  { kind: 'quadrantChart', drawn: lines('quadrantChart', '  A: [0.2, 0.2]', '  B: [0.8, 0.8]'), read: lines('quadrantChart', '  A: [0.8, 0.8]', '  B: [0.2, 0.2]') },
  { kind: 'cynefin', drawn: lines('cynefin-beta', '  clear', '    "x"', '  complex', '    "y"'), read: lines('cynefin-beta', '  clear', '    "y"', '  complex', '    "x"') },
  { kind: 'treemap', drawn: lines('treemap-beta', '"S"', '    "a": 1', '    "b": 9'), read: lines('treemap-beta', '"S"', '    "b": 1', '    "a": 9') },
  { kind: 'packet', drawn: lines('packet-beta', '  0-15: "A"', '  16-31: "B"'), read: lines('packet-beta', '  0-7: "A"', '  8-31: "B"') },
  // A block more than the fields of the source take: the last field is not written.
  { kind: 'packet', drawn: lines('packet-beta', '  0-15: "A"', '  16-31: "B"', '  32-47: "C"'), read: lines('packet-beta', '  0-15: "A"', '  16-31: "B"') },
  { kind: 'venn', drawn: lines('venn-beta', '  set A', '  set B', '  union A,B'), read: lines('venn-beta', '  set B', '  set A', '  union A,B') },
  { kind: 'radar', drawn: lines('radar-beta', '  axis a["A"], b["B"], c["C"]', '  curve x{1,2,3}'), read: lines('radar-beta', '  axis a["A"], c["C"], b["B"]', '  curve x{1,2,3}') },
  { kind: 'sankey', drawn: lines('sankey-beta', 'a,b,1', 'b,c,1'), read: lines('sankey-beta', 'b,c,1', 'a,b,1') },
];
