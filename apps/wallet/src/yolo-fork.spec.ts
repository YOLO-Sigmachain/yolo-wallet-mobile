import * as wasm from '@minotaur-ergo/ergo-lib';
import {
  APP_ID,
  APP_NAME,
  MAINNET_NODE_URL_PLACEHOLDER,
} from '@minotaur-ergo/utils';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

const WALLET_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
const REPO_DIR = path.resolve(WALLET_DIR, '..', '..');

// Upstream Minotaur dev fee / tip key (airdrop, SigmaUSD and consolidation
// implementor fee, console tip message). Kept as a public key so this file
// does not contain the address strings it searches for.
const UPSTREAM_DEV_PUBKEY =
  '037692a5cb31a95b30c6f0fc81f78110f76aa5dbf1dcee235b8c021b343978d7ec';

const devAddressForms = () => {
  const address = wasm.Address.from_public_key(
    Uint8Array.from(Buffer.from(UPSTREAM_DEV_PUBKEY, 'hex')),
  );
  return [
    address.to_base58(wasm.NetworkPrefix.Mainnet),
    address.to_base58(wasm.NetworkPrefix.Testnet),
    address.to_base58(wasm.NetworkPrefix.YoloMainnet),
    address.to_ergo_tree().to_base16_bytes(),
    UPSTREAM_DEV_PUBKEY,
  ];
};

const SOURCE_DIRS = [
  'apps/wallet/src',
  'apps/wallet/electron/src',
  'apps/api/src',
  'packages/utils/src',
  'packages/types/src',
  'packages/ergo-lib/src',
  'packages/http/src',
  'packages/electron/src',
];

const listFiles = (dir: string, out: Array<string> = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') listFiles(full, out);
    } else if (/\.(ts|tsx|js|mjs|cjs|json)$/.test(entry.name)) {
      if (!/\.spec\.ts$/.test(entry.name)) out.push(full);
    }
  }
  return out;
};

describe('no upstream dev fee address', () => {
  /**
   * @target No source file and no built bundle holds the upstream dev key
   * @scenario search every source file (and apps/wallet/dist if built) for
   * the key's Ergo, YOLO testnet and YOLO mainnet addresses, its ErgoTree
   * and the raw public key
   * @expect no match
   */
  it('is not in sources or the built bundle', () => {
    const forms = devAddressForms();
    const files = SOURCE_DIRS.flatMap((dir) =>
      listFiles(path.join(REPO_DIR, dir)),
    );
    files.push(...listFiles(path.join(WALLET_DIR, 'dist')));
    expect(files.length).toBeGreaterThan(100);
    const hits: Array<string> = [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf-8');
      for (const form of forms) {
        if (text.includes(form)) hits.push(`${file}: ${form}`);
      }
    }
    expect(hits).toEqual([]);
  });
});

describe('branding and app ids', () => {
  const read = (file: string) =>
    fs.readFileSync(path.join(WALLET_DIR, file), 'utf-8');
  const UPSTREAM_IDS = [
    'io.github.minotaur_ergo.minotaur',
    'ml.minotaur.wallet',
  ];

  /**
   * @target Every platform uses the app id from the chain config
   */
  it('uses APP_ID on Android, iOS, Electron and Capacitor', () => {
    const files: Array<[string, RegExp]> = [
      ['capacitor.config.ts', /appId: '([^']+)'/g],
      ['electron/capacitor.config.ts', /appId: '([^']+)'/g],
      ['electron/electron-builder.config.json', /"appId": "([^"]+)"/g],
      ['android/app/build.gradle', /(?:namespace|applicationId) "([^"]+)"/g],
      [
        'android/app/src/main/res/values/strings.xml',
        /name="(?:package_name|custom_url_scheme)">([^<]+)</g,
      ],
      [
        'android/app/src/main/java/org/yolo/wallet/MainActivity.java',
        /^package ([^;]+);/gm,
      ],
      [
        'ios/App/App.xcodeproj/project.pbxproj',
        /PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g,
      ],
    ];
    for (const [file, pattern] of files) {
      const text = read(file);
      const ids = [...text.matchAll(pattern)].map((m) => m[1]);
      expect(ids.length, file).toBeGreaterThan(0);
      ids.forEach((id) => expect(id, file).toBe(APP_ID));
      UPSTREAM_IDS.forEach((id) => expect(text, file).not.toContain(id));
    }
  });

  it('uses APP_NAME as the display name', () => {
    expect(read('capacitor.config.ts')).toContain(`appName: '${APP_NAME}'`);
    expect(read('electron/capacitor.config.ts')).toContain(
      `appName: '${APP_NAME}'`,
    );
    expect(read('electron/electron-builder.config.json')).toContain(
      `"productName": "${APP_NAME}"`,
    );
    expect(read('android/app/src/main/res/values/strings.xml')).toContain(
      `<string name="app_name">${APP_NAME}</string>`,
    );
    expect(read('ios/App/App/Info.plist')).toContain(
      `<string>${APP_NAME}</string>`,
    );
    expect(read('index.html')).toContain(`<title>${APP_NAME}</title>`);
  });
});

describe('release guard', () => {
  /**
   * @target The vite build guard looks for the real placeholder host
   */
  it('checks the mainnet node placeholder host', () => {
    const viteConfig = fs.readFileSync(
      path.join(WALLET_DIR, 'vite.config.ts'),
      'utf-8',
    );
    const host = new URL(MAINNET_NODE_URL_PLACEHOLDER).hostname;
    expect(viteConfig).toContain(`'${host}'`);
    expect(viteConfig).toContain('mainnetNodeGuard()');
  });

  // vite.config.ts is outside the src type-check project; load it by path.
  type Guard = {
    mainnetNodeGuard: (read?: () => string | undefined) => {
      generateBundle: (
        this: unknown,
        options: unknown,
        bundle: Record<string, unknown>,
      ) => void;
    };
    readMainnetGenesisHeaderId: (source?: string) => string | undefined;
  };
  const loadGuard = async () =>
    (await import(
      /* @vite-ignore */ path.join(WALLET_DIR, 'vite.config.ts')
    )) as Guard;

  // Runs the guard's generateBundle on an empty bundle and records what it
  // does. The placeholder and https checks read the real config.
  const runGuard = (guard: Guard, genesis: string | undefined) => {
    const calls = {
      errors: [] as Array<string>,
      warnings: [] as Array<string>,
      files: [] as Array<string>,
    };
    const context = {
      error: (message: string) => {
        calls.errors.push(message);
        throw new Error(message);
      },
      warn: (message: string) => calls.warnings.push(message),
      emitFile: (file: { fileName: string }) => calls.files.push(file.fileName),
    };
    try {
      guard
        .mainnetNodeGuard(() => genesis)
        .generateBundle.call(context, {}, {});
    } catch {
      // recorded in calls.errors
    }
    return calls;
  };

  /**
   * @target A mainnet release build with genesisHeaderId unset is refused
   * @expect the guard errors naming genesisHeaderId without the opt-in;
   * with YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1 it warns and writes the
   * YOLO_NOT_FOR_RELEASE marker
   */
  it('refuses a mainnet build without genesisHeaderId', async () => {
    const guard = await loadGuard();
    expect(guard.readMainnetGenesisHeaderId()).toBeUndefined();
    const saved = process.env.YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE;
    try {
      delete process.env.YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE;
      const refused = runGuard(guard, undefined);
      expect(refused.errors.length).toBe(1);
      expect(refused.errors[0]).toMatch(/genesisHeaderId is not set/);

      const withId = runGuard(guard, 'a'.repeat(64));
      expect(withId.errors.join(' ')).not.toMatch(/genesisHeaderId is not set/);

      process.env.YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE = '1';
      const allowed = runGuard(guard, undefined);
      expect(allowed.errors).toEqual([]);
      expect(allowed.warnings.join(' ')).toMatch(/genesisHeaderId is not set/);
      expect(allowed.files).toEqual(['YOLO_NOT_FOR_RELEASE']);
    } finally {
      if (saved === undefined) {
        delete process.env.YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE;
      } else {
        process.env.YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE = saved;
      }
    }
  });

  it('reads genesisHeaderId from the mainnet config block only', async () => {
    const guard = await loadGuard();
    const id = 'b'.repeat(64);
    const config = (field: string) =>
      `export const YOLO_TESTNET: YoloNetworkConfig = {\n  genesisHeaderId: '${'c'.repeat(64)}',\n};\n` +
      `export const YOLO_MAINNET: YoloNetworkConfig = {\n  label: MAIN_NET_LABEL,\n${field}};\n`;
    expect(guard.readMainnetGenesisHeaderId(config(''))).toBeUndefined();
    expect(
      guard.readMainnetGenesisHeaderId(config(`  genesisHeaderId: '${id}',\n`)),
    ).toBe(id);
    expect(
      guard.readMainnetGenesisHeaderId(
        `export const GENESIS = '${id}';\n` +
          config('  genesisHeaderId: GENESIS,\n'),
      ),
    ).toBe(id);
    expect(
      guard.readMainnetGenesisHeaderId(
        config("  genesisHeaderId: 'not-hex',\n"),
      ),
    ).toBeUndefined();
    expect(
      guard.readMainnetGenesisHeaderId(
        config(`  // genesisHeaderId: '${id}',\n`),
      ),
    ).toBeUndefined();
  });
});

describe('release marker check on native packaging', () => {
  const MARKER = 'YOLO_NOT_FOR_RELEASE';
  const withTempDir = (fn: (dir: string) => void) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yolo-marker-'));
    try {
      fn(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };

  /**
   * @target Electron packaging checks the directory it packages
   * @expect every electron:pack/make/publish script runs
   * check-release-marker.js on ./app (electron-builder packages app/**),
   * and from the electron folder that refuses an app/ with the marker
   */
  it('checks ./app before Electron packaging', () => {
    const electronDir = path.join(WALLET_DIR, 'electron');
    const pkg = JSON.parse(
      fs.readFileSync(path.join(electronDir, 'package.json'), 'utf-8'),
    ) as { scripts: Record<string, string> };
    for (const name of ['electron:pack', 'electron:make', 'electron:publish']) {
      expect(pkg.scripts[name]).toMatch(
        /^node \.\.\/\.\.\/\.\.\/cli\/check-release-marker\.js \.\/app && /,
      );
    }
    const builder = JSON.parse(
      fs.readFileSync(
        path.join(electronDir, 'electron-builder.config.json'),
        'utf-8',
      ),
    ) as { files: Array<string> };
    expect(builder.files).toContain('app/**/*');

    const script = path.join(REPO_DIR, 'cli', 'check-release-marker.js');
    withTempDir((dir) => {
      fs.mkdirSync(path.join(dir, 'app'));
      const clean = spawnSync(process.execPath, [script, './app'], {
        cwd: dir,
      });
      expect(clean.status).toBe(0);
      fs.writeFileSync(path.join(dir, 'app', MARKER), 'not for release\n');
      const refused = spawnSync(process.execPath, [script, './app'], {
        cwd: dir,
      });
      expect(refused.status).toBe(1);
    });
  });

  /**
   * @target The Android build fails while the marker is in the packaged
   * web assets
   */
  it('has a gradle preBuild check of src/main/assets/public', () => {
    const gradle = fs.readFileSync(
      path.join(WALLET_DIR, 'android', 'app', 'build.gradle'),
      'utf-8',
    );
    expect(gradle).toContain(`file('src/main/assets/public/${MARKER}')`);
    expect(gradle).toMatch(/throw new GradleException\(/);
    expect(gradle).toContain("preBuild.dependsOn 'checkYoloReleaseMarker'");
  });

  /**
   * @target The iOS build fails while the marker is in App/public
   * @expect the App target has a shell build phase that exits 1 when
   * ${SRCROOT}/App/public/YOLO_NOT_FOR_RELEASE exists, and 0 otherwise
   */
  it('has an Xcode build phase that checks App/public', () => {
    const project = fs.readFileSync(
      path.join(WALLET_DIR, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj'),
      'utf-8',
    );
    const phase = project.match(
      /(\w{24}) \/\* Check YOLO release marker \*\/ = \{[\s\S]*?shellScript = "((?:[^"\\]|\\.)*)";/,
    );
    expect(phase).not.toBeNull();
    const [, id, escaped] = phase!;
    const target = project.match(
      /\/\* App \*\/ = \{\s*isa = PBXNativeTarget;[\s\S]*?buildPhases = \(([\s\S]*?)\);/,
    );
    expect(target?.[1]).toContain(`${id} /* Check YOLO release marker */`);
    const shell = escaped.replace(/\\n/g, '\n').replace(/\\"/g, '"');
    expect(shell).toContain(`\${SRCROOT}/App/public/${MARKER}`);
    withTempDir((dir) => {
      fs.mkdirSync(path.join(dir, 'App', 'public'), { recursive: true });
      const run = () =>
        spawnSync('/bin/sh', ['-c', shell], {
          env: { ...process.env, SRCROOT: dir },
        }).status;
      expect(run()).toBe(0);
      fs.writeFileSync(path.join(dir, 'App', 'public', MARKER), 'x\n');
      expect(run()).toBe(1);
    });
  });
});
