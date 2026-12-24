/** Vocabolario dei comandi a voce: verbi, parole di contorno e sinonimi. Per insegnare una parola nuova basta aggiungerla qui. */
const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

/** Articoli, preposizioni e simili: mai parte utile di un nome. */
export const STOP = set(`di d del dello della dei degli delle dell il lo la i gli le l da dal dallo dalla dai dagli dalle dall in nel nella nello nei nelle nell negli
  su sul sulla sui sulle per con a ad al alla ai alle allo agli all e ed o che mi me ne ho hai ha abbiamo avete hanno avevo aveva sono siamo c ci ce si te ti vi anche ancora ok okay allora poi altro altra altri altre
  armadio armadietto magazzino inventario scorta scorte oggi ora adesso nuovo nuova nuovi nuove favore piacere grazie circa quasi mio mia miei mie nostro nostra questo questa questi queste quello quella quelli quelle`);

/** Parole di contorno: ignorate, a meno che compaiano nel nome (o soprannome) di un prodotto. */
export const FILLER = set(`stato stata stati state essere era erano sia messo messa messi messe mettere metti metto via vorrei voglio vogliamo devo dovrei dobbiamo dovevo puoi potresti posso segna segnare segnami segnati segno registra registrare registrami registro
  scrivi annota memorizza nota fai fare fatto fatta fatti fatte faccio facciamo fammi solo soltanto appena gia pure ieri stamattina stamani stasera stanotte mattina pomeriggio sera notte ieri prima dopo subito poco fa tempo ultimo ultima ultimi ultime
  ciao salve buongiorno buonasera ehi ehm eh mah boh beh be insomma cioe diciamo praticamente tipo senti ascolta medstock app claude siri gentilmente
  medicazione medicazioni medicare terapia cura paziente mamma papa nonna nonno fratello sorella zia zio marito moglie figlio figlia infermiere infermiera dottore medico ospedale farmacia corriere negozio casa camera cassetto ripiano scaffale mensola stanza bagno
  totale totali tutto tutta tutti tutte intero intera materiale materiali prodotto prodotti roba cosa cose articolo articoli quantita numero unita pezzo pezzi disponibile disponibili dentro fuori qui qua li la sopra sotto posto giorno giorni settimana settimane mese mesi volta volte
  bisogno serve servono servito servita serviti servite servira stesso stessa vecchio vecchia vecchi vecchie sbaglio errore ben bene male molto molti molte tanto tante tanti troppo piu meno po qualche alcuni alcune ulteriori ulteriore rispettivamente insieme inoltre oltre pero ma perche quindi cosi
  sai sapere dire dimmi dirmi controlla controllare controllami verifica verificare guarda guardare vedi vedere mostra mostrami mostrare elenca cerca cercami trova trovami informazioni situazione giacenza giacenze resta restano restato restata restati restate rimane rimangono rimasto rimasta rimasti rimaste avanza avanzano avanzato avanzate avanzati
  finito finita finiti finite finisco finiscono qual quale quali quanto quanta quanti quante sta stanno stiamo stai avere abbia va vanno viene vengono esatto precisamente esattamente si no tirato tirata tirati tirate tirare tiro dato data dati date dare basta bastano bastera finendo esaurendo come dici dice dite detto mandato lasciato spedito lista elenco inventario completo completa usando dura durano durare servirebbe servirebbero servivano serviva medicinale medicinali medicina medicine farmaco farmaci presidio presidi aperto aperta aperti aperte apro apri contato contate contati contata conto correggi correggere rettifica momento attualmente spostato spostata spostati spostate mezzo mezza bastante sufficienti sufficiente ricordo ricordami ricorda rapido rapidi rapida mensile settimanale quindicinale abituale solita solito medica medico sanitaria sanitario finalmente uso utilizzo consumo scarico carico`);

/** Uscite dall'armadio. */
export const OUT = new RegExp("^(?:" + [
  "pres[oaei]", "prend(?:o|i|e|a|ono|ere|iamo|ete|imi|ine|endo)", "tolt[oaei]", "togli(?:e|ere|amo|mi|ne|ete|endo)?|toglimene", "tolgo", "usat[oaei]", "us(?:o|a|i|are|iamo|ando|ato)", "utilizzat[oaei]", "utilizz(?:o|a|i|are|iamo|ando)", "riutilizzat[oaei]",
  "consumat[oaei]", "consum(?:o|a|i|are|iamo|ando)", "adoperat[oaei]", "adoper(?:o|a|are|ando)", "impiegat[oaei]", "impieg(?:o|a|are|ando)", "scaric(?:a|o|hi|are|hiamo|ami|ane|ando|at[oaei])", "lev(?:a|o|i|are|iamo|ami|at[oaei])",
  "rimuov(?:i|o|e|ere|iamo)", "rimoss[oaei]", "butt(?:a|o|i|are|iamo|ane|at[oaei])", "gett(?:a|o|are|at[oaei])", "scart(?:a|o|are|at[oaei])", "sprecat[oaei]", "pers[oaei]", "rott[oaei]", "cadut[oaei]", "elimin(?:a|o|are|at[oaei])",
  "sottra(?:i|rre|ggo)", "sottratt[oaei]", "detra(?:i|rre)", "detratt[oaei]", "scal(?:a|o|are|ami|ane|at[oaei])", "diminui(?:sci|re|sco)", "riduci", "prelev(?:a|o|are|at[oaei])", "estra(?:i|rre)", "estratt[oaei]", "uscit[oaei]", "esce", "escono",
  "applicat[oaei]", "applic(?:o|a|are)", "attaccat[oaei]", "attacc(?:o|a|are)", "cambiat[oaei]", "cambi(?:o|a|are)", "sostituit[oaei]", "sostitui(?:to|re|sco)", "infus[oaei]", "iniettat[oaei]", "somministrat[oaei]", "montat[oaei]", "collegat[oaei]",
  "medicat[oaei]", "preparat[oaei]", "prepar(?:o|a|are|iamo|ando)", "regalat[oaei]", "prestat[oaei]", "cedut[oaei]", "servit[oaei]", "spes[oaei]", "mangiat[oaei]",
].join("|") + ")$");

/** Entrate nell'armadio. */
export const IN = new RegExp("^(?:" + [
  "aggiung(?:i|o|e|ere|iamo|imi|ici|ine|endo)|aggiungercene", "aggiunt[oaei]", "caric(?:a|o|hi|are|hiamo|ami|ane|ando|at[oaei])", "ricaric(?:a|o|are|at[oaei])", "arrivat[oaei]", "arriva(?:no|ta)?", "ricevut[oaei]", "ricev(?:o|iamo)", "comprat[oaei]", "compro", "acquistat[oaei]", 
  "consegnat[oaei]", "consegna", "recapitat[oaei]", "portat[oaei]", "inseri(?:sci|sco|re|t[oaei]|amo)", "entrat[oaei]", "entrano", "entra", "rifornit[oaei]", "riforni(?:sci|re|sco)", "ritirat[oaei]", "increment(?:a|are|o)", "aument(?:a|are|o|at[oaei])",
  "depositat[oaei]", "deposita", "ripost[oaei]", "ripon(?:i|go|ere)", "rimess[oaei]", "rimett(?:i|o|ere)", "reintegr(?:a|o|are|at[oaei])", "recuperat[oaei]", "sistemat[oaei]", "immagazzinat[oaei]", "stoccat[oaei]", "scortat[oaei]",
].join("|") + ")$");

/** Verbi che da soli non dicono se il materiale entra o esce ("ho messo", "ho aperto"): si chiede. */
export const NEUTRAL = /^(mess[oaei]|metti|metto|mettere|apert[oaei]|apr[oi]|aprire|spostat[oaei]|sposta)$/;

/** Diminutivi e modi equivalenti di chiamare lo stesso oggetto. */
export const SYNONYMS: ReadonlyArray<ReadonlySet<string>> = [
  "garz garzin", "siring siringhett siringhin siringon", "ag aghett aghin agocannul", "cerott cerottin cerotton", "deflussor deflussorin", "tapp tappin tappett", "rubinett rubinettin",
  "guant guantin", "salviett salviettin", "bend bendin bendagg", "plac placchett", "sacc sacchett", "flacon flaconcin", "fial fialett", "disinfettant antisettic", "fisiologic salin", "piastr piastrin",
].map((s) => set(s));

/** Nomi vicini ma non sicuri: servono solo a proporre delle scelte, mai a decidere. */
export const RELATED: ReadonlyArray<ReadonlySet<string>> = [
  "fleb deflussor fisiologic infusion gocciolator lin tub tubicin regolator set", "acqu soluzion fisiologic salin sod clorur", "compress tampon garz", "pellicol medicazion cerott film nastr adesiv scotch",
  "fazzolett pann salviett", "bust sacc sacchett borsin", "plac piastr flang adesiv", "tapp cappucc connettor", "fasc bend", "rotol nastr bend cerott", "crem pomat past unguent gel", "spruzzin spray", "catet port ag", "alcol disinfettant clorexidin iodi",
].map((s) => set(s));
