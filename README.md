# Hvězdný otisk

Statická webová aplikace: ze zadaného místa (zeměpisná šířka, délka, nadmořská výška) a času vykreslí mapu oblohy s jasnými hvězdami, planetami, Sluncem a Měsícem (včetně fáze). Kombinace map + údajů (místní hvězdný čas, zenit, polohy těles) jednoznačně určuje jeden bod v čase a prostoru.

## Spuštění

Stačí otevřít `index.html` v prohlížeči (funguje i z `file://`, bez serveru a bez sítě – kromě vyhledávání míst).
Případně: `python3 -m http.server` a otevřít http://localhost:8000.

## Funkce

- vyhledání místa (OpenStreetMap Nominatim), vlastní poloha, ruční souřadnice (desetinně i 50°05'15"N)
- datum a čas v libovolném časovém pásmu IANA (správně řeší letní čas), rychlé posuny času
- stereografická projekce horizontu: zenit ve středu, sever nahoře, východ vlevo
- hvězdy do 5,5 mag s barvou podle B−V, obrazce a české názvy souhvězdí, ekliptika, rovník, síť
- tabulka Slunce, Měsíce a planet (výška, azimut, RA/Dec J2000, magnituda, souhvězdí)
- nastavitelná hustota sítě (krok výšky 5–45°, krok azimutu 5–90°) s popisky stupňů
- odkaz se stavem v URL (`#lat=…&lon=…&t=…`)
- export PNG (2400 px) a SVG s popiskem místa a času; SVG má každý typ objektu v samostatné vrstvě
  (pozadí, síť, rovník, ekliptika, obrazce souhvězdí, hvězdy, planety, Slunce, Měsíc, popisky zvlášť pro síť / souhvězdí / hvězdy / tělesa,
  obzor, popis) – v Inkscape i Illustratoru se zobrazí jako vrstvy. SVG vzniká stejným kódem jako mapa na obrazovce (`js/svgctx.js`).
- styly mapy:
  - **Výchozí** – barevná mapa na tmavém pozadí
  - **CNC gravírování** – jen tahy jedné barvy a jednotné tloušťky (nastavitelná v mm), hvězdy jako hvězdička * s velikostí podle jasnosti,
    planety jako kružnice, Měsíc jako obrys s terminátorem a šrafovanou neosvětlenou částí, Slunce s paprsky.
    Text je převeden na čáry jednotahovým písmem Hershey Sans (česká diakritika se skládá, `js/strokefont.js`).
    SVG má fyzické rozměry v mm, žádné výplně, `<text>`, `clip-path`, `stroke-dasharray` ani transformace – ořez obzorem
    i přerušované čáry jsou spočítané geometricky, takže soubor jde rovnou do CAM.

## Režim pro budoucí civilizaci

Volba **Pro budoucí civilizaci** přidá pod mapu desku, ze které jde okamžik i místo zpětně dopočítat bez znalosti
našich hodin, kalendáře, jazyka a zeměpisných konvencí. Stačí umět spočítat pohyby těles.

- **Okamžik** nesou polohy Slunce, Měsíce a planet. Měsíc se mezi hvězdami posune asi o 0,55″ za sekundu, takže určí čas.
- **Místo** nesou výšky a azimuty referenčních hvězd (vybírají se nejjasnější hvězdy nad 10° rozprostřené po obloze,
  na mapě jsou v kroužku s písmenem) a volitelný **profil obzoru**.
- **Úhlové vzdálenosti od Měsíce** nezávisí na žádné souřadnicové soustavě (metoda lunárních vzdáleností).
- **Klíč** na desce vysvětluje číslice (počet teček), desetinnou čárku, úhel (kruh = 360), výšku (nad rovinou kolmou
  k olovnici, záporná pod obzorem), azimut (od nebeského pólu přes východ, kde tělesa vycházejí) a číslování planet
  podle pořadí od Slunce se Zemí označenou šipkou. Na mapě je vyznačen nebeský pól a směr otáčení oblohy.
- Všechny úhly jsou **geometrické, topocentrické a bez atmosférické refrakce** (ta závisí na počasí). V tomto režimu se
  proto bez refrakce kreslí i mapa.
- Referenční hvězdy mají přesnou zdánlivou polohu: vlastní pohyb (u Arcturu je to od roku 2000 asi 1′), roční paralaxa
  a roční i denní aberace. Shoda s Astronomy Engine je na 0,1″.
- ΔT pro roky 1972–2035 se bere z přestupných sekund (TT = UTC + (TAI − UTC) + 32,184 s), protože polynom Astronomy Engine
  dává pro rok 2026 asi o 6 s víc. Rozdíl UT1 − UTC (< 0,9 s, v délce < 300 m) se zanedbává.

Zpětný výpočet z hodnot zaokrouhlených na desce (Praha, 8 hvězd, řešení metodou nejmenších čtverců stejným modelem):

| Desetinná místa | Čas | Šířka | Délka |
|---|---|---|---|
| 2 | ~7 s | ~40 m | ~2 km |
| 3 | ~0,3 s | ~2 m | ~75 m |
| 4 | ~0,04 s | ~1 m | ~12 m |

Pro luštitele, který nezná historii rotace Země, je délka nejistá o stovky km (nepravidelné zpomalování Země za 1000 let).
Šířku ani okamžik to neovlivní. Proto je dobré zadat profil obzoru: silueta hor vydrží tisíce let a spolu se šířkou
určí místo. Profil se zadává jako dvojice „azimut výška“ ve stupních, ideálně geometrická výška (bez refrakce).

## Přesnost

Polohy počítá [Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1.19 (vendor/, MIT): precese, nutace, aberace,
topocentrická paralaxa (důležitá u Měsíce) a atmosférická refrakce. Planety a Měsíc odpovídají JPL řádově na úrovni úhlové minuty.
Vlastní pohyb hvězd se nezapočítává (katalog J2000), což je pro mapu zanedbatelné v rozmezí několika století.

## Data

`js/data.js` se generuje z katalogů [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3, `data-src/`):

```
python3 tools/build_data.py 5.5   # mezní magnituda
```

`js/refstars.js` (referenční hvězdy s vlastními pohyby a paralaxami) se generuje z databáze
[HYG v3.8](https://github.com/astronexus/HYG-Database) (CC BY-SA 4.0, data Hipparcos) přes podmnožinu `data-src/refstars.csv`:

```
python3 tools/build_refstars.py [cesta/k/hyg_v38.csv.gz]   # bez argumentu se staví z data-src/refstars.csv
```

`js/font.js` (jednotahové písmo) se generuje z [hersheytext](https://github.com/techninja/hersheytext) (MIT, `data-src/hersheytext.json`):

```
python3 tools/build_font.py
```
