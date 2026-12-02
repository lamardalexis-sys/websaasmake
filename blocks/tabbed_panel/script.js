// Onglets du panneau : un clic affiche le contenu de l'onglet, masque les autres.
// Flèches gauche / droite pour passer d'un onglet à l'autre au clavier.
document.querySelectorAll('[data-component="tabbed_panel"]').forEach((block) => {
  const tabs = [...block.querySelectorAll("[data-tab]")];
  const panes = [...block.querySelectorAll("[data-pane]")];

  const select = (index) => {
    tabs.forEach((t, i) => t.setAttribute("aria-selected", String(i === index)));
    panes.forEach((p, i) => { p.hidden = i !== index; });
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(i));
    tab.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      const next = (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
      select(next);
      tabs[next].focus();
    });
  });
});
