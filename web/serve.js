// A tiny local server for the sandbox: npm run play
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(fileURLToPath(new URL('..', import.meta.url))), types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
createServer(async (q, s) => {
  try { const p = resolve(root, '.' + decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')); if (!p.startsWith(root + sep) || !types[extname(p)]) throw 0; const b = await readFile(p); s.writeHead(200, { 'content-type': types[extname(p)] }).end(b); }
  catch { s.writeHead(404).end('Not found'); }
}).listen(8080, '127.0.0.1', () => console.log('Open http://localhost:8080'));
