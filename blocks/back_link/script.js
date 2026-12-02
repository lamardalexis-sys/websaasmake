// Retour bloqué pendant une action (lock_during) : on ne quitte pas la page
// pendant que l'agent travaille, sinon on perdrait l'affichage du déroulé.
document.querySelectorAll('[data-component="back_link"][data-lock]').forEach((block) => {
  const link = block.querySelector(".c-back__link");
  const note = block.querySelector(".c-back__lock");
  let locked = false;

  link.addEventListener("click", (event) => {
    if (!locked) return;
    event.preventDefault();
    note.hidden = false;
  });

  document.addEventListener("loom:action", ({ detail }) => {
    if (detail.blockId !== block.dataset.lock) return;
    const type = detail.event.type;
    if (type === "step" && !locked) {
      locked = true;
      block.classList.add("is-locked");
      link.setAttribute("aria-disabled", "true");
      note.textContent = block.dataset.lockMessage;
    }
    if (type === "done" || type === "error") {
      locked = false;
      block.classList.remove("is-locked");
      link.removeAttribute("aria-disabled");
      note.hidden = true;
    }
  });
});
