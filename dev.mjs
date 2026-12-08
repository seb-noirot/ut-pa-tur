import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import weather from './api/weather.js';

const root = resolve('public');
const types = { '.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.webmanifest':'application/manifest+json', '.png':'image/png' };

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/weather') {
    res.status = code => { res.statusCode = code; return res; };
    res.json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    return weather(req, res);
  }
  const file = join(root, pathname === '/' ? 'index.html' : pathname);
  try {
    if (!file.startsWith(root + sep)) throw new Error('Invalid path');
    const data = await readFile(file);
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(process.env.PORT || 3000, () => console.log('Ut på tur · http://localhost:' + (process.env.PORT || 3000)));
