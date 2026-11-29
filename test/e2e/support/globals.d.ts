// What the test pages put on `window`, for code passed to page.evaluate().
import type * as Library from '../../../src/index';
import type * as Harness from './harness';

declare global {
  interface Window {
    mermaid: {
      run(options?: object): Promise<void>;
      render(id: string, text: string, container?: Element): Promise<{ svg: string; bindFunctions?: (el: Element) => void }>;
      initialize(config: object): void;
      init(config?: object, nodes?: unknown, callback?: (id: string) => void): Promise<void>;
      mermaidAPI: { getConfig(): Record<string, unknown>; getSiteConfig(): Record<string, unknown> };
    };
    mermaidStepper: typeof Library;
    __T: typeof Harness;
    events: { type: string; id: string; detail: Record<string, unknown> }[];
    done?: boolean;
    failure?: string;
    [key: string]: unknown;
  }
}

export {};
