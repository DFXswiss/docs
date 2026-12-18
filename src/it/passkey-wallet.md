# Il wallet passkey di DFX: chiavi, sicurezza e limiti

Questa pagina spiega come funziona il wallet passkey all’indirizzo `app.dfx.swiss/wallet`: dove si trovano le sue
chiavi, come sono protette, come il wallet è legato a DFX e dove finisce la sua protezione. Descrive la versione di
produzione indicata in [Base di questa pagina](#base-di-questa-pagina). I dettagli tecnici sono riassunti alla fine.

## Panoramica

Il wallet passkey fa parte dell’app DFX e funziona nel browser. L’utente gestisce da sé i propri bitcoin: le chiavi
nascono sul suo dispositivo, DFX non le riceve.

### Che cos’è una passkey

Una passkey è una chiave digitale che sostituisce una password. Il dispositivo o il gestore di password dell’utente la
conserva e la rilascia solo dopo una conferma, ad esempio con il riconoscimento del volto, l’impronta digitale o il PIN
del dispositivo. Il sito web non vede mai la passkey stessa. Inoltre è legata a un solo indirizzo internet, in questo
caso `app.dfx.swiss`.

### Le domande principali in breve

| Domanda                                    | Risposta                                                                                                                     |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Dove si trovano le chiavi?                 | Sul dispositivo dell’utente, che le calcola dalla passkey al momento dell’accesso.                                           |
| DFX può accedere ai fondi?                 | Il server wallet di DFX non possiede né le chiavi né parole di recupero leggibili. Senza di esse non può firmare alcun pagamento. |
| Un sito di phishing può usare la passkey?  | No. Il browser la rilascia solo per `app.dfx.swiss`, non per una copia del sito a un altro indirizzo.                        |
| Cosa succede se la passkey va persa?       | Con le 12 parole di recupero il wallet si apre in un altro wallet Bitcoin, a condizione che l’utente le abbia annotate prima. |
| L’utente è vincolato a DFX?                | No. Il wallet segue standard Bitcoin aperti e si può aprire anche senza DFX.                                                 |
| Si può verificare?                         | Sì. Il codice sorgente dell’app, del pacchetto wallet e del server wallet è pubblico.                                        |

## Chiavi

Dalla passkey il dispositivo calcola 12 parole e da queste le chiavi Bitcoin. La stessa passkey produce sempre lo stesso
wallet. Le parole di recupero e le chiavi private non lasciano il dispositivo in chiaro; al blocco, le chiavi vengono
cancellate dalla memoria. Il server wallet riceve solo la parte pubblica della passkey, gli indirizzi Bitcoin e il
pagamento firmato.

### Cosa si trova dove

| Dati                          | Dispositivo dell’utente                                                                                                                                  | Server wallet di DFX                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Passkey                       | Nella memoria delle passkey del dispositivo o nel gestore di password                                                                                    | Solo la parte pubblica, che serve a verificare l’accesso                              |
| 12 parole e chiavi private    | In memoria finché il wallet è aperto. Per ricaricare la pagina, in più una copia cifrata due volte e a tempo limitato nel browser (vedi [Nell’uso quotidiano](#nell-uso-quotidiano)) | Assenti. Il server rifiuta le richieste che contengono valori segreti della passkey |
| Indirizzi e pagamenti         | Il dispositivo calcola da sé i propri indirizzi                                                                                                          | Noti. Il server ne ha bisogno per mostrare saldo e cronologia                         |
| Ultimo stato mostrato         | Saldo e cronologia per la visualizzazione senza internet, accanto alla copia per ricaricare la pagina. Senza chiavi, parole e indirizzi                  | Fonte di questi dati                                                                  |

Caso particolare: alcune passkey non possono tecnicamente produrre una chiave del wallet. In questo caso una password
personale protegge il wallet, e il server conserva una versione cifrata delle parole (vedi
[Wallet con password](#caso-particolare-wallet-con-password)).

## Protezione dal phishing

Una copia di un sito è spesso difficile da riconoscere a occhio nudo. Con una passkey è quindi il browser a controllare
l’indirizzo, non l’utente. Su `app.dfx.swiss` il browser offre la passkey dopo la conferma dell’utente, e il wallet si
apre. Su un sito con un altro indirizzo, anche se ha lo stesso aspetto, il browser non offre la passkey: senza passkey
non c’è alcuna chiave.

### Come è realizzato il legame con DFX

1. **Indirizzo fisso nel codice.** L’indirizzo `app.dfx.swiss` è integrato in modo fisso nell’app. Né un server né un
   link possono modificarlo.
2. **Secondo controllo sul server.** Il server accetta un accesso solo se proviene da `https://app.dfx.swiss` e la
   firma della passkey è valida.
3. **Ogni accesso è unico.** Ogni accesso usa un nuovo numero casuale. È valido cinque minuti e una sola volta. Una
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

Per un nuovo wallet l’utente crea una passkey e la conferma. In seguito basta la passkey per aprirlo.

### Come si svolge un pagamento

1. **Inserire (utente):** destinatario e importo, oltre alla commissione di rete.
2. **Preparare (server wallet):** il server compone il pagamento. Non può firmarlo.
3. **Verificare (dispositivo):** il dispositivo confronta la bozza con l’ordine. L’utente vede il riepilogo e conferma.
4. **Firmare (dispositivo):** solo ora il dispositivo firma. Il server inoltra il pagamento finito alla rete Bitcoin.

Nel passo 3 il dispositivo verifica destinatario, importo, commissione e se l’importo non speso, il resto, torna al
wallet dell’utente. Se qualcosa non corrisponde, non firma e non viene inviato nulla. Anche gli
indirizzi di ricezione il dispositivo li calcola da sé e non li accetta dal server senza verifica. Un pagamento inviato
che la rete non ha ancora confermato può in alcuni casi essere annullato. Anche in questo caso il dispositivo verifica
che il denaro torni al wallet dell’utente.

### Quando il wallet è aperto e quando no

| Situazione                       | Comportamento                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Apertura                         | Con la passkey. Una conferma sul dispositivo è obbligatoria a ogni accesso.                                                                                                                                            |
| Pagamento con il wallet aperto   | L’utente lo conferma sulla pagina di verifica. Non c’è un’ulteriore richiesta della passkey per ogni pagamento.                                                                                                       |
| Blocco automatico                | Dopo 15 minuti senza attività. Poi serve di nuovo la passkey. Un pagamento in corso può ritardare brevemente il blocco.                                                                                                |
| Durata massima di una sessione   | 12 ore.                                                                                                                                                                                                                |
| Ricaricare la pagina             | Entro questi limiti il wallet resta aperto. Per questo le 12 parole sono conservate nel browser, cifrate due volte. Per aprirle servono una chiave di questo browser e una seconda, che il server rilascia solo per la sessione in corso. |
| Disconnessione                   | Termina la sessione e cancella questa copia. Sui dispositivi condivisi bisognerebbe sempre disconnettersi.                                                                                                             |
| *Bloccare passkey*               | Possibile nelle impostazioni, ed è definitivo. Tutte le sessioni terminano. Se è l’unica passkey, l’app avverte e chiede una conferma aggiuntiva.                                                                     |

## Ripristino

Le 12 parole di recupero sono la chiave maestra. Aprono il wallet anche se la passkey manca o se DFX non è
raggiungibile. La passkey e le parole sono le due vie d’accesso al wallet.

- **Disponibili in ogni momento.** Le parole si trovano nelle impostazioni del wallet aperto, in
  *Esportare la frase di recupero*. Prima l’utente conferma sei avvisi di sicurezza e poi la sua passkey.
- **Facoltativo.** L’app non richiede un backup alla creazione e non invia promemoria. L’utente decide da sé se e
  quando annotare le parole.
- **Standard aperto.** Le parole funzionano in altri wallet Bitcoin. L’app cita come esempi Sparrow, BlueWallet,
  Electrum e Blockstream App e mostra le impostazioni necessarie. I passaggi si trovano nella guida
  [Aprire il wallet DFX in un’altra app](./wallet-exit.md).
- **Verifica possibile.** Dopo averle annotate, l’utente può farsi chiedere alcune parole e controllare così di averle
  trascritte correttamente.

### Cosa succede se …

| Caso                                               | Conseguenza                                                                                                                                                                                                 |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| il dispositivo va perso                            | Per accedere, chi lo trova ha bisogno del volto, del dito o del PIN del dispositivo dell’utente. Se la passkey sia disponibile su un nuovo dispositivo dipende dal fatto che il gestore di password la trasferisca su altri dispositivi. Altrimenti aiutano le 12 parole. |
| DFX non è raggiungibile                            | I bitcoin si trovano sulla rete Bitcoin, non presso DFX. Con le parole annotate sono disponibili in un altro wallet.                                                                                        |
| qualcuno ruba la banca dati del server wallet      | Contiene indirizzi e chiavi pubbliche, ma nessuna parola di recupero leggibile e nessuna chiave privata.                                                                                                    |
| qualcuno viene a conoscenza delle 12 parole        | Quella persona può disporre di tutti i fondi, anche senza passkey.                                                                                                                                          |
| passkey e parole sono perse                        | I fondi sono persi. DFX non può ripristinare né l’una né le altre.                                                                                                                                          |

### Caso particolare: wallet con password

Non tutte le passkey possono produrre una chiave del wallet. In questo caso il dispositivo genera le 12 parole a caso e
le cifra con una password personale di almeno 10 caratteri. Il server conserva solo la versione cifrata; DFX non
conosce la password e non può reimpostarla. Per aprire il wallet servono passkey e password. Se l’utente lo desidera,
un dispositivo resta sbloccato per al massimo 7 giorni; l’accesso con la passkey resta necessario.

## Conto DFX e funzioni

Acquisto e vendita fanno parte del wallet. Per questo il wallet accede al conto DFX. Non cede però l’accesso alle
chiavi.

- **Acquistare con bonifico bancario.** L’utente versa il denaro a DFX con un bonifico. DFX accredita i bitcoin
  all’indirizzo con cui il wallet ha effettuato l’accesso.
- **Vendere su un conto bancario.** Dopo la conferma il wallet invia l’importo a DFX, e DFX lo versa sull’IBAN scelto.
  Valgono gli stessi controlli di ogni pagamento.
- **Accesso al conto DFX.** Per questo il dispositivo firma esclusivamente il testo di accesso fisso di DFX per il
  proprio indirizzo. Rifiuta qualsiasi altro testo.
- **Cronologia in sola lettura.** Per mostrare acquisti e vendite nella cronologia, il server wallet riceve un accesso
  in sola lettura. Con esso non può spostare denaro né modificare il conto.

Per acquisto e vendita DFX può richiedere una verifica dell’identità e dati personali. Questi passaggi avvengono
nell’app DFX, non nel wallet.

### Cosa è disponibile

| Ambito                 | Funzioni in produzione                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Inviare e ricevere     | Bitcoin, con commissione di rete a scelta e inserimento in bitcoin o in valuta. I pagamenti non confermati si possono annullare finché la rete lo consente |
| Acquistare e vendere   | Tramite banca con DFX, su pagine proprie del wallet                                                                                          |
| Visualizzazione        | Saldo con il controvalore in valuta, cronologia, ultimo stato caricato anche offline                                                         |
| Ricevute ed esportazione | Ricevute di pagamento in PDF, cronologia in CSV per CoinTracking                                                                           |
| Indipendenza           | Parole di recupero e indicazioni per aprire il wallet al di fuori di DFX                                                                     |
| Non disponibile        | Altre blockchain, Lightning, importazione di wallet esistenti, hardware wallet                                                               |
| Requisiti              | Browser con supporto per le passkey. Almeno iOS 18, iPadOS 18 o Android 9                                                                    |

## Limiti

- **Il dispositivo deve essere affidabile.** Un malware o un’estensione del browser dannosa con accesso alla pagina può
  abusare di un wallet aperto.
- **Il wallet è un’app web.** Il codice proviene da `app.dfx.swiss`. La sicurezza presuppone che venga fornito da lì
  senza modifiche.
- **La memoria delle passkey dell’utente.** Chi ha accesso al gestore di password e allo sblocco del dispositivo può
  usare anche la passkey.
- **I pagamenti confermati sono definitivi.** Il dispositivo garantisce che il pagamento corrisponda all’ordine. Che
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
