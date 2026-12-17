// TALYND — Main JavaScript

/* ---------- Announcement bar ---------- */
const announce = document.getElementById("announce");
const announceClose = document.getElementById("announceClose");
if (announce && announceClose) {
  if (sessionStorage.getItem("talynd_announce_closed") === "1") announce.classList.add("hidden");
  announceClose.addEventListener("click", () => {
    announce.classList.add("hidden");
    sessionStorage.setItem("talynd_announce_closed", "1");
  });
}

/* ---------- Hero video: ensure autoplay loop ---------- */
document.querySelectorAll("video[autoplay]").forEach((vid) => {
  vid.muted = true;
  const tryPlay = () => { const p = vid.play(); if (p && p.catch) p.catch(() => {}); };
  tryPlay();
  vid.addEventListener("loadeddata", tryPlay);
  vid.addEventListener("canplay", tryPlay);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tryPlay(); });
});

/* ---------- Mobile menu ---------- */
const navbar = document.getElementById("navbar");
const navToggle = document.getElementById("navToggle");
if (navbar && navToggle) {
  navToggle.addEventListener("click", () => navbar.classList.toggle("open"));
  navbar.querySelectorAll(".navbar__mobile a").forEach(a =>
    a.addEventListener("click", () => navbar.classList.remove("open"))
  );
}

/* ---------- Smooth anchor scroll ---------- */
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener("click", e => {
    const id = link.getAttribute("href");
    if (id.length < 2) return;
    const target = document.querySelector(id);
    if (target) {
      e.preventDefault();
      const top = target.getBoundingClientRect().top + window.scrollY - 70;
      window.scrollTo({ top, behavior: "smooth" });
    }
  });
});

/* ---------- Rotating hero word ---------- */
const rotator = document.getElementById("rotator");
if (rotator) {
  const words = ["makelaars", "beleggers", "beheerders", "operators"];
  let i = 0;
  setInterval(() => {
    i = (i + 1) % words.length;
    rotator.style.animation = "none";
    void rotator.offsetWidth;
    rotator.textContent = words[i];
    rotator.style.animation = "wordIn 0.5s ease";
  }, 2600);
}

/* ---------- Feature tabs (How it works) ---------- */
const tabs = document.querySelectorAll("#tabs .tab");
const howPanel = document.getElementById("howPanel");
const panelLabels = [
  "[SCREENSHOT: dashboard / Pipedrive pipeline, stap 1: Intake op locatie]",
  "[SCREENSHOT: analyse & plan, tools, scope en verwacht resultaat]",
  "[SCREENSHOT: systeem in aanbouw, workflows, koppelingen, database]",
  "[SCREENSHOT: opgeleverd systeem, training & overdracht afgerond]"
];
tabs.forEach(tab => {
  tab.addEventListener("click", () => {
    tabs.forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    const idx = parseInt(tab.dataset.tab, 10);
    if (howPanel && panelLabels[idx]) howPanel.setAttribute("data-label", panelLabels[idx]);
  });
});

/* ---------- Testimonial slider ---------- */
const track = document.getElementById("tmnlTrack");
const prevBtn = document.getElementById("tmnlPrev");
const nextBtn = document.getElementById("tmnlNext");
if (track && prevBtn && nextBtn) {
  // De baan is een echte scroll-container met scroll-snap. Swipen en trackpad
  // werken daardoor native, en de browser laat niet voorbij het einde scrollen.
  // De pijlen verschuiven precies een kaart plus de tussenruimte.
  const EIND_MARGE_PX = 2;

  const maxScroll = () => Math.max(0, track.scrollWidth - track.clientWidth);

  // Positie van elke kaart binnen de baan, los van offsetParent.
  const kaartPosities = () => {
    const basis = track.getBoundingClientRect().left - track.scrollLeft;
    return Array.from(track.children, (k) => Math.round(k.getBoundingClientRect().left - basis));
  };

  const syncKnoppen = () => {
    const max = maxScroll();
    // Terugval: mocht een browser toch voorbij het einde komen, zet hem terug.
    if (track.scrollLeft > max + EIND_MARGE_PX) track.scrollLeft = max;
    prevBtn.disabled = track.scrollLeft <= EIND_MARGE_PX;
    nextBtn.disabled = track.scrollLeft >= max - EIND_MARGE_PX;
  };

  // Absoluut doel per kaart in plaats van een optelling bij de huidige positie,
  // zodat snel klikken tijdens een lopende animatie niet kan doorschieten.
  // Tijdens een lopende animatie rekenen we vanaf het doel en niet vanaf de
  // positie van dat moment, anders wordt een tweede klik ingeslikt.
  const ANIMATIE_MS = 600;
  let lopendDoel = null;
  let doelTimer = null;

  const stap = (richting) => {
    const posities = kaartPosities();
    const max = maxScroll();
    const vanaf = lopendDoel === null ? track.scrollLeft : lopendDoel;
    const gevonden = richting > 0
      ? posities.find((p) => p > vanaf + EIND_MARGE_PX)
      : [...posities].reverse().find((p) => p < vanaf - EIND_MARGE_PX);
    const doel = gevonden === undefined ? (richting > 0 ? max : 0) : gevonden;
    const veilig = Math.max(0, Math.min(doel, max));

    lopendDoel = veilig;
    clearTimeout(doelTimer);
    doelTimer = setTimeout(() => { lopendDoel = null; }, ANIMATIE_MS);

    track.scrollTo({ left: veilig, behavior: "smooth" });
  };
  prevBtn.addEventListener("click", () => stap(-1));
  nextBtn.addEventListener("click", () => stap(1));
  track.addEventListener("scroll", syncKnoppen, { passive: true });

  let resizeTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(syncKnoppen, 120);
  });

  syncKnoppen();
}

/* ---------- Fade-in-up on scroll ---------- */
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;
const reveals = Array.from(document.querySelectorAll(".fade-in-up"));

function runCounters(el) {
  el.querySelectorAll("[data-count]").forEach(animateCount);
}

if (reduceMotion || !("IntersectionObserver" in window)) {
  root.classList.add("reveal-fallback");
  reveals.forEach(el => { el.classList.add("visible"); runCounters(el); });
} else {
  const io = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        runCounters(entry.target);
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
  reveals.forEach(el => io.observe(el));

  // Robustness: in some contexts (inactive/background/capture iframes) the
  // IntersectionObserver callback never fires AND CSS transitions are frozen,
  // so a 0->1 opacity transition stays pinned at 0 and the page reads blank.
  // Timers still fire, so probe after load: if nothing revealed or a revealed
  // element is still stuck at opacity 0, force everything visible with no
  // transition. Active viewers pass this probe and keep the animation.
  setTimeout(() => {
    const probe = reveals.find(el => el.classList.contains("visible"));
    const frozen = !probe || getComputedStyle(probe).opacity === "0";
    if (frozen) {
      root.classList.add("reveal-fallback");
      reveals.forEach(runCounters);
    }
  }, 700);
}

/* ---------- Animated counters ---------- */
function animateCount(el) {
  if (el.dataset.counted) return;
  el.dataset.counted = "1";
  const target = parseFloat(el.dataset.count);
  if (isNaN(target)) return;
  if (reduceMotion) { el.textContent = el.dataset.count; return; }
  const duration = 1100;
  const start = performance.now();
  const ease = t => 1 - Math.pow(1 - t, 3);
  function frame(now) {
    const p = Math.min((now - start) / duration, 1);
    el.textContent = Math.round(ease(p) * target).toString();
    if (p < 1) requestAnimationFrame(frame);
    else el.textContent = target.toString();
  }
  requestAnimationFrame(frame);
}

/* ---------- Cookiemelding en Google Analytics (15-12) ----------
   Analytics laadt pas na Akkoord, en alleen op talynd.com zelf. De keuze geldt een jaar en is te wijzigen
   via Cookies in de footer. De oude sleutel talynd_cookie_ok was geen toestemming en telt niet mee. */
(function () {
  var GA_ID = "G-KJ5YRXH5D0";
  var SLEUTEL = "talynd_meten";
  var JAAR_S = 365 * 24 * 60 * 60;
  var opTalynd = /(^|\.)talynd\.com$/.test(location.hostname);

  function leesKeuze() {
    try {
      var k = JSON.parse(localStorage.getItem(SLEUTEL));
      return k && Date.now() - k.op < JAAR_S * 1000 ? k.keuze : null;
    } catch (e) { return null; }
  }
  function bewaarKeuze(keuze) {
    try { localStorage.setItem(SLEUTEL, JSON.stringify({ keuze: keuze, op: Date.now() })); }
    catch (e) { /* opslag geblokkeerd: dan vragen we het bij het volgende bezoek opnieuw */ }
  }
  function startMeten() {
    if (!GA_ID || !opTalynd) return;
    window["ga-disable-" + GA_ID] = false;
    if (window.gtag) return;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false, cookie_expires: JAAR_S });
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtag/js?id=" + GA_ID;
    document.head.appendChild(script);
  }
  function stopMeten() {
    window["ga-disable-" + GA_ID] = true;
    document.cookie.split("; ").forEach(function (c) {
      var naam = c.split("=")[0];
      if (naam.indexOf("_ga") !== 0) return;
      document.cookie = naam + "=; path=/; max-age=0";
      document.cookie = naam + "=; path=/; max-age=0; domain=.talynd.com";
    });
  }

  var links = document.querySelector(".footer__legal-links");
  if (links) {
    var knop = document.createElement("a");
    knop.href = "#cookies";
    knop.setAttribute("role", "button");
    knop.textContent = "Cookies";
    knop.addEventListener("click", function (e) { e.preventDefault(); toonMelding(); document.getElementById("ckDecline").focus(); });
    links.appendChild(knop);
  }

  var keuze = leesKeuze();
  if (keuze === "ja") startMeten();
  else if (!keuze) toonMelding();

  function toonMelding() {
    if (document.querySelector(".ck-bar")) return;

    // Inject CSS
    var style = document.createElement("style");
    style.textContent = [
      ".ck-bar{position:fixed;bottom:20px;left:50%;transform:translateX(-50%) translateY(120px);",
      "z-index:9999;background:#fff;color:#040e1f;",
      "padding:14px 18px 14px 20px;display:flex;align-items:center;justify-content:space-between;",
      "gap:16px;flex-wrap:wrap;font-family:'Inter',sans-serif;font-size:13px;",
      "line-height:1.5;border-radius:14px;width:calc(100% - 40px);max-width:780px;",
      "box-shadow:0 4px 32px rgba(4,14,31,0.13),0 1px 4px rgba(4,14,31,0.07);",
      "border:1px solid #e7eaef;",
      "transition:transform 0.38s cubic-bezier(0.22,1,0.36,1),opacity 0.38s ease;opacity:0;}",
      ".ck-bar.ck-visible{transform:translateX(-50%) translateY(0);opacity:1;}",
      ".ck-bar__text{flex:1;min-width:0;color:#404c60;}",
      ".ck-bar__text a{color:#00847d;text-decoration:underline;text-underline-offset:3px;}",
      ".ck-bar__actions{display:flex;gap:8px;flex-shrink:0;}",
      ".ck-btn{font-family:'Inter',sans-serif;font-size:13px;font-weight:500;",
      "padding:7px 16px;border-radius:20px;cursor:pointer;transition:all 0.18s ease;}",
      ".ck-btn--accept{background:#040e1f;color:#fff;border:none;}",
      ".ck-btn--accept:hover{background:#1a2a4a;}",
      ".ck-btn--info{background:transparent;color:#040e1f;border:1px solid #040e1f;}",
      ".ck-btn--info:hover{background:#eef2f6;}",
      "@media(max-width:600px){.ck-bar{bottom:12px;padding:12px 14px;gap:12px;}",
      ".ck-bar__actions{width:100%;justify-content:flex-end;}}"
    ].join("");
    document.head.appendChild(style);

    // Inject HTML
    var bar = document.createElement("div");
    bar.className = "ck-bar";
    bar.setAttribute("role", "region");
    bar.setAttribute("aria-label", "Cookiemelding");
    bar.innerHTML = [
      '<p class="ck-bar__text">',
      "Mogen we met cookies van Google bijhouden welke pagina's je bekijkt? Zo zien we wat er beter kan. ",
      '<a href="/privacybeleid#cookies">Meer informatie</a>',
      "</p>",
      '<div class="ck-bar__actions">',
      '<button class="ck-btn ck-btn--info" id="ckDecline">Weigeren</button>',
      '<button class="ck-btn ck-btn--accept" id="ckAccept">Akkoord</button>',
      "</div>"
    ].join("");
    document.body.appendChild(bar);

    // Animate in after short delay
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        bar.classList.add("ck-visible");
      });
    });

    function kies(keuze) {
      bewaarKeuze(keuze);
      if (keuze === "ja") startMeten(); else stopMeten();
      bar.classList.remove("ck-visible");
      setTimeout(function () { bar.remove(); }, 400);
    }

    document.getElementById("ckAccept").addEventListener("click", function () { kies("ja"); });
    document.getElementById("ckDecline").addEventListener("click", function () { kies("nee"); });
  }
})();

/* ---------- V2: filmwidget opent de reel in een lightbox ---------- */
(function () {
  const open = document.getElementById("reelOpen"), dialog = document.getElementById("reelDialog");
  const video = document.getElementById("reelVideo"), close = document.getElementById("reelClose");
  if (!open || !dialog || !video) return;
  const sluit = () => { video.pause(); if (dialog.open) dialog.close(); };
  open.addEventListener("click", () => {
    if (typeof dialog.showModal !== "function") { video.scrollIntoView(); return; }
    dialog.showModal(); video.currentTime = 0; video.muted = false;
    const p = video.play(); if (p && p.catch) p.catch(() => {});
  });
  close.addEventListener("click", sluit);
  dialog.addEventListener("click", (e) => { if (e.target === dialog) sluit(); });
  dialog.addEventListener("close", () => video.pause());
})();

/* ---------- V2: het filmpje in de hero speelt altijd, ook na terugkomen ---------- */
(function () {
  const clip = document.querySelector(".vw__video");
  if (!clip) return;
  const speel = () => {
    const p = clip.play();
    if (!p || !p.catch) return;
    p.catch((fout) => {
      /* iOS in spaarstand weigert autoplay: Safari speelt de MP4 dan wel als img */
      if (fout.name !== "NotAllowedError" || !/Apple/.test(navigator.vendor) || !clip.currentSrc) return;
      const beeld = document.createElement("img");
      beeld.className = clip.className; beeld.alt = ""; beeld.src = clip.currentSrc;
      clip.replaceWith(beeld);
    });
  };
  const herstart = () => {
    if (document.hidden) return;
    if (clip.error) clip.load();
    speel();
  };
  clip.addEventListener("error", () => setTimeout(() => { clip.load(); speel(); }, 400));
  clip.addEventListener("pause", () => { if (!document.hidden) speel(); });
  clip.addEventListener("canplay", speel);
  window.addEventListener("pageshow", herstart);
  document.addEventListener("visibilitychange", herstart);
  window.addEventListener("focus", herstart);
  herstart();
})();

/* ---------- V2: het woord in de footer komt eenmalig op, letter voor letter ---------- */
(function () {
  const vak = document.querySelector(".footer__wm");
  const woord = vak && vak.querySelector("span");
  if (!woord || !("IntersectionObserver" in window)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const tekst = woord.textContent;
  if (tekst !== "Talynd") return;

  /* Plek van elke groep meten in het hele woord, zodat de letterafstand exact gelijk blijft */
  const knoop = woord.firstChild;
  const links = (n) => { const r = document.createRange(); r.setStart(knoop, n); r.setEnd(knoop, n + 1); return r.getBoundingClientRect().left; };
  const begin = Array.from(tekst).map((_, i) => links(i));
  const maat = parseFloat(getComputedStyle(woord).fontSize);

  woord.textContent = "";
  const letters = Array.from(tekst).map((teken, i) => {
    const g = document.createElement("i");
    g.className = "footer__letters";
    g.textContent = teken;
    g.style.animationDelay = (i * 0.11) + "s";
    woord.appendChild(g);
    return g;
  });
  letters.forEach((g, i) => {
    if (!i) return;
    const verschil = begin[i] - g.getBoundingClientRect().left;
    g.style.marginLeft = (verschil / maat) + "em";
  });

  vak.classList.add("footer__wm--wacht");
  new IntersectionObserver((items, kijker) => {
    if (!items.some((x) => x.isIntersecting)) return;
    vak.classList.remove("footer__wm--wacht");
    vak.classList.add("footer__wm--op");
    kijker.disconnect();
  }, { threshold: 0.25 }).observe(vak);
})();

/* ---------- App-kaarten op de telefoon: oneindig rondlopen, dezelfde logica als de portfolio-slider (28-11).
   Een kopie van alle kaarten links en rechts; staat het vegen stil, dan springen we onzichtbaar terug naar de middelste set.
   De kopieen worden gemaakt voor het app-film-blok hieronder, zodat hun knoppen en stille films gewoon werken. ---------- */
(function () {
  const track = document.querySelector(".apps-grid");
  if (!track) return;
  const originelen = Array.from(track.children).filter((k) => k.classList.contains("appcard"));
  if (originelen.length < 2) return;
  const kopie = (kaart) => {
    const k = kaart.cloneNode(true);
    k.classList.remove("fade-in-up"); k.removeAttribute("data-delay"); k.classList.add("is-kopie");
    k.setAttribute("aria-hidden", "true");
    k.querySelectorAll("a, button").forEach((el) => { el.tabIndex = -1; });
    return k;
  };
  let eersteRechts = null;
  originelen.forEach((k) => { const c = kopie(k); if (!eersteRechts) eersteRechts = c; track.appendChild(c); });
  originelen.slice().reverse().forEach((k) => track.insertBefore(kopie(k), track.firstChild));
  const card = originelen[0];
  const mobiel = () => window.innerWidth <= 760;
  let thuis = 0, ronde = 0, wacht = null;
  function meet() {
    const r = track.getBoundingClientRect(), a = card.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
    thuis = a.left - r.left + track.scrollLeft - pad;
    ronde = eersteRechts.getBoundingClientRect().left - a.left;
  }
  function normaliseer() {
    if (!ronde || !mobiel()) return;
    if (track.scrollLeft >= thuis + ronde - 2) track.scrollLeft -= ronde;
    else if (track.scrollLeft < thuis - 2) track.scrollLeft += ronde;
  }
  function zet() { if (!mobiel()) { track.scrollLeft = 0; return; } meet(); track.scrollLeft = thuis; }
  track.addEventListener("scroll", () => { clearTimeout(wacht); wacht = setTimeout(normaliseer, 140); }, { passive: true });
  window.addEventListener("resize", zet);
  window.addEventListener("load", zet);
  zet();
})();

/* ---------- App-film: het icoon waarop je klikt groeit uit tot de film (27-11) ---------- */
(function () {
  const dialog = document.getElementById("appFilm");
  const knoppen = document.querySelectorAll("[data-appfilm]");
  if (!dialog || !knoppen.length) return;
  const doos = dialog.querySelector(".appfilm__doos"), video = dialog.querySelector("video");
  const balk = dialog.querySelector(".appfilm__balk i"), geluid = dialog.querySelector(".appfilm__geluid"), sluit = dialog.querySelector(".appfilm__sluit");
  const stil = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* Waar het icoon in het eerste beeld van de film staat, als deel van het beeld (1080 x 1920) */
  const ICOON = { x: 390 / 1080, y: 760 / 1920, b: 300 / 1080, h: 300 / 1920, r: 67 / 300 };
  const DUUR = 460, VERLOOP = "cubic-bezier(0.22, 0.9, 0.24, 1)";
  let bron = null, bezig = false;
  /* Meerdere films in één venster (27-11): de knop zegt welke (data-appfilm="cs" of "rc") */
  const FILMS = {
    cs: { src: "assets/video/cs-planning-v6n.mp4", poster: "assets/video/cs-planning-v6n-poster.jpg", naam: "CS Planning" },
    "cs-mw": { src: "assets/video/cs-planning-medewerkers-v4n.mp4", poster: "assets/video/cs-planning-medewerkers-v4n-poster.jpg", naam: "CS Planning voor medewerkers" },
    rc: { src: "assets/video/reformed-nl-v5.mp4", poster: "assets/video/reformed-nl-v5-poster.jpg", naam: "Reformed Collective" },
    via: { src: "assets/video/via-nl-v8g.mp4", poster: "assets/video/via-nl-v8g-poster.jpg", naam: "VIA Vastgoed" },
  };
  let film = FILMS.cs;
  function kiesFilm(knop) {
    const f = FILMS[knop.dataset.appfilm] || FILMS.cs, bronEl = video.querySelector("source"); film = f;
    if (bronEl.getAttribute("src") === f.src) return;
    bronEl.setAttribute("src", f.src); video.poster = f.poster;
    dialog.style.setProperty("--appfilm-poster", `url(/${f.poster})`); dialog.setAttribute("aria-label", "Film: de app " + f.naam);
    video.load();
  }

  /* De film staat klaar in het midden. Voor de beweging leggen we het icoon in de film precies op het icoon van de pagina. */
  function standen() {
    const f = doos.getBoundingClientRect(), i = bron.getBoundingClientRect();
    const s = i.width / (f.width * ICOON.b);
    const tx = i.left - f.left - f.width * ICOON.x * s, ty = i.top - f.top - f.height * ICOON.y * s;
    const rIcoon = f.width * ICOON.b * ICOON.r;
    const dicht = `inset(${f.height * ICOON.y}px ${f.width * (1 - ICOON.x - ICOON.b)}px ${f.height * (1 - ICOON.y - ICOON.h)}px ${f.width * ICOON.x}px round ${rIcoon}px)`;
    const open = `inset(0px 0px 0px 0px round ${parseFloat(getComputedStyle(doos).borderRadius) || 24}px)`;
    return { van: { transform: `translate(${tx}px, ${ty}px) scale(${s})`, clipPath: dicht }, naar: { transform: "translate(0px, 0px) scale(1)", clipPath: open } };
  }
  function speel() { const p = video.play(); if (p && p.catch) p.catch(() => {}); }

  function openen(knop) {
    if (bezig || dialog.open) return;
    const kaart = knop.closest(".appcard, .casefilm, .case") || document;
    bron = kaart.querySelector("[data-appfilm-icoon]") || knop;
    kiesFilm(knop);
    if (typeof dialog.showModal !== "function") { window.open(video.currentSrc || video.querySelector("source").src, "_blank"); return; }
    dialog.showModal(); video.currentTime = 0; video.muted = geluid.getAttribute("aria-pressed") === "true";
    speel();   /* direct in de klik, anders weigert Safari het geluid */
    requestAnimationFrame(() => dialog.classList.add("is-open"));
    if (stil || !doos.animate) return;
    if (film.morph === false) {   /* film zonder icoon in het eerste beeld: het venster zoomt zacht open */
      bezig = true; const z = doos.animate([{ opacity: 0, transform: "scale(0.92)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: VERLOOP, fill: "both" });
      z.onfinish = () => { z.cancel(); bezig = false; }; return; }
    bezig = true; bron.style.visibility = "hidden";
    const { van, naar } = standen();
    const a = doos.animate([van, naar], { duration: DUUR, easing: VERLOOP, fill: "both" });
    a.onfinish = () => { a.cancel(); bezig = false; };
  }
  function sluiten() {
    if (bezig || !dialog.open) return;
    video.pause(); dialog.classList.remove("is-open");
    dialog.classList.add("is-poster");   /* het eerste beeld (het icoon) erover, zodat de film terugkrimpt tot het icoon */
    const klaar = () => { if (bron) bron.style.visibility = ""; dialog.close(); dialog.classList.remove("is-poster"); bezig = false; video.currentTime = 0; balk.style.width = "0"; };
    if (stil || !doos.animate || !bron || !document.body.contains(bron)) return klaar();
    if (film.morph === false) { dialog.classList.remove("is-poster"); bezig = true; const z = doos.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.94)" }], { duration: 240, easing: "ease-in", fill: "both" }); z.onfinish = () => { klaar(); z.cancel(); }; return; }
    bezig = true;
    const { van, naar } = standen();
    const a = doos.animate([naar, van], { duration: DUUR - 60, delay: 110, easing: "cubic-bezier(0.5, 0, 0.3, 1)", fill: "both" });
    a.onfinish = () => { klaar(); a.cancel(); };
  }

  knoppen.forEach((k) => k.addEventListener("click", () => openen(k)));
  sluit.addEventListener("click", sluiten);
  dialog.addEventListener("click", (e) => { if (e.target === dialog) sluiten(); });
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); sluiten(); });
  video.addEventListener("click", () => { if (video.ended) { video.currentTime = 0; speel(); } else if (video.paused) speel(); else video.pause(); });
  video.addEventListener("timeupdate", () => { if (video.duration) balk.style.width = (video.currentTime / video.duration) * 100 + "%"; });
  geluid.addEventListener("click", () => { const uit = geluid.getAttribute("aria-pressed") !== "true"; geluid.setAttribute("aria-pressed", String(uit)); geluid.setAttribute("aria-label", uit ? "Geluid aan" : "Geluid uit"); video.muted = uit; });

  /* Kijkvenster (28-11): de korte stille lus speelt alleen als hij in beeld is; een tik op de tegel opent de film met geluid */
  document.querySelectorAll("[data-appfilm-tegel]").forEach((t) => t.addEventListener("click", (e) => { if (!e.target.closest("button")) t.querySelector("button[data-appfilm]").click(); }));
  const lussen = document.querySelectorAll(".appcard__loop");
  if (lussen.length && !stil && "IntersectionObserver" in window) {
    const lo = new IntersectionObserver((items) => { items.forEach((it) => { const v = it.target;
      if (it.isIntersecting) { if (v.preload === "none") v.preload = "auto"; const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause(); }); }, { threshold: 0.25 });
    lussen.forEach((v) => lo.observe(v));
  }
  /* Het icoon wiebelt één keer als het in beeld komt, zoals een app die je kunt aantikken. De film laadt dan alvast. */
  const iconen = document.querySelectorAll(".appfilm-icoon");
  if (iconen.length && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((items) => { items.forEach((it) => { if (!it.isIntersecting) return; io.unobserve(it.target); if (it.target.dataset.appfilm === "cs") video.preload = "auto"; if (!stil) setTimeout(() => it.target.classList.add("is-wiebel"), 500); }); }, { threshold: 0.6 });
    iconen.forEach((i) => io.observe(i));
  }
})();

/* Glazen bol: één draai per hover of focus, die altijd afloopt (ook als de muis er al af is). */
(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".gb-bol").forEach((bol) => {
    if (bol.id === "cc-bol") return;
    const doel = bol.closest("a") || bol;
    const draai = () => { if (!bol.classList.contains("is-draai")) bol.classList.add("is-draai"); };
    doel.addEventListener("mouseenter", draai);
    doel.addEventListener("focus", draai);
    bol.addEventListener("animationend", (e) => { if (e.animationName === "gb-draai") bol.classList.remove("is-draai"); });
  });
})();

/* ---------- Mailbalk (17-12): het adres reist mee naar het contactformulier ----------
   In de sessie van dit tabblad en nooit in de url. contact.html leest het en wist het meteen. */
(function () {
  document.querySelectorAll("[data-mailstart]").forEach((form) => {
    const veld = form.querySelector("input[type=email]"), fout = form.querySelector(".mailstart__fout");
    const zetFout = (tekst) => {
      form.classList.toggle("is-fout", !!tekst); fout.textContent = tekst;
      if (tekst) { veld.setAttribute("aria-invalid", "true"); veld.setAttribute("aria-describedby", fout.id); }
      else { veld.removeAttribute("aria-invalid"); veld.removeAttribute("aria-describedby"); }
    };
    form.querySelector(".mailstart__veld").addEventListener("click", () => veld.focus());
    veld.addEventListener("input", () => zetFout(""));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const adres = veld.value.trim();
      if (!/^\S+@\S+\.\S+$/.test(adres)) { zetFout("Vul je e-mailadres in"); veld.focus(); return; }
      try { sessionStorage.setItem("talynd_mail", adres); } catch (err) { /* geen opslag: dan vult iemand het op de contactpagina zelf in */ }
      location.href = form.getAttribute("action");
    });
  });
})();
