# Guide : assembler une appli, fabriquer un bloc

## Le modèle : 3 niveaux, jamais plus

| Niveau | Rôle | Qui le décide | Exemple |
|---|---|---|---|
| **Zone** | Où sur l'écran | Fixe : `header`, `sidebar`, `main` | `main:` |
| **Section** | Comment c'est disposé | Le YAML : `columns` 1 à 4, `span` par bloc | 4 tuiles côte à côte |
| **Bloc** | Ce qui est affiché | Un composant de `blocks/` + ses props | `stat_tile` |

```
┌──────────────────────── header ────────────────────────┐
├── sidebar ──┬─────────────────── main ─────────────────┤
│  section    │  section ─ columns: 1   [      bloc      ] │
│   bloc      │  section ─ columns: 4   [b] [b] [b] [b]   │
│   bloc      │  section ─ columns: 3   [ bloc span 2 ][b]│
└─────────────┴───────────────────────────────────────────┘
```

Une zone sans section n'est pas affichée. Sans `sidebar`, `main` prend toute la largeur.

### Pourquoi une seule brique de mise en page

Tout ce qu'on dessine dans une appli métier se ramène à « une rangée de N colonnes » : une pile (1 colonne), des tuiles (3 ou 4), un 2/3 + 1/3 (3 colonnes, un bloc en `span: 2`), un 50/50 (2). On n'a donc qu'un mot à apprendre, `columns`, au lieu d'une collection de mises en page (`hero`, `split`, `grid`…) qu'il faudrait toutes maintenir.

Le responsive est automatique : 4 et 3 colonnes passent à 2 sur tablette, tout passe à 1 sur mobile, et la sidebar passe au-dessus du contenu.

## Le style : 3 étages, un seul vocabulaire

```
engine/theme.yaml     style de l'app        toutes les valeurs par défaut
  └ tenant.yaml → theme:     style du client       ses couleurs, sa police, son logo
      └ bloc → style:        style d'un bloc       un bloc précis sur une page
```

Chaque étage ne réécrit que ce qu'il veut changer ; le reste vient de l'étage du dessus. Les trois utilisent **les mêmes jetons** :

| Jeton | Valeurs | Devient |
|---|---|---|
| `brand` `on_brand` `accent` `success` `danger` `background` `surface` `text` `muted` `border` | `#rrggbb` | `--brand`, `--accent`… |
| `series1` à `series4` | `#rrggbb` | `--series-1`… : couleurs d'identité des pièces (FEC N, N-1, notes, comptes) et des séries des graphiques (N bleu, N-1 vert d'eau). Toujours avec un libellé, jamais pour du texte |
| `font` | `system` · `inter` · `source-sans` · `dm-sans` · `serif` | `--font` (+ chargement Google Fonts) |
| `radius` | `none` · `small` · `medium` · `large` | `--radius`, `--radius-sm` |
| `density` | `compact` · `normal` · `comfortable` | `--pad`, `--gap` |

`font` n'existe qu'aux étages app et client : une page n'a qu'une police.

### Style client

```yaml
# apps/<client>/tenant.yaml
logo: logo.png            # dans apps/<client>/assets/ (png, jpg, webp)
theme:
  brand: "#1e3a8a"
  accent: "#c2410c"
  font: inter
  radius: large
```

Sans logo, la barre du haut affiche les initiales du client. Le SVG est refusé : un SVG peut contenir du script.

### Style d'un bloc

```yaml
- id: note-synthese
  component: action_card
  style:
    radius: large
    density: comfortable
  props: …
```

Le style d'un bloc ne touche que lui (variables CSS posées sur sa case).

### Teintes dérivées

Les fonds clairs (`--brand-soft`, `--accent-soft`, `--success-soft`, `--danger-soft`) et la bordure `--brand-line` sont **calculés** depuis les couleurs (`color-mix`) dans `base.css`. Un client qui change `brand` change aussi le fond de l'encart, sans rien écrire de plus.

### Sécurité

Les valeurs finissent dans du CSS, donc `engine/theme.py` n'accepte que des couleurs `#rrggbb` ou des mots d'une liste fermée. Un jeton inconnu ou une valeur hors liste affichent une erreur qui indique l'étage et le jeton en cause.

## Pages qui partagent des zones : `base:`

Les onglets d'un même dossier ont le même header et la même sidebar. Au lieu de les recopier, une page reprend les zones qu'elle ne définit pas depuis une page de base :

```yaml
# pages/arvel-balance.yaml
title: Menuiserie Arvel SAS · Balance
base: dossier-arvel      # header et sidebar viennent de dossier-arvel.yaml

main:                    # seule la zone main est propre à cette page
  - section: …
```

Un seul niveau : une page de base ne peut pas avoir elle-même de `base:`. Une zone écrite dans la page remplace entièrement celle de la base.

## Les données : séparées des pages

Une page dit **quoi afficher et où**. Les données viennent d'une **source**, déclarée une fois par client.

```
apps/<client>/
  tenant.yaml        sources:  dossiers → provider json, dossiers.json
  data/
    dossiers.json    les données : une liste d'objets
  pages/
    home.yaml        data: { rows: { from: dossiers } }
```

### 1. Déclarer la source (`tenant.yaml`)

```yaml
sources:
  dossiers:
    provider: json          # lit apps/<client>/data/<file>
    file: dossiers.json
```

Le fichier est une liste d'objets, un par ligne. Un champ absent est simplement omis :

```json
[
  { "name": "Menuiserie Arvel SAS", "manager": "Julie Perrot", "progress": 100, "status": "ready", "page": "dossier-arvel" },
  { "name": "Boulangerie Duval", "manager": "Karim Benali", "progress": 25, "status": "waiting" }
]
```

Les nombres s'écrivent sans guillemets (`100`, pas `"100"`) : un bloc qui attend un nombre refuse un texte. Un JSON mal formé affiche la ligne de l'erreur.

### 2. La lire depuis un bloc (`data:`)

`data:` remplit une ou plusieurs props du bloc. Quatre mots-clés :

| Mot-clé | Rôle | Exemple |
|---|---|---|
| `from` | La source (obligatoire) | `{ from: dossiers }` → toutes les lignes |
| `where` | Garder les lignes qui ont ces valeurs | `where: { status: ready }` |
| `count` | Compter les lignes qui ont ces valeurs | `count: { status: ready }` → `"2"` |
| `pick` | Renommer les champs pour le bloc | `pick: { label: name, page: page }` |

```yaml
- id: a-preparer
  component: stat_tile
  props: { label: Notes de synthèse à préparer, tone: ready }   # fixe
  data:
    value: { from: dossiers, count: { status: ready } }         # calculé

- id: dossiers-prets
  component: callout
  props: { title: Dossiers aux comptes arrêtés }
  data:
    buttons: { from: dossiers, where: { status: ready }, pick: { label: name, page: page } }
```

Une même prop ne peut pas être à la fois dans `props` et dans `data`.

### 3. La sécurité ne change pas

Ce qui sort d'une source est validé exactement comme une prop écrite à la main, contre le `component.yaml` du bloc : un champ non prévu, un texte à la place d'un nombre ou une URL à la place d'un nom de page sont refusés, avec le bloc et la prop en cause.

Le nom de fichier d'une source est limité à `a-z 0-9 _ -` : impossible de lire hors de `data/`.

### Ajouter des lignes depuis la page

Pour qu'une page puisse écrire dans une source, la source déclare la **forme d'une ligne** dans `tenant.yaml` :

```yaml
sources:
  dossiers:
    provider: json
    file: dossiers.json
    fields:                     # mêmes règles que dans un component.yaml
      name: required
      progress: optional number
      page: optional page
```

Puis on pose un bloc `record_form` sur la page :

```yaml
- id: ajout-client
  component: record_form
  props:
    title: + Ajouter un client
    source: dossiers
    action: add_row
    fields:
      - { field: name, label: Nom du client }
      - { field: progress, label: Avancement, type: number }
      - { field: status, label: Note, type: select, choices: "waiting=En attente, ready=À préparer" }
```

À l'envoi, l'action `add_row` :

1. ne garde que les champs affichés par le formulaire (un champ envoyé en plus est ignoré) ;
2. coupe les textes à 200 caractères et convertit les nombres ;
3. refuse une valeur qui n'est pas dans la liste d'un `select` ;
4. valide la ligne contre les `fields` de la source ;
5. refuse un `name` déjà présent ;
6. écrit, puis la page se recharge : tableau et tuiles sont à jour.

Une erreur s'affiche sous le bouton, avec le libellé du champ en cause, et rien n'est écrit.

> **Limite actuelle** : le provider `json` écrit dans un fichier. Ça marche en local, mais **pas sur Vercel**, dont le disque est en lecture seule : le formulaire y affiche « il faut brancher une base de données ». Pour enregistrer en ligne, il faut un provider vers une vraie base (voir ci-dessous), avec les mêmes fonctions `read` et `append`.
>
> **Pas encore de connexion** : n'importe qui peut ouvrir la page et ajouter une ligne. À régler avant de mettre de vraies données en ligne.

### Ajouter un provider

Un provider fournit une fonction `read(dossier_du_client, config) -> liste de lignes` et, pour qu'une page puisse écrire, `append(dossier_du_client, config, ligne)`. On l'ajoute à `PROVIDERS` dans `engine/providers.py`. Les pages n'ont rien à changer : seule la déclaration dans `tenant.yaml` passe de `provider: json` à, par exemple, `provider: sheets`.

Disponible : `json` (lecture et ajout, en local seulement pour l'ajout). Pistes : Google Sheets, API REST du client, base SQL. Un provider qui appelle le réseau devra n'appeler que des adresses déclarées dans `tenant.yaml`, jamais une adresse construite depuis une donnée.

## Le retour

Deux retours, avec le même bloc `back_link` :

| Retour | YAML | Exemple |
|---|---|---|
| **Fixe** : toujours la même page | `page: home` | « ‹ Retour à la liste des clients » en haut de la sidebar |
| **Contextuel** : là d'où l'on vient | `contextual: "yes"` | « ‹ Retour aux chiffres clés » sur la balance, seulement si on l'a ouverte depuis un chiffre clé |

**Comment marche le retour contextuel.** Un lien qui veut un retour ajoute `?from=<page>&at=<bloc>` à son adresse (c'est automatique pour le lien d'un `kpi_card`). Sur la page ouverte, un `back_link` contextuel lit ces deux paramètres et ramène à `/<client>/<page>#bloc-<id>` : la page d'origine, défilée sur le bloc de départ. Chaque bloc a pour cela une ancre `id="bloc-<id>"`. Sans ces paramètres (on est arrivé directement), le bloc n'affiche rien et ne laisse pas de trou.

**Filtre transmis.** Un `kpi_card` peut aussi passer un filtre : `link_filter: "6, 7"` ouvre la balance déjà filtrée sur les classes 6 et 7 (`?q=`). Le bouton « précédent » du navigateur retrouve le même filtre.

**Sécurité.** `from` n'est gardé que si c'est le nom d'une page qui existe chez ce client ; `at` que s'il a la forme d'un id de bloc. Une adresse trafiquée (`from=https://…`, `from=../…`, une page inexistante) ne produit aucun lien.

**Bloqué pendant une action.** `lock_during: <id>` empêche de quitter la page tant que l'action de ce bloc tourne (ex. l'agent), avec `lock_message` à la place. Le lien est marqué `aria-disabled` et redevient normal à la fin.

```yaml
- id: retour-clients
  component: back_link
  props:
    label: Retour à la liste des clients
    page: home
    lock_during: note-synthese
    lock_message: "L'agent travaille sur ce dossier : attendez la fin pour revenir à la liste."
```

## Les boutons : aller ou agir

Un bouton fait **l'une de deux choses**, et le YAML dit laquelle :

| Dans le YAML | Ce qui se passe | Exemple |
|---|---|---|
| `page: dossier-arvel` | **Aller** sur une autre page du client (un lien) | « Ouvrir › », boutons de l'encart |
| `action: prepare_note` | **Agir** : lance une fonction de `engine/actions.py`, **on reste sur la page** | « Préparer la note de synthèse » |

Pour `action:`, c'est toujours le serveur qui décide quoi lancer, d'après le YAML du bloc. Le navigateur envoie seulement « on a cliqué sur le bloc `note-synthese` ».

### Action courte ou action longue

```python
# engine/actions.py

def add_row(ctx):                       # courte : une réponse
    ...
    return {"message": "« Cave des Aravis » ajouté.", "reload": True}

def prepare_note(ctx):                  # longue : plusieurs événements
    yield {"type": "step", "index": 0, "state": "running", "label": "Calcule les écarts", "progress": 0}
    ...                                 # le vrai travail
    yield {"type": "step", "index": 0, "state": "done", "label": "Calcule les écarts", "progress": 25}
    ...
    yield {"type": "done", "status": "Prête à relire", "message": "…"}

ACTIONS = {"add_row": add_row, "prepare_note": prepare_note}
```

Une action **longue** utilise `yield` au lieu de `return`. Le serveur envoie chaque événement au navigateur dès qu'il est prêt (streaming, une ligne JSON par événement). Le bloc se met à jour à chaque événement : pièce lue, étape cochée, barre de progression, résultat.

| Événement | Sens | Qui l'utilise |
|---|---|---|
| `{"type": "step", "index": 4, "total": 9, "label": "…", "progress": 42}` | étape en cours | texte et barre de l'agent, anneau de la sidebar, point de l'onglet |
| `{"type": "input", "index": 0, "state": "active" \| "done" \| "idle" \| "error"}` | une pièce en lecture, lue… | carte de la pièce et son lien courbe |
| `{"type": "task", "index": 1, "state": "running" \| "done"}` | une tâche de l'agent | liste des tâches |
| `{"type": "output", "state": "active" \| "done", "label": "…"}` | le livrable en préparation / prêt | case de la note |
| `{"type": "done", "status": "…", "message": "…"}` | terminé | tous |
| `{"type": "error", "message": "…"}` | échec, affiché dans le bloc | tous |

Chaque bloc n'utilise que les événements qui le concernent et ignore les autres.

### L'agent « note de synthèse » : 9 étapes, ≈ 20 s

`prepare_note` suit la spécification de la démo (section 7) : dépôt des pièces, lecture du FEC, pseudonymisation, calcul des indicateurs, recherche des causes, rédaction, questions, recoupement, remise. Chaque étape dit quelle pièce lire, quelle tâche allumer et où en est la progression (4, 10, 22, 34, 42 → 58, 60, 82, 86, 96, 100 %).

Le rythme est réglé par `DEMO_SPEED` dans `engine/actions.py` : `1` = vitesse de la démo, `5` = cinq fois plus vite, `0` = sans pause (production, tests).

Une vérification à faire **avant** de démarrer (pièce manquante, droits…) lève `ActionError` dans la fonction, avant le premier `yield`. La réponse est alors une erreur classique, et rien ne démarre. Le bouton grisé côté page ne suffit pas : l'API peut être appelée à la main.

### D'autres blocs peuvent suivre l'action

Chaque événement est aussi diffusé à toute la page (`loom:action`). Un bloc qui a `follow: <id>` se met à jour en même temps :

- la carte d'état de la sidebar (`status_card`) remplit son anneau de progression (« 43 % », « Étape 5 sur 9 »), puis affiche ✓ ;
- un onglet (`tab_nav`, champ `follow` d'un onglet) fait clignoter son point pendant le travail, puis scintille quand c'est prêt.

```yaml
- id: agent
  component: status_card
  props: { label: Agent Note de synthèse, title: Prêt, follow: note-synthese }
```

`follow` doit viser un bloc de la même page, sinon la page affiche une erreur.

### Côté JavaScript d'un bloc

```js
await runAction(block, payload, (event) => {
  // appelé à chaque événement : mettre à jour le bloc
});
```

`runAction` gère les deux cas. Pour une action courte, il renvoie la réponse. Pour une action longue, il appelle la fonction à chaque événement et renvoie le dernier.

> **POC** : dans `prepare_note`, chaque étape est une pause au rythme de la démo. Le vrai agent remplace l'intérieur de la boucle (lire le FEC, calculer, appeler le modèle) ; les événements restent les mêmes, donc la page ne change pas. Le résultat n'est pas encore enregistré : après un rechargement, le bloc repart de « Prêt à démarrer ». Il faudra la base de données pour garder l'état.

## Assembler une appli client (objectif : 1 h)

**Avec le studio** (le plus rapide) : `python app.py`, puis <http://127.0.0.1:5000/studio/>.

1. « + Appli » : nom, identifiant (l'adresse `/<id>/`) et couleur principale. Le studio crée `apps/<id>/` avec une page d'accueil.
2. Onglet **Style de l'appli** : couleurs, police, arrondis, densité (écrit dans `tenant.yaml → theme:`).
3. « + Page » pour chaque écran. « Reprendre header et sidebar de » = `base:` : les onglets d'un dossier partagent la même barre et la même colonne.
4. Dans la structure, « + Section » puis choisir le nombre de colonnes ; cliquer ou glisser un bloc du catalogue. Il arrive rempli avec son exemple : il ne reste qu'à changer les textes dans **Réglages**.
5. Une liste peut venir d'une source de données (menu « Lignes saisies ici / Source : … »). Les filtres (`where`, `count`, `pick`) se règlent dans « Avancé (YAML) ».

Chaque modification est envoyée au serveur, validée par le moteur (mêmes règles que l'affichage), et n'est écrite **que si la page est correcte**. Sinon le message d'erreur s'affiche en haut et le bloc fautif passe en rouge ; le fichier reste tel quel. L'aperçu à droite est la vraie page.

> Le studio **réécrit** les fichiers qu'il touche : les commentaires écrits à la main dans une page (ou dans `tenant.yaml` si on change le style) sont perdus. Il ne fonctionne qu'en local : il n'est pas activé sur Vercel, refuse les requêtes qui ne viennent pas de la machine, et `LOOM_STUDIO=0` le coupe.

**À la main** :

1. Copier `apps/demo/` vers `apps/<client>/`.
2. Dans `tenant.yaml` : nom, logo, style (`theme:`) et sources de données.
3. Déposer les données du client dans `data/` (ou brancher un autre provider).
4. Pour chaque écran : un fichier `pages/<nom>.yaml`. L'URL est `/<client>/<nom>`, et `home.yaml` est l'accueil.
5. Dans chaque page : choisir les zones, découper en sections, poser les blocs du catalogue.
6. Relier les pages entre elles avec les champs de type `page` (`back_page`, `buttons[].page`, `rows[].page`).
7. `pytest`, puis vérifier dans le navigateur.

Si un YAML est faux, la page affiche quelle zone, section, bloc ou prop pose problème.

### Gabarit d'une page

```yaml
title: Nom de l'écran

header:
  - section: barre
    blocks:
      - id: topbar
        component: topbar
        props: { subtitle: …, year: "2025", user: JP }

sidebar:              # facultatif
  - section: …
    blocks: […]

main:
  - section: titre
    blocks:
      - id: titre
        component: page_title
        props: { title: … }

  - section: compteurs
    columns: 4
    blocks: […]
```

## Fabriquer un bloc

Un bloc est un dossier `blocks/<nom>/` :

| Fichier | Obligatoire | Rôle |
|---|---|---|
| `component.yaml` | oui | Le contrat : props acceptées |
| `template.html` | oui | Le HTML (Jinja) |
| `style.css` | non | L'apparence |
| `script.js` | non | Le comportement côté navigateur |

### Le contrat (`component.yaml`)

```yaml
props:
  title: required          # texte obligatoire
  text: optional           # texte facultatif
  count: optional number   # nombre
  target: optional page    # nom d'une page du même client (jamais une URL)
  rows: required list      # liste ; chaque élément est décrit sous fields:

fields:                    # seulement si une prop est une list
  name: required
  page: optional page
```

Types disponibles : texte (par défaut), `number`, `page`, `list`. Toute prop non déclarée est refusée.

### Les règles, pour que les 50 blocs s'assemblent

1. **Un bloc remplit sa case.** Jamais de `width` ni de `max-width` sur le bloc : c'est la section qui décide de la largeur.
2. **Uniquement les jetons**, jamais de valeur en dur : couleurs (`var(--brand)`, `var(--accent)`, `var(--success-soft)`…), arrondis (`var(--radius)`, `var(--radius-sm)`), espacements intérieurs (`var(--pad)`). C'est ce qui permet à chaque client d'avoir son style sans toucher au bloc. **Un test refuse toute couleur en dur** dans un `style.css`.
3. **Classes préfixées** `c-<bloc>__…` pour que deux blocs ne se marchent jamais dessus.
4. **Racine du template** : `data-component="<nom>"` et `data-block-id="{{ block.id }}"`.
5. **Valeurs à choix bornées** dans le template : si `tone` ou `status` n'est pas dans la liste, on retombe sur une valeur par défaut.
6. **Nombres bornés** quand ils pilotent l'affichage (pourcentage entre 0 et 100…).
7. **Liens internes** via un champ `page`, rendu en `/{{ site.tenant }}/{{ … }}`. Jamais de `href` libre.
8. **Jamais `| safe`** dans un template : le texte du YAML doit rester échappé.
9. **Le JS du bloc** cherche ses propres blocs (`querySelectorAll('[data-component="<nom>"]')`) et appelle le serveur avec `runAction(block)`. Jamais de code exécuté depuis une valeur du YAML.
10. **Mobile** : vérifier à 390 px, sans défilement horizontal.

### Ce que le bloc reçoit dans son template

| Variable | Contenu |
|---|---|
| `props` | Les props du YAML et de `data:`, déjà validées |
| `block.id` | L'id du bloc |
| `site.name` | Le nom du client (`tenant.yaml`) |
| `site.tenant` | Le dossier du client, pour construire les liens |
| `site.logo` | L'URL du logo du client, ou rien |

## Catalogue actuel (21 blocs)

| Bloc | Zone habituelle | Contenu |
|---|---|---|
| **Structure** | | |
| `topbar` | header | Logo, nom du client, exercice, initiales |
| `page_title` | main | Titre, sous-titre, fil d'Ariane |
| `back_link` | sidebar, main | « ‹ Retour à … » fixe (`page`) ou contextuel (`contextual`), bloquable pendant une action |
| `tab_nav` | main | Onglets entre pages ; l'onglet de la page en cours est souligné ; un onglet peut suivre une action (`follow`) |
| **Chiffres** | | |
| `stat_tile` | main, 3-4 colonnes | Un chiffre et son libellé |
| `kpi_card` | main, 4 colonnes | Chiffre clé : évolution colorée (`tone`), icône, source, lien avec retour et filtre (`link_filter`) |
| `bar_chart` | main, 2 colonnes | Barres verticales N / N-1 par période, totaux en légende |
| `hbar_chart` | main, 2 colonnes | Barres horizontales avec évolution en % (`higher_is_better`) |
| `line_chart` | main, 2 colonnes | Courbes N / N-1, ligne zéro si les valeurs passent sous 0 |
| **Listes et tableaux** | | |
| `client_table` | main | Tableau des dossiers avec recherche |
| `ledger_table` | main | Tableau groupé par catégorie, filtre (`6, 7` = numéros qui commencent par 6 ou 7) |
| `file_list` | main | Fichiers / pièces avec type et statut |
| `timeline` | main, sidebar | Historique daté : fait, en cours, à venir |
| `info_list` | sidebar, main | Liste libellé / valeur |
| **Documents et revue** | | |
| `document_view` | main, 2/3 | Document rendu : en-tête, encadré « L'essentiel », sections, badges |
| `tabbed_panel` | main, 1/3 | Panneau à onglets (créés depuis le champ `tab`), badges, lignes techniques `mono` |
| **Actions** | | |
| `callout` | main | Encart mis en avant avec boutons vers d'autres pages (grisés sans page) |
| `action_card` | main | Titre, texte, bouton qui lance une action serveur |
| `agent_flow` | main | Schéma de l'agent : pièces → liens courbes animés → l'agent → la note. Respiration au repos, courant dans les liens, reflet, pulsation, aperçu qui scintille, tampon ✓, « Relire la note ». Passe à la verticale sous 820 px |
| `status_card` | sidebar | État d'un agent avec anneau de progression ; avec `follow:`, suit une action en direct |
| `record_form` | main | Formulaire repliable qui ajoute une ligne à une source |

Les trois graphiques lisent **la même forme de données** : une ligne = `{ label, value, compare }`. Une même source peut donc passer d'un graphique à l'autre en changeant seulement `component:`.
