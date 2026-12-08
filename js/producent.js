// Rekentool voor producenten: wat is mijn groen gas waard?
import { REGELS, JAREN } from './regels.js';
import { producentWaarde, producentMeerjaren } from './calc.js';
import { $, fmt, euro, euroKort, ton, esc, gedeeldeInvoer, koppelActies, melder, volgResultaat } from './ui.js';

const OPSLAG = 'bmv-producent-v1';
const ROUTES = ['producenten', 'producent', 'p-uitkomst'];
const form = $('#pform');
let laatste = null;
let eigenInvoer = false;
let meld = () => {};

const leesInvoer = () => {
  const inv = Object.fromEntries(new FormData(form).entries());
  if (eigenInvoer) inv.eigen = 1;
  return inv;
};

export function initProducent() {
  meld = melder($('#status-prod'));
  $('#p-jaar').innerHTML = JAREN.map((j) => `<option value="${j}">${j}</option>`).join('');
  const gedeeld = gedeeldeInvoer(ROUTES);
  let opgeslagen = gedeeld;
  if (!opgeslagen) { try { opgeslagen = JSON.parse(localStorage.getItem(OPSLAG)); } catch { /* geen opslag */ } }
  if (opgeslagen) {
    eigenInvoer = Boolean(opgeslagen.eigen || gedeeld);
    for (const [k, v] of Object.entries(opgeslagen)) if (form.elements[k]) form.elements[k].value = v;
    if (opgeslagen.sdeMWh) $('#sam-sde').closest('details').open = true;
  }
  zetSchuif(form.elements.ketenemissie.value || 10);

  $('#p-E-schuif').addEventListener('input', (e) => {
    form.elements.ketenemissie.value = e.target.value;
    zetSchuif(e.target.value);
    eigenInvoer = true;
    renderProducent();
  });
  form.addEventListener('input', (e) => {
    if (e.target.id === 'p-E') zetSchuif(e.target.value);
    eigenInvoer = true;
    renderProducent();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#p-reset').addEventListener('click', () => {
    try { localStorage.removeItem(OPSLAG); } catch { /* geen opslag */ }
    form.reset();
    zetSchuif(10);
    eigenInvoer = false;
    renderProducent();
    meld('Het voorbeeld is hersteld.', true);
  });
  koppelActies($('#p-uitkomst'), 'producenten', leesInvoer, meld);
  volgResultaat($('#p-uitkomst'), $('#balk-prod'));
  const ro = new ResizeObserver(() => tekenWaarde());
  ro.observe($('#fig-p'));
  renderProducent();
}

function zetSchuif(v) {
  const s = $('#p-E-schuif');
  s.value = v;
  s.setAttribute('aria-valuetext', `${v} gram CO2-equivalent per MJ`);
}

export function renderProducent() {
  const inv = leesInvoer();
  try { localStorage.setItem(OPSLAG, JSON.stringify(inv)); } catch { /* geen opslag */ }
  const r = producentWaarde(inv);
  laatste = { r, inv };
  const kosten = Math.max(0, Number(inv.kostenMWh) || 0);

  $('#p-voorbeeld-tekst').textContent = eigenInvoer
    ? 'U rekent met uw eigen cijfers. Ze blijven alleen in deze browser.'
    : 'U ziet een voorbeeld van een middelgrote vergister. Vul uw eigen cijfers in; ze blijven in uw browser.';
  $('#p-getal').innerHTML = `${esc(euro(r.netto, 2))}<small> per MWh</small>`;
  $('#p-sub').textContent =
    `Uw gas levert ${fmt(r.ggePerMWh)} GGE per MWh op. Bij een GGE-prijs van ${euro(r.prijs)} per ton CO₂-eq is dat ${euro(r.premie, 2)} per MWh, min ${euro(kosten, 2)} kosten. ` +
    `Bij de buy-out van ${euro(r.buyout)} (${r.jaar}) is het hooguit ${euro(r.premieMax, 2)} per MWh vóór kosten. Bedragen per MWh onderwaarde.` +
    (!r.voldoet70 ? ' Let op: met deze ketenemissie haalt uw gas de RED-drempel waarschijnlijk niet.' : !r.voldoet80 ? ' Let op: voor installaties vanaf 2026 ligt de RED-drempel op 16 g/MJ.' : '');

  const cijfers = [
    ['Meerwaarde per jaar', euroKort(r.jaarwaarde), `na ${euro(kosten, 2)}/MWh kosten`],
    ['GGE’s per jaar', fmt(r.ggeTotaal), `= ${ton(r.ggeTotaal)} CO₂-eq; ${fmt(r.aandeelLandelijk * 100, 2)}% van de landelijke verplichting`],
    ['Elke g/MJ lager', `+${euro(r.waardePerGramMWh, 2)}/MWh`, `${euroKort(r.waardePerGramJaar)} per jaar`],
    ['Indicatieve verkoopprijs', `${euro(r.totaalprijsMWh, 2)}/MWh`, 'grijs gas plus GGE-waarde, vóór uw kosten'],
  ];
  $('#p-cijfers').innerHTML = cijfers.map(([dt, dd, sub]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}<small>${esc(sub)}</small></dd></div>`).join('');

  $('#sam-prijs').textContent = `GGE ${euro(r.prijs)}/t, grijs gas ${euro(Number(inv.grijsMWh) || 0)}/MWh, kosten ${euro(kosten, 2)}/MWh`;
  $('#sam-sde').textContent = r.sde ? `SDE++ ${euro(r.sde, 2)}/MWh` : 'Optioneel';
  $('#balk-prod-tekst').innerHTML = `Meerwaarde <b>${esc(euro(r.netto, 2))}/MWh</b> · <b>${esc(euroKort(r.jaarwaarde))}</b> per jaar`;
  meld(`Meerwaarde na kosten ${fmt(r.netto, 2)} euro per MWh, ${euroKort(r.jaarwaarde)} per jaar.`);

  renderSde(r, kosten);
  renderJaren(r, inv);
  tekenWaarde();
}

function renderSde(r, kosten) {
  const el = $('#p-sde-deel');
  el.hidden = !r.sde;
  if (!r.sde) return;
  const max = Math.max(r.netto, r.sde, 1);
  const grens = r.sdeGrensE != null ? ` Bijmengen loont zolang uw ketenemissie onder ${fmt(r.sdeGrensE, 1)}\u00a0g/MJ ligt.` : '';
  el.innerHTML = `
    <p class="res-label">${r.bijmengenBeter ? 'Bijmengen levert meer op dan SDE++' : 'SDE++ levert meer op dan bijmengen'}</p>
    <div class="vbalk"><span>Bijmengen</span><span class="baan"><i style="width:${(Math.max(0, r.netto) / max) * 100}%;background:var(--green)"></i></span><span class="n">${euro(r.netto, 2)}</span></div>
    <div class="vbalk"><span>SDE++</span><span class="baan"><i style="width:${(r.sde / max) * 100}%;background:var(--ink)"></i></span><span class="n">${euro(r.sde, 2)}</span></div>
    <p class="hint">Per MWh boven grijs gas; bijmengen na ${euro(kosten, 2)}/MWh kosten. Verschil ${euroKort(Math.abs(r.verschilMetSdeJaar))} per jaar.${grens}</p>`;
}

function renderJaren(r, inv) {
  const deel = r.buyout > 0 ? r.prijs / r.buyout : 1;
  const data = producentMeerjaren(inv, deel);
  const max = Math.max(...data.map((d) => d.jaarwaardeMax), 1);
  $('#p-jaren-sub').textContent = `Met een GGE-prijs van ${fmt(deel * 100)}% van de buy-out, zoals nu ingevuld. De buy-out stijgt 2% per jaar, dus uw gas wordt elk jaar iets meer waard.`;
  $('#p-jaartabel').innerHTML =
    '<caption class="sr">Meerwaarde per MWh en per jaar, bij gelijke productie</caption>' +
    '<thead><tr><th scope="col">Jaar</th><th scope="col" class="baan-cel"><span class="sr">Verloop</span></th><th scope="col">Meerwaarde per MWh, na kosten</th><th scope="col">Buy-out per t</th><th scope="col">Meerwaarde per jaar, na kosten</th></tr></thead><tbody>' +
    data.map((d) => `<tr${d.jaar === r.jaar ? ' class="actief"' : ''}><th scope="row" style="font-weight:inherit">${d.jaar}</th><td class="baan-cel" aria-hidden="true"><span class="baan"><i style="width:${(Math.max(0, d.jaarwaarde) / max) * 100}%"></i></span></td><td>${euro(d.netto, 2)}</td><td>${euro(d.buyout)}</td><td>${euroKort(d.jaarwaarde)}</td></tr>`).join('') +
    '</tbody>';
}

function tekenWaarde() {
  const box = $('#fig-p');
  if (!laatste || !box) return;
  const { r, inv } = laatste;
  const W = box.clientWidth, H = box.clientHeight;
  if (!W || !H) return;
  const smal = W < 520;
  const kosten = Math.max(0, Number(inv.kostenMWh) || 0);
  const m = { l: smal ? 40 : 52, r: 12, t: 24, b: 44 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const x0 = -150, x1 = 30;
  const fMax = (E) => (r.buyout / 1000) * 3.6 * (REGELS.fossieleReferentie - E);
  const fMarkt = (E) => (r.prijs / 1000) * 3.6 * (REGELS.fossieleReferentie - E) - kosten;
  const ruw = fMax(x0) * 1.05;
  const stap = ruw > 300 ? 100 : 50;
  const ymax = Math.ceil(ruw / stap) * stap;
  const x = (E) => m.l + ((E - x0) / (x1 - x0)) * iw;
  const y = (v) => m.t + ih - (Math.max(0, Math.min(v, ymax)) / ymax) * ih;

  let s = '';
  for (let v = 0; v <= ymax; v += stap) {
    s += `<line class="grid" x1="${m.l}" x2="${m.l + iw}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  for (let E = x0; E <= x1; E += smal ? 60 : 30) s += `<text x="${x(E)}" y="${m.t + ih + 20}" text-anchor="middle">${E}</text>`;
  s += `<text x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">ketenemissie (g CO₂-eq/MJ)</text>`;
  s += `<text x="${m.l}" y="${m.t - 8}">€/MWh boven grijs gas</text>`;
  s += `<line class="as" x1="${x(24)}" x2="${x(24)}" y1="${m.t}" y2="${m.t + ih}" stroke-dasharray="2 3" style="stroke:var(--ink)"/>`;
  s += `<path class="plafond" d="M${x(x0)},${y(fMax(x0))} L${x(x1)},${y(fMax(x1))}"/>`;
  s += `<path class="lijn" d="M${x(x0)},${y(fMarkt(x0))} L${x(x1)},${y(fMarkt(x1))}"/>`;
  if (r.sde) s += `<line class="sde" x1="${m.l}" x2="${m.l + iw}" y1="${y(r.sde)}" y2="${y(r.sde)}"/>`;
  if (r.E >= x0 && r.E <= x1) {
    s += `<circle class="punt" cx="${x(r.E)}" cy="${y(fMarkt(r.E))}" r="7"/>`;
    const rechts = x(r.E) > m.l + iw * 0.7;
    s += `<text class="lbl" x="${x(r.E) + (rechts ? -12 : 12)}" y="${y(fMarkt(r.E)) + (rechts ? 24 : -12)}" text-anchor="${rechts ? 'end' : 'start'}">uw gas</text>`;
  }
  box.innerHTML = `<svg width="${W}" height="${H}" aria-hidden="true">${s}</svg>`;
  $('#p-legenda').innerHTML =
    `<span><i style="border-color:var(--green)"></i>Uw gas bij ${esc(euro(r.prijs))}/t, na kosten</span>` +
    `<span><i style="border-color:var(--red)"></i>Maximum: buy-out ${esc(euro(r.buyout))}/t</span>` +
    (r.sde ? '<span><i style="border-color:var(--ink);border-top-style:dashed"></i>Uw SDE++</span>' : '') +
    '<span><i style="border-color:var(--ink);border-top-style:dotted"></i>Indicatieve RED-drempel</span>';
  $('#p-fig-tekst').textContent =
    `Elke gram CO₂-eq per MJ minder levert 3,6 GGE per MWh meer op. Bij ${euro(r.prijs)} per t is dat ${euro(r.waardePerGramMWh, 2)}/MWh extra per gram. ` +
    `De rode lijn is het maximum: wat een leverancier bij de buy-out van ${euro(r.buyout)} hooguit betaalt.`;
  box.setAttribute('aria-label', `Grafiek: meerwaarde van groen gas per MWh naar ketenemissie. Uw gas: ${fmt(r.premie, 2)} euro per MWh bij ${fmt(r.E, 1)} gram per MJ.`);
}

export const tekenProducent = tekenWaarde;
