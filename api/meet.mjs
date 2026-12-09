/* GET /api/meet?s=jouwsite.nl&s=concurrent.nl : gratis meting voor de concurrentie-check.
   Logica en tests: agent/meten.mjs en agent/meten.test.mjs.
   Grenzen: hooguit 4 sites per keer, 6 aanvragen per minuut per bezoeker (per instance),
   uitkomst per site 10 minuten bewaard. Fouten gaan nooit naar de bezoeker, alleen naar de log. */
import { meetSites, normaliseerHost } from '../agent/meten.mjs';

const PER_MINUUT = 6;
const PER_DOEL_PER_MINUUT = 10;
const BEWAAR_MS = 10 * 60 * 1000;
const BEWAAR_MISLUKT_MS = 2 * 60 * 1000;
/* Hooguit zoveel metingen tegelijk per instance, tegen geheugenpieken (security-review 09-12). */
const MAX_BEZIG = 3;
let bezig = 0;
const teller = new Map();
const doelTeller = new Map();
const cache = new Map();

/* IPv6 telt per /64, anders heeft één aansluiting ontelbaar veel adressen. */
function sleutel(ip) {
  return ip.includes(':') ? ip.toLowerCase().split(':').slice(0, 4).join(':') : ip;
}
function telOp(map, k, max) {
  const nu = Date.now();
  const lijst = (map.get(k) || []).filter((t) => nu - t < 60_000);
  lijst.push(nu);
  map.set(k, lijst);
  if (map.size > 5000) for (const [kk, v] of map) if (!v.length || nu - v[v.length - 1] > 60_000) map.delete(kk);
  return lijst.length > max;
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  if (req.method !== 'GET') { res.statusCode = 405; return res.end(); }
  const ip = String(req.headers['x-real-ip'] || req.headers['x-vercel-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
  if (telOp(teller, sleutel(ip), PER_MINUUT)) { res.statusCode = 429; return res.end(); }
  const url = new URL(req.url, 'http://x');
  const hosts = [...new Set(url.searchParams.getAll('s').map(normaliseerHost).filter(Boolean))].slice(0, 4);
  if (!hosts.length) { res.statusCode = 400; return res.end(); }
  const nu = Date.now(), uit = {}, nodig = [];
  for (const h of hosts) {
    const c = cache.get(h);
    if (c && nu - c.t < (c.v ? BEWAAR_MS : BEWAAR_MISLUKT_MS)) uit[h] = c.v;
    else if (telOp(doelTeller, h, PER_DOEL_PER_MINUUT)) uit[h] = null;
    else nodig.push(h);
  }
  if (nodig.length && bezig >= MAX_BEZIG) { res.statusCode = 503; return res.end(); }
  if (nodig.length) bezig++;
  try {
    const nieuw = nodig.length ? await meetSites(nodig) : {};
    for (const [h, v] of Object.entries(nieuw)) { uit[h] = v; cache.set(h, { t: nu, v }); }
    if (cache.size > 2000) cache.clear();
  } catch (e) {
    console.error('[meet]', e && e.message);
  } finally {
    if (nodig.length) bezig--;
  }
  const antwoord = {};
  for (const h of hosts) {
    const v = uit[h];
    antwoord[h] = v ? { stand: v.stand, tekst: v.tekst } : null;
  }
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.statusCode = 200;
  res.end(JSON.stringify(antwoord));
}
