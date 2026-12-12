import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

export default defineConfig({
  output: 'server',
  adapter: node({ mode: 'standalone' }),
  server: {
    host: '127.0.0.1',
    allowedHosts: ['astrologue.itztlacoliuhqui.org', 'grimoire.madeofpeople.org', 'grimoire.hugewitch.com']
  },
  vite: {
    server: {
      strictPort: true
    }
  }
});
