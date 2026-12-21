/**
 * Hardened Standalone Scarred Multiplayer + Web Server (`npm run server` or `npm start`)
 *
 * Serves the Express API, WebSocket multiplayer server (`/ws`), and either the built
 * production bundle in `dist/` (production) or Vite dev middleware (explicit dev mode).
 * Security headers, CORS allowlist, per-IP rate limiting, and error masking are enabled
 * by default for safe internet hosting behind a TLS reverse proxy (Caddy/Nginx/Cloudflare).
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import { attachMultiplayerServer } from './server/mpServer';

const PORT = Math.max(1024, Math.min(65535, Number(process.env.MP_PORT || process.env.PORT || 3001)));
const HOST = process.env.HOST || '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';
const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

// Simple sliding-window HTTP rate limiter for /api/mp/*
const apiHits = new Map<string, { start: number; count: number }>();
function checkApiRateLimit(ip: string, limit = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const rec = apiHits.get(ip);
  if (!rec || now - rec.start >= windowMs) {
    if (apiHits.size > 4096) apiHits.clear();
    apiHits.set(ip, { start: now, count: 1 });
    return true;
  }
  rec.count++;
  return rec.count <= limit;
}

async function main() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === '1' || process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
  }

  // Baseline security headers for safe public internet exposure
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (isProd) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss: https://0.peerjs.com wss://0.peerjs.com; worker-src 'self' blob:; frame-ancestors 'none';",
      );
      if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      }
    }

    const origin = req.headers.origin;
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-MP-Admin-Token');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use('/api/mp', (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkApiRateLimit(ip, req.method === 'POST' ? 12 : 90, 60_000)) {
      res.status(429).json({ error: 'rate_limited', message: 'Too many requests.' });
      return;
    }
    next();
  });

  app.use(express.json({ limit: '32kb' }));

  const httpServer = http.createServer(app);
  const mp = attachMultiplayerServer(app, httpServer, PORT);

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  if (isProd || hasDist) {
    if (!hasDist) {
      throw new Error('Production build missing in dist/ — run `npm run build` first.');
    }
    app.use(express.static(distDir, { dotfiles: 'deny', index: 'index.html' }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // Never leak stack traces or internal paths to remote callers
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[HTTP Error]', err.message);
    if (res.headersSent) return;
    res.status(500).json({ error: 'server_error', message: 'Internal server error.' });
  });

  httpServer.listen(PORT, HOST, () => {
    const status = mp.getStatus();
    console.log('');
    console.log('Scarred Multiplayer Server running');
    console.log(`  Mode: ${isProd ? 'production' : 'development'}  |  Bind: ${HOST}:${PORT}`);
    console.log(`  WebSocket: ws://${HOST}:${PORT}${status.wsPath}`);
    console.log(`  Join URLs: ${status.joinAddresses.join('  ,  ')}`);
    if (!isProd && HOST === '0.0.0.0') {
      console.log('  [NOTE] For public internet hosting, run with NODE_ENV=production behind HTTPS/WSS.');
    }
    console.log('');
  });

  const shutdown = () => {
    mp.close();
    httpServer.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start Scarred server:', err);
  process.exit(1);
});
