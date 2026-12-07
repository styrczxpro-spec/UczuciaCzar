# Uczucia Czar

Responsywny, polskojęzyczny sklep z listami, wierszami i personalizowanymi zestawami prezentowymi. Strona ma katalog z wyszukiwaniem i filtrami, personalizację, koszyk zachowywany w bieżącej karcie oraz funkcje Cloudflare Pages, Stripe i Supabase. Płatności są nieaktywne, dopóki właściciel nie skonfiguruje usług i sekretów.

Katalog ma warianty: mały/duży list (10/15 zł), mały/duży wiersz (8/12 zł) oraz listy w butelce (3 małe listy za 15 zł lub 1 duży list za 18 zł). Pozostałe zestawy zachowują dotychczasowe ceny.

## Uruchomienie lokalne

Do samego podglądu otwórz `index.html` w przeglądarce. Zdjęcia produktów i baneru są pobierane z Unsplash, więc potrzebne jest połączenie z internetem. Projekt wymaga Node.js 22 lub nowszego do buildu i testów.

Uruchom `npm test`, aby wykonać testy walidacji katalogu i cen, oraz `npm run build`, aby zbudować katalog `public`. Do lokalnego testowania funkcji Cloudflare użyj `npx wrangler pages dev public`. Skonfiguruj lokalne zmienne przez lokalny plik `.dev.vars`, który nie powinien trafić do repozytorium. Nie wpisuj prawdziwych sekretów do plików strony ani nie wysyłaj ich w czacie.

## Wdrożenie na Cloudflare Pages

1. Umieść projekt w repozytorium GitHub.
2. W Cloudflare otwórz **Workers & Pages → Create → Pages → Connect to Git** i wybierz repozytorium.
3. Ustaw polecenie budowania `npm run build` i katalog wyjściowy `public`. Wersja Node.js środowiska budowania powinna wynosić 22 lub nowsza.
4. Plik `wrangler.toml` konfiguruje katalog publikacji i obsługę Node.js wymaganą przez weryfikację podpisu Stripe. Funkcje z katalogu `functions/api` obsługują ścieżki `/api/create-checkout`, `/api/verify-payment` i `/api/stripe-webhook`.

Cloudflare udostępni adres HTTPS `*.pages.dev`. Własną domenę można podłączyć w ustawieniach projektu Pages w sekcji **Custom domains**.

## Konfiguracja płatności testowych

1. Utwórz projekt Supabase i uruchom plik `supabase/migrations/20261022_create_orders.sql` w SQL Editor. Tabela zamówień ma włączone RLS i nie udostępnia danych klientom anonimowym.
2. W Stripe utwórz stawki wysyłki i zapisz ich identyfikatory `shr_...`. Checkout wymaga co najmniej jednej stawki; dopasuj nazwy i kwoty do faktycznej oferty dostawy.
3. W ustawieniach Cloudflare Pages, w **Settings → Variables and Secrets**, dodaj `STRIPE_SECRET_KEY` (najpierw klucz testowy `sk_test_...`), `STRIPE_SHIPPING_RATE_IDS` (identyfikatory stawek rozdzielone przecinkami), `SUPABASE_URL` oraz `SUPABASE_SERVICE_ROLE_KEY`. Opcjonalnie ustaw `CHECKOUT_ALLOWED_COUNTRIES` (domyślnie `PL`). Klucz Supabase jest sekretem serwerowym i nie może trafić do przeglądarki.
4. W Stripe dodaj endpoint webhook `https://TWOJA-DOMENA/api/stripe-webhook`, zaznacz zdarzenia `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` i `checkout.session.expired`, po czym zapisz jego sekret podpisu jako `STRIPE_WEBHOOK_SECRET` w Cloudflare.
5. Wdróż ponownie witrynę. Przetestuj płatność w trybie testowym Stripe. Dopiero po weryfikacji konfiguracji przełącz Stripe na klucze produkcyjne.

Funkcja `create-checkout` pobiera ceny z serwerowego katalogu, zapisuje zamówienie oczekujące i tworzy sesję Stripe. Webhook weryfikuje podpis Stripe; po powrocie klienta status jest dodatkowo sprawdzany po stronie serwera. Dostawa jest wybierana w Stripe Checkout.

Klucze Stripe i Supabase są potrzebne przed pierwszą transakcją testową. Nie były dostępne podczas przygotowywania projektu, dlatego po samym buildzie nie można potwierdzić pełnego przepływu Stripe → webhook → Supabase. Po skonfigurowaniu kont uruchom `npm test`, `npm run build`, a następnie testowe zdarzenia Stripe i zamówienie w trybie testowym.

## Nadal do skonfigurowania lub wdrożenia

Nie dodano danych sprzedawcy, zatwierdzonych dokumentów prawnych ani prawdziwych opinii. Wysyłka e-maili z potwierdzeniem, panel administracyjny, status realizacji, stany magazynowe, ulubione między urządzeniami i newsletter wymagają osobnych integracji. Przed sprzedażą należy uzupełnić prawdziwe dane, sprawdzić podatki i dostawę, przetestować webhook w środowisku testowym oraz zweryfikować obowiązki prawne. Nie przechowuj danych kart płatniczych w aplikacji.
