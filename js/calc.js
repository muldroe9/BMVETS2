// Rekenkern voor de bijmengverplichting groen gas. Pure functies, zonder DOM,
// zodat ze in de browser en in tests (node --test) hetzelfde werken.

import { REGELS, JAREN } from './regels.js';

export function jaarParams(jaar) {
  const p = REGELS.jaren[jaar];
  if (!p) throw new Error(`Geen parameters voor verplichtingsjaar ${jaar}`);
  return p;
}

/** Buy-out in euro per ton CO2-eq (= per 1000 GGE). */
export const buyoutPerTon = (jaar) => jaarParams(jaar).buyout;

/** Totale verplichting van alle leveranciers samen, in kg (= GGE). */
export const doelKg = (jaar) => Math.round(jaarParams(jaar).doelMton * 1e9);

/** Aangenomen totale gaslevering binnen ETS2, in miljard m³ (lineair 2027→2031, daarna constant). */
export function ets2VolumeBcm(jaar) {
  const a = REGELS.ets2VolumeAanname;
  if (jaar <= 2027) return a[2027];
  if (jaar >= 2031) return a[2031];
  return a[2027] + ((a[2031] - a[2027]) * (jaar - 2027)) / 4;
}

// ---- Eenheden -------------------------------------------------------------

export const m3NaarMWh = (m3) => (m3 * REGELS.mjPerM3) / REGELS.mjPerMWh;
export const mwhNaarM3 = (mwh) => (mwh * REGELS.mjPerMWh) / REGELS.mjPerM3;

/** Hoeveelheid (m³ of MWh) omzetten naar m³ aardgasequivalent. */
export function naarM3(hoeveelheid, eenheid) {
  if (eenheid === 'MWh') return mwhNaarM3(hoeveelheid);
  if (eenheid === 'GWh') return mwhNaarM3(hoeveelheid * 1000);
  return hoeveelheid; // m³
}

// ---- Groengaseenheden -----------------------------------------------------

/** Ketenemissiereductie in g CO2-eq per MJ, bij ketenemissie E (g CO2-eq/MJ, kan negatief zijn). */
export const reductiePerMJ = (E) => REGELS.fossieleReferentie - E;

/** GGE (kg CO2-eq) per MWh groen gas (onderwaarde). */
export const ggePerMWh = (E) => Math.max(0, (reductiePerMJ(E) * REGELS.mjPerMWh) / 1000);

/** GGE (kg CO2-eq) per m³ aardgasequivalent groen gas. */
export const ggePerM3 = (E) => Math.max(0, (reductiePerMJ(E) * REGELS.mjPerM3) / 1000);

/** Aantal GGE voor een partij groen gas. */
export function ggeVoorPartij({ hoeveelheid, eenheid, ketenemissie }) {
  const mwh = eenheid === 'MWh' ? hoeveelheid : eenheid === 'GWh' ? hoeveelheid * 1000 : m3NaarMWh(hoeveelheid);
  return Math.floor(mwh * ggePerMWh(ketenemissie));
}

/** Haalt groen gas met deze ketenemissie de minimale RED-reductie (indicatief)? */
export function redDrempel(E) {
  const besparing = reductiePerMJ(E) / REGELS.fossieleReferentie;
  return {
    besparing,
    voldoet70: besparing >= 0.7,
    voldoet80: besparing >= 0.8,
  };
}

// ---- Break-even -----------------------------------------------------------

/**
 * Maximale meerprijs van groen gas boven grijs gas (euro per MWh) waarbij
 * inkopen nog goedkoper is dan de buy-out.
 */
export const breakEvenPremieMWh = (jaar, E) => (buyoutPerTon(jaar) / 1000) * ggePerMWh(E);

/** Idem in euro per m³ aardgasequivalent. */
export const breakEvenPremieM3 = (jaar, E) => (buyoutPerTon(jaar) / 1000) * ggePerM3(E);

/** Kosten per ton CO2-eq van een groengas-aanbod met meerprijs P (€/MWh) en ketenemissie E. */
export function prijsPerTonVanPremie(premieMWh, E) {
  const g = ggePerMWh(E);
  return g > 0 ? (premieMWh / g) * 1000 : Infinity;
}

// ---- Volledig scenario ----------------------------------------------------

/**
 * @param {object} inv
 * @param {number} inv.jaar                     verplichtingsjaar (2027–2035)
 * @param {'levering'|'aandeel'} inv.modus      hoe het marktaandeel bepaald wordt
 * @param {number} [inv.eigenLevering]          eigen levering aan ETS2-afnemers
 * @param {string} [inv.eenheid]                'm3' | 'MWh' | 'GWh' (voor eigenLevering)
 * @param {number} [inv.totaalEts2Bcm]          totale ETS2-levering in mrd m³ (default: aanname)
 * @param {number} [inv.marktaandeelPct]        marktaandeel in % (modus 'aandeel')
 * @param {number} [inv.gespaard]               gespaarde GGE uit vorig jaar
 * @param {number} [inv.gekochteGGE]            al overgenomen GGE van andere leveranciers
 * @param {Array}  [inv.partijen]               ingekocht groen gas: {hoeveelheid, eenheid, ketenemissie}
 * @param {'gge'|'groengas'} [inv.aanbodType]   type marktaanbod om te vergelijken
 * @param {number} [inv.aanbodPrijsTon]         GGE-prijs in €/ton CO2-eq
 * @param {number} [inv.aanbodPremieMWh]        meerprijs groen gas in €/MWh
 * @param {number} [inv.aanbodKetenemissie]     ketenemissie van het aanbod (g CO2-eq/MJ)
 */
export function berekenScenario(inv) {
  const jaar = Number(inv.jaar);
  const p = jaarParams(jaar);
  const buyout = p.buyout;

  const totaalBcm = positief(inv.totaalEts2Bcm) || ets2VolumeBcm(jaar);
  const totaalM3 = totaalBcm * 1e9;

  let aandeel;
  let eigenM3 = null;
  if (inv.modus === 'aandeel') {
    aandeel = clamp(num(inv.marktaandeelPct) / 100, 0, 1);
    eigenM3 = aandeel * totaalM3;
  } else {
    eigenM3 = naarM3(num(inv.eigenLevering), inv.eenheid || 'm3');
    aandeel = totaalM3 > 0 ? clamp(eigenM3 / totaalM3, 0, 1) : 0;
  }

  // Art. 1 lid 2–3 concept-Besluit: marktaandeel × doel, naar boven afgerond op hele GGE.
  const verplichting = Math.ceil(aandeel * doelKg(jaar) - 1e-9);

  const partijen = (inv.partijen || [])
    .filter((x) => num(x.hoeveelheid) > 0)
    .map((x) => ({ ...x, gge: ggeVoorPartij({ ...x, hoeveelheid: num(x.hoeveelheid), ketenemissie: num(x.ketenemissie) }) }));
  const ggeGroenGas = partijen.reduce((s, x) => s + x.gge, 0);
  const gespaard = Math.max(0, Math.floor(num(inv.gespaard)));
  const gekocht = Math.max(0, Math.floor(num(inv.gekochteGGE)));
  const beschikbaar = ggeGroenGas + gespaard + gekocht;

  const tekort = Math.max(0, verplichting - beschikbaar);
  const overschot = Math.max(0, beschikbaar - verplichting);
  const spaarruimte = Math.floor(REGELS.spaarlimiet * verplichting);
  const teSparen = Math.min(overschot, spaarruimte);
  const vervalt = overschot - teSparen;

  const buyoutKostenTekort = (tekort * buyout) / 1000;
  const buyoutKostenVolledig = (verplichting * buyout) / 1000;

  // Vergelijking met marktaanbod.
  let aanbod = null;
  if (inv.aanbodType === 'groengas' && inv.aanbodPremieMWh !== '' && inv.aanbodPremieMWh != null) {
    const E = num(inv.aanbodKetenemissie);
    const prijsTon = prijsPerTonVanPremie(num(inv.aanbodPremieMWh), E);
    aanbod = vergelijk(prijsTon, buyout, tekort);
    aanbod.ketenemissie = E;
    aanbod.premieMWh = num(inv.aanbodPremieMWh);
    aanbod.breakEvenPremieMWh = breakEvenPremieMWh(jaar, E);
    aanbod.benodigdMWh = ggePerMWh(E) > 0 ? tekort / ggePerMWh(E) : Infinity;
  } else if (inv.aanbodType === 'gge' && inv.aanbodPrijsTon !== '' && inv.aanbodPrijsTon != null) {
    aanbod = vergelijk(num(inv.aanbodPrijsTon), buyout, tekort);
  }

  return {
    jaar,
    buyout,
    doelKg: doelKg(jaar),
    totaalBcm,
    aandeel,
    eigenM3,
    verplichting, // GGE = kg CO2-eq
    ggeGroenGas,
    partijen,
    gespaard,
    gekocht,
    beschikbaar,
    tekort,
    overschot,
    spaarruimte,
    teSparen,
    vervalt,
    buyoutKostenTekort,
    buyoutKostenVolledig,
    maxKostenPerM3: eigenM3 > 0 ? buyoutKostenVolledig / eigenM3 : null,
    breakEvenPerGGE: buyout / 1000,
    aanbod,
  };
}

function vergelijk(prijsTon, buyout, tekort) {
  const goedkoper = prijsTon < buyout;
  return {
    prijsTon,
    goedkoper,
    kostenAanbod: Number.isFinite(prijsTon) ? (tekort * prijsTon) / 1000 : Infinity,
    kostenBuyout: (tekort * buyout) / 1000,
    besparing: Number.isFinite(prijsTon) ? (tekort * (buyout - prijsTon)) / 1000 : -Infinity,
  };
}

/** Meerjarenbeeld bij een constant marktaandeel. */
export function meerjaren(aandeel) {
  return JAREN.map((jaar) => {
    const verplichting = Math.ceil(aandeel * doelKg(jaar) - 1e-9);
    const buyout = buyoutPerTon(jaar);
    return {
      jaar,
      verplichting,
      buyout,
      maxKosten: (verplichting * buyout) / 1000,
      breakEven10: breakEvenPremieMWh(jaar, 10),
    };
  });
}

// ---- Hulpjes ----------------------------------------------------------------

function num(x) {
  if (typeof x === 'string') {
    x = x.replace(/\s/g, '');
    // Nederlandse notatie (1.234,5) alleen als er een komma in staat.
    if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.');
  }
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}
function positief(x) {
  const n = num(x);
  return n > 0 ? n : 0;
}
function clamp(x, lo, hi) {
  return Math.min(hi, Math.max(lo, x));
}

export { num as parseGetal };

// ---- Producenten: wat is mijn groen gas waard? -------------------------------------

/**
 * Waarde van groen gas onder de bijmengverplichting, gezien vanuit de producent.
 * De producent verkoopt gas met GvO en duurzaamheidsbewijs aan een leverancier; die boekt het in
 * en krijgt de GGE's. Wat de leverancier daarvoor wil betalen, is begrensd door de buy-out.
 *
 * @param {object} inv
 * @param {number} inv.jaar            verplichtingsjaar (bepaalt de buy-out)
 * @param {number} inv.hoeveelheid     productie per jaar
 * @param {string} inv.eenheid         'm3' | 'MWh' | 'GWh'
 * @param {number} inv.ketenemissie    g CO2-eq/MJ volgens het duurzaamheidsbewijs
 * @param {number} [inv.ggePrijsTon]   verwachte marktprijs van GGE's in €/ton (default: buy-out)
 * @param {number} [inv.grijsMWh]      prijs grijs gas in €/MWh (voor de totaalprijs)
 * @param {number} [inv.kostenMWh]     kosten certificering, handel en administratie in €/MWh
 * @param {number} [inv.sdeMWh]        SDE++-subsidie in €/MWh om mee te vergelijken (0 = geen)
 */
export function producentWaarde(inv) {
  const jaar = Number(inv.jaar);
  const buyout = buyoutPerTon(jaar);
  const E = num(inv.ketenemissie);
  const mwh = inv.eenheid === 'MWh' ? num(inv.hoeveelheid) : inv.eenheid === 'GWh' ? num(inv.hoeveelheid) * 1000 : m3NaarMWh(num(inv.hoeveelheid));
  const prijs = inv.ggePrijsTon === '' || inv.ggePrijsTon == null ? buyout : Math.min(num(inv.ggePrijsTon), buyout);
  const kosten = Math.max(0, num(inv.kostenMWh));
  const grijs = num(inv.grijsMWh);
  const sde = Math.max(0, num(inv.sdeMWh));

  const gpm = ggePerMWh(E);
  const premieMax = (buyout / 1000) * gpm; // €/MWh boven grijs gas, bij de buy-out
  const premie = (prijs / 1000) * gpm; // €/MWh bij de verwachte GGE-prijs
  const netto = premie - kosten;
  const besparing = reductiePerMJ(E) / REGELS.fossieleReferentie;

  // Ketenemissie waarboven SDE++ meer oplevert dan bijmengen (bij de verwachte prijs).
  const sdeGrensE = sde > 0 && prijs > 0 ? REGELS.fossieleReferentie - ((sde + kosten) * 1000) / (3.6 * prijs) : null;

  return {
    jaar,
    buyout,
    prijs,
    E,
    mwh,
    m3: mwhNaarM3(mwh),
    ggePerMWh: gpm,
    ggePerM3: ggePerM3(E),
    ggeTotaal: Math.floor(mwh * gpm),
    premieMax,
    premie,
    netto,
    premieM3: (premie * REGELS.mjPerM3) / REGELS.mjPerMWh,
    totaalprijsMWh: grijs + premie,
    jaarwaardeMax: premieMax * mwh,
    jaarwaarde: netto * mwh,
    // Elke g CO2-eq/MJ lager levert 3,6 GGE per MWh extra op.
    waardePerGramMWh: (3.6 * prijs) / 1000,
    waardePerGramJaar: ((3.6 * prijs) / 1000) * mwh,
    aandeelLandelijk: doelKg(jaar) > 0 ? Math.floor(mwh * gpm) / doelKg(jaar) : 0,
    besparing,
    voldoet70: besparing >= 0.7,
    voldoet80: besparing >= 0.8,
    sde,
    sdeGrensE,
    bijmengenBeter: sde > 0 ? netto > sde : null,
    verschilMetSdeMWh: sde > 0 ? netto - sde : null,
    verschilMetSdeJaar: sde > 0 ? (netto - sde) * mwh : null,
  };
}

/** Waarde per jaar tot 2035 bij gelijke productie en een GGE-prijs als vast deel van de buy-out. */
export function producentMeerjaren(inv, prijsAlsDeelVanBuyout) {
  return JAREN.map((jaar) => {
    const buyout = buyoutPerTon(jaar);
    const r = producentWaarde({ ...inv, jaar, ggePrijsTon: buyout * prijsAlsDeelVanBuyout });
    return { jaar, buyout, premie: r.premie, netto: r.netto, jaarwaarde: r.jaarwaarde, jaarwaardeMax: r.jaarwaardeMax };
  });
}
