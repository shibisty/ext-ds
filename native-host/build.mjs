import { build } from 'esbuild';

// tsconfigRaw: the project tsconfig is not read (it extends .wxt/tsconfig.json, which exists only after `wxt prepare`).
const common = { bundle: true, platform: 'node', target: 'node20', format: 'cjs', logLevel: 'info', tsconfigRaw: '{}' };
await build({ ...common, entryPoints: ['native-host/src/host.ts'], outfile: 'native-host/dist/host.cjs' });
await build({ ...common, entryPoints: ['native-host/src/install.ts'], outfile: 'native-host/dist/install.cjs' });
