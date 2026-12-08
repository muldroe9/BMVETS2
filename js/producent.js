// Producentenpagina: wat is mijn groen gas waard?
import { REGELS, JAREN } from './regels.js';
import { producentWaarde, producentMeerjaren } from './calc.js';

const $ = (s, el = document) => el.querySelector(s);
const nf = (d) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt = (x, d = 0) => (Number.isFinite(x) ? nf(d).format(x) : '–');
const euro = (x, d = 0) => (Number.isFinite(x) ? `€ ${fmt(x, d)}` : '–');
const euroKort = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e6 ? `€ ${fmt(x / 1e6, 2)} mln` : euro(x));
const ton = (kg) => `${fmt(kg / 1000, kg > 0 && kg < 10_000 ? 1 : 0)} t`;

const OPSLAG = 'bmv-producent-v1';
const form = $('#pform');
let laatste = null;

export function initProducent() {
  $('#p-jaar').innerHTML = JAREN.map((j) => `<option value="${j}">${j}</option>`).join('');
  try {
    const opgeslagen = JSON.parse(localStorage.getItem(OPSLAG));
    if (opgeslagen) for (const [k, v] of Object.entries(opgeslagen)) if (form.elements[k]) form.elements[k].value = v;
  } catch { /* geen opslag */ }
  $('#p-E-schuif').value = form.elements.ketenemissie.value || 10;

  $('#p-E-schuif').addEventListener('input', (e) => {
    form.elements.ketenemissie.value = e.target.value;
    renderProducent();
  });
  form.addEventListener('input', (e) => {
    if (e.target.id === 'p-E') $('#p-E-schuif').value = e.target.value;
    renderProducent();
  });
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#p-reset').addEventListener('click', () => {
    try { localStorage.removeItem(OPSLAG); } catch { /* geen opslag */ }
    form.reset();
    $('#p-E-schuif').value = 10;
    renderProducent();
  });
  const ro = new ResizeObserver(() => tekenWaarde());
  ro.observe($('#fig-p'));
  renderProducent();
}

export function renderProducent() {
  const inv = Object.fromEntries(new FormData(form).entries());
  try { localStorage.setItem(OPSLAG, JSON.stringify(inv)); } catch { /* geen opslag */ }
  const r = producentWaarde(inv);
  laatste = { r, inv };

  $('#p-getal').innerHTML = `${euro(r.premie, 2)}<small> per MWh</small>`;
  $('#p-sub').textContent =
    `Bij een GGE-prijs van ${euro(r.prijs)} per ton levert uw gas ${fmt(r.ggePerMWh)} GGE per MWh op. ` +
    `Bij de buy-out van ${euro(r.buyout)} (${r.jaar}) is dat hooguit ${euro(r.premieMax, 2)} per MWh.` +
    (!r.voldoet70 ? ' Let op: met deze ketenemissie haalt uw gas de RED-ondergrens waarschijnlijk niet.' : !r.voldoet80 ? ' Let op: voor installaties vanaf 2026 ligt de RED-grens op 16 g/MJ.' : '');

  const cijfers = [
    ['Opbrengst per jaar', euroKort(r.jaarwaarde), 'na kosten'],
    ['GGE’s per jaar', ton(r.ggeTotaal), `${fmt(r.aandeelLandelijk * 100, 2)}% van het landelijke doel`],
    ['Elke g/MJ lager', `+ ${euro(r.waardePerGramMWh, 2)}/MWh`, `${euroKort(r.waardePerGramJaar)} per jaar`],
    ['Totaalprijs per MWh', euro(r.totaalprijsMWh, 2), `${euro(r.premieM3 + (r.totaalprijsMWh - r.premie) * REGELS.mjPerM3 / REGELS.mjPerMWh, 3)} per m³`],
  ];
  $('#p-cijfers').innerHTML = cijfers.map(([dt, dd, sub]) => `<div><dt>${dt}</dt><dd>${dd}</dd><dt>${sub}</dt></div>`).join('');

  renderSde(r);
  renderJaren(r, inv);
  tekenWaarde();
}

function renderSde(r) {
  const el = $('#p-sde-blok');
  if (!r.sde) {
    el.innerHTML = `<div class="psde-in"><div><h2>Bijmengen of SDE++?</h2><p>Gas met SDE++ telt niet voor de bijmengverplichting, maar u kiest per maand. Vul uw subsidie per MWh in, dan rekenen we uit wat meer oplevert.</p></div>
      <p class="hint">Uw gas brengt nu ${euro(r.netto, 2)} per MWh extra op via bijmengen, na kosten. Ligt uw SDE++ daaronder, dan is bijmengen gunstiger.</p></div>`;
    return;
  }
  const max = Math.max(r.netto, r.sde, 1);
  const beter = r.bijmengenBeter;
  const grens = r.sdeGrensE != null ? `Bijmengen loont zolang uw ketenemissie onder ${fmt(r.sdeGrensE, 1)} g/MJ ligt.` : '';
  el.innerHTML = `<div class="psde-in">
    <div>
      <h2>${beter ? 'Bijmengen levert meer op dan SDE++' : 'SDE++ levert meer op dan bijmengen'}</h2>
      <p>Het verschil is ${euro(Math.abs(r.verschilMetSdeMWh), 2)} per MWh, ${euroKort(Math.abs(r.verschilMetSdeJaar))} per jaar bij uw productie. ${grens}</p>
      <p class="hint">Beide komen bovenop de prijs van grijs gas. Wat een GvO van gesubsidieerd gas op de vrijwillige markt oplevert, is niet meegerekend.</p>
    </div>
    <div>
      <div class="vbalk"><span>Bijmengen</span><span class="baan"><i style="width:${(Math.max(0, r.netto) / max) * 100}%;background:var(--green)"></i></span><span class="n">${euro(r.netto, 2)}</span></div>
      <div class="vbalk"><span>SDE++</span><span class="baan"><i style="width:${(r.sde / max) * 100}%;background:linear-gradient(var(--pipe-hi),var(--pipe) 45%,var(--pipe-lo))"></i></span><span class="n">${euro(r.sde, 2)}</span></div>
      <p class="hint">Per MWh, na kosten van ${euro(Number(laatste.inv.kostenMWh) || 0, 2)}/MWh voor bijmengen.</p>
    </div></div>`;
}

function renderJaren(r, inv) {
  const deel = r.buyout > 0 ? r.prijs / r.buyout : 1;
  const data = producentMeerjaren(inv, deel);
  const max = Math.max(...data.map((d) => d.jaarwaardeMax), 1);
  $('#p-jaren-sub').textContent = `Met een GGE-prijs van ${fmt(deel * 100)}% van de buy-out, zoals nu ingevuld. De buy-out stijgt 2% per jaar, dus uw gas wordt elk jaar iets meer waard.`;
  $('#p-jaren').innerHTML =
    `<div class="jaarrij hoofd"><span>Jaar</span><span>Opbrengst</span><span class="n">per MWh</span><span class="n">Buy-out</span><span class="n">per jaar</span></div>` +
    data.map((d) => `<div class="jaarrij${d.jaar === r.jaar ? ' actief' : ''}"><span class="jr">${d.jaar}</span><span class="baan"><i style="width:${(Math.max(0, d.jaarwaarde) / max) * 100}%"></i></span><span class="n">${euro(d.premie, 2)}</span><span class="n">€ ${d.buyout}/t</span><span class="n">${euroKort(d.jaarwaarde)}</span></div>`).join('');
}

function tekenWaarde() {
  const box = $('#fig-p');
  if (!laatste || !box) return;
  const { r } = laatste;
  const W = box.clientWidth, H = box.clientHeight;
  if (!W || !H) return;
  const smal = W < 520;
  const m = { l: smal ? 44 : 56, r: 16, t: 22, b: 46 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const x0 = -150, x1 = 30;
  const fMax = (E) => (r.buyout / 1000) * 3.6 * (80 - E);
  const fMarkt = (E) => (r.prijs / 1000) * 3.6 * (80 - E) - (Number(laatste.inv.kostenMWh) || 0);
  const ruw = fMax(x0) * 1.05;
  const stap = ruw > 300 ? 100 : 50;
  const ymax = Math.ceil(ruw / stap) * stap;
  const x = (E) => m.l + ((E - x0) / (x1 - x0)) * iw;
  const y = (v) => m.t + ih - (Math.max(0, Math.min(v, ymax)) / ymax) * ih;

  $('#p-fig-kop').textContent = 'Meerwaarde per MWh naar ketenemissie';
  let s = '';
  for (let v = 0; v <= ymax; v += stap) {
    s += `<line class="grid" x1="${m.l}" x2="${m.l + iw}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 8}" y="${y(v) + 5}" text-anchor="end">${fmt(v)}</text>`;
  }
  for (let E = x0; E <= x1; E += smal ? 60 : 30) s += `<text x="${x(E)}" y="${m.t + ih + 22}" text-anchor="middle">${E}</text>`;
  s += `<text x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">ketenemissie (g CO₂-eq/MJ)</text>`;
  s += `<text x="${m.l}" y="${m.t - 8}">€/MWh boven grijs gas</text>`;
  s += `<line class="as" x1="${x(24)}" x2="${x(24)}" y1="${m.t}" y2="${m.t + ih}"/>`;
  if (!smal) s += `<text x="${x(24) - 6}" y="${m.t + 16}" text-anchor="end">RED-ondergrens</text>`;
  s += `<path d="M${x(x0)},${y(fMax(x0))} L${x(x1)},${y(fMax(x1))}" fill="none" stroke="var(--red)" stroke-width="2"/>`;
  s += `<path class="lijn" d="M${x(x0)},${y(fMarkt(x0))} L${x(x1)},${y(fMarkt(x1))}"/>`;
  if (r.sde) {
    s += `<line x1="${m.l}" x2="${m.l + iw}" y1="${y(r.sde)}" y2="${y(r.sde)}" stroke="var(--pipe-lo)" stroke-width="3"/>`;
    s += `<text x="${m.l + iw - 4}" y="${y(r.sde) - 8}" text-anchor="end" class="lbl">uw SDE++</text>`;
  }
  if (r.E >= x0 && r.E <= x1) {
    s += `<circle class="punt" cx="${x(r.E)}" cy="${y(fMarkt(r.E))}" r="9"/>`;
    const rechts = x(r.E) > m.l + iw * 0.7;
    s += `<text class="lbl" x="${x(r.E) + (rechts ? -14 : 14)}" y="${y(fMarkt(r.E)) + (rechts ? 26 : -12)}" text-anchor="${rechts ? 'end' : 'start'}">uw gas</text>`;
  }
  box.innerHTML = `<svg width="${W}" height="${H}">${s}</svg>`;
  $('#p-legenda').innerHTML =
    `<span><i style="background:var(--green)"></i>Bij € ${fmt(r.prijs)}/t, na kosten</span>` +
    `<span><i style="background:var(--red)"></i>Plafond: buy-out € ${r.buyout}/t</span>` +
    (r.sde ? `<span><i style="background:var(--pipe-lo)"></i>Uw SDE++</span>` : '');
  box.setAttribute('aria-label', `Grafiek: meerwaarde van groen gas per MWh tegen ketenemissie. Uw gas: ${fmt(r.premie, 2)} euro per MWh bij ${fmt(r.E, 1)} gram per MJ.`);
}

export const tekenProducent = tekenWaarde;
