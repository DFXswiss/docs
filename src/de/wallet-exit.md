# Deine DFX-Wallet in einer anderen App öffnen

Die DFX-Passkey-Wallet ist nach offenen Standards gebaut (BIP39, BIP32, BIP84). Du brauchst DFX nicht, um an dein
Bitcoin zu kommen: Mit deinen 12 Wiederherstellungswörtern öffnet jede Standard-Bitcoin-Wallet dieselbe Wallet.
Diese Seite erklärt, wie das geht – für den Fall, dass DFX oder die DFX-App einmal nicht verfügbar ist.

::: danger Gib deine Wörter nie auf einer Webseite ein
DFX fragt nie nach deinen 12 Wörtern – weder am Telefon noch per E-Mail, Chat oder Support. Tippe sie nur in eine
Wallet-App ein, die du selbst aus der offiziellen Quelle installiert hast. Wer dich nach deinen Wörtern fragt, will
dich bestehlen.
:::

## Was du brauchst

- **Deine 12 Wiederherstellungswörter.** In der DFX-App findest du sie unter
  *Einstellungen → Export → Wiederherstellungsphrase exportieren*. Ohne die Wörter funktioniert die Wiederherstellung
  nicht: Dein Passkey öffnet die Wallet nur auf `app.dfx.swiss`, nicht in einer anderen App.
- **Eine dieser Wallets:** [Sparrow](https://sparrowwallet.com), [BlueWallet](https://bluewallet.io),
  [Electrum](https://electrum.org) oder [Blockstream App](https://blockstream.com/app/). Installiere sie nur von der
  offiziellen Webseite oder aus dem offiziellen App Store.

## Schritt für Schritt

1. **Leg deine 12 Wörter bereit.** Schreib sie auf Papier; speichere sie nicht als Foto oder in einer Cloud.
   Solange die DFX-App noch funktioniert, notiere dir auch die erste Bitcoin-Adresse, die sie unter
   *Einstellungen → Export → Wallet ausserhalb von DFX öffnen* zeigt; du brauchst sie in Schritt 4.
2. **Installiere eine der Wallets oben.**
3. **Stell die Wallet wieder her.** Wähle die Option, eine bestehende Wallet wiederherzustellen oder zu importieren,
   und gib die 12 Wörter in ihrer Reihenfolge ein. Wo die Wallet danach fragt, wähle diese Einstellungen:

   | Einstellung       | Wert                          |
   | ----------------- | ----------------------------- |
   | Wallet-Typ        | Native SegWit (BIP84)         |
   | Ableitungspfad    | `m/84'/0'/0'`                 |
   | Passphrase        | keine (leer lassen)           |

   Manche Wallets nennen den Typ „Native SegWit“, „P2WPKH“ oder „bc1“; manche wählen Typ und Pfad selbst und
   fragen gar nicht. Fragt die Wallet nach der Art der Wörter,
   wähle „BIP39“. Electrum fragt nicht: Wähle „Standard wallet“, dann „I already have a seed“, öffne **Options**,
   setze das Häkchen bei **BIP39 seed**, wähle dann „native segwit (p2wpkh)“ und behalte den Pfad `m/84'/0'/0'`
   (Electrum schreibt ihn `m/84h/0h/0h`; `h` und `'` bedeuten dasselbe).
4. **Prüfe das Ergebnis.** Die erste Adresse in der Adressliste der anderen Wallet (in Sparrow der Reiter
   *Addresses*; in Electrum zuerst bei *View → Addresses* das Häkchen setzen, dann den Reiter *Addresses* öffnen)
   muss gleich sein wie die erste Bitcoin-Adresse, die du aus der DFX-App notiert hast (*Einstellungen → Export → Wallet
   ausserhalb von DFX öffnen*), und der Saldo muss dem letzten Saldo in der DFX-App entsprechen. Konntest du die
   Adresse nicht notieren, muss eine Adresse, auf die du schon einmal Bitcoin empfangen hast, in dieser Liste
   stehen. Weichen die ersten Adressen oder die Saldi ab, prüfe Typ, Pfad und Passphrase noch einmal. Sende kein
   Geld, bevor beides übereinstimmt. Die Empfangsseite der anderen Wallet kann eine spätere, unbenutzte Adresse
   zeigen; das ist normal.
5. **Ethereum und EVM-Netzwerke (nur wenn deine DFX-Wallet sie nutzt):** Importiere dieselben 12 Wörter in
   [MetaMask](https://metamask.io). MetaMask nutzt den Pfad `m/44'/60'/0'/0/i`, denselben wie die DFX-Wallet; das
   erste Konto ist also deine erste EVM-Adresse.

## Den Saldo ohne die Wörter ansehen

In der DFX-App zeigt *Einstellungen → Export → Wallet ausserhalb von DFX öffnen* die öffentlichen Daten deines
Bitcoin-Kontos: den Fingerprint, den Kontoschlüssel (xpub) und einen Descriptor wie

```
wpkh([fingerprint/84h/0h/0h]xpub…/<0;1>/*)#prüfsumme
```

Damit sieht eine andere App dein Guthaben und deinen Verlauf, kann aber **nichts ausgeben**. Das nennt man eine
Nur-Ansehen-Wallet (watch-only). Kopiere den Descriptor oder scanne seinen QR-Code in der anderen App. Akzeptiert
eine App `<0;1>` nicht, nimm die beiden einzelnen Descriptoren (Ende `/0/*` und `/1/*`), die die DFX-App ebenfalls
zeigt.

Viele Wallets, zum Beispiel Electrum und BlueWallet, brauchen den **öffentlichen SegWit-Kontoschlüssel** (er beginnt
mit `zpub`), den die DFX-App ebenfalls zeigt. Gib ihnen nicht den einfachen `xpub`: Sie lesen ihn als alten
Wallet-Typ und zeigen dann andere Adressen und kein Guthaben. Sparrow nimmt den `xpub`, wenn du Native SegWit wählst.
Was du auch nimmst: Prüfe, dass die andere App dieselbe erste Adresse zeigt wie die DFX-App.

Der Descriptor ist nicht geheim wie deine Wörter – niemand kann damit dein Geld nehmen –, aber er zeigt alle deine
Adressen und dein Guthaben. Gib ihn nur Apps und Personen, denen du vertraust.

## Gut zu wissen

- **Keine Passphrase.** Die DFX-Wallet nutzt die 12 Wörter ohne BIP39-Passphrase.
- **Testumgebungen** von DFX nutzen Bitcoin-Testnetze (testnet4, regtest): Dort beginnt der Kontoschlüssel mit `tpub` (SegWit-Form
  `vpub`) und der Pfad ist `m/84'/1'/0'`.
- **Wenn du deine Wörter nie notiert hast,** kannst du die Wallet ausserhalb von DFX nicht öffnen. Exportiere sie in
  der DFX-App, solange du noch kannst.
