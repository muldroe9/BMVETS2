// Gegevens van de exploitant van deze site. Vul deze in voordat de site live gaat:
// ze staan in de privacyverklaring en in de bevestiging na het versturen van het formulier.
export const CONFIG = {
  bedrijf: {
    naam: '', // bijv. 'Groengas Bemiddeling B.V.'
    kvk: '', // KvK-nummer
    adres: '', // vestigingsadres
    email: '', // e-mailadres voor aanmeldingen en privacyvragen
  },

  // Waar het formulier naartoe gaat.
  // 'netlify': Netlify Forms (geen eigen server nodig; zie README, "Live zetten").
  // Een andere dienst (bijv. Formspree) kan via provider 'post' en een volledig endpoint-adres.
  formulier: {
    provider: 'netlify',
    endpoint: '/',
  },

  // Hoe u verdient, in één zin voor de voettekst. Wees open over uw rol als bemiddelaar, bijv.
  // 'Bij een geslaagde bemiddeling rekenen wij de verkoper een vergoeding per MWh.' Leeg = niets vermelden.
  vergoeding: '',

  // Reactietermijn die het formulier belooft, bijv. 'twee werkdagen'. Leeg = geen termijn noemen.
  reactietermijn: '',

  // Grondslag voor de doorgifte van formuliergegevens naar Netlify (VS), na controle, bijv.
  // 'het EU-VS Data Privacy Framework' of 'standaardcontractbepalingen van de Europese Commissie'.
  doorgifte: '',

  // Bewaartermijn van aanmeldingen, zoals vermeld in de privacyverklaring.
  bewaartermijnMaanden: 24,
};

export const configCompleet = () => Object.values(CONFIG.bedrijf).every((v) => String(v).trim() !== '');
