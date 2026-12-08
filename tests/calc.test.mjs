import test from 'node:test';
import assert from 'node:assert/strict';
import {
  berekenScenario,
  breakEvenPremieMWh,
  buyoutPerTon,
  doelKg,
  ets2VolumeBcm,
  ggePerMWh,
  ggePerM3,
  ggeVoorPartij,
  meerjaren,
  parseGetal,
  prijsPerTonVanPremie,
} from '../js/calc.js';

const dichtbij = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('doelen en buy-out volgen concept-Besluit en concept-Regeling', () => {
  assert.equal(doelKg(2027), 630_000_000);
  assert.equal(doelKg(2031), 2_850_000_000);
  assert.equal(buyoutPerTon(2027), 450);
  assert.equal(buyoutPerTon(2035), 527);
});

test('buy-out-tabel is 450 × 1,02^n, afgerond op hele euro', () => {
  for (let j = 2027; j <= 2035; j++) {
    assert.equal(buyoutPerTon(j), Math.round(450 * 1.02 ** (j - 2027)));
  }
});

test('GGE per MWh en per m³ uit fossiele referentie 80 g/MJ', () => {
  dichtbij(ggePerMWh(10), 252); // (80−10) g/MJ × 3600 MJ = 252 kg
  dichtbij(ggePerMWh(-20), 360);
  dichtbij(ggePerM3(10), 2.2155);
  assert.equal(ggePerMWh(90), 0); // geen negatieve GGE
});

test('break-even meerprijs groen gas', () => {
  dichtbij(breakEvenPremieMWh(2027, 10), 113.4); // 0,45 €/kg × 252 kg
  dichtbij(prijsPerTonVanPremie(113.4, 10), 450);
});

test('ETS2-volume-aanname interpoleert lineair', () => {
  assert.equal(ets2VolumeBcm(2027), 18.9);
  assert.equal(ets2VolumeBcm(2031), 15.4);
  dichtbij(ets2VolumeBcm(2029), 17.15);
  assert.equal(ets2VolumeBcm(2035), 15.4);
});

test('scenario: verplichting = marktaandeel × doel, naar boven afgerond', () => {
  const r = berekenScenario({ jaar: 2027, modus: 'aandeel', marktaandeelPct: 1, totaalEts2Bcm: 18.9 });
  assert.equal(r.verplichting, 6_300_000); // 1% van 630 kt = 6.300 t
  dichtbij(r.buyoutKostenVolledig, 2_835_000);
  // max. meerkosten per m³ = 1,5 ct (consistent met kabinetsschatting)
  dichtbij(r.maxKostenPerM3, 0.015, 1e-4);

  const r2 = berekenScenario({ jaar: 2027, modus: 'levering', eigenLevering: 1, eenheid: 'm3', totaalEts2Bcm: 18.9 });
  assert.equal(r2.verplichting, 1); // afronding naar boven
});

test('scenario: tekort, buy-out en vergelijking met aanbod', () => {
  const r = berekenScenario({
    jaar: 2027,
    modus: 'levering',
    eigenLevering: 189_000_000, // 1% van 18,9 mrd m³
    eenheid: 'm3',
    totaalEts2Bcm: 18.9,
    gespaard: 0,
    partijen: [{ hoeveelheid: 10_000, eenheid: 'MWh', ketenemissie: 10 }], // 2.520.000 GGE
    aanbodType: 'groengas',
    aanbodPremieMWh: 90,
    aanbodKetenemissie: 10,
  });
  assert.equal(r.verplichting, 6_300_000);
  assert.equal(r.ggeGroenGas, 2_520_000);
  assert.equal(r.tekort, 3_780_000);
  dichtbij(r.buyoutKostenTekort, 1_701_000);
  assert.equal(r.aanbod.goedkoper, true);
  dichtbij(r.aanbod.prijsTon, (90 / 252) * 1000);
  dichtbij(r.aanbod.benodigdMWh, 15_000);
});

test('scenario: overschot boven 10% vervalt', () => {
  const r = berekenScenario({ jaar: 2027, modus: 'aandeel', marktaandeelPct: 1, totaalEts2Bcm: 18.9, gekochteGGE: 7_000_000 });
  assert.equal(r.tekort, 0);
  assert.equal(r.overschot, 700_000);
  assert.equal(r.teSparen, 630_000);
  assert.equal(r.vervalt, 70_000);
});

test('GGE per partij in m³', () => {
  assert.equal(ggeVoorPartij({ hoeveelheid: 1000, eenheid: 'm3', ketenemissie: 10 }), 2215);
});

test('meerjaren bij constant aandeel', () => {
  const m = meerjaren(0.01);
  assert.equal(m.length, 9);
  assert.equal(m[0].verplichting, 6_300_000);
  assert.equal(m[4].verplichting, 28_500_000);
});

test('getallen parsen', () => {
  assert.equal(parseGetal('12.5'), 12.5);
  assert.equal(parseGetal('1.234,5'), 1234.5);
  assert.equal(parseGetal(''), 0);
});

import { producentWaarde, producentMeerjaren } from '../js/calc.js';

test('producent: waarde bij buy-out en marktprijs', () => {
  const r = producentWaarde({ jaar: 2027, hoeveelheid: 10_000, eenheid: 'MWh', ketenemissie: 10, ggePrijsTon: 380 });
  assert.equal(r.ggeTotaal, 2_520_000);
  dichtbij(r.premieMax, 113.4);
  dichtbij(r.premie, 95.76); // 0,38 × 252
  dichtbij(r.jaarwaarde, 957_600);
  dichtbij(r.waardePerGramMWh, 1.368); // 3,6 × 0,38
  assert.equal(r.voldoet70, true);
});

test('producent: GGE-prijs wordt begrensd door de buy-out', () => {
  const r = producentWaarde({ jaar: 2027, hoeveelheid: 1, eenheid: 'MWh', ketenemissie: 0, ggePrijsTon: 900 });
  assert.equal(r.prijs, 450);
});

test('producent: vergelijking met SDE++ en grens-ketenemissie', () => {
  const r = producentWaarde({ jaar: 2027, hoeveelheid: 1000, eenheid: 'MWh', ketenemissie: 10, ggePrijsTon: 450, sdeMWh: 60, kostenMWh: 3 });
  dichtbij(r.netto, 110.4);
  assert.equal(r.bijmengenBeter, true);
  dichtbij(r.verschilMetSdeMWh, 50.4);
  // grens: 80 − (60+3)×1000/(3,6×450) = 41,11 g/MJ
  dichtbij(r.sdeGrensE, 80 - 63000 / 1620);
  const g = producentWaarde({ jaar: 2027, hoeveelheid: 1000, eenheid: 'MWh', ketenemissie: r.sdeGrensE, ggePrijsTon: 450, sdeMWh: 60, kostenMWh: 3 });
  dichtbij(g.verschilMetSdeMWh, 0, 1e-9);
});

test('producent: meerjaren volgt de buy-out', () => {
  const m = producentMeerjaren({ hoeveelheid: 1000, eenheid: 'MWh', ketenemissie: 10 }, 1);
  assert.equal(m.length, 9);
  dichtbij(m[8].premie, 0.527 * 252);
});
