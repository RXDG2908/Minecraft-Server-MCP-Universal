// Exporta banner.html a PNG con Chrome o Edge en modo headless.
// Uso: node assets/banner/render.mjs
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const browsers = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);
const browser = browsers.find((b) => existsSync(b));
if (!browser) throw new Error('No encontré Chrome ni Edge. Define CHROME_PATH.');

const page = pathToFileURL(path.join(here, 'banner.html')).href;
for (const [name, h, hash] of [['social-preview-1280x640.png', 640, ''], ['banner-1280x400.png', 400, '#wide']]) {
  execFileSync(browser, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--window-size=1280,${h}`, '--virtual-time-budget=6000',
    `--screenshot=${path.join(here, name)}`, page + hash,
  ], { stdio: 'ignore' });
  console.log('ok', name);
}
