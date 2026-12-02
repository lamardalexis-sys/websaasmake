// Filtre : garde les lignes dont le code ou le libellé contient le texte,
// et masque les intertitres de groupe devenus vides.
document.querySelectorAll('[data-component="ledger_table"]').forEach((block) => {
  const input = block.querySelector(".c-ledger__filter");
  if (!input) return;
  const rows = [...block.querySelectorAll(".c-ledger__row")];
  const groups = [...block.querySelectorAll(".c-ledger__group")];
  const count = block.querySelector(".c-ledger__count");
  const empty = block.querySelector(".c-ledger__empty");
  const normalize = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  input.addEventListener("input", () => {
    // "6, 7" : plusieurs termes séparés par des virgules (ex. classes de comptes)
    const terms = normalize(input.value).split(",").map((t) => t.trim()).filter(Boolean);
    let visible = 0;
    rows.forEach((row) => {
      const text = normalize(row.textContent);
      const code = row.querySelector(".c-ledger__code").textContent.trim();
      // Un nombre cherche le début du numéro ("6" = classe 6) ; un mot cherche dans le libellé.
      const show = !terms.length || terms.some((t) => (/^\d+$/.test(t) ? code.startsWith(t) : text.includes(t)));
      row.hidden = !show;
      if (show) visible++;
    });
    groups.forEach((g) => {
      g.hidden = !rows.some((r) => !r.hidden && r.dataset.group === g.dataset.group);
    });
    count.textContent = `${visible} ligne${visible > 1 ? "s" : ""}`;
    empty.hidden = visible > 0;
  });

  // Ouvert depuis un lien avec ?q=… (ex. un chiffre clé) : filtre déjà appliqué.
  const q = new URLSearchParams(location.search).get("q");
  if (q) {
    input.value = q;
    input.dispatchEvent(new Event("input"));
  }
});
