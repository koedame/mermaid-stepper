// Used only by the test build whose parser fails on sources that contain `window.__msFail.parse`.
import { parse as realParse } from '../../../src/script/parse.js';
import { failOn } from './failing-on-demand.js';

export * from '../../../src/script/parse.js';

export function parse(source: string): ReturnType<typeof realParse> {
  const marker = failOn().parse;
  if (marker !== undefined && typeof source === 'string' && source.includes(marker)) throw new Error('reading the script failed (test build)');
  return realParse(source);
}
