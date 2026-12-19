# The DFX passkey wallet: keys, security and limits

This page explains how the passkey wallet at `app.dfx.swiss/wallet` works: where its keys are kept, how they are
protected, how the wallet is tied to DFX and where its protection ends. It describes the production version named
under [Basis of this page](#basis-of-this-page). The technical details are summarised at the end.

## Overview

The passkey wallet is part of the DFX app and runs in the browser. Users hold their own bitcoin: the keys are created
on their device and are not passed to DFX.

### What a passkey is

A passkey is a digital key that replaces a password. The user's device or password manager stores it and lets it be
used only after the user confirms, for example with face recognition, a fingerprint or the device PIN. The website
never gets to see the passkey itself, only answers produced with it. And it is tied to one internet address, in this case `app.dfx.swiss`,
including the addresses below it.

### The main questions in brief

| Question                             | Answer                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Where are the keys?                  | On the user's device. For a wallet without a password, it calculates them at sign-in from a value the passkey returns in the browser; without this value, the wallet stays locked. For a wallet with a password, it decrypts the 12 words with the password and calculates the keys from them.                                                    |
| Can DFX access the funds?            | The DFX wallet server holds neither keys nor readable recovery words. Without them it cannot sign a payment.            |
| Can a phishing site use the passkey? | Not from another domain. The browser offers the passkey only on `app.dfx.swiss` and addresses below it, which only DFX can set up. The server also accepts a sign-in only from exactly `https://app.dfx.swiss`.                      |
| What if the passkey is lost?         | The 12 recovery words open the wallet in another Bitcoin wallet, provided the user wrote them down beforehand.          |
| Is the user tied to DFX?             | No. The wallet follows open Bitcoin standards and can also be opened without DFX.                                        |
| Can this be checked?                 | Yes. The source code of the app, the wallet package and the wallet server is public.                                     |

## Keys

As a rule, the device calculates 12 words from the passkey, and from these the Bitcoin keys. The same passkey always results in
the same wallet. The recovery words and the private keys do not leave the device unencrypted; when the wallet locks,
the keys are deleted from memory. The wallet server never receives the private keys, the readable words, the
passkey's secret value or a wallet password. It receives the public part of the passkey and its signed sign-in
responses, the Bitcoin addresses, the payment requests and the signed payment, the read-only access for the history
and, for a wallet with a password, the encrypted words.

### What is kept where

| Data                      | User's device                                                                                                                          | DFX wallet server                                                                     |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Passkey                   | In the device's passkey storage or in the password manager                                                                             | Only the public part, which is used to verify the sign-in                             |
| 12 words and private keys | In memory while the wallet is open. For page reloads, the browser also keeps a double-encrypted, time-limited copy of the words, from which the keys are calculated again; not for a wallet with a password (see [Everyday use](#everyday-use)) | Not present in readable form. The server rejects passkey responses that contain the passkey's secret value |
| Addresses and payments    | The device calculates its own addresses                                                                                                | Known. The server needs them to show balance and history                              |
| Last displayed state      | Balance and history for display without internet, next to the copy for page reloads. No keys, words or addresses                       | Source of this data                                                                   |

Special case: some passkeys are technically unable to produce a wallet key. A personal password then protects the
wallet, and the server stores an encrypted version of the words (see
[Wallet with a password](#special-case-wallet-with-a-password)).

## Phishing protection

A copied page is often hard to spot with the naked eye. With a passkey, it is therefore the browser that checks the
address, not the user. On `app.dfx.swiss`, the browser offers the passkey after the user confirms, and the
sign-in goes ahead. On a page at another domain, even one that looks the same, the browser does not offer the passkey: without
the passkey there is no key. Pages at addresses below `app.dfx.swiss` could also use
it; only DFX, which owns the domain, can set them up. The protection holds only as long as DFX serves no program code
at any address below `app.dfx.swiss`, because for a wallet without a password the value the passkey returns
for the wallet is enough to calculate the 12 words. The server also accepts a sign-in only from exactly `https://app.dfx.swiss`.

### How the wallet is tied to DFX

1. **Fixed address in the program code.** The address `app.dfx.swiss` is built into the app. Neither a server nor a
   link can change it.
2. **Second check on the server.** The server accepts a sign-in only if it comes from `https://app.dfx.swiss` and the
   passkey's signature is valid.
3. **Every sign-in is unique.** Each sign-in uses a fresh random number. It is valid for at most five minutes and only once. An
   intercepted response cannot be reused.
4. **Cannot be embedded in other sites.** The wallet page cannot be displayed inside another website. Nobody can place
   their own interface on top of it that way.
5. **Not inside other apps' browsers.** If the wallet detects the built-in browser of an app such as Telegram or
   Instagram, it does not start a sign-in there and refers the user to Safari or Chrome.
6. **Separate test environments.** The DFX test versions run at their own addresses. They cannot use a passkey of the
   live wallet either.

::: warning Where this protection ends
It covers the passkey, not the 12 recovery words. Anyone who types them into another site or passes them on gives the
wallet away. The app warns about this before it shows the words, and states that DFX never asks for them, whether by
phone, e-mail, chat or support.
:::

## Everyday use

To create a new wallet, the user creates a passkey and confirms it. From then on, the passkey opens the wallet,
provided the browser returns the passkey's PRF value; otherwise the wallet stays locked in that browser, even with a
synchronised passkey. A wallet with a password does not need this value; it needs the password, unless this device
remembers the unlock.

### How a payment works

1. **Enter (user):** recipient and amount. The app preselects a network fee.
2. **Prepare (wallet server):** the server puts the payment together. It cannot sign it.
3. **Check (device):** the device compares the draft with the request. The user sees the summary, can change the network fee there, as a
   preset level or a custom rate, and confirms. After a change, the server prepares the payment again.
4. **Sign (device):** only now does the device sign. The server passes the finished payment on to the Bitcoin
   network.

In step 3, the device checks the recipient, the amount, the fee and whether the unspent remainder, the change,
returns to the user's own wallet. For the fee, it checks the rate the server reports: for the Fast and Normal levels it must not exceed the
level's rate, for Ultra and a custom rate it must match exactly. It also checks that the total fee stays within a limit it calculates itself from this rate and the size of the payment, including unconfirmed parent
payments, plus a small unspendable remainder where one occurs. If anything differs, it does not sign and nothing is sent. The device also
calculates receiving addresses itself and does not accept them unchecked from the server. A payment that the network
has not yet confirmed can be cancelled in some cases. Here too, the device checks that the money returns to the
user's own wallet.

A sale to DFX has no separate review page: the user confirms on the sale page, and the app uses a preset fee level. In
addition to the checks above, the device does not sign if the fee exceeds a limit calculated from the server's current
fast rate or is more than a tenth of the amount.

### When the wallet is open and when it is not

| Situation                       | Behaviour                                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opening                         | With the passkey. A wallet without a password also needs the passkey's PRF value from the browser; a wallet with a password needs the password instead, unless this device remembers the unlock. Confirmation on the device is mandatory at every sign-in.                                                                                                                                  |
| Paying while the wallet is open | The user confirms on the review page, for a sale to DFX on the sale page. There is no additional passkey prompt for each payment.                                                                                                               |
| Automatic lock                  | After 15 minutes without activity. The app checks this every 30 seconds; in a tab in the background, only once the tab is shown again. Signing in is then required again. A payment in progress can briefly delay the lock.                                                                                    |
| Maximum session length          | 12 hours on the server. After that, actions that need the server require a new sign-in, and reloading the page leads to the sign-in screen. The limit does not lock an open tab by itself.                                                                                                                                                                                                     |
| Reloading or new tab            | Within these limits the wallet stays open in this browser, also in a new tab as long as no other tab holds it (where the browser supports Web Locks), provided the server confirms the session. If the server cannot be reached, the app shows at most the last displayed state, read-only, if a matching copy of it is on this device; for a wallet with a password, only if this device remembers the unlock. For a wallet without a password, the 12 words are kept in the browser for this purpose, encrypted twice. Opening them takes one key held by this browser and a second one that the server hands out only for the current session. A wallet with a password keeps no words in the browser; it opens with the unlock remembered on this device or asks for the password. |
| Signing out                     | Locks the wallet and prevents this copy from opening it again on a normal reload. The app then tries to delete the copy and to end the session on the server. If the server sign-out fails, the session on the server can stay valid until it expires, at most 12 hours after sign-in. Users should always sign out on shared devices.                                                                                                                     |
| Block passkey                   | Possible in the settings, and permanent. The passkey can then no longer sign in, and all sessions on the server end. Blocking does not delete the passkey from the device and does not change the wallet's keys or its 12 words: anyone who knows the words can still spend the funds. Each block needs a tick in a checkbox and a last confirmation with the passkey being blocked. If it is the only active passkey, the app also warns the user.                                                       |

## Recovery

The 12 recovery words are the master key. They open the wallet even if the passkey is missing or DFX cannot be
reached. The two ways into the wallet are the passkey, under the conditions given for opening above, and the 12 words.

- **Available in the open wallet.** The words are under *Settings → Export → Export recovery phrase*.
  The user first confirms six safety notices and then the passkey, or the password for a wallet with a password.
  A wallet with a password needs a connection to the wallet server for this.
- **Voluntary.** The app does not require a backup when the wallet is created, and does not send reminders. Whether
  and when to write the words down is up to the user.
- **Open standard.** The words work in other Bitcoin wallets. The app names Sparrow, BlueWallet, Electrum and
  Blockstream App as examples and shows the settings needed. The steps are in the guide
  [Open your DFX wallet in another app](https://docs.dfx.swiss/en/wallet-exit.html).
- **Optional self-check.** After writing the words down, users can have the app ask for a few of them to check that
  they copied them correctly.

### What happens if …

| Case                                     | Consequence                                                                                                                                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| the device is lost                       | Within 15 minutes of the last activity and at most 12 hours after sign-in, the wallet can open again in this browser without a new passkey confirmation; a wallet with a password may still ask for the password. After that, signing in needs the user to be verified on the device or in the password manager, for example by face, finger or device PIN, and for a wallet with a password also the password, unless this device remembers the unlock. Whether the passkey opens the wallet on a new device depends on whether the password manager carries it over to other devices and, for a wallet without a password, whether the browser there returns its PRF value. Otherwise the 12 words help. |
| DFX cannot be reached                    | The bitcoin are on the Bitcoin network, not with DFX. With the words written down, they are available in another wallet.                                                                     |
| someone steals the wallet server's database | It contains addresses and public keys, but no readable recovery words and no private keys.                                                                                                |
| someone learns the 12 words              | That person can spend all the funds, even without the passkey.                                                                                                                                |
| both passkey and words are lost          | The funds are lost. DFX cannot restore either of them. Only while a session is still open can the funds still be sent to another wallet; a wallet with a password can then also export its words with the password, if the wallet server can be reached.                                                                                                                                        |

### Special case: wallet with a password

Not every passkey can produce a wallet key. In that case the device generates the 12 words at random and encrypts them
with a personal password of at least 10 characters. The server stores only the encrypted version; DFX does not know the
password and cannot reset it. Opening the wallet takes both passkey and password. If the user wishes, a device can
remember the unlock for up to 7 days, so that signing in with the passkey is enough there. The automatic lock and the
maximum session length still apply.

## DFX account and features

Buying and selling are part of the wallet. For this, it signs in to the DFX account. It does not hand over access to
the keys.

- **Buying by bank transfer.** The user transfers the money to the bank details shown in the app. DFX pays out the bitcoin to the address the wallet
  signed in with.
- **Selling to a bank account.** After confirmation, the wallet sends the amount to DFX, and DFX pays out to the chosen
  IBAN. The same checks apply as for any payment, plus the fee limits for a sale described above.
- **Signing in to the DFX account.** For this, the device signs only the fixed DFX login text for its own address. It
  refuses any other text.
- **Read-only history.** To show purchases and sales in the history, the wallet server receives read-only access. It
  cannot use it to move money or change the account.

DFX may require identity verification and personal details for buying and selling. Identity verification and the
details it asks for are handled on the verification pages of the DFX app, not in the wallet. The bank account (IBAN) for a sale is entered or selected directly on the wallet's sale page.

### What is available

| Area                | Features in production                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Send and receive    | Bitcoin, with a choice of network fee and amounts entered in bitcoin or in a currency. Unconfirmed payments can be cancelled in some cases |
| Buy and sell        | By bank via DFX, on the wallet's own pages                                                                                       |
| Display             | Balance with its value in a currency, history, last loaded state also offline, read-only                                                    |
| Receipts and export | Payment receipts as PDF, history as CSV for CoinTracking                                                                         |
| Independence        | Recovery words and the details needed to open the wallet outside DFX                                                             |
| Not available       | Other blockchains, Lightning, import of existing wallets, hardware wallets                                                       |
| Requirements        | Browser with passkey support; a browser that reports no support for the passkey extension PRF is refused. At least iOS 18, iPadOS 18 or Android 9                                                            |

## Limits

- **The device must be trustworthy.** Malware or a malicious browser extension with access to the page can misuse an
  open wallet.
- **The wallet is a web app.** The program code comes from `app.dfx.swiss`. Security depends on it being delivered from
  there unaltered.
- **The user's passkey storage.** Anyone with access to the password manager and the means to unlock the device can
  also use the passkey.
- **A confirmed payment cannot be cancelled.** The device makes sure that the payment matches the request. Whether the address
  entered is the right one is for the user to check.

## Technical summary

| Topic                  | Detail                                                                   |
| ---------------------- | ------------------------------------------------------------------------ |
| Sign-in                | WebAuthn with mandatory user verification, bound to `app.dfx.swiss`      |
| Key derivation         | PRF extension of the passkey, HKDF-SHA-256, 12 BIP-39 words (128 bits)   |
| Bitcoin account        | BIP-84 (native SegWit), payment draft as PSBT, signed on the device      |
| Copy for page reloads  | AES-256-GCM in two layers, browser key not exportable                    |
| Wallet with a password | AES-256-GCM, password protection with Argon2id (64 MiB, 3 passes)        |

## Basis of this page

The information about the wallet comes from the production source code and the settings active on 18 December 2026.
General explanations of passkeys and Bitcoin follow the open standards. The code is public and available under the MIT
licence. Later versions may differ. This page is not an external security audit.

| Part                | Source                                                        | Version reviewed               |
| ------------------- | ------------------------------------------------------------- | ------------------------------ |
| App and interface   | [github.com/DFXswiss/app](https://github.com/DFXswiss/app)    | `13cbc1fa`                     |
| Keys and signing    | [github.com/DFXswiss/packages](https://github.com/DFXswiss/packages) | `@dfx.swiss/wallet` 1.1.0-beta.2 |
| Wallet server       | [github.com/DFXswiss/wallet-api](https://github.com/DFXswiss/wallet-api) | `4188024d`                |
