// Used only by the test build that checks what happens when reading the diagram fails.
export * from '../../../src/diagram/read.js';

export function readDiagram(): never {
  throw new Error('reading the diagram failed (test build)');
}
