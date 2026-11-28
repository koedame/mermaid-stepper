/*
 * The drop-in entry: `import mermaid from 'mermaid-stepper/mermaid'` gives the Mermaid you
 * installed, with mermaid-stepper already attached. It is the same object as `import mermaid
 * from 'mermaid'`.
 */
import mermaid from 'mermaid';
import { install } from './index.js';

install(mermaid);

export default mermaid;
