# Die DFX-Passkey-Wallet: Schlüssel, Sicherheit und Grenzen

Diese Seite erklärt, wie die Passkey-Wallet unter `app.dfx.swiss/wallet` funktioniert: wo ihre Schlüssel liegen, wie
sie geschützt sind, wie die Wallet an DFX gebunden ist und wo ihr Schutz endet. Sie beschreibt die Produktionsversion,
die unter [Grundlage dieser Seite](#grundlage-dieser-seite) genannt ist. Die technischen Einzelheiten stehen am Ende.

## Überblick

Die Passkey-Wallet ist Teil der DFX-App und läuft im Browser. Der Nutzer verwaltet seine Bitcoin selbst: Die Schlüssel
entstehen auf seinem Gerät, DFX erhält sie nicht.

### Was ein Passkey ist

Ein Passkey ist ein digitaler Schlüssel, der ein Passwort ersetzt. Das Gerät oder der Passwortmanager des Nutzers
bewahrt ihn auf und setzt ihn erst nach einer Bestätigung ein, etwa per Gesichtserkennung, Fingerabdruck oder
Geräte-PIN. Die Website bekommt den Passkey selbst nie zu sehen, nur Antworten, die damit erzeugt wurden. Und er gehört fest zu einer Internetadresse, hier zu
`app.dfx.swiss` samt den Adressen darunter.

### Die wichtigsten Fragen in Kürze

| Frage                                       | Antwort                                                                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Wo liegen die Schlüssel?                    | Auf dem Gerät des Nutzers. Bei einer Wallet ohne Passwort berechnet es sie bei der Anmeldung aus einem Wert, den der Passkey im Browser liefert; ohne diesen Wert bleibt die Wallet gesperrt. Bei einer Wallet mit Passwort entschlüsselt es die 12 Wörter mit dem Passwort und berechnet daraus die Schlüssel.                                                |
| Kann DFX auf das Guthaben zugreifen?        | Der Wallet-Server von DFX besitzt weder Schlüssel noch lesbare Wiederherstellungswörter. Ohne sie kann er keine Zahlung unterschreiben. |
| Kann eine Phishing-Seite den Passkey nutzen? | Nicht von einer anderen Domain aus. Der Browser bietet den Passkey nur auf `app.dfx.swiss` und Adressen darunter an, und diese kann nur DFX einrichten. Zudem nimmt der Server eine Anmeldung nur von genau `https://app.dfx.swiss` an.       |
| Was ist, wenn der Passkey verloren geht?    | Mit den 12 Wiederherstellungswörtern lässt sich die Wallet in einer anderen Bitcoin-Wallet öffnen, sofern der Nutzer sie vorher notiert hat. |
| Ist der Nutzer an DFX gebunden?             | Nein. Die Wallet folgt offenen Bitcoin-Standards und lässt sich auch ohne DFX öffnen.                                         |
| Lässt sich das nachprüfen?                  | Ja. Der Quellcode der App, des Wallet-Pakets und des Wallet-Servers ist öffentlich.                                           |

## Schlüssel

In der Regel berechnet das Gerät aus dem Passkey 12 Wörter und daraus die Bitcoin-Schlüssel. Derselbe Passkey ergibt immer dieselbe
Wallet. Wiederherstellungswörter und private Schlüssel verlassen das Gerät nicht unverschlüsselt; nach dem Sperren
werden die Schlüssel im Arbeitsspeicher gelöscht. Der Wallet-Server erhält nie die privaten Schlüssel, die lesbaren Wörter, den
geheimen Wert des Passkeys oder ein Wallet-Passwort. Er erhält den öffentlichen Teil des Passkeys und dessen
unterschriebene Anmeldeantworten, die Bitcoin-Adressen, die Zahlungsaufträge und die fertig unterschriebene Zahlung,
den Lesezugriff für den Verlauf und bei einer Wallet mit Passwort die verschlüsselten Wörter.

### Was wo liegt

| Daten                          | Gerät des Nutzers                                                                                                                              | Wallet-Server von DFX                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Passkey                        | Im Passkey-Speicher des Geräts oder im Passwortmanager                                                                                         | Nur der öffentliche Teil, mit dem sich die Anmeldung prüfen lässt                      |
| 12 Wörter und private Schlüssel | Im Arbeitsspeicher, solange die Wallet offen ist. Für das Neuladen der Seite hält der Browser zusätzlich eine doppelt verschlüsselte, befristete Kopie der Wörter, aus der die Schlüssel neu berechnet werden; nicht bei einer Wallet mit Passwort (siehe [Im Alltag](#im-alltag)) | Nicht in lesbarer Form vorhanden. Passkey-Antworten, die den geheimen Wert des Passkeys enthalten, lehnt der Server ab |
| Adressen und Zahlungen         | Das Gerät berechnet seine Adressen selbst                                                                                                      | Bekannt. Der Server braucht sie, um Guthaben und Verlauf anzuzeigen                    |
| Letzter angezeigter Stand      | Guthaben und Verlauf für die Anzeige ohne Internet, neben der Kopie für das Neuladen. Ohne Schlüssel, Wörter und Adressen                      | Quelle dieser Daten                                                                    |

Sonderfall: Manche Passkeys können technisch keinen Wallet-Schlüssel erzeugen. Dann schützt ein persönliches Passwort
die Wallet, und auf dem Server liegt eine verschlüsselte Fassung der Wörter (siehe
[Wallet mit Passwort](#sonderfall-wallet-mit-passwort)).

## Schutz vor Phishing

Eine nachgebaute Seite ist mit blossem Auge oft schwer zu erkennen. Beim Passkey prüft deshalb der Browser die Adresse,
nicht der Nutzer. Auf `app.dfx.swiss` bietet der Browser den Passkey nach der Bestätigung des Nutzers an, und die
Anmeldung geht weiter. Auf einer Seite unter einer anderen Domain, auch wenn sie gleich aussieht, bietet der Browser den
Passkey nicht an: Ohne Passkey gibt es keinen Schlüssel. Seiten unter Adressen unterhalb von `app.dfx.swiss`
könnten ihn ebenfalls nutzen; einrichten kann sie nur DFX, der die Domain gehört. Der Schutz hält nur, solange DFX unter keiner Adresse unterhalb von
`app.dfx.swiss` Programmcode ausliefert, denn bei einer Wallet ohne Passwort genügt der Wert, den
der Passkey für die Wallet liefert, um die 12 Wörter zu berechnen. Der Server nimmt eine Anmeldung zudem nur von genau
`https://app.dfx.swiss` an.

### Wie die Bindung an DFX umgesetzt ist

1. **Feste Adresse im Programmcode.** Die Adresse `app.dfx.swiss` ist fest in die App eingebaut. Weder ein Server noch
   ein Link kann sie ändern.
2. **Zweite Prüfung auf dem Server.** Der Server nimmt eine Anmeldung nur an, wenn sie von `https://app.dfx.swiss`
   stammt und die Unterschrift des Passkeys stimmt.
3. **Jede Anmeldung ist einmalig.** Zu jeder Anmeldung gehört eine frische Zufallszahl. Sie gilt höchstens fünf Minuten
   und nur ein Mal. Eine abgefangene Antwort lässt sich nicht wiederverwenden.
4. **Nicht in fremde Seiten einbettbar.** Die Wallet-Seite lässt sich nicht in einer fremden Website anzeigen. So kann
   niemand eine eigene Oberfläche darüberlegen.
5. **Nicht in Browsern anderer Apps.** Erkennt die Wallet den eingebauten Browser einer App wie Telegram oder
   Instagram, startet sie dort keine Anmeldung und verweist auf Safari oder Chrome.
6. **Getrennte Testumgebungen.** Die Testversionen von DFX laufen unter eigenen Adressen. Auch sie können einen Passkey
   der echten Wallet nicht verwenden.

::: warning Wo dieser Schutz endet
Er gilt für den Passkey, nicht für die 12 Wiederherstellungswörter. Wer sie auf einer fremden Seite eintippt oder
weitergibt, gibt die Wallet aus der Hand. Die App warnt davor, bevor sie die Wörter zeigt, und hält fest: DFX fragt nie
nach diesen Wörtern, weder am Telefon noch per E-Mail, Chat oder Support.
:::

## Im Alltag

Für eine neue Wallet legt der Nutzer einen Passkey an und bestätigt ihn. Danach öffnet der Passkey die Wallet, sofern
der Browser den PRF-Wert des Passkeys liefert; sonst bleibt sie in diesem Browser gesperrt, auch mit einem
synchronisierten Passkey. Eine Wallet mit Passwort braucht diesen Wert nicht, sondern das Passwort, sofern das Gerät die
Entsperrung nicht gemerkt hat.

### Wie eine Zahlung abläuft

1. **Eingeben (Nutzer):** Empfänger und Betrag. Die App wählt eine Netzwerkgebühr vor.
2. **Vorbereiten (Wallet-Server):** Der Server stellt die Zahlung zusammen. Unterschreiben kann er sie nicht.
3. **Prüfen (Gerät):** Das Gerät vergleicht den Entwurf mit dem Auftrag. Der Nutzer sieht die Zusammenfassung, kann dort
   die Netzwerkgebühr als vorgegebene Stufe oder eigenen Satz ändern und bestätigt. Nach einer Änderung bereitet der
   Server die Zahlung neu vor.
4. **Unterschreiben (Gerät):** Erst jetzt unterschreibt das Gerät. Der Server gibt die fertige Zahlung an das
   Bitcoin-Netzwerk weiter.

In Schritt 3 prüft das Gerät Empfänger, Betrag, Gebühr und ob der nicht ausgegebene Rest, das Wechselgeld, an die
eigene Wallet zurückgeht. Bei der Gebühr prüft es den Satz, den der Server meldet: Bei den Stufen Schnell und Normal darf er den Satz der
Stufe nicht überschreiten, bei Ultra und einem eigenen Satz muss er genau stimmen. Zudem darf die Gesamtgebühr eine
Grenze nicht überschreiten, die es selbst aus diesem Satz und der Grösse der Zahlung berechnet, einschliesslich unbestätigter
Vorgängerzahlungen und eines kleinen, nicht ausgebbaren Rests, wo einer anfällt. Weicht etwas ab, unterschreibt es nicht, und es wird nichts gesendet. Auch die
Empfangsadressen berechnet das Gerät selbst und übernimmt sie nicht ungeprüft vom Server. Eine gesendete Zahlung, die
das Netzwerk noch nicht bestätigt hat, lässt sich unter Umständen stornieren. Auch dabei prüft das Gerät, dass das Geld
an die eigene Wallet zurückgeht.

Ein Verkauf an DFX hat keine eigene Prüfseite: Der Nutzer bestätigt auf der Verkaufsseite, und die App nimmt eine
vorgegebene Gebührenstufe. Zusätzlich zu den Prüfungen oben unterschreibt das Gerät nicht, wenn die Gebühr eine aus dem
aktuellen schnellen Satz des Servers berechnete Grenze überschreitet oder mehr als ein Zehntel des Betrags ausmacht.

### Wann die Wallet offen ist und wann nicht

| Situation                  | Verhalten                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Öffnen                     | Mit dem Passkey. Eine Wallet ohne Passwort braucht zudem den PRF-Wert des Passkeys vom Browser; eine Wallet mit Passwort braucht stattdessen das Passwort, sofern das Gerät die Entsperrung nicht gemerkt hat. Eine Bestätigung am Gerät ist bei jeder Anmeldung Pflicht.                                                                                                                                              |
| Zahlung bei offener Wallet | Der Nutzer bestätigt sie auf der Prüfseite, bei einem Verkauf an DFX auf der Verkaufsseite. Eine weitere Passkey-Abfrage je Zahlung gibt es nicht.                                                                                                                       |
| Automatische Sperre        | Nach 15 Minuten ohne Aktivität. Die App prüft das alle 30 Sekunden, in einem Tab im Hintergrund erst, wenn er wieder angezeigt wird. Danach ist wieder eine Anmeldung nötig. Eine gerade laufende Zahlung kann die Sperre kurz aufschieben.                                                                                      |
| Höchstdauer einer Sitzung  | 12 Stunden auf dem Server. Danach verlangen Aktionen, die den Server brauchen, eine neue Anmeldung, und ein Neuladen der Seite führt zur Anmeldung. Ein offener Tab wird durch diese Grenze nicht selbst gesperrt.                                                                                                                                                                                                              |
| Neu laden oder neuer Tab   | Innerhalb dieser Zeiten bleibt die Wallet in diesem Browser offen, auch in einem neuen Tab, solange kein anderer Tab sie hält (wo der Browser Web Locks unterstützt), sofern der Server die Sitzung bestätigt. Ist der Server nicht erreichbar, zeigt die App höchstens den zuletzt angezeigten Stand zum Lesen an, sofern eine passende Kopie davon auf dem Gerät liegt; bei einer Wallet mit Passwort nur, wenn das Gerät die Entsperrung gemerkt hat. Bei einer Wallet ohne Passwort liegen dafür die 12 Wörter doppelt verschlüsselt im Browser. Zum Öffnen braucht es einen Schlüssel dieses Browsers und einen zweiten, den der Server nur für die laufende Sitzung herausgibt. Eine Wallet mit Passwort legt keine Wörter im Browser ab; sie öffnet sich mit der auf dem Gerät gemerkten Entsperrung oder fragt nach dem Passwort. |
| Abmelden                   | Sperrt die Wallet und verhindert, dass diese Kopie sie beim normalen Neuladen wieder öffnet. Danach versucht die App, die Kopie zu löschen und die Sitzung auf dem Server zu beenden. Schlägt das Abmelden beim Server fehl, kann die Sitzung auf dem Server bis zu ihrem Ablauf gültig bleiben, höchstens 12 Stunden nach der Anmeldung. Auf gemeinsam genutzten Geräten sollte man sich immer abmelden.                                                                                                              |
| Passkey sperren            | In den Einstellungen möglich und endgültig. Mit dem Passkey ist danach keine Anmeldung mehr möglich, und alle Sitzungen auf dem Server enden. Das Sperren löscht den Passkey nicht vom Gerät und ändert weder die Schlüssel der Wallet noch ihre 12 Wörter: Wer die Wörter kennt, kann das Guthaben weiterhin ausgeben. Jedes Sperren verlangt ein Häkchen in einer Checkbox und eine letzte Bestätigung mit dem zu sperrenden Passkey. Ist es der einzige aktive Passkey, warnt die App zusätzlich.                                                                    |

## Wiederherstellung

Die 12 Wiederherstellungswörter sind der Generalschlüssel. Mit ihnen lässt sich die Wallet auch dann öffnen, wenn der
Passkey fehlt oder DFX nicht erreichbar ist. Die beiden Wege in die Wallet sind der Passkey, unter den oben beim Öffnen genannten Bedingungen, und die 12 Wörter.

- **In der geöffneten Wallet abrufbar.** Die Wörter stehen unter
  *Einstellungen → Export → Wiederherstellungsphrase exportieren*. Vorher bestätigt der Nutzer sechs
  Sicherheitshinweise und dann seinen Passkey, bei einer Wallet mit Passwort das Passwort. Eine Wallet mit
  Passwort braucht dafür eine Verbindung zum Wallet-Server.
- **Freiwillig.** Die App verlangt beim Anlegen keine Sicherung und erinnert auch nicht daran. Ob und wann der Nutzer
  die Wörter notiert, entscheidet er selbst.
- **Offener Standard.** Die Wörter funktionieren in anderen Bitcoin-Wallets. Die App nennt als Beispiele Sparrow,
  BlueWallet, Electrum und Blockstream App und zeigt die nötigen Einstellungen. Die Schritte stehen in der Anleitung
  [Deine DFX-Wallet in einer anderen App öffnen](https://docs.dfx.swiss/de/wallet-exit.html).
- **Probe möglich.** Nach dem Notieren kann der Nutzer einige Wörter abfragen lassen und so prüfen, ob er sie richtig
  aufgeschrieben hat.

### Was passiert, wenn …

| Fall                                              | Folge                                                                                                                                                                                              |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| das Gerät verloren geht                           | Innerhalb von 15 Minuten nach der letzten Aktivität und höchstens 12 Stunden nach der Anmeldung kann sich die Wallet in diesem Browser ohne neue Passkey-Bestätigung wieder öffnen; eine Wallet mit Passwort kann trotzdem nach dem Passwort fragen. Danach braucht eine Anmeldung die Benutzerprüfung auf dem Gerät oder im Passwortmanager, etwa per Gesicht, Finger oder Geräte-PIN, bei einer Wallet mit Passwort zudem das Passwort, sofern das Gerät die Entsperrung nicht gemerkt hat. Ob der Passkey die Wallet auf einem neuen Gerät öffnet, hängt davon ab, ob der Passwortmanager ihn auf andere Geräte überträgt und, bei einer Wallet ohne Passwort, ob der Browser dort seinen PRF-Wert liefert. Sonst helfen die 12 Wörter. |
| DFX nicht erreichbar ist                          | Die Bitcoin liegen im Bitcoin-Netzwerk, nicht bei DFX. Mit den notierten Wörtern sind sie in einer anderen Wallet verfügbar.                                                                       |
| jemand die Datenbank des Wallet-Servers stiehlt   | Darin stehen Adressen und öffentliche Schlüssel, aber keine lesbaren Wiederherstellungswörter und keine privaten Schlüssel.                                                                        |
| jemand die 12 Wörter erfährt                      | Er kann über das gesamte Guthaben verfügen, auch ohne Passkey.                                                                                                                                     |
| Passkey und Wörter verloren sind                  | Das Guthaben ist verloren. DFX kann weder das eine noch das andere wiederherstellen. Nur solange noch eine Sitzung offen ist, lässt es sich noch an eine andere Wallet senden; eine Wallet mit Passwort kann dann zudem ihre Wörter mit dem Passwort exportieren, wenn der Wallet-Server erreichbar ist.                                                                                                               |

### Sonderfall: Wallet mit Passwort

Nicht jeder Passkey kann einen Wallet-Schlüssel erzeugen. In diesem Fall erstellt das Gerät die 12 Wörter per Zufall
und verschlüsselt sie mit einem persönlichen Passwort von mindestens 10 Zeichen. Auf dem Server liegt nur die
verschlüsselte Fassung, das Passwort kennt DFX nicht und kann es nicht zurücksetzen. Zum Öffnen braucht es Passkey und
Passwort. Auf Wunsch merkt sich ein Gerät die Entsperrung für höchstens 7 Tage; dort genügt dann die
Anmeldung mit dem Passkey. Die automatische Sperre und die Höchstdauer einer Sitzung gelten weiter.

## DFX-Konto und Funktionen

Kaufen und Verkaufen gehören zur Wallet. Dafür meldet sie sich beim DFX-Konto an. Den Zugriff auf die Schlüssel gibt
sie dabei nicht ab.

- **Kaufen per Banküberweisung.** Der Nutzer überweist an die Bankverbindung, die die App anzeigt. DFX zahlt die Bitcoin an die Adresse aus, mit der sich
  die Wallet angemeldet hat.
- **Verkaufen auf das Bankkonto.** Nach der Bestätigung sendet die Wallet den Betrag an DFX, und DFX zahlt auf die
  gewählte IBAN aus. Dabei gelten dieselben Prüfungen wie bei jeder Zahlung, dazu die oben beschriebenen Gebührengrenzen für einen Verkauf.
- **Anmeldung beim DFX-Konto.** Das Gerät unterschreibt dafür ausschliesslich den festen DFX-Anmeldetext für die
  eigene Adresse. Jeden anderen Text lehnt es ab.
- **Verlauf nur zum Lesen.** Um Käufe und Verkäufe im Verlauf anzuzeigen, erhält der Wallet-Server einen reinen
  Lesezugriff. Er kann damit kein Geld bewegen und das Konto nicht ändern.

Für Kauf und Verkauf kann DFX eine Identitätsprüfung und persönliche Angaben verlangen. Die Identitätsprüfung und die
dafür verlangten Angaben laufen über die Prüfseiten der DFX-App, nicht in der Wallet. Das Bankkonto (IBAN) für einen Verkauf wird direkt auf der Verkaufsseite der Wallet eingegeben oder ausgewählt.

### Was verfügbar ist

| Bereich               | Funktionen in der Produktion                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Senden und Empfangen  | Bitcoin, mit wählbarer Netzwerkgebühr und Eingabe in Bitcoin oder Währung. Unbestätigte Zahlungen lassen sich unter Umständen stornieren |
| Kaufen und Verkaufen  | Per Bank über DFX, auf eigenen Seiten der Wallet                                                                                     |
| Anzeige               | Guthaben mit Gegenwert in Währung, Verlauf, zuletzt geladener Stand auch offline, nur zum Lesen                                                     |
| Belege und Export     | Zahlungsbelege als PDF, Verlauf als CSV für CoinTracking                                                                             |
| Unabhängigkeit        | Wiederherstellungswörter und Angaben zum Öffnen ausserhalb von DFX                                                                   |
| Nicht verfügbar       | Andere Blockchains, Lightning, Import bestehender Wallets, Hardware-Wallets                                                          |
| Voraussetzungen       | Browser mit Passkey-Unterstützung; ein Browser, der die Passkey-Erweiterung PRF als nicht unterstützt meldet, wird abgewiesen. Mindestens iOS 18, iPadOS 18 oder Android 9                                                       |

## Grenzen

- **Das Gerät muss vertrauenswürdig sein.** Schadsoftware oder eine bösartige Browser-Erweiterung mit Zugriff auf die
  Seite kann eine offene Wallet missbrauchen.
- **Die Wallet ist eine Web-App.** Der Programmcode kommt von `app.dfx.swiss`. Die Sicherheit setzt voraus, dass er
  dort unverändert ausgeliefert wird.
- **Passkey-Speicher des Nutzers.** Wer Zugang zum Passwortmanager und zur Entsperrung des Geräts hat, kann auch den
  Passkey benutzen.
- **Eine bestätigte Zahlung lässt sich nicht stornieren.** Das Gerät stellt sicher, dass die Zahlung dem Auftrag entspricht. Ob die
  eingegebene Adresse die richtige ist, muss der Nutzer prüfen.

## Technische Eckdaten

| Thema                  | Angabe                                                                         |
| ---------------------- | ------------------------------------------------------------------------------ |
| Anmeldung              | WebAuthn mit Pflicht zur Nutzerbestätigung, gebunden an `app.dfx.swiss`        |
| Schlüsselableitung     | PRF-Erweiterung des Passkeys, HKDF-SHA-256, 12 Wörter nach BIP-39 (128 Bit)    |
| Bitcoin-Konto          | BIP-84 (Native SegWit), Zahlungsentwurf als PSBT, Unterschrift auf dem Gerät   |
| Kopie für das Neuladen | AES-256-GCM in zwei Schichten, Browser-Schlüssel nicht exportierbar            |
| Wallet mit Passwort    | AES-256-GCM, Passwortschutz mit Argon2id (64 MiB, 3 Durchgänge)                |

## Grundlage dieser Seite

Die Angaben zur Wallet stammen aus dem Quellcode der Produktion und den am 18. Dezember 2026 aktiven Einstellungen. Die
Erläuterungen zu Passkeys und Bitcoin allgemein folgen den offenen Standards. Der Code ist öffentlich und steht unter
der MIT-Lizenz. Spätere Versionen können abweichen. Diese Seite ist kein externes Sicherheitsgutachten.

| Teil                       | Quelle                                                                   | Geprüfter Stand                  |
| -------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| App und Oberfläche         | [github.com/DFXswiss/app](https://github.com/DFXswiss/app)               | `13cbc1fa`                       |
| Schlüssel und Unterschrift | [github.com/DFXswiss/packages](https://github.com/DFXswiss/packages)     | `@dfx.swiss/wallet` 1.1.0-beta.2 |
| Wallet-Server              | [github.com/DFXswiss/wallet-api](https://github.com/DFXswiss/wallet-api) | `4188024d`                       |
