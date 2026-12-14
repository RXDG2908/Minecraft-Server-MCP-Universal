import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** Serves one file over HTTP, read fresh on every request (so a rebuilt pack is picked up). Run as: node pack-host.js <file> <port> */
export function servePack(file: string, port: number): http.Server {
  const server = http.createServer((req, res) => {
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('no pack'); return; }
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  server.listen(port, '0.0.0.0');
  return server;
}

export function sha1(file: string): string {
  return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex');
}

/** True if something already answers on that port with the pack. */
export function packHostRunning(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/pack.zip', timeout: 1500 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

/** Start a detached host that outlives the MCP process. Returns its pid. */
export function startPackHost(file: string, port: number, logFile: string): number | undefined {
  const self = fileURLToPath(import.meta.url);
  const out = fs.openSync(logFile, 'a');
  const child = spawn(process.execPath, [self, file, String(port)], { detached: true, stdio: ['ignore', out, out], windowsHide: true });
  child.unref();
  return child.pid;
}

// entry point when run directly
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, port] = process.argv.slice(2);
  servePack(path.resolve(file), Number(port || 8765));
  console.log(`[pack-host] serving ${file} on :${port}`);
}
