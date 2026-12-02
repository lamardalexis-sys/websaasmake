// Envoie le formulaire au serveur ; en cas de succès, recharge la page
// pour que le tableau et les tuiles reprennent la nouvelle donnée.
document.querySelectorAll('[data-component="record_form"]').forEach((block) => {
  const form = block.querySelector("form");
  const submit = block.querySelector(".c-form__submit");
  const result = block.querySelector(".c-form__result");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submit.disabled = true;
    result.className = "c-form__result";
    result.textContent = "…";
    try {
      const data = await runAction(block, Object.fromEntries(new FormData(form)));
      result.classList.add("is-ok");
      result.textContent = data.message;
      if (data.reload) setTimeout(() => location.reload(), 600);
    } catch (err) {
      result.classList.add("is-error");
      result.textContent = err.message;
      submit.disabled = false;
    }
  });
});
