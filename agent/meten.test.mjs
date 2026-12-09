// Draaien: node --test agent/meten.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliseerHost, isPubliekIp, herken, herkenGtm, twijfel, uitkomst, meetSite, haalTekst, eigenScripts, alleenGevonden } from './meten.mjs';

test('normaliseerHost maakt van invoer een kale domeinnaam', () => {
  assert.equal(normaliseerHost('https://www.Talynd.com/contact?x=1'), 'www.talynd.com');
  assert.equal(normaliseerHost('talynd.com'), 'talynd.com');
  assert.equal(normaliseerHost('  bureau-a.nl/  '), 'bureau-a.nl');
});

test('normaliseerHost weigert IP-adressen, interne namen en trucs', () => {
  for (const slecht of ['127.0.0.1', 'http://169.254.169.254/latest', '[::1]', 'localhost', 'intranet.local',
    'user@evil.com', 'http://a@b.com', 'printer.lan', 'x', '', 'nas.home', 'site.test', 'a..b.nl', 'evil.com:8080/x']) {
    const u = normaliseerHost(slecht);
    assert.ok(u === null || u === 'evil.com', slecht + ' gaf ' + u);
  }
  assert.equal(normaliseerHost(123), null);
});

test('isPubliekIp laat alleen publieke adressen door', () => {
  for (const nee of ['::127.0.0.1', '::7f00:1', '2002:7f00:1::', '100::1', 'fec0::1', '0:0:0:0:0:ffff:7f00:1', '198.51.100.7', '203.0.113.9', '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])
    assert.equal(isPubliekIp(nee), false, nee);
  for (const ja of ['8.8.8.8', '76.76.21.21', '2606:4700::1111']) assert.equal(isPubliekIp(ja), true, ja);
});

test('herken vindt bezoekers- en advertentiecode', () => {
  const html = '<script src="https://www.googletagmanager.com/gtag/js?id=G-ABC123"></script>'
    + '<script>!function(f,b,e,v){}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");fbq("init","1")</script>'
    + '<script>(function(w,d,s,l,i){})(window,document,"script","dataLayer","GTM-AB12CD");</script>';
  const r = herken(html);
  assert.deepEqual(r.bezoekers, ['Google Analytics']);
  assert.deepEqual(r.advertenties, ['Meta-pixel']);
  assert.deepEqual(r.gtm, ['GTM-AB12CD']);
});

test('uitkomst geeft vier standen', () => {
  assert.equal(uitkomst({ bezoekers: ['a'], advertenties: ['b'] }).stand, 'goed');
  assert.equal(uitkomst({ bezoekers: ['a'], advertenties: [] }).tekst, 'Alleen bezoekers');
  assert.equal(uitkomst({ bezoekers: [], advertenties: ['Meta-pixel'] }).tekst, 'Meta, bezoekers niet');
  assert.equal(uitkomst({ bezoekers: [], advertenties: [] }).stand, 'mis');
});

test('uitkomst noemt de advertentiekanalen', () => {
  assert.equal(uitkomst({ bezoekers: ['a'], advertenties: ['Google Ads'] }).tekst, 'Google');
  assert.equal(uitkomst({ bezoekers: ['a'], advertenties: ['Google Ads', 'Floodlight', 'Meta-pixel'] }).tekst, 'Google en Meta');
  assert.equal(uitkomst({ bezoekers: ['a'], advertenties: ['Google Ads', 'Meta-pixel', 'LinkedIn-tag'] }).tekst, 'Google, Meta en LinkedIn');
  assert.equal(uitkomst({ bezoekers: ['a'], advertenties: ['Google Ads', 'Meta-pixel', 'LinkedIn-tag', 'TikTok-pixel'] }).tekst, 'Google, Meta +2');
});

test('meetSite leest ook de Tag Manager-container', async () => {
  const opgehaald = [];
  const haal = async (url) => {
    opgehaald.push(url);
    if (url.includes('gtm.js')) return 'x "function":"__awct" x "function":"__googtag" x';
    return '<html>' + 'x'.repeat(300) + 'GTM-ZZ99ZZ</html>';
  };
  const r = await meetSite('voorbeeld.nl', { haal });
  assert.equal(r.stand, 'goed');
  assert.ok(opgehaald.some((u) => u === 'https://www.googletagmanager.com/gtm.js?id=GTM-ZZ99ZZ'));
});

test('meetSite gooit bij een lege pagina, zodat het vak vaag blijft', async () => {
  await assert.rejects(meetSite('voorbeeld.nl', { haal: async () => 'kort' }));
  await assert.rejects(meetSite('127.0.0.1', { haal: async () => 'x'.repeat(500) }));
});

test('haalTekst weigert interne adressen en vreemde poorten vóór verbinden', async () => {
  await assert.rejects(haalTekst('http://127.0.0.1/'));
  await assert.rejects(haalTekst('http://localhost/'));
  await assert.rejects(haalTekst('https://voorbeeld.nl:8443/'));
  await assert.rejects(haalTekst('file:///etc/passwd'));
});

test('herkenGtm telt de standaardbibliotheek niet als advertentie (nu.nl, 09-12)', () => {
  const bibliotheek = 'var Sj={"https://www.google.com":"/g","https://www.googleadservices.com":"/as","https://pagead2.googlesyndication.com":"/gs"};AW-123456789';
  assert.deepEqual(herkenGtm(bibliotheek).advertenties, []);
  assert.deepEqual(herkenGtm('{"function":"__awct","vtp_conversionId":"1"}').advertenties, ['Google Ads']);
  assert.deepEqual(herkenGtm('{"function":"__html","vtp_html":"<script>fbq(\\"init\\",\\"1\\")</script> connect.facebook.net/en_US/fbevents.js"}').advertenties, ['Meta-pixel']);
});

test('herken ziet Ahrefs en Framer als bezoekersmeting (mollie.com, 09-12)', () => {
  assert.deepEqual(herken('<script src="https://analytics.ahrefs.com/analytics.js"></script><script src="https://events.framer.com/script?v=2"></script>').bezoekers, ['Ahrefs', 'Framer']);
});

test('twijfel: sporen van meetcode zonder concrete treffer blijven vaag (hema.nl, 09-12)', () => {
  assert.equal(twijfel('<script>GtmSoftNavTracker</script>', { bezoekers: [], advertenties: [] }), true);
  assert.equal(twijfel('<script>window.dataLayer=[]</script>', { bezoekers: [], advertenties: [] }), true);
  assert.equal(twijfel('<p>Welkom bij onze bakkerij</p>', { bezoekers: [], advertenties: [] }), false);
  assert.equal(twijfel('<script>gclid</script>', { bezoekers: ['GA'], advertenties: [] }), true);
});

test('twijfel: app-achtige site zegt nooit dat iets ontbreekt (mollie.com, 09-12)', () => {
  const framer = '<!-- Made in Framer · framer.com --><script src="https://analytics.ahrefs.com/analytics.js"></script>';
  assert.equal(twijfel(framer, { bezoekers: ['Ahrefs'], advertenties: [] }), true);
  assert.equal(twijfel(framer, { bezoekers: ['Ahrefs'], advertenties: ['Meta-pixel'] }), false);
  assert.equal(twijfel('<link href="/wp-content/themes/x/style.css">', { bezoekers: [], advertenties: [] }), false);
});

test('herken blijft snel op een opzettelijk vreemde pagina (ReDoS, security-review 09-12)', () => {
  const t0 = Date.now();
  herken('connect.facebook.net/'.repeat(80000));
  twijfel('<script ' + "type='module' ".repeat(80000), { bezoekers: [], advertenties: [] });
  herkenGtm('fbq('.repeat(200000));
  assert.ok(Date.now() - t0 < 1500, 'duurde ' + (Date.now() - t0) + ' ms');
});

test('eigenScripts pakt alleen eigen scripts, cookie-script eerst, bibliotheken niet', () => {
  const html = '<script src="/assets/js/site.js"></script><script src="/assets/js/vendor/gsap.min.js"></script>'
    + '<script src="https://cdn.ander.nl/x.js"></script><script src="https://www.voorbeeld.nl/js/cookies.js?v=1"></script>';
  const { kies, compleet } = eigenScripts(html, 'voorbeeld.nl');
  assert.deepEqual(kies, ['https://www.voorbeeld.nl/js/cookies.js?v=1', 'https://voorbeeld.nl/assets/js/site.js']);
  assert.equal(compleet, true);
});

test('meetcode achter de cookiemelding wordt gevonden via het eigen script', async () => {
  const html = '<html><head><script type="module" src="/js/hero.js"></script><script src="/js/cookies.js"></script></head><body>' + 'x'.repeat(300) + '</body></html>';
  const bestanden = {
    'https://voorbeeld.nl/': html,
    'https://voorbeeld.nl/js/cookies.js': 'const id="G-K3WPVN0C8C"; load("https://www.googletagmanager.com/gtag/js?id="+id);',
    'https://voorbeeld.nl/js/hero.js': 'animate()',
  };
  const haal = async (u) => { if (!(u in bestanden)) throw new Error('404'); return bestanden[u]; };
  const r = await meetSite('voorbeeld.nl', { haal });
  assert.equal(r.tekst, 'Alleen bezoekers');
});

test('lukt een eigen script niet, dan blijft een site met module-script vaag', async () => {
  const html = '<html><script type="module" src="/js/hero.js"></script>' + 'x'.repeat(300) + '</html>';
  const haal = async (u) => { if (u === 'https://voorbeeld.nl/') return html; throw new Error('time-out'); };
  await assert.rejects(meetSite('voorbeeld.nl', { haal }), /onzeker/);
});

test('app-site: alleen tonen wat we vinden', async () => {
  assert.deepEqual(alleenGevonden({ bezoekers: ['Google Analytics'], advertenties: [] }), { stand: 'half', tekst: 'Meet bezoekers' });
  assert.equal(alleenGevonden({ bezoekers: [], advertenties: ['Meta-pixel'] }).tekst, 'Meta');
  assert.equal(alleenGevonden({ bezoekers: [], advertenties: [] }), null);
  const html = '<html><script id="__NEXT_DATA__"></script><script async src="https://www.googletagmanager.com/gtag/js?id=G-ABCDEF1234"></script>' + 'x'.repeat(300) + '</html>';
  const r = await meetSite('voorbeeld.nl', { haal: async (u) => { if (u === 'https://voorbeeld.nl/') return html; throw new Error('404'); } });
  assert.equal(r.tekst, 'Meet bezoekers');
});

test('dataLayer in een eigen script = twijfel, nooit "Geen meetcode"', async () => {
  const html = '<html><script type="module" src="/js/main.mjs"></script>' + 'x'.repeat(300) + '</html>';
  const haal = async (u) => u === 'https://voorbeeld.nl/' ? html : 'window.dataLayer.push({event:"view"})';
  await assert.rejects(meetSite('voorbeeld.nl', { haal }), /onzeker/);
});

test('Svelte-, Remix- en Astro-sites tellen als app-site', () => {
  for (const html of ['<script>__SAPPER__={}</script>', '<div data-svelte-h="x">', '<script>window.__remixContext={}</script>', '<astro-island uid="1">']) {
    assert.equal(twijfel(html, { bezoekers: [], advertenties: [] }), true, html);
  }
});

test('beveiligingspagina (Cloudflare) blijft vaag', async () => {
  const html = '<html><head><title>Just a moment...</title></head><body><script>window._cf_chl_opt={}</script>' + 'x'.repeat(300) + '</body></html>';
  await assert.rejects(meetSite('voorbeeld.nl', { haal: async () => html }), /beveiligingspagina/);
});

test('review 09-12: IPv4-translated reeks geblokt, gewone IPv4 niet', () => {
  assert.equal(isPubliekIp('::ffff:0:7f00:1'), false);
  assert.equal(isPubliekIp('8.8.8.8'), true);
  assert.equal(isPubliekIp('93.184.216.34'), true);
});

test('review 09-12: script-verzoek naar andere host of http wordt geweigerd, budget telt', async () => {
  await assert.rejects(haalTekst('https://evil.example.com/x.js', { alleenSite: 'voorbeeld.nl' }), /andere host/);
  await assert.rejects(haalTekst('http://voorbeeld.nl/x.js', { alleenSite: 'voorbeeld.nl' }), /andere host/);
  await assert.rejects(haalTekst('https://voorbeeld.nl/', { budget: { n: 0 } }), /budget op/);
});
