// Builds the game as one self-contained HTML file that opens by double-clicking it:
// no server, no internet. Run `npm run build:offline`; the file lands in play/.
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Puts the built script and stylesheet inside the HTML page, so nothing is loaded from disk. */
function inlineEverything(): Plugin {
  return {
    name: 'inline-everything',
    enforce: 'post',
    // Last of all, after Vite has filled in its own placeholders in the code.
    generateBundle: { order: 'post', handler(_opts, bundle) {
      const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
      if (!html || html.type !== 'asset') return;
      let page = String(html.source);
      for (const [name, file] of Object.entries(bundle)) {
        if (file.type === 'chunk' && file.isEntry) {
          const tag = new RegExp(`<script[^>]*src="[^"]*${escape(name)}"[^>]*></script>`);
          // A plain function call keeps "</script>" inside the code from ending the tag early.
          const code = file.code.replace(/<\/script/gi, '<\\/script');
          page = page.replace(tag, () => `<script type="module">\n${code}\n</script>`);
          delete bundle[name];
        } else if (file.type === 'asset' && name.endsWith('.css')) {
          const tag = new RegExp(`<link[^>]*href="[^"]*${escape(name)}"[^>]*>`);
          page = page.replace(tag, () => `<style>\n${String(file.source)}\n</style>`);
          delete bundle[name];
        }
      }
      // The page travels on its own, so the notice for the one library inside it travels with it.
      const three = readFileSync(new URL('./node_modules/three/LICENSE', import.meta.url), 'utf8').replace(/--/g, '- -');
      page = page.replace(/<!doctype html>/i, (m) => `${m}\n<!--\nSteel & Steam 3D. MIT License, see https://github.com/jeprahsbot/steel-and-steam-3d\n\nThis page includes three.js (https://threejs.org), used under the MIT License:\n\n${three}\n-->`);
      html.source = page;
      html.fileName = 'Steel and Steam 3D.html';
    } },
  };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export default defineConfig({
  base: './',
  plugins: [inlineEverything()],
  build: {
    outDir: 'play',
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
