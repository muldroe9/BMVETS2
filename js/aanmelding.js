// Aanmeldformulier (aanbod van producenten, vraag van leveranciers) en privacyverklaring.
import { REGELS, JAREN } from './regels.js';
import { CONFIG, configCompleet } from './config.js';
import { berekenScenario, producentWaarde } from './calc.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const nf = (d) => new Intl.NumberFormat('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt = (x, d = 0) => (Number.isFinite(x) ? nf(d).format(x) : '–');
const euro = (x, d = 0) => (Number.isFinite(x) ? `€ ${fmt(x, d)}` : '–');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lees = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };

const form = $('#aform');

export function initAanmelding() {
  const jaren = JAREN.map((j) => `<option value="${j}">${j}</option>`).join('');
  $('#a-vanaf').innerHTML = jaren;
  $('#a-jaar').innerHTML = jaren;
  form.addEventListener('change', (e) => {
    if (e.target.name === 'type') toonType(e.target.value);
    samenvatting();
  });
  form.addEventListener('input', samenvatting);
  form.addEventListener('submit', verstuur);
  renderPrivacy();
}

/** Opent het formulier voor 'aanbod' of 'vraag' en vult het met de laatste berekening. */
export function openAanmelding(type) {
  $('#a-bedankt').hidden = true;
  form.hidden = false;
  $('.asamen').hidden = false;
  for (const r of form.elements.type) r.checked = r.value === type;
  vulVooraf(type);
  toonType(type);
}

function toonType(type) {
  for (const el of $$('[data-type]', form)) el.hidden = el.disabled = el.dataset.type !== type;
  const aanbod = type === 'aanbod';
  $('.akop').classList.toggle('groen', aanbod);
  $('#a-titel').textContent = aanbod ? 'Bied uw groen gas aan' : 'Vraag groen gas of GGE’s aan';
  $('#a-lead').textContent = aanbod
    ? 'Laat weten hoeveel groen gas u heeft. We brengen u in contact met leveranciers die het nodig hebben voor hun bijmengverplichting.'
    : 'Laat weten hoeveel u tekortkomt. We zoeken producenten en leveranciers die groen gas of GGE’s kunnen leveren.';
  const terug = $('#a-terug');
  terug.href = aanbod ? '#producent' : '#uitkomst';
  samenvatting();
}

function vulVooraf(type) {
  const zet = (naam, waarde) => {
    const el = form.elements[naam];
    if (el && !el.dataset.aangepast && waarde != null && waarde !== '') el.value = waarde;
  };
  if (type === 'aanbod') {
    const p = lees('bmv-producent-v1');
    if (p) {
      zet('volume', p.hoeveelheid);
      zet('eenheid', p.eenheid);
      zet('ketenemissie', p.ketenemissie);
      zet('beschikbaarVanaf', p.jaar);
    }
  } else {
    const l = lees('bmv-groengas-v1');
    if (l) {
      const r = berekenScenario(l);
      zet('tekortTon', Math.ceil(r.tekort / 1000));
      zet('verplichtingsjaar', r.jaar);
    }
  }
  for (const el of form.elements) el.addEventListener('input', () => { el.dataset.aangepast = '1'; }, { once: true });
}

function samenvatting() {
  const d = Object.fromEntries(new FormData(form).entries());
  let regels = [];
  if (d.type === 'aanbod') {
    const r = producentWaarde({
      jaar: d.beschikbaarVanaf || JAREN[0],
      hoeveelheid: d.volume,
      eenheid: d.eenheid,
      ketenemissie: d.ketenemissie,
      ggePrijsTon: lees('bmv-producent-v1')?.ggePrijsTon ?? '',
      kostenMWh: lees('bmv-producent-v1')?.kostenMWh ?? 0,
    });
    regels = [
      ['Volume', `${fmt(r.mwh)} MWh`],
      ['GGE’s per jaar', `${fmt(r.ggeTotaal / 1000)} t CO₂-eq`],
      ['Meerwaarde per MWh', euro(r.premie, 2)],
      ['Maximaal bij de buy-out', euro(r.premieMax, 2)],
      ['Opbrengst per jaar', euro(r.jaarwaarde)],
    ];
    if (d.subsidie === 'ja') regels.push(['Let op', 'gas met SDE++ telt niet mee']);
  } else {
    const t = Number(d.tekortTon) || 0;
    const j = Number(d.verplichtingsjaar) || JAREN[0];
    const b = REGELS.jaren[j].buyout;
    regels = [
      ['Tekort', `${fmt(t)} t CO₂-eq`],
      ['Buy-out', `€ ${b}/t`],
      ['Buy-out voor dit tekort', euro(t * b)],
    ];
    if (d.maxPrijsTon) regels.push(['Besparing bij uw maximumprijs', euro(t * (b - Number(d.maxPrijsTon)))]);
  }
  $('#a-samenvatting').innerHTML = regels.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('');
  $('#a-berekening').value = regels.map(([a, b]) => `${a}: ${b}`).join(' | ');
}

async function verstuur(e) {
  e.preventDefault();
  const fout = $('#a-fout');
  fout.hidden = true;
  if (!form.checkValidity()) {
    const eerste = $$(':invalid', form).find((el) => el.name);
    fout.textContent = eerste?.name === 'toestemming' ? 'Geef toestemming voor het verwerken van uw gegevens.' : 'Vul uw bedrijfsnaam, naam en een geldig e-mailadres in.';
    fout.hidden = false;
    eerste?.focus();
    return;
  }
  const knop = $('#a-verstuur');
  knop.disabled = true;
  knop.textContent = 'Bezig met versturen…';
  try {
    const data = new URLSearchParams(new FormData(form));
    const res = await fetch(CONFIG.formulier.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: data.toString(),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    bedankt(form.elements.email.value);
  } catch {
    fout.textContent = CONFIG.bedrijf.email
      ? `Versturen is niet gelukt. Probeer het later opnieuw, of mail naar ${CONFIG.bedrijf.email}.`
      : 'Versturen is niet gelukt. Dit formulier werkt alleen op de gepubliceerde site.';
    fout.hidden = false;
  } finally {
    knop.disabled = false;
    knop.textContent = 'Versturen';
  }
}

function bedankt(email) {
  form.hidden = true;
  $('.asamen').hidden = true;
  const b = $('#a-bedankt');
  b.hidden = false;
  $('#a-bedankt-tekst').textContent = `We nemen contact met u op via ${email}.` + (CONFIG.bedrijf.naam ? ` Met vriendelijke groet, ${CONFIG.bedrijf.naam}.` : '');
  b.focus();
  form.reset();
}

function renderPrivacy() {
  const c = CONFIG.bedrijf;
  const v = (x, leeg) => (x ? esc(x) : `<span class="leeg">${leeg}</span>`);
  $('#pv-melding').hidden = configCompleet();
  $('#pv-tekst').innerHTML = `
    <p>Deze verklaring gaat over de gegevens die u via deze website achterlaat.</p>
    <h3>Wie is verantwoordelijk</h3>
    <p>${v(c.naam, 'bedrijfsnaam')}, ${v(c.adres, 'adres')}, KvK ${v(c.kvk, 'nummer')}. Vragen over privacy: ${v(c.email, 'e-mailadres')}.</p>
    <h3>Welke gegevens en waarom</h3>
    <p>Als u het aanmeldformulier invult, verwerken we uw bedrijfsnaam, naam, e-mailadres, telefoonnummer, uw toelichting en de gegevens over uw groen gas of uw vraag. We gebruiken die alleen om contact met u op te nemen en u in contact te brengen met een passende partij. Dat doen we op basis van uw toestemming, die u met het vinkje geeft en altijd kunt intrekken.</p>
    <p>We delen uw gegevens pas met een andere partij als u daarmee instemt, nadat we een mogelijke match met u hebben besproken.</p>
    <h3>Rekentools</h3>
    <p>Wat u in de rekentools invult, blijft in uw eigen browser (localStorage) en wordt niet naar ons verstuurd. We gebruiken geen trackingcookies en geen analysediensten.</p>
    <h3>Hosting en opslag</h3>
    <p>De website en het formulier draaien bij Netlify. Netlify verwerkt de formuliergegevens in onze opdracht en kan ze buiten de Europese Economische Ruimte opslaan, met de waarborgen die de AVG daarvoor vraagt.</p>
    <h3>Hoe lang</h3>
    <p>We bewaren aanmeldingen tot ${CONFIG.bewaartermijnMaanden} maanden na het laatste contact, tenzij u eerder om verwijdering vraagt.</p>
    <h3>Uw rechten</h3>
    <p>U kunt uw gegevens inzien, laten corrigeren of laten verwijderen, en uw toestemming intrekken. Mail daarvoor naar ${v(c.email, 'e-mailadres')}. Bent u niet tevreden over hoe we met uw gegevens omgaan, dan kunt u een klacht indienen bij de Autoriteit Persoonsgegevens.</p>`;
}
