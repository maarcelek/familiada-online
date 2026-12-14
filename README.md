# Familiada Online

Przeglądarkowa gra w stylu Familiady dla 2–5 graczy. Host tworzy pokój, znajomi dołączają kodem, linkiem albo kodem QR. Nic nie trzeba instalować, wystarczy przeglądarka.

## Uruchomienie

```bash
npm install
npm start          # http://localhost:3000
npm test           # testy logiki gry
```

Żeby zagrać przez sieć lokalną, inni wchodzą na `http://<IP-twojego-komputera>:3000`. Żeby zagrać przez internet, wrzuć projekt na dowolny hosting Node.js (np. Render, Railway, Fly.io) albo wystaw go tunelem (`ngrok http 3000`).

## Publikacja w internecie (darmowo, na Render)

1. Załóż konto na github.com i utwórz nowe repozytorium, np. `familiada-online` (może być prywatne).
2. W repozytorium kliknij **Add file → Upload files** i przeciągnij **zawartość** folderu `familiada` (bez `node_modules`). Kliknij **Commit changes**.
3. Załóż konto na render.com, logując się przez GitHub.
4. Kliknij **New → Blueprint**, wybierz repozytorium i zatwierdź (**Apply**). Render sam odczyta plik `render.yaml`.
   (Możesz też wybrać **New → Web Service**: Build `npm install`, Start `npm start`, plan **Free**.)
5. Po 2–3 minutach dostaniesz adres w stylu `https://familiada-online.onrender.com`. Ten link wysyłasz znajomym.

Każda zmiana wrzucona do repozytorium automatycznie aktualizuje grę.
Darmowy serwer zasypia po 15 minutach bez ruchu. Pierwsze wejście potem trwa około minuty, a w trakcie gry serwer nie zasypia.

## Zasady (tak jak są zaprogramowane)

1. **Losowanie kategorii.** Każda kategoria ma 6 odpowiedzi, posortowanych od najczęściej udzielanej. Im wyżej na tablicy, tym więcej punktów.
2. **Zgłoszenie.** Przez 6 sekund gracze klikają „ZGŁASZAM SIĘ” (albo spację). Kolejność zgłoszeń ustala, kto odpowiada pierwszy. Kto się nie zgłosi, odpowiada na końcu.
3. **Pojedynek.** Każdy gracz podaje jedną odpowiedź. Trafienia odkrywają się na tablicy, a ich punkty trafiają do puli. **Kto trafi odpowiedź nr 1, od razu wygrywa pojedynek** i pozostali już nie odpowiadają.
4. **Kontrola.** Kategorię dostaje gracz, którego odpowiedź jest najwyżej na tablicy. Odpowiada dalej, dopóki nie zrobi 3 błędów. Jeśli odkryje całą tablicę, bierze pulę.
5. **Przejęcie.** Po 3 błędach kategoria przechodzi do gracza z drugą najlepszą odpowiedzią z pojedynku, potem do trzeciego itd. Na końcu kolejki są gracze, którzy w pojedynku spudłowali. Każdy ma **jedną** szansę. Pierwsza trafiona odpowiedź zabiera **całą pulę**. Jeśli nikt nie trafi, pulę dostaje gracz, który grał kategorię.
6. **Nikt nie trafił w pojedynku?** Jest druga próba, a jeśli i ona nie wyjdzie, losowana jest nowa kategoria.
7. Za błąd liczy się też: odpowiedź, której nie ma na tablicy, odpowiedź już odkryta oraz koniec czasu.
8. **Mnożniki** (ustawienie w poczekalni): *rosnące*, czyli przedostatnia runda ×2 i ostatnia ×3 (domyślnie), *podwójna ostatnia runda* albo *bez mnożników*.
9. **Finał** (można wyłączyć): lider gry dostaje 5 kategorii i np. 30 sekund na odpowiedzi do wszystkich. Można spasować. Potem odpowiedzi odsłaniają się po kolei. Jeśli suma dojdzie do **100 pkt**, finał jest wygrany. W TV cel to 200, ale tam grają dwie osoby. Wynik finału pokazuje się na ekranie końcowym i nie zmienia klasyfikacji.

## Paczki kategorii

Host wybiera w poczekalni jedną lub kilka paczek: 📺 Klasyczny (80), 🎄 Święta i zima, 🚗 PRL, 💍 Wesele, 🎮 Gry wideo, ⚽ Sport (po 20) oraz 🦸 Marvel, 🐺 Wiedźmin, 🍿 Seriale, ⚡ Harry Potter (po 15). Razem 240 kategorii. Niektóre kategorie z natury mają mniej niż 6 odpowiedzi (np. 4 domy Hogwartu) i wtedy tablica jest krótsza. Kategorie do rund i finału losowane są z wybranych paczek bez powtórzeń.

## Gracze i host

- Każdy wybiera w poczekalni **avatar emoji**. Dwie osoby nie mogą mieć tego samego.
- Host może **przekazać hosta** (👑) i **usunąć gracza** (✕). Oba przyciski wymagają drugiego kliknięcia jako potwierdzenia. Usunięty gracz nie może wrócić do tego pokoju. Jeśli w trakcie gry zostanie mniej niż 2 graczy, wszyscy wracają do poczekalni.
- Kto wejdzie w trakcie gry, zostaje **widzem**. Widzi tablicę na żywo i automatycznie dołącza jako gracz w następnej grze.

## Oprawa

Plansza „RUNDA X” z kategorią wpisywaną litera po literze, rozkładanie tablicy, obracanie trafionych odpowiedzi, trzęsienie tablicy i wielki czerwony X przy błędzie, napisy „NAJLEPSZA ODPOWIEDŹ!” i „PRZEJĘCIE!”, nabijanie punktów, konfetti po rundzie i na koniec gry.
Dźwięki są generowane w przeglądarce (Web Audio), więc nie ma plików mp3: dzwonek przy trafieniu, brzęczyk przy błędzie, werbel przy przejęciu, fanfary, tykanie ostatnich 5 sekund. Przycisk 🔊 w prawym dolnym rogu wycisza grę.

**Muzyka w tle** (🎵) to trzy oryginalne, zapętlone utwory generowane w przeglądarce: luźny groove w poczekalni, cichy podkład w trakcie rundy i napięty utwór w finale. Przy zmianie etapu przechodzą płynnie jeden w drugi i ściszają się, gdy mówi prowadzący. Tak jak głos, domyślnie grają tylko u hosta.

**Głos prowadzącego** (🗣️) korzysta z syntezy mowy w przeglądarce po polsku. Zapowiada rundy i kategorie, komentuje odpowiedzi („Jest!”, „Nie ma takiej odpowiedzi!”), przejęcia i finał. Domyślnie mówi tylko u hosta, żeby przy grze w jednym pokoju nie gadało kilka telefonów naraz. Każdy może go włączyć lub wyłączyć u siebie. Brzmienie głosu zależy od systemu: najlepiej wypada w Chrome i Edge.

## Struktura

```
server.js              serwer HTTP + Socket.io, pokoje, kody, kod QR (/qr/KOD)
game.js                cała logika rundy (klasa Room), niezależna od sieci
matcher.js             dopasowywanie odpowiedzi: wielkość liter, polskie znaki, literówki, aliasy
data/packs.json        paczki kategorii (każda: id, nazwa, emoji, lista kategorii)
public/fonts/          czcionki Rubik i VT323 (licencja SIL OFL), bez zależności od Google Fonts
public/                klient: index.html, style.css, app.js, sound.js (dźwięki), fx.js (efekty), voice.js (głos prowadzącego), music.js (muzyka)
test/                  testy logiki (node --test)
```

## Dodawanie kategorii

Dopisz kategorię do wybranej paczki w `data/packs.json` (do tablicy `categories`). Możesz też dodać całą nową paczkę: `{ "id": "moja", "name": "Moja paczka", "emoji": "⭐", "categories": [...] }`. Format kategorii:

```json
{ "name": "Coś, co jest w piórniku", "answers": [
  { "text": "Długopis", "points": 30, "aliases": ["dlugopisy"] },
  { "text": "Ołówek",   "points": 25, "aliases": [] }
]}
```

`aliases` to inne formy tej samej odpowiedzi (odmiana, synonimy). Polskich znaków nie trzeba w nich powtarzać, bo „maslo” i „masło” są traktowane tak samo. Drobne literówki gra wyłapuje sama.

> Punkty w startowych kategoriach są **szacunkowe**, a nie z prawdziwej ankiety. Po rozgrywkach możesz je poprawiać. Najprościej zbierać odpowiedzi graczy i co jakiś czas przeliczać ranking.

## Pomysły na dalszy rozwój

- Ekran „TV”: osobny widok samej tablicy na duży ekran (jak w grze dla par).
- Generowanie kategorii przez AI albo z ankiet wypełnianych przez graczy.
- Dźwięki (gong przy błędzie, dzwonek przy trafieniu).
- Runda finałowa jak w prawdziwej Familiadzie (5 pytań, 200 pkt).
- Panel hosta do zatwierdzania spornych odpowiedzi („Uznaj”).
