# Open your DFX wallet in another app

The DFX passkey wallet is built on open standards (BIP39, BIP32, BIP84). You do not need DFX to reach your
Bitcoin: with your 12 recovery words, any standard Bitcoin wallet can open the same wallet. This page explains how,
for the case that DFX or the DFX app is ever not available.

::: danger Never enter your words on a website
DFX never asks for your 12 words – not by phone, e-mail, chat or support. Type them only into a wallet app that
you installed yourself from its official source. Anyone who asks you for your words wants to steal your funds.
:::

## What you need

- **Your 12 recovery words.** In the DFX app you find them under *Settings → Export → Export recovery phrase*.
  Without the words the restore does not work: your passkey opens the wallet only on `app.dfx.swiss`, not in
  another app.
- **One of these wallets:** [Sparrow](https://sparrowwallet.com), [BlueWallet](https://bluewallet.io),
  [Electrum](https://electrum.org) or [Blockstream App](https://blockstream.com/app/). Install it only from the
  official website or the official app store.

## Step by step

1. **Have your 12 words ready.** Write them on paper; do not store them as a photo or in a cloud. While the DFX
   app still works, also note the first Bitcoin address it shows under *Settings → Export → Open your wallet outside DFX*;
   you use it in step 4.
2. **Install one of the wallets above.**
3. **Restore the wallet.** Choose the option to restore or import an existing wallet and enter the 12 words in
   their order. Where the wallet asks for them, choose these settings:

   | Setting           | Value                     |
   | ----------------- | ------------------------- |
   | Wallet type       | Native SegWit (BIP84)     |
   | Derivation path   | `m/84'/0'/0'`             |
   | Passphrase        | none (leave empty)        |

   Some wallets name the type "Native SegWit", "P2WPKH" or "bc1"; some choose it and the path by themselves and
   ask for nothing. If the wallet asks for a seed type, choose "BIP39". Electrum does not ask: choose "Standard
   wallet", then "I already have a seed", open **Options**, tick **BIP39 seed**, then choose "native segwit
   (p2wpkh)" and keep the path `m/84'/0'/0'` (Electrum writes it `m/84h/0h/0h`; `h` and `'` mean the same).
4. **Check the result.** The first address in the other wallet's address list (in Sparrow the *Addresses* tab; in
   Electrum first tick *View → Addresses*, then open the *Addresses* tab) must be the same as the first Bitcoin
   address you noted from the DFX app (*Settings → Export → Open your wallet outside DFX*), and the balance must match the
   last balance in the DFX app. If you could not note the address, an address you once received Bitcoin on must
   appear in that list. If the first addresses or the balances differ, check the type, the path and the passphrase
   again. Do not send funds before both match. The receive screen of the other wallet may show a later, unused
   address; that is normal.
5. **Ethereum and EVM networks (only if your DFX wallet uses them):** import the same 12 words into
   [MetaMask](https://metamask.io). MetaMask uses the path `m/44'/60'/0'/0/i`, the same as the DFX wallet, so the
   first account is your first EVM address.

## Watch the balance without the words

In the DFX app, *Settings → Export → Open your wallet outside DFX* shows the public data of your Bitcoin account: the
fingerprint, the account key (xpub) and an output descriptor such as

```
wpkh([fingerprint/84h/0h/0h]xpub…/<0;1>/*)#checksum
```

With it, another app can show your balance and history, but it **cannot spend anything**. This is called a
watch-only wallet. Copy the descriptor or scan its QR code in the other app. If an app does not accept `<0;1>`,
use the two single descriptors (ending in `/0/*` and `/1/*`), which the DFX app shows as well.

Many wallets, for example Electrum and BlueWallet, need the **SegWit account public key** (it starts with `zpub`),
which the DFX app also shows. Do not give them the plain `xpub`: they would read it as an old wallet type and show
other addresses and no balance. Sparrow accepts the `xpub` when you choose Native SegWit. Whatever you use, check
that the other app shows the same first address as the DFX app.

The descriptor is not secret in the sense of your words – nobody can take your funds with it – but it reveals
all your addresses and your balance. Share it only with apps and people you trust.

## Good to know

- **No passphrase.** The DFX wallet uses the 12 words without a BIP39 passphrase.
- **Test environments** of DFX use Bitcoin test networks (testnet4, regtest): there the account key starts with `tpub` (SegWit form
  `vpub`) and the path is `m/84'/1'/0'`.
- **If you never wrote down your words,** you cannot open the wallet outside DFX. Export them in the DFX app while
  you still can.
