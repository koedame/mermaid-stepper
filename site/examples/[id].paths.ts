// One page per example, at /examples/<id>: its title and claim, the diagram and its source.
import { loadExamples } from '../.vitepress/examples.ts';

export default {
  watch: ['../../examples/*.mmd', './*.mmd'],
  paths() {
    const examples = loadExamples();
    return examples.map((e, i) => ({
      // The links at the foot of the page go through the gallery in its order.
      params: {
        id: e.id,
        title: e.title,
        claim: e.claim,
        prev: i === 0 ? { text: 'Gallery', link: '/examples/' } : { text: examples[i - 1]!.title, link: `/examples/${examples[i - 1]!.id}` },
        next: i === examples.length - 1 ? { text: 'Playground', link: '/playground' } : { text: examples[i + 1]!.title, link: `/examples/${examples[i + 1]!.id}` },
      },
      content: `# ${e.title.replace(/</g, '&lt;')}\n\n<ExamplePage id="${e.id}" />\n\n\`\`\`mermaid\n${e.source}\n\`\`\`\n`,
    }));
  },
};
