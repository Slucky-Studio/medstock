# MEDSTOCK — istruzioni per Claude Code

PWA personale offline-first per l'inventario di un armadio domestico (iPhone XS Max, iOS 18.7).

## Documenti di riferimento (LOCALI, non nel repository)

Leggi integralmente, nella cartella `private/` (esclusa da git):

- `private/MEDSTOCK_Handoff_Claude_Code_2026-12-18_v1.5.md` — requisiti, vincoli, dati, decisioni.
- `private/MEDSTOCK_Architettura_v1.0.md` — architettura e piano a fasi **approvati dall'utente** il 18/12/2026.

Se mancano, fermati e chiedili all'utente.

## Regole non negoziabili

1. **Repository pubblico**: non committare MAI catalogo, codici reali dei prodotti, backup, nomi dei prodotti dell'utente o qualsiasi dato del contenuto di `private/`. I test usano solo codici **sintetici** (decisione dell'utente). Prima di ogni commit controlla `git diff --cached` per dati privati.
2. **Notion**: sola lettura. L'app non comunica con Notion; il catalogo arriva come file JSON importato. Mai modificare Notion senza autorizzazione esplicita dell'utente per quella modifica.
3. **Movimenti immutabili**: nessuna API di modifica/cancellazione dei movimenti. Correzioni = nuovi movimenti di rettifica. Giacenza ricostruibile dai movimenti.
4. **Scarico oltre la giacenza del lotto: bloccato**, con proposta di altro lotto o rettifica (decisione dell'utente).
5. Nessun servizio esterno, analytics, CDN o font remoto. Tutto incluso nell'app; il `.wasm` dello scanner deve essere servito dall'app e messo in precache.
6. Navigazione **senza cambiare URL/hash** (bug noti della fotocamera nelle PWA iOS).
7. Non inventare codici, REF, quantità per confezione, scadenze. Non convertire fabbisogni in giacenze.
8. Lavora per fasi (architettura §10): alla fine di ogni fase fermati, spiega come verificarla sull'iPhone e attendi l'ok dell'utente.
9. Comunica con l'utente in italiano, in modo semplice.

## Stack approvato

React + TypeScript (strict) + Vite, vite-plugin-pwa, IndexedDB con Dexie.js, zxing-wasm (reader) in Web Worker, GitHub Actions → GitHub Pages (organizzazione `Slucky-Studio`, repo `medstock`). Verifica le licenze al momento dell'installazione.

## Stato attuale (23/12/2026, versione 0.12.0)

Fasi 0–5 completate e verificate dall'utente sull'iPhone, più la grafica "stile A" approvata (bozzetti nel canvas di design dell'utente):
- dominio (`src/domain/`): codici (GTIN, AIC, GS1 anche in forma "(01)…", PZN), giacenza, FEFO, conversioni, catalogo, backup, stati (rosso < minima, giallo ≤ 1,5 × minima, scadenza entro 30 giorni), ricerca tollerante;
- storage Dexie v4 (kits): catalogo, lotti, movimenti immutabili, cache giacenze, scorte minime, impostazioni (tema scuro/chiaro/auto, sfondo, nome);
- UI: Home con stato e ripiani, Prodotti a mattonelle con anello, scheda prodotto, carico/scarico/inventario/correzione, storico con filtri, impostazioni, backup e ripristino;
- fase 6 fatta (da verificare sull'iPhone): Carica/Scarica aprono la fotocamera (`ScanFlow` + `CameraView`), le scansioni si sommano (`domain/stock/scan.ts`), lotto/scadenza dai GS1 precompilano il modulo; "Scegli dalla lista" resta; Scansiona in Home apre la scheda; la pagina di prova tecnica è in Impostazioni;
- filtri di Prodotti riordinabili (tieni premuto e trascina), ordine in `settings.chipOrder`;
- "Aggiungi/Cambia lotto e scadenza" nella scheda (`assignLot`): due correzioni nella stessa transazione, i movimenti restano immutabili;
- nomi dei materiali modificabili da Impostazioni (`renameProduct`, `NamesList`): `name` è quello scelto, `catalogName` quello del catalogo (c'è solo se diverso e viene aggiornato dalle importazioni);
- Storico: ogni carico o scarico si annulla toccandolo (`undoKit` per i gruppi, `undoMovement` per i singoli), sempre con movimenti di correzione; inventario e correzioni no;
- nomi mostrati (24/12/2026, scelta dell'utente): i kit si chiamano "Scarichi rapidi", le consegne "Carichi rapidi"; nel codice restano kit e delivery;
- kit pronti (`domain/stock/kit.ts`, `kitRepo`, `KitRun`, `KitManage`): Scarica → Kit pronti toglie N kit in una transazione (tutto o niente, FEFO, lotti scaduti esclusi); movimenti con `groupId`/`groupLabel`, annullamento con rettifiche; i kit si importano da file privato `medstock-kit-*.json` (mai nel repo);
- consegne abituali = righe della tabella `kits` con `type: "carico"` (`DeliveryRun`): Carica → Consegne → card (`KitPick`, comune ai kit); il tasto "Consegna abituale" nel carico di un prodotto usa la quantità di quella consegna;
- assistente "Medi" (nome e icona scelti dall'utente il 23/12/2026; ogni risposta = frase + righe materiale, in azzurro solo ciò che risponde alla domanda), Medi è una schermata della pila e ogni risposta ne apre un'altra sopra (gesto indietro → frasi pronte; dopo Conferma si torna lì con un avviso, l'annullamento è solo nello Storico), frasi pronte modificabili in `meta.presets` (`presets.ts`, `presetRepo`, `PresetList`); comandi a voce (fase 8, ramo `voce`, approvati e pubblicati il 24/12/2026): `domain/voice/` è l'interprete puro (testo + catalogo → proposta, non salva nulla; vocabolario in `words.ts`; ogni frase non capita va aggiunta a `tests/voice-phrases.test.ts`), `VoicePanel` usa la dettatura della tastiera in una `textarea` non controllata, `voiceRepo.saveVoice` registra tutto o niente con `recordMovement` (`source: "voce"`); consegne e kit salvati si richiamano a voce (`kitCommand`, `kitDraft`): righe da rivedere, poi `saveVoice` con il nome della consegna; soprannomi nella tabella `nicknames` (Dexie v5, facoltativa nei backup);
- da fare: codici di garze e salviette, da collegare quando l'utente li manda;
- fotocamera: si spegne uscendo dalla schermata (decisione dell'utente del 22/12/2026: provata e scartata la pausa di 5 minuti, che lasciava acceso l'indicatore di iOS); iOS quindi può richiedere il permesso;
- prossima: rifiniture fase 7.
- Le icone dei materiali arrivano dal campo `icon` del file catalogo (privato), mai dal codice.

## Comandi

- `npm run test:domain` — test del dominio
- `npm run typecheck:domain` — controllo tipi del dominio (richiede `@types/node`)
