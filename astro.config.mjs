// @ts-check
import cloudflare from '@astrojs/cloudflare';
import solid from '@astrojs/solid-js';
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://golf.zander.wtf',
  integrations: [solid()],
  adapter: cloudflare(),
  // No Astro sessions here. Without this, the adapter adds a SESSION KV
  // binding for the API route and the deploy tries to create its namespace.
  session: false,
  vite: {
    plugins: [
      // ponytail: vite-plugin-solid 2.11.14 sets the dependency scan to
      // `jsx: 'preserve'`, and Rolldown then fails to parse the JSX it kept,
      // so Vite skips pre-bundling. This runs after it and puts the default
      // back. The scan only reads imports, so the runtime it picks is harmless.
      // Delete when vite-plugin-solid fixes it.
      {
        name: 'fix-solid-dep-scan',
        enforce: 'post',
        config: () => ({ optimizeDeps: { rolldownOptions: { transform: { jsx: 'react-jsx' } } } }),
      },
    ],
  },
});
