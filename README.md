# Oppassen in de Bouvy Wijk

Besloten, installeerbare buurtapp (PWA) voor de Bouvy Wijk in Muiden. Ouders die een oppas zoeken en buren die willen oppassen (volwassenen én tieners) vinden elkaar hier. Geen commissie en geen betalingen in de app; per afspraak vraagt de app de ouder een kleine bijdrage. Na een bevestigde match zien beide kanten elkaars naam, telefoon en e-mail.

**Stack:** Next.js 16 (App Router) + TypeScript + Tailwind 4 · Supabase (Postgres, magic link, RLS) · Web Push · Resend · Twilio (achter feature flag) · Vercel.

## Meteen proberen: demo-modus

Zonder Supabase-gegevens draait de app in **demo-modus**: precies dezelfde database (zelfde SQL, zelfde RLS) draait met [PGlite](https://pglite.dev) in je browser, met verzonnen buren. Er gaan geen echte berichten de deur uit; meldingen verschijnen in de app en staan bij *Meldingen*.

```bash
npm install
npm run dev        # http://localhost:3000
```

Op Vercel zonder environment-variabelen krijg je dezelfde demo, dus je kunt hem ook op je telefoon openen. In de demo kies je wie je bent (Marieke is beheerder). Onder *Beheer → Demo* kun je de tijd vooruitspoelen om de spoedregel, herinneringen en feedbackvragen te zien. De eerste keer laden duurt een paar seconden (de database wordt dan opgebouwd).

Seed-data: 5 ouders (Marieke, Joost, Fatima, Sanne, Pieter), 6 oppassers (Lotte 15 en Daan 16 met gekoppelde ouder, Noor 21, Ahmed 34, Ingrid 67, Ruben 19). Lotte is goedgekeurd door Sanne; Daan wacht nog op goedkeuring door Pieter. De straatnamen zijn **voorbeelden**: vervang ze in *Beheer → Straten*. Uitnodiging om de aanmelding te proberen: `/uitnodiging/demo-uitnodiging`.

## Tests

```bash
npm test
```

125 tests, waaronder:
- `tests/matching.test.ts`: beschikbaarheid (ook over middernacht), vaste niet-momenten, vakanties, dubbele boekingen, budget en "boven budget", minimale leeftijd, eindtijden tieners (doordeweeks/weekend), wekelijkse reeksen.
- `tests/notify.test.ts`: stille uren 22:30–07:30, spoed, nooit naar minderjarigen 's nachts, volgorde van kanalen, spoedregel, sms-maandlimiet.
- `tests/rls.test.ts`: contactgegevens en huisnummer pas leesbaar na een **bevestigde** boeking (niet na een voorstel), ook voor de gekoppelde ouder van een tiener; anon ziet niets; de beheerder ziet geen nummers; geen directe schrijfrechten; `svc_`-functies niet aanroepbaar door gebruikers.
- `tests/flow.test.ts`: de hele flow met meldingen, inclusief "al ingevuld", kopie aan de ouder van een tiener, annuleren, herinnering, feedbackvraag, sms-limiet, aanmelden, exporteren en verwijderen.
- `tests/regulars.test.ts`: eerst de vaste oppassers (wachttijd, doorsturen, zonder cron), oppasbriefje (wie het leest en wanneer), "vaker gevraagd", vrije momenten en tariefhulp.

De tests draaien het echte migratiebestand in PGlite, met een klein shim-bestand dat Supabase nabootst (`auth.uid()`, rollen en dezelfde standaardrechten als een nieuw Supabase-project).

## Zo zit het in elkaar

- `supabase/migrations/0001_schema.sql`: tabellen, RLS-policies en alle RPC-functies. Clients schrijven alleen via functies die zelf controleren wie wat mag. Privégegevens staan in aparte tabellen (`user_private`, `user_address`, `user_birthdate`) met hun eigen RLS; zo is "pas na bevestiging" een databaseregel en geen UI-regel.
- **Outbox:** elke actie die iemand moet bereiken zet een rij in `events`. De server (met de service-sleutel) verwerkt die: matching, meldingen plannen en versturen. Zo kan een client niets "laten versturen" dat niet in de database is gebeurd.
- `src/lib/domain/matching.ts`: de matching (pure functies).
- `src/lib/domain/notify.ts` + `src/lib/engine/engine.ts`: kanalen in volgorde van voorkeur, stille uren, spoedregel (volgend kanaal na N minuten zonder reactie, vervalt bij een reactie), terugval als een kanaal mislukt, sms-limiet.
- `/api/process`: verwerkt de outbox direct na een actie. `/api/cron`: elke 5 minuten (spoedregel, herinnering de avond van tevoren vanaf 19:00, feedbackvraag na afloop).

Keuzes die ik heb gemaakt (makkelijk aan te passen):
- "Kopie van elke uitnodiging en bevestiging" aan de ouder van een tiener = wanneer de tiener **gekozen** wordt en wanneer die **bevestigt** (niet bij elk nieuw verzoek; dat zou veel meldingen geven).
- Vrijdag- en zaterdagavond tellen als weekend voor de eindtijd van tieners.
- Oppassen kan vanaf 13 jaar. Onder de 16 is 22:00 een advies (`TEEN_ADVICE`), geen grens. Ouder en kind kiezen een vaste gezinstijd. Loopt een verzoek langer door, dan krijgt de oppas het toch en ziet de vragende ouder tot hoe laat het kan. De oppas, en onder de 16 ook de ouder, stelt dat per oppasdienst in (`set_shift_end`); later dan de gezinstijd kan alleen de ouder. Vanaf 16 bepaalt de oppas zelf de eindtijd. Besluit van Bauke; het advies is ruimer dan de werktijden die de Rijksoverheid voor 13 tot en met 15 jaar noemt.
- Spoed staat automatisch aan als het verzoek binnen 24 uur begint; de ouder kan het uitzetten.
- Het adres wordt gedeeld zodra de oppas bevestigt (de ouder heeft de oppas zelf gekozen).
- De beheerder ziet geen telefoon, e-mail of huisnummer van leden.

## Live zetten (alles gratis)

1. **Supabase** (gratis plan): maak een project in een EU-regio (bv. Frankfurt). Open de SQL-editor en voer `supabase/migrations/0001_schema.sql` uit. Wil je testdata: daarna `supabase/seed.sql` (alleen voor een testproject).
2. Voer `supabase/start.sql` uit: die zet een tijdelijke straat klaar, maakt de eerste uitnodiging en maakt wie zich als eerste aanmeldt beheerder. (Handmatig kan ook: log één keer in via een uitnodiging en voer dan uit:)
   `update profiles set is_admin = true where id = (select id from auth.users where email = 'jij@…');`
   (De allereerste uitnodiging maak je met `insert into invites(label) values ('Mijn huishouden') returning token;` en open je via `/uitnodiging/<token>`.)
3. **Auth:** Supabase → Authentication → URL configuration: zet *Site URL* op je app-adres en voeg `https://<jouw-app>/auth/callback` toe aan de redirect-URL's. Voor betrouwbare magic links: stel bij Authentication → SMTP je Resend-gegevens in (de ingebouwde mailer van Supabase is alleen voor testen en heeft een lage limiet).
4. **Vercel** (Hobby): importeer de GitHub-repo, vul de variabelen uit `.env.example` in, deploy.
5. **Push:** `npx web-push generate-vapid-keys` en zet de sleutels in Vercel.
6. **Cron:** zet in Supabase de extensies `pg_cron` en `pg_net` aan en voer `supabase/cron.sql` uit (met je eigen URL en `CRON_SECRET`). Vercel Hobby staat maar één cron per dag toe; daarom via Supabase. Dit houdt ook het gratis project actief (anders pauzeert het na 7 dagen zonder verkeer).
7. **Sms (later):** maak een Twilio-account, zet `SMS_ENABLED=true` en de Twilio-variabelen, en zet in de app *Beheer → Sms* aan met een maandlimiet in euro's.

### Environment-variabelen

Zie `.env.example`. Kort: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (alleen server), `APP_URL`, `CRON_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `RESEND_API_KEY`, `EMAIL_FROM`, `SMS_ENABLED`, `SMS_PROVIDER`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, `NEXT_PUBLIC_DEMO_MODE`.

## Kosten per maand (schatting, december 2026)

Voor een wijk van zo'n 50–150 huishoudens:

| Dienst | Plan | Kosten | Grens die ertoe doet |
| --- | --- | --- | --- |
| Supabase | Free | € 0 | 500 MB database (ruim genoeg), pauzeert na 7 dagen zonder verkeer (de cron voorkomt dat) |
| Cloudflare Workers | Free | € 0 | Commercieel gebruik toegestaan; 100.000 verzoeken per dag. (Vercel Hobby kan ook, maar is officieel niet-commercieel.) |
| Resend | Free | € 0 | 3.000 e-mails per maand, 100 per dag |
| Web Push | – | € 0 | Gratis via de browsers |
| Twilio sms | Pay as you go | ca. € 0,10–0,11 per sms naar NL | Daarom uit, en met een maandlimiet (standaard € 10) |
| Domeinnaam | optioneel | ca. € 1 per maand | `*.vercel.app` is gratis |

**Totaal: € 0** zolang sms uit staat. Met sms aan: maximaal je ingestelde limiet. Push en e-mail zijn de standaard; sms is het vangnet.

## Inloggen instellen (Google en code per mail)

Iedereen logt in met een eigen account: met Google of met een code van 6 cijfers per mail. Er worden nooit wachtwoorden gemaild. Een account in de buurtapp ontstaat alleen via een uitnodigingslink; wie zonder uitnodiging met Google inlogt, ziet niets (RLS laat niets door zonder profiel). Na 60 dagen moet je op dat apparaat opnieuw inloggen.

1. **Supabase → Authentication → URL Configuration.** Site URL = je Vercel-adres (bijv. `https://oppas-bouvy.vercel.app`). Voeg bij Redirect URLs toe: `https://<jouw-adres>/auth/callback`.
2. **Supabase → Authentication → Emails → Magic Link.** Zet de code in de mail, bijvoorbeeld:
   `<h2>Je inlogcode: {{ .Token }}</h2><p>Of tik op <a href="{{ .ConfirmationURL }}">deze link</a>.</p>`
   Doe hetzelfde bij "Confirm signup". Zet het onderwerp op iets als "Je inlogcode voor de oppas-app".
3. **Google Cloud Console** (gratis): maak een project → APIs & Services → OAuth consent screen (External, appnaam "Oppassen in de Bouvy Wijk") → Credentials → Create OAuth client ID → Web application. Authorized redirect URI: `https://<jouw-project>.supabase.co/auth/v1/callback`. Kopieer Client ID en Client secret.
4. **Supabase → Authentication → Sign In / Providers → Google**: aanzetten en Client ID + secret plakken.
5. Zet in Vercel `NEXT_PUBLIC_SUPABASE_URL` en `NEXT_PUBLIC_SUPABASE_ANON_KEY` (en de andere variabelen hieronder). Zonder die twee draait de site als demo; de demo is dan alleen te zien na een klik op "Demo bekijken".

Supabase Free laat sessies niet zelf verlopen; de app logt na 60 dagen uit (`SESSION_DAYS` in `src/lib/backend/supabase.ts`).

## Adres en postcodes van de wijk

Bij aanmelden vul je postcode en huisnummer in; straat en plaats komen uit de BAG via de gratis PDOK Locatieserver (geen sleutel, het verzoek gaat rechtstreeks van de browser naar `api.pdok.nl`). Onder *Beheer → Straten* staat de lijst met toegestane postcodes (4 cijfers = hele reeks). Wie oppas vraagt moet op zo'n postcode wonen; oppassers mogen overal wonen. Postcode en huisnummer vallen onder dezelfde RLS-regel als het huisnummer. Bestaande database: draai `supabase/migrations/0002_straten.sql` en `0003_postcodes.sql`.

## Rondleiding en rollen

- Na de eerste keer inloggen krijgt iedereen een rondleiding met swipebare slides (`src/components/Tour.tsx`), afgestemd op de rol: ouder, oppas, tiener en meekijkende ouder. Overslaan kan; terugkijken via Profiel → Rondleiding bekijken.
- Wie zowel ouder als oppas is, wisselt bovenin tussen "Ik zoek oppas" en "Ik pas op" en ziet alleen de opties van die rol.
- Op een laptop of desktop staat links een zijbalk; op de telefoon een zwevende tabbalk.

## Ouders van tieners, uren en betalen, beheer

- **Meekijken (`/kinderen`).** De gekoppelde ouder van een tiener krijgt een kopie van elk bericht dat de tiener krijgt (zonder spoedladder), ziet per verzoek wat de tiener antwoordde, kan namens de tiener afzeggen (`guardian_decline`), afspraken annuleren, eindtijden instellen en het account pauzeren.
- **Uren en betalen.** Na de begintijd dient een van beide kanten de uren in (`submit_hours`), de andere kant bevestigt of wijst af (`answer_hours`). De app rekent het bedrag uit. De oppas stuurt het betaalverzoek met één tik via WhatsApp of delen, met IBAN en/of betaallink (bunq.me krijgt het bedrag automatisch mee). Tikkie heeft alleen een zakelijke API; daarom zet de app bedrag en omschrijving klaar om te kopiëren en opent Tikkie. Geld loopt nooit via de app. IBAN en betaallink staan in `user_private` en vallen onder dezelfde RLS-regel als telefoon en e-mail.
- **Beheer, tab Oppassers.** Per oppas: hoe vaak gevraagd, ja/nee, geen reactie, gekozen, nagekomen, zelf afgezegd, mediane reactietijd, feedback en meldingen. Ook zichtbaar (alleen voor de beheerder) bij het kiezen uit reacties.
- **Voorrang beheerder.** Heeft de beheerder een open verzoek dat overlapt, dan krijgen oppassers die daar nog niet op reageerden een gelijktijdig verzoek van een ander pas na `admin_priority_minutes` (standaard 30, instelbaar in Beheer, 0 = uit). Verzoeken van de beheerder staan bovenaan in de inbox.

## Vaste oppassers, oppasbriefje, vrije momenten en tariefhulp

- **Eerst je vaste oppassers.** Bij een nieuw verzoek kan de ouder eerst de oppassers laten vragen die al eens bij het huishouden waren (`regular_sitters`). `requests.regulars_until` is het moment waarop de rest volgt; `svc_release_requests` geeft het verzoek vrij als de tijd om is of als iedereen die eerst gevraagd is niet kan. **Dit heeft de cron nodig:** draaide `/api/cron` het afgelopen half uur niet (`app_settings.cron_last_at`), dan gaat elk verzoek meteen naar iedereen. Beheer → Sms laat zien wanneer de ronde voor het laatst draaide.
- **Oppasbriefje (`/oppasbriefje`).** Eén per huishouden (`sitter_notes`). De oppas leest het via `read_sitter_note`, met dezelfde regel als de chat: afspraak bevestigd en afgerond door de ouder, tot 12 uur na het oppassen.
- **Vaker gevraagd.** `repeat_families` telt gezinnen met minstens twee afgeronde verzoeken bij dezelfde oppas; zichtbaar vanaf drie gezinnen en uit te zetten door de oppas.
- **Vrije momenten.** Een oppas geeft een dag en tijd door (`sitter_offers`); ouders zien die op Start. Zo'n moment gaat in de matching voor het weekrooster, niet voor vakanties en de eindtijden van een tiener.
- **Tariefhulp.** Richtbedragen per leeftijd, met een toeslag per extra kind en voor extra taken, in `src/lib/domain/rates.ts` (`adviseRate`). Slapen de kinderen al, dan geldt de onderkant. Het is een advies; matching en betaling veranderen er niet door. Werk de bedragen af en toe bij.

## Bijdrage voor de app

De app is in eigen tijd gemaakt. Met de bijdrage betalen ouders mee aan de kosten en aan het werk dat erin zit.

- Vóór een match gaat het nergens over betalen. Staat de afspraak, dan zien ouder en oppas meteen elkaars gegevens en krijgt de ouder de melding dat er een oppas is, met een verzoek om een kleine bijdrage (standaard €1).
- Betalen gaat via bunq.me, op vertrouwen. De omschrijving is `Oppas-app <voornaam> <code>`, met een unieke code van 5 cijfers per afspraak (`fee_requests`). Contactgegevens hangen er niet van af.
- In Beheer → Bijdragen zie je de verzoeken, of de ouder op de betaalknop tikte, en zoek je een code uit bunq op om de betaling af te vinken (`admin_mark_fee`).
- Prijs 0 of geen bunq.me-naam = geen verzoeken. Afspraken van de beheerder krijgen geen verzoek.
- Na 3 geslaagde afspraken vraagt de app één keer om een vrijwillige donatie (zelf gekozen bedrag) via bunq.me. Onder Profiel staat een rustige doneerknop.

Mollie (iDEAL met automatische herkenning) vraagt een KvK-inschrijving; daarom is gekozen voor bunq.me op vertrouwen.

### Hosting op Cloudflare Workers

Omdat de app een bijdrage vraagt, draait hij op Cloudflare Workers (gratis, commercieel toegestaan) via de OpenNext-adapter (`wrangler.jsonc`, `open-next.config.ts`). `cacheComponents` staat uit, omdat OpenNext dat nog niet ondersteunt.

- Lokaal testen in de Workers-runtime: `npm run preview`.
- Automatisch deployen: Cloudflare-dashboard → Workers & Pages → Create → Import a repository → deze repo, branch `main`. Build command `npx opennextjs-cloudflare build`, deploy command `npx opennextjs-cloudflare deploy`.
- Build-variabelen (Settings → Build → Build variables): alle `NEXT_PUBLIC_*`, want die gaan bij het bouwen in de code.
- Runtime (Settings → Variables and Secrets): alle overige variabelen uit `.env.example`, geheime als Secret. `APP_URL` = het eigen domein.
- Eigen domein: Settings → Domains & Routes → Custom domain. Het domein moet daarvoor in Cloudflare DNS staan.
- Na de verhuizing: Supabase Auth Site URL en `supabase/cron.sql` naar het nieuwe adres.


## Nog niet in versie 1

Chatten in de app, openbare sterren, een kaart, andere wijken.
