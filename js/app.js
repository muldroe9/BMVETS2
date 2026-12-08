import { REGELS, JAREN } from './regels.js';
import { initProducent, tekenProducent } from './producent.js';
import { initAanmelding, openAanmelding } from './aanmelding.js';
import { berekenScenario, breakEvenPremieMWh, breakEvenPremieM3, ets2VolumeBcm, ggePerM3, meerjaren } from './calc.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

// ---- Opmaak -------------------------------------------------------------------

const nf = (d) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt = (x, d = 0) => (Number.isFinite(x) ? nf(d).format(x) : '–');
const euro = (x, d = 0) => (Number.isFinite(x) ? `€\u00a0${fmt(x, d)}` : '–');
const ton = (kg) => `${fmt(kg / 1000, kg > 0 && kg < 10_000 ? 1 : 0)} t`;
const euroKort = (x) => (!Number.isFinite(x) ? '–' : Math.abs(x) >= 1e6 ? `€\u00a0${fmt(x / 1e6, 2)} mln` : euro(x));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const eenheidTxt = (e) => (e === 'm3' ? 'm³' : e);

// ---- Opslag en formulier ------------------------------------------------------

const OPSLAG = 'bmv-groengas-v1';
const VOORBEELD_PARTIJEN = [{ hoeveelheid: '8000', eenheid: 'MWh', ketenemissie: '10' }];
const laad = () => { try { return JSON.parse(localStorage.getItem(OPSLAG)); } catch { return null; } };
const bewaar = (s) => { try { localStorage.setItem(OPSLAG, JSON.stringify(s)); } catch { /* geen opslag */ } };

const form = $('#form');

function initFormulier() {
  $('#jaren').innerHTML = JAREN.map(
    (j, i) => `<label><input type="radio" name="jaar" value="${j}"${i === 0 ? ' checked' : ''}>${j}</label>`,
  ).join('');

  const opgeslagen = laad();
  if (opgeslagen) {
    for (const [k, v] of Object.entries(opgeslagen)) {
      if (k === 'partijen') continue;
      const el = form.elements[k];
      if (!el) continue;
      if (el instanceof RadioNodeList) for (const r of el) r.checked = r.value === v;
      else el.value = v;
    }
  }
  (opgeslagen?.partijen ?? VOORBEELD_PARTIJEN).forEach(voegPartijToe);

  $('#partij-toevoegen').addEventListener('click', () => {
    voegPartijToe({ hoeveelheid: '', eenheid: 'MWh', ketenemissie: '10' });
    $('#partijen .partij:last-child input').focus();
    update();
  });
  $('#reset').addEventListener('click', () => {
    try { localStorage.removeItem(OPSLAG); } catch { /* geen opslag */ }
    form.reset();
    $('#jaren input').checked = true;
    $('#partijen').innerHTML = '';
    VOORBEELD_PARTIJEN.forEach(voegPartijToe);
    update();
  });
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => e.preventDefault());
}

function voegPartijToe(p) {
  const node = $('#partij-tpl').content.firstElementChild.cloneNode(true);
  for (const el of $$('[data-f]', node)) if (p[el.dataset.f] != null) el.value = p[el.dataset.f];
  $('.knop-x', node).addEventListener('click', () => { node.remove(); update(); });
  $('#partijen').append(node);
}

function leesFormulier() {
  const staat = Object.fromEntries(new FormData(form).entries());
  staat.partijen = $$('#partijen .partij').map((row) => Object.fromEntries($$('[data-f]', row).map((el) => [el.dataset.f, el.value])));
  return staat;
}

// ---- Hoofdupdate ----------------------------------------------------------------

let laatste = null;

function update() {
  const staat = leesFormulier();
  bewaar(staat);
  for (const el of $$('[data-modus]')) el.hidden = el.dataset.modus !== staat.modus;
  for (const el of $$('[data-aanbod]')) el.hidden = el.dataset.aanbod !== staat.aanbodType;

  const r = berekenScenario(staat);
  const E = staat.aanbodType === 'groengas' && staat.aanbodKetenemissie !== '' ? Number(staat.aanbodKetenemissie) : 10;
  laatste = { r, E };

  const aanname = ets2VolumeBcm(r.jaar);
  $('#totaalEts2Bcm').placeholder = fmt(aanname, 1);
  $('#ets2vol-hint').textContent = `Leeg = ${fmt(aanname, 1)} mrd m³ voor ${r.jaar}, afgeleid uit de kabinetsschatting van de maximale meerkosten. De NEa stelt dit achteraf vast.`;

  renderMeter(r);
  renderBuis(r);
  renderOordeel(r);
  renderLadder(r);
  renderBon(r, E);
  renderSom(r);
  renderTodo(r);
  $('#cta-vraag').hidden = !(r.tekort > 0);
  tekenBreakEven();
  renderJaren(r);
}

// ---- De gasmeter ------------------------------------------------------------------

function renderTelwerk(tel, t) {
  const tiendes = Math.round(t * 10);
  const geheel = String(Math.floor(tiendes / 10));
  const n = Math.max(6, geheel.length);
  const cijfers = geheel.padStart(n, '0').split('').map(Number);
  if (tel.dataset.n !== String(n)) {
    const rol = (cls) => `<div class="rol ${cls}"><div class="rol-strip">${[...Array(10).keys()].map((d) => `<span>${d}</span>`).join('')}</div></div>`;
    tel.innerHTML = Array(n).fill(rol('')).join('') + '<span class="komma">,</span>' + rol('rood');
    tel.dataset.n = String(n);
  }
  const rollen = $$('.rol', tel);
  const eersteNietNul = cijfers.findIndex((d) => d !== 0);
  [...cijfers, tiendes % 10].forEach((d, i) => {
    rollen[i].querySelector('.rol-strip').style.transform = `translateY(${-d * 10}%)`;
    rollen[i].classList.toggle('leeg', i < n && (eersteNietNul === -1 ? i < n - 1 : i < eersteNietNul));
  });
}

function renderMeter(r) {
  const tel = $('#telwerk');
  renderTelwerk(tel, r.verplichting / 1000);
  tel.setAttribute('aria-label', `Jaarverplichting ${fmt(r.verplichting / 1000, 1)} ton CO2-equivalent`);
  $('#m-jaar').textContent = r.jaar;
  $('#m-sub').textContent = `${fmt(r.verplichting)} GGE · marktaandeel ${fmt(r.aandeel * 100, 3)}% van ${fmt(REGELS.jaren[r.jaar].doelMton, 2)} Mton`;
}

function renderBuis(r) {
  const totaal = Math.max(r.verplichting, r.beschikbaar, 1);
  const pct = (x) => `${(x / totaal) * 100}%`;
  const ggInzet = Math.min(r.ggeGroenGas, r.verplichting);
  const spInzet = Math.min(r.gespaard + r.gekocht, Math.max(0, r.verplichting - ggInzet));
  const delen = [
    ['s-gg', ggInzet],
    ['s-sp', spInzet],
    ['s-tk', r.tekort],
    ['s-ov', r.overschot],
  ];
  $('#buis').innerHTML =
    delen.map(([c, v]) => `<i class="${c}" style="width:${pct(v)}"></i>`).join('') +
    (r.overschot > 0 ? `<span class="lijn" style="left:${pct(r.verplichting)}"></span>` : '');
  const leg = [
    ['var(--green)', 'Groen gas', r.ggeGroenGas],
    ['var(--green-2)', 'Gespaard en overgenomen', r.gespaard + r.gekocht],
    r.tekort > 0 ? ['var(--red)', 'Nog te vergroenen', r.tekort] : ['var(--green)', 'Overschot', r.overschot],
  ].filter((x) => x[2] > 0);
  $('#buis-legenda').innerHTML = leg.map(([c, n, v]) => `<span><i style="background:${c}"></i>${n} <b>${ton(v)}</b></span>`).join('');
}

// ---- Oordeel en prijsladder ---------------------------------------------------------

function renderOordeel(r) {
  const a = r.aanbod;
  let cls = 'neutraal', merk, kop, tekst;
  if (r.verplichting === 0) {
    merk = 'Geen verplichting';
    kop = 'Vul uw levering of marktaandeel in';
    tekst = 'Dan rekent de meter uw verplichting uit.';
  } else if (r.tekort === 0) {
    cls = 'goed';
    merk = 'Verplichting gedekt';
    kop = `U heeft ${ton(r.overschot)} over`;
    tekst = `Daarvan mag ${ton(r.teSparen)} mee naar volgend jaar (10% van uw verplichting).` + (r.vervalt > 0 ? ` De overige ${ton(r.vervalt)} vervalt op 1 augustus ${r.jaar + 1}, tenzij u ze verkoopt.` : '');
  } else if (!a) {
    merk = 'Plafond';
    kop = `Alles onder € ${fmt(r.buyout)} per ton is goedkoper dan afkopen`;
    tekst = `Afkopen van ${ton(r.tekort)} kost ${euroKort(r.buyoutKostenTekort)}. Vul een aanbod in om te vergelijken.`;
  } else if (a.goedkoper) {
    cls = 'goed';
    merk = 'Inkopen loont';
    kop = `Dit aanbod bespaart ${euroKort(a.besparing)} op de buy-out`;
    tekst = `U betaalt ${euro(a.prijsTon)} per ton in plaats van ${euro(r.buyout)}` + (a.benodigdMWh != null ? `. Voor uw tekort van ${ton(r.tekort)} heeft u ${fmt(a.benodigdMWh)} MWh van dit groen gas nodig.` : ` voor ${ton(r.tekort)}.`);
  } else {
    cls = 'slecht';
    merk = 'Afkopen is goedkoper';
    kop = `De buy-out is ${euroKort(-a.besparing)} goedkoper dan dit aanbod`;
    tekst = `Het aanbod kost ${euro(a.prijsTon)} per ton, de buy-out ${euro(r.buyout)}.` + (a.breakEvenPremieMWh != null ? ` Bij ${fmt(a.ketenemissie, 1)} g/MJ moet de meerprijs onder ${euro(a.breakEvenPremieMWh, 2)}/MWh blijven.` : '') + ' Wie afkoopt, mag dat jaar niet sparen.';
  }
  const el = $('#oordeel');
  el.className = `oordeel ${cls}`;
  el.innerHTML = `<span class="merk">${esc(merk)}</span><h2>${esc(kop)}</h2><p>${esc(tekst)}</p>`;
}

function renderLadder(r) {
  const a = r.aanbod;
  const prijs = a && Number.isFinite(a.prijsTon) ? a.prijsTon : null;
  const max = Math.ceil(Math.max(r.buyout * 1.5, (prijs ?? 0) * 1.1) / 100) * 100;
  const p = (v) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  const stappen = [0, max / 4, max / 2, (3 * max) / 4, max];
  const html = `
    <div class="ladder-baan"><i class="z-goed" style="width:${p(r.buyout)}"></i><i class="z-slecht" style="flex:1"></i></div>
    <div class="ladder-plafond" style="left:${p(r.buyout)}"><span>Buy-out € ${fmt(r.buyout)}</span></div>
    ${prijs != null ? `<div class="ladder-aanbod" style="left:${p(prijs)}"><span>Aanbod ${euro(prijs)}</span></div>` : ''}
    <div class="ladder-as">${stappen.map((s) => {
      // Asgetal verbergen als het onder het label van het aanbod zou vallen.
      const bots = prijs != null && Math.abs(s - prijs) / max < 0.09;
      return `<span${bots ? ' style="visibility:hidden"' : ''}>€ ${fmt(s)}</span>`;
    }).join('')}</div>
    <div class="ladder-zones"><span class="g">Inkopen goedkoper</span><span class="r">Afkopen goedkoper</span></div>`;
  $('#ladder').innerHTML = html;
  $('#ladder-2').innerHTML = html;
  $('#ladder-kop').textContent = 'Prijs per ton CO₂-eq: uw aanbod tegenover de buy-out';
  $('#ladder').setAttribute('aria-label', `Prijs per ton CO2-eq: buy-out ${r.buyout} euro${prijs != null ? `, aanbod ${fmt(prijs)} euro` : ''}.`);
}

// ---- Afrekenbon ------------------------------------------------------------------------

function renderBon(r, E) {
  $('#bon-jaar').textContent = r.jaar;
  const regel = (dt, dd, cls = '') => `<dt class="${cls}">${dt}</dt><dd class="${cls}">${dd}</dd>`;
  const rijen = [regel('Jaarverplichting', `${fmt(r.verplichting)} GGE`)];
  r.partijen.forEach((x, i) => {
    rijen.push(regel(`Groen gas, partij ${i + 1}<small>${fmt(Number(String(x.hoeveelheid).replace(',', '.')))} ${eenheidTxt(x.eenheid)} à ${fmt(Number(x.ketenemissie), 1)} g/MJ</small>`, `− ${fmt(x.gge)}`));
  });
  if (r.gespaard) rijen.push(regel('Gespaard vorig jaar', `− ${fmt(r.gespaard)}`));
  if (r.gekocht) rijen.push(regel('Overgenomen van anderen', `− ${fmt(r.gekocht)}`));
  rijen.push(r.tekort > 0
    ? regel('Nog te vergroenen', `${fmt(r.tekort)} GGE`, 'totaal')
    : regel('Overschot', `${fmt(r.overschot)} GGE`, 'totaal'));
  rijen.push(regel(`Buy-out<small>${fmt(r.tekort)} × € ${fmt(r.buyout)} / 1000</small>`, euro(r.buyoutKostenTekort)));
  rijen.push(`<dt class="kop2">Break-even</dt>`);
  rijen.push(regel('Maximale prijs per GGE', euro(r.breakEvenPerGGE, 3)));
  rijen.push(regel(`Maximale meerprijs groen gas<small>bij ${fmt(E, 1)} g/MJ, ${fmt(ggePerM3(E), 2)} GGE per m³</small>`, `${euro(breakEvenPremieMWh(r.jaar, E), 2)}/MWh`));
  rijen.push(regel('Idem per m³', `${euro(breakEvenPremieM3(r.jaar, E), 3)}/m³`));
  if (r.maxKostenPerM3 != null) rijen.push(regel('Maximale kosten per geleverde m³<small>bij volledige buy-out, excl. btw</small>', `${fmt(r.maxKostenPerM3 * 100, 2)} ct`));
  $('#bon').innerHTML = rijen.join('');
}


// ---- Uitgewerkte som per stap en wat u moet doen -------------------------------------------------

function renderSom(r) {
  const stap = location.hash.slice(1);
  const doelT = REGELS.jaren[r.jaar].doelMton * 1e6;
  let regels = [];
  if (stap === 'levering' || !stap) {
    regels = [
      ['Marktaandeel', r.eigenM3 != null ? `${fmt(r.eigenM3 / 1e6, 1)} mln m³ ÷ ${fmt(r.totaalBcm, 1)} mrd m³` : '', `${fmt(r.aandeel * 100, 3)}%`],
      ['Verplichting', `${fmt(r.aandeel * 100, 3)}% × ${fmt(doelT)} t`, ton(r.verplichting)],
      ['Buy-out als u niets doet', `${ton(r.verplichting)} × € ${r.buyout}`, euroKort(r.buyoutKostenVolledig)],
    ];
  } else if (stap === 'ingekocht') {
    regels = r.partijen.map((x, i) => [`Partij ${i + 1}`, `${fmt(Number(String(x.hoeveelheid).replace(',', '.')))} ${eenheidTxt(x.eenheid)} à ${fmt(Number(x.ketenemissie), 1)} g/MJ`, ton(x.gge)]);
    if (r.gespaard + r.gekocht) regels.push(['Gespaard en overgenomen', '', ton(r.gespaard + r.gekocht)]);
    regels.push(r.tekort > 0 ? ['Nog te vergroenen', `${ton(r.verplichting)} − ${ton(r.beschikbaar)}`, ton(r.tekort)] : ['Overschot', `${ton(r.beschikbaar)} − ${ton(r.verplichting)}`, ton(r.overschot)]);
  } else if (stap === 'aanbod' && r.aanbod) {
    const a = r.aanbod;
    if (a.premieMWh != null) regels.push(['Uw aanbod per ton', `€\u00a0${fmt(a.premieMWh, 2)}/MWh ÷ ${fmt(3.6 * (80 - a.ketenemissie))} GGE/MWh`, euro(a.prijsTon)]);
    else regels.push(['Uw aanbod per ton', '', euro(a.prijsTon)]);
    regels.push(['Buy-out per ton', `${r.jaar}`, euro(r.buyout)]);
    regels.push([a.goedkoper ? 'Besparing op het tekort' : 'Meerkosten tegenover afkopen', `${ton(r.tekort)} × € ${fmt(Math.abs(r.buyout - a.prijsTon))}`, euroKort(Math.abs(a.besparing))]);
  }
  $('#som').innerHTML = regels.length
    ? regels.map(([n, som, v]) => `<div class="som-rij"><span>${esc(n)}<small>${esc(som)}</small></span><b>${esc(v)}</b></div>`).join('')
    : '';
}

function renderTodo(r) {
  const j = r.jaar + 1;
  $('#todo-jaar').textContent = `de verplichting over ${r.jaar}`;
  const taken = [
    [`Heel ${r.jaar}`, 'Groen gas inkopen met GvO en duurzaamheidsbewijs; de GvO overboeken naar de NEa-rekening bij VertiCer.'],
    [`Vóór 1 mei ${j}`, 'ETS2-emissieverslag indienen en het groen gas inboeken in het GGE-register.'],
    [`Vóór 1 juni ${j}`, 'De NEa meldt uw marktaandeel en uw definitieve verplichting.'],
  ];
  if (r.tekort > 0) taken.push([`Vóór 1 juli ${j}`, `Tekort dichten: GGE’s overnemen, of buy-out aanvragen voor ${ton(r.tekort)} en vóór 15 juli betalen (${euroKort(r.buyoutKostenTekort)}).`]);
  taken.push([`1 augustus ${j}`, r.overschot > 0 ? `De NEa schrijft af. Tot ${ton(r.teSparen)} mag u sparen; verkoop de rest vóór die datum.` : 'De NEa schrijft uw GGE’s af. Een negatief saldo vult u binnen drie maanden aan.']);
  $('#todo').innerHTML = taken.map(([d, t]) => `<li><b>${esc(d)}</b>${esc(t)}</li>`).join('');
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
  const m = { l: smal ? 44 : 56, r: 16, t: 20, b: 46 };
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
    s += `<text x="${m.l - 8}" y="${y(v) + 5}" text-anchor="end">${fmt(v)}</text>`;
  }
  for (let E = x0; E <= x1; E += smal ? 40 : 20) s += `<text x="${x(E)}" y="${m.t + ih + 22}" text-anchor="middle">${E}</text>`;
  s += `<text x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">ketenemissie (g CO₂-eq/MJ)</text>`;
  s += `<text x="${m.l}" y="${m.t - 6}" text-anchor="start">€/MWh meerprijs</text>`;
  s += `<line class="as" x1="${x(24)}" x2="${x(24)}" y1="${m.t}" y2="${m.t + ih}" stroke-dasharray="0"/>`;
  if (!smal) s += `<text x="${x(24) - 6}" y="${m.t + 16}" text-anchor="end">RED-ondergrens</text>`;
  s += `<path class="lijn" d="M${x(x0)},${y(f(x0))} L${x(x1)},${y(f(x1))}"/>`;
  s += `<text class="lbl" x="${x(-95)}" y="${y(f(-95) * 0.3)}">Inkopen goedkoper</text>`;
  s += `<text class="lbl" x="${x(-95)}" y="${m.t + 22}">Afkopen goedkoper</text>`;
  // Kabinetsgemiddelde
  s += `<circle class="ref" cx="${x(KABINET_E)}" cy="${y(f(KABINET_E))}" r="7"/>`;
  s += `<text class="lbl" x="${x(KABINET_E) + 12}" y="${y(f(KABINET_E)) - 10}">kabinetsgemiddelde</text>`;
  if (a && a.ketenemissie >= x0 && a.ketenemissie <= x1) {
    const onder = a.premieMWh <= f(a.ketenemissie);
    s += `<circle class="punt" cx="${x(a.ketenemissie)}" cy="${y(a.premieMWh)}" r="8"/>`;
    s += `<text class="lbl" x="${x(a.ketenemissie) - 12}" y="${y(a.premieMWh) + (onder ? 24 : -14)}" text-anchor="end">uw aanbod</text>`;
  }
  s += `<line class="kruis" y1="${m.t}" y2="${m.t + ih}" visibility="hidden"/><circle class="punt kruis-punt" r="6" visibility="hidden"/>`;
  s += `<rect class="hit" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}"/>`;

  box.innerHTML = `<svg xmlns="${NS}" width="${W}" height="${H}">${s}</svg><div class="tip" hidden></div>`;
  box.setAttribute('aria-label', `Grafiek: maximale meerprijs van groen gas tegen ketenemissie, van ${fmt(f(x0))} euro per MWh bij -100 tot ${fmt(f(x1))} euro bij 30 gram per MJ.`);

  const svgEl = $('svg', box), tip = $('.tip', box), kruis = $('.kruis', svgEl), kp = $('.kruis-punt', svgEl);
  $('.hit', svgEl).addEventListener('pointermove', (ev) => {
    const b = svgEl.getBoundingClientRect();
    const E = Math.round(x0 + ((ev.clientX - b.left - m.l) / iw) * (x1 - x0));
    const cx = x(E), cy = y(f(E));
    kruis.setAttribute('x1', cx); kruis.setAttribute('x2', cx); kruis.setAttribute('visibility', 'visible');
    kp.setAttribute('cx', cx); kp.setAttribute('cy', cy); kp.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(cx, 90), W - 90)}px`;
    tip.style.top = `${cy}px`;
    tip.innerHTML = `<b>${E} g/MJ</b> · ${fmt(3.6 * (80 - E))} GGE per MWh<br>max. meerprijs <b>${euro(f(E), 2)}/MWh</b>`;
  });
  $('.hit', svgEl).addEventListener('pointerleave', () => {
    kruis.setAttribute('visibility', 'hidden'); kp.setAttribute('visibility', 'hidden'); tip.hidden = true;
  });

  $('#be-tekst').textContent =
    `Bij een buy-out van € ${fmt(r.buyout)} per ton (${r.jaar}) mag groen gas van 10 g/MJ hooguit ${euro(f(10), 2)}/MWh duurder zijn dan grijs gas. ` +
    `Mestgas van −50 g/MJ mag ${euro(f(-50), 2)}/MWh duurder zijn, omdat het per MWh bijna twee keer zoveel GGE’s oplevert.`;
  $('#be-inzicht').textContent =
    `Het kabinet rekent op 2,85 Mton uit 0,84 mrd m³ groen gas: gemiddeld ${fmt(ggePerM3(KABINET_E), 1)} kg per m³, dus een ketenemissie van ongeveer ${fmt(KABINET_E, 0)} g/MJ. ` +
    `Dat lukt alleen met veel mestvergisting. Gas van 10 g/MJ levert per m³ ruim een derde minder GGE’s op, dus u heeft er meer van nodig.`;
}

// ---- Meerjarenbeeld ---------------------------------------------------------------------------

function renderJaren(r) {
  const data = meerjaren(r.aandeel);
  const max = Math.max(...data.map((d) => d.verplichting), 1);
  $('#jaarrijen').innerHTML =
    `<div class="jaarrij hoofd"><span>Jaar</span><span>Verplichting</span><span class="n">ton CO₂-eq</span><span class="n">Buy-out</span><span class="n">Max. kosten</span></div>` +
    data.map((d) => `<div class="jaarrij${d.jaar === r.jaar ? ' actief' : ''}"><span class="jr">${d.jaar}</span><span class="baan"><i style="width:${(d.verplichting / max) * 100}%"></i></span><span class="n">${fmt(d.verplichting / 1000)}</span><span class="n">€ ${d.buyout}/t</span><span class="n">${euroKort(d.maxKosten)}</span></div>`).join('');
}

// ---- Statische delen -----------------------------------------------------------------------------

function renderStatisch() {
  $('#tbl-regels').innerHTML =
    `<thead><tr><th>Jaar</th>${JAREN.map((j) => `<th>${j}</th>`).join('')}</tr></thead><tbody>` +
    `<tr><td>Landelijk doel (Mton CO₂-eq)</td>${JAREN.map((j) => `<td>${fmt(REGELS.jaren[j].doelMton, 2)}</td>`).join('')}</tr>` +
    `<tr><td>Indicatie groen gas (mrd m³)</td>${JAREN.map((j) => `<td>${fmt(REGELS.jaren[j].indicatieBcm, 2)}</td>`).join('')}</tr>` +
    `<tr><td>Buy-out (€ per ton)</td>${JAREN.map((j) => `<td>${REGELS.jaren[j].buyout}</td>`).join('')}</tr></tbody>`;

  const start = Date.UTC(2027, 0, 1), eind = Date.UTC(2028, 10, 1);
  const pos = (j, mnd, d) => ((Date.UTC(j, mnd, d) - start) / (eind - start)) * 100;
  const punten = [
    [2027, 0, 1, 'groen', '1 jan 2027', 'Levering en inkoop van groen gas over 2027 beginnen'],
    [2028, 3, 30, '', '30 april 2028', 'ETS2-emissieverslag in; inboeken sluit op 1 mei'],
    [2028, 5, 1, '', '1 juni 2028', 'NEa meldt marktaandeel en verplichting'],
    [2028, 6, 1, 'rood', '1 juli 2028', 'Buy-out aanvragen; betaald vóór 15 juli'],
    [2028, 7, 1, 'groen', '1 augustus 2028', 'NEa schrijft GGE’s af; 10% sparen'],
    [2028, 10, 1, '', '1 november 2028', 'Uiterste datum om een negatief saldo aan te vullen'],
  ];
  $('#tijdlijn').innerHTML =
    `<div class="tl-as"><span class="tl-jaar" style="left:${pos(2027, 6, 1)}%">2027</span><span class="tl-jaar" style="left:${pos(2028, 5, 1)}%">2028</span>` +
    punten.map(([j, mnd, d, c]) => `<span class="tl-punt ${c}" style="left:${pos(j, mnd, d)}%"></span>`).join('') +
    `</div><div class="tl-labels">${punten.map(([, , , , dat, txt]) => `<div><b>${dat}</b>${txt}</div>`).join('')}</div>`;

  $('#bronnen').innerHTML = REGELS.bronnen.map((b) => `<li><a href="${esc(b.url)}" rel="noopener" target="_blank">${esc(b.titel)}</a><small>${esc(b.gebruik)}</small></li>`).join('');
  $('#peildatum').textContent = REGELS.peildatum;
}

// ---- Start ---------------------------------------------------------------------------------------

initFormulier();
renderStatisch();
update();

const figObserver = new ResizeObserver(() => tekenBreakEven());
figObserver.observe($('#fig-be'));

// ---- Navigatie: startpagina, rekentool in stappen, uitleg -------------------------------------

const STAPPEN = ['levering', 'ingekocht', 'aanbod', 'uitkomst'];

function route() {
  const naam = location.hash.slice(1) || 'start';
  const stap = STAPPEN.includes(naam) ? naam : null;
  const aanmelding = { aanbieden: 'aanbod', aanvragen: 'vraag' }[naam];
  const view = stap ? 'rekenen' : aanmelding ? 'aanmelden' : ['uitleg', 'producent', 'privacy'].includes(naam) ? naam : 'start';
  for (const el of $$('[data-view]')) el.hidden = el.dataset.view !== view;
  for (const a of $$('[data-nav]')) {
    if (a.dataset.nav === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (stap) {
    const idx = STAPPEN.indexOf(stap);
    for (const el of $$('[data-stap-paneel]')) el.hidden = el.dataset.stapPaneel !== stap;
    for (const el of $$('[data-vanaf]')) el.hidden = idx < STAPPEN.indexOf(el.dataset.vanaf);
    // Bij de uitkomst is de invoer klaar: dan verdwijnt het werkblad en staat het resultaat bovenaan.
    $('.werk').hidden = stap === 'uitkomst';
    for (const a of $$('[data-stap]')) {
      const k = STAPPEN.indexOf(a.dataset.stap);
      a.classList.toggle('nu', k === idx);
      a.classList.toggle('klaar', k < idx);
      if (k === idx) a.setAttribute('aria-current', 'step');
      else a.removeAttribute('aria-current');
    }
    const lijst = $('.stappen-in');
    let vulling = $('.vulling', lijst);
    if (!vulling) {
      vulling = document.createElement('span');
      vulling.className = 'vulling';
      lijst.prepend(vulling);
    }
    vulling.style.width = `${(idx / STAPPEN.length) * 100}%`;
    tekenBreakEven();
    if (laatste) renderSom(laatste.r);
  }
  if (view === 'start') startMeter();
  if (view === 'producent') tekenProducent();
  if (aanmelding) openAanmelding(aanmelding);
  window.scrollTo(0, 0);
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
