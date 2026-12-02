// Un onglet avec follow: suit l'action d'un bloc de la page :
// pendant le travail son point clignote, quand c'est fini l'onglet scintille
// jusqu'à ce qu'on l'ouvre.
document.querySelectorAll('[data-component="tab_nav"] [data-follow]').forEach((tab) => {
  document.addEventListener("loom:action", ({ detail }) => {
    if (detail.blockId !== tab.dataset.follow) return;
    const type = detail.event.type;
    if (type === "step") tab.classList.add("is-running");
    if (type === "done") { tab.classList.remove("is-running"); tab.classList.add("is-ready"); }
    if (type === "error") tab.classList.remove("is-running");
  });
});
