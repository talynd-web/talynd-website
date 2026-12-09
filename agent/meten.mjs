/* Gratis meting voor de concurrentie-check (09-12): leest de homepage van een site
   één keer uit en kijkt of er meetcode voor bezoekers en voor advertenties op staat.
   Geen AI, geen betaalde dienst. Een Google Tag Manager-container wordt ook
   opgehaald (vaste host googletagmanager.com), omdat pixels daar vaak in zitten.

   Veiligheid: alleen gewone domeinnamen, nooit een IP-adres of intern adres.
   Het IP wordt gecontroleerd op het moment van verbinden (ook na een
   doorverwijzing), dus een domein dat naar een intern adres wijst komt er niet in.
   Tijdslimiet, maximale grootte en maximaal drie doorverwijzingen. */
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

export const MAX_BYTES = 1_500_000;
export const TIJDSLIMIET_MS = 6000;
/* Eigen scripts zijn klein; zo blijft het geheugen per aanroep laag (security-review 09-12). */
export const MAX_SCRIPT_BYTES = 300_000;
/* Hooguit zoveel verzoeken per site, doorverwijzingen meegeteld. */
const BUDGET_PER_SITE = 12;
const MAX_DOORVERWIJZINGEN = 3;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/* Van wat iemand intypt een kale hostnaam maken, of null. */
export function normaliseerHost(invoer) {
  if (typeof invoer !== 'string') return null;
  let s = invoer.trim().toLowerCase();
  if (!s || s.length > 253) return null;
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '').replace(/^\/\//, '');
  s = s.split(/[/?#]/)[0];
  if (s.includes('@')) return null;
  s = s.replace(/:\d+$/, '').replace(/\.$/, '');
  if (net.isIP(s) || s.startsWith('[')) return null;
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)) return null;
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp|test|invalid|example)$/.test(s)) return null;
  return s;
}

/* Alleen publieke adressen mogen. Alle bijzondere reeksen in één BlockList (security-review 09-12). */
const GEBLOKT = new net.BlockList();
for (const [ip, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) GEBLOKT.addSubnet(ip, n, 'ipv4');
/* Let op: een IPv6-reeks die IPv4 omvat (::/96, ::ffff:0:0/96) blokkeert in BlockList ook gewone IPv4.
   Die vormen zetten we daarom hieronder eerst om naar IPv4. */
for (const [ip, n] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23],
  ['2001:db8::', 32], ['::ffff:0:0:0', 96], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) GEBLOKT.addSubnet(ip, n, 'ipv6');
export function isPubliekIp(ip) {
  const v = net.isIP(ip);
  if (!v) return false;
  const s = ip.toLowerCase();
  if (v === 6) {
    // IPv4 verpakt in IPv6 (::a.b.c.d, ::ffff:a.b.c.d, ::7f00:1, 0:0:0:0:0:ffff:7f00:1): als IPv4 beoordelen.
    const m = s.match(/^(?:0{0,4}:){0,5}(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/) || s.match(/^::(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPubliekIp(m[1]);
    const hx = s.match(/^(?:(?:0{0,4}:){1,5}|::)(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hx && !/^[0-9a-f:]*[1-9a-e][0-9a-f]*:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(s.replace(/ffff:/, ''))) {
      const n = (parseInt(hx[1], 16) << 16 >>> 0) + parseInt(hx[2], 16);
      return isPubliekIp([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'));
    }
  }
  return !GEBLOKT.check(ip, v === 4 ? 'ipv4' : 'ipv6');
}

/* DNS-opzoeking die weigert zodra een adres niet publiek is (geldt bij elke verbinding). */
function veiligeLookup(host, opties, cb) {
  dns.lookup(host, { all: true }, (fout, adressen) => {
    if (fout) return cb(fout);
    if (!adressen.length || adressen.some((a) => !isPubliekIp(a.address))) {
      return cb(Object.assign(new Error('adres niet toegestaan'), { code: 'NIET_PUBLIEK' }));
    }
    // IPv4 eerst: zonder IPv6-route liep vbtverhuurmakelaars.nl vast op ENETUNREACH.
    const a = adressen.find((x) => x.family === 4) || adressen[0];
    if (opties && opties.all) return cb(null, [a]);
    cb(null, a.address, a.family);
  });
}

/* Eén pagina ophalen, met de grenzen hierboven. Geeft de tekst of gooit. */
export function haalTekst(url, { eind = Date.now() + TIJDSLIMIET_MS, sprongen = 0, alleenSite = null, budget = null, maxBytes = MAX_BYTES } = {}) {
  return new Promise((klaar, mis) => {
    let u;
    try { u = new URL(url); } catch { return mis(new Error('ongeldig adres')); }
    if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return mis(new Error('adres niet toegestaan'));
    if (!normaliseerHost(u.hostname)) return mis(new Error('adres niet toegestaan'));
    // Scripts en Tag Manager blijven op hun eigen host, ook na een doorverwijzing, en alleen via https.
    if (alleenSite && (u.protocol !== 'https:' || u.hostname.replace(/^www\./, '') !== alleenSite)) return mis(new Error('andere host'));
    if (sprongen > 0 && u.protocol !== 'https:') return mis(new Error('geen https'));
    if (budget && budget.n-- <= 0) return mis(new Error('budget op'));
    const over = eind - Date.now();
    if (over <= 0) return mis(new Error('tijd op'));
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: 'GET', lookup: veiligeLookup, timeout: over,
      headers: { 'user-agent': UA, accept: 'text/html,application/javascript,*/*;q=0.8', 'accept-language': 'nl-NL,nl;q=0.9,en;q=0.6' },
    }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.destroy();
        if (sprongen >= MAX_DOORVERWIJZINGEN) return mis(new Error('te veel doorverwijzingen'));
        let volgende;
        try { volgende = new URL(res.headers.location, u).toString(); } catch { return mis(new Error('ongeldige doorverwijzing')); }
        return haalTekst(volgende, { eind, sprongen: sprongen + 1, alleenSite, budget, maxBytes }).then(klaar, mis);
      }
      if (code < 200 || code >= 300) { res.destroy(); return mis(new Error('status ' + code)); }
      const delen = []; let grootte = 0;
      res.on('data', (d) => {
        grootte += d.length;
        if (grootte > maxBytes) { req.destroy(); return klaar(Buffer.concat(delen).toString('utf8')); }
        delen.push(d);
      });
      res.on('end', () => klaar(Buffer.concat(delen).toString('utf8')));
      res.on('error', mis);
    });
    req.on('timeout', () => req.destroy(new Error('tijd op')));
    const harde = setTimeout(() => req.destroy(new Error('tijd op')), over);
    req.on('close', () => clearTimeout(harde));
    req.on('error', mis);
    req.end();
  });
}

const BEZOEKERS = [
  ['Google Analytics', /googletagmanager\.com\/gtag\/js\?id=G-|gtag\(\s*['"]config['"]\s*,\s*['"]G-|['"`]G-[A-Z0-9]{8,12}['"`]|google-analytics\.com\/(analytics|ga)\.js|__gaawc|__googtag/i],
  ['Vercel Analytics', /\/_vercel\/insights|@vercel\/analytics|va\.vercel-scripts\.com/i],
  ['Plausible', /plausible\.io\/js/i],
  ['Matomo', /matomo\.(js|php)|piwik\.js|_paq\.push/i],
  ['Microsoft Clarity', /clarity\.ms\/tag/i],
  ['Hotjar', /static\.hotjar\.com|hotjar\.com\/c\/hotjar/i],
  ['Fathom', /cdn\.usefathom\.com/i],
  ['Simple Analytics', /scripts\.simpleanalyticscdn\.com/i],
  ['Umami', /umami\.is\/script|data-website-id=["'][0-9a-f-]{36}/i],
  ['HubSpot', /js\.hs-scripts\.com|js\.hs-analytics\.net/i],
  ['Ahrefs', /analytics\.ahrefs\.com/i],
  ['Framer', /events\.framer\.com/i],
  ['Segment', /cdn\.segment\.com\/analytics/i],
];

/* In een Tag Manager-container staat de hele bibliotheek, met daarin standaard teksten als
   "googleadservices.com". Daar kijken we daarom alleen naar de tags die echt zijn ingesteld:
   het tagtype ("function":"__awct") en de inhoud van eigen HTML-tags. */
const GTM_BEZOEKERS = [
  ['Google Analytics', /"function":"__(googtag|gaawc|ua)"/],
  ['Hotjar', /static\.hotjar\.com/],
  ['Microsoft Clarity', /clarity\.ms\/tag/],
];
const GTM_ADVERTENTIES = [
  ['Google Ads', /"function":"__(awct|sp)"/],
  ['Microsoft Ads', /"function":"__baut"|bat\.bing\.com\/bat\.js/],
  ['Floodlight', /"function":"__(fls|flc)"/],
  ['Meta-pixel', /fbevents\.js|fbq\(\\?["']init/],
  ['LinkedIn-tag', /snap\.licdn\.com|_linkedin_partner_id/],
  ['TikTok-pixel', /analytics\.tiktok\.com\/i18n\/pixel/],
  ['Pinterest-tag', /s\.pinimg\.com\/ct\/core\.js/],
];
const ADVERTENTIES = [
  ['Meta-pixel', /connect\.facebook\.net\/[^"'\s]{0,80}fbevents|fbq\(\s{0,5}['"]init/i],
  ['Google Ads', /googleadservices\.com|googletagmanager\.com\/gtag\/js\?id=AW-|['"]AW-\d{6,}|__awct|__sp\b/i],
  ['LinkedIn-tag', /snap\.licdn\.com|_linkedin_partner_id/i],
  ['TikTok-pixel', /analytics\.tiktok\.com/i],
  ['Microsoft Ads', /bat\.bing\.com/i],
  ['Pinterest-tag', /s\.pinimg\.com\/ct\/core\.js/i],
  ['Snapchat-pixel', /sc-static\.net\/scevent/i],
];

/* Zoekregels draaien op hooguit 1,6 MB tekst (alle kwantoren begrensd), zodat een opzettelijk vreemde pagina de functie niet kan ophouden. */
export const MAX_SCAN = MAX_BYTES + 100_000;
const vindIn = (t, lijst) => lijst.filter(([, re]) => re.test(t)).map(([naam]) => naam);

/* Welke meetcode staat in deze HTML-pagina? */
export function herken(tekst) {
  const t = String(tekst || '').slice(0, MAX_SCAN);
  const gtm = [...new Set((t.match(/GTM-[A-Z0-9]{4,10}/g) || []))].slice(0, 2);
  return { bezoekers: vindIn(t, BEZOEKERS), advertenties: vindIn(t, ADVERTENTIES), gtm };
}

/* Welke tags zijn in een Tag Manager-container ingesteld? */
export function herkenGtm(js) {
  const t = String(js || '').slice(0, MAX_SCAN);
  return { bezoekers: vindIn(t, GTM_BEZOEKERS), advertenties: vindIn(t, GTM_ADVERTENTIES) };
}

/* Advertentiecode naar het kanaal waar de bezoeker aan denkt. Floodlight hoort bij Google. */
const KANAAL = {
  'Google Ads': 'Google', Floodlight: 'Google', 'Meta-pixel': 'Meta', 'LinkedIn-tag': 'LinkedIn',
  'TikTok-pixel': 'TikTok', 'Microsoft Ads': 'Bing', 'Pinterest-tag': 'Pinterest', 'Snapchat-pixel': 'Snapchat',
};
const VOLGORDE = ['Google', 'Meta', 'LinkedIn', 'TikTok', 'Bing', 'Pinterest', 'Snapchat'];
const MAX_KANALEN = 3;
export function kanalen(advertenties) {
  const namen = [...new Set(advertenties.map((a) => KANAAL[a] || a))]
    .sort((x, y) => VOLGORDE.indexOf(x) - VOLGORDE.indexOf(y));
  // Meer dan drie kanalen: twee namen plus het aantal, zodat het op twee regels past.
  if (namen.length > MAX_KANALEN) return namen.slice(0, 2).join(', ') + ' +' + (namen.length - 2);
  const zicht = namen;
  return zicht.length < 2 ? zicht.join('') : zicht.slice(0, -1).join(', ') + ' en ' + zicht[zicht.length - 1];
}

/* Van gevonden code naar wat de bezoeker te zien krijgt: bij advertenties de kanalen zelf. */
export function uitkomst({ bezoekers, advertenties }) {
  const b = bezoekers.length > 0, a = advertenties.length > 0;
  if (b && a) return { stand: 'goed', tekst: kanalen(advertenties) };
  if (b) return { stand: 'half', tekst: 'Alleen bezoekers' };
  if (a) return { stand: 'half', tekst: kanalen(advertenties) + ', bezoekers niet' };
  return { stand: 'mis', tekst: 'Geen meetcode' };
}

/* Uitkomst als we niet alles kunnen zien: alleen de zekere kant, nooit wat ontbreekt. */
export function alleenGevonden({ bezoekers, advertenties }) {
  if (advertenties.length) return { stand: 'goed', tekst: kanalen(advertenties) };
  if (bezoekers.length) return { stand: 'half', tekst: 'Meet bezoekers' };
  return null;
}

const SPOOR_BEZOEKERS = /datalayer|gtm[A-Z_.-]|googletagmanager|tealium|utag\.js|segment\.(com|io)|adobedtm|launch-[a-z0-9]+\.min\.js|analytics\.js|snowplow/i;
const SPOOR_ADVERTENTIES = /fbq\(|fbevents|gclid|conversion_?id|googleadservices|_linkedin_|ttq\.|uetq|pintrk|snaptr/i;
/* Sites die als app zijn gebouwd laden meetcode vaak via een keten van scripts (mollie.com op Framer
   had een Tag Manager met advertentietags die in de pagina nergens te zien was). Daar zeggen we
   nooit dat iets ontbreekt, alleen wat we wel vinden. */
const APP_SPOOR = /framerusercontent\.com|<!-- Made in Framer|__NEXT_DATA__|\/_next\/static|\/_nuxt\/|___gatsby|\/_zones\/|webpack(Chunk|JsonP)|data-reactroot|ng-version=|id=["']__nuxt|window\.__NUXT__|__SAPPER__|__sveltekit|data-svelte|shimport@|__remixContext|astro-island|data-server-rendered|data-v-app/i;
/* Een los module-script is nog geen app: als we alle eigen scripts hebben gelezen, weten we genoeg. */
const MODULE_SPOOR = /<script[^>]{0,300}type=["']module["'][^>]{0,300}src=/i;
export function twijfel(ruw, { bezoekers, advertenties }, { scriptsCompleet = false, scripts = [] } = {}) {
  const html = String(ruw || '').slice(0, MAX_SCAN);
  const mist = !bezoekers.length || !advertenties.length;
  if (mist && APP_SPOOR.test(html)) return true;
  if (mist && !scriptsCompleet && MODULE_SPOOR.test(html)) return true;
  // Ook in de eigen scripts: tuinadvies.nl stuurt vanuit main.mjs alles naar een dataLayer,
  // terwijl de pagina zelf geen meetcode toont.
  const teksten = [html, ...scripts.map((js) => String(js || '').slice(0, MAX_SCAN))];
  if (!bezoekers.length && teksten.some((t) => SPOOR_BEZOEKERS.test(t))) return true;
  if (!advertenties.length && teksten.some((t) => SPOOR_ADVERTENTIES.test(t))) return true;
  return false;
}

/* Veel Nederlandse sites laden meetcode pas na de cookiemelding, via een eigen script
   (powerfly.nl: cookies.js zet Google Analytics neer). Daarom lezen we ook de eigen scripts
   van de site, hooguit vier, bibliotheken overgeslagen, scripts met een veelzeggende naam eerst. */
export const MAX_SCRIPTS = 4;
const BIBLIOTHEEK = /\/vendor\/|\.min\.js(\?|$)|jquery|gsap|swiper|lenis|bootstrap|polyfill|lottie|three\./i;
const HINT = /cookie|consent|track|analytic|gtm|gtag|pixel|tag/i;
export function eigenScripts(ruw, host) {
  const html = String(ruw || '').slice(0, MAX_SCAN);
  const kaal = host.replace(/^www\./, '');
  const urls = new Set();
  for (const m of html.matchAll(/<script\b[^>]{0,300}?\bsrc=["']([^"'<>\s]{1,300})["']/gi)) {
    try {
      const u = new URL(m[1], 'https://' + host + '/');
      if (u.protocol !== 'https:' || u.hostname.replace(/^www\./, '') !== kaal || BIBLIOTHEEK.test(u.pathname)) continue;
      urls.add(u.href);
    } catch { /* ongeldige src overslaan */ }
    if (urls.size > 40) break;
  }
  const lijst = [...urls].sort((a, b) => Number(HINT.test(b)) - Number(HINT.test(a)));
  return { kies: lijst.slice(0, MAX_SCRIPTS), compleet: lijst.length <= MAX_SCRIPTS };
}

const voegToe = (doel, extra) => {
  doel.bezoekers = [...new Set([...doel.bezoekers, ...extra.bezoekers])];
  doel.advertenties = [...new Set([...doel.advertenties, ...extra.advertenties])];
  if (extra.gtm) doel.gtm = [...new Set([...doel.gtm, ...extra.gtm])].slice(0, 2);
};

const BOTMUUR = /_cf_chl_opt|challenge-platform|cf-browser-verification|<title>\s{0,5}(Just a moment|Attention Required|Een ogenblik)|_Incapsula_Resource|captcha-delivery\.com|datadome|sucuri_cloudproxy|px-captcha|perimeterx/i;

/* Eén site meten. haal is in te wisselen voor tests. Gooit als de site niet te lezen is. */
export async function meetSite(host, { haal = haalTekst } = {}) {
  const h = normaliseerHost(host);
  if (!h) throw new Error('ongeldige site');
  const eind = Date.now() + TIJDSLIMIET_MS;
  const budget = { n: BUDGET_PER_SITE };
  let html;
  try { html = await haal('https://' + h + '/', { eind, budget }); }
  catch (e) {
    if (h.startsWith('www.') || Date.now() >= eind) throw e;
    html = await haal('https://www.' + h + '/', { eind, budget });
  }
  if (!html || html.length < 200) throw new Error('lege pagina');
  // Beveiligingspagina in plaats van de site (Cloudflare gaf robpeetoom.com een controlepagina): niets beweren.
  if (BOTMUUR.test(html.slice(0, MAX_SCAN))) throw new Error('beveiligingspagina');
  const gevonden = herken(html);
  let scriptsCompleet = false, scripts = [];
  if (!gevonden.bezoekers.length || !gevonden.advertenties.length) {
    const { kies, compleet } = eigenScripts(html, h);
    const teksten = await Promise.all(kies.map((u) => haal(u, { eind, budget, alleenSite: h.replace(/^www\./, ''), maxBytes: MAX_SCRIPT_BYTES }).catch(() => null)));
    teksten.forEach((js) => { if (js) voegToe(gevonden, herken(js)); });
    scriptsCompleet = compleet && teksten.every(Boolean);
    scripts = teksten.filter(Boolean);
  }
  for (const id of gevonden.gtm) {
    try {
      const js = await haal('https://www.googletagmanager.com/gtm.js?id=' + id, { eind: Math.min(eind + 2000, Date.now() + 3000), budget, alleenSite: 'googletagmanager.com' });
      voegToe(gevonden, herkenGtm(js));
    } catch { /* container niet te lezen: we tellen alleen wat in de pagina staat */ }
  }
  // Tag Manager waarin we geen enkele tag herkennen (nu.nl): de meting zit dan ergens anders. Niets beweren.
  if (gevonden.gtm.length && !gevonden.bezoekers.length && !gevonden.advertenties.length) throw new Error('onzeker');
  if (gevonden.gtm.length && !gevonden.bezoekers.length) gevonden.bezoekers.push('Google Tag Manager');
  // Twijfel = vaag laten. Sporen van meetcode die via scripts wordt geladen, maar niets concreets
  // gevonden (hema.nl laadt Tag Manager vanuit een bundel): dan beweren we niets.
  // Bij twijfel tonen we alleen wat we zeker weten (besluit Dimas 09-12); niets gevonden = vaag.
  const r = twijfel(html, gevonden, { scriptsCompleet, scripts }) ? alleenGevonden(gevonden) : uitkomst(gevonden);
  if (!r) throw new Error('onzeker');
  return { site: h, ...r, bezoekers: gevonden.bezoekers, advertenties: gevonden.advertenties };
}

/* Meerdere sites tegelijk; een site die niet lukt geeft null (blijft vaag in beeld). */
export async function meetSites(hosts, opties) {
  const lijst = [...new Set(hosts.map(normaliseerHost).filter(Boolean))].slice(0, 4);
  const res = await Promise.all(lijst.map((h) => meetSite(h, opties).catch(() => null)));
  return Object.fromEntries(lijst.map((h, i) => [h, res[i]]));
}
