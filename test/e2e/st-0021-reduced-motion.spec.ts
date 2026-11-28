import { test, expect, waitForDiagrams } from './support/fixtures';
import { scriptPage } from './support/pages';
import { FAST, withOptions } from './support/examples';

test.use({ colorScheme: 'light' });

for (const [name, source] of FAST) {
  test(`ST-0021: when reduced motion is on, Next and Play show only finished positions and a "mode play" diagram does not start by itself (${name})`, async ({ page, site }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await site.open(scriptPage({ diagrams: [source, withOptions(source, 'mode play')], harness: true }));
    await waitForDiagrams(page);

    const samples = await page.evaluate(async () => {
      (document.querySelector('#d1 [data-ms-part="next"]') as HTMLButtonElement).click();
      const out: string[] = [];
      for (let i = 0; i < 20; i++) {
        out.push(JSON.stringify(window.__T.items('#d1')));
        await new Promise((r) => setTimeout(r, 50));
      }
      return out;
    });
    const finished = await page.evaluate(() => { window.mermaidStepper.players[0]!.goto(1, 1); return JSON.stringify(window.__T.items('#d1')); });
    expect(new Set(samples)).toEqual(new Set([finished]));

    const seen = await page.evaluate(async () => {
      const p = window.mermaidStepper.players[0]!;
      const wrap = document.getElementById('wrap') as HTMLElement;
      const frames: { step: number; t: number }[] = [];
      wrap.addEventListener('mermaid-stepper:step', (e) => {
        if ((e.target as HTMLElement).id === 'd1') frames.push({ step: (e as CustomEvent).detail.step, t: p.state.t });
      });
      p.play();
      while (p.state.playing) await new Promise((r) => setTimeout(r, 50));
      return { frames, end: { ...p.state } };
    });
    expect(seen.frames.every((f) => f.t === 1)).toBe(true);
    expect(seen.frames.map((f) => f.step)).toEqual(Array.from({ length: seen.end.total - 1 }, (_, i) => i + 2));
    expect(seen.end).toMatchObject({ step: seen.end.total, t: 1, playing: false });

    // Give the diagram that writes "mode play" five seconds on a clock the test moves: it still does not start.
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    await page.clock.runFor(5000);
    expect(await page.evaluate(() => ({ ...window.mermaidStepper.players[1]!.state }))).toMatchObject({ step: 0, playing: false });
  });
}
