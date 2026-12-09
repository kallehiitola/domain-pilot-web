import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_ROOT = process.env.DIST_ROOT || path.resolve(__dirname, 'dist');
const PORT = Number(process.env.PORT || 8080);

// Exact 12 frozen pilot domains -> dist directory id
export const DOMAIN_TO_SLOT = {
  'howmuchwallpaperdoineed.com': 'p01',
  'tallysprig.com': 'p02',
  'filamentcostcalculator.com': 'p03',
  'countwillow.com': 'p04',
  'howmuchfabricdoineed.com': 'p05',
  'calculationgrove.com': 'p06',
  'howmanymovingboxesdoineed.com': 'p07',
  'measurewren.com': 'p08',
  'howmanytilesdoineed.com': 'p09',
  'metricotter.com': 'p10',
  'measurepuff.com': 'p11',
  'howmanyacousticpanelsdoineed.com': 'p12',
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

// Matches citegeist/scripts/ai_signals.py BOTS & AI_SOURCES exactly
const BOTS = /OAI-SearchBot|ChatGPT-User|GPTBot|Claude-SearchBot|Claude-User|ClaudeBot|PerplexityBot|Perplexity-User|Googlebot|GoogleOther|Google-Extended|bingbot|BraveBot|Applebot|DuckDuckBot|YandexBot/i;
const CANONICAL_BOTS = {
  'oai-searchbot': 'OAI-SearchBot',
  'chatgpt-user': 'ChatGPT-User',
  'gptbot': 'GPTBot',
  'claude-searchbot': 'Claude-SearchBot',
  'claude-user': 'Claude-User',
  'claudebot': 'ClaudeBot',
  'perplexitybot': 'PerplexityBot',
  'perplexity-user': 'Perplexity-User',
  'googlebot': 'Googlebot',
  'googleother': 'GoogleOther',
  'google-extended': 'Google-Extended',
  'bingbot': 'bingbot',
  'bravebot': 'BraveBot',
  'applebot': 'Applebot',
  'duckduckbot': 'DuckDuckBot',
  'yandexbot': 'YandexBot',
};

const AI_SOURCES = {
  'chatgpt.com': 'chatgpt.com',
  'chat.openai.com': 'chatgpt.com',
  'openai.com': 'chatgpt.com',
  'perplexity.ai': 'perplexity.ai',
  'gemini.google.com': 'gemini.google.com',
  'copilot.microsoft.com': 'copilot.microsoft.com',
  'claude.ai': 'claude.ai',
  'meta.ai': 'meta.ai',
  'grok.com': 'grok.com',
  'chat.mistral.ai': 'chat.mistral.ai',
  'duck.ai': 'duck.ai',
};

export function botName(userAgent) {
  const m = BOTS.exec(userAgent || '');
  return m ? (CANONICAL_BOTS[m[0].toLowerCase()] || m[0]) : null;
}

// Azure Container Apps Envoy ingress appends the real client peer to X-Forwarded-For,
// so the last valid IP is the one a client cannot spoof.
export function clientIp(forwardedFor, remoteAddress) {
  const parts = String(forwardedFor || '').split(',').map(s => s.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const cleaned = parts[i].replace(/^\[|\]$/g, '').replace(/^::ffff:/i, '').replace(/:\d+$/, '');
    if (/^[0-9a-f:.]{3,45}$/i.test(cleaned)) return cleaned;
  }
  const fallback = String(remoteAddress || '').replace(/^::ffff:/i, '');
  return /^[0-9a-f:.]{3,45}$/i.test(fallback) ? fallback : '-';
}

export function aiReferral(referer, urlObj) {
  if (referer) {
    try {
      const h = new URL(referer).hostname.toLowerCase().replace(/^www\./, '');
      if (AI_SOURCES[h]) return AI_SOURCES[h];
    } catch {}
  }
  const utm = (urlObj?.searchParams?.get('utm_source') || '').toLowerCase().replace(/^www\./, '');
  return AI_SOURCES[utm] || null;
}

export function cleanToken(raw, fallback = '-', maxLen = 64) {
  const s = String(raw || '').toLowerCase().trim().replace(/[^a-z0-9._:/-]/g, '');
  return s ? s.slice(0, maxLen) : fallback;
}

export function refererHost(referer, currentHost) {
  if (!referer) return 'direct';
  try {
    const h = new URL(referer).hostname.toLowerCase().replace(/^www\./, '');
    if (!h) return 'direct';
    const cur = String(currentHost || '').toLowerCase().replace(/^www\./, '');
    return h === cur ? 'internal' : cleanToken(h, 'direct', 64);
  } catch {
    return 'direct';
  }
}

export function uaFamily(userAgent) {
  const u = String(userAgent || '');
  if (!u || /curl|wget|python|httpx|axios|go-http|node-fetch|libwww|scrapy|zgrab|censys|nuclei|masscan|ahrefs|semrush|mj12bot|dotbot|bytespider|petalbot|barkrowler|dataforseo|headlesschrome|phantomjs/i.test(u)) {
    return 'script';
  }
  if (/Edg\//i.test(u)) return 'edge';
  if (/Firefox\//i.test(u)) return 'firefox';
  if (/Chrome\//i.test(u) || /CriOS\//i.test(u)) return 'chrome';
  if (/Safari\//i.test(u)) return 'safari';
  if (/Mozilla\/5\.0/i.test(u)) return 'other_browser';
  return 'script';
}

export function visitorHash(ip, userAgent) {
  const day = new Date().toISOString().slice(0, 10);
  return crypto.createHash('sha256').update(`${day}|${ip || '-'}|${userAgent || ''}`).digest('hex').slice(0, 12);
}

const VALID_EVENTS = new Set(['view', 'calc', 'engage']);

function readBodyLimited(req, limit = 512) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size <= limit) chunks.push(c);
    });
    req.on('end', () => resolve(size <= limit ? Buffer.concat(chunks).toString('utf8') : ''));
    req.on('error', () => resolve(''));
  });
}

// Preload all 12 static sites into memory for instant responses & zero disk I/O
function loadSiteFiles(distRoot) {
  const cache = new Map();
  for (const [domain, slot] of Object.entries(DOMAIN_TO_SLOT)) {
    const slotDir = path.join(distRoot, slot);
    const files = new Map();
    if (!fs.existsSync(slotDir)) {
      throw new Error(`Missing built site directory: ${slotDir}`);
    }
    const walk = (dir, prefix = '') => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === '.nojekyll' || ent.name === 'CNAME') continue;
        const full = path.join(dir, ent.name);
        const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
        if (ent.isDirectory()) {
          walk(full, rel);
        } else {
          const buf = fs.readFileSync(full);
          const ext = path.extname(ent.name).toLowerCase();
          const ct = MIME[ext] || 'application/octet-stream';
          files.set('/' + rel, { buf, ct });
        }
      }
    };
    walk(slotDir);
    cache.set(domain, files);
  }
  return cache;
}

export function createApp(distRoot = DIST_ROOT, logger = (line) => console.log(line)) {
  const siteFiles = loadSiteFiles(distRoot);

  function logVisit(req, status, host, pathname, urlObj, contentType = '') {
    if (req.method !== 'GET' || pathname === '/healthz') return;
    const agent = String(req.headers['user-agent'] || '');
    const mark = agent.includes('dp-selftest') ? 'TEST ' : '';
    const bot = botName(agent);
    if (bot) {
      const ip = clientIp(req.headers['x-forwarded-for'], req.socket?.remoteAddress);
      logger(`${mark}BOT ${bot} ${status} ${host}${pathname} ${ip}`);
      return;
    }
    const ref = aiReferral(req.headers['referer'], urlObj);
    if (ref) {
      logger(`${mark}REF ${ref} ${status} ${host}${pathname}`);
    }
    if (status === 200 && contentType.startsWith('text/html')) {
      const ip = clientIp(req.headers['x-forwarded-for'], req.socket?.remoteAddress);
      const rHost = refererHost(req.headers['referer'], host);
      const utm = cleanToken(urlObj?.searchParams?.get('utm_source'), '-', 40);
      const uaf = uaFamily(agent);
      const vh = visitorHash(ip, agent);
      logger(`${mark}PAGE ${host}${pathname} ref=${rHost} utm=${utm} ua=${uaf} vh=${vh}`);
    }
  }

  function logEvent(req, host, payload) {
    const agent = String(req.headers['user-agent'] || '');
    if (botName(agent)) return;
    const mark = agent.includes('dp-selftest') ? 'TEST ' : '';
    const ev = VALID_EVENTS.has(payload?.e) ? payload.e : null;
    if (!ev) return;
    const rawPath = typeof payload.p === 'string' && payload.p.startsWith('/') ? payload.p : '/';
    const safePath = rawPath.replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 80) || '/';
    const ref = cleanToken(payload.r, 'direct', 64);
    const utm = cleanToken(payload.u, '-', 40);
    const dev = payload.d === 'mobile' ? 'mobile' : 'desktop';
    const wd = Number(payload.w) === 1 ? '1' : '0';
    const sid = /^[0-9a-f]{8}$/.test(String(payload.s || '')) ? payload.s : '-';
    const ip = clientIp(req.headers['x-forwarded-for'], req.socket?.remoteAddress);
    const vh = visitorHash(ip, agent);
    logger(`${mark}EVENT ${ev} ${host}${safePath} ref=${ref} utm=${utm} dev=${dev} wd=${wd} sid=${sid} vh=${vh}`);
  }

  return http.createServer((req, res) => {
    const rawHost = String(req.headers['x-pilot-host'] || req.headers.host || '').toLowerCase().split(':')[0].replace(/\.$/, '');
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `https://${rawHost || 'localhost'}`);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }
    const pathname = decodeURIComponent(urlObj.pathname || '/');
    const search = urlObj.search || '';

    // Health endpoint works on any host (including Azure default *.azurecontainerapps.io FQDN)
    if (pathname === '/healthz') {
      const body = JSON.stringify({ ok: true, sites: siteFiles.size });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    // First-party cookie-free human analytics beacon endpoint (POST or GET /_e)
    if (pathname === '/_e' && (req.method === 'POST' || req.method === 'GET')) {
      const bareHost = rawHost.startsWith('www.') ? rawHost.slice(4) : rawHost;
      if (!siteFiles.has(bareHost)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Unknown host');
        return;
      }
      if (req.method === 'GET') {
        const sp = urlObj.searchParams;
        logEvent(req, bareHost, {
          e: sp.get('e'), p: sp.get('p'), r: sp.get('r'), u: sp.get('u'),
          d: sp.get('d'), w: sp.get('w'), s: sp.get('s'),
        });
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      readBodyLimited(req, 512).then((raw) => {
        try {
          if (raw) logEvent(req, bareHost, JSON.parse(raw));
        } catch {}
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        res.end();
      });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }

    // Redirect www.<pilot-domain> -> https://<pilot-domain>
    const bare = rawHost.startsWith('www.') ? rawHost.slice(4) : rawHost;
    if (bare !== rawHost && siteFiles.has(bare)) {
      const loc = `https://${bare}${pathname}${search}`;
      res.writeHead(301, { Location: loc, 'Cache-Control': 'public, max-age=3600' });
      res.end();
      return;
    }

    const files = siteFiles.get(rawHost);
    if (!files) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' });
      res.end(req.method === 'HEAD' ? undefined : 'Unknown host');
      return;
    }

    // Redirect clean directory paths without trailing slash (/guide -> /guide/)
    if (!pathname.endsWith('/') && !/\.[a-z0-9]+$/i.test(pathname) && files.has(`${pathname}/index.html`)) {
      res.writeHead(301, { Location: `https://${rawHost}${pathname}/${search}`, 'Cache-Control': 'public, max-age=3600' });
      res.end();
      return;
    }

    const lookup = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    const hit = files.get(lookup);
    const headers = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    };

    if (!hit) {
      res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : 'Not Found');
      logVisit(req, 404, rawHost, pathname, urlObj);
      return;
    }

    headers['Content-Type'] = hit.ct;
    headers['Content-Length'] = String(hit.buf.length);
    headers['Cache-Control'] = hit.ct.startsWith('text/html') ? 'public, max-age=300' : 'public, max-age=3600';
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : hit.buf);
    logVisit(req, 200, rawHost, pathname, urlObj, hit.ct);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createApp();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`DOMAIN_PILOT_SERVER_READY port=${PORT} sites=12`);
  });
}
