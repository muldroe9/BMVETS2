// Aanmeldformulier (aanbod van producenten, vraag van leveranciers) en privacyverklaring.
import { REGELS, JAREN } from './regels.js';
import { CONFIG, configCompleet } from './config.js';
import { berekenScenario, producentWaarde } from './calc.js';
import { $, $$, fmt, euro, ton, esc } from './ui.js';

const lees = (k) => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };
const form = $('#aform');
const VERPLICHT = ['bedrijf', 'naam', 'email', 'toestemming'];
let type = 'aanbod';

export function initAanmelding() {
  const jaren = JAREN.map((j) => `<option value="${j}">${j}</option>`).join('');
  $('#a-vanaf').innerHTML = jaren;
  $('#a-jaar').innerHTML = jaren;
  form.addEventListener('input', (e) => {
    if (e.target.name) e.target.dataset.aangepast = '1';
    if (e.target.getAttribute('aria-invalid') === 'true') controleer(e.target);
    samenvatting();
  });
  form.addEventListener('change', samenvatting);
  for (const naam of VERPLICHT) form.elements[naam].addEventListener('blur', (e) => { if (e.target.value) controleer(e.target); });
  form.addEventListener('submit', verstuur);
  renderVerloop();
  renderPrivacy();
}

/** Opent het formulier voor 'aanbod' of 'vraag' en vult het met de laatste berekening. */
export function openAanmelding(nieuwType) {
  type = nieuwType;
  $('#a-bedankt').hidden = true;
  form.hidden = false;
  $('.asamen').hidden = false;
  $('#a-type').value = type;
  for (const el of $$('[data-type]', form)) el.hidden = el.disabled = el.dataset.type !== type;
  const aanbod = type === 'aanbod';
  $('#a-titel').textContent = aanbod ? 'Groen gas aanbieden' : 'Groen gas of GGE’s zoeken';
  $('#a-lead').textContent = aanbod
    ? 'Meld uw volume en ketenemissie. Wij leggen contact met leveranciers die groen gas nodig hebben voor hun jaarverplichting.'
    : 'Meld uw tekort en het verplichtingsjaar. Wij zoeken aanbod bij producenten en bij leveranciers met een overschot.';
  $('#a-wissel').innerHTML = aanbod
    ? 'Zoekt u juist groen gas? <a href="#aanvragen">Meld uw vraag aan</a>.'
    : 'Heeft u juist groen gas te koop? <a href="#aanbieden">Meld uw volume aan</a>.';
  $('#a-verstuur').textContent = aanbod ? 'Aanbod versturen' : 'Vraag versturen';
  const terug = aanbod ? '#producenten' : '#leveranciers';
  $('#a-terug').href = terug;
  $('#a-bedankt-terug').href = terug;
  vulVooraf();
  samenvatting();
}

function vulVooraf() {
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
}

function samenvatting() {
  const d = Object.fromEntries(new FormData(form).entries());
  let regels = [];
  if (type === 'aanbod') {
    const p = lees('bmv-producent-v1');
    const r = producentWaarde({
      jaar: d.beschikbaarVanaf || JAREN[0],
      hoeveelheid: d.volume,
      eenheid: d.eenheid,
      ketenemissie: d.ketenemissie,
      ggePrijsTon: p?.ggePrijsTon ?? '',
      kostenMWh: p?.kostenMWh ?? 0,
    });
    regels = [
      ['Volume', `${fmt(r.mwh)} MWh`],
      ['GGE’s per jaar', `${ton(r.ggeTotaal)} CO₂-eq`],
      ['Meerwaarde per MWh', euro(r.premie, 2)],
      ['Maximum bij de buy-out', euro(r.premieMax, 2)],
      ['Meerwaarde per jaar', euro(r.jaarwaarde)],
    ];
    if (d.subsidie === 'ja') regels.push(['Let op', 'gas met exploitatiesubsidie telt niet mee']);
  } else {
    const t = Number(d.tekortTon) || 0;
    const j = Number(d.verplichtingsjaar) || JAREN[0];
    const b = REGELS.jaren[j].buyout;
    regels = [
      ['Tekort', `${fmt(t)} t CO₂-eq`],
      ['Buy-out per t', euro(b)],
      ['Buy-out voor dit tekort', euro(t * b)],
    ];
    if (d.maxPrijsTon) regels.push(['Besparing bij uw richtprijs', euro(t * (b - Number(d.maxPrijsTon)))]);
  }
  $('#a-samenvatting').innerHTML = regels.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('');
  $('#a-berekening').value = regels.map(([a, b]) => `${a}: ${b}`).join(' | ');
}

/** Toont of verbergt de foutmelding van één verplicht veld. */
function controleer(el) {
  const ok = el.type === 'checkbox' ? el.checked : el.checkValidity() && el.value.trim() !== '';
  el.setAttribute('aria-invalid', ok ? 'false' : 'true');
  const fout = $(`#${el.id}-fout`);
  if (fout) fout.hidden = ok;
  return ok;
}

async function verstuur(e) {
  e.preventDefault();
  const fout = $('#a-fout');
  fout.hidden = true;
  const ongeldig = VERPLICHT.map((n) => form.elements[n]).filter((el) => !controleer(el));
  if (ongeldig.length) {
    fout.textContent = ongeldig.length === 1 ? 'Eén veld is nog niet goed ingevuld.' : `${ongeldig.length} velden zijn nog niet goed ingevuld.`;
    fout.hidden = false;
    ongeldig[0].focus();
    return;
  }
  const knop = $('#a-verstuur');
  const tekst = knop.textContent;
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
      ? `Versturen is niet gelukt. Probeer het opnieuw, of mail uw gegevens naar ${CONFIG.bedrijf.email}.`
      : 'Versturen is niet gelukt. Controleer uw verbinding en probeer het opnieuw.';
    fout.hidden = false;
  } finally {
    knop.disabled = false;
    knop.textContent = tekst;
  }
}

function bedankt(email) {
  form.hidden = true;
  $('.asamen').hidden = true;
  $('#a-bedankt').hidden = false;
  const termijn = CONFIG.reactietermijn ? ` binnen ${CONFIG.reactietermijn}` : '';
  $('#a-bedankt-tekst').textContent = `Wij nemen${termijn} contact met u op via ${email}. Uw gegevens delen wij pas met een andere partij als u daarmee instemt.`;
  $('#a-bedankt-kop').focus();
  form.reset();
  for (const el of form.elements) delete el.dataset.aangepast;
}

function renderVerloop() {
  const termijn = CONFIG.reactietermijn ? `binnen ${CONFIG.reactietermijn}` : 'zo snel mogelijk';
  const stappen = [
    ['Reactie', `Wij nemen ${termijn} contact met u op om uw aanmelding door te nemen.`],
    ['Voorstel', 'Wij zoeken een partij die past bij volume, ketenemissie en jaar, en stellen die eerst aan u voor.'],
    ['Kennismaking', 'Alleen als beide partijen akkoord zijn, brengen wij u in contact. Prijs en voorwaarden spreekt u samen af.'],
  ];
  for (const ol of $$('.verloop')) ol.innerHTML = stappen.map(([b, t]) => `<li><span><b>${b}</b>${t}</span></li>`).join('');
}

function renderPrivacy() {
  const c = CONFIG.bedrijf;
  const v = (x, leeg) => (x ? esc(x) : `<span class="leeg">[${leeg}]</span>`);
  $('#pv-melding').hidden = configCompleet();
  $('#pv-tekst').innerHTML = `
    <p>Deze verklaring gaat over de gegevens die u via deze website achterlaat.</p>
    <h2>Wie is verantwoordelijk</h2>
    <p>${v(c.naam, 'bedrijfsnaam')}, ${v(c.adres, 'adres')}, KvK ${v(c.kvk, 'nummer')}. Vragen over privacy: ${v(c.email, 'e-mailadres')}.</p>
    <h2>Welke gegevens en waarom</h2>
    <p>Als u het aanmeldformulier invult, verwerken wij uw bedrijfsnaam, naam, e-mailadres, telefoonnummer, uw toelichting en de gegevens over uw groen gas of uw vraag. Wij gebruiken die alleen om contact met u op te nemen en u in contact te brengen met een passende partij. Dat doen wij op basis van uw toestemming, die u met het vinkje geeft en altijd kunt intrekken.</p>
    <p>Wij delen uw gegevens pas met een andere partij als u daarmee instemt, nadat wij een mogelijke match met u hebben besproken.</p>
    <h2>Rekentools</h2>
    <p>Wat u in de rekentools invult, blijft in uw eigen browser (localStorage) en wordt niet naar ons verstuurd. Als u een link naar een berekening kopieert, staat uw invoer in die link; deel die alleen met wie u vertrouwt. Wij gebruiken geen cookies, geen trackers en geen analysediensten. De lettertypen staan op onze eigen server.</p>
    <h2>Hosting en opslag</h2>
    <p>De website en het formulier draaien bij Netlify. Netlify verwerkt de formuliergegevens in onze opdracht en kan ze buiten de Europese Economische Ruimte opslaan, met de waarborgen die de AVG daarvoor vraagt.</p>
    <h2>Hoe lang</h2>
    <p>Wij bewaren aanmeldingen tot ${CONFIG.bewaartermijnMaanden} maanden na het laatste contact, tenzij u eerder om verwijdering vraagt.</p>
    <h2>Uw rechten</h2>
    <p>U kunt uw gegevens inzien, laten corrigeren of laten verwijderen, en uw toestemming intrekken. Mail daarvoor naar ${v(c.email, 'e-mailadres')}. Bent u niet tevreden over hoe wij met uw gegevens omgaan, dan kunt u een klacht indienen bij de Autoriteit Persoonsgegevens.</p>`;
}
