import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Google sign-in only accepts origins listed in the OAuth client, so the port is fixed.
  server: { host: 'localhost', port: 5180, strictPort: true },
  preview: { host: 'localhost', port: 5181, strictPort: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
});
