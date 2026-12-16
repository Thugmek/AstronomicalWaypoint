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

## Přesnost

Polohy počítá [Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1.19 (vendor/, MIT): precese, nutace, aberace,
topocentrická paralaxa (důležitá u Měsíce) a atmosférická refrakce. Planety a Měsíc odpovídají JPL řádově na úrovni úhlové minuty.
Vlastní pohyb hvězd se nezapočítává (katalog J2000), což je pro mapu zanedbatelné v rozmezí několika století.

## Data

`js/data.js` se generuje z katalogů [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3, `data-src/`):

```
python3 tools/build_data.py 5.5   # mezní magnituda
```

`js/font.js` (jednotahové písmo) se generuje z [hersheytext](https://github.com/techninja/hersheytext) (MIT, `data-src/hersheytext.json`):

```
python3 tools/build_font.py
```
