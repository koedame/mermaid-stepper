import { describe, expect, test } from 'vitest';
import { outsideRange } from '../../src/version.js';

const RANGE = '^11.16.1 || ^12.2.0';

describe('outsideRange', () => {
  test.each(['11.16.1', '11.17.2', '12.2.0', '12.4.0', '12.9.1', '12.5.0-beta.1'])('when the version is %s, which the range takes, it is inside', (version) => {
    expect(outsideRange(version, RANGE)).toBeNull();
  });

  test.each([
    ['13.0.0-beta.5', 13],
    ['13.0.0', 13],
    ['11.16.0', 11],
    ['12.1.9', 12],
    ['10.9.8', 10],
  ])('when the version is %s, which the range does not take, it names the major version %i', (version, major) => {
    expect(outsideRange(version, RANGE)).toBe(major);
  });

  test('when the version cannot be read, or the range uses more than caret comparators, nothing is said to be outside', () => {
    expect(outsideRange('latest', RANGE)).toBeNull();
    expect(outsideRange('13.0.0', '>=11')).toBeNull();
  });
});
