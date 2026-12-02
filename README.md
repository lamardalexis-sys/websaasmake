# loom — des applis web décrites en YAML

Un moteur d'applis web : chaque écran est décrit en YAML en assemblant des blocs prêts à l'emploi, à la main ou avec le studio. Le moteur (`engine/`) rend la page. Même code pour tous, contenu et couleurs propres à chaque client.

![Démo](docs/demo.png)

## Lancer

```bash
pip install -r requirements.txt
python app.py
```

En local, <http://127.0.0.1:5000> ouvre le studio ; l'appli de démo est sur `/demo/`. En ligne, la racine mène à `/demo/`.
Tests : `pip install pytest && pytest`

## Les dossiers

```
app.py                ← point d'entrée : le moteur + le studio (en local)

engine/               ← le moteur : lit le YAML, valide, rend la page
  server.py             routes, validation des pages, rendu des blocs
  actions.py            ce que font les boutons : courts (return) ou longs en direct (yield)
  providers.py          d'où viennent les données (fichier JSON, plus tard une base, Sheets…)
  theme.py · theme.yaml style : jetons autorisés et valeurs par défaut de l'app
  templates/page.html   squelette commun : zones et sections

blocks/               ← le catalogue : un dossier par bloc (21 aujourd'hui)
  kpi_card/
    component.yaml      contrat (props required / optional) + nom, catégorie, exemple pour le studio
    thumb.svg           schéma du bloc dans le catalogue du studio
    template.html       HTML du bloc
    style.css           apparence
    script.js           comportement (si besoin)

apps/                 ← une appli par client : c'est le seul dossier qui change d'un client à l'autre
  demo/
    tenant.yaml         nom, logo, style du client, sources de données
    data/*.json         les données
    pages/*.yaml        une page = zones → sections → blocs

studio/               ← l'outil de l'agence pour composer les applis (local uniquement)
public/static/        ← base.css (mise en page, teintes) + runtime.js (appel serveur)
tests/                ← moteur, catalogue, studio, sécurité
docs/GUIDE.md         ← assembler une appli, brancher des données, créer un bloc
```

L'URL désigne les fichiers : `/demo/factures` lit `apps/demo/pages/factures.yaml`.

## Le studio

![Studio](docs/studio.png)

En local, <http://127.0.0.1:5000> ouvre le studio. On fabrique une appli client en 4 étapes, dans l'ordre :

1. **Client** : choisir ou créer le client, régler son style (couleurs, police, arrondis) avec un échantillon.
2. **Pages** : les écrans de l'appli ; une page peut reprendre la barre du haut et la colonne de gauche d'une autre.
3. **Composition** : le plan de chaque page (barre du haut, colonne de gauche, contenu en rangées de 1 à 4 colonnes). On y pose des blocs du catalogue, chacun illustré par un schéma, puis on règle leurs textes, leurs données et leur style.
4. **Production** : loom relit et rend chaque page comme un visiteur la verra. Si tout est bon, « Produire l'appli » la montre, page par page. C'est le seul moment où l'on voit l'appli.

Pendant la composition, chaque modification est validée par le moteur avant d'être écrite (« Brouillon enregistré ») : une page incorrecte n'est jamais enregistrée, le bloc fautif passe en rouge.

Le studio n'existe qu'en local : il n'est pas activé sur Vercel et refuse les requêtes qui ne viennent pas de la machine. Il réécrit les fichiers qu'il touche, donc les commentaires écrits à la main y sont perdus.

## Le modèle

Une page, c'est toujours 3 niveaux :

| Niveau | Rôle | Exemple |
|---|---|---|
| **Zone** | Où : `header`, `sidebar` (facultative), `main` | `main:` |
| **Section** | Comment c'est disposé : une rangée de 1 à 4 colonnes | `columns: 4` |
| **Bloc** | Ce qui est affiché : un composant et ses props | `stat_tile` |

```yaml
main:
  - section: compteurs
    columns: 4
    blocks:
      - id: a-preparer
        component: stat_tile
        props: { value: "2", label: Notes de synthèse à préparer, tone: ready }
      - …
```

Les données sont séparées des pages : une **source** est déclarée dans `tenant.yaml` (ici le fichier `data/dossiers.json`), et un bloc la lit avec `data:`. Modifier le JSON met à jour les tuiles, l'encart et le tableau, sans toucher au YAML de la page.

```yaml
  data:
    value: { from: dossiers, count: { status: ready } }
```

Un **bouton** fait l'une de deux choses : `page:` emmène sur une autre page, `action:` lance une fonction de `engine/actions.py` **sans quitter la page**. Une action longue (l'agent « Préparer la note de synthèse ») envoie sa progression en direct : pièces lues, étapes cochées, note « Prête à relire », et la carte de la sidebar suit.

Le **style** se règle sur 3 étages, avec les mêmes jetons (couleurs, police, arrondis, espacements) : `engine/theme.yaml` pour toute l'app, `tenant.yaml → theme:` (et `logo:`) pour un client, `style:` pour un bloc précis. Les blocs n'utilisent que ces jetons.

On peut aussi **ajouter un client depuis la page** (« + Ajouter un client ») : le bloc `record_form` envoie le formulaire, le serveur vérifie la ligne contre la forme déclarée dans `tenant.yaml`, l'écrit dans la source et la page se recharge.

> L'ajout fonctionne en local. **Sur Vercel, il ne peut pas enregistrer** : le disque y est en lecture seule, il faudra brancher une base de données. Il n'y a pas non plus de connexion : n'importe qui peut ajouter une ligne.

Deux pages de démo, faites avec les mêmes blocs mais disposées autrement :

- `/demo/` (`pages/home.yaml`) : sans sidebar, titre, 4 tuiles, encart, tableau.
- `/demo/dossier-arvel` et ses onglets `arvel-balance`, `arvel-pieces`, `arvel-note` : un dossier complet sur 4 pages (agent, chiffres clés, graphiques, balance, pièces, historique, note et panneau de revue). Les 3 onglets reprennent le header et la sidebar de la première page avec `base: dossier-arvel`.

![Dossier](docs/dossier.png)

**[docs/GUIDE.md](docs/GUIDE.md)** explique comment assembler une appli client, brancher ses données et fabriquer un nouveau bloc. Il contient aussi le catalogue des blocs existants.

## Sécurité

Simplifié, mais ces protections restent, chacune couverte par un test :

| Protection | Ce qu'elle empêche |
|---|---|
| Noms de client, page et composant limités à `a-z 0-9 _ -` | Lire un fichier hors de `apps/` avec `../` |
| Liens entre pages déclarés par un nom de page, jamais une URL | Un lien vers un site externe ou du `javascript:` |
| Retour contextuel (`?from=`) gardé seulement si c'est une page existante du client | Un lien de retour détourné vers un autre site |
| Props et lignes de tableau vérifiées contre `component.yaml` (champs connus, texte ou nombre) | Une faute ou un champ en trop passe inaperçu |
| Nombres du tableau bornés (avancement 0-100, pièces 0-4), statut inconnu → « en attente » | Un chiffre faux casse l'affichage |
| Texte des props échappé | Injecter du HTML ou du JavaScript via le YAML |
| Style : couleurs `#rrggbb` ou mots d'une liste fermée, aux 3 étages | Injecter du CSS |
| Logo : png, jpg ou webp dans `assets/`, jamais de SVG | Exécuter du script via une image |
| Action choisie par le serveur d'après le YAML | Le navigateur lance une fonction non prévue |
| Seuls `style.css` et `script.js` d'un composant sont publics | Exposer les fichiers internes |
| Données des sources validées comme les props du YAML | Une donnée mal formée casse la page ou injecte un lien |
| Fichiers de données limités à `data/` | Lire un autre fichier du serveur |
| Formulaire : seuls les champs affichés sont gardés, choix vérifiés, textes limités à 200 caractères, 1 000 lignes max par source | Écrire un champ caché ou remplir le disque |
| Studio : local uniquement, jamais activé en ligne, page validée par le moteur avant écriture | Modifier une appli depuis internet ou enregistrer une page cassée |
| `yaml.safe_load` | Exécuter du code caché dans un YAML |

Une erreur de YAML affiche un message précis (zone, section, bloc ou prop en cause) au lieu d'une page cassée.

## Vercel

Rien à configurer : Vercel trouve `app.py` et installe `requirements.txt`. Les fichiers de `public/` partent sur le CDN, ceux de `apps/`, `blocks/` et `engine/` sont embarqués dans la fonction. Le studio n'y est pas activé. Variable optionnelle : `DEFAULT_TENANT` pour changer la redirection de la racine.

Cache : les pages ne sont jamais gardées en cache (`no-store`), et chaque fichier CSS/JS est appelé avec une empreinte (`style.css?v=3f2a91c0`) qui change dès que le fichier change, ou à chaque déploiement sur Vercel. Un navigateur ne peut donc pas mélanger une ancienne page et de nouveaux styles.
