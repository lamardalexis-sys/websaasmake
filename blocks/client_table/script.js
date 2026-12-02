// Recherche : filtre les lignes de chaque tableau client_table de la page.
document.querySelectorAll('[data-component="client_table"]').forEach((block) => {
  const search = block.querySelector(".c-table__search");
  const rows = [...block.querySelectorAll("tbody tr")];
  const empty = block.querySelector(".c-table__empty");

  // Sans accents ni majuscules : "francois" trouve "Garage François".
  const normalize = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  search.addEventListener("input", () => {
    const query = normalize(search.value.trim());
    let visible = 0;
    rows.forEach((row) => {
      const match = normalize(row.textContent).includes(query);
      row.hidden = !match;
      if (match) visible++;
    });
    empty.hidden = visible > 0;
  });
});
