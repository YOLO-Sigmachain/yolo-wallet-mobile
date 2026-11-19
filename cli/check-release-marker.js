// Refuses native packaging of a web build that is not for release.
//
// apps/wallet/vite.config.ts writes YOLO_NOT_FOR_RELEASE into the web build
// output when YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1 was used (placeholder or
// non-https mainnet node URL). This script exits non-zero while that file
// exists. It runs before `cap sync` and before electron-builder.
//
// Usage: node cli/check-release-marker.js [distDir]
// distDir defaults to apps/wallet/dist.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const MARKER = 'YOLO_NOT_FOR_RELEASE';
const repoDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.resolve(
  process.argv[2] ?? path.join(repoDir, 'apps', 'wallet', 'dist'),
);
const marker = path.join(distDir, MARKER);

if (fs.existsSync(marker)) {
  console.error(
    `Refusing to package: ${marker} exists.\n` +
      'This web build was made with YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1 and is not for release.\n' +
      'Set a real https mainnet node URL in packages/utils/src/network/config.ts and rebuild without the opt-in.',
  );
  process.exit(1);
}
