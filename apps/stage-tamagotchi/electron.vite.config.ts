import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { env } from 'node:process'

import VueI18n from '@intlify/unplugin-vue-i18n/vite'
import templateCompilerOptions from '@tresjs/core/template-compiler-options'
import Vue from '@vitejs/plugin-vue'
import UnoCss from 'unocss/vite'
import Info from 'unplugin-info/vite'
import Yaml from 'unplugin-yaml/vite'
import Inspect from 'vite-plugin-inspect'
import VitePluginVueDevTools from 'vite-plugin-vue-devtools'
import Layouts from 'vite-plugin-vue-layouts'
import VueMacros from 'vue-macros/vite'
import VueRouter from 'vue-router/vite'

import { paraformerBilingualZhEn, xAsrBilingualZhEnInt8, zipformerMultilingual } from '@proj-airi/provider-inference/sherpaw-transcription/models'
import { Download } from '@proj-airi/unplugin-fetch'
import { DownloadLive2DSDK } from '@proj-airi/unplugin-live2d-sdk'
import { Sherpaw } from '@proj-airi/vite-plugin-sherpaw'
import { defineConfig } from 'electron-vite'

const stageUIAssetsRoot = resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-ui', 'src', 'assets'))
const sharedCacheDir = resolve(join(import.meta.dirname, '..', '..', '.cache'))
const sherpawModels = [paraformerBilingualZhEn, zipformerMultilingual, xAsrBilingualZhEnInt8]

function bongSourceAliases() {
  if (env.BONG_DEV_SOURCE_LINKS !== 'true')
    return []
  const packagesRoot = resolve(import.meta.dirname, '..', '..', 'packages')
  const aliases: { find: RegExp, replacement: string }[] = []
  for (const folder of readdirSync(packagesRoot, { withFileTypes: true })) {
    if (!folder.isDirectory())
      continue
    const packageRoot = join(packagesRoot, folder.name)
    const manifestPath = join(packageRoot, 'package.json')
    if (!existsSync(manifestPath))
      continue
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (typeof manifest.name !== 'string' || !manifest.name.startsWith('@proj-airi/'))
      continue
    if (['@proj-airi/stage-ui', '@proj-airi/stage-pages', '@proj-airi/stage-shared'].includes(manifest.name))
      continue
    const exports = typeof manifest.exports === 'string' ? { '.': manifest.exports } : manifest.exports
    if (!exports || typeof exports !== 'object')
      continue
    for (const [key, target] of Object.entries(exports)) {
      if (typeof target !== 'string' || !target.startsWith('./src/'))
        continue
      const specifier = manifest.name + (key === '.' ? '' : key.slice(1))
      if (!/^[a-zA-Z0-9@/_.\-*]+$/.test(specifier))
        continue
      const absolute = resolve(packageRoot, target).replaceAll('\\', '/')
      const pattern = specifier.replaceAll('.', '[.]').replaceAll('*', '(.*)')
      aliases.push({ find: new RegExp('^' + pattern + '$'), replacement: absolute.replace('*', '$1') })
    }
  }
  return aliases.sort((a, b) => Number(a.find.source.includes('(.*)')) - Number(b.find.source.includes('(.*)')) || b.find.source.length - a.find.source.length)
}

// Sherpaw's generated Emscripten fallback points at dist/asr.wasm,
 // but the package ships dist/prebuilt/asr.wasm. Rewrite only that fallback
 // before Vite resolves asset URLs, including worker builds.
function bongSherpawWasmFallback() {
  return {
    name: 'bong:sherpaw-wasm-fallback',
    enforce: 'pre' as const,
    apply: 'build' as const,
    transform(code: string, id: string) {
      const file = id.replaceAll('\\', '/').split('?')[0]
      if (!/\/@sherpaw\/asr\/dist\/asr-[^/]+\.js$/.test(file)) return
      const fixed = code.replace(/new URL\((["'])asr\.wasm\1,\s*import\.meta\.url\)/g, 'new URL("./prebuilt/asr.wasm", import.meta.url)')
      return fixed === code ? undefined : { code: fixed, map: null }
    },
  }
}

export default defineConfig({
  main: {
    build: {
      externalizeDeps: {
        include: [
          // Native modules that have `__dirname` usages. Externalize to avoid bundling
          // them into ESM and causing issues in runtime.
          'electron-click-drag-plugin',
          'uiohook-napi',
          '@auv-js/cli',
          '@auv-js/sdk',
          '@xsai-apple-speech/transcription-native',
          '@xsai-apple-vision/vision-native',
        ],
      },
    },
    plugins: [
      {
        // To replace `build.rolldownOptions`, as electron-vite still uses the deprecated
        // `rollupOptions`, using `rollupOptions` and `rolldownOptions` at the same
        // time may lead to unexpected merge results. Using `rollupOptions` to manipulate
        // `manualChunks` also did not work. Therefore, it was transformed into a plugin
        // declaration with the recommended `codeSplitting` option.
        name: 'manual-chunks',
        outputOptions(options) {
          options.codeSplitting = {
            groups: [
              {
                name(moduleId) {
                  // https://github.com/lobehub/lobehub/blob/6ecba929b738e1259e15d17e7643941e015324ee/apps/desktop/electron.vite.config.ts#L54
                  // Prevent debug package from being bundled into index.js to avoid side-effect pollution
                  if (moduleId.includes('node_modules/debug')) {
                    return 'vendor-debug'
                  }
                },
              },
              {
                name(moduleId) {
                  // https://github.com/lobehub/lobehub/blob/6ecba929b738e1259e15d17e7643941e015324ee/apps/desktop/electron.vite.config.ts#L54
                  // Prevent debug package from being bundled into index.js to avoid side-effect pollution
                  if (moduleId.includes('node_modules/h3')) {
                    return 'vendor-h3'
                  }
                },
              },
            ],
          }

          return options
        },
      },
      Info(),
    ],

    resolve: {
      alias: {
        '@proj-airi/i18n': resolve(join(import.meta.dirname, '..', '..', 'packages', 'i18n', 'src')),
        '@proj-airi/server-runtime/server': resolve(join(import.meta.dirname, '..', '..', 'packages', 'server-runtime', 'src', 'server', 'index.ts')),
        '@proj-airi/server-runtime': resolve(join(import.meta.dirname, '..', '..', 'packages', 'server-runtime', 'src', 'index.ts')),
      },
    },
  },

  preload: {
    build: {
      lib: {
        entry: {
          'index': resolve(join(import.meta.dirname, 'src', 'preload', 'index.ts')),
          'beat-sync': resolve(join(import.meta.dirname, 'src', 'preload', 'beat-sync.ts')),
        },
      },
    },

    plugins: [],
  },

  renderer: {
    // Thanks to [@Maqsyo](https://github.com/Maqsyo)
    // https://github.com/alex8088/electron-vite/issues/99#issuecomment-1862671727
    base: './',

    experimental: {
      renderBuiltUrl(filename, { type }) {
        if (type === 'asset' && /^assets\/preload(?:\.js)?-[\w-]+\.(?:data|metadata)$/.test(filename))
          return `airi-sherpaw://assets/${filename.slice('assets/'.length)}`
      },
    },

    build: {
      rolldownOptions: {
        input: {
          'main': resolve(join(import.meta.dirname, 'src', 'renderer', 'index.html')),
          'beat-sync': resolve(join(import.meta.dirname, 'src', 'renderer', 'beat-sync.html')),
        },
      },
    },

    optimizeDeps: {
      // On Windows/exFAT, avoid Rolldown dependency scanning of workspace source packages.
      noDiscovery: true,
      // Prebundle the CJS dependency imported by @moeru/eventa.
      include: ['picomatch', 'extend', 'localforage', 'html2canvas', 'url', '@pixi/utils', 'eventemitter3', 'debug', 'jszip'],
      exclude: [
        // Internal Packages
        '@proj-airi/stage-ui/*',
        '@proj-airi/drizzle-duckdb-wasm',
        '@proj-airi/drizzle-duckdb-wasm/*',
        '@proj-airi/electron-screen-capture',

        // Static Assets: Models, Images, etc.
        'src/renderer/public/assets/*',

        // Live2D SDK
        '@framework/live2dcubismframework',
        '@framework/math/cubismmatrix44',
        '@framework/type/csmvector',
        '@framework/math/cubismviewmatrix',
        '@framework/cubismdefaultparameterid',
        '@framework/cubismmodelsettingjson',
        '@framework/effect/cubismbreath',
        '@framework/effect/cubismeyeblink',
        '@framework/model/cubismusermodel',
        '@framework/motion/acubismmotion',
        '@framework/motion/cubismmotionqueuemanager',
        '@framework/type/csmmap',
        '@framework/utils/cubismdebug',
        '@framework/model/cubismmoc',
      ],
    },

    resolve: {
      alias: [
        ...bongSourceAliases(),
        { find: '@proj-airi/server-sdk', replacement: resolve(join(import.meta.dirname, '..', '..', 'packages', 'server-sdk', 'src')) },
        { find: '@proj-airi/i18n', replacement: resolve(join(import.meta.dirname, '..', '..', 'packages', 'i18n', 'src')) },
        // NOTICE: the @proj-airi/stage-ui alias resolves to a directory; rolldown
        // concatenates sub-paths without a file extension, so bare .ts files at the
        // stores/ root (e.g. mcp-tool-bridge.ts) are not found.  Add explicit aliases
        // for each such file that the renderer imports from @proj-airi/stage-ui.
        { find: '@proj-airi/stage-ui/stores/mcp-tool-bridge', replacement: resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-ui', 'src', 'stores', 'mcp-tool-bridge.ts')) },
        { find: '@proj-airi/stage-ui', replacement: resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-ui', 'src')) },
        { find: '@proj-airi/stage-pages', replacement: resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-pages', 'src')) },
        { find: '@proj-airi/stage-shared', replacement: resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-shared', 'src')) },
      ],
    },

    server: {
      // Bind explicitly to IPv4 so Electron reloads never resolve localhost to an
      // address family that Vite is not listening on during local Windows development.
      host: '127.0.0.1',
      fs: {
        // To mute errors like:
        //   The request id ".../node_modules/@fontsource/sniglet/files/sniglet-latin-400-normal.woff" is outside of Vite serving allow list.
        //
        // See: https://vite.dev/config/server-options#server-fs-strict
        strict: false,
      },
      warmup: {
        clientFiles: [
          `${resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-ui', 'src'))}/*.vue`,
          `${resolve(join(import.meta.dirname, '..', '..', 'packages', 'stage-pages', 'src'))}/*.vue`,
        ],
      },
    },

    worker: {
      plugins: () => [bongSherpawWasmFallback()],
      format: 'es',
      rollupOptions: {
        output: {
          inlineDynamicImports: false,
        },
      },
    },

    plugins: [
      bongSherpawWasmFallback(),
      Info(),

      {
        name: 'proj-airi:defines',
        config(ctx) {
          const define: Record<string, any> = {
            'import.meta.env.RUNTIME_ENVIRONMENT': '\'electron\'',
          }
          if (ctx.mode === 'development') {
            define['import.meta.env.URL_MODE'] = '\'server\''
          }
          if (ctx.mode === 'production') {
            define['import.meta.env.URL_MODE'] = '\'file\''
          }

          return { define }
        },
      },

      Inspect(),

      Yaml(),

      VueMacros({
        plugins: {
          vue: Vue({
            include: [/\.vue$/, /\.md$/],
            ...templateCompilerOptions,
          }),
          vueJsx: false,
        },
        betterDefine: false,
      }),

      VueRouter({
        dts: resolve(import.meta.dirname, 'src/renderer/typed-router.d.ts'),
        routesFolder: [
          {
            src: resolve(import.meta.dirname, '..', '..', 'packages', 'stage-pages', 'src', 'pages'),
            exclude: base => [
              ...base,
              '**/settings/account/index.vue',
              '**/settings/connection/index.vue',
              '**/settings/data/index.vue',
              '**/settings/models/index.vue',
              '**/settings/system/general.vue',
              '**/settings/modules/mcp.vue',
              '**/devtools/index.vue',
              '**/settings/index.vue',
            ],
          },
          resolve(import.meta.dirname, 'src', 'renderer', 'pages'),
        ],
        exclude: ['**/components/**'],
      }),

      VitePluginVueDevTools(),

      // https://github.com/JohnCampionJr/vite-plugin-vue-layouts
      Layouts({
        layoutsDirs: [
          resolve(import.meta.dirname, '..', '..', 'packages', 'stage-layouts', 'src', 'layouts'),
          resolve(import.meta.dirname, 'src', 'renderer', 'layouts'),
        ],
        pagesDirs: [resolve(import.meta.dirname, 'src', 'renderer', 'pages')],
      }),

      UnoCss(),

      // https://github.com/intlify/bundle-tools/tree/main/packages/unplugin-vue-i18n
      VueI18n({
        runtimeOnly: true,
        compositionOnly: true,
        fullInstall: true,
      }),

      Sherpaw({
        models: sherpawModels,
        developmentModels: sherpawModels,
        // BÔNG ships the pinned Vietnamese Zipformer offline by default.
        // SHERPAW_BUNDLE_MODELS=true keeps the full upstream catalogue;
        // =false opts out explicitly for a lightweight distribution build.
        bundledModels: env.SHERPAW_BUNDLE_MODELS === 'true'
          ? sherpawModels
          : env.SHERPAW_BUNDLE_MODELS === 'false'
            ? []
            : [zipformerMultilingual],
        cacheDir: sharedCacheDir,
      }),
      DownloadLive2DSDK(),
      Download('https://dist.ayaka.moe/live2d-models/hiyori_free_zh.zip', 'hiyori_free_zh.zip', 'live2d/models', { parentDir: stageUIAssetsRoot, cacheDir: sharedCacheDir }),
      Download('https://dist.ayaka.moe/live2d-models/hiyori_pro_zh.zip', 'hiyori_pro_zh.zip', 'live2d/models', { parentDir: stageUIAssetsRoot, cacheDir: sharedCacheDir }),
      Download('https://dist.ayaka.moe/vrm-models/VRoid-Hub/AvatarSample-A/AvatarSample_A.vrm', 'AvatarSample_A.vrm', 'vrm/models/AvatarSample-A', { parentDir: stageUIAssetsRoot, cacheDir: sharedCacheDir }),
      Download('https://dist.ayaka.moe/vrm-models/VRoid-Hub/AvatarSample-B/AvatarSample_B.vrm', 'AvatarSample_B.vrm', 'vrm/models/AvatarSample-B', { parentDir: stageUIAssetsRoot, cacheDir: sharedCacheDir }),
    ],
  },
})
