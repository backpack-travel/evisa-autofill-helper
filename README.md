# eVisa Autofill Helper by backpack.travel

Open-source Manifest V3 browser extension for **Chrome, Microsoft Edge, Opera, and Firefox** that helps travelers prefill official government e-Visa and digital arrival card portals across **48 countries** — completely locally in the browser.

- **Project Page:** https://backpack-travel.github.io/evisa-autofill-helper/
- **Built by:** [backpack.travel](https://backpack.travel/) — [Visa-Free & e-Visa Rules](https://backpack.travel/en/visa-free/) · [Entry Rules](https://backpack.travel/en/entry-rules/) · [Countries](https://backpack.travel/en/countries/) · [Travel Routes](https://backpack.travel/en/routes/)
- **Privacy Policy:** https://backpack.travel/en/privacy/

## Who It Is For

- **Citizens of all countries worldwide (190+ nationalities):** works with any international passport.
- **14 supported languages:** English, Russian, German, Spanish, French, Italian, Portuguese, Turkish, Arabic, Persian, Hindi, Chinese, Japanese, and Korean.

## Key Features & Privacy Architecture

- **100% On-Device Passport & Booking Recognition:** Passport photos and flight/hotel PDFs are processed strictly inside your browser using local WebAssembly engines (Tesseract.js, ONNX Runtime Web, PDF.js).
- **Session-Only Memory:** Personal data stays exclusively in `chrome.storage.session` (RAM) and is automatically cleared when you close the browser. No passport photos or personal details are ever uploaded or written to disk.
- **Built-in Safety Guardrails:** Never fills verification codes, payment inputs, or legal declarations; never clicks Pay or Submit; warns about pre-selected high-risk "Yes/No" background or quarantine questions across 14 languages; strictly preserves manual user edits.
- **Mandatory User Responsibility Consent:** Users explicitly acknowledge before autofilling that this is a convenience helper only and they verify and submit every form themselves.
- **Declarative Remote Portal Catalog:** Fetches only public JSON portal metadata (`GET https://backpack.travel/api/visa-autofill/config`) with ETag caching — zero remote code execution.

## Build Store Packages (Chrome, Edge, Opera, Firefox)

```bash
node build-store-zip.mjs
```

Outputs ready-to-upload packages in `dist/`:
- `evisa-autofill-helper-v1.0.0-store.zip` (Chrome Web Store)
- `evisa-autofill-helper-v1.0.0-edge.zip` (Microsoft Edge Add-ons)
- `evisa-autofill-helper-v1.0.0-opera.zip` (Opera Add-ons)
- `evisa-autofill-helper-v1.0.0-firefox.zip` (Mozilla Firefox AMO — `addons-linter`: 0 errors)

## Load Unpacked Locally

1. Open `chrome://extensions` (or `edge://extensions`, `opera://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select the `extension/` folder.

## Supported Official Government Portals (48)

| Country | Portal | Type | Official Domain | Visa Guide |
|---|---|---|---|---|
| China (CN) | China Foreigner Arrival Card (NIA) | Digital Arrival Card | `s.nia.gov.cn` | [China visa rules](https://backpack.travel/en/countries/china/visa/) |
| Thailand (TH) | Thailand Digital Arrival Card (TDAC) | Digital Arrival Card | `tdac.immigration.go.th` | [Thailand visa rules](https://backpack.travel/en/countries/thailand/visa/) |
| Singapore (SG) | SG Arrival Card (SGAC) | Digital Arrival Card | `eservices.ica.gov.sg` | [Singapore visa rules](https://backpack.travel/en/countries/singapore/visa/) |
| Sri Lanka (LK) | Sri Lanka Electronic Travel Authorization (ETA) | Tourist e-Visa | `eta.gov.lk` | [Sri Lanka visa rules](https://backpack.travel/en/countries/sri-lanka/visa/) |
| Cuba (CU) | D'Viajeros | Digital Arrival Card | `dviajeros.mitrans.gob.cu` | [Cuba visa rules](https://backpack.travel/en/countries/cuba/visa/) |
| Cambodia (KH) | Cambodia e-Arrival (CeA) | Digital Arrival Card | `arrival.gov.kh` | [Cambodia visa rules](https://backpack.travel/en/countries/cambodia/visa/) |
| India (IN) | Indian e-Visa (e-Tourist) | Tourist e-Visa | `indianvisaonline.gov.in` | [India visa rules](https://backpack.travel/en/countries/india/visa/) |
| Kenya (KE) | Kenya Electronic Travel Authorization (eTA) | eTA / Travel Authorization | `etakenya.go.ke` | [Kenya visa rules](https://backpack.travel/en/countries/kenya/visa/) |
| Taiwan (TW) | TWAC Taiwan Arrival Card | Digital Arrival Card | `twac.immigration.gov.tw` | [Taiwan entry rules](https://backpack.travel/en/entry-rules/) |
| Vietnam (VN) | Vietnam National Electronic Visa System | Tourist e-Visa | `evisa.gov.vn` | [Vietnam visa rules](https://backpack.travel/en/countries/vietnam/visa/) |
| Malaysia (MY) | Malaysia Digital Arrival Card (MDAC) | Digital Arrival Card | `imigresen-online.imi.gov.my` | [Malaysia visa rules](https://backpack.travel/en/countries/malaysia/visa/) |
| Indonesia (ID) | All Indonesia Digital Arrival Card | Digital Arrival Card | `allindonesia.imigrasi.go.id` | [Indonesia visa rules](https://backpack.travel/en/countries/indonesia/visa/) |
| Indonesia / Bali (ID) | Indonesia e-VOA (Imigrasi) | Online Form | `evisa.imigrasi.go.id` | [Indonesia visa rules](https://backpack.travel/en/countries/indonesia/visa/) |
| Cambodia (KH) | Cambodia e-Visa (Tourist T-Class) | Tourist e-Visa | `evisa.gov.kh` | [Cambodia visa rules](https://backpack.travel/en/countries/cambodia/visa/) |
| Egypt (EG) | Egypt e-Visa Portal | Tourist e-Visa | `visa2egypt.gov.eg` | [Egypt visa rules](https://backpack.travel/en/countries/egypt/visa/) |
| Oman (OM) | Oman Royal Police e-Visa (ROP) | Tourist e-Visa | `evisa.rop.gov.om` | [Oman visa rules](https://backpack.travel/en/countries/oman/visa/) |
| Mauritius (MU) | Mauritius All-in-One Travel Digital Form | Digital Arrival Card | `safemauritius.govmu.org` | [Mauritius visa rules](https://backpack.travel/en/countries/mauritius/visa/) |
| Tanzania / Zanzibar (TZ) | Tanzania Immigration e-Visa | Tourist e-Visa | `visa.immigration.go.tz` | [Tanzania visa rules](https://backpack.travel/en/countries/tanzania/visa/) |
| Nepal (NP) | Nepal Online Tourist Visa (Pre-Arrival) | Tourist e-Visa | `nepaliport.immigration.gov.np` | [Nepal visa rules](https://backpack.travel/en/countries/nepal/visa/) |
| Jamaica (JM) | Jamaica Electronic C5 Immigration/Customs Form | Digital Arrival Card | `enterjamaica.gov.jm` | [Jamaica visa rules](https://backpack.travel/en/countries/jamaica/visa/) |
| Colombia (CO) | Colombia Check-Mig | Digital Arrival Card | `apps.migracioncolombia.gov.co` | [Colombia visa rules](https://backpack.travel/en/countries/colombia/visa/) |
| Dominican Republic (DO) | Dominican Republic E-Ticket | Digital Arrival Card | `eticket.migracion.gob.do` | [Dominican Republic visa rules](https://backpack.travel/en/countries/dominican-republic/visa/) |
| Philippines (PH) | Philippines eTravel (eGovPH) | Digital Arrival Card | `etravel.gov.ph` | [Philippines visa rules](https://backpack.travel/en/countries/philippines/visa/) |
| South Korea (KR) | Korea Electronic Arrival Card (e-Arrival) | Digital Arrival Card | `e-arrivalcard.go.kr` | [South Korea visa rules](https://backpack.travel/en/countries/south-korea/visa/) |
| New Zealand (NZ) | New Zealand Traveller Declaration (NZTD) | Digital Arrival Card | `travellerdeclaration.govt.nz` | [New Zealand visa rules](https://backpack.travel/en/countries/new-zealand/visa/) |
| Azerbaijan (AZ) | Azerbaijan ASAN Visa | Tourist e-Visa | `evisa.gov.az` | [Azerbaijan visa rules](https://backpack.travel/en/countries/azerbaijan/visa/) |
| Mexico (MX) | Mexico Electronic Authorization (SAE — INM) | eTA / Travel Authorization | `inm.gob.mx` | [Mexico visa rules](https://backpack.travel/en/countries/mexico/visa/) |
| Laos (LA) | Lao Official eVisa | Tourist e-Visa | `laoevisa.gov.la` | [Laos visa rules](https://backpack.travel/en/countries/laos/visa/) |
| Uzbekistan (UZ) | Uzbekistan Official e-Visa Portal | Tourist e-Visa | `e-visa.gov.uz` | [Uzbekistan visa rules](https://backpack.travel/en/countries/uzbekistan/visa/) |
| Seychelles (SC) | Seychelles Electronic Border System (SEBS) | eTA / Travel Authorization | `seychelles.govtas.com` | [Seychelles visa rules](https://backpack.travel/en/countries/seychelles/visa/) |
| Saudi Arabia (SA) | Visit Saudi eVisa (ksavisa.sa / visitsaudi.com) | Tourist e-Visa | `visa.visitsaudi.com` | [Saudi Arabia visa rules](https://backpack.travel/en/countries/saudi-arabia/visa/) |
| Russia (Unified e-Visa) (RU) | Russia Unified Electronic Visa (evisa.kdmid.ru) | Tourist e-Visa | `evisa.kdmid.ru` | [Russia visa rules](https://backpack.travel/en/countries/russia/visa/) |
| Bermuda (BM) | Bermuda Arrival Card | Digital Arrival Card | `bermudaarrivalcard.com` | [Bermuda entry rules](https://backpack.travel/en/entry-rules/) |
| Aruba (AW) | Aruba Online ED-Card | Digital Arrival Card | `edcardaruba.aw` | [Aruba entry rules](https://backpack.travel/en/entry-rules/) |
| Curaçao (CW) | Curaçao Digital Immigration Card (DI-Card) | Digital Arrival Card | `dicardcuracao.com` | [Curaçao entry rules](https://backpack.travel/en/entry-rules/) |
| Barbados (BB) | Barbados Online Immigration & Customs Form | Digital Arrival Card | `travelform.gov.bb` | [Barbados visa rules](https://backpack.travel/en/countries/barbados/visa/) |
| Cape Verde (CV) | Cape Verde EASE Pre-Registration | eTA / Travel Authorization | `ease.gov.cv` | [Cape Verde visa rules](https://backpack.travel/en/countries/cape-verde/visa/) |
| Georgia (GE) | Georgia Official e-Visa Portal | Tourist e-Visa | `evisa.gov.ge` | [Georgia visa rules](https://backpack.travel/en/countries/georgia/visa/) |
| Jordan (JO) | Jordan MOI e-Visa | Tourist e-Visa | `eservices.moi.gov.jo` | [Jordan visa rules](https://backpack.travel/en/countries/jordan/visa/) |
| Kuwait (KW) | Kuwait MOI e-Visa | Tourist e-Visa | `evisa.moi.gov.kw` | [Kuwait visa rules](https://backpack.travel/en/countries/kuwait/visa/) |
| United States (US) | U.S. ESTA (Electronic System for Travel Authorization) | eTA / Travel Authorization | `esta.cbp.dhs.gov` | [United States visa rules](https://backpack.travel/en/countries/united-states/visa/) |
| Canada (CA) | Canada Electronic Travel Authorization (eTA) | eTA / Travel Authorization | `canada.ca` | [Canada visa rules](https://backpack.travel/en/countries/canada/visa/) |
| United Kingdom (GB) | UK Electronic Travel Authorisation (ETA) | eTA / Travel Authorization | `gov.uk` | [United Kingdom visa rules](https://backpack.travel/en/countries/united-kingdom/visa/) |
| Australia (AU) | Australia ETA (601) / eVisitor (651) / Visitor (600) | eTA / Travel Authorization | `immi.homeaffairs.gov.au` | [Australia visa rules](https://backpack.travel/en/countries/australia/visa/) |
| South Korea (K-ETA) (KR) | Korea Electronic Travel Authorization (K-ETA) | eTA / Travel Authorization | `k-eta.go.kr` | [South Korea visa rules](https://backpack.travel/en/countries/south-korea/visa/) |
| Japan (JP) | Japan eVISA System (MOFA) | Tourist e-Visa | `evisa.mofa.go.jp` | [Japan visa rules](https://backpack.travel/en/countries/japan/visa/) |
| India (IN) | India e-Arrival Card (Bureau of Immigration) | Digital Arrival Card | `indianvisaonline.gov.in` | [India visa rules](https://backpack.travel/en/countries/india/visa/) |
| Vietnam (VN) | Vietnam Pre-Arrival Information (Immigration Department) | Digital Arrival Card | `prearrival.immigration.gov.vn` | [Vietnam visa rules](https://backpack.travel/en/countries/vietnam/visa/) |

## Disclaimer

eVisa Autofill Helper is an independent open-source convenience tool created by [backpack.travel](https://backpack.travel/) to reduce routine typing. It is not affiliated with any government agency. You are solely responsible for reviewing, verifying, and submitting your visa or arrival application.

## License

MIT © [backpack.travel](https://backpack.travel/)
