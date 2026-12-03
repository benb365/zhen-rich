import { defineConfig } from '@lynx-js/rspeedy'
import { pluginLynxConfig } from '@lynx-js/config-rsbuild-plugin'
import { pluginReactLynx } from '@lynx-js/react-rsbuild-plugin'

export default defineConfig({
  source: { entry: { main: './src/index.tsx' } },
  plugins: [pluginReactLynx({ engineVersion: '3.9' }), pluginLynxConfig({ enableMultiTouch: true })],
  environments: {
    lynx: { output: { distPath: { root: 'dist/native' } } },
    web: { output: { distPath: { root: 'dist/web' } } },
  },
})
