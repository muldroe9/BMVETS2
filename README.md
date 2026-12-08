# Rekentool bijmengverplichting groen gas (later ook ETS2)

Een statische website waarmee gasleveranciers berekenen:

1. **hoeveel ton CO₂-equivalent** ze moeten vergroenen onder de bijmengverplichting groen gas
   (titel 9.9 Wet milieubeheer), op basis van hun marktaandeel in de gaslevering aan ETS2-sectoren;
2. **vanaf welke prijs** groen gas of groengaseenheden (GGE's) inkopen goedkoper is dan de buy-out.

## Rekenregels

Bron: concept-Besluit en concept-Regeling bijmengverplichting groen gas (internetconsultatie juli–augustus 2026),
en het wetsvoorstel 36 947. Alle parameters staan in [`js/regels.js`](js/regels.js), met hun bron.

| Regel | Waarde |
|---|---|
| Eenheid | 1 GGE = 1 kg CO₂-eq ketenemissiereductie |
| Jaarverplichting | marktaandeel × totale verplichting, naar boven afgerond op hele GGE |
| Marktaandeel | eigen levering aan ETS2-sectoren ÷ (totale NL-levering − levering aan ETS1) |
| Totale verplichting | 0,63 / 0,92 / 1,33 / 1,91 Mton (2027–2030), 2,85 Mton (2031–2035) |
| GGE per partij groen gas | MJ (onderwaarde) × (80 − ketenemissie g CO₂-eq/MJ) ÷ 1000 |
| Buy-out | €450/t (2027), +2% per jaar tot €527/t (2035), voor de volledige verplichting mogelijk |
| Sparen | max. 10% van de jaarverplichting, niet in een jaar met buy-out; lenen kan niet |

**Break-even:** inkopen is goedkoper zolang de GGE-prijs onder de buy-out ligt, ofwel zolang
de meerprijs van groen gas (€/MWh) onder `buy-out/1000 × 3,6 × (80 − ketenemissie)` ligt.

**Producenten:** meerwaarde boven grijs gas = GGE-prijs/1000 × 3,6 × (80 − ketenemissie) − kosten, met de GGE-prijs
begrensd door de buy-out. Elke g/MJ lager is 3,6 × GGE-prijs/1000 €/MWh waard. Bijmengen loont boven SDE++ zolang de
ketenemissie onder `80 − (SDE + kosten) × 1000 / (3,6 × GGE-prijs)` ligt.

**Aanname:** de totale ETS2-gaslevering (de noemer van het marktaandeel) is vooraf onbekend. De standaardwaarde
(18,9 mrd m³ in 2027 tot 15,4 mrd m³ in 2031) is afgeleid uit de kabinetsschatting van de maximale meerkosten
(1,5 ct/m³ in 2027 en 9 ct/m³ in 2031). Gebruikers kunnen hem overschrijven.

## Structuur

De site heeft drie delen, als views in één pagina (hash-navigatie, werkt ook zonder server-routing):

- `#start`: korte startpagina met de kern (wie, hoeveel, plafond) en een knop naar de rekentool;
- `#levering` → `#ingekocht` → `#aanbod` → `#uitkomst`: de rekentool in stappen, met de gasmeter en de uitgewerkte som ernaast;
- `#producent`: voor producenten: wat is mijn groen gas waard, per ketenemissie, en levert bijmengen meer op dan SDE++;
- `#uitleg`: hoe de regels werken, de jaarcyclus, aannames, ETS2 en bronnen.

```
index.html        pagina met de drie views
css/style.css     opmaak (licht en donker)
js/regels.js      alle wettelijke parameters met bronnen: het enige bestand om bij te werken
js/calc.js        rekenkern (pure functies)
js/app.js         interface en grafieken (leveranciers, navigatie)
js/producent.js   producentenpagina
tests/            unittests van de rekenkern
```

Er is geen build-stap en geen backend. De invoer wordt alleen lokaal in de browser bewaard (localStorage).

## Lokaal draaien en testen

```bash
python3 -m http.server 8000
```

Open daarna http://localhost:8000. Een server is nodig omdat de scripts ES-modules zijn.

```bash
npm test
```

## Publiceren

Elke statische host werkt, bijvoorbeeld GitHub Pages: zet in de repository-instellingen Pages op de branch en map `/`.

## Bijwerken wanneer de regelgeving definitief is

Pas `js/regels.js` aan (doelen, buy-out, fossiele referentie, spaarlimiet, status en bronnen) en
draai `npm test`. De tests controleren onder meer de buy-out-reeks en de rekenvoorbeelden.

## Roadmap: ETS2

ETS2 wordt een eigen module naast `regels.js`/`calc.js`:

- ETS2-kosten per m³ grijs gas bij een te kiezen prijs per emissierecht;
- gecombineerd break-evenpunt (buy-out plus vermeden ETS2-kosten), voor zover groen gas met GvO en PoS
  binnen ETS2 een emissiefactor nul krijgt naast de GGE's (dit wordt nog uitgewerkt);
- meerjarenbeeld van beide systemen samen. Het inleveren van ETS2-rechten begint over 2028.

## Disclaimer

Hulpmiddel voor een eerste inschatting, geen juridisch of financieel advies. De NEa stelt de werkelijke verplichting vast.
