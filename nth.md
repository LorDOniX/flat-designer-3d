# Nice to have – další možná práce

Seznam nápadů a známých omezení aktuální verze (`web/`). Seřazeno zhruba podle přínosu.

## 1. Kreslení bytu podle půdorysu
- **Kreslení místností myší** – klikáním bodů do pohledu shora (polyline), přitahování k mřížce a k rohům ostatních místností.
- **Tažení vrcholů a stěn ve 3D / shora** – teď jdou body upravit jen v tabulce v pravém panelu.
- **Kalibrace podkladu dvěma body** – kliknout na dva body na obrázku a zadat jejich skutečnou vzdálenost; plus otočení podkladu.
- **Sdílené zdi** – teď má každá místnost vlastní zdi; u sousedních místností se zdi překrývají (zdvojené plochy, občas probliknutí). Lepší model: graf zdí (uzly + segmenty), místnosti jako oblasti mezi nimi.
- **Rozmístění převedených starých projektů** – staré místnosti nemají vzájemnou polohu; šlo by nabídnout průvodce „polož místnost k místnosti“ přes dveře, které spolu sousedí.

## 2. Varianty rozmístění
- Stará aplikace měla v projektu více „listů“ (variant) na místnost. Nový formát má jednu sadu nábytku.
- Přidat **varianty / scénáře** (např. „Ložnice – varianta A/B“), přepínání a porovnání vedle sebe, kopírování nábytku mezi variantami.

## 3. Práce s nábytkem
- **Gizmo pro otáčení** myší (kruh kolem vybraného předmětu), nejen klávesy R/Q/E.
- **Přichytávání ke zdi a k jinému nábytku** (zarovnání hran, „přitisknout ke zdi“).
- **Kolize mezi kusy nábytku** – varování / zvýraznění, když se překrývají (podobně jako červená část mimo zdi).
- **Vzdálenosti ke zdem** – kóty od vybraného předmětu k nejbližším stěnám (průchody, místo na otevření dveří/šuplíků).
- **Hromadný výběr** (Shift+klik, výběr obdélníkem), seskupení, posun skupiny.
- **Prostor pro otevření** – u skříní, myčky, trouby zobrazit plochu potřebnou na otevření dvířek.
- **Import 3D modelů (glTF/GLB)** místo kvádrů; náhledy v katalogu.
- Více tvarů (U, zaoblené rohy, stůl s nohama), skládání předmětu z více dílů.
- Rozšířit katalog, import katalogu z CSV / e-shopu (rozměry + odkaz + cena), **součet ceny** vybavení.

## 4. Dveře a okna
- Dvoukřídlé, posuvné, balkonové dveře, prosklené dveře, zárubně.
- Otevírání oken (sklopné / otevírací) a jejich prostor.
- Tažení dveří / oken po zdi myší.
- Kontrola, že se otevřené dveře nesrazí s nábytkem.

## 5. Vizualizace
- **Režim procházky z pohledu člověka** – výška očí ~1,6 m, otáčení myší (pointer lock), kolize se zdmi, procházení dveřmi.
- Strop (volitelně), světla v místnostech, den/noc, lepší stíny a ambient occlusion.
- Barva / tapeta / obklad pro každou stěnu zvlášť, sokly, podlahové lišty.
- Automatické zprůhlednění jen zdí mezi kamerou a místností (místo všech zdí).
- Kóty místností přímo ve 3D / v pohledu shora.

## 6. Export a sdílení
- **Export do PDF v měřítku** (1:50, 1:100) pro tisk, s kótami a legendou.
- Export seznamu nábytku (CSV) s rozměry a odkazy.
- Snímek ve vyšším rozlišení / s průhledným pozadím, série snímků všech místností najednou.
- Sdílení projektu odkazem (backend nebo export do jednoho souboru včetně obrázků).

## 7. Ukládání a data
- `localStorage` má limit ~5 MB – s obrázky (podklad, textury) se může zaplnit → přejít na **IndexedDB**.
- Historie verzí projektu ve složce `projects` (záloha před přepsáním).
- Samostatný server pro nasazení mimo Vite dev server (API složky `projects` je teď jen v `npm run dev` / `npm run preview`).
- Validace JSON (schéma), migrace mezi verzemi formátu.

## 8. Ovládání a UI
- Podpora dotyku / tabletu (tažení prstem, gesta).
- Kontextové menu na pravé tlačítko (smazat, otočit, duplikovat, zamknout).
- Přepínání otevření dveří by nemuselo zapisovat do historie Zpět/Znovu.
- Uložení stavu pohledu (kamera, režim zdí) do projektu.
- Konfigurovatelná mřížka (krok, počátek v rohu místnosti).

## 9. Technický dluh
- Při změně místnosti se přestaví všechny místnosti – u velkých projektů inkrementální přestavba.
- Rozdělení bundlu (three.js ~600 kB), lazy-load exportů.
- E2E testy UI (Playwright): tažení nábytku, zámek, dveře, export.
- Další unit testy: nekonvexní místnosti, skryté stěny, otvory na hranách stěn, převod všech starých projektů.
