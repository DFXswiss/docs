# Ouvrir votre wallet DFX dans une autre application

Le wallet passkey de DFX repose sur des standards ouverts (BIP39, BIP32, BIP84). Vous n’avez pas besoin de DFX pour
accéder à vos bitcoins : avec vos 12 mots de récupération, tout wallet Bitcoin standard ouvre le même wallet. Cette
page explique comment faire, au cas où DFX ou l’application DFX ne serait plus disponible.

::: danger Ne saisissez jamais vos mots sur un site web
DFX ne vous demande jamais vos 12 mots – ni par téléphone, ni par e-mail, chat ou support. Saisissez-les uniquement
dans une application de wallet que vous avez installée vous-même depuis sa source officielle. Quiconque vous demande
vos mots cherche à vous voler.
:::

## Ce dont vous avez besoin

- **Vos 12 mots de récupération.** Dans l’application DFX, vous les trouvez sous
  *Paramètres → Exportation → Exporter la phrase de récupération*. Sans les mots, la restauration ne fonctionne pas : votre
  passkey n’ouvre le wallet que sur `app.dfx.swiss`, pas dans une autre application.
- **L’un de ces wallets :** [Sparrow](https://sparrowwallet.com), [BlueWallet](https://bluewallet.io),
  [Electrum](https://electrum.org) ou [Blockstream App](https://blockstream.com/app/). Installez-le uniquement depuis
  le site officiel ou la boutique d’applications officielle.

## Étape par étape

1. **Préparez vos 12 mots.** Écrivez-les sur papier ; ne les enregistrez pas en photo ni dans un cloud. Tant que
   l’application DFX fonctionne, notez aussi la première adresse Bitcoin qu’elle affiche sous
   *Paramètres → Exportation → Ouvrir votre wallet en dehors de DFX* ; vous en aurez besoin à l’étape 4.
2. **Installez l’un des wallets ci-dessus.**
3. **Restaurez le wallet.** Choisissez l’option pour restaurer ou importer un wallet existant et saisissez les 12
   mots dans leur ordre. Si le wallet les demande, choisissez ces réglages :

   | Réglage              | Valeur                        |
   | -------------------- | ----------------------------- |
   | Type de wallet       | Native SegWit (BIP84)         |
   | Chemin de dérivation | `m/84'/0'/0'`                 |
   | Phrase secrète       | aucune (laisser vide)         |

   Certains wallets appellent ce type « Native SegWit », « P2WPKH » ou « bc1 » ; certains choisissent eux-mêmes le
   type et le chemin et ne demandent rien. Si le wallet demande le type de
   mots, choisissez « BIP39 ». Electrum ne le demande pas : choisissez « Standard wallet », puis « I already have a
   seed », ouvrez **Options**, cochez **BIP39 seed**, puis choisissez « native segwit (p2wpkh) » et gardez le chemin
   `m/84'/0'/0'` (Electrum l’écrit `m/84h/0h/0h` ; `h` et `'` signifient la même chose).
4. **Vérifiez le résultat.** La première adresse de la liste d’adresses de l’autre wallet (dans Sparrow l’onglet
   *Addresses* ; dans Electrum cochez d’abord *View → Addresses*, puis ouvrez l’onglet *Addresses*) doit être
   identique à la première adresse Bitcoin que vous avez notée dans l’application DFX (*Paramètres → Exportation → Ouvrir votre
   wallet en dehors de DFX*), et le solde doit correspondre au dernier solde de l’application DFX. Si vous n’avez
   pas pu noter l’adresse, une adresse sur laquelle vous avez déjà reçu des bitcoins doit figurer dans cette liste.
   Si les premières adresses ou les soldes diffèrent, vérifiez à nouveau le type, le chemin et la
   phrase secrète. N’envoyez pas de fonds avant que les deux correspondent. L’écran de réception de l’autre wallet
   peut afficher une adresse ultérieure, inutilisée ; c’est normal.
5. **Ethereum et réseaux EVM (seulement si votre wallet DFX les utilise) :** importez les mêmes 12 mots dans
   [MetaMask](https://metamask.io). MetaMask utilise le chemin `m/44'/60'/0'/0/i`, le même que le wallet DFX ; le
   premier compte est donc votre première adresse EVM.

## Voir le solde sans les mots

Dans l’application DFX, *Paramètres → Exportation → Ouvrir votre wallet en dehors de DFX* affiche les données publiques de votre
compte Bitcoin : l’empreinte (fingerprint), la clé du compte (xpub) et un descripteur tel que

```
wpkh([fingerprint/84h/0h/0h]xpub…/<0;1>/*)#checksum
```

Avec lui, une autre application voit votre solde et votre historique, mais **ne peut rien dépenser**. On parle d’un
wallet en lecture seule (watch-only). Copiez le descripteur ou scannez son code QR dans l’autre application. Si une
application n’accepte pas `<0;1>`, utilisez les deux descripteurs séparés (se terminant par `/0/*` et `/1/*`), que
l’application DFX affiche également.

Beaucoup de wallets, par exemple Electrum et BlueWallet, ont besoin de la **clé publique SegWit du compte** (elle
commence par `zpub`), que l’application DFX affiche aussi. Ne leur donnez pas le `xpub` simple : ils le liraient comme
un ancien type de wallet et afficheraient d’autres adresses et aucun solde. Sparrow accepte le `xpub` si vous
choisissez Native SegWit. Dans tous les cas, vérifiez que l’autre application affiche la même première adresse que
l’application DFX.

Le descripteur n’est pas secret comme vos mots – personne ne peut prendre vos fonds avec lui – mais il révèle toutes
vos adresses et votre solde. Ne le partagez qu’avec des applications et des personnes de confiance.

## Bon à savoir

- **Pas de phrase secrète.** Le wallet DFX utilise les 12 mots sans phrase secrète BIP39.
- **Les environnements de test** de DFX utilisent des réseaux de test Bitcoin (testnet4, regtest) : la clé du compte y commence par `tpub`
  (forme SegWit `vpub`) et le chemin est `m/84'/1'/0'`.
- **Si vous n’avez jamais noté vos mots,** vous ne pouvez pas ouvrir le wallet en dehors de DFX. Exportez-les dans
  l’application DFX tant que vous le pouvez encore.
