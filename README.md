# Cinema liber

Aplicație pentru laptop. Pui filme de pe calculatorul tău, ele rămân pe serverul tău și se văd doar prin adresa ta `.onion`. Fără conturi, fără jurnale, fără server de la altcineva.

## Cum funcționează

- Aplicația are două părți: **Filmele mele** (adaugi, ștergi, pornești serverul) și **Vizionează** (deschizi o adresă .onion).
- Când pornești serverul, aplicația pornește Tor și îți creează adresa `.onion`. Cine are adresa poate vedea filmele, în aplicație sau în Tor Browser.
- Prin `.onion` se pot doar **vedea** filmele. Adăugarea și ștergerea se pot face numai din aplicația ta.
- Laptopul trebuie să fie pornit și conectat la internet cât timp vrei ca filmele să fie accesibile.

## Instalare (o singură dată)

1. Instalează [Node.js](https://nodejs.org) (versiunea LTS).
2. În acest folder: `npm install`
3. **Tor:** descarcă „Tor Expert Bundle” de pe torproject.org/download/tor și pune conținutul folderului `tor/` din arhivă într-un folder `tor/` lângă `main.js` (trebuie să existe `tor/tor.exe` pe Windows sau `tor/tor` pe Linux/Mac). Alternativ, dacă ai deja `tor` instalat în sistem, aplicația îl găsește singură.
4. Pornește: `npm start`

## Folosire

1. **Filmele mele** → completezi titlul și descrierea → „Alege fișierul și adaugă”.
2. „Pornește serverul” → aștepți → apare adresa ta `.onion` → o copiezi și o dai cui vrei.
3. Cine vrea să vadă: în aplicație, la **Vizionează**, lipește adresa. Sau o deschide în Tor Browser.

Formate acceptate: `.mp4`, `.webm`, `.m4v`, `.ogv`. Pentru alt format:

```
ffmpeg -i original.mkv -c:v libx264 -crf 23 -preset slow -c:a aac -b:a 128k -movflags +faststart film.mp4
```

## Pe un server (VPS), fără interfață

```
CINEMA_DATA=/var/lib/cinema node src/cli.js add film.mp4 "Titlu" "Descriere"
CINEMA_DATA=/var/lib/cinema node src/cli.js serve
```

Serverul rămâne pornit și fără laptopul tău. Pune binarul `tor` în folderul `tor/` sau instalează-l cu `apt install tor`.

## Teste

`npm test` verifică biblioteca de filme, serverul (derulare video, căi interzise, doar citire) și configurarea Tor.

## Ce protejează și ce nu

**Protejează:**
- Adresa IP a serverului tău nu apare nicăieri: traficul trece prin Tor.
- Serverul ascultă doar pe `127.0.0.1`; singura intrare din afară e serviciul `.onion`.
- Nicio jurnalizare, nicio statistică, nicio resursă de la alt domeniu.
- Fereastra de vizionare din aplicație refuză orice adresă care nu e `.onion`.

**Nu protejează:**
- Dacă cineva îți ia cheia serviciului, poate prelua adresa. Ea stă în folderul `tor/onion/` din datele aplicației (Windows: `%APPDATA%\cinema-liber`, Linux: `~/.config/cinema-liber`, Mac: `~/Library/Application Support/cinema-liber`; pe server: `$CINEMA_DATA/tor/onion`). Păstrează-l privat și fă o copie de siguranță: dacă îl pierzi, adresa se schimbă.
- Fereastra de vizionare din aplicație nu e Tor Browser, deci „amprenta” browserului e diferită de a celorlalți utilizatori Tor. Pentru anonimitate maximă la vizionare, folosește Tor Browser cu adresa `.onion`.
- Un calculator compromis, sau greșeli ale utilizatorului, nu pot fi acoperite de nicio aplicație.
- Tor încetinește imaginea: folosește filme 720p.

## Ce nu a fost încă încercat

Testele automate rulează doar fără Tor. Pornirea reală a Tor și deschiderea adresei `.onion` se verifică prima dată la tine, cu `npm start`.
