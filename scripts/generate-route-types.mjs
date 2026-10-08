#!/usr/bin/env node
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Use the generator shipped with this project's installed Expo version.
// A clean checkout must not depend on a previous Metro session's .expo cache.
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expoRequire = createRequire(require.resolve('expo/package.json'));
const cliRequire = createRequire(expoRequire.resolve('@expo/cli/package.json'));
const { getTypedRoutesDeclarationFile } = cliRequire('@expo/router-server/build/typed-routes/generate');
const { requireContext } = require('expo-router/internal/testing');
const { EXPO_ROUTER_CTX_IGNORE } = require('expo-router/_ctx-shared');
const routerRoot = path.join(root, 'src', 'app');
process.env.EXPO_ROUTER_APP_ROOT = routerRoot;
const declarations = getTypedRoutesDeclarationFile(requireContext(routerRoot, true, EXPO_ROUTER_CTX_IGNORE));
if (!declarations?.includes('/calls')
    || !declarations.includes('/call/[callSessionId]')
    || !declarations.includes('/auth/confirm')) {
  throw new Error('Expo route generation did not include the required call and auth callback routes.');
}
fs.mkdirSync(path.join(root, '.expo/types'), { recursive: true });
fs.writeFileSync(path.join(root, '.expo/types/router.d.ts'), declarations);
process.stdout.write('Expo Router types regenerated from src/app.\n');
