# Plánovač bytu (3D)

Webová aplikace pro návrh rozmístění nábytku v bytě – TypeScript + Three.js + Vite.
Nahrazuje původní 2D aplikaci ve složce `../old-web` a umí načíst její projekty.

## Spuštění

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm test         # unit testy (geometrie, převod starých projektů)
npm run build    # produkční build do dist/
```

Dev server (a `npm run preview`) zpřístupňuje složku `../projects` – v aplikaci
(záložka **Projekt → Složka projects**) jde projekty načítat a ukládat přímo do ní.

## Co umí

- **Celý byt v jednom souřadném systému** – místnosti (obdélník, L, U nebo libovolný
  mnohoúhelník přes tabulku bodů), výška stropu, tloušťka zdí (i pro každou stěnu zvlášť),
  stěna „bez zdi“ pro otevřené prostory.
- Místnosti se v režimu **Přesouvat → Místnosti** tahají myší a přichytávají k sousedním
  tak, aby mezera odpovídala tloušťce zdi; nábytek uvnitř se posouvá s nimi.
- **Podklad** – obrázek půdorysu se zadanou skutečnou šířkou, podle kterého se byt obkreslí.
- **Dveře** (šířka, výška, panty vlevo/vpravo, otevírání dovnitř/ven) – kliknutím ve 3D se
  otevřou/zavřou. **Okna** (šířka, výška, parapet). Otvor prořízne i zeď sousední místnosti.
- **Nábytek** z katalogu (převzatý ze staré aplikace, doplněné výšky) nebo **vlastní** –
  rozměry, výška od podlahy, tvar (kvádr, válec, L), barva, textura (dřevo, látka, dlažba,
  mramor, kov nebo vlastní obrázek). Vlastní kusy lze uložit do katalogu projektu.
- **Přesun ve 3D** tažením myší, šipkami, otáčení `R`/`Q`/`E`.
  - **Zamčený** předmět nejde vysunout mimo zdi (klouže podél stěny).
  - **Odemčený** může ven – část mimo místnost se zobrazí červeně a v panelu je její plocha.
- Barvy: podlaha šedá, zdi bílé, okna modrá (dají se změnit v nastavení projektu).
- **Pohled 3D / shora**, stěny plné / průsvitné / nízké / skryté, popisky místností a nábytku.
- **Pohyb kamery** klávesami `W` `A` `S` `D` (mezerník / `C` nahoru / dolů, `Shift` rychleji);
  myší: levé tlačítko otáčí, pravé posouvá, kolečko zoom.
- **Snímky**: aktuální pohled (PNG), **půdorys s měřítkem** celého bytu nebo jedné
  místnosti (pravítka v metrech, měřítko, rozměry a plochy místností, rozměry nábytku).
- Ukládání do JSON (stažení / otevření souboru / složka `projects`), automatická záloha
  do `localStorage`, zpět/znovu (`Ctrl+Z` / `Ctrl+Y`).

## Starý formát

Soubory ze `old-web` (pole projektů s `list` místností) se při otevření automaticky převedou.
Staré místnosti neměly vzájemnou polohu, proto se rozmístí vedle sebe – stačí je přetáhnout
podle půdorysu a uložit (nový formát má `"version": 2`). Původní soubor se nepřepíše, dokud
ho výslovně nezvolíte jako cíl uložení.

## Struktura

- `src/model` – datový model, geometrie (zdi, otvory, kolize se zdmi), převod starého formátu, store s undo
- `src/scene` – Three.js scéna, stavba meshů, textury, snímky/půdorys
- `src/ui` – panely (projekt, místnosti, nábytek, vlastnosti), lišta, akce
- `src/io` – soubory a API složky `projects`

## Nasazení

- `npm run upload` (ve složce `web/`) – build a nahrání `dist/` na FTP do `/www/subdom/app/flat-designer-3d/` = https://app.makuderovi.cz/flat-designer-3d/
- balíček [`wedos-upload`](https://github.com/LorDOniX/wedos-upload), cíl v `package.json` pod klíčem `wedosUpload`, přístup na FTP v proměnných prostředí `WEDOS_FTP_HOST`, `WEDOS_FTP_USER`, `WEDOS_FTP_PASSWORD`
- nahrávají se jen změněné soubory (stav serveru v `build-data/upload.json`, patří do gitu); `npx wedos-upload --dry-run` vypíše změny, `--full` nahraje vše
- API složky projektů (`api/projects`, `../projects`) má jen dev/preview server, na webu se projekty ukládají a načítají jako soubory
