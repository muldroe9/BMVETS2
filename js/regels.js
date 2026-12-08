// Parameters van de bijmengverplichting groen gas (titel 9.9 Wet milieubeheer).
//
// Alle getallen staan hier op één plek, met hun bron, zodat ze bij vaststelling van
// het definitieve Besluit en de definitieve Regeling (of bij een wijziging) alleen
// hier hoeven te worden bijgewerkt. Later komt ETS2 als eigen module ernaast.

export const REGELS = {
  naam: 'Bijmengverplichting groen gas',
  status:
    'Wet bijmengverplichting groen gas (Kamerstuk 36 947): aangenomen door de Tweede Kamer op 6 oktober 2026 ' +
    'en door de Eerste Kamer op 8 december 2026. De wet treedt in werking op een bij koninklijk besluit te bepalen datum; ' +
    'beoogd is 1 januari 2027. Het Besluit en de Regeling bijmengverplichting groen gas zijn nog concepten ' +
    '(internetconsultatie juli–augustus 2026). Bedragen en data op deze site volgen die concepten en kunnen nog wijzigen.',
  peildatum: '8 december 2026',
  // Eén zin voor de statusbalk bovenaan elke pagina. Werk deze bij bij inwerkingtreding
  // en bij vaststelling van het Besluit en de Regeling.
  statusKort:
    'Stand 8 december 2026: de Eerste Kamer heeft de wet aangenomen. ' +
    'Besluit en Regeling zijn nog concept; bedragen en data kunnen wijzigen.',
  // Nog kortere versie voor smalle schermen.
  statusMini: 'Wet aangenomen; Besluit en Regeling nog concept.',

  // 1 groengaseenheid (GGE) = 1 kg CO2-equivalent-ketenemissiereductie (art. 9.9.3.1 Wm).
  kgPerGGE: 1,

  // Fossiele referentie: RED bijlage VI, deel B, punt 19 (biomassabrandstoffen voor warmte),
  // 80 g CO2eq/MJ op het moment van inwerkingtreding (toelichting concept-Regeling, § 2.3).
  fossieleReferentie: 80,

  // De NEa rekent met de onderste verbrandingswaarde (toelichting concept-Regeling, § 2.3).
  // Omrekenfactor voor m³ aardgasequivalent (onderwaarde), gebruikelijke Nederlandse conventie.
  mjPerM3: 31.65,
  mjPerMWh: 3600,
  // MWh onderwaarde per MWh bovenwaarde (31,65 / 35,17 MJ per m³). Marktprijzen (TTF) gelden per MWh bovenwaarde.
  onderPerBoven: 31.65 / 35.17,

  // Sparen: max. 10% van de afgeschreven jaarverplichting, en alleen als er dat jaar
  // géén buy-out is gebruikt (art. 11 concept-Besluit). Lenen kan niet.
  spaarlimiet: 0.1,

  // Buy-out: voor de volledige jaarverplichting mogelijk (art. 3 lid 1 concept-Regeling).
  maxBuyoutAandeel: 1.0,

  // Totale verplichting (art. 1 lid 1 concept-Besluit) en buy-out per ton CO2-eq
  // (art. 2 concept-Regeling; 450 euro in 2027, +2% per jaar).
  // ets2VolumeBcm is GEEN wettelijk getal: het is een aanname (zie hieronder).
  jaren: {
    2027: { doelMton: 0.63, indicatieBcm: 0.16, buyout: 450 },
    2028: { doelMton: 0.92, indicatieBcm: 0.23, buyout: 459 },
    2029: { doelMton: 1.33, indicatieBcm: 0.35, buyout: 468 },
    2030: { doelMton: 1.91, indicatieBcm: 0.53, buyout: 478 },
    2031: { doelMton: 2.85, indicatieBcm: 0.84, buyout: 487 },
    2032: { doelMton: 2.85, indicatieBcm: 0.84, buyout: 497 },
    2033: { doelMton: 2.85, indicatieBcm: 0.84, buyout: 507 },
    2034: { doelMton: 2.85, indicatieBcm: 0.84, buyout: 517 },
    2035: { doelMton: 2.85, indicatieBcm: 0.84, buyout: 527 },
  },

  // Aanname voor de totale gaslevering binnen ETS2 (noemer van het marktaandeel).
  // De NEa bepaalt die achteraf (GTS-levering minus ETS1-verbruik). Vooraf is er geen
  // officieel getal. De standaardwaarden zijn afgeleid uit de kabinetsschatting van de
  // maximale meerkosten (1,5 ct/m³ in 2027 en 9 ct/m³ in 2031, gebaseerd op de buy-out):
  //   2027: 0,63 Mt × €450/t / €0,015 per m³ ≈ 18,9 mrd m³
  //   2031: 2,85 Mt × €487/t / €0,09 per m³ ≈ 15,4 mrd m³
  // Daartussen lineair, daarna constant. Gebruikers kunnen dit altijd overschrijven.
  ets2VolumeAanname: { 2027: 18.9, 2031: 15.4 },

  // Minimale broeikasgasemissiereductie RED voor biomassabrandstoffen voor warmte
  // (art. 29 lid 10 RED): 70% (installaties in gebruik 2021–2025), 80% (vanaf 2026).
  // Ter indicatie; leidend is wat op het duurzaamheidsbewijs (PoS) staat.
  minReductie: [
    { vanaf: 2021, tot: 2025, reductie: 0.7 },
    { vanaf: 2026, tot: null, reductie: 0.8 },
  ],

  bronnen: [
    {
      titel: 'Concept-Besluit bijmengverplichting groen gas, met nota van toelichting (internetconsultatie, juli 2026)',
      url: 'https://www.internetconsultatie.nl/bijmengverplichtinggroengasamvb',
      gebruik: 'Totale verplichting per jaar, formule marktaandeel × doel, afronding, sparen (10%), buy-out sluit sparen uit, tijdlijn',
    },
    {
      titel: 'Concept-Regeling bijmengverplichting groen gas, met toelichting (internetconsultatie, juli–augustus 2026)',
      url: 'https://www.internetconsultatie.nl/bijmengverplichtinggroengasmr',
      gebruik: 'Buy-out per jaar (€450–€527/t), volledige afkoop toegestaan, onderste verbrandingswaarde, fossiele referentie 80 g CO2eq/MJ',
    },
    {
      titel: 'Advies Raad van State en nader rapport, met het wetsvoorstel en de memorie van toelichting zoals aangeboden (Staatscourant 2026, 19452)',
      url: 'https://zoek.officielebekendmakingen.nl/stcrt-2026-19452.html',
      gebruik: 'Definities (leverancier aan afnemers, levering aan ETS2-sectoren), 1 GGE = 1 kg, relatie met ETS2',
    },
    {
      titel: 'Nederlandse Emissieautoriteit: bijmengverplichting groen gas',
      url: 'https://www.emissieautoriteit.nl/regelgeving/bijmengverplichting-groen-gas',
      gebruik: 'Jaarcyclus, GGE-register, inboeken met GvO en PoS, geen SDE++-gas',
    },
    {
      titel: 'Eerste Kamer, 8 december 2026: Wet bijmengverplichting groen gas aangenomen',
      url: 'https://www.eerstekamer.nl/nieuws/20261208/wet_bijmengverplichting_groen_gas',
      gebruik: 'Parlementaire status',
    },
    {
      titel: 'Rijksoverheid, 9 oktober 2026: voorstel voor bijmengen groen gas stap dichterbij',
      url: 'https://www.rijksoverheid.nl/actueel/nieuws/2026/10/09/voorstel-voor-bijmengen-groen-gas-in-nederlandse-gasleveringen-stap-dichterbij',
      gebruik: 'Maximale meerkosten 1,5 ct/m³ (2027) tot 9 ct/m³ (2031)',
    },
  ],
};

export const JAREN = Object.keys(REGELS.jaren).map(Number);
