import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const cli = resolve('node_modules/@tauri-apps/cli/tauri.js');
const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const targetIndex = args.findIndex(arg => arg === '--target' || arg === '-t');
const target = targetIndex >= 0 ? args[targetIndex + 1] : args.find(arg => arg.startsWith('--target='))?.split('=')[1];
if (args[0] === 'build' && (target ? target.includes('windows') : process.platform === 'win32')) {
  const profile = args.includes('--debug') || args.includes('-d') ? 'debug' : 'release';
  const targetDir = resolve(process.env.CARGO_TARGET_DIR || 'src-tauri/target');
  const exe = resolve(targetDir, ...(target ? [target] : []), profile, 'hearth-calc.exe');
  mkdirSync('release', { recursive: true });
  copyFileSync(exe, 'release/hearth-calc.exe');
  console.log('Готовый файл скопирован в release/hearth-calc.exe');
}
