// Outil commun à tous les composants : lance l'action d'un bloc côté serveur.
//
// - Le serveur choisit l'action d'après le YAML du bloc, jamais d'après le navigateur ;
//   `payload` (ex. les champs d'un formulaire) est vérifié par le serveur.
// - Action courte : une réponse JSON, renvoyée telle quelle.
// - Action longue : le serveur envoie une ligne JSON par événement (streaming).
//   Chaque événement est passé à `onEvent` au moment où il arrive, et diffusé à
//   toute la page (événement "loom:action") pour que d'autres blocs puissent
//   suivre. La promesse renvoie le dernier événement ("done").
async function runAction(block, payload = {}, onEvent = () => {}) {
  const { tenant, page } = document.querySelector("main").dataset;
  const blockId = block.dataset.blockId;
  const res = await fetch(`/api/${tenant}/${page}/${encodeURIComponent(blockId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!(res.headers.get("Content-Type") || "").includes("ndjson")) {
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
    return data;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let last = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop(); // ligne incomplète : on attend la suite
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line);
      onEvent(event);
      document.dispatchEvent(new CustomEvent("loom:action", { detail: { blockId, event } }));
      if (event.type === "error") throw new Error(event.message);
      last = event;
    }
  }
  return last || {};
}
