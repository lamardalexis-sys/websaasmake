// Schéma de l'agent : chaque événement envoyé par le serveur pose une classe,
// le CSS fait l'animation. On ne redessine jamais le SVG (sinon les pointillés
// des liens repartiraient de zéro à chaque événement).
//
// Événements (voir actions.py) :
//   {type: "step",   index, total, label, progress}       texte d'état + barre
//   {type: "input",  index, state: active|done|idle|error} une pièce et son lien
//   {type: "task",   index, state: running|done}           une tâche de l'agent
//   {type: "output", state: active|done, label}            la note
//   {type: "done",   status, message}                      fin
document.querySelectorAll('[data-component="agent_flow"]').forEach((block) => {
  const flux = block.querySelector(".c-flux");
  const button = block.querySelector(".c-flux__button");
  if (!button) return; // dossier en attente : pas de lancement possible

  const phase = block.querySelector(".c-flux__phase");
  const bar = block.querySelector(".c-flux__bar i");
  const message = block.querySelector(".c-flux__message");
  const note = block.querySelector(".c-flux__note");
  const status = block.querySelector(".c-flux__status");
  const outs = block.querySelectorAll(".c-flux__out");
  const initialStatus = status.textContent;

  const STATE_TEXT = { active: "Lecture…", done: "Lu ✓", error: "Écart !", idle: "Présent" };

  // Une pièce = sa carte + ses deux liens (horizontal et vertical).
  function setInput(index, state) {
    block.querySelectorAll(`[data-k="${index}"]`).forEach((el) => {
      if (el.classList.contains("is-missing")) return;
      el.classList.remove("is-active", "is-error");
      if (state === "active") el.classList.add("is-active");
      if (state === "done") el.classList.add("is-done");
      if (state === "error") el.classList.add("is-error");
      const label = el.querySelector(".c-flux__state");
      if (label) label.textContent = el.classList.contains("is-done") && state !== "active" && state !== "error"
        ? STATE_TEXT.done : STATE_TEXT[state] || STATE_TEXT.idle;
    });
  }

  function setTask(index, state) {
    const li = block.querySelector(`.c-flux__tasks [data-t="${index}"]`);
    if (!li) return;
    li.classList.remove("is-running", "is-done");
    li.classList.add(state === "done" ? "is-done" : "is-running");
  }

  function setOutput(state, label) {
    outs.forEach((o) => {
      o.classList.remove("is-active", "is-done");
      o.classList.add(state === "done" ? "is-done" : "is-active");
    });
    note.classList.toggle("is-active", state === "active");
    note.classList.toggle("is-done", state === "done");
    if (label) status.textContent = label;
  }

  function reset() {
    block.querySelectorAll(".is-active, .is-done, .is-error, .is-running").forEach((el) => {
      el.classList.remove("is-active", "is-done", "is-error", "is-running");
    });
    block.querySelectorAll(".c-flux__input:not(.is-missing) .c-flux__state").forEach((s) => { s.textContent = STATE_TEXT.idle; });
    bar.style.width = "0";
    status.textContent = initialStatus;
    message.className = "c-flux__message";
    message.textContent = "";
  }

  function onEvent(event) {
    switch (event.type) {
      case "step":
        phase.textContent = `Étape ${event.index + 1} sur ${event.total} · ${event.label}`;
        bar.style.width = `${event.progress}%`;
        break;
      case "input": setInput(event.index, event.state); break;
      case "task": setTask(event.index, event.state); break;
      case "output": setOutput(event.state, event.label); break;
      case "done":
        flux.dataset.etat = "fini";
        phase.textContent = "Terminé";
        bar.style.width = "100%";
        setOutput("done", event.status);
        message.textContent = event.message || "";
        break;
    }
  }

  button.addEventListener("click", async () => {
    reset();
    flux.dataset.etat = "cours";
    button.disabled = true;
    try {
      await runAction(block, {}, onEvent);
    } catch (err) {
      flux.dataset.etat = "erreur";
      phase.textContent = "Arrêté";
      message.classList.add("is-error");
      message.textContent = err.message;
      button.disabled = false;
    }
  });
});
