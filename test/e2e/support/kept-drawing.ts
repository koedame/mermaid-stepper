import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { ROOT } from './fixtures';

const FOLDER = process.env.MS_BASELINE_CACHE;

export function hashOf(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

const fileHashes = new Map<string, string>();

function fileHash(file: string): string {
  let hash = fileHashes.get(file);
  if (hash === undefined) {
    hash = createHash('sha256').update(readFileSync(path.join(ROOT, file))).digest('hex');
    fileHashes.set(file, hash);
  }
  return hash;
}

function versionOf(pkg: string): string {
  return (JSON.parse(readFileSync(path.join(ROOT, 'node_modules', pkg, 'package.json'), 'utf8')) as { version: string }).version;
}

export interface KeepOptions<T, S> {
  page: Page;
  mermaid: string;
  kind: string;
  inputs: unknown;
  files: string[];
  draw: () => Promise<T>;
  summarize: (drawing: T) => S;
}

export interface KeptDrawing<T, S> {
  summary: S;
  drawn: T | null;
}

export async function keepDrawing<T, S>(o: KeepOptions<T, S>): Promise<KeptDrawing<T, S>> {
  const drawNow = async (): Promise<KeptDrawing<T, S>> => {
    const drawn = await o.draw();
    return { summary: o.summarize(drawn), drawn };
  };
  if (!FOLDER) return drawNow();
  const key = hashOf(
    JSON.stringify({
      kind: o.kind,
      inputs: o.inputs,
      mermaid: versionOf(o.mermaid),
      playwright: versionOf('@playwright/test'),
      browser: o.page.context().browser()?.version() ?? null,
      machine: process.env.ImageVersion ?? process.platform,
      files: o.files.map((f) => [f, fileHash(f)]),
    }),
  );
  const kept = path.join(FOLDER, `${key}.json`);
  try {
    return { summary: JSON.parse(readFileSync(kept, 'utf8')) as S, drawn: null };
  } catch {
    const made = await drawNow();
    const halfway = `${kept}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(halfway, JSON.stringify(made.summary));
    renameSync(halfway, kept);
    return made;
  }
}
