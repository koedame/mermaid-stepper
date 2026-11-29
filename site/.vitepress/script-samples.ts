// Lines of Mermaid sources and how the script colours mark them, one letter for each character:
// D directive, I item ID, N node ID, W arrow or event word, V value, S name of a step, T text, C comment,
// "." a character the script colours leave alone (Mermaid's own colours, if any), and a space for a space.
// The Node tests check the playground's colouring (highlightLines) against them, and the build checks the
// code blocks' (script-colours.ts).
import type { Kind } from './theme/script-highlight.js';

export const MARK_LETTERS: Record<Kind, string> = { directive: 'D', item: 'I', node: 'N', word: 'W', value: 'V', name: 'S', text: 'T', comment: 'C' };

/** The marks of `line`, given the kind of each of its characters (by its index in the string). */
export function marksOf(line: string, kindAt: (index: number) => Kind | null): string {
  let out = '';
  for (let k = 0; k < line.length; k++) {
    const kind = kindAt(k);
    out += /\s/.test(line[k] as string) ? ' ' : kind === null ? '.' : MARK_LETTERS[kind];
  }
  return out;
}

export interface Sample {
  name: string;
  /** Each line of the source, with its marks under it. */
  lines: [line: string, marks: string][];
}

export const SAMPLES: Sample[] = [
  {
    name: 'Each directive, and each form of event after @do',
    lines: [
      ['flowchart LR',
       '......... ..'],
      ['  %% @title A queue in front of a worker',
       '  DD DDDDDD T TTTTT TT TTTTT TT T TTTTTT'],
      ['  %% @claim Requests wait in the queue while the worker is busy',
       '  DD DDDDDD TTTTTTTT TTTT TT TTT TTTTT TTTTT TTT TTTTTT TT TTTT'],
      ['  %% @item A Request tone=2 at=src w=80',
       '  DD DDDDD I TTTTTTT WWWWWV WWWNNN WWVV'],
      ['  %% @item B a=b xtone=1 tone=',
       '  DD DDDDD I TTT TTTTTTT WWWWW'],
      ['  %% @cap q 2',
       '  DD DDDD N V'],
      ['  %% @cap w',
       '  DD DDDD N'],
      ['  %% @note w idle',
       '  DD DDDDD N TTTT'],
      ['  %% @legend item A request',
       '  DD DDDDDDD WWWW T TTTTTTT'],
      ['  %% @legend slot off',
       '  DD DDDDDDD WWWW VVV'],
      ['  %% @option mode play',
       '  DD DDDDDDD WWWW VVVV'],
      ['  %% @beat Second round',
       '  DD DDDDD TTTTTT TTTTT'],
      ['  %% @step Arrive: request A joins the queue',
       '  DD DDDDD SSSSSSW TTTTTTT T TTTTT TTT TTTTT'],
      ['  %% @step Go',
       '  DD DDDDD SS'],
      ['  %% @step 到着：A が並ぶ',
       '  DD DDDDD SSWT TTT'],
      ['  %% @step',
       '  DD DDDDD'],
      ['  %% @dur 1.5',
       '  DD DDDD VVV'],
      ['  %% @do A src -> q',
       '  DD DDD I NNN WW N'],
      ['  %% @do A -> w',
       '  DD DDD I WW N'],
      ['  %% @do A q -> w not x y',
       '  DD DDD I N WW N WWW N N'],
      ['  %% @do A ~> w',
       '  DD DDD I WW N'],
      ['  %% @do A q ~> w -> done',
       '  DD DDD I N WW N WW NNNN'],
      ['  %% @do A at src',
       '  DD DDD I WW NNN'],
      ['  %% @do A copy B -> done',
       '  DD DDD I WWWW I WW NNNN'],
      ['  %% @do A end',
       '  DD DDD I WWW'],
      ['  %% @do A lost',
       '  DD DDD I WWWW'],
      ['  %% @do A = Paid',
       '  DD DDD I W TTTT'],
      ['  %% @do A tone 3',
       '  DD DDD I WWWW V'],
      ['  %% @do A ok',
       '  DD DDD I WW'],
      ['  %% @do A clear',
       '  DD DDD I WWWWW'],
      ['  %% @do busy w 2 working…',
       '  DD DDD WWWW N V TTTTTTTT'],
      ['  %% @do busy w working',
       '  DD DDD WWWW N TTTTTTT'],
      ['  %% @do flag w',
       '  DD DDD WWWW N'],
      ['  %% @do flag w ok',
       '  DD DDD WWWW N WW'],
      ['  %% @do note w waiting for B',
       '  DD DDD WWWW N TTTTTTT TTT T'],
      ['  %% @do note w -',
       '  DD DDD WWWW N W'],
      ['%%@step No space',
       'DDDDDDD SS SSSSS'],
    ],
  },
  {
    name: 'Lines that are not script lines, and script lines that cannot be read',
    lines: [
      ['flowchart LR',
       '......... ..'],
      ['  a --> b %% @do A a -> b',
       '  . ... . .. ... . . .. .'],
      ['  %% memo',
       '  CC CCCC'],
      ['  %%',
       '  CC'],
      ['  %% @todo later',
       '  CC CCCCC CCCCC'],
      ['  %% @step:Go',
       '  CC CCCCCCCC'],
      ['  %% @title %%{init: {}}%%',
       '  CC CCCCCC CCCCCCCC CCCCC'],
      ['  %% @do A',
       '  DD DDD C'],
      ['  %% @do A -> b c',
       '  DD DDD C CC C C'],
      ['  %% @cap q 1 2',
       '  DD DDDD C C C'],
      ['  %% @legend wobble x',
       '  DD DDDDDDD CCCCCC C'],
      ['  %% @option speeed 2',
       '  DD DDDDDDD CCCCCC C'],
      ['  %%{init: {"theme": "dark"}}%%',
       '  CCCCCCCC CCCCCCCCC CCCCCCCCCC'],
    ],
  },
  {
    name: 'The front matter, which is YAML',
    lines: [
      ['---',
       '...'],
      ['title: A queue',
       '...... . .....'],
      ['%% @title In the front matter',
       '.. ...... .. ... ..... ......'],
      ['---',
       '...'],
      ['flowchart LR',
       '......... ..'],
      ['  a --> b',
       '  . ... .'],
      ['  %% @step Go',
       '  DD DDDDD SS'],
    ],
  },
  {
    name: 'A diagram type that the highlighter of the code blocks has no grammar for',
    lines: [
      ['block-beta',
       '..........'],
      ['  a b',
       '  . .'],
      ['  %% @step Go: in a block diagram',
       '  DD DDDDD SSW TT T TTTTT TTTTTTT'],
      ['  %% @do A a -> b',
       '  DD DDD I N WW N'],
    ],
  },
];
