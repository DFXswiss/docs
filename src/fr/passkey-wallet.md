# Le wallet passkey de DFX : clés, sécurité et limites

Cette page explique comment fonctionne le wallet passkey à l’adresse `app.dfx.swiss/wallet` : où se trouvent ses clés,
comment elles sont protégées, comment le wallet est lié à DFX et où sa protection s’arrête. Elle décrit la version de
production indiquée sous [Base de cette page](#base-de-cette-page). Les détails techniques sont résumés à la fin.

## Vue d’ensemble

Le wallet passkey fait partie de l’application DFX et fonctionne dans le navigateur. L’utilisateur gère lui-même ses
bitcoins : les clés sont créées sur son appareil, DFX ne les reçoit pas.

### Ce qu’est une passkey

Une passkey est une clé numérique qui remplace un mot de passe. L’appareil ou le gestionnaire de mots de passe de
l’utilisateur la conserve et ne l’utilise qu’après une confirmation, par exemple par reconnaissance faciale, empreinte
digitale ou code PIN de l’appareil. Le site web ne voit jamais la passkey elle-même, seulement des réponses produites avec elle. Et elle est liée à une seule
adresse internet, ici `app.dfx.swiss`, y compris les adresses situées en dessous.

### Les principales questions en bref

| Question                                         | Réponse                                                                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Où se trouvent les clés ?                        | Sur l’appareil de l’utilisateur. Pour un wallet sans mot de passe, il les calcule lors de la connexion à partir d’une valeur que la passkey fournit dans le navigateur ; sans cette valeur, le wallet reste verrouillé. Pour un wallet avec mot de passe, il déchiffre les 12 mots avec le mot de passe et en calcule les clés.                              |
| DFX peut-il accéder aux fonds ?                  | Le serveur wallet de DFX ne possède ni les clés ni des mots de récupération lisibles. Sans eux, il ne peut signer aucun paiement. |
| Un site de phishing peut-il utiliser la passkey ? | Pas depuis un autre domaine. Le navigateur ne propose la passkey que sur `app.dfx.swiss` et les adresses situées en dessous, que seul DFX peut créer. De plus, le serveur n’accepte une connexion que depuis exactement `https://app.dfx.swiss`.                |
| Que se passe-t-il si la passkey est perdue ?     | Les 12 mots de récupération ouvrent le wallet dans un autre wallet Bitcoin, à condition que l’utilisateur les ait notés auparavant. |
| L’utilisateur est-il lié à DFX ?                 | Non. Le wallet suit des standards Bitcoin ouverts et peut aussi être ouvert sans DFX.                                     |
| Peut-on le vérifier ?                            | Oui. Le code source de l’application, du paquet wallet et du serveur wallet est public.                                   |

## Clés

En règle générale, l’appareil calcule 12 mots à partir de la passkey, puis à partir de ceux-ci les clés Bitcoin. La même passkey donne
toujours le même wallet. Les mots de récupération et les clés privées ne quittent pas l’appareil sans être chiffrés ;
au verrouillage, les clés sont effacées de la mémoire. Le serveur wallet ne reçoit jamais les clés privées, les mots en clair, la
valeur secrète de la passkey ni un mot de passe du wallet. Il reçoit la partie publique de la passkey et ses réponses
de connexion signées, les adresses Bitcoin, les ordres de paiement et le paiement signé, l’accès en lecture seule pour
l’historique et, pour un wallet avec mot de passe, les mots chiffrés.

### Ce qui se trouve où

| Données                     | Appareil de l’utilisateur                                                                                                                                  | Serveur wallet de DFX                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Passkey                     | Dans le stockage de passkeys de l’appareil ou dans le gestionnaire de mots de passe                                                                        | Uniquement la partie publique, qui sert à vérifier la connexion                          |
| 12 mots et clés privées     | En mémoire tant que le wallet est ouvert. Pour le rechargement de la page, le navigateur conserve en plus une copie des mots doublement chiffrée et limitée dans le temps, à partir de laquelle les clés sont recalculées ; pas pour un wallet avec mot de passe (voir [Au quotidien](#au-quotidien)) | Absents en clair. Le serveur refuse les réponses de passkey qui contiennent la valeur secrète de la passkey |
| Adresses et paiements       | L’appareil calcule lui-même ses adresses                                                                                                                   | Connus. Le serveur en a besoin pour afficher le solde et l’historique                    |
| Dernier état affiché        | Solde et historique pour l’affichage sans internet, à côté de la copie pour le rechargement. Sans clés, sans mots et sans adresses                         | Source de ces données                                                                    |

Cas particulier : certaines passkeys ne peuvent techniquement pas produire de clé de wallet. Un mot de passe personnel
protège alors le wallet, et le serveur conserve une version chiffrée des mots (voir
[Wallet avec mot de passe](#cas-particulier-wallet-avec-mot-de-passe)).

## Protection contre le phishing

Une copie d’un site est souvent difficile à reconnaître à l’œil nu. Avec une passkey, c’est donc le navigateur qui
vérifie l’adresse, et non l’utilisateur. Sur `app.dfx.swiss`, le navigateur propose la passkey après la confirmation
de l’utilisateur, et la connexion se poursuit. Sur un site d’un autre domaine, même s’il a le même aspect, le navigateur ne
propose pas la passkey : sans passkey, pas de clé. Des pages à des adresses situées sous `app.dfx.swiss`
pourraient aussi l’utiliser ; seul DFX, à qui appartient le domaine, peut les créer. Cette protection ne tient que tant que DFX ne sert
aucun code de programme sous `app.dfx.swiss`, car pour un wallet sans mot de passe, la valeur que la
passkey fournit au wallet suffit à calculer les 12 mots. De plus, le serveur n’accepte une connexion que depuis exactement
`https://app.dfx.swiss`.

### Comment le lien avec DFX est mis en œuvre

1. **Adresse fixe dans le code.** L’adresse `app.dfx.swiss` est intégrée de façon fixe dans l’application. Ni un
   serveur ni un lien ne peut la modifier.
2. **Seconde vérification sur le serveur.** Le serveur n’accepte une connexion que si elle provient de
   `https://app.dfx.swiss` et que la signature de la passkey est valable.
3. **Chaque connexion est unique.** Chaque connexion utilise un nouveau nombre aléatoire. Il est valable cinq minutes
   au plus et une seule fois. Une réponse interceptée ne peut pas être réutilisée.
4. **Pas d’intégration dans d’autres sites.** La page du wallet ne peut pas être affichée à l’intérieur d’un autre site
   web. Personne ne peut ainsi superposer sa propre interface.
5. **Pas dans les navigateurs d’autres applications.** Si le wallet détecte le navigateur intégré d’une application
   comme Telegram ou Instagram, il n’y lance pas de connexion et renvoie vers Safari ou Chrome.
6. **Environnements de test séparés.** Les versions de test de DFX fonctionnent à leurs propres adresses. Elles ne
   peuvent pas non plus utiliser une passkey du vrai wallet.

::: warning Où cette protection s’arrête
Elle vaut pour la passkey, pas pour les 12 mots de récupération. Quiconque les saisit sur un autre site ou les
transmet livre le wallet. L’application avertit de ce risque avant d’afficher les mots et précise que DFX ne demande
jamais ces mots, ni par téléphone, ni par e-mail, chat ou support.
:::

## Au quotidien

Pour un nouveau wallet, l’utilisateur crée une passkey et la confirme. Ensuite, la passkey ouvre le wallet, à condition
que le navigateur fournisse la valeur PRF de la passkey ; sinon, le wallet reste verrouillé dans ce navigateur, même avec
une passkey synchronisée. Un wallet avec mot de passe n’a pas besoin de cette valeur, mais du mot de passe, sauf si
l’appareil a mémorisé le déverrouillage.

### Déroulement d’un paiement

1. **Saisir (utilisateur) :** destinataire et montant. L’application présélectionne des frais de réseau.
2. **Préparer (serveur wallet) :** le serveur assemble le paiement. Il ne peut pas le signer.
3. **Vérifier (appareil) :** l’appareil compare le projet avec l’ordre. L’utilisateur voit le résumé, peut y modifier les frais de réseau, sous
   forme de niveau prédéfini ou de taux personnalisé, et confirme. Après une modification, le serveur prépare de nouveau le
   paiement.
4. **Signer (appareil) :** ce n’est qu’à ce moment que l’appareil signe. Le serveur transmet le paiement terminé au
   réseau Bitcoin.

À l’étape 3, l’appareil vérifie le destinataire, le montant, les frais et si le reste non dépensé, la monnaie, revient
au propre wallet de l’utilisateur. Pour les frais, il vérifie le taux indiqué par le serveur : pour les niveaux Rapide et Normal, il ne doit pas dépasser
le taux du niveau, pour Ultra et un taux personnalisé, il doit correspondre exactement. Il vérifie aussi que le total des
frais reste dans une limite qu’il calcule lui-même à partir de ce taux et de la taille du paiement, paiements parents non
confirmés compris, plus un petit reste non dépensable le cas échéant. Si quelque chose diffère, il ne signe pas et rien n’est envoyé. L’appareil calcule
aussi lui-même les adresses de réception et ne les reprend pas du serveur sans vérification. Un paiement envoyé que le
réseau n’a pas encore confirmé peut dans certains cas être annulé. Là aussi, l’appareil vérifie que l’argent revient
au propre wallet de l’utilisateur.

Une vente à DFX n’a pas de page de vérification séparée : l’utilisateur confirme sur la page de vente, et
l’application utilise un niveau de frais prédéfini. En plus des vérifications ci-dessus, l’appareil refuse de signer si
les frais dépassent une limite calculée à partir du taux rapide actuel du serveur ou un dixième du montant.

### Quand le wallet est ouvert et quand il ne l’est pas

| Situation                        | Comportement                                                                                                                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ouverture                        | Avec la passkey. Un wallet sans mot de passe a aussi besoin de la valeur PRF de la passkey fournie par le navigateur ; un wallet avec mot de passe a besoin à la place du mot de passe, sauf si l’appareil a mémorisé le déverrouillage. Une confirmation sur l’appareil est obligatoire à chaque connexion.                                                                                                                                                      |
| Paiement avec le wallet ouvert   | L’utilisateur le confirme sur la page de vérification, pour une vente à DFX sur la page de vente. Il n’y a pas de demande de passkey supplémentaire par paiement.                                                                                                                    |
| Verrouillage automatique         | Après 15 minutes sans activité. L’application le vérifie toutes les 30 secondes ; dans un onglet en arrière-plan, seulement quand il est de nouveau affiché. Une nouvelle connexion est ensuite nécessaire. Un paiement en cours peut retarder brièvement le verrouillage.                                                                                              |
| Durée maximale d’une session     | 12 heures sur le serveur. Ensuite, les actions qui ont besoin du serveur exigent une nouvelle connexion, et un rechargement de la page mène à l’écran de connexion. Cette limite ne verrouille pas d’elle-même un onglet ouvert.                                                                                                                                                                                                                                |
| Recharger ou nouvel onglet       | Dans ces limites, le wallet reste ouvert dans ce navigateur, même dans un nouvel onglet tant qu’aucun autre onglet ne le détient (si le navigateur prend en charge Web Locks), à condition que le serveur confirme la session. Si le serveur n’est pas joignable, l’application affiche au plus le dernier état affiché, en lecture seule, si une copie correspondante se trouve sur l’appareil ; pour un wallet avec mot de passe, seulement si l’appareil a mémorisé le déverrouillage. Pour un wallet sans mot de passe, les 12 mots sont conservés à cet effet dans le navigateur, chiffrés deux fois. Pour les ouvrir, il faut une clé de ce navigateur et une seconde, que le serveur ne remet que pour la session en cours. Un wallet avec mot de passe ne conserve aucun mot dans le navigateur ; il s’ouvre avec le déverrouillage mémorisé sur l’appareil ou demande le mot de passe. |
| Déconnexion                      | Verrouille le wallet et empêche cette copie de le rouvrir lors d’un rechargement normal. L’application tente ensuite de supprimer la copie et de mettre fin à la session sur le serveur. Si la déconnexion sur le serveur échoue, la session peut rester valable sur le serveur jusqu’à son expiration, au plus 12 heures après la connexion. Sur des appareils partagés, il faut toujours se déconnecter.                                                                                                                                |
| *Bloquer la clé d’accès*         | Possible dans les paramètres, et définitif. La passkey ne permet alors plus de se connecter, et toutes les sessions sur le serveur se terminent. Le blocage ne supprime pas la passkey de l’appareil et ne change ni les clés du wallet ni ses 12 mots : quiconque connaît les mots peut toujours dépenser les fonds. Chaque blocage exige de cocher une case et une dernière confirmation avec la passkey à bloquer. S’il s’agit de la seule passkey active, l’application avertit en plus.                                                          |

## Récupération

Les 12 mots de récupération sont la clé maîtresse. Ils ouvrent le wallet même si la passkey manque ou si DFX n’est pas
joignable. Les deux accès au wallet sont la passkey, aux conditions indiquées plus haut pour l’ouverture, et les 12 mots.

- **Disponibles dans le wallet ouvert.** Les mots se trouvent sous
  *Paramètres → Exportation → Exporter la phrase de récupération*. L’utilisateur confirme d’abord six avertissements
  de sécurité, puis sa passkey, ou son mot de passe pour un wallet avec mot de passe. Un wallet avec mot
  de passe a besoin pour cela d’une connexion au serveur wallet.
- **Facultatif.** L’application n’exige pas de sauvegarde lors de la création et n’envoie pas de rappel. L’utilisateur
  décide lui-même si et quand il note les mots.
- **Standard ouvert.** Les mots fonctionnent dans d’autres wallets Bitcoin. L’application cite comme exemples Sparrow,
  BlueWallet, Electrum et Blockstream App et indique les réglages nécessaires. Les étapes figurent dans le guide
  [Ouvrir votre wallet DFX dans une autre application](https://docs.dfx.swiss/fr/wallet-exit.html).
- **Vérification possible.** Après avoir noté les mots, l’utilisateur peut se faire interroger sur quelques-uns d’entre
  eux pour vérifier qu’il les a correctement recopiés.

### Que se passe-t-il si …

| Cas                                                   | Conséquence                                                                                                                                                                                                       |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| l’appareil est perdu                                  | Dans les 15 minutes suivant la dernière activité et au plus 12 heures après la connexion, le wallet peut se rouvrir dans ce navigateur sans nouvelle confirmation de la passkey ; un wallet avec mot de passe peut tout de même demander le mot de passe. Ensuite, une connexion exige la vérification de l’utilisateur sur l’appareil ou dans le gestionnaire de mots de passe, par exemple par le visage, le doigt ou le code PIN, et pour un wallet avec mot de passe aussi le mot de passe, sauf si l’appareil a mémorisé le déverrouillage. Que la passkey ouvre le wallet sur un nouvel appareil dépend du fait que le gestionnaire de mots de passe la transfère vers d’autres appareils et, pour un wallet sans mot de passe, que le navigateur y fournisse sa valeur PRF. Sinon, les 12 mots aident. |
| DFX n’est pas joignable                               | Les bitcoins se trouvent sur le réseau Bitcoin, pas chez DFX. Avec les mots notés, ils sont disponibles dans un autre wallet.                                                                                    |
| quelqu’un vole la base de données du serveur wallet   | Elle contient des adresses et des clés publiques, mais aucun mot de récupération lisible et aucune clé privée.                                                                                                    |
| quelqu’un apprend les 12 mots                         | Cette personne peut disposer de la totalité des fonds, même sans passkey.                                                                                                                                         |
| la passkey et les mots sont perdus                    | Les fonds sont perdus. DFX ne peut restaurer ni l’une ni les autres. Seule une session encore ouverte permet encore de les envoyer vers un autre wallet ; un wallet avec mot de passe peut alors aussi exporter ses mots avec le mot de passe, si le serveur wallet est joignable.                                                                                                                                              |

### Cas particulier : wallet avec mot de passe

Toutes les passkeys ne peuvent pas produire de clé de wallet. Dans ce cas, l’appareil génère les 12 mots au hasard et
les chiffre avec un mot de passe personnel d’au moins 10 caractères. Le serveur ne conserve que la version chiffrée ;
DFX ne connaît pas le mot de passe et ne peut pas le réinitialiser. Pour ouvrir le wallet, il faut la passkey et le mot
de passe. Si l’utilisateur le souhaite, un appareil mémorise le déverrouillage pendant 7 jours au plus ; la
connexion avec la passkey y suffit alors. Le verrouillage automatique et la durée maximale d’une session restent
valables.

## Compte DFX et fonctions

L’achat et la vente font partie du wallet. Pour cela, il se connecte au compte DFX. Il ne cède pas pour autant l’accès
aux clés.

- **Acheter par virement bancaire.** L’utilisateur vire l’argent aux coordonnées bancaires affichées dans l’application. DFX verse les bitcoins à l’adresse avec
  laquelle le wallet s’est connecté.
- **Vendre vers un compte bancaire.** Après confirmation, le wallet envoie le montant à DFX, et DFX le verse sur l’IBAN
  choisi. Les mêmes vérifications s’appliquent que pour tout paiement, plus les limites de frais d’une vente décrites ci-dessus.
- **Connexion au compte DFX.** Pour cela, l’appareil signe uniquement le texte de connexion fixe de DFX pour sa propre
  adresse. Il refuse tout autre texte.
- **Historique en lecture seule.** Pour afficher les achats et les ventes dans l’historique, le serveur wallet reçoit un
  accès en lecture seule. Il ne peut pas l’utiliser pour déplacer de l’argent ni pour modifier le compte.

Pour l’achat et la vente, DFX peut exiger une vérification d’identité et des données personnelles. La vérification
d’identité et les données qu’elle demande passent par les pages de vérification de l’application DFX, pas par le wallet. Le compte bancaire (IBAN) d’une vente se saisit ou se choisit directement sur la page de vente du wallet.

### Ce qui est disponible

| Domaine                  | Fonctions en production                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Envoyer et recevoir      | Bitcoin, avec frais de réseau au choix et saisie en bitcoins ou en monnaie. Les paiements non confirmés peuvent dans certains cas être annulés |
| Acheter et vendre        | Par banque via DFX, sur les pages propres du wallet                                                                                       |
| Affichage                | Solde avec sa contre-valeur en monnaie, historique, dernier état chargé aussi hors ligne, en lecture seule                                                  |
| Justificatifs et export  | Justificatifs de paiement en PDF, historique en CSV pour CoinTracking                                                                     |
| Indépendance             | Mots de récupération et indications pour ouvrir le wallet en dehors de DFX                                                                |
| Non disponible           | Autres blockchains, Lightning, import de wallets existants, hardware wallets                                                              |
| Prérequis                | Navigateur prenant en charge les passkeys ; un navigateur qui signale ne pas prendre en charge l’extension PRF des passkeys est refusé. Au moins iOS 18, iPadOS 18 ou Android 9                                                        |

## Limites

- **L’appareil doit être digne de confiance.** Un logiciel malveillant ou une extension de navigateur malveillante ayant
  accès à la page peut abuser d’un wallet ouvert.
- **Le wallet est une application web.** Le code provient de `app.dfx.swiss`. La sécurité suppose qu’il y soit livré
  sans modification.
- **Le stockage de passkeys de l’utilisateur.** Quiconque a accès au gestionnaire de mots de passe et au déverrouillage
  de l’appareil peut aussi utiliser la passkey.
- **Un paiement confirmé ne peut plus être annulé.** L’appareil s’assure que le paiement correspond à l’ordre. C’est à
  l’utilisateur de vérifier que l’adresse saisie est la bonne.

## Résumé technique

| Sujet                     | Détail                                                                                  |
| ------------------------- | --------------------------------------------------------------------------------------- |
| Connexion                 | WebAuthn avec vérification obligatoire de l’utilisateur, liée à `app.dfx.swiss`          |
| Dérivation des clés       | Extension PRF de la passkey, HKDF-SHA-256, 12 mots BIP-39 (128 bits)                     |
| Compte Bitcoin            | BIP-84 (Native SegWit), projet de paiement en PSBT, signature sur l’appareil             |
| Copie pour le rechargement | AES-256-GCM en deux couches, clé du navigateur non exportable                           |
| Wallet avec mot de passe  | AES-256-GCM, protection du mot de passe par Argon2id (64 MiB, 3 passes)                  |

## Base de cette page

Les informations sur le wallet proviennent du code source de production et des réglages actifs le 18 décembre 2026.
Les explications générales sur les passkeys et Bitcoin suivent les standards ouverts. Le code est public et publié sous
licence MIT. Les versions ultérieures peuvent différer. Cette page n’est pas un audit de sécurité externe.

| Partie                      | Source                                                                   | Version vérifiée                 |
| --------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| Application et interface    | [github.com/DFXswiss/app](https://github.com/DFXswiss/app)               | `13cbc1fa`                       |
| Clés et signature           | [github.com/DFXswiss/packages](https://github.com/DFXswiss/packages)     | `@dfx.swiss/wallet` 1.1.0-beta.2 |
| Serveur wallet              | [github.com/DFXswiss/wallet-api](https://github.com/DFXswiss/wallet-api) | `4188024d`                       |
