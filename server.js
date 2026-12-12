'use strict';
// Serves public/ and stores reviews in data/reviews.json. No dependencies.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(__dirname, 'data', 'reviews.json');
const MAX_BODY = 10 * 1024;
const MAX_STORED = 5000;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2',
};

function readReviews() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch { return []; }
}

function writeReviews(list) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  if (hits.size > 10000) hits.clear();
  const recent = (hits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_MAX;
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function validate(b) {
  const name = typeof b.name === 'string' ? b.name.replace(/\s+/g, ' ').trim() : '';
  const text = typeof b.text === 'string' ? b.text.replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : '';
  const rating = b.rating == null ? null : b.rating;
  const flowerId = b.flowerId || null;
  if (!name || name.length > 60) return { error: 'Please add your name (up to 60 characters).' };
  if (text.length < 3 || text.length > 1000) return { error: 'Reviews need between 3 and 1000 characters.' };
  if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return { error: 'Rating must be 1 to 5 stars.' };
  if (flowerId !== null && !(typeof flowerId === 'string' && /^[a-z0-9-]{1,40}$/.test(flowerId))) return { error: 'Unknown flower.' };
  return { review: { name, text, rating, flowerId } };
}

function handlePost(req, res) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ip = forwarded || req.socket.remoteAddress || 'unknown';
  const chunks = [];
  let size = 0;
  let tooBig = false;
  req.on('data', c => {
    size += c.length;
    if (size > MAX_BODY) tooBig = true;
    else chunks.push(c);
  });
  req.on('end', () => {
    if (tooBig) return send(res, 413, { error: 'That review is too long.' });
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(res, 400, { error: 'Invalid request.' }); }
    if (!body || typeof body !== 'object') return send(res, 400, { error: 'Invalid request.' });
    const { error, review } = validate(body);
    if (error) return send(res, 400, { error });
    const saved = { id: crypto.randomUUID(), ...review, createdAt: new Date().toISOString() };
    // Honeypot: bots fill the hidden "website" field. Pretend it worked, store nothing.
    if (body.website) return send(res, 201, saved);
    if (rateLimited(ip)) return send(res, 429, { error: 'You have posted a few times already. Please try again in a little while.' });
    const list = readReviews();
    list.unshift(saved);
    writeReviews(list.slice(0, MAX_STORED));
    send(res, 201, saved);
  });
}

function serveStatic(pathname, res) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, 'Bad request', 'text/plain; charset=utf-8'); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    send(res, 200, data, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

http.createServer((req, res) => {
  let pathname;
  try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return send(res, 400, { error: 'Bad request' }); }
  if (pathname === '/api/reviews') {
    if (req.method === 'GET') return send(res, 200, readReviews());
    if (req.method === 'POST') return handlePost(req, res);
    return send(res, 405, { error: 'Method not allowed' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed', 'text/plain; charset=utf-8');
  serveStatic(pathname, res);
}).listen(PORT, () => console.log(`Bloom & Bough is blooming at http://localhost:${PORT}`));
