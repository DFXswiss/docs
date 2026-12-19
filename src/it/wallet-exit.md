# Aprire il wallet DFX in un’altra app

Il wallet passkey di DFX si basa su standard aperti (BIP39, BIP32, BIP84). Per accedere ai propri bitcoin non serve
DFX: con le 12 parole di recupero, qualsiasi wallet Bitcoin standard apre lo stesso wallet. Questa pagina spiega come
fare, nel caso in cui DFX o l’app DFX non fossero più disponibili.

::: danger Non inserire mai le parole su un sito web
DFX non chiede mai le 12 parole – né per telefono, né per e-mail, chat o supporto. Inserirle solo in un’app wallet
installata personalmente dalla sua fonte ufficiale. Chi chiede le parole sta tentando un furto.
:::

## Cosa serve

- **Le 12 parole di recupero.** Nell’app DFX si trovano in *Impostazioni → Esportazione → Esportare la frase di recupero*.
  Senza le parole il ripristino non funziona: la passkey apre il wallet solo su `app.dfx.swiss`, non in un’altra app.
- **Uno di questi wallet:** [Sparrow](https://sparrowwallet.com), [BlueWallet](https://bluewallet.io),
  [Electrum](https://electrum.org) o [Blockstream App](https://blockstream.com/app/). Installarlo solo dal sito
  ufficiale o dallo store ufficiale.

## Passo dopo passo

1. **Tenere pronte le 12 parole.** Scriverle su carta; non salvarle come foto né in un cloud. Finché l’app DFX
   funziona, annotare anche il primo indirizzo Bitcoin che mostra in
   *Impostazioni → Esportazione → Aprire il wallet al di fuori di DFX*; serve al passo 4.
2. **Installare uno dei wallet indicati sopra.**
3. **Ripristinare il wallet.** Scegliere l’opzione per ripristinare o importare un wallet esistente e inserire le 12
   parole nel loro ordine. Se il wallet le chiede, scegliere queste impostazioni:

   | Impostazione          | Valore                        |
   | --------------------- | ----------------------------- |
   | Tipo di wallet        | Native SegWit (BIP84)         |
   | Percorso di derivazione | `m/84'/0'/0'`               |
   | Passphrase            | nessuna (lasciare vuoto)      |

   Alcuni wallet chiamano questo tipo «Native SegWit», «P2WPKH» o «bc1»; alcuni scelgono da soli tipo e percorso e
   non chiedono nulla. Se il wallet chiede il tipo di parole,
   scegliere «BIP39». Electrum non lo chiede: scegliere «Standard wallet», poi «I already have a seed», aprire
   **Options**, spuntare **BIP39 seed**, poi scegliere «native segwit (p2wpkh)» e mantenere il percorso
   `m/84'/0'/0'` (Electrum lo scrive `m/84h/0h/0h`; `h` e `'` significano lo stesso).
4. **Verificare il risultato.** Il primo indirizzo nell’elenco degli indirizzi dell’altro wallet (in Sparrow la
   scheda *Addresses*; in Electrum spuntare prima *View → Addresses*, poi aprire la scheda *Addresses*) deve
   essere uguale al primo indirizzo Bitcoin annotato dall’app DFX (*Impostazioni → Esportazione → Aprire il wallet al di fuori di
   DFX*), e il saldo deve corrispondere all’ultimo saldo nell’app DFX. Se non è stato possibile annotare
   l’indirizzo, un indirizzo su cui si sono già ricevuti bitcoin deve comparire in quell’elenco. Se i primi
   indirizzi o i saldi sono diversi, controllare di nuovo tipo, percorso e passphrase. Non inviare fondi prima che
   entrambi corrispondano. La schermata di ricezione dell’altro wallet può mostrare un indirizzo successivo, non
   usato; è normale.
5. **Ethereum e reti EVM (solo se il wallet DFX le usa):** importare le stesse 12 parole in
   [MetaMask](https://metamask.io). MetaMask usa il percorso `m/44'/60'/0'/0/i`, lo stesso del wallet DFX; il primo
   account è quindi il primo indirizzo EVM.

## Vedere il saldo senza le parole

Nell’app DFX, *Impostazioni → Esportazione → Aprire il wallet al di fuori di DFX* mostra i dati pubblici del conto Bitcoin:
l’impronta (fingerprint), la chiave del conto (xpub) e un descrittore come

```
wpkh([fingerprint/84h/0h/0h]xpub…/<0;1>/*)#checksum
```

Con esso un’altra app vede il saldo e la cronologia, ma **non può spendere nulla**. Si parla di wallet in sola
lettura (watch-only). Copiare il descrittore o scansionarne il codice QR nell’altra app. Se un’app non accetta
`<0;1>`, usare i due descrittori singoli (che terminano con `/0/*` e `/1/*`), che l’app DFX mostra anch’essi.

Molti wallet, per esempio Electrum e BlueWallet, richiedono la **chiave pubblica SegWit del conto** (inizia con
`zpub`), che l’app DFX mostra anch’essa. Non usare con loro lo `xpub` semplice: lo leggerebbero come un vecchio tipo
di wallet e mostrerebbero altri indirizzi e nessun saldo. Sparrow accetta lo `xpub` se si sceglie Native SegWit. In
ogni caso verificare che l’altra app mostri lo stesso primo indirizzo dell’app DFX.

Il descrittore non è segreto come le parole – nessuno può prendere i fondi con esso – ma rivela tutti gli indirizzi e
il saldo. Condividerlo solo con app e persone di fiducia.

## Buono a sapersi

- **Nessuna passphrase.** Il wallet DFX usa le 12 parole senza passphrase BIP39.
- **Gli ambienti di test** di DFX usano reti di test Bitcoin (testnet4, regtest): lì la chiave del conto inizia con `tpub` (forma
  SegWit `vpub`) e il percorso è `m/84'/1'/0'`.
- **Chi non ha mai annotato le parole** non può aprire il wallet al di fuori di DFX. Esportarle nell’app DFX finché è
  ancora possibile.
