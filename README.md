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


## Konto klienta i panel administratora (Cloudflare Pages)

- /konto.html to konto klienta, a po autoryzacji administratora pojawia się przycisk panelu. Nie ma hasła zaszytego w HTML ani klucza service role w przeglądarce.
- Dodaj SUPABASE_ANON_KEY (wyłącznie publiczny klucz anon/publishable) i ADMIN_USER_IDS (identyfikatory UUID uprawnionych użytkowników Supabase Auth, rozdzielone przecinkami). SUPABASE_URL i SUPABASE_SERVICE_ROLE_KEY pozostają konfiguracją serwera. Włącz potwierdzanie e-mail w Supabase Auth, ustaw Site URL na domenę sklepu i skonfiguruj wysyłkę wiadomości potwierdzających. Nie udostępniaj sekretów, stosuj silne unikalne hasła; nie włączaj produkcyjnych sekretów w podglądach PR.
- Konto pokazuje zamówienia po dokładnym dopasowaniu potwierdzonego e-maila. Panel administratora pokazuje maksymalnie 50 zamówień na stronę, podstawowe statystyki tej strony, dane realizacji i pozwala przesunąć opłacone zamówienie z oczekującego do przygotowania, a następnie do wysłanego. Nie zmienia statusu płatności, nie dokonuje zwrotów i nie wysyła automatycznie powiadomień. Katalog cen jest tylko do odczytu. Przed produkcyjnym wykorzystaniem przetestuj role na dwóch osobnych kontach i bazie testowej.
- Kody promocji: opcjonalnie ustaw ENABLE_STRIPE_PROMO_CODES=true dopiero po utworzeniu odpowiednich kodów w Stripe i testach płatności. Stripe nalicza rabat; nie ma fikcyjnych kodów po stronie klienta.
- Ulubione, kalendarz i opcjonalny koszyk działają lokalnie; nie synchronizują się z kontem. Trwały koszyk zapisuje również dedykacje po wyraźnym zaznaczeniu opcji. Data ważnej okazji jest jednorazowa, przypomnienie tylko w otwartej stronie. Kreator zestawu łączy istniejące pozycje w koszyku bez automatycznych rabatów.
- Brak jeszcze pełnej edycji produktów i cen, CMS, zarządzania klientami, dziennika audytu, odzyskiwania hasła, śledzenia przesyłki kurierskiej oraz e-maili/push. Panel działa z Cloudflare Pages Functions; nowe endpointy nie mają adapterów Netlify.
