/* CET-6 刷题助手 · 本机语音 + 静态文件服务
 * 监听 0.0.0.0:17655（同一 WiFi 下手机可直接访问；本机仍用 127.0.0.1 打开）
 * 如需只给本机用，启动前设环境变量 CET6_HOST=127.0.0.1
 *   GET  /health       -> ok
 *   GET  /api/status   -> JSON 服务状态
 *   POST /say          -> 返回 audio/wav（Windows SAPI 合成，带缓存）
 *   GET  /<相对路径>    -> 应用静态文件（默认 index.html）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PORT = Number(process.env.CET6_PORT || 17655);
const HOST = process.env.CET6_HOST || '0.0.0.0';
const ROOT = __dirname;
const CACHE = path.join(ROOT, 'tts-cache');
const SYNTH = path.join(ROOT, 'synth.ps1');
const LOG = path.join(ROOT, 'tts-server.log');
const STARTED = Date.now();
fs.mkdirSync(CACHE, { recursive: true });

function log(line) {
  const stamp = new Date().toISOString();
  const text = stamp + ' ' + line + '\n';
  try { fs.appendFileSync(LOG, text, 'utf8'); } catch (e) {}
  try { process.stdout.write(text); } catch (e) {}
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.json.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

function hash(text) {
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 24);
}

function synthesize(text, callback) {
  const key = hash(text);
  const out = path.join(CACHE, key + '.wav');
  if (fs.existsSync(out) && fs.statSync(out).size > 1000) return callback(null, out, true);
  const txt = path.join(CACHE, key + '.txt');
  fs.writeFileSync(txt, text, 'utf8');
  const t0 = Date.now();
  execFile('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', SYNTH, '-TextFile', txt, '-OutFile', out
  ], { windowsHide: true, timeout: 180000 }, (err) => {
    try { fs.unlinkSync(txt); } catch (e) {}
    if (err || !fs.existsSync(out) || fs.statSync(out).size < 1000) {
      log('SAY FAIL ' + text.length + ' chars: ' + (err && err.message || 'no audio'));
      return callback(new Error('speech synthesis produced no audio'));
    }
    const size = fs.statSync(out).size;
    log('SAY OK ' + text.length + ' chars -> ' + size + ' bytes in ' + (Date.now() - t0) + 'ms');
    callback(null, out, false);
  });
}

function commonHeaders(res) {
  // 允许本地 file:// 页面与 http://127.0.0.1 页面互访
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, X-Requested-With');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Vary', 'Origin');
}

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req, limit, cb) {
  let body = '';
  req.setEncoding('utf8');
  req.on('data', chunk => {
    body += chunk;
    if (body.length > limit) { req.destroy(); cb(new Error('body too large')); }
  });
  req.on('end', () => cb(null, body));
}

function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel.indexOf('../') >= 0 || rel.indexOf('\0') >= 0) {
    res.writeHead(400); res.end('bad path'); return;
  }
  const abs = path.join(ROOT, rel);
  if (abs.indexOf(ROOT) !== 0) { res.writeHead(403); res.end('forbidden'); return; }
  fs.stat(abs, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('not found: ' + rel);
      return;
    }
    const ext = path.extname(abs).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const base = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache'
    };
    // 音频拖动进度需要 Range 支持
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] || m[2])) {
        let start = m[1] ? parseInt(m[1], 10) : 0;
        let end = m[2] ? parseInt(m[2], 10) : st.size - 1;
        if (!m[1]) { start = Math.max(0, st.size - parseInt(m[2], 10)); end = st.size - 1; }
        if (start >= st.size || start > end) {
          res.writeHead(416, Object.assign({ 'Content-Range': 'bytes */' + st.size }, base));
          res.end(); return;
        }
        end = Math.min(end, st.size - 1);
        res.writeHead(206, Object.assign({
          'Content-Range': 'bytes ' + start + '-' + end + '/' + st.size,
          'Content-Length': end - start + 1
        }, base));
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(abs, { start, end }).pipe(res);
        return;
      }
    }
    res.writeHead(200, Object.assign({ 'Content-Length': st.size }, base));
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(abs).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  commonHeaders(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const url = req.url || '/';

  if (url === '/health' || url === '/health/') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('ok');
    return;
  }

  if (url === '/api/status') {
    let cacheCount = 0;
    try { cacheCount = fs.readdirSync(CACHE).filter(f => f.endsWith('.wav')).length; } catch (e) {}
    sendJson(res, 200, {
      ok: true,
      port: PORT,
      host: HOST,
      pid: process.pid,
      uptime: Math.round((Date.now() - STARTED) / 1000),
      cache: cacheCount,
      root: ROOT
    });
    return;
  }

  if (url === '/say' && req.method === 'POST') {
    readBody(req, 20000, (err, body) => {
      if (err) { res.writeHead(413); res.end('text too long'); return; }
      const text = (body || '').trim();
      if (!text) { res.writeHead(400); res.end('empty text'); return; }
      synthesize(text, (err2, file) => {
        if (err2) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('speech synthesis failed: ' + err2.message);
          return;
        }
        const stat = fs.statSync(file);
        res.writeHead(200, {
          'Content-Type': 'audio/wav',
          'Content-Length': stat.size,
          'Cache-Control': 'no-store'
        });
        fs.createReadStream(file).pipe(res);
      });
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    serveStatic(req, res, url);
    return;
  }

  res.writeHead(405); res.end('method not allowed');
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    log('PORT IN USE, assume another instance is serving');
    process.exit(0);
  }
  log('SERVER ERROR ' + (err && err.message || err));
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  log('LISTENING on http://' + HOST + ':' + PORT);
});
