"""Ce que font les boutons et les formulaires.

Le YAML d'un bloc cite une action par son nom (action: prepare_note) ;
seules les fonctions listées dans ACTIONS peuvent tourner.

Deux sortes d'actions :
  - courte  : `return {...}`  → une réponse, ex. {"message": "…"}
  - longue  : `yield {...}`   → plusieurs événements envoyés au fil de l'eau
              (streaming) ; le bloc se met à jour à chacun, sans changer de page.

Événements d'une action longue (champ "type") :
  {"type": "step",   "index": 4, "total": 9, "label": "…", "progress": 42}   étape en cours
  {"type": "input",  "index": 0, "state": "active" | "done" | "idle" | "error"}  une pièce
  {"type": "task",   "index": 1, "state": "running" | "done"}  une tâche de l'agent
  {"type": "output", "state": "active" | "done", "label": "…"} le livrable (la note)
  {"type": "done",   "status": "…", "message": "…"}            terminé
  {"type": "error",  "message": "…"}                           échec
Un bloc n'utilise que les événements qui le concernent et ignore les autres.

Chaque action reçoit `ctx` :
  ctx["client"]    nom du client (tenant.yaml)
  ctx["block"]     le bloc qui a déclenché l'action (id, props…)
  ctx["payload"]   ce que le navigateur a envoyé (à ne jamais croire tel quel)
  ctx["data"]      les sources du client (lecture, ajout)
  ctx["validate"]  vérifie un dict contre des règles du type `name: required`
"""
import re
import time

MAX_TEXT = 200  # longueur maximale d'un champ texte envoyé par un formulaire


class ActionError(Exception):
    """Erreur à afficher telle quelle à l'utilisateur."""


# Rythme de la démo : 1 = vitesse de la spec (≈ 20 s). Séparé du calcul, pour
# pouvoir le couper en production (0) ou l'accélérer (ex. 5).
DEMO_SPEED = 1


def pause(ms):
    if DEMO_SPEED:
        time.sleep(ms / 1000 / DEMO_SPEED)


# Les 9 étapes de l'agent « note de synthèse » (spec, section 7).
NOTE_STEPS = [
    "Dépôt des pièces", "Lecture et contrôle du FEC", "Pseudonymisation", "Calcul des indicateurs",
    "Recherche des causes", "Rédaction de la note", "Questions pour le rendez-vous",
    "Recoupement des chiffres", "Remise au chef de mission",
]
FN, FN1, NOTES, COMPTES = 0, 1, 2, 3          # pièces, dans l'ordre du YAML
CALC, CAUSE, REDAC, RECOUPE = 0, 1, 2, 3      # tâches affichées dans la case de l'agent


def prepare_note(ctx):
    """Agent « note de synthèse » : action longue, le schéma suit en direct.

    POC : les calculs sont remplacés par des pauses au rythme de la démo. Le
    vrai agent placera son travail à la place des pause(...) ; les événements
    envoyés restent les mêmes, donc la page aussi.
    """
    inputs = ctx["block"]["props"].get("inputs") or []
    # Vérifié AVANT de démarrer : le bouton absent ne suffit pas, l'API peut être
    # appelée à la main. Une erreur ici renvoie une réponse 400 classique.
    missing = [i["label"] for i in inputs if i.get("state") == "missing"]
    if missing:
        raise ActionError(f"Pièces manquantes : {', '.join(missing)}.")
    if len(inputs) != 4:
        raise ActionError("Cet agent attend 4 pièces : FEC N, FEC N-1, notes, comptes annuels.")
    return _prepare_note_steps()


def _prepare_note_steps():
    def step(i, progress):
        return {"type": "step", "index": i, "total": len(NOTE_STEPS), "label": NOTE_STEPS[i], "progress": progress}

    def piece(k, state):
        return {"type": "input", "index": k, "state": state}

    def task(t, state):
        return {"type": "task", "index": t, "state": state}

    # 1. Dépôt : toutes les pièces s'allument brièvement
    yield step(0, 4)
    for k in (FN, FN1, NOTES, COMPTES):
        yield piece(k, "active")
    pause(900)
    yield piece(NOTES, "idle")
    yield piece(COMPTES, "idle")

    # 2. Lecture et contrôle du FEC (les deux FEC restent en lecture)
    yield step(1, 10)
    yield task(CALC, "running")
    pause(1300)

    # 3. Pseudonymisation, puis les FEC sont lus
    yield step(2, 22)
    pause(1800)
    yield piece(FN, "done")
    yield piece(FN1, "done")

    # 4. Calcul des indicateurs, recoupement avec les comptes annuels
    yield step(3, 34)
    pause(1800)
    yield piece(COMPTES, "active")
    pause(500)
    yield piece(COMPTES, "done")
    yield task(CALC, "done")

    # 5. Recherche des causes : l'IA appelle ses outils (≈ 12 appels)
    yield task(CAUSE, "running")
    for k in (NOTES, FN, FN1):
        yield piece(k, "active")
    calls = 12
    for c in range(calls):
        yield step(4, round(42 + 16 * c / calls))
        pause(280)
    for k in (NOTES, FN, FN1):
        yield piece(k, "done")
    yield task(CAUSE, "done")

    # 6. Rédaction : le lien vers la note s'anime, l'aperçu scintille
    yield step(5, 60)
    yield task(REDAC, "running")
    yield {"type": "output", "state": "active", "label": "En rédaction…"}
    pause(3800)

    # 7. Questions pour le rendez-vous
    yield step(6, 82)
    pause(700)
    yield task(REDAC, "done")

    # 8. Recoupement de chaque chiffre avec la comptabilité
    yield step(7, 86)
    yield task(RECOUPE, "running")
    pause(4500)
    yield task(RECOUPE, "done")

    # 9. Remise au chef de mission
    yield step(8, 96)
    pause(1400)
    yield step(8, 100)
    pause(700)
    yield {"type": "done", "status": "Prête à relire",
           "message": "Note de synthèse prête à relire. Il reste la relecture : environ 30 minutes."}


def add_row(ctx):
    """Ajoute une ligne à la source du formulaire (props.source)."""
    props, payload, data = ctx["block"]["props"], ctx["payload"], ctx["data"]
    source = props["source"]
    rules = data.fields(source)  # forme d'une ligne, déclarée dans tenant.yaml

    if not isinstance(payload, dict):
        raise ActionError("Formulaire invalide.")

    # On ne garde que les champs affichés par le formulaire, jamais les autres.
    row = {}
    for field in props["fields"]:
        key = field["field"]
        value = payload.get(key)
        if value is None or str(value).strip() == "":
            continue
        value = str(value).strip()[:MAX_TEXT]
        if field.get("type") == "select":
            allowed = [c.split("=", 1)[0].strip() for c in (field.get("choices") or "").split(",") if c.strip()]
            if value not in allowed:
                raise ActionError(f"« {field['label']} » : valeur non proposée.")
        if rules.get(key, "").endswith("number"):
            if not re.fullmatch(r"-?\d+", value):
                raise ActionError(f"« {field['label']} » doit être un nombre entier.")
            value = int(value)
        row[key] = value

    labels = {f["field"]: f["label"] for f in props["fields"]}
    for key, rule in rules.items():
        if rule.startswith("required") and key not in row:
            raise ActionError(f"« {labels.get(key, key)} » est obligatoire.")

    ctx["validate"](row, rules, "Nouvelle ligne")  # mêmes règles que pour la lecture

    if "name" in row and any(r.get("name") == row["name"] for r in data.rows(source)):
        raise ActionError(f"« {row['name']} » existe déjà.")

    data.append(source, row)
    return {"message": f"« {row.get('name', 'Ligne')} » ajouté.", "reload": True}


ACTIONS = {
    "prepare_note": prepare_note,
    "add_row": add_row,
}
