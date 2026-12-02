// loom studio : fabriquer une appli client en 4 étapes.
//   1 Client       choisir ou créer le client, régler son style
//   2 Pages        la liste des écrans et ce qu'ils partagent
//   3 Composition  poser les blocs sur le plan de chaque page
//   4 Production   tout vérifier, puis montrer l'appli (et seulement là)
//
// Le navigateur tient la page en mémoire (S.doc) et l'envoie au serveur après
// chaque modification : le serveur la valide avec le moteur et n'écrit le YAML
// que si elle est correcte.

const API = "/studio/api";
const ZONES = ["header", "sidebar", "main"];
const ZONE_NAME = { header: "Barre du haut", sidebar: "Colonne de gauche", main: "Contenu" };
const SAFE = /^[a-z0-9_-]+$/;
const STEPS = 4;

const S = {
  step: 1,
  catalogue: [], byName: {}, actions: [], themeLists: {},
  apps: [], app: null, page: null,
  doc: null, baseDoc: null,
  sel: null,       // bloc sélectionné {zone, si, bi}
  section: null,   // section où ajouter {zone, si}
  timer: null, saving: false, again: false, lastError: null,
};

// ── Outils ─────────────────────────────────────────────────────────────
// h("div", {class, onclick}, enfants…) : le texte est toujours inséré comme
// texte, jamais en HTML.
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const $ = (s) => document.querySelector(s);
const clone = (v) => JSON.parse(JSON.stringify(v));
const thumb = (name) => `/studio/thumb/${name}`;
const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" }, ...options,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

let toastTimer;
function toast(text, bad = false) {
  const el = $("#toast");
  el.textContent = text;
  el.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "toast"), bad ? 6000 : 2600);
}

function rule(text) {
  const parts = String(text || "optional").split(/\s+/);
  return { required: parts[0] === "required", kind: parts[1] || "text" };
}
const currentApp = () => S.apps.find((a) => a.id === S.app);

// ── Démarrage et navigation ────────────────────────────────────────────
async function init() {
  const cat = await api("/catalogue");
  S.catalogue = cat.blocks;
  S.actions = cat.actions;
  S.themeLists = cat.theme;
  S.catalogue.forEach((b) => (S.byName[b.name] = b));
  await loadApps();

  const q = new URLSearchParams(location.hash.slice(1));
  if (q.get("app") && S.apps.some((a) => a.id === q.get("app"))) S.app = q.get("app");
  if (S.app && currentApp().pages.includes(q.get("page"))) S.page = q.get("page");
  document.querySelectorAll("[data-step]").forEach((b) => b.addEventListener("click", () => go(Number(b.dataset.step))));
  go(Number(q.get("step")) || (S.app ? 2 : 1));
}

async function loadApps() {
  S.apps = (await api("/apps")).apps;
}

function canGo(step) {
  if (step >= 2 && !S.app) return false;
  return true;
}

async function go(step) {
  if (!canGo(step)) { toast("Choisissez d'abord un client."); step = 1; }
  if (S.step === 3 && step !== 3) await flush();
  S.step = step;
  if (step === 3) {
    if (!S.page) S.page = currentApp().pages[0];
    await openPage(S.page);
  }
  drawThread();
  drawWho();
  ({ 1: viewClient, 2: viewPages, 3: viewAtelier, 4: viewProduction })[step]();
  location.hash = new URLSearchParams({ step, ...(S.app && { app: S.app }), ...(S.page && { page: S.page }) }).toString();
  window.scrollTo(0, 0);
}

function drawThread() {
  const items = [...document.querySelectorAll("#thread button")];
  items.forEach((b) => {
    const n = Number(b.dataset.step);
    b.classList.toggle("now", n === S.step);
    b.classList.toggle("past", n < S.step);
    b.disabled = !canGo(n);
    b.setAttribute("aria-current", n === S.step ? "step" : "false");
  });
  $("#thread").style.setProperty("--done", (S.step - 1) / (STEPS - 1));
}

function drawWho() {
  const app = currentApp();
  $("#who").replaceChildren(...(app ? [
    h("span", { class: "dot", style: { background: app.brand || "#26306b" } }, initials(app.name)),
    h("span", {}, app.name),
  ] : []));
}

function nextBar(...buttons) { return h("div", { class: "next" }, ...buttons); }

// ── Étape 1 : le client ────────────────────────────────────────────────
async function viewClient() {
  const cards = S.apps.map((a) => h("button", {
    class: "client" + (a.id === S.app ? " on" : ""),
    onclick: async () => { S.app = a.id; S.page = null; drawWho(); drawThread(); viewClient(); },
  }, h("span", { class: "badge", style: { background: a.brand || "#26306b" } }, initials(a.name)),
     h("span", {}, h("b", {}, a.name), h("small", {}, `/${a.id}/ · ${plural(a.pages.length, "page")}`))));

  const view = h("div", { class: "sheet" },
    h("header", {}, h("h1", {}, "Pour quel client ?"),
      h("p", { class: "lead" }, "Choisissez le client dont vous fabriquez l'appli, ou créez-en un. Son nom et ses couleurs serviront à toutes ses pages.")),
    h("div", { class: "clients" }, ...cards, h("button", { class: "client add", onclick: newClient }, "+ Nouveau client")));

  if (S.app) view.append(await identityPanel(), nextBar(h("button", { class: "btn big", onclick: () => go(2) }, "Continuer vers les pages")));
  $("#view").replaceChildren(view);
}

function newClient() {
  ask("Nouveau client", [
    { name: "name", label: "Nom affiché", placeholder: "Cabinet Martin" },
    { name: "id", label: "Adresse de l'appli", placeholder: "martin", slug: "name", hint: "Devient /martin/ — minuscules, chiffres et tirets." },
    { name: "brand", label: "Couleur principale", type: "color", value: "#26306b" },
  ], async (v) => {
    await api("/apps", { method: "POST", body: v });
    await loadApps();
    S.app = v.id;
    S.page = null;
    toast(`Client « ${v.name} » créé.`);
    go(1);
  });
}

const THEME_FIELDS = [
  ["brand", "Couleur principale"], ["on_brand", "Texte sur la couleur"], ["accent", "Accent"],
  ["text", "Texte"], ["background", "Fond de page"], ["surface", "Fond des blocs"],
];

async function identityPanel() {
  const app = currentApp();
  const { theme } = await api(`/apps/${S.app}/theme`);
  const t = { ...theme };
  let timer;
  const sample = h("div", { class: "sample" });
  const drawSample = () => {
    const brand = t.brand || "#0f5c45", on = t.on_brand || "#ffffff", accent = t.accent || "#e8a33d";
    const bg = t.background || "#f5f6f8", surface = t.surface || "#ffffff", text = t.text || "#1f2933";
    const radius = { none: "0px", small: "6px", medium: "12px", large: "20px" }[t.radius || "medium"];
    sample.style.background = bg;
    sample.style.color = text;
    sample.replaceChildren(
      h("p", { style: { color: text, opacity: ".7" } }, "Échantillon du style"),
      h("div", { class: "s-card", style: { background: surface, "border-color": "#e3e6ec", "border-radius": radius } },
        h("div", { style: { "font-size": "12px", opacity: ".7" } }, "Chiffre d'affaires"),
        h("div", { class: "s-num" }, "2 324 k€"),
        h("div", { style: { "font-size": "12px", color: accent, "font-weight": "600" } }, "+18 % sur un an")),
      h("span", { class: "s-btn", style: { background: brand, color: on, "border-radius": radius } }, "Préparer la note"));
  };
  const save = () => {
    drawSample();
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        await api(`/apps/${S.app}/theme`, { method: "PUT", body: t });
        app.brand = t.brand;
        drawWho();
        document.querySelector(".client.on .badge")?.style.setProperty("background", t.brand || "#26306b");
        toast("Style enregistré.");
      } catch (e) { toast(e.message, true); }
    }, 400);
  };
  const set = (k, v) => { if (v === "" || v === undefined) delete t[k]; else t[k] = v; save(); };
  drawSample();

  return h("section", { class: "identity" },
    h("div", {},
      h("h2", {}, `Style de ${app.name}`),
      h("p", { class: "hint" }, "Laissé vide, un réglage reprend le style de base de loom."),
      h("div", { class: "colors" }, ...THEME_FIELDS.map(([k, label]) => colorField(label, t[k], (v) => set(k, v)))),
      h("div", { class: "pair", style: { "margin-top": "16px" } },
        selectField("Police", S.themeLists.fonts, t.font, (v) => set("font", v)),
        selectField("Arrondis", S.themeLists.radius, t.radius, (v) => set("radius", v))),
      h("div", { class: "pair" }, selectField("Espacement", S.themeLists.density, t.density, (v) => set("density", v)), h("span"))),
    sample);
}

function colorField(label, value, set) {
  const code = h("code", {}, value || "par défaut");
  const pick = h("input", { type: "color", value: value || "#cccccc", "aria-label": label,
    oninput: (e) => { code.textContent = e.target.value; set(e.target.value); } });
  return h("div", { class: "swatch-field" }, pick, h("div", {}, h("label", {}, label), code),
    h("button", { class: "icon", title: "Revenir au défaut", "aria-label": "Revenir au défaut", onclick: () => { code.textContent = "par défaut"; set(""); } }, "↺"));
}

function selectField(label, options, value, set) {
  return h("div", { class: "field" }, h("label", {}, label),
    h("select", { onchange: (e) => set(e.target.value) }, h("option", { value: "" }, "par défaut"),
      ...options.map((o) => h("option", { value: o, selected: o === value }, o))));
}

// ── Étape 2 : les pages ────────────────────────────────────────────────
function viewPages() {
  const app = currentApp();
  const info = app.pages_info;
  // Les pages qui reprennent une base sont rangées sous elle.
  const roots = info.filter((p) => !p.base);
  const ordered = roots.flatMap((r) => [r, ...info.filter((p) => p.base === r.id)]);
  info.forEach((p) => { if (!ordered.includes(p)) ordered.push(p); });

  const rows = ordered.map((p) => h("div", { class: "page-row" + (p.base ? " child" : "") },
    h("div", {}, h("b", {}, p.title), h("small", {}, `/${app.id}/${p.id === "home" ? "" : p.id}`
      + (p.base ? ` · reprend la barre et la colonne de « ${p.base} »` : p.id === "home" ? " · page d'accueil" : ""))),
    h("span", { class: "count" }, plural(p.blocks, "bloc")),
    h("button", { class: "btn quiet", onclick: () => { S.page = p.id; go(3); } }, "Composer")));

  $("#view").replaceChildren(h("div", { class: "sheet" },
    h("header", {}, h("h1", {}, `Les pages de ${app.name}`),
      h("p", { class: "lead" }, "Un écran = une page. Une page peut reprendre la barre du haut et la colonne de gauche d'une autre : c'est le cas des onglets d'un même dossier.")),
    h("div", { class: "pages" }, ...rows, h("button", { class: "add-row", onclick: newPage }, "+ Nouvelle page")),
    nextBar(h("button", { class: "btn quiet", onclick: () => go(1) }, "Retour au client"),
      h("button", { class: "btn big", onclick: () => go(3) }, "Composer les pages"))));
}

function newPage() {
  const app = currentApp();
  ask("Nouvelle page", [
    { name: "title", label: "Titre", placeholder: "Tableau de bord" },
    { name: "id", label: "Adresse", placeholder: "tableau-de-bord", slug: "title", hint: `Devient /${app.id}/tableau-de-bord` },
    { name: "base", label: "Reprendre la barre du haut et la colonne de", type: "select",
      options: ["", ...app.pages_info.filter((p) => !p.base).map((p) => p.id)], value: "" },
  ], async (v) => {
    await api(`/apps/${S.app}/pages`, { method: "POST", body: v });
    await loadApps();
    S.page = v.id;
    toast(`Page « ${v.title || v.id} » créée.`);
    go(S.step);
  });
}

// ── Étape 3 : l'atelier ────────────────────────────────────────────────
async function openPage(pageId) {
  S.page = pageId;
  S.doc = (await api(`/apps/${S.app}/pages/${pageId}`)).page;
  S.baseDoc = S.doc.base ? (await api(`/apps/${S.app}/pages/${S.doc.base}`)).page : null;
  S.sel = null;
  S.lastError = null;
  S.section = firstSection();
}

function firstSection() {
  for (const z of ["main", "sidebar", "header"]) if (S.doc[z]?.length) return { zone: z, si: 0 };
  return null;
}

function viewAtelier() {
  $("#view").replaceChildren(h("div", { class: "atelier" },
    h("aside", { class: "catalogue", id: "catalogue" }),
    h("section", { class: "bench", id: "bench" }),
    h("aside", { class: "settings", id: "settings" })));
  drawCatalogue();
  drawBench();
  drawSettings();
}

function drawCatalogue(query = "") {
  const q = query.trim().toLowerCase();
  const order = ["Structure", "Chiffres", "Listes", "Documents", "Actions"];
  const groups = {};
  for (const b of S.catalogue) {
    if (q && !`${b.label} ${b.name} ${b.description} ${b.category}`.toLowerCase().includes(q)) continue;
    (groups[b.category] ||= []).push(b);
  }
  const cats = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  const box = $("#catalogue");
  const search = box.querySelector(".search") || h("input", {
    type: "search", class: "search", placeholder: "Chercher un bloc", "aria-label": "Chercher un bloc",
    oninput: (e) => drawCatalogue(e.target.value),
  });
  box.replaceChildren(
    h("h2", {}, "Blocs"),
    h("p", { class: "hint" }, "Cliquez pour l'ajouter à la section choisie, ou glissez-le sur le plan."),
    search,
    ...cats.flatMap((c) => [h("div", { class: "cat" }, c), h("div", { class: "tiles" }, ...groups[c].map((b) =>
      h("button", {
        class: "tile", draggable: "true", title: b.description,
        onclick: () => addBlock(b.name),
        ondragstart: (e) => e.dataTransfer.setData("text/plain", "new:" + b.name),
      }, h("img", { src: thumb(b.name), alt: "", loading: "lazy", draggable: "false" }), h("span", {}, b.label))))]),
    ...(cats.length ? [] : [h("p", { class: "hint" }, "Aucun bloc ne correspond.")]));
  search.focus({ preventScroll: true });
  if (!query) search.blur();
}

function drawBench() {
  const d = S.doc;
  const app = currentApp();
  const pills = h("div", { class: "pills" },
    ...app.pages.map((p) => h("button", {
      class: "pill" + (p === S.page ? " on" : ""),
      onclick: async () => { await flush(); await openPage(p); location.hash = `step=3&app=${S.app}&page=${p}`; drawBench(); drawSettings(); },
    }, p)),
    h("button", { class: "pill add", onclick: newPage }, "+ Page"));
  const state = h("span", { class: "save-state", id: "save-state" });

  const sideSections = d.sidebar || [];
  const sideInherited = !sideSections.length && S.baseDoc?.sidebar?.length;
  const hasSide = sideSections.length || sideInherited || S.sideOpen;

  const body = h("div", { class: "plan-body" + (hasSide ? " with-side" : "") });
  if (hasSide) body.append(drawZone("sidebar"));
  body.append(drawZone("main"));

  $("#bench").replaceChildren(
    h("div", { class: "bench-head" }, pills, state),
    h("input", { class: "title-input", type: "text", value: d.title || "", placeholder: "Titre de la page", "aria-label": "Titre de la page",
      oninput: (e) => { d.title = e.target.value; schedule(); } }),
    h("div", { class: "plan" }, drawZone("header"), body),
    hasSide ? null : h("p", { class: "hint", style: { "margin-top": "10px" } },
      h("button", { class: "add-side", onclick: () => { S.sideOpen = true; drawBench(); } }, "+ Ajouter une colonne de gauche"),
      " — pour une fiche, un menu, un statut à côté du contenu."));
  showSaveState();
}

function drawZone(zone) {
  const d = S.doc;
  const sections = d[zone] || [];
  const inherited = !sections.length && S.baseDoc?.[zone]?.length;
  const box = h("div", { class: "zone " + zone });
  const head = h("div", { class: "zone-name" }, h("span", {}, ZONE_NAME[zone]));
  box.append(head);

  if (inherited) {
    box.append(h("div", { class: "inherit" },
      h("span", {}, `Reprise de « ${d.base} » : identique sur ces pages.`),
      h("button", { class: "link", onclick: () => { d[zone] = clone(S.baseDoc[zone]); S.section = { zone, si: 0 }; change(); } }, "Modifier ici")));
    return box;
  }
  if (d.base && sections.length && S.baseDoc?.[zone]?.length) {
    head.append(h("button", { class: "link", style: { "font-size": "12px" },
      onclick: () => { d[zone] = []; S.sel = null; S.section = firstSection(); change(); drawSettings(); } }, `Reprendre « ${d.base} »`));
  }
  sections.forEach((s, si) => box.append(drawSection(zone, s, si)));
  box.append(h("button", {
    class: "add-section",
    onclick: () => {
      (d[zone] ||= []).push({ section: uniqueSectionName(zone), columns: 1, blocks: [] });
      S.section = { zone, si: d[zone].length - 1 };
      drawBench();
    },
  }, zone === "main" ? "+ Rangée" : "+ Section"));
  return box;
}

function drawSection(zone, s, si) {
  const list = S.doc[zone];
  const cols = s.columns || 1;
  const on = S.section && S.section.zone === zone && S.section.si === si;
  const el = h("div", { class: "section" + (on ? " on" : "") });
  el.addEventListener("click", (e) => {
    if (e.target.closest(".piece, button, input")) return;
    S.section = { zone, si };
    drawBench();
  });

  const colButtons = zone === "main" ? h("span", { class: "cols", title: "Colonnes" },
    ...[1, 2, 3, 4].map((n) => h("button", {
      class: n === cols ? "on" : "", "aria-label": `${n} colonne${n > 1 ? "s" : ""}`,
      onclick: () => {
        s.columns = n;
        s.blocks.forEach((b) => { if ((b.span || 1) > n) b.span = n; });
        S.section = { zone, si };
        change();
      },
    }, n))) : null;

  el.append(
    h("div", { class: "section-bar" },
      h("input", { type: "text", value: s.section || "", "aria-label": "Nom de la rangée",
        onfocus: () => { S.section = { zone, si }; }, oninput: (e) => { s.section = e.target.value; schedule(); } }),
      colButtons,
      h("button", { class: "icon", title: "Monter", "aria-label": "Monter", disabled: si === 0, onclick: () => moveSection(zone, si, -1) }, "↑"),
      h("button", { class: "icon", title: "Descendre", "aria-label": "Descendre", disabled: si === list.length - 1, onclick: () => moveSection(zone, si, 1) }, "↓"),
      h("button", { class: "icon", title: "Supprimer la rangée", "aria-label": "Supprimer la rangée", onclick: () => deleteSection(zone, si) }, "✕")),
    h("div", { class: "grid", style: { "--cols": zone === "main" ? cols : 1 } },
      ...s.blocks.map((b, bi) => drawPiece(zone, si, bi, b, zone === "main" ? cols : 1)),
      ...(s.blocks.length ? [] : [h("div", { class: "empty-row" }, "Déposez un bloc ici")])));

  el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("drop"); });
  el.addEventListener("dragleave", (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove("drop"); });
  el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("drop"); drop(e, zone, si, s.blocks.length); });
  return el;
}

function drawPiece(zone, si, bi, b, cols) {
  const spec = S.byName[b.component];
  const on = S.sel && S.sel.zone === zone && S.sel.si === si && S.sel.bi === bi;
  const bad = S.lastError && S.lastError.includes(`'${b.id}'`);
  const blocks = S.doc[zone][si].blocks;
  const piece = h("div", {
    class: "piece" + (on ? " on" : "") + (bad ? " bad" : ""), draggable: "true", tabindex: "0", role: "button",
    "aria-label": `${spec?.label || b.component}, ${b.id}`,
    style: { "--span": Math.min(b.span || 1, cols) },
    onclick: () => select(zone, si, bi),
    onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(zone, si, bi); } },
    ondragstart: (e) => { e.stopPropagation(); e.dataTransfer.setData("text/plain", `move:${zone}:${si}:${bi}`); },
  },
    h("img", { src: thumb(b.component), alt: "", draggable: "false" }),
    h("div", { class: "meta" }, h("b", {}, spec?.label || b.component), h("small", {}, b.id)),
    h("div", { class: "tools", onclick: (e) => e.stopPropagation() },
      h("button", { class: "icon", title: "Avant", "aria-label": "Avant", disabled: bi === 0, onclick: () => moveBlock(zone, si, bi, -1) }, "←"),
      h("button", { class: "icon", title: "Après", "aria-label": "Après", disabled: bi === blocks.length - 1, onclick: () => moveBlock(zone, si, bi, 1) }, "→"),
      h("button", { class: "icon", title: "Dupliquer", "aria-label": "Dupliquer", onclick: () => duplicateBlock(zone, si, bi) }, "⧉"),
      h("button", { class: "icon", title: "Retirer", "aria-label": "Retirer", onclick: () => deleteBlock(zone, si, bi) }, "✕")));
  piece.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); piece.classList.add("drop"); });
  piece.addEventListener("dragleave", () => piece.classList.remove("drop"));
  piece.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); piece.classList.remove("drop"); drop(e, zone, si, bi); });
  return piece;
}

// ── Opérations sur le plan ─────────────────────────────────────────────
function allIds() {
  const ids = new Set();
  for (const z of ZONES) for (const s of S.doc[z] || []) for (const b of s.blocks) ids.add(b.id);
  if (S.baseDoc) for (const z of ZONES) if (!S.doc[z]?.length) for (const s of S.baseDoc[z] || []) for (const b of s.blocks) ids.add(b.id);
  return ids;
}
function uniqueId(base) {
  const ids = allIds();
  const root = base.replace(/_/g, "-");
  let n = 1;
  while (ids.has(`${root}-${n}`)) n++;
  return `${root}-${n}`;
}
function uniqueSectionName(zone) {
  const names = new Set((S.doc[zone] || []).map((s) => s.section));
  let n = (S.doc[zone] || []).length + 1;
  while (names.has(`rangee-${n}`)) n++;
  return `rangee-${n}`;
}

// Un bloc ajouté arrive rempli avec son exemple : il ne reste qu'à changer les textes.
function addBlock(name, target) {
  const spec = S.byName[name];
  const block = { id: uniqueId(name), component: name, props: clone(spec.example || {}) };
  let where = target || S.section;
  if (!where || !S.doc[where.zone]?.[where.si]) {
    if (S.doc.base && !S.doc.main?.length && S.baseDoc?.main?.length) {
      toast("Le contenu vient d'une autre page : cliquez « Modifier ici » d'abord.", true);
      return;
    }
    S.doc.main ||= [];
    S.doc.main.push({ section: uniqueSectionName("main"), columns: 1, blocks: [] });
    where = { zone: "main", si: S.doc.main.length - 1 };
  }
  const blocks = S.doc[where.zone][where.si].blocks;
  const bi = where.bi === undefined ? blocks.length : where.bi;
  blocks.splice(bi, 0, block);
  S.section = { zone: where.zone, si: where.si };
  S.sel = { zone: where.zone, si: where.si, bi };
  change();
  drawSettings();
}

function drop(e, zone, si, bi) {
  const data = e.dataTransfer.getData("text/plain");
  if (data.startsWith("new:")) return addBlock(data.slice(4), { zone, si, bi });
  if (!data.startsWith("move:")) return;
  const [, fz, fsi, fbi] = data.split(":");
  const from = S.doc[fz]?.[Number(fsi)]?.blocks;
  if (!from) return;
  const [block] = from.splice(Number(fbi), 1);
  let at = bi;
  if (fz === zone && Number(fsi) === si && Number(fbi) < bi) at--;
  const to = S.doc[zone][si];
  if ((block.span || 1) > (to.columns || 1)) block.span = to.columns || 1;
  to.blocks.splice(at, 0, block);
  S.sel = { zone, si, bi: at };
  S.section = { zone, si };
  change();
  drawSettings();
}

function moveSection(zone, si, dir) {
  const list = S.doc[zone];
  [list[si], list[si + dir]] = [list[si + dir], list[si]];
  S.section = { zone, si: si + dir };
  S.sel = null;
  change();
  drawSettings();
}
function deleteSection(zone, si) {
  const s = S.doc[zone][si];
  if (s.blocks.length && !confirm(`Retirer la rangée « ${s.section} » et ses ${plural(s.blocks.length, "bloc")} ?`)) return;
  S.doc[zone].splice(si, 1);
  S.sel = null;
  S.section = firstSection();
  change();
  drawSettings();
}
function moveBlock(zone, si, bi, dir) {
  const list = S.doc[zone][si].blocks;
  [list[bi], list[bi + dir]] = [list[bi + dir], list[bi]];
  S.sel = { zone, si, bi: bi + dir };
  change();
}
function duplicateBlock(zone, si, bi) {
  const list = S.doc[zone][si].blocks;
  const copy = clone(list[bi]);
  copy.id = uniqueId(copy.component);
  list.splice(bi + 1, 0, copy);
  S.sel = { zone, si, bi: bi + 1 };
  change();
  drawSettings();
}
function deleteBlock(zone, si, bi) {
  S.doc[zone][si].blocks.splice(bi, 1);
  S.sel = null;
  change();
  drawSettings();
}
function select(zone, si, bi) {
  S.sel = { zone, si, bi };
  S.section = { zone, si };
  drawBench();
  drawSettings();
}
function selectedBlock() {
  return S.sel ? S.doc[S.sel.zone]?.[S.sel.si]?.blocks[S.sel.bi] || null : null;
}

// ── Réglages du bloc ───────────────────────────────────────────────────
function drawSettings() {
  const box = $("#settings");
  if (!box) return;
  const b = selectedBlock();
  if (!b) {
    box.replaceChildren(h("div", { class: "empty" },
      h("img", { src: thumb("kpi_card"), alt: "" }),
      h("p", {}, "Choisissez un bloc sur le plan pour régler ses textes, ses données et son style.")));
    return;
  }
  const spec = S.byName[b.component] || { label: b.component, props: {}, fields: {} };
  const section = S.doc[S.sel.zone][S.sel.si];
  const cols = S.sel.zone === "main" ? section.columns || 1 : 1;
  b.props ||= {};

  const idInput = h("input", {
    type: "text", value: b.id,
    onchange: (e) => {
      const v = e.target.value.trim();
      if (v === b.id) return;
      if (!SAFE.test(v)) { toast("Identifiant : minuscules, chiffres, - et _ seulement.", true); e.target.value = b.id; return; }
      if (allIds().has(v)) { toast(`« ${v} » est déjà pris sur cette page.`, true); e.target.value = b.id; return; }
      b.id = v;
      change();
    },
  });

  box.replaceChildren(
    h("div", { class: "set-head" }, h("img", { src: thumb(b.component), alt: "" }),
      h("div", {}, h("h2", {}, spec.label), h("p", {}, spec.description || b.component))),
    h("div", { class: "pair" },
      h("div", { class: "field" }, h("label", {}, "Identifiant"), idInput),
      h("div", { class: "field" }, h("label", {}, "Largeur"),
        h("select", { disabled: cols === 1, onchange: (e) => { b.span = Number(e.target.value); change(); } },
          ...Array.from({ length: cols }, (_, i) => i + 1).map((n) => h("option", { value: n, selected: n === (b.span || 1) }, `${n} sur ${cols}`))))),
    h("div", { class: "group" }, ...Object.entries(spec.props || {}).map(([key, text]) => propField(b, key, rule(text), spec))),
    styleGroup(b),
    advancedGroup(b),
    h("div", { class: "foot" },
      h("button", { class: "btn quiet", onclick: () => duplicateBlock(S.sel.zone, S.sel.si, S.sel.bi) }, "Dupliquer"),
      h("button", { class: "danger-link", onclick: () => deleteBlock(S.sel.zone, S.sel.si, S.sel.bi) }, "Retirer le bloc")));
}

function fieldLabel(key, r) {
  return h("label", {}, h("span", {}, key, r.required ? h("span", { class: "req" }, " *") : ""),
    r.kind !== "text" ? h("small", { class: "kind" }, { list: "liste", number: "nombre", page: "page" }[r.kind] || r.kind) : null);
}

function propField(b, key, r, spec) {
  if (r.kind === "list") return listField(b, key, r, spec);
  if (b.data?.[key]) return h("div", { class: "field" }, fieldLabel(key, r), sourceNote(b, key));
  const value = b.props[key];
  const set = (v) => { if (v === "" || v === undefined) delete b.props[key]; else b.props[key] = v; schedule(); };
  let input;
  if (r.kind === "page") {
    input = h("select", { onchange: (e) => set(e.target.value) }, h("option", { value: "" }, "—"),
      ...currentApp().pages.map((p) => h("option", { value: p, selected: p === value }, p)));
  } else if (key === "action") {
    input = h("select", { onchange: (e) => set(e.target.value) }, h("option", { value: "" }, "—"),
      ...S.actions.map((a) => h("option", { value: a, selected: a === value }, a)));
  } else if (r.kind === "number") {
    input = h("input", { type: "number", step: "any", value: value ?? "", oninput: (e) => set(e.target.value === "" ? "" : Number(e.target.value)) });
  } else {
    input = h("input", { type: "text", value: value ?? "", oninput: (e) => set(e.target.value) });
  }
  return h("div", { class: "field" }, fieldLabel(key, r), input);
}

function sourceNote(b, key) {
  const q = b.data[key];
  const extra = [q.where && "filtrées", q.count && "comptées", q.pick && "triées"].filter(Boolean).join(", ");
  return h("div", { class: "from-source" }, `Lignes lues dans « ${q.from} »${extra ? ` (${extra} — voir Avancé)` : ""}.`);
}

function listField(b, key, r, spec) {
  const fields = spec.fields || {};
  const sources = currentApp()?.sources || [];
  const fromSource = b.data?.[key]?.from || "";
  const wrap = h("div", { class: "field" }, fieldLabel(key, r));

  if (sources.length) {
    wrap.append(h("select", {
      style: { "margin-bottom": "8px" }, "aria-label": `Origine des lignes de ${key}`,
      onchange: (e) => {
        const src = e.target.value;
        if (src) { b.data ||= {}; b.data[key] = { from: src }; delete b.props[key]; }
        else {
          if (b.data) delete b.data[key];
          if (b.data && !Object.keys(b.data).length) delete b.data;
          b.props[key] = clone(S.byName[b.component].example?.[key] || []);
        }
        change();
        drawSettings();
      },
    }, h("option", { value: "" }, "Lignes écrites ici"),
       ...sources.map((s) => h("option", { value: s, selected: s === fromSource }, `Données : ${s}`))));
  }
  if (fromSource) { wrap.append(sourceNote(b, key)); return wrap; }

  const rows = (b.props[key] ||= []);
  const box = h("div", { class: "rows" });
  const draw = () => box.replaceChildren(...rows.map((row, i) => rowCard(rows, row, i, fields, draw)),
    h("button", { class: "add-line", onclick: () => {
      rows.push(Object.fromEntries(Object.entries(fields).filter(([, t]) => rule(t).required).map(([k]) => [k, ""])));
      draw(); schedule();
    } }, "+ Ligne"));
  draw();
  wrap.append(box);
  return wrap;
}

function rowCard(rows, row, i, fields, redraw) {
  const keys = [...new Set([...Object.keys(fields), ...Object.keys(row)])];
  const mini = h("div", { class: "mini" });
  for (const k of keys) {
    const r = rule(fields[k]);
    const set = (v) => { if (v === "" || v === undefined) delete row[k]; else row[k] = v; schedule(); };
    let input;
    if (r.kind === "page") {
      input = h("select", { onchange: (e) => set(e.target.value) }, h("option", { value: "" }, "—"),
        ...currentApp().pages.map((p) => h("option", { value: p, selected: p === row[k] }, p)));
    } else if (r.kind === "number") {
      input = h("input", { type: "number", step: "any", value: row[k] ?? "", oninput: (e) => set(e.target.value === "" ? "" : Number(e.target.value)) });
    } else {
      input = h("input", { type: "text", value: row[k] ?? "", oninput: (e) => set(e.target.value) });
    }
    mini.append(h("label", { title: k }, k, r.required ? h("span", { class: "req" }, "*") : ""), input);
  }
  const swap = (j) => { [rows[i], rows[j]] = [rows[j], rows[i]]; redraw(); schedule(); };
  return h("div", { class: "rowcard" },
    h("div", { class: "rowcard-head" }, h("span", {}, `Ligne ${i + 1}`), h("span", {},
      h("button", { class: "icon", "aria-label": "Monter", disabled: i === 0, onclick: () => swap(i - 1) }, "↑"),
      h("button", { class: "icon", "aria-label": "Descendre", disabled: i === rows.length - 1, onclick: () => swap(i + 1) }, "↓"),
      h("button", { class: "icon", "aria-label": "Retirer la ligne", onclick: () => { rows.splice(i, 1); redraw(); schedule(); } }, "✕"))),
    mini);
}

function styleGroup(b) {
  const style = b.style || {};
  const set = (k, v) => {
    b.style ||= {};
    if (v === "" || v === undefined) delete b.style[k]; else b.style[k] = v;
    if (!Object.keys(b.style).length) delete b.style;
    schedule();
  };
  return h("details", { class: "group", open: !!b.style },
    h("summary", {}, "Style de ce bloc"),
    h("div", {},
      h("p", { class: "hint", style: { margin: "0 0 10px" } }, "Vide = style du client."),
      h("div", { class: "colors", style: { "grid-template-columns": "1fr" } },
        ...[["brand", "Couleur principale"], ["accent", "Accent"], ["surface", "Fond"], ["text", "Texte"]]
          .map(([k, label]) => colorField(label, style[k], (v) => set(k, v)))),
      h("div", { class: "pair", style: { "margin-top": "12px" } },
        selectField("Arrondis", S.themeLists.radius, style.radius, (v) => set("radius", v)),
        selectField("Espacement", S.themeLists.density, style.density, (v) => set("density", v)))));
}

function advancedGroup(b) {
  const area = h("textarea", { spellcheck: "false", "aria-label": "Bloc en YAML" });
  const err = h("p", { class: "error", hidden: true });
  const details = h("details", { class: "group" },
    h("summary", {}, "Avancé (YAML)"),
    h("div", {},
      h("p", { class: "hint", style: { margin: "0 0 8px" } }, "Pour ce que les champs ne couvrent pas : filtres de données (where, count, pick)…"),
      h("div", { class: "field" }, area), err,
      h("button", { class: "btn quiet", onclick: async () => {
        try {
          const { value } = await api("/yaml/parse", { method: "POST", body: { text: area.value } });
          const allowed = ["props", "data", "style"];
          const extra = Object.keys(value).filter((k) => !allowed.includes(k));
          if (extra.length) throw new Error(`Clés possibles : ${allowed.join(", ")}.`);
          for (const k of allowed) { if (value[k]) b[k] = value[k]; else delete b[k]; }
          b.props ||= {};
          err.hidden = true;
          change();
          drawSettings();
        } catch (e) { err.textContent = e.message; err.hidden = false; }
      } }, "Appliquer")));
  details.addEventListener("toggle", async () => {
    if (!details.open) return;
    const { text } = await api("/yaml/dump", { method: "POST", body: { props: b.props, ...(b.data && { data: b.data }), ...(b.style && { style: b.style }) } });
    area.value = text;
  });
  return details;
}

// ── Enregistrement (brouillon validé par le moteur) ────────────────────
function change() { drawBench(); schedule(); }

function schedule() {
  clearTimeout(S.timer);
  S.pending = true;
  showSaveState("Modifications…");
  S.timer = setTimeout(save, 500);
}

async function flush() {
  if (S.pending) { clearTimeout(S.timer); await save(); }
}

async function save() {
  if (S.saving) { S.again = true; return; }
  S.saving = true;
  S.pending = false;
  try {
    await api(`/apps/${S.app}/pages/${S.page}`, { method: "PUT", body: S.doc });
    const had = S.lastError;
    S.lastError = null;
    if (had && S.step === 3) drawBench();
    showSaveState();
  } catch (e) {
    S.lastError = e.message;
    if (S.step === 3) drawBench();
    toast("Non enregistré : " + e.message, true);
  } finally {
    S.saving = false;
    if (S.again) { S.again = false; save(); }
  }
}

function showSaveState(text) {
  const el = $("#save-state");
  if (!el) return;
  if (text) { el.className = "save-state"; el.textContent = text; return; }
  if (S.lastError) { el.className = "save-state bad"; el.textContent = "Brouillon non enregistré : " + S.lastError; return; }
  el.className = "save-state ok";
  el.textContent = "Brouillon enregistré";
}

// ── Étape 4 : production ───────────────────────────────────────────────
async function viewProduction() {
  const app = currentApp();
  const sheet = h("div", { class: "sheet" },
    h("header", {}, h("h1", {}, `Produire l'appli ${app.name}`),
      h("p", { class: "lead" }, "loom relit chaque page comme un visiteur la verra. Quand tout est bon, l'appli est produite et vous la découvrez.")));
  $("#view").replaceChildren(sheet);

  await loadApps();
  const { pages, ok } = await api(`/apps/${S.app}/check`);
  const blocks = pages.reduce((n, p) => n + (p.blocks || 0), 0);
  const kinds = new Set(pages.flatMap((p) => p.components || [])).size;

  sheet.append(
    h("div", { class: "summary" },
      h("div", {}, h("b", {}, pages.length), plural(pages.length, "page").replace(/^\d+ /, "")),
      h("div", {}, h("b", {}, blocks), plural(blocks, "bloc").replace(/^\d+ /, "")),
      h("div", {}, h("b", {}, kinds), "types de blocs")),
    h("div", { class: "checks" }, ...pages.map((p) => h("div", { class: "check" },
      h("span", { class: p.ok ? "mark-ok" : "mark-bad", "aria-label": p.ok ? "Prête" : "À corriger" }, p.ok ? "✓" : "!"),
      h("div", {}, h("b", {}, p.title || p.page), h("small", {}, `/${app.id}/${p.page === "home" ? "" : p.page}`),
        p.ok ? null : h("div", { class: "error" }, p.error)),
      p.ok ? h("small", {}, plural(p.blocks, "bloc"))
        : h("button", { class: "btn quiet", onclick: () => { S.page = p.page; go(3); } }, "Corriger")))));

  const produce = h("button", { class: "btn big", disabled: !ok, onclick: () => reveal(sheet, pages) }, "Produire l'appli");
  sheet.append(nextBar(
    h("button", { class: "btn quiet", onclick: () => go(3) }, "Retour à la composition"),
    ok ? produce : h("span", { class: "hint", style: { "align-self": "center" } }, "Corrigez les pages signalées pour produire l'appli.")));
}

function reveal(sheet, pages) {
  const app = currentApp();
  const url = (p) => `/${app.id}/${p === "home" ? "" : p}`;
  let current = pages[0].page;
  const frame = h("iframe", { title: `Appli ${app.name}`, src: url(current) });
  const address = h("code", {}, location.origin + url(current));
  const open = h("a", { class: "btn quiet", href: url(current), target: "_blank", rel: "noopener" }, "Ouvrir dans un onglet");
  const tabs = h("div", { class: "pills" }, ...pages.map((p) => h("button", {
    class: "pill" + (p.page === current ? " on" : ""),
    onclick: (e) => {
      current = p.page;
      frame.src = url(current);
      address.textContent = location.origin + url(current);
      open.href = url(current);
      tabs.querySelectorAll(".pill").forEach((x) => x.classList.toggle("on", x === e.currentTarget));
    },
  }, p.title || p.page)));

  sheet.querySelector(".next")?.remove();
  sheet.querySelector("h1").textContent = `L'appli ${app.name} est produite`;
  sheet.querySelector(".lead").textContent = "Voici ce que verra le client. Pour changer quelque chose, revenez à la composition : l'appli suit.";
  sheet.querySelector(".checks").hidden = true;
  sheet.querySelector(".summary").hidden = true;
  sheet.append(h("section", { class: "reveal" },
    h("div", { class: "reveal-bar" }, tabs, h("span", { style: { flex: "1" } }), address, open),
    h("div", { class: "screen" }, frame),
    nextBar(h("button", { class: "btn quiet", onclick: () => go(3) }, "Retour à la composition"))));
  sheet.querySelector(".reveal").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ── Boîte de dialogue ──────────────────────────────────────────────────
function ask(title, fields, onOk) {
  const dialog = $("#dialog");
  $("#dialog-title").textContent = title;
  $("#dialog-error").hidden = true;
  const inputs = {};
  $("#dialog-fields").replaceChildren(...fields.map((f) => {
    const input = f.type === "select"
      ? h("select", {}, ...f.options.map((o) => h("option", { value: o, selected: o === f.value }, o || "aucune — page indépendante")))
      : h("input", { type: f.type || "text", placeholder: f.placeholder || "", value: f.value || "", required: f.type !== "color" });
    inputs[f.name] = input;
    return h("div", { class: "field" }, h("label", {}, f.label), input,
      f.hint ? h("small", { class: "hint", style: { display: "block", "margin-top": "4px" } }, f.hint) : null);
  }));
  for (const f of fields.filter((f) => f.slug)) {
    let touched = false;
    inputs[f.name].addEventListener("input", () => (touched = true));
    inputs[f.slug].addEventListener("input", () => { if (!touched) inputs[f.name].value = slugify(inputs[f.slug].value); });
  }
  $("#dialog-form").onsubmit = async (e) => {
    if (e.submitter?.value !== "ok") return;
    e.preventDefault();
    const values = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
    try { await onOk(values); dialog.close(); }
    catch (err) { $("#dialog-error").textContent = err.message; $("#dialog-error").hidden = false; }
  };
  dialog.showModal();
  inputs[fields[0].name].focus();
}

init().catch((e) => toast("Studio : " + e.message, true));
