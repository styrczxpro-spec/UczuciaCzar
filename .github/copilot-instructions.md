# Wskazówki dla workspace’u

- Zachowuj polski język strony i istniejący, kosmiczny styl wizualny.
- Frontend jest w `index.html`, a backend używa funkcji Netlify i migracji Supabase; unikaj niepotrzebnych zależności.
- Utrzymuj responsywność, dostępne etykiety nawigacji oraz obsługę ustawienia ograniczenia animacji.
- Ceny i walidacja produktów dla checkoutu muszą pochodzić z `netlify/functions/_shared/catalog.mjs`, nigdy z zaufanego wejścia przeglądarki.
- Nie umieszczaj kluczy Stripe ani Supabase w kodzie frontendowym; sekrety ustawiaj wyłącznie w środowisku funkcji Netlify.
- Nie wymyślaj danych kontaktowych. Pozostaw pola do uzupełnienia, dopóki właściciel nie poda prawdziwych danych.
- Po zmianach sprawdź `index.html` w przeglądarce na szerokim i wąskim ekranie oraz przetestuj funkcje Netlify po skonfigurowaniu ich zmiennych.
