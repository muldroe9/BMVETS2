// Rekentool voor leveranciers, startpagina, regels en de navigatie tussen de pagina's.
import { REGELS, JAREN } from './regels.js';
import { CONFIG } from './config.js';
import { initProducent, tekenProducent } from './producent.js';
import { initAanmelding, openAanmelding } from './aanmelding.js';
import { berekenScenario, breakEvenPremieMWh, breakEvenPremieM3, ets2VolumeBcm, ggePerM3, ggePerMWh, meerjaren } from './calc.js';
import { $, $$, fmt, euro, euroKort, ton, esc, eenheidTxt, getal, leesbaar, routeNaam, gedeeldeInvoer, koppelActies, melder, volgResultaat } from './ui.js';

// ---- Opslag en formulier ------------------------------------------------------

const OPSLAG = 'bmv-groengas-v1';
const ROUTES_LEV = ['leveranciers', 'levering', 'ingekocht', 'aanbod', 'uitkomst'];
const VOORBEELD_PARTIJEN = [{ hoeveelheid: '8000', eenheid: 'MWh', ketenemissie: '10' }];
const laad = () => { try { return JSON.parse(localStorage.getItem(OPSLAG)); } catch { return null; } };
const bewaar = (s) => { try { localStorage.setItem(OPSLAG, JSON.stringify(s)); } catch { /* geen opslag */ } };

const form = $('#form');
const meld = melder($('#status-lev'));
let eigenInvoer = false;

function initFormulier() {
  $('#jaar').innerHTML = JAREN.map((j) => `<option value="${j}">${j}</option>`).join('');

  const gedeeld = gedeeldeInvoer(ROUTES_LEV);
  const opgeslagen = gedeeld ?? laad();
  if (opgeslagen) {
    eigenInvoer = Boolean(opgeslagen.eigen || gedeeld);
    for (const [k, v] of Object.entries(opgeslagen)) {
      if (k === 'partijen') continue;
      const el = form.elements[k];
      if (!el) continue;
      if (el instanceof RadioNodeList) for (const r of el) r.checked = r.value === v;
      else el.value = v;
    }
  }
  (opgeslagen?.partijen ?? VOORBEELD_PARTIJEN).forEach(voegPartijToe);
  // Gedeelde of ingevulde dekking en offertes direct tonen.
  if (opgeslagen && (opgeslagen.gespaard > 0 || opgeslagen.gekochteGGE > 0)) $('#ingekocht').open = true;
  if (opgeslagen && (opgeslagen.aanbodPremieMWh || opgeslagen.aanbodPrijsTon)) $('#aanbod').open = true;

  $('#partij-toevoegen').addEventListener('click', () => {
    voegPartijToe({ hoeveelheid: '', eenheid: 'MWh', ketenemissie: '10' });
    $('#partijen .partij:last-child input').focus();
    eigenInvoer = true;
    update();
  });
  $('#reset').addEventListener('click', () => {
    try { localStorage.removeItem(OPSLAG); } catch { /* geen opslag */ }
    form.reset();
    $('#partijen').innerHTML = '';
    VOORBEELD_PARTIJEN.forEach(voegPartijToe);
    eigenInvoer = false;
    update();
    meld('Het voorbeeld is hersteld.', true);
  });
  form.addEventListener('input', () => { eigenInvoer = true; update(); });
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  $('#oordeel').addEventListener('click', (e) => {
    if (!e.target.closest('[data-wijzig-E]')) return;
    $('#aanbod').open = true;
    const veld = $('#aanbodKetenemissie');
    veld.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    veld.focus({ preventScroll: true });
    veld.select();
  });
  koppelActies($('#uitkomst'), 'leveranciers', leesFormulier, meld);
  volgResultaat($('#uitkomst'), $('#balk-lev'));
}

function voegPartijToe(p) {
  const node = $('#partij-tpl').content.firstElementChild.cloneNode(true);
  for (const el of $$('[data-f]', node)) if (p[el.dataset.f] != null) el.value = p[el.dataset.f];
  $('.knop-x', node).addEventListener('click', () => {
    const vorige = node.previousElementSibling;
    node.remove();
    eigenInvoer = true;
    update();
    ($('input', vorige ?? $('#partijen')) ?? $('#partij-toevoegen')).focus();
  });
  $('#partijen').append(node);
  nummerPartijen();
}

function nummerPartijen() {
  $$('#partijen .partij').forEach((row, i) => {
    const n = i + 1;
    $('[data-f=hoeveelheid]', row).setAttribute('aria-label', `Hoeveelheid partij ${n}`);
    $('[data-f=eenheid]', row).setAttribute('aria-label', `Eenheid partij ${n}`);
    $('[data-f=ketenemissie]', row).setAttribute('aria-label', `Ketenemissie partij ${n}, in gram CO2-equivalent per MJ`);
    $('.knop-x', row).setAttribute('aria-label', `Partij ${n} verwijderen`);
  });
}

function leesFormulier() {
  const staat = Object.fromEntries(new FormData(form).entries());
  staat.partijen = $$('#partijen .partij').map((row) => Object.fromEntries($$('[data-f]', row).map((el) => [el.dataset.f, el.value])));
  if (eigenInvoer) staat.eigen = 1;
  return staat;
}

// ---- Hoofdupdate ----------------------------------------------------------------

let laatste = null;

function update() {
  nummerPartijen();
  const staat = leesFormulier();
  bewaar(staat);
  for (const el of $$('[data-modus]')) el.hidden = el.dataset.modus !== staat.modus;
  for (const el of $$('[data-aanbod]')) el.hidden = el.dataset.aanbod !== staat.aanbodType;

  const eersteJaar = Number(staat.jaar) === JAREN[0];
  $('#gespaard').disabled = eersteJaar;
  $('#gespaard-hint').hidden = !eersteJaar;
  if (eersteJaar) delete staat.gespaard;
  const r = berekenScenario(staat);
  const E = staat.aanbodKetenemissie !== '' && staat.aanbodKetenemissie != null && Number.isFinite(getal(staat.aanbodKetenemissie)) ? getal(staat.aanbodKetenemissie) : 10;
  laatste = { r, E, staat };

  const aanname = ets2VolumeBcm(r.jaar);
  $('#totaalEts2Bcm').placeholder = fmt(aanname, 1);
  $('#ets2vol-hint').textContent = `Laat u dit leeg, dan rekenen wij met ${fmt(aanname, 1)} mrd m³ voor ${r.jaar}. Dat is onze eigen aanname, afgeleid uit de kabinetsschatting van de maximale meerkosten. De NEa stelt de werkelijke waarde achteraf vast.`;
  const lb = leesbaar(getal(staat.eigenLevering), staat.eenheid);
  $('#levering-leesbaar').textContent = lb ? `${lb}. ` : '';
  $('#voorbeeld-tekst').textContent = eigenInvoer
    ? 'U rekent met uw eigen cijfers. Ze blijven alleen in deze browser.'
    : 'U ziet een voorbeeld van een middelgrote leverancier. Vul uw eigen cijfers in; ze blijven in uw browser.';

  renderBuis(r);
  renderOordeel(r, E);
  renderKerncijfers(r, E);
  renderLadder(r);
  renderBon(r, E, staat);
  renderTodo(r);
  renderJaren(r);
  renderSamenvattingen(r, staat, E);
  tekenBreakEven();
}

// ---- De gasmeter ------------------------------------------------------------------

function renderTelwerk(tel, t) {
  const geheel = String(Math.round(t));
  const n = Math.max(6, geheel.length);
  const cijfers = geheel.padStart(n, '0').split('').map(Number);
  if (tel.dataset.n !== String(n)) {
    const rol = `<div class="rol" aria-hidden="true"><div class="rol-strip">${[...Array(10).keys()].map((d) => `<span>${d}</span>`).join('')}</div></div>`;
    tel.innerHTML = Array(n).fill(rol).join('');
    tel.dataset.n = String(n);
  }
  const rollen = $$('.rol', tel);
  const eersteNietNul = cijfers.findIndex((d) => d !== 0);
  cijfers.forEach((d, i) => {
    rollen[i].querySelector('.rol-strip').style.transform = `translateY(${-d * 10}%)`;
    rollen[i].classList.toggle('leeg', eersteNietNul === -1 ? i < n - 1 : i < eersteNietNul);
  });
}

function renderBuis(r) {
  const totaal = Math.max(r.verplichting, r.beschikbaar, 1);
  const pct = (x) => `${(x / totaal) * 100}%`;
  const ggInzet = Math.min(r.ggeGroenGas, r.verplichting);
  const spInzet = Math.min(r.gespaard + r.gekocht, Math.max(0, r.verplichting - ggInzet));
  const delen = [['s-gg', ggInzet], ['s-sp', spInzet], ['s-tk', r.tekort], ['s-ov', r.overschot]];
  const buis = $('#buis');
  buis.innerHTML =
    delen.map(([c, v]) => `<i class="${c}" style="width:${pct(v)}"></i>`).join('') +
    (r.overschot > 0 ? `<span class="lijn" style="left:${pct(r.verplichting)}"></span>` : '');
  const leg = [
    ['var(--green)', 'Groen gas', r.ggeGroenGas],
    ['var(--green-2)', 'Gespaard en overgenomen', r.gespaard + r.gekocht],
    r.tekort > 0 ? ['var(--red)', 'Tekort', r.tekort] : ['var(--green)', 'Overschot', r.overschot],
  ].filter((x) => x[2] > 0);
  $('#buis-legenda').innerHTML = leg.map(([c, n, v]) => `<span><i style="background:${c}"></i>${n} <b>${ton(v)}</b></span>`).join('');
  $('#buis-kop').textContent = r.verplichting > 0 ? `Dekking van uw jaarverplichting van ${ton(r.verplichting)} CO₂-eq` : 'Dekking';
  buis.setAttribute('aria-label', `Dekking: ${leg.map(([, n, v]) => `${n.toLowerCase()} ${fmt(v / 1000)} ton`).join(', ')}.`);
}

// ---- Antwoord, kerncijfers en prijsladder ---------------------------------------------

function renderOordeel(r, E) {
  const a = r.aanbod;
  const be = breakEvenPremieMWh(r.jaar, E);
  const knop = `<button type="button" class="tekstlink" data-wijzig-E>wijzigen</button>`;
  let cls = '', tag, kop, tekst, balk;
  if (r.verplichting === 0) {
    tag = 'Nog geen verplichting';
    kop = 'Vul uw levering of marktaandeel in';
    tekst = esc('Dan berekenen wij uw jaarverplichting en de maximale meerprijs voor groen gas.');
    balk = 'Vul uw levering in';
  } else if (r.tekort === 0) {
    cls = 'goed';
    tag = 'Verplichting gedekt';
    kop = `U heeft ${ton(r.overschot)} CO₂-eq over`;
    tekst = esc(`Daarvan mag ${ton(r.teSparen)} mee naar volgend jaar (10% van uw jaarverplichting).` + (r.vervalt > 0 ? ` De overige ${ton(r.vervalt)} vervalt op 1 augustus ${r.jaar + 1}, tenzij u die verkoopt.` : ''));
    balk = `Gedekt, <b>${ton(r.overschot)}</b> over`;
  } else if (!a) {
    tag = `Maximale meerprijs ${r.jaar}`;
    kop = `Groen gas loont tot ${euro(be, 2)}/MWh boven grijs gas`;
    tekst = esc(`Daarboven is de buy-out van ${euro(r.buyout)} per t CO₂-eq goedkoper. Gerekend met groen gas van ${fmt(E, Number.isInteger(E) ? 0 : 1)} g/MJ`) + ` (${knop}). ` +
      esc(`Uw tekort is ${ton(r.tekort)}: zonder inkoop betaalt u ${euroKort(r.buyoutKostenTekort)} buy-out.`);
    balk = `Max. <b>${euro(be, 2)}/MWh</b> · tekort <b>${ton(r.tekort)}</b>`;
  } else if (a.goedkoper) {
    cls = 'goed';
    tag = 'Offerte goedkoper dan de buy-out';
    kop = `Deze offerte bespaart ${euroKort(a.besparing)}`;
    tekst = esc(`U betaalt ${euro(a.prijsTon)} per t CO₂-eq in plaats van ${euro(r.buyout)}.` + (a.benodigdMWh != null && Number.isFinite(a.benodigdMWh) ? ` Voor uw tekort van ${ton(r.tekort)} heeft u ${fmt(a.benodigdMWh)} MWh van dit groen gas nodig.` : ''));
    balk = `Offerte <b>${euroKort(a.besparing)}</b> goedkoper`;
  } else {
    cls = 'slecht';
    tag = 'Buy-out goedkoper';
    kop = `De buy-out is ${euroKort(-a.besparing)} goedkoper`;
    tekst = esc(`De offerte komt uit op ${euro(a.prijsTon)} per t CO₂-eq, de buy-out op ${euro(r.buyout)}.` + (a.breakEvenPremieMWh != null ? ` Bij ${fmt(a.ketenemissie, 1)} g/MJ moet de meerprijs onder ${euro(a.breakEvenPremieMWh, 2)}/MWh blijven.` : '') + ' Wie de buy-out betaalt, mag dat jaar niet sparen.');
    balk = `Buy-out <b>${euroKort(-a.besparing)}</b> goedkoper`;
  }
  const el = $('#oordeel');
  el.className = `res-deel antwoord ${cls}`;
  $('.status-tag', el).textContent = tag;
  $('h2', el).textContent = kop;
  $('p', el).innerHTML = tekst;
  meld(`${kop}. Jaarverplichting ${fmt(r.verplichting / 1000)} ton, tekort ${fmt(r.tekort / 1000)} ton.`);
  const mb = $('#balk-lev');
  mb.classList.toggle('goed', cls === 'goed');
  mb.classList.toggle('slecht', cls === 'slecht');
  $('#balk-lev-tekst').innerHTML = balk;
  const cta = $('#cta-vraag');
  cta.hidden = !(r.tekort > 0);
  $('#cta-vraag-kop').textContent = `Tekort van ${ton(r.tekort)} voor ${r.jaar} afdekken?`;
}

function renderKerncijfers(r, E) {
  const doelT = REGELS.jaren[r.jaar].doelMton * 1e6;
  const cijfers = [
    ['Jaarverplichting', ton(r.verplichting), `${fmt(r.aandeel * 100, 3)}% van ${fmt(doelT)} t landelijk`],
    r.tekort > 0 || r.verplichting === 0
      ? ['Tekort', ton(r.tekort), `na ${ton(r.beschikbaar)} dekking`]
      : ['Overschot', ton(r.overschot), `${ton(r.teSparen)} mag mee naar ${r.jaar + 1}`],
    ['Buy-out voor het tekort', euroKort(r.buyoutKostenTekort), `${ton(r.tekort)} × ${euro(r.buyout)}`],
    r.aanbod
      ? ['Maximale meerprijs groen gas', `${euro(breakEvenPremieMWh(r.jaar, E), 2)}/MWh`, `bij ${fmt(E, 1)}\u00a0g/MJ; ${euro(breakEvenPremieM3(r.jaar, E), 3)} per m³`]
      : ['Maximale prijs per GGE-ton', euro(r.buyout), `gelijk aan de buy-out ${r.jaar}`],
  ];
  $('#kerncijfers').innerHTML = cijfers.map(([dt, dd, sub]) => `<div><dt>${esc(dt)}</dt><dd>${esc(dd)}<small>${esc(sub)}</small></dd></div>`).join('');
}

function renderLadder(r) {
  const a = r.aanbod;
  const prijs = a && Number.isFinite(a.prijsTon) ? a.prijsTon : null;
  $('#ladder-deel').hidden = prijs == null || r.tekort === 0;
  if (prijs == null) return;
  const max = Math.ceil(Math.max(r.buyout * 1.5, prijs * 1.1) / 100) * 100;
  const p = (v) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  const stappen = [0, max / 4, max / 2, (3 * max) / 4, max];
  $('#ladder').innerHTML = `
    <div class="ladder-baan"><i class="z-goed" style="width:${p(r.buyout)}"></i><i class="z-slecht" style="flex:1"></i></div>
    <div class="ladder-plafond" style="left:${p(r.buyout)}"><span>Buy-out ${euro(r.buyout)}/t</span></div>
    <div class="ladder-aanbod" style="left:${p(prijs)}"><span>Offerte ${euro(prijs)}/t</span></div>
    <div class="ladder-as">${stappen.map((s) => `<span>${euro(s)}</span>`).join('')}</div>`;
  $('#ladder').setAttribute('aria-label', `Prijs per ton CO2-equivalent: offerte ${fmt(prijs)} euro, buy-out ${fmt(r.buyout)} euro.`);
}

// ---- De berekening uitgeschreven ---------------------------------------------------------

function renderBon(r, E, staat) {
  const regel = (dt, dd, cls = '') => `<dt class="${cls}">${dt}</dt><dd class="${cls}">${dd}</dd>`;
  const kop = (t) => `<dt class="kop2">${t}</dt>`;
  const rijen = [kop(`Jaarverplichting ${r.jaar}`)];
  if (r.eigenM3 != null) {
    rijen.push(regel('Uw levering aan ETS2-sectoren', `${fmt(r.eigenM3 / 1e6, 1)} mln m³`));
    rijen.push(regel(`Totale levering aan ETS2-sectoren<small>${staat.totaalEts2Bcm ? 'zelf ingevuld' : 'onze aanname'}</small>`, `${fmt(r.totaalBcm, 1)} mrd m³`));
  }
  rijen.push(regel('Marktaandeel', `${fmt(r.aandeel * 100, 3)}%`));
  rijen.push(regel('Landelijke verplichting', `${fmt(REGELS.jaren[r.jaar].doelMton * 1e6)} t`));
  rijen.push(regel(`Jaarverplichting<small>${fmt(r.verplichting)} GGE, naar boven afgerond</small>`, ton(r.verplichting), 'totaal'));
  rijen.push(kop('Dekking'));
  r.partijen.forEach((x, i) => {
    rijen.push(regel(`Groen gas, partij ${i + 1}<small>${fmt(getal(x.hoeveelheid))} ${eenheidTxt(x.eenheid)} van ${fmt(getal(x.ketenemissie), 1)}\u00a0g/MJ</small>`, `− ${ton(x.gge)}`));
  });
  if (r.gespaard) rijen.push(regel('Gespaard uit vorig jaar', `− ${ton(r.gespaard)}`));
  if (r.gekocht) rijen.push(regel('Overgenomen van anderen', `− ${ton(r.gekocht)}`));
  rijen.push(r.tekort > 0 ? regel('Tekort', ton(r.tekort), 'totaal') : regel('Overschot', ton(r.overschot), 'totaal'));
  rijen.push(kop('Buy-out en break-even'));
  rijen.push(regel('Buy-out per t CO₂-eq', euro(r.buyout)));
  rijen.push(regel(`Buy-out voor het tekort<small>${ton(r.tekort)} × ${euro(r.buyout)}</small>`, euro(r.buyoutKostenTekort)));
  rijen.push(regel(`Maximale meerprijs groen gas<small>bij ${fmt(E, 1)}\u00a0g/MJ: ${fmt(ggePerMWh(E))} GGE per MWh</small>`, `${euro(breakEvenPremieMWh(r.jaar, E), 2)}/MWh`));
  rijen.push(regel(`Idem per m³<small>${fmt(ggePerM3(E), 2)} GGE per m³</small>`, `${euro(breakEvenPremieM3(r.jaar, E), 3)}/m³`));
  if (r.maxKostenPerM3 != null) rijen.push(regel('Maximale kosten per geleverde m³<small>bij volledige buy-out; vóór doorberekening, excl. btw en energiebelasting</small>', `${fmt(r.maxKostenPerM3 * 100, 2)} ct`));
  $('#bon').innerHTML = rijen.join('');
}

function renderSamenvattingen(r, staat, E) {
  const n = r.partijen.filter((x) => getal(x.hoeveelheid) > 0).length;
  const delen = [];
  if (n) delen.push(`${ton(r.ggeGroenGas)} uit ${n} ${n === 1 ? 'partij' : 'partijen'} groen gas`);
  if (r.gespaard + r.gekocht) delen.push(`${ton(r.gespaard + r.gekocht)} gespaard of overgenomen`);
  $('#sam-dekking').textContent = delen.length ? delen.join(', ') : 'Nog niets ingekocht';
  $('#sam-aanbod').textContent = r.aanbod ? `Offerte van ${euro(r.aanbod.prijsTon)} per t CO₂-eq` : `Optioneel · gerekend met ${fmt(E, Number.isInteger(E) ? 0 : 1)}\u00a0g/MJ`;
}

// ---- Planning ------------------------------------------------------------------------------

function renderTodo(r) {
  const j = r.jaar + 1;
  $('#planning-jaar').textContent = r.jaar;
  const taken = [
    [`Heel ${r.jaar}`, 'U', 'Groen gas inkopen met GvO en PoS voor dezelfde levering; de GvO’s overboeken naar de rekening van de NEa bij VertiCer.', 'groen'],
    [`Vóór 1 mei ${j}`, 'U', 'ETS2-emissieverslag indienen en het groen gas inboeken in het GGE-register.', ''],
    [`Uiterlijk 1 juni ${j}`, 'NEa', 'Stelt uw marktaandeel en uw definitieve jaarverplichting vast.', ''],
    r.tekort > 0
      ? [`Uiterlijk 1 juli ${j}`, 'U', `Tekort afdekken: GGE’s overnemen, of de buy-out aanvragen voor ${ton(r.tekort)} en uiterlijk 15 juli betalen (${euroKort(r.buyoutKostenTekort)}).`, 'rood']
      : [`Uiterlijk 1 juli ${j}`, 'U', 'Een eventueel overschot verkopen aan andere leveranciers.', ''],
    [`1 augustus ${j}`, 'NEa', r.overschot > 0 ? `Schrijft uw GGE’s af. Tot ${ton(r.teSparen)} mag u sparen.` : 'Schrijft uw GGE’s af. Een negatief saldo vult u binnen drie kalendermaanden aan.', 'groen'],
  ];
  $('#todo').innerHTML = taken.map(([d, wie, t, c]) => `<li class="${c}"><span class="wanneer">${esc(d)}</span><span class="wie">${wie === 'U' ? 'Door u' : 'Door de NEa'}</span><p>${esc(t)}</p></li>`).join('');
}

// ---- Grafiek: break-even per ketenemissie ---------------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
const KABINET_E = REGELS.fossieleReferentie - (REGELS.jaren[2031].doelMton / REGELS.jaren[2031].indicatieBcm) * 1000 / REGELS.mjPerM3;

function tekenBreakEven() {
  if (!laatste) return;
  const { r } = laatste;
  const box = $('#fig-be');
  const W = box.clientWidth, H = box.clientHeight;
  if (!W || !H) return;
  const smal = W < 520;
  const m = { l: smal ? 40 : 52, r: 12, t: 24, b: 44 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const x0 = -100, x1 = 30;
  const f = (E) => breakEvenPremieMWh(r.jaar, E);
  const a = r.aanbod && r.aanbod.premieMWh != null ? r.aanbod : null;
  const ruw = Math.max(f(x0), a ? a.premieMWh : 0) * 1.08;
  const stap = ruw > 300 ? 100 : 50;
  const ymax = Math.ceil(ruw / stap) * stap;
  const x = (E) => m.l + ((E - x0) / (x1 - x0)) * iw;
  const y = (v) => m.t + ih - (Math.min(v, ymax) / ymax) * ih;

  let s = '';
  s += `<path class="z-slecht" d="M${x(x0)},${m.t} L${x(x1)},${m.t} L${x(x1)},${y(f(x1))} L${x(x0)},${y(f(x0))}Z"/>`;
  s += `<path class="z-goed" d="M${x(x0)},${y(0)} L${x(x0)},${y(f(x0))} L${x(x1)},${y(f(x1))} L${x(x1)},${y(0)}Z"/>`;
  for (let v = 0; v <= ymax; v += stap) {
    s += `<line class="grid" x1="${m.l}" x2="${m.l + iw}" y1="${y(v)}" y2="${y(v)}"/>`;
    s += `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  }
  for (let E = x0; E <= x1; E += smal ? 40 : 20) s += `<text x="${x(E)}" y="${m.t + ih + 20}" text-anchor="middle">${E}</text>`;
  s += `<text x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">ketenemissie (g CO₂-eq/MJ)</text>`;
  s += `<text x="${m.l}" y="${m.t - 8}" text-anchor="start">€/MWh boven grijs gas</text>`;
  s += `<line class="as" x1="${x(24)}" x2="${x(24)}" y1="${m.t}" y2="${m.t + ih}" stroke-dasharray="2 3" style="stroke:var(--ink)"/>`;
  s += `<path class="plafond" d="M${x(x0)},${y(f(x0))} L${x(x1)},${y(f(x1))}"/>`;
  s += `<text class="lbl" x="${x(-95)}" y="${y(f(-95) * 0.3)}">Inkopen goedkoper</text>`;
  s += `<text class="lbl" x="${x(-95)}" y="${m.t + 20}">Buy-out goedkoper</text>`;
  s += `<circle class="ref" cx="${x(KABINET_E)}" cy="${y(f(KABINET_E))}" r="6"/>`;
  s += `<text class="lbl" x="${x(KABINET_E) + 10}" y="${y(f(KABINET_E)) - 10}">afgeleid uit kabinetsraming 2031</text>`;
  if (a && a.ketenemissie >= x0 && a.ketenemissie <= x1) {
    const onder = a.premieMWh <= f(a.ketenemissie);
    s += `<circle class="punt" cx="${x(a.ketenemissie)}" cy="${y(a.premieMWh)}" r="7"/>`;
    s += `<text class="lbl" x="${x(a.ketenemissie) - 12}" y="${y(a.premieMWh) + (onder ? 22 : -12)}" text-anchor="end">uw offerte</text>`;
  }
  s += `<line class="kruis" y1="${m.t}" y2="${m.t + ih}" visibility="hidden"/><circle class="punt kruis-punt" r="5" visibility="hidden"/>`;
  s += `<rect class="hit" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}"/>`;

  box.innerHTML = `<svg xmlns="${NS}" width="${W}" height="${H}" aria-hidden="true">${s}</svg><div class="tip" hidden></div>`;
  box.setAttribute('aria-label', `Grafiek: maximale meerprijs van groen gas naar ketenemissie in ${r.jaar}, van ${fmt(f(x0))} euro per MWh bij -100 tot ${fmt(f(x1))} euro bij 30 gram CO2-equivalent per MJ.`);

  const svgEl = $('svg', box), tip = $('.tip', box), kruis = $('.kruis', svgEl), kp = $('.kruis-punt', svgEl);
  $('.hit', svgEl).addEventListener('pointermove', (ev) => {
    const b = svgEl.getBoundingClientRect();
    const E = Math.round(x0 + ((ev.clientX - b.left - m.l) / iw) * (x1 - x0));
    const cx = x(E), cy = y(f(E));
    kruis.setAttribute('x1', cx); kruis.setAttribute('x2', cx); kruis.setAttribute('visibility', 'visible');
    kp.setAttribute('cx', cx); kp.setAttribute('cy', cy); kp.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(cx, 100), W - 100)}px`;
    tip.style.top = `${cy}px`;
    tip.innerHTML = `<b>${E}\u00a0g/MJ</b>: ${fmt(3.6 * (80 - E))} GGE per MWh<br>maximale meerprijs <b>${euro(f(E), 2)}/MWh</b>`;
  });
  $('.hit', svgEl).addEventListener('pointerleave', () => {
    kruis.setAttribute('visibility', 'hidden'); kp.setAttribute('visibility', 'hidden'); tip.hidden = true;
  });

  $('#be-tekst').textContent =
    `Bij de buy-out van ${euro(r.buyout)} per t CO₂-eq (${r.jaar}) mag groen gas van 10 g/MJ hooguit ${euro(f(10), 2)}/MWh duurder zijn dan grijs gas. ` +
    `Groen gas uit mestvergisting (−50\u00a0g/MJ) levert per MWh bijna twee keer zoveel GGE’s op en mag ${euro(f(-50), 2)}/MWh duurder zijn.`;
  $('#be-inzicht').textContent =
    `Uit de kabinetsraming voor 2031 (2,85 Mt CO₂-eq uit 0,84 mrd m³ groen gas) volgt gemiddeld ${fmt(ggePerM3(KABINET_E), 1)} kg CO₂-eq per m³, ofwel een ketenemissie van ongeveer ${fmt(KABINET_E, 0).replace('-', '−')}\u00a0g/MJ. Dat is onze eigen afleiding; het kabinet noemt geen ketenemissie. ` +
    'Gas van 10 g/MJ levert per m³ ruim een derde minder GGE’s op; u heeft er dus meer van nodig.';
}

// ---- Meerjarenbeeld ---------------------------------------------------------------------------

function renderJaren(r) {
  const data = meerjaren(r.aandeel);
  const max = Math.max(...data.map((d) => d.verplichting), 1);
  $('#jaartabel').innerHTML =
    '<caption class="sr">Jaarverplichting, buy-out en maximale kosten per jaar, bij gelijk marktaandeel</caption>' +
    '<thead><tr><th scope="col">Jaar</th><th scope="col" class="baan-cel"><span class="sr">Verloop</span></th><th scope="col">Jaarverplichting (t CO₂-eq)</th><th scope="col">Buy-out per t</th><th scope="col">Maximale kosten</th></tr></thead><tbody>' +
    data.map((d) => `<tr${d.jaar === r.jaar ? ' class="actief"' : ''}><th scope="row" style="font-weight:inherit">${d.jaar}</th><td class="baan-cel" aria-hidden="true"><span class="baan"><i style="width:${(d.verplichting / max) * 100}%"></i></span></td><td>${fmt(d.verplichting / 1000)}</td><td>${euro(d.buyout)}</td><td>${euroKort(d.maxKosten)}</td></tr>`).join('') +
    '</tbody>';
}

// ---- Statische delen -----------------------------------------------------------------------------

function renderStatisch() {
  $('#status-kort').textContent = REGELS.statusKort;
  $('#status-mini').textContent = REGELS.statusMini;
  $('#status-lang').textContent = REGELS.status;
  $('#grondslag').textContent = `Grondslag: Wet bijmengverplichting groen gas (36 947, aangenomen door de Eerste Kamer op 8 december 2026), het concept-Besluit en de concept-Regeling. Bedragen per MWh gelden per MWh onderwaarde. Stand: ${REGELS.peildatum}.`;
  $('#vb-lev').textContent = `${euro(breakEvenPremieMWh(2027, 10), 2)}/MWh`;
  $('#vb-prod').textContent = `${euro(breakEvenPremieMWh(2027, -50), 2)}/MWh`;

  $('#tbl-regels').innerHTML =
    '<caption class="sr">Landelijke verplichting, indicatieve hoeveelheid groen gas en buy-out per jaar</caption>' +
    `<thead><tr><th scope="col">Jaar</th><th scope="col">Landelijke verplichting (Mt CO₂-eq)</th><th scope="col">Indicatie groen gas (mrd m³)</th><th scope="col">Buy-out (€/t)</th></tr></thead><tbody>` +
    JAREN.map((j) => `<tr><th scope="row" style="font-weight:inherit">${j}</th><td>${fmt(REGELS.jaren[j].doelMton, 2)}</td><td>${fmt(REGELS.jaren[j].indicatieBcm, 2)}</td><td>${REGELS.jaren[j].buyout}</td></tr>`).join('') +
    '</tbody>';

  const cyclus = [
    ['1 januari 2027', 'Levering en inkoop van groen gas over 2027 beginnen.'],
    ['Uiterlijk 30 april 2028', 'ETS2-emissieverslag ingediend; inboeken van groen gas kan tot 1 mei.'],
    ['Uiterlijk 1 juni 2028', 'De NEa stelt marktaandeel en jaarverplichting vast.'],
    ['Uiterlijk 1 juli 2028', 'Buy-out aanvragen in het GGE-register; het bedrag moet uiterlijk 15 juli binnen zijn.'],
    ['1 augustus 2028', 'De NEa schrijft GGE’s af; tot 10% van de jaarverplichting mag worden gespaard.'],
    ['1 november 2028', 'Uiterste datum om een negatief saldo aan te vullen (drie kalendermaanden na 1 augustus).'],
  ];
  $('#tijdlijn').innerHTML = cyclus.map(([d, t]) => `<li><b>${d}</b><span>${t}</span></li>`).join('');

  $('#bronnenlijst').innerHTML = REGELS.bronnen.map((b) => `<li><a href="${esc(b.url)}" rel="noopener" target="_blank">${esc(b.titel)}<span class="sr"> (opent in nieuw venster)</span></a><small>${esc(b.gebruik)}</small></li>`).join('');

  const c = CONFIG.bedrijf;
  if (c.naam) $('#voet-afzender').textContent = `Een initiatief van ${c.naam}, bemiddelaar in groen gas en GGE’s. De rekentools zijn gratis.${CONFIG.vergoeding ? ' ' + CONFIG.vergoeding : ''} Niet gelieerd aan de NEa, RVO of het ministerie van KGG.`;
  if (c.email) {
    const li = $('#voet-contact');
    li.hidden = false;
    li.innerHTML = `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`;
  }
  $('#voet-onder').textContent = `Stand van de regelgeving: ${REGELS.peildatum}.` + (c.naam && c.kvk ? ` ${c.naam}, KvK ${c.kvk}${c.adres ? `, ${c.adres}` : ''}.` : '');
}

// ---- Start ---------------------------------------------------------------------------------------

initFormulier();
renderStatisch();
update();

const figObserver = new ResizeObserver(() => tekenBreakEven());
figObserver.observe($('#fig-be'));

// ---- Navigatie -------------------------------------------------------------------------------------

const VIEWS = {
  '': 'start', start: 'start',
  leveranciers: 'rekenen', levering: 'rekenen', ingekocht: 'rekenen', aanbod: 'rekenen', uitkomst: 'rekenen',
  producenten: 'producent', producent: 'producent',
  regels: 'uitleg', uitleg: 'uitleg',
  aanmelden: 'aanmelden', aanbieden: 'formulier', aanvragen: 'formulier',
  privacy: 'privacy',
};
const SITE = 'Groen gas of buy-out';
let eersteKeer = true;

function route() {
  const naam = routeNaam();
  let view = VIEWS[naam];
  let doel = null;
  if (!view) {
    const el = naam && document.getElementById(naam);
    const v = el?.closest('[data-view]');
    if (v) { view = v.dataset.view; doel = el; } else view = 'nietgevonden';
  }
  if (naam === 'ingekocht' || naam === 'aanbod') { doel = $(`#${naam}`); doel.open = true; }
  if (naam === 'uitkomst') doel = $('#uitkomst');

  const viewEl = $(`[data-view="${view}"]`);
  const wasZichtbaar = !viewEl.hidden;
  for (const el of $$('[data-view]')) el.hidden = el !== viewEl;
  const navView = view === 'formulier' ? 'aanmelden' : view;
  for (const a of $$('[data-nav]')) {
    if (a.dataset.nav === navView) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  if (view === 'start') startMeter();
  if (view === 'producent') tekenProducent();
  if (view === 'rekenen') tekenBreakEven();
  if (view === 'formulier') openAanmelding(naam === 'aanvragen' ? 'vraag' : 'aanbod');
  document.title = view === 'start' ? `${SITE}: rekentools bijmengverplichting groen gas` : `${$('h1', viewEl)?.textContent || viewEl.dataset.titel} | ${SITE}`;

  if (doel) {
    if (!doel.hasAttribute('tabindex') && !doel.matches('a, button, input, select, textarea, summary')) doel.setAttribute('tabindex', '-1');
    requestAnimationFrame(() => {
      doel.scrollIntoView({ block: 'start' });
      if (!eersteKeer) doel.focus({ preventScroll: true });
      eersteKeer = false;
    });
    return;
  }
  if (!wasZichtbaar || !eersteKeer) window.scrollTo(0, 0);
  if (!eersteKeer) $('h1', viewEl)?.focus({ preventScroll: true });
  eersteKeer = false;
}

function startMeter() {
  const tel = $('#telwerk-start');
  renderTelwerk(tel, 0);
  requestAnimationFrame(() => requestAnimationFrame(() => renderTelwerk(tel, REGELS.jaren[2027].doelMton * 1e6)));
}

initProducent();
initAanmelding();
addEventListener('hashchange', route);
route();
