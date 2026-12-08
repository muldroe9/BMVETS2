// Draait als build-stap op Netlify (zie netlify.toml). Stopt de publicatie als de gegevens van de
// verantwoordelijke ontbreken: zonder die gegevens is de privacyverklaring niet geldig en mag het
// aanmeldformulier geen persoonsgegevens verzamelen.
import { CONFIG, configCompleet } from '../js/config.js';

if (!configCompleet()) {
  const leeg = Object.entries(CONFIG.bedrijf).filter(([, v]) => !String(v).trim()).map(([k]) => k);
  console.error(`js/config.js is niet compleet. Vul in: ${leeg.join(', ')}.`);
  console.error('Zie README, "Live zetten op een eigen domein".');
  process.exit(1);
}
console.log(`Config compleet: ${CONFIG.bedrijf.naam}.`);
