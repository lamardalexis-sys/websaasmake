// Une carte d'état peut suivre l'action d'un autre bloc (prop `follow`) :
// l'anneau se remplit avec la progression, puis affiche ✓ (ou ! en cas d'arrêt).
document.querySelectorAll('[data-component="status_card"][data-follow]').forEach((card) => {
  const title = card.querySelector(".c-status__title");
  const text = card.querySelector(".c-status__text");
  const arc = card.querySelector(".c-status__ring .arc");
  const center = card.querySelector(".c-status__center");
  const setState = (state) => {
    card.className = card.className.replace(/c-status--\w+/, `c-status--${state}`);
  };

  document.addEventListener("loom:action", ({ detail }) => {
    if (detail.blockId !== card.dataset.follow) return;
    const event = detail.event;
    if (event.type === "step") {
      setState("running");
      arc.style.setProperty("--p", event.progress / 100);
      center.textContent = `${event.progress}%`;
      title.textContent = `Étape ${event.index + 1} sur ${event.total}`;
      text.textContent = event.label;
    } else if (event.type === "done") {
      setState("done");
      center.textContent = "";
      arc.style.removeProperty("--p");
      title.textContent = event.status;
      text.textContent = "";
    } else if (event.type === "error") {
      setState("error");
      center.textContent = "";
      title.textContent = "Arrêté";
      text.textContent = event.message;
    }
  });
});
