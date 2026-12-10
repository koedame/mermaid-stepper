import { describe, expect, test } from 'vitest';
import { entities, showsText, sourceLines, withoutComment } from '../../src/diagram/kinds/drawn.js';
import { writtenGroups } from '../../src/diagram/kinds/architecture.js';
import { c4Written, drawnAs } from '../../src/diagram/kinds/c4.js';
import { cynefinWritten } from '../../src/diagram/kinds/cynefin.js';
import { writtenNodes } from '../../src/diagram/kinds/mindmap.js';
import { packetWritten } from '../../src/diagram/kinds/packet.js';
import { radarWritten } from '../../src/diagram/kinds/radar.js';
import { treemapWritten, type Row } from '../../src/diagram/kinds/treemap.js';
import { vennWritten } from '../../src/diagram/kinds/venn.js';
import { slowGrowth } from '../support/long-lines.js';

/*
 * What the readers take from a source written in the other ways Mermaid reads alike: a comment at
 * the end of a line, a description block, a statement on the first line, single quotes, characters
 * written by their codes; and what each says when a line cannot be read.
 */

const lines = (...l: string[]) => l.join('\n');
/** Runs a reader of a source, and gives what it read with what it said did not match. */
function said<T>(read: (source: string, why: (reason: string) => null) => T, source: string): { read: T; why: string[] } {
  const why: string[] = [];
  return { read: read(source, (reason) => { why.push(reason); return null; }), why };
}

describe('the lines of a source, for the kinds whose grammar takes more', () => {
  test('when a line ends with "%%" and more, outside quotes and square brackets, the comment is left out; inside them, it is text', () => {
    expect(withoutComment('set A["Alpha"] %% first')).toBe('set A["Alpha"] ');
    expect(withoutComment('service db(database)["50%% off"] in api')).toBe('service db(database)["50%% off"] in api');
    expect(withoutComment("curve a['x %% y']{1} %% z")).toBe("curve a['x %% y']{1} ");
    expect(withoutComment('service db(database)[A %% B] in api %% c')).toBe('service db(database)[A %% B] in api ');
    expect(withoutComment('"a \\" %% b" %% c')).toBe('"a \\" %% b" ');
    expect(withoutComment('no comment here % 5')).toBe('no comment here % 5');
  });

  test('when the kind takes description blocks, the lines of each accDescr { … } are left out, to the line that closes it', () => {
    const body = sourceLines(lines('treemap-beta', 'accDescr {', '  "Fake": 1', '}', '"S"', 'accDescr { one line }', '  "a": 1'), /^treemap-beta$/, { descriptions: true });
    expect(body).toEqual([{ text: '"S"', line: 5 }, { text: '  "a": 1', line: 7 }]);
  });

  test('when the kind takes a statement on its first line, what follows the first word is a line of its own, with the number of the first line', () => {
    expect(sourceLines(lines('radar-beta axis a, b', '  curve x{1, 2}'), /^radar-beta\b/, { inline: true })).toEqual([{ text: ' axis a, b', line: 1 }, { text: '  curve x{1, 2}', line: 2 }]);
    expect(sourceLines(lines('radar-beta', '  curve x{1, 2}'), /^radar-beta\b/, { inline: true })).toEqual([{ text: '  curve x{1, 2}', line: 2 }]);
  });

  test('when a text writes characters by their codes, Mermaid\'s form is read ("#35;", "#quot;"), HTML\'s is not, and what is no character stays as written', () => {
    expect(entities('a #35; b #quot;c#quot; #amp; #nosuch; #0; #99999999;')).toBe('a # b "c" & #nosuch; #0; #99999999;');
    expect(entities('a &amp; b &lt; &#35;')).toBe('a &amp; b &lt; &#');
  });

  test('when a text drawn is compared with the text written for it, it can be that text when its letters and digits are in it in that order, whatever marks and spaces are around them', () => {
    expect(showsText('First line second line', '`**First** line\n    second line`')).toBe(true);
    expect(showsText('x # y', 'x #35; y')).toBe(true);
    expect(showsText('Line one line two', 'Line one<br/>line two')).toBe(true);
    expect(showsText('Beta', 'Alpha')).toBe(false);
    expect(showsText('Alpha one', 'Alpha')).toBe(false);
    expect(showsText('日本語 ノード', '日本語  ノード')).toBe(true);
    expect(showsText('…', 'anything')).toBe(true);
    expect(slowGrowth((line) => showsText(line, line), ['a', '"', ' ', '#'])).toEqual([]);
  });

  test('when a line of 40,000 characters holds quotes, brackets, "%" and "#…;" over and over, removing its comment and reading its character codes grow no faster than the line', () => {
    expect(slowGrowth((line) => withoutComment(line), ['"', '[', '%', '%%"', '\\'])).toEqual([]);
    expect(slowGrowth((line) => entities(line), ['#', '&#', '#1', '&a', '#9;'])).toEqual([]);
  });
});

describe('what the readers take from sources Mermaid reads alike', () => {
  test('when the values of a treemap are decimals, each section adds its children from the last to the first, as d3 does, and that sum orders the sections', () => {
    const year = (y: number, ...leaves: string[]) => [`"Year ${y}"`, ...leaves.map((l) => `    ${l}`)];
    const roots = treemapWritten(lines('treemap-beta', ...year(2024, '"Rent": 0.1', '"Food": 0.2', '"Fun": 0.3'), ...year(2025, '"Fun": 0.3', '"Food": 0.2', '"Rent": 0.1'))) as Row[];
    // 0.3 + 0.2 + 0.1 is 0.6, and 0.1 + 0.2 + 0.3 is 0.6000000000000001.
    expect(roots.map((r) => [r.name, r.value])).toEqual([['Year 2025', 0.1 + 0.2 + 0.3], ['Year 2024', 0.3 + 0.2 + 0.1]]);
    expect(roots[0]!.value).toBeGreaterThan(roots[1]!.value);
  });

  test('when a treemap writes a value after a comma, with thousands separators or "_", a name with a backslash or a character by its code, they are read as Mermaid reads them; a line it cannot read is said with its number', () => {
    const roots = treemapWritten(lines('treemap-beta', 'accDescr {', '  "Fake": 3', '}', '"S"', '    "A", 10', '    "B": 1,000', '    "C:\\Users": 1_500', "    'x #35; y': .5")) as Row[];
    expect(roots[0]!.children.map((r) => [r.name, r.own])).toEqual([['B', 1000], ['A', 10], ['C:\\Users', 1], ['x # y', 0.5]]);
    expect(said(treemapWritten, lines('treemap-beta', '"S"', '    "a": 1e3'))).toEqual({ read: null, why: ['line 3 of the source is not read as a section or a leaf (a name in quotes, then ": " and a number for a leaf)'] });
  });

  test('when a C4 element has named arguments, a "$label" after its label (or in its place) sets its label as Mermaid does, and the others are not its label', () => {
    const labels = (source: string) => c4Written(source)!.things.map((t) => `${t.alias}: ${JSON.stringify(t.label)}${t.alternative === null ? '' : ` or ${JSON.stringify(t.alternative)}`}`);
    // After the label of a person, a description is a text of its own: the label is the one Mermaid draws in every version.
    expect(labels(lines('C4Context', 'Person(a, "Alice", $descr="A customer", $sprite="person")', 'Person(b, "Placeholder", $label="Bob")'))).toEqual(['a: "Alice"', 'b: "Bob"']);
    // In the place of the label, it is no text: Mermaid 11.17 on draws the element with no name.
    expect(labels(lines('C4Context', 'Person(a, $label="Alice")', 'System(s, $descr="Shop", $label="Store")'))).toEqual(['a: ""', 's: "Store"']);
    expect(labels(lines('C4Container', 'Container(c, "API", $techn="Go", $label="Gateway")', 'Container(d, "DB", "Postgres", "Stores", $label = "  Data  ")'))).toEqual(['c: "Gateway"', 'd: "Data" or ""']);
    expect(labels(lines('C4Context', 'Boundary(b, "B", $label="Zed") {', '  System(s, "S")', '}', 'Container_Boundary(k, "K", $label="Kay")'))).toEqual(['s: "S"', 'b: "Zed"', 'k: "Kay" or ""']);
    // Written twice, the last one is the label drawn.
    expect(labels(lines('C4Context', 'Person(a, "Alice", $label="Bob", $label="Carl")'))).toEqual(['a: "Carl" or ""']);
    // Commas and parentheses in a named text do not end the argument.
    expect(labels(lines('C4Context', 'Person(a, "x", $label="Alice, (the first)")'))).toEqual(['a: "Alice, (the first)"']);
  });

  test('when the alias of a C4 element or the end of a relation is a named argument, the source is not read, and says so', () => {
    for (const line of ['Person($alias="a", "Alice")', 'Person(a, "Alice", $alias="b")', 'Rel($from="a", b, "Uses")', 'Rel(a, $to="b", "Uses")']) {
      expect(c4Written(lines('C4Context', 'Person(a, "A")', 'Person(b, "B")', line))!.doubt, line).toMatch(/named argument/);
    }
    expect(c4Written(lines('C4Context', 'Person(a, "A")', 'Person(b, "B")', 'Rel(a, b, $label="Uses")'))!.doubt).toBeNull();
  });

  test('when a label writes characters by their codes or names, it is the text drawn by each Mermaid version: the characters in 11.16, the references from 11.17 on, but "&" "<" ">" always', () => {
    for (const [label, drawn] of [
      ['Core &amp; more', 'Core & more'], ['Core &amp; more', 'Core&amp;more'], ['a #amp; b #lt;#gt;', 'a & b <>'], ['a #35; b', 'a # b'], ['a #35; b', 'a &#35; b'], ['#65;', 'A'], ['#128512;', '😀'],
      ['#0;', '\ufffd'], ['#55296;', '\ufffd'], ['#1114112;', '&#1114112;'], ['n #copy; m', 'n © m'], ['n #copy; m', 'n &copy; m'], ['n #hellip;#eacute;', 'n …é'], ['#quot;x#apos;', '"x\''],
      ['#quot;x', '&quot;x'], ['p #nbsp; q', 'p q'], ['p #nbsp; q', 'p &nbsp; q'], ['#bogus; #x41;', '&bogus; &x41;'], ['&#35;', '&&#35;'], ['&#35;', '&#'],
      ['Line one<br/>line two', 'Line one line two'],
    ] as const) expect(drawnAs(label, drawn), `${label} as ${drawn}`).toBe(true);
    for (const [label, drawn] of [
      ['a #amp; b', 'a &amp; b'], ['a #35; b', 'a 5 b'], ['a #35; b', 'a  b'], ['n #copy; m', 'n m'], ['n #copy; m', 'n abc m'], ['#Amp;', '&amp;'], ['#35;', '&#36;'], ['Core &amp; more', 'Core more'], ['a #hellip; b', 'a & b c'],
    ] as const) expect(drawnAs(label, drawn), `${label} as ${drawn}`).toBe(false);
  });

  test('when a C4 boundary opens with "{" on the next line, or an alias is written again in another boundary, each element is in the boundary of the last line that writes it, at the place it was first written', () => {
    const things = (source: string) => c4Written(source)!.things.map((t) => `${t.alias} in ${t.parent || 'the diagram'}`);
    expect(things(lines('C4Context', 'Boundary(b, "Bank")', '{', '  Person(a, "Alice")', '  Boundary(i, "Inner")', '', '  {', '    System(s, "Core")', '  }', '}', 'System(o, "Outside")'))).toEqual(['o in the diagram', 'a in b', 's in i', 'i in b', 'b in the diagram']);
    expect(things(lines('C4Container', 'Person(u, "User")', 'Container_Boundary(b1, "Shop") {', '  Container(x, "API", "Go")', '}', 'Container(x, "API", "Go")'))).toEqual(['u in the diagram', 'x in the diagram', 'b1 in the diagram']);
    expect(things(lines('C4Context', 'Person(a, "Alice")', 'Boundary(b, "Bank") {', '  Person(a, "Alice B")', '}'))).toEqual(['a in b', 'b in the diagram']);
    // A "{" after anything but a boundary opens nothing.
    expect(things(lines('C4Context', 'Person(a, "Alice")', '{', 'System(s, "Core")', '}'))).toEqual(['a in the diagram', 's in the diagram']);
  });

  test('when a line of an architecture diagram ends with a comment or is in a description block, the group after "in" is read as Mermaid reads it; a line that ends another way gives no group at all, so that the drawing decides', () => {
    const groups = writtenGroups(lines('architecture-beta', '  group api(cloud)[API]', '  service db(database)[Database] in api %% the store', '  service web(server)[Sign in api]', '  service q(queue)["50%% in api"] in api', '  junction j in api', '  junction k', '  accDescr {', '    service db(database)[Database]', '  }', '  service odd(disk)[Odd] in api and more'));
    expect([...groups]).toEqual([['api', null], ['db', 'api'], ['web', null], ['q', 'api'], ['j', 'api'], ['k', null]]);
  });

  test('when an axis or a curve of a radar chart has its label in single quotes, is on the first line, or ends with a comment, it is read; one that cannot be read is said with its line, so that no later one takes its place', () => {
    expect(radarWritten(lines('radar-beta axis m["Math"], s[\'Science\'] %% the axes', '  accDescr {', '    axis fake', '  }', "  curve a['Al, ice']{5, 2}, b{ m: 1, s: 2 } %% two"))).toMatchObject({ axes: [{ id: 'm', label: 'Math', values: null }, { id: 's', label: 'Science', values: null }], curves: [{ id: 'a', label: 'Al, ice', values: [5, 2] }, { id: 'b', label: null, values: new Map([['m', 1], ['s', 2]]) }] });
    expect(said(radarWritten, lines('radar-beta', '  axis m, s', '  curve a[Alice]{5, 2}, b{1, 2}'))).toEqual({ read: null, why: ['a curve on line 3 of the source is not read ("a[Alice]{5, 2}"): write its ID, then maybe its label in brackets and quotes, then its values in braces'] });
  });

  test('when the items of a Cynefin domain are on its line or end with a comment, they are its items; the text of a transition is not', () => {
    expect(cynefinWritten(lines('cynefin-beta', '  complex "a" "b #35; 1"', '  clear %% x', '    "c" %% note', "    'd'", '  complex --> clear : "go"', '  clear --> chaotic'))).toEqual([{ domain: 'complex', text: 'a' }, { domain: 'complex', text: 'b # 1' }, { domain: 'clear', text: 'c' }, { domain: 'clear', text: 'd' }]);
  });

  test('when the first node of a mindmap is on its first line, or a text in quotes runs over several lines, the nodes are those Mermaid reads, each under the node it branches from', () => {
    expect(writtenNodes(lines('mindmap root((Root))', '    a[A]', '      a1[A one]', '    b[B]'))).toEqual([{ id: 'root', text: 'Root', parent: -1 }, { id: 'a', text: 'A', parent: 0 }, { id: 'a1', text: 'A one', parent: 1 }, { id: 'b', text: 'B', parent: 0 }]);
    expect(writtenNodes(lines('mindmap', '  root((Root))', '    a["`First line', 'second line with a[bracket]', '    third line`"]', '    b[B]', '      c["one line"]'))).toEqual([{ id: 'root', text: 'Root', parent: -1 }, { id: 'a', text: '`First line second line with a[bracket]     third line`', parent: 0 }, { id: 'b', text: 'B', parent: 0 }, { id: 'c', text: 'one line', parent: 2 }]);
    // A quote mark opens a text only right after the mark of a shape: anywhere else it is a character of the text.
    expect(writtenNodes(lines('mindmap', '  root', '    a[5" tall]', '    6" wide', '    b("x one', '    c[Mid]', '    y two")', '    d[say "hi"]'))).toEqual([{ id: null, text: 'root', parent: -1 }, { id: 'a', text: '5" tall', parent: 0 }, { id: null, text: '6" wide', parent: 0 }, { id: 'b', text: 'x one     c[Mid]     y two', parent: 0 }, { id: 'd', text: 'say "hi"', parent: 0 }]);
    expect(writtenNodes(lines('mindmaps', '  root'))).toBeNull();
  });

  test('when a mindmap has 10,000, 20,000 and 40,000 nodes under one node, or each under the one before, the time to read them grows no faster than their number', () => {
    const flat = (n: number) => `mindmap\n  root\n${'    child\n'.repeat(n)}`;
    const deep = (n: number) => `mindmap\n  root\n${Array.from({ length: n }, (_, k) => `${' '.repeat(3 + (k % 50))}child`).join('\n')}`;
    for (const [name, make] of [['under one node', flat], ['in runs of 50, each under the one before', deep]] as const) {
      const sizes = [10_000, 20_000, 40_000];
      // The best of `tries` runs, after a first run that the engine compiles the code in.
      const time = (n: number, tries: number) => {
        const source = make(n);
        let best = Infinity;
        for (let k = 0; k <= tries; k++) {
          const t0 = process.cpuUsage();
          expect(writtenNodes(source)!.length).toBe(n + 1);
          const t = process.cpuUsage(t0);
          if (k > 0) best = Math.min(best, (t.user + t.system) / 1000);
        }
        return best;
      };
      const ms = sizes.map((n) => time(n, 5));
      // Four times the nodes: about four times the time when it grows with them, sixteen when it looks back over all the nodes before each.
      const grows = () => (ms[2]! + 2) / (ms[0]! + 2);
      // A pause of the machine (another job, the collector, which counts in the CPU time of the
      // process) can make every run at one size long: the sizes are measured again, and the best kept.
      for (let again = 0; again < 3 && grows() >= 8; again++) sizes.forEach((n, i) => { ms[i] = Math.min(ms[i]!, time(n, 5)); });
      expect(grows(), `${name}: ${ms.map((m) => m.toFixed(1)).join(', ')} ms`).toBeLessThan(8);
    }
    // The node each branches from is the last one before it that is indented less.
    expect(writtenNodes(lines('mindmap', 'r', '  a', '    b', '      c', '   d', '  e', ' f', '      g'))!.map((n) => n.parent)).toEqual([-1, 0, 1, 2, 1, 0, 0, 6]);
  }, 60_000);

  test('when the first field of a packet diagram is on its first line, it is the first field', () => {
    expect(packetWritten(lines('packet-beta 0-7: "A"', '  +8: "B"'))).toEqual([{ start: 0, end: 7 }, { start: 8, end: 15 }]);
    expect(packetWritten(lines('packet-betas', '  0-7: "A"'))).toBeNull();
  });

  test('when a line of a Venn diagram ends with a comment, its sets are read without it; a set whose ID holds "_" is one set', () => {
    expect(vennWritten(lines('venn-beta', '  set A["Alpha"] %% first', '  set A_B', '  union A,B["Both"] %% A_B', '    text t["in"] %% both'))).toEqual({ areas: [{ kind: 'set', sets: ['A'] }, { kind: 'set', sets: ['A_B'] }, { kind: 'union', sets: ['A', 'B'] }], items: [{ sets: ['A', 'B'], text: 'in' }] });
  });
});
