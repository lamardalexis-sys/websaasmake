// Branche le bouton de chaque bloc action_card de la page.
document.querySelectorAll('[data-component="action_card"]').forEach((block) => {
  const button = block.querySelector("button");
  const result = block.querySelector(".c-action-card__result");

  button.addEventListener("click", async () => {
    button.disabled = true;
    result.classList.remove("is-error");
    result.textContent = "…";
    try {
      const data = await runAction(block); // défini dans runtime.js
      result.textContent = data.message;
    } catch (err) {
      result.classList.add("is-error");
      result.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  });
});
