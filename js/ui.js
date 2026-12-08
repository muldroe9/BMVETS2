// Gedeelde hulpjes voor de interface: opmaak, deel-links, afdrukken en meldingen voor schermlezers.

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const nf = (d) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmt = (x, d = 0) => (Number.isFinite(x) ? nf(d).format(x) : '–');
export const euro = (x, d = 0) => (Number.isFinite(x) ? `€ ${fmt(x, d)}` : '–');
export const euroKort = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e5 ? `€ ${fmt(x / 1e6, 2)} mln` : euro(x));
/** kg CO2-eq (= GGE) naar tonnen, met één decimaal onder 10 t. */
export const ton = (kg) => `${fmt(kg / 1000, kg > 0 && kg < 10_000 ? 1 : 0)} t`;
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const eenheidTxt = (e) => (e === 'm3' ? 'm³' : e);

/** Leest een getal zoals een Nederlandse gebruiker het typt. */
export const getal = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
};

/** Hoeveelheden leesbaar: 150000000 m³ wordt "150 mln m³". */
export function leesbaar(x, eenheid) {
  if (!Number.isFinite(x) || x === 0) return '';
  const e = eenheidTxt(eenheid);
  if (Math.abs(x) >= 1e9) return `${fmt(x / 1e9, 2)} mrd ${e}`;
  if (Math.abs(x) >= 1e6) return `${fmt(x / 1e6, x >= 1e8 ? 0 : 1)} mln ${e}`;
  return `${fmt(x)} ${e}`;
}

// ---- Routes ----------------------------------------------------------------------------

/** De route zonder parameters, bijvoorbeeld 'leveranciers' uit '#leveranciers?s=...'. */
export const routeNaam = () => decodeURIComponent(location.hash.slice(1).split('?')[0] || '');
const routeParams = () => new URLSearchParams(location.hash.split('?')[1] || '');

// ---- Berekening delen via een link -------------------------------------------------------

const naarB64 = (tekst) => {
  const bytes = new TextEncoder().encode(tekst);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const vanB64 = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

/** Gedeelde invoer uit de link, als de link bij een van deze routes hoort. */
export function gedeeldeInvoer(routes) {
  if (!routes.includes(routeNaam())) return null;
  const s = routeParams().get('s');
  if (!s) return null;
  try { return JSON.parse(vanB64(s)); } catch { return null; }
}

export function deelLink(route, staat) {
  const basis = location.href.split('#')[0];
  return `${basis}#${route}?s=${naarB64(JSON.stringify(staat))}`;
}

/** Koppelt de knoppen "Kopieer link" en "Afdrukken" in een resultaatkaart. */
export function koppelActies(kaart, route, staatFn, melder) {
  const deel = $('[data-deel]', kaart);
  deel?.addEventListener('click', async () => {
    const url = deelLink(route, staatFn());
    let gelukt = false;
    try { await navigator.clipboard.writeText(url); gelukt = true; } catch { /* geen klembord */ }
    const oud = 'Kopieer link naar deze berekening';
    deel.textContent = gelukt ? 'Link gekopieerd' : 'Kopieer de link uit het venster';
    melder(gelukt ? 'De link naar deze berekening staat op het klembord.' : `Kopieer deze link: ${url}`, true);
    if (!gelukt) window.prompt('Kopieer deze link:', url);
    setTimeout(() => { deel.textContent = oud; }, 2500);
  });
  $('[data-print]', kaart)?.addEventListener('click', () => window.print());
}

// ---- Afdrukken -------------------------------------------------------------------------

addEventListener('beforeprint', () => {
  const datum = new Date().toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
  const adres = `${location.origin}${location.pathname}${location.hash.split('?')[0]}`;
  for (const el of $$('.print-kop')) el.textContent = `Groen gas of buy-out · berekening van ${datum} · ${adres}`;
  for (const d of $$('details.berekening')) d.open = true;
});

// ---- Meldingen voor schermlezers ---------------------------------------------------------

/** Geeft een functie terug die een korte samenvatting pas meldt als de invoer even stilstaat. */
export function melder(el) {
  let t = null;
  return (tekst, direct = false) => {
    clearTimeout(t);
    if (direct) { el.textContent = tekst; return; }
    t = setTimeout(() => { el.textContent = tekst; }, 900);
  };
}

// ---- Vaste resultaatbalk op de telefoon ---------------------------------------------------

/** Toont de balk alleen zolang de resultaatkaart nog onder in beeld moet komen. */
export function volgResultaat(kaart, balk) {
  const io = new IntersectionObserver(([e]) => {
    balk.hidden = e.isIntersecting || e.boundingClientRect.top < 0;
  });
  io.observe(kaart);
}
