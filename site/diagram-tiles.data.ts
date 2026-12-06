// The tiles under the hero of the home page, read at build time (see .vitepress/diagram-tiles.ts).
import { defineLoader } from 'vitepress';
import { loadTiles, type DiagramTile } from './.vitepress/diagram-tiles.ts';

export type { DiagramTile };

declare const data: DiagramTile[];
export { data };

export default defineLoader({
  watch: ['../examples/*.mmd', './examples/*.mmd'],
  load: (): DiagramTile[] => loadTiles(),
});
