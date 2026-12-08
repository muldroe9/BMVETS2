import { REGELS, JAREN } from './regels.js';
import {
  berekenScenario,
  breakEvenPremieMWh,
  breakEvenPremieM3,
  ets2VolumeBcm,
  meerjaren,
} from './calc.js';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

// ---- Opmaak -----------------------------------------------------------------

const nf = (d = 0) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt = (x, d = 0) => (Number.isFinite(x) ? nf(d).format(x) : '–');
const euro = (x, d = 0) => (Number.isFinite(x) ? `€ ${fmt(x, d)}` : '–');
const ton = (kg) => `${fmt(kg / 1000, kg > 0 && kg < 10_000 ? 1 : 0)} t`;
function euroKort(x) {
  if (!Number.isFinite(x)) return '–';
  if (Math.abs(x) >= 1e6) return `€ ${fmt(x / 1e6, 2)} mln`;
  if (Math.abs(x) >= 1e4) return `€ ${fmt(x / 1e3, 0)}k`;
  return euro(x);
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---- Opslag -----------------------------------------------------------------

const OPSLAG = 'bmv-groengas-v1';
const STANDAARD_PARTIJEN = [{ hoeveelheid: '8000', eenheid: 'MWh', ketenemissie: '10' }];

function laad() {
  try {
    return JSON.parse(localStorage.getItem(OPSLAG)) || null;
  } catch {
    return null;
  }
}
function bewaar(staat) {
  try {
    localStorage.setItem(OPSLAG, JSON.stringify(staat));
  } catch {
    /* privémodus e.d. */
  }
}

// ---- Formulier --------------------------------------------------------------

const form = $('#form');

function initFormulier() {
  const jaarSel = $('#jaar');
  jaarSel.innerHTML = JAREN.map((j) => `<option value="${j}">${j}</option>`).join('');

  const opgeslagen = laad();
  if (opgeslagen) {
    for (const [k, v] of Object.entries(opgeslagen)) {
      if (k === 'partijen') continue;
      const els = form.elements[k];
      if (!els) continue;
      if (els instanceof RadioNodeList) {
        for (const r of els) r.checked = r.value === v;
      } else {
        els.value = v;
      }
    }
  }
  const partijen = opgeslagen?.partijen ?? STANDAARD_PARTIJEN;
  partijen.forEach(voegPartijToe);

  $('#partij-toevoegen').addEventListener('click', () => {
    voegPartijToe({ hoeveelheid: '', eenheid: 'MWh', ketenemissie: '10' });
    update();
  });
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => e.preventDefault());
}

function voegPartijToe(p) {
  const node = $('#partij-tpl').content.firstElementChild.cloneNode(true);
  for (const el of $$('[data-f]', node)) {
    if (p[el.dataset.f] != null) el.value = p[el.dataset.f];
  }
  $('.btn-x', node).addEventListener('click', () => {
    node.remove();
    update();
  });
  $('#partijen').append(node);
}

function leesFormulier() {
  const fd = new FormData(form);
  const staat = Object.fromEntries(fd.entries());
  staat.partijen = $$('#partijen .partij').map((row) =>
    Object.fromEntries($$('[data-f]', row).map((el) => [el.dataset.f, el.value])),
  );
  return staat;
}

// ---- Render -----------------------------------------------------------------

function update() {
  const staat = leesFormulier();
  bewaar(staat);

  const jaar = Number(staat.jaar);
  const p = REGELS.jaren[jaar];

  for (const el of $$('[data-modus]')) el.hidden = el.dataset.modus !== staat.modus;
  for (const el of $$('[data-aanbod]')) el.hidden = el.dataset.aanbod !== staat.aanbodType;

  $('#jaar-hint').textContent =
    `Totale verplichting ${fmt(p.doelMton, 2)} Mton CO₂-eq (indicatief ${fmt(p.indicatieBcm, 2)} mrd m³ groen gas). ` +
    `Buy-out € ${fmt(p.buyout)} per ton. Afrekening op 1 augustus ${jaar + 1}.`;
  const aanname = ets2VolumeBcm(jaar);
  $('#totaalEts2Bcm').placeholder = fmt(aanname, 1);
  $('#ets2vol-hint').textContent =
    `Leeg laten = aanname van ${fmt(aanname, 1)} mrd m³ voor ${jaar}, afgeleid uit de kabinetsschatting van de maximale meerkosten. ` +
    `De NEa stelt dit achteraf vast als totale levering min ETS1-verbruik.`;

  const r = berekenScenario(staat);
  renderVerdict(r);
  renderTegels(r, staat);
  renderOpbouw(r);
  renderBreakEven(r, staat);
  renderJaren(r);
}

function renderVerdict(r) {
  const el = $('#verdict');
  const a = r.aanbod;
  let cls = 'neutral';
  let icon = 'i';
  let titel;
  let tekst;
  if (r.verplichting === 0) {
    titel = 'Vul uw levering of marktaandeel in';
    tekst = 'Dan berekenen we uw jaarverplichting en de break-evenprijs ten opzichte van de buy-out.';
  } else if (r.tekort === 0) {
    cls = 'good';
    icon = '✓';
    titel = `U dekt uw verplichting over ${r.jaar} al`;
    tekst =
      `U heeft ${fmt(r.overschot)} GGE over. Daarvan kunt u ${fmt(r.teSparen)} sparen (max. 10%)` +
      (r.vervalt > 0 ? `; ${fmt(r.vervalt)} GGE vervalt als u ze niet verkoopt.` : '.');
  } else if (!a) {
    titel = `Inkopen is goedkoper zolang u minder betaalt dan € ${fmt(r.buyout)} per ton`;
    tekst = `Dat is € ${fmt(r.breakEvenPerGGE, 3)} per GGE. Vul een marktaanbod in om te vergelijken.`;
  } else if (a.goedkoper) {
    cls = 'good';
    icon = '✓';
    titel = `Inkopen is goedkoper dan de buy-out`;
    tekst =
      `<span class="tag">Goedkoper:</span> het aanbod kost ${euro(a.prijsTon)} per ton, de buy-out ${euro(r.buyout)}. ` +
      `Het tekort van ${ton(r.tekort)} inkopen bespaart ${euroKort(a.besparing)}` +
      (a.benodigdMWh != null ? ` (u heeft dan ${fmt(a.benodigdMWh)} MWh van dit groen gas nodig).` : '.');
  } else {
    cls = 'bad';
    icon = '!';
    titel = `De buy-out is goedkoper dan dit aanbod`;
    tekst =
      `<span class="tag">Duurder:</span> het aanbod kost ${euro(a.prijsTon)} per ton, de buy-out ${euro(r.buyout)}. ` +
      `Buy-out voor het tekort van ${ton(r.tekort)} scheelt ${euroKort(-a.besparing)}. Let op: wie de buy-out gebruikt, mag dat jaar niet sparen.`;
    if (a.breakEvenPremieMWh != null) {
      tekst += ` Bij deze ketenemissie moet de meerprijs onder ${euro(a.breakEvenPremieMWh, 2)}/MWh liggen.`;
    }
  }
  el.className = `panel verdict ${cls}`;
  el.innerHTML = `<div class="icon" aria-hidden="true">${icon}</div><div><h3>${esc(titel)}</h3><p>${tekst}</p></div>`;
}

function renderTegels(r, staat) {
  const E = staat.aanbodType === 'groengas' ? Number(staat.aanbodKetenemissie) || 0 : 10;
  $('#t-verplichting').textContent = ton(r.verplichting);
  $('#t-verplichting-sub').textContent = `${fmt(r.verplichting)} GGE · marktaandeel ${fmt(r.aandeel * 100, 3)}%`;
  $('#t-tekort').textContent = ton(r.tekort);
  $('#t-tekort-sub').textContent = r.tekort > 0 ? `na aftrek van ${fmt(r.beschikbaar)} GGE die u al heeft` : 'geen tekort';
  $('#t-buyout').textContent = euroKort(r.buyoutKostenTekort);
  $('#t-buyout-sub').textContent = `volledige verplichting: ${euroKort(r.buyoutKostenVolledig)}`;
  $('#t-be-gge').textContent = `€ ${fmt(r.buyout)}/t`;
  $('#t-be-gge-sub').textContent = `= € ${fmt(r.breakEvenPerGGE, 3)} per GGE`;
  $('#t-be-gg').textContent = `€ ${fmt(breakEvenPremieMWh(r.jaar, E), 2)}/MWh`;
  $('#t-be-gg-sub').textContent = `bij ${fmt(E, 1)} g CO₂-eq/MJ · € ${fmt(breakEvenPremieM3(r.jaar, E), 3)}/m³`;
  $('#t-m3').textContent = r.maxKostenPerM3 != null ? `${fmt(r.maxKostenPerM3 * 100, 2)} ct` : '–';
}

function renderOpbouw(r) {
  const rijen = [
    ['Jaarverplichting', r.verplichting, ''],
    ...r.partijen.map((x, i) => [
      `Groen gas partij ${i + 1} (${fmt(Number(String(x.hoeveelheid).replace(',', '.')))} ${x.eenheid === 'm3' ? 'm³' : x.eenheid}, ${fmt(Number(x.ketenemissie), 1)} g/MJ)`,
      -x.gge,
      '',
    ]),
    ['Gespaarde GGE’s', -r.gespaard, ''],
    ['Overgenomen GGE’s', -r.gekocht, ''],
  ].filter((x, i) => i === 0 || x[1] !== 0);
  const saldo = r.verplichting - r.beschikbaar;
  const body = rijen
    .map(([n, v]) => `<tr><td>${esc(n)}</td><td>${fmt(v)}</td><td>${fmt(v / 1000, 1)}</td></tr>`)
    .join('');
  const totaal =
    saldo > 0
      ? `<tr class="total"><td>Tekort: inkopen of buy-out</td><td>${fmt(saldo)}</td><td>${fmt(saldo / 1000, 1)}</td></tr>`
      : `<tr class="total"><td>Overschot</td><td>${fmt(-saldo)}</td><td>${fmt(-saldo / 1000, 1)}</td></tr>`;
  $('#opbouw').innerHTML = `<thead><tr><th></th><th>GGE (kg)</th><th>ton CO₂-eq</th></tr></thead><tbody>${body}${totaal}</tbody>`;
  $('#opbouw-hint').textContent =
    saldo > 0
      ? `Buy-out voor het tekort: ${fmt(saldo)} GGE × € ${fmt(r.buyout)}/1000 = ${euro(r.buyoutKostenTekort)}.`
      : `Spaarruimte: ${fmt(r.spaarruimte)} GGE (10% van de verplichting). Daarboven vervalt het overschot.`;
}

// ---- Grafieken ----------------------------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, parent) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (parent) parent.append(el);
  return el;
}
function niceMax(v) {
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function tooltip(container) {
  let t = $('.tooltip', container);
  if (!t) {
    t = document.createElement('div');
    t.className = 'tooltip';
    t.hidden = true;
    container.append(t);
  }
  return t;
}

function renderBreakEven(r, staat) {
  const box = $('#chart-be');
  box.innerHTML = '';
  const W = 720, H = 300, m = { l: 56, r: 20, t: 16, b: 40 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const xmin = -100, xmax = 30;
  const f = (E) => breakEvenPremieMWh(r.jaar, E);
  const offer = r.aanbod && r.aanbod.premieMWh != null ? r.aanbod : null;
  const ymax = niceMax(Math.max(f(xmin), offer ? offer.premieMWh : 0) * 1.05);
  const x = (E) => m.l + ((E - xmin) / (xmax - xmin)) * iw;
  const y = (v) => m.t + ih - (v / ymax) * ih;

  $('#chart-sub').textContent =
    `Maximale meerprijs boven grijs gas (€/MWh) waarbij inkopen goedkoper is dan de buy-out van € ${r.buyout}/t in ${r.jaar}, ` +
    `afhankelijk van de ketenemissie van het groen gas.`;
  box.setAttribute('aria-label', `Lijngrafiek: break-even meerprijs van ${fmt(f(xmin))} euro per MWh bij -100 gram tot ${fmt(f(xmax))} euro per MWh bij 30 gram per MJ.`);

  const s = svg('svg', { viewBox: `0 0 ${W} ${H}` }, box);
  const ticks = 5;
  for (let i = 0; i <= ticks; i++) {
    const v = (ymax / ticks) * i;
    svg('line', { class: 'grid', x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }, s);
    svg('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, s).textContent = fmt(v);
  }
  for (let E = -100; E <= 30; E += 20) {
    svg('text', { x: x(E), y: m.t + ih + 18, 'text-anchor': 'middle' }, s).textContent = E;
  }
  svg('text', { x: m.l + iw / 2, y: H - 4, 'text-anchor': 'middle' }, s).textContent = 'Ketenemissie groen gas (g CO₂-eq/MJ)';
  svg('text', { x: 12, y: m.t + ih / 2, transform: `rotate(-90 12 ${m.t + ih / 2})`, 'text-anchor': 'middle' }, s).textContent = '€/MWh';

  // RED-grens 70% besparing (24 g/MJ)
  svg('line', { class: 'axis', x1: x(24), x2: x(24), y1: m.t, y2: m.t + ih }, s);
  svg('text', { x: x(24) - 4, y: m.t + 12, 'text-anchor': 'end' }, s).textContent = 'RED-grens 70%';

  const pts = [xmin, xmax].map((E) => [x(E), y(f(E))]);
  svg('path', { class: 'area', d: `M${pts[0][0]},${y(0)} L${pts[0][0]},${pts[0][1]} L${pts[1][0]},${pts[1][1]} L${pts[1][0]},${y(0)} Z` }, s);
  svg('path', { class: 'line', d: `M${pts[0][0]},${pts[0][1]} L${pts[1][0]},${pts[1][1]}` }, s);
  svg('line', { class: 'axis', x1: m.l, x2: m.l + iw, y1: y(0), y2: y(0) }, s);
  svg('text', { x: x(-90), y: y(f(-90) * 0.35), class: 'lbl' }, s).textContent = 'Inkopen goedkoper';
  svg('text', { x: x(-20), y: y(Math.min(ymax * 0.95, f(-90))), class: 'lbl' }, s).textContent = 'Buy-out goedkoper';

  if (offer && offer.ketenemissie >= xmin && offer.ketenemissie <= xmax) {
    svg('circle', { class: 'offer', cx: x(offer.ketenemissie), cy: y(Math.min(offer.premieMWh, ymax)), r: 6 }, s);
    // Label aan de kant weg van de lijn, zodat het die niet kruist.
    const onder = offer.premieMWh <= f(offer.ketenemissie);
    svg('text', {
      x: x(offer.ketenemissie) - 10,
      y: y(Math.min(offer.premieMWh, ymax)) + (onder ? 20 : -10),
      'text-anchor': 'end',
      class: 'lbl',
    }, s).textContent = 'Uw aanbod';
  }

  // Hover: crosshair + tooltip
  const cross = svg('line', { class: 'cross', y1: m.t, y2: m.t + ih, visibility: 'hidden' }, s);
  const dot = svg('circle', { class: 'dot', r: 5, visibility: 'hidden' }, s);
  const hit = svg('rect', { class: 'hit', x: m.l, y: m.t, width: iw, height: ih }, s);
  const tt = tooltip(box);
  hit.addEventListener('pointermove', (ev) => {
    const b = s.getBoundingClientRect();
    const px = ((ev.clientX - b.left) / b.width) * W;
    const E = Math.round(xmin + ((px - m.l) / iw) * (xmax - xmin));
    const cx = x(E), cy = y(f(E));
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');
    tt.hidden = false;
    tt.style.left = `${(cx / W) * 100}%`;
    tt.style.top = `${(cy / H) * b.height}px`;
    tt.innerHTML = `Ketenemissie <b>${E} g/MJ</b><br>max. meerprijs <b>${euro(f(E), 2)}/MWh</b><br>${fmt(3.6 * (80 - E), 0)} GGE per MWh`;
  });
  hit.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    tt.hidden = true;
  });

  const leg = document.createElement('div');
  leg.className = 'legend';
  leg.innerHTML = `<span><i></i>Break-even meerprijs</span>${offer ? '<span><i class="dot"></i>Uw aanbod</span>' : ''}`;
  box.append(leg);

  const rows = [-100, -50, -25, 0, 5, 10, 15, 20, 24]
    .map((E) => `<tr><td>${E}</td><td>${fmt(3.6 * (80 - E))}</td><td>${euro(f(E), 2)}</td><td>${euro(breakEvenPremieM3(r.jaar, E), 3)}</td></tr>`)
    .join('');
  $('#tbl-be').innerHTML = `<thead><tr><th>Ketenemissie (g/MJ)</th><th>GGE per MWh</th><th>Max. meerprijs €/MWh</th><th>€/m³</th></tr></thead><tbody>${rows}</tbody>`;
}

function renderJaren(r) {
  const box = $('#chart-jaren');
  box.innerHTML = '';
  const data = meerjaren(r.aandeel);
  const W = 720, H = 260, m = { l: 64, r: 16, t: 24, b: 30 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const maxT = Math.max(...data.map((d) => d.verplichting / 1000), 1);
  const ymax = niceMax(maxT * 1.08);
  const band = iw / data.length;
  const bw = Math.min(24, band * 0.6);
  const y = (v) => m.t + ih - (v / ymax) * ih;
  box.setAttribute('aria-label', `Staafgrafiek: verplichting van ${ton(data[0].verplichting)} in ${data[0].jaar} tot ${ton(data.at(-1).verplichting)} in ${data.at(-1).jaar}.`);

  const s = svg('svg', { viewBox: `0 0 ${W} ${H}` }, box);
  for (let i = 0; i <= 4; i++) {
    const v = (ymax / 4) * i;
    svg('line', { class: 'grid', x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }, s);
    svg('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, s).textContent = fmt(v);
  }
  const tt = tooltip(box);
  data.forEach((d, i) => {
    const cx = m.l + band * i + band / 2;
    const v = d.verplichting / 1000;
    const top = y(v), h = Math.max(0, y(0) - top);
    const r4 = Math.min(4, h);
    const path = `M${cx - bw / 2},${y(0)} V${top + r4} Q${cx - bw / 2},${top} ${cx - bw / 2 + r4},${top} H${cx + bw / 2 - r4} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r4} V${y(0)} Z`;
    const bar = svg('path', { class: 'bar' + (d.jaar === r.jaar ? ' active' : ''), d: path }, s);
    svg('text', { x: cx, y: m.t + ih + 18, 'text-anchor': 'middle' }, s).textContent = d.jaar;
    if (i === 0 || i === data.length - 1 || d.jaar === r.jaar) {
      svg('text', { x: cx, y: top - 6, 'text-anchor': 'middle', class: 'lbl' }, s).textContent = fmt(v);
    }
    const hit = svg('rect', { class: 'hit', x: cx - band / 2, y: m.t, width: band, height: ih }, s);
    hit.addEventListener('pointerenter', () => {
      bar.classList.add('active');
      tt.hidden = false;
      tt.style.left = `${(cx / W) * 100}%`;
      tt.style.top = `${(top / H) * s.getBoundingClientRect().height}px`;
      tt.innerHTML = `<b>${d.jaar}</b><br>Verplichting <b>${ton(d.verplichting)}</b><br>Buy-out <b>€ ${d.buyout}/t</b><br>Max. kosten <b>${euroKort(d.maxKosten)}</b>`;
    });
    hit.addEventListener('pointerleave', () => {
      if (d.jaar !== r.jaar) bar.classList.remove('active');
      tt.hidden = true;
    });
  });
  svg('line', { class: 'axis', x1: m.l, x2: m.l + iw, y1: y(0), y2: y(0) }, s);
  svg('text', { x: m.l - 8, y: m.t - 10, 'text-anchor': 'end' }, s).textContent = 'ton';

  $('#tbl-jaren').innerHTML =
    `<thead><tr><th>Jaar</th><th>Verplichting (t CO₂-eq)</th><th>Buy-out €/t</th><th>Max. kosten</th><th>Break-even bij 10 g/MJ</th></tr></thead><tbody>` +
    data
      .map(
        (d) =>
          `<tr${d.jaar === r.jaar ? ' class="hl"' : ''}><td>${d.jaar}</td><td>${fmt(d.verplichting / 1000)}</td><td>${fmt(d.buyout)}</td><td>${euroKort(d.maxKosten)}</td><td>${euro(d.breakEven10, 2)}/MWh</td></tr>`,
      )
      .join('') +
    '</tbody>';
}

// ---- Statische delen ------------------------------------------------------------

function renderStatisch() {
  $('#tbl-regels').innerHTML =
    `<thead><tr><th>Jaar</th><th>Totale verplichting (Mton CO₂-eq)</th><th>Indicatie groen gas (mrd m³)</th><th>Buy-out (€/t)</th></tr></thead><tbody>` +
    JAREN.map((j) => {
      const p = REGELS.jaren[j];
      return `<tr><td>${j}</td><td>${fmt(p.doelMton, 2)}</td><td>${fmt(p.indicatieBcm, 2)}</td><td>${fmt(p.buyout)}</td></tr>`;
    }).join('') +
    '</tbody>';
  $('#bronnen-lijst').innerHTML = REGELS.bronnen
    .map((b) => `<li><a href="${esc(b.url)}" rel="noopener" target="_blank">${esc(b.titel)}</a><small>${esc(b.gebruik)}</small></li>`)
    .join('');
  $('#peildatum').textContent = REGELS.peildatum;
}

initFormulier();
renderStatisch();
update();
