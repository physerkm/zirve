// Yayımlanan wwwroot'u yerelde sunar: node serve.mjs <wwwroot> [port]
// Gerçek barındırma gibi, tarayıcı destekliyorsa önceden sıkıştırılmış .br dosyasını gönderir.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'bin/Release/net10.0/publish/wwwroot');
const port = Number(process.argv[3] ?? 5190);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.dat': 'application/octet-stream',
};

createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path));
  if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end();
    return;
  }

  const headers = { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' };
  let body = file;
  if (/\bbr\b/.test(request.headers['accept-encoding'] ?? '') && existsSync(`${file}.br`)) {
    body = `${file}.br`;
    headers['Content-Encoding'] = 'br';
  }

  response.writeHead(200, { ...headers, 'Content-Length': statSync(body).size });
  createReadStream(body).pipe(response);
}).listen(port, () => console.log(`http://localhost:${port}/ (${root})`));
