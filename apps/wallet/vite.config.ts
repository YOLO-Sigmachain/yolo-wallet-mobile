import react from '@vitejs/plugin-react';

import fs from 'fs';
import { fileURLToPath } from 'url';
import { defineConfig, Plugin } from 'vite';
import mkcert from 'vite-plugin-mkcert';
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import wasm from 'vite-plugin-wasm';

// import topLevelAwait from 'vite-plugin-top-level-await';

// Release guard. The YOLO mainnet default node URL is a placeholder
// (MAINNET_NODE_URL_PLACEHOLDER in packages/utils/src/network/config.ts).
// A production bundle fails to build when it still contains the placeholder,
// when the mainnet default node URL is not https:, or when the mainnet
// genesisHeaderId (the node identity check) is not set, unless
// YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1 is set. With that opt-in the build
// only warns and writes a YOLO_NOT_FOR_RELEASE file into dist;
// cli/check-release-marker.js refuses native packaging while it exists.
const MAINNET_NODE_PLACEHOLDER_HOST = 'yolo-mainnet-node-not-set.invalid';
const NOT_FOR_RELEASE_MARKER = 'YOLO_NOT_FOR_RELEASE';
const CHAIN_CONFIG_FILE = fileURLToPath(
  new URL('../../packages/utils/src/network/config.ts', import.meta.url),
);

// Reads YOLO_MAINNET.defaultNodeUrl from the chain config source: either a
// string literal or the name of an exported string constant.
const readMainnetDefaultNodeUrl = (): string | undefined => {
  const source = fs.readFileSync(CHAIN_CONFIG_FILE, 'utf-8');
  const block = source.match(
    /export const YOLO_MAINNET\b[^=]*=\s*\{([\s\S]*?)\};/,
  );
  const value = block?.[1].match(/defaultNodeUrl:\s*([^,\n]+),/)?.[1].trim();
  if (!value) return undefined;
  const literal = value.match(/^'([^']*)'$/);
  if (literal) return literal[1];
  return source.match(
    new RegExp(`export const ${value}\\s*=\\s*'([^']*)'`),
  )?.[1];
};

// Reads YOLO_MAINNET.genesisHeaderId from the chain config source: a string
// literal or the name of an exported string constant. Undefined when unset
// or not a 64-character hex id.
export const readMainnetGenesisHeaderId = (
  source: string = fs.readFileSync(CHAIN_CONFIG_FILE, 'utf-8'),
): string | undefined => {
  const block = source.match(
    /export const YOLO_MAINNET\b[^=]*=\s*\{([\s\S]*?)\};/,
  );
  const value = block?.[1]
    .match(/^\s*genesisHeaderId:\s*([^,\n]+),/m)?.[1]
    .trim();
  if (!value) return undefined;
  const literal = value.match(/^'([^']*)'$/);
  const id = literal
    ? literal[1]
    : source.match(new RegExp(`export const ${value}\\s*=\\s*'([^']*)'`))?.[1];
  return id && /^[0-9a-f]{64}$/.test(id) ? id : undefined;
};

const isHttps = (url: string | undefined) => {
  try {
    return url !== undefined && new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
};

export const mainnetNodeGuard = (
  readGenesisHeaderId: () => string | undefined = readMainnetGenesisHeaderId,
): Plugin => ({
  name: 'yolo-mainnet-node-guard',
  apply: 'build',
  generateBundle(_options, bundle) {
    const allowPlaceholder =
      process.env.YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE === '1';
    const problems: Array<string> = [];
    const files = Object.values(bundle)
      .filter(
        (item) =>
          item.type === 'chunk' &&
          item.code.includes(MAINNET_NODE_PLACEHOLDER_HOST),
      )
      .map((item) => item.fileName);
    if (files.length > 0) {
      problems.push(
        `YOLO mainnet default node URL is still the placeholder ` +
          `${MAINNET_NODE_PLACEHOLDER_HOST} (in ${files.join(', ')}).`,
      );
    }
    const mainnetNodeUrl = readMainnetDefaultNodeUrl();
    if (!isHttps(mainnetNodeUrl)) {
      problems.push(
        `YOLO mainnet default node URL is not https: (${mainnetNodeUrl ?? 'not found in ' + CHAIN_CONFIG_FILE}).`,
      );
    }
    if (readGenesisHeaderId() === undefined) {
      problems.push(
        'YOLO mainnet genesisHeaderId is not set, so the wallet can not check that its node is a YOLO node.',
      );
    }
    if (allowPlaceholder) {
      this.emitFile({
        type: 'asset',
        fileName: NOT_FOR_RELEASE_MARKER,
        source:
          'Built with YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1. Not for release.\n',
      });
    }
    if (problems.length === 0) return;
    const message =
      problems.join(' ') +
      ' Set a real https node URL and genesisHeaderId in packages/utils/src/network/config.ts before a release.';
    if (allowPlaceholder) {
      this.warn(message);
      return;
    }
    this.error(
      message +
        ' To build anyway (not for release), set YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1.',
    );
  },
});

// https://vitejs.dev/config/

export default defineConfig({
  server: { https: {} }, // Not needed for Vite 5+
  build: {
    minify: false,
    target: 'es2022',
  },
  plugins: [
    mainnetNodeGuard(),
    react(),
    wasm(),
    mkcert(),
    nodePolyfills({
      globals: {
        Buffer: true,
        global: true,
        process: true,
      },
      protocolImports: true,
    }),
  ],
  optimizeDeps: {
    include: ['crypto-js'],
  },
  resolve: {
    alias: [{ find: '@', replacement: '/src' }],
  },
  esbuild: {
    keepNames: true,
    minifySyntax: false,
    minifyIdentifiers: false,
  },
});
