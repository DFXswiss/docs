# Il wallet passkey di DFX: chiavi, sicurezza e limiti

Questa pagina spiega come funziona il wallet passkey all’indirizzo `app.dfx.swiss/wallet`: dove si trovano le sue
chiavi, come sono protette, come il wallet è legato a DFX e dove finisce la sua protezione. Descrive la versione di
produzione indicata in [Base di questa pagina](#base-di-questa-pagina). I dettagli tecnici sono riassunti alla fine.

## Panoramica

Il wallet passkey fa parte dell’app DFX e funziona nel browser. L’utente gestisce da sé i propri bitcoin: le chiavi
nascono sul suo dispositivo, DFX non le riceve.

### Che cos’è una passkey

Una passkey è una chiave digitale che sostituisce una password. Il dispositivo o il gestore di password dell’utente la
conserva e la usa solo dopo una conferma, ad esempio con il riconoscimento del volto, l’impronta digitale o il PIN
del dispositivo. Il sito web non vede mai la passkey stessa, solo risposte prodotte con essa. Inoltre è legata a un solo indirizzo internet, in questo
caso `app.dfx.swiss`, compresi gli indirizzi sottostanti.

### Le domande principali in breve

| Domanda                                    | Risposta                                                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Dove si trovano le chiavi?                 | Sul dispositivo dell’utente, che per un wallet senza password le calcola al momento dell’accesso da un valore che la passkey fornisce nel browser; senza questo valore il wallet resta bloccato. Per un wallet con password decifra le 12 parole con la password e ne calcola le chiavi.                                           |
| DFX può accedere ai fondi?                 | Il server wallet di DFX non possiede né le chiavi né parole di recupero leggibili. Senza di esse non può firmare alcun pagamento. |
| Un sito di phishing può usare la passkey?  | Non da un altro dominio. Il browser offre la passkey solo su `app.dfx.swiss` e sugli indirizzi sottostanti, che solo DFX può creare. Inoltre il server accetta un accesso solo esattamente da `https://app.dfx.swiss`.                        |
| Cosa succede se la passkey va persa?       | Con le 12 parole di recupero il wallet si apre in un altro wallet Bitcoin, a condizione che l’utente le abbia annotate prima. |
| L’utente è vincolato a DFX?                | No. Il wallet segue standard Bitcoin aperti e si può aprire anche senza DFX.                                                 |
| Si può verificare?                         | Sì. Il codice sorgente dell’app, del pacchetto wallet e del server wallet è pubblico.                                        |

## Chiavi

Di norma il dispositivo calcola dalla passkey 12 parole e da queste le chiavi Bitcoin. La stessa passkey produce sempre lo stesso
wallet. Le parole di recupero e le chiavi private non lasciano il dispositivo in chiaro; al blocco, le chiavi vengono
cancellate dalla memoria. Il server wallet non riceve mai le chiavi private, le parole in chiaro, il valore
segreto della passkey né una password del wallet. Riceve la parte pubblica della passkey e le sue risposte di accesso
firmate, gli indirizzi Bitcoin, gli ordini di pagamento e il pagamento firmato, l’accesso in sola lettura per la
cronologia e, per un wallet con password, le parole cifrate.

### Cosa si trova dove

| Dati                          | Dispositivo dell’utente                                                                                                                                  | Server wallet di DFX                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Passkey                       | Nella memoria delle passkey del dispositivo o nel gestore di password                                                                                    | Solo la parte pubblica, che serve a verificare l’accesso                              |
| 12 parole e chiavi private    | In memoria finché il wallet è aperto. Per ricaricare la pagina, il browser conserva in più una copia delle parole cifrata due volte e a tempo limitato, da cui le chiavi vengono ricalcolate; non per un wallet con password (vedi [Nell’uso quotidiano](#nell-uso-quotidiano)) | Assenti in chiaro. Il server rifiuta le risposte della passkey che contengono il valore segreto della passkey |
| Indirizzi e pagamenti         | Il dispositivo calcola da sé i propri indirizzi                                                                                                          | Noti. Il server ne ha bisogno per mostrare saldo e cronologia                         |
| Ultimo stato mostrato         | Saldo e cronologia per la visualizzazione senza internet, accanto alla copia per ricaricare la pagina. Senza chiavi, parole e indirizzi                  | Fonte di questi dati                                                                  |

Caso particolare: alcune passkey non possono tecnicamente produrre una chiave del wallet. In questo caso una password
personale protegge il wallet, e il server conserva una versione cifrata delle parole (vedi
[Wallet con password](#caso-particolare-wallet-con-password)).

## Protezione dal phishing

Una copia di un sito è spesso difficile da riconoscere a occhio nudo. Con una passkey è quindi il browser a controllare
l’indirizzo, non l’utente. Su `app.dfx.swiss` il browser offre la passkey dopo la conferma dell’utente, e l’accesso
prosegue. Su un sito di un altro dominio, anche se ha lo stesso aspetto, il browser non offre la passkey: senza passkey
non c’è alcuna chiave. Anche pagine a indirizzi sotto `app.dfx.swiss` potrebbero usarla;
solo DFX, a cui appartiene il dominio, può crearli. La protezione regge solo finché DFX non fornisce codice di
programma da nessun indirizzo sotto `app.dfx.swiss`, perché per un wallet senza password il valore che la passkey
fornisce al wallet basta per calcolare le 12 parole. Inoltre il server accetta un accesso solo esattamente da `https://app.dfx.swiss`.

### Come è realizzato il legame con DFX

1. **Indirizzo fisso nel codice.** L’indirizzo `app.dfx.swiss` è integrato in modo fisso nell’app. Né un server né un
   link possono modificarlo.
2. **Secondo controllo sul server.** Il server accetta un accesso solo se proviene da `https://app.dfx.swiss` e la
   firma della passkey è valida.
3. **Ogni accesso è unico.** Ogni accesso usa un nuovo numero casuale. È valido al massimo cinque minuti e una sola volta. Una
   risposta intercettata non può essere riutilizzata.
4. **Non incorporabile in altri siti.** La pagina del wallet non può essere mostrata all’interno di un altro sito web.
   Nessuno può così sovrapporvi la propria interfaccia.
5. **Non nei browser di altre app.** Se il wallet riconosce il browser integrato di un’app come Telegram o Instagram,
   lì non avvia alcun accesso e rimanda a Safari o Chrome.
6. **Ambienti di test separati.** Le versioni di test di DFX funzionano a indirizzi propri. Neanche esse possono usare
   una passkey del wallet reale.

::: warning Dove finisce questa protezione
Vale per la passkey, non per le 12 parole di recupero. Chi le digita su un altro sito o le comunica a terzi consegna il
wallet. L’app avverte di questo rischio prima di mostrare le parole e precisa che DFX non chiede mai queste parole, né
per telefono, né per e-mail, chat o supporto.
:::

## Nell’uso quotidiano

Per un nuovo wallet l’utente crea una passkey e la conferma. In seguito la passkey apre il wallet, a condizione che il
browser fornisca il valore PRF della passkey; altrimenti il wallet resta bloccato in quel browser, anche con una passkey
sincronizzata. Un wallet con password non ha bisogno di questo valore, ma della password, a meno che il dispositivo non
abbia memorizzato lo sblocco.

### Come si svolge un pagamento

1. **Inserire (utente):** destinatario e importo. L’app preseleziona una commissione di rete.
2. **Preparare (server wallet):** il server compone il pagamento. Non può firmarlo.
3. **Verificare (dispositivo):** il dispositivo confronta la bozza con l’ordine. L’utente vede il riepilogo, lì può modificare la commissione di rete,
   come livello predefinito o tasso personalizzato, e conferma. Dopo una modifica il server prepara di nuovo il pagamento.
4. **Firmare (dispositivo):** solo ora il dispositivo firma. Il server inoltra il pagamento finito alla rete Bitcoin.

Nel passo 3 il dispositivo verifica destinatario, importo, commissione e se l’importo non speso, il resto, torna al
wallet dell’utente. Per la commissione verifica il tasso indicato dal server: per i livelli Veloce e Normale non deve superare il tasso
del livello, per Ultra e un tasso personalizzato deve corrispondere esattamente. Verifica inoltre che la commissione
totale resti entro un limite che calcola da sé a partire da questo tasso e dalla dimensione del pagamento, compresi i pagamenti
precedenti non confermati, più un piccolo resto non spendibile se presente. Se qualcosa non corrisponde, non firma e non viene inviato nulla. Anche gli
indirizzi di ricezione il dispositivo li calcola da sé e non li accetta dal server senza verifica. Un pagamento inviato
che la rete non ha ancora confermato può in alcuni casi essere annullato. Anche in questo caso il dispositivo verifica
che il denaro torni al wallet dell’utente.

Una vendita a DFX non ha una pagina di verifica separata: l’utente conferma sulla pagina di vendita, e l’app usa un
livello di commissione predefinito. Oltre ai controlli sopra, il dispositivo non firma se la commissione supera
un limite calcolato dal tasso veloce attuale del server o un decimo dell’importo.

### Quando il wallet è aperto e quando no

| Situazione                       | Comportamento                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apertura                         | Con la passkey. Un wallet senza password ha bisogno anche del valore PRF della passkey fornito dal browser; un wallet con password ha bisogno invece della password, a meno che il dispositivo non abbia memorizzato lo sblocco. Una conferma sul dispositivo è obbligatoria a ogni accesso.                                                                                                                                            |
| Pagamento con il wallet aperto   | L’utente lo conferma sulla pagina di verifica, per una vendita a DFX sulla pagina di vendita. Non c’è un’ulteriore richiesta della passkey per ogni pagamento.                                                                                                       |
| Blocco automatico                | Dopo 15 minuti senza attività. L’app lo verifica ogni 30 secondi; in una scheda in secondo piano, solo quando torna visibile. Poi serve di nuovo un accesso. Un pagamento in corso può ritardare brevemente il blocco.                                                                                                |
| Durata massima di una sessione   | 12 ore sul server. Dopo, le azioni che richiedono il server chiedono un nuovo accesso, e ricaricando la pagina si torna alla schermata di accesso. Questo limite non blocca da sé una scheda aperta.                                                                                                                                                                                                                |
| Ricaricare o nuova scheda        | Entro questi limiti il wallet resta aperto in questo browser, anche in una nuova scheda finché nessun’altra scheda lo tiene (se il browser supporta Web Locks), a condizione che il server confermi la sessione. Se il server non è raggiungibile, l’app mostra al massimo l’ultimo stato mostrato, in sola lettura, se sul dispositivo ce n’è una copia corrispondente; per un wallet con password, solo se il dispositivo ha memorizzato lo sblocco. Per un wallet senza password le 12 parole sono conservate a questo scopo nel browser, cifrate due volte. Per aprirle servono una chiave di questo browser e una seconda, che il server rilascia solo per la sessione in corso. Un wallet con password non conserva parole nel browser; si apre con lo sblocco memorizzato sul dispositivo o chiede la password. |
| Disconnessione                   | Blocca il wallet e impedisce che questa copia lo riapra con un normale ricaricamento. Poi l’app tenta di cancellare la copia e di terminare la sessione sul server. Se la disconnessione sul server non riesce, la sessione sul server può restare valida fino alla scadenza, al massimo 12 ore dopo l’accesso. Sui dispositivi condivisi bisognerebbe sempre disconnettersi.                                                                                                             |
| *Bloccare passkey*               | Possibile nelle impostazioni, ed è definitivo. Con la passkey non è poi più possibile accedere, e tutte le sessioni sul server terminano. Il blocco non cancella la passkey dal dispositivo e non cambia né le chiavi del wallet né le sue 12 parole: chi conosce le parole può comunque spendere i fondi. Ogni blocco richiede di spuntare una casella e un’ultima conferma con la passkey da bloccare. Se è l’unica passkey attiva, l’app avverte in più.                                                                     |

## Ripristino

Le 12 parole di recupero sono la chiave maestra. Aprono il wallet anche se la passkey manca o se DFX non è
raggiungibile. Le due vie d’accesso al wallet sono la passkey, alle condizioni indicate sopra per l’apertura, e le 12 parole.

- **Disponibili nel wallet aperto.** Le parole si trovano in
  *Impostazioni → Esportazione → Esportare la frase di recupero*. Prima l’utente conferma sei avvisi di sicurezza e
  poi la sua passkey, o la password per un wallet con password. Un wallet con password ha bisogno
  per questo di una connessione al server wallet.
- **Facoltativo.** L’app non richiede un backup alla creazione e non invia promemoria. L’utente decide da sé se e
  quando annotare le parole.
- **Standard aperto.** Le parole funzionano in altri wallet Bitcoin. L’app cita come esempi Sparrow, BlueWallet,
  Electrum e Blockstream App e mostra le impostazioni necessarie. I passaggi si trovano nella guida
  [Aprire il wallet DFX in un’altra app](https://docs.dfx.swiss/it/wallet-exit.html).
- **Verifica possibile.** Dopo averle annotate, l’utente può farsi chiedere alcune parole e controllare così di averle
  trascritte correttamente.

### Cosa succede se …

| Caso                                               | Conseguenza                                                                                                                                                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| il dispositivo va perso                            | Entro 15 minuti dall’ultima attività e al massimo 12 ore dopo l’accesso, il wallet può riaprirsi in questo browser senza nuova conferma della passkey; un wallet con password può comunque chiedere la password. Poi un accesso richiede la verifica dell’utente sul dispositivo o nel gestore di password, ad esempio con il volto, il dito o il PIN del dispositivo, e per un wallet con password anche la password, a meno che il dispositivo non abbia memorizzato lo sblocco. Se la passkey apra il wallet su un nuovo dispositivo dipende dal fatto che il gestore di password la trasferisca su altri dispositivi e, per un wallet senza password, che il browser lì fornisca il suo valore PRF. Altrimenti aiutano le 12 parole. |
| DFX non è raggiungibile                            | I bitcoin si trovano sulla rete Bitcoin, non presso DFX. Con le parole annotate sono disponibili in un altro wallet.                                                                                        |
| qualcuno ruba la banca dati del server wallet      | Contiene indirizzi e chiavi pubbliche, ma nessuna parola di recupero leggibile e nessuna chiave privata.                                                                                                    |
| qualcuno viene a conoscenza delle 12 parole        | Quella persona può disporre di tutti i fondi, anche senza passkey.                                                                                                                                          |
| passkey e parole sono perse                        | I fondi sono persi. DFX non può ripristinare né l’una né le altre. Solo finché una sessione è ancora aperta si possono ancora inviare a un altro wallet; un wallet con password può allora anche esportare le sue parole con la password, se il server wallet è raggiungibile.                                                                                                                                          |

### Caso particolare: wallet con password

Non tutte le passkey possono produrre una chiave del wallet. In questo caso il dispositivo genera le 12 parole a caso e
le cifra con una password personale di almeno 10 caratteri. Il server conserva solo la versione cifrata; DFX non
conosce la password e non può reimpostarla. Per aprire il wallet servono passkey e password. Se l’utente lo desidera,
un dispositivo memorizza lo sblocco per al massimo 7 giorni; lì basta allora l’accesso con la passkey. Il blocco
automatico e la durata massima di una sessione restano validi.

## Conto DFX e funzioni

Acquisto e vendita fanno parte del wallet. Per questo il wallet accede al conto DFX. Non cede però l’accesso alle
chiavi.

- **Acquistare con bonifico bancario.** L’utente versa il denaro con un bonifico alle coordinate bancarie mostrate nell’app. DFX accredita i bitcoin
  all’indirizzo con cui il wallet ha effettuato l’accesso.
- **Vendere su un conto bancario.** Dopo la conferma il wallet invia l’importo a DFX, e DFX lo versa sull’IBAN scelto.
  Valgono gli stessi controlli di ogni pagamento, più i limiti di commissione per una vendita descritti sopra.
- **Accesso al conto DFX.** Per questo il dispositivo firma esclusivamente il testo di accesso fisso di DFX per il
  proprio indirizzo. Rifiuta qualsiasi altro testo.
- **Cronologia in sola lettura.** Per mostrare acquisti e vendite nella cronologia, il server wallet riceve un accesso
  in sola lettura. Con esso non può spostare denaro né modificare il conto.

Per acquisto e vendita DFX può richiedere una verifica dell’identità e dati personali. La verifica
dell’identità e i dati che richiede passano dalle pagine di verifica dell’app DFX, non dal wallet. Il conto bancario (IBAN) per una vendita si inserisce o si sceglie direttamente nella pagina di vendita del wallet.

### Cosa è disponibile

| Ambito                 | Funzioni in produzione                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Inviare e ricevere     | Bitcoin, con commissione di rete a scelta e inserimento in bitcoin o in valuta. I pagamenti non confermati si possono annullare in alcuni casi |
| Acquistare e vendere   | Tramite banca con DFX, su pagine proprie del wallet                                                                                          |
| Visualizzazione        | Saldo con il controvalore in valuta, cronologia, ultimo stato caricato anche offline, in sola lettura                                                         |
| Ricevute ed esportazione | Ricevute di pagamento in PDF, cronologia in CSV per CoinTracking                                                                           |
| Indipendenza           | Parole di recupero e indicazioni per aprire il wallet al di fuori di DFX                                                                     |
| Non disponibile        | Altre blockchain, Lightning, importazione di wallet esistenti, hardware wallet                                                               |
| Requisiti              | Browser con supporto per le passkey; un browser che segnala di non supportare l’estensione PRF delle passkey viene rifiutato. Almeno iOS 18, iPadOS 18 o Android 9                                                                    |

## Limiti

- **Il dispositivo deve essere affidabile.** Un malware o un’estensione del browser dannosa con accesso alla pagina può
  abusare di un wallet aperto.
- **Il wallet è un’app web.** Il codice proviene da `app.dfx.swiss`. La sicurezza presuppone che venga fornito da lì
  senza modifiche.
- **La memoria delle passkey dell’utente.** Chi ha accesso al gestore di password e allo sblocco del dispositivo può
  usare anche la passkey.
- **Un pagamento confermato non si può più annullare.** Il dispositivo garantisce che il pagamento corrisponda all’ordine. Che
  l’indirizzo inserito sia quello giusto deve verificarlo l’utente.

## Dati tecnici

| Tema                          | Dettaglio                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------- |
| Accesso                       | WebAuthn con verifica obbligatoria dell’utente, legato a `app.dfx.swiss`         |
| Derivazione delle chiavi      | Estensione PRF della passkey, HKDF-SHA-256, 12 parole BIP-39 (128 bit)           |
| Conto Bitcoin                 | BIP-84 (Native SegWit), bozza di pagamento come PSBT, firma sul dispositivo      |
| Copia per ricaricare la pagina | AES-256-GCM in due livelli, chiave del browser non esportabile                  |
| Wallet con password           | AES-256-GCM, protezione della password con Argon2id (64 MiB, 3 passaggi)         |

## Base di questa pagina

Le informazioni sul wallet provengono dal codice sorgente di produzione e dalle impostazioni attive il 18 dicembre
2026. Le spiegazioni generali su passkey e Bitcoin seguono gli standard aperti. Il codice è pubblico e disponibile con
licenza MIT. Le versioni successive possono differire. Questa pagina non è un audit di sicurezza esterno.

| Parte                    | Fonte                                                                    | Versione verificata              |
| ------------------------ | ------------------------------------------------------------------------ | -------------------------------- |
| App e interfaccia        | [github.com/DFXswiss/app](https://github.com/DFXswiss/app)               | `13cbc1fa`                       |
| Chiavi e firma           | [github.com/DFXswiss/packages](https://github.com/DFXswiss/packages)     | `@dfx.swiss/wallet` 1.1.0-beta.2 |
| Server wallet            | [github.com/DFXswiss/wallet-api](https://github.com/DFXswiss/wallet-api) | `4188024d`                       |
