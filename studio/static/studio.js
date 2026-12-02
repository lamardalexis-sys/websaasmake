// Studio loom : compose une page en choisissant des blocs.
//
// Tout passe par l'API /studio/api : le navigateur ne fait que tenir la page
// en mémoire (S.doc), l'afficher, et l'envoyer au serveur après chaque
// modification. Le serveur valide avec le moteur et n'écrit le YAML que si la
// page est correcte ; l'aperçu (iframe) est la vraie page rendue par le moteur.

const API = "/studio/api";
const ZONES = ["header", "sidebar", "main"];
const ZONE_LABEL = { header: "Header · barre du haut", sidebar: "Sidebar · colonne de gauche", main: "Main · contenu" };
const SAFE = /^[a-z0-9_-]+$/;
const THEME_COLORS = ["brand", "on_brand", "accent", "background", "surface", "text", "muted", "border"];
const COLOR_LABEL = {
  brand: "Couleur principale", on_brand: "Texte sur la couleur principale", accent: "Accent",
  background: "Fond de page", surface: "Fond des blocs", text: "Texte", muted: "Texte secondaire", border: "Bordures",
};

const S = {
  catalogue: [], byName: {}, actions: [], themeLists: {},
  apps: [], app: null, page: null,
  doc: null,        // la page en cours : {title, base, header, sidebar, main}
  baseDoc: null,    // la page de base, si `base:` (zones héritées)
  sel: null,        // bloc sélectionné : {zone, si, bi}
  section: null,    // section où ajouter : {zone, si}
  timer: null, saving: false, again: false, lastError: null,
};

// ── Petits outils ──────────────────────────────────────────────────────
// h("div", {class: "x", onclick: fn}, enfant, "texte") : jamais d'innerHTML
// avec du contenu, le texte est toujours inséré comme texte.
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [p, x] of Object.entries(v)) el.style.setProperty(p.startsWith("--") ? p : p.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()), x);
    else if (k in el && k !== "list" && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const $ = (s) => document.querySelector(s);
const clone = (v) => JSON.parse(JSON.stringify(v));

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" }, ...options,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

function status(text, kind = "") {
  const el = $("#status");
  el.textContent = text;
  el.className = "status " + kind;
  el.title = text;
}

// Règle du contrat : "required list" → {required: true, kind: "list"}
function rule(text) {
  const parts = String(text || "optional").split(/\s+/);
  return { required: parts[0] === "required", kind: parts[1] || "text" };
}

const currentApp = () => S.apps.find((a) => a.id === S.app);

// ── Démarrage ──────────────────────────────────────────────────────────
async function init() {
  const cat = await api("/catalogue");
  S.catalogue = cat.blocks;
  S.actions = cat.actions;
  S.themeLists = cat.theme;
  S.catalogue.forEach((b) => (S.byName[b.name] = b));
  renderPalette();
  bindChrome();

  try { if (!localStorage.getItem("loom-studio-warn")) $("#warn").hidden = false; } catch { $("#warn").hidden = false; }

  await loadApps();
  const params = new URLSearchParams(location.hash.slice(1));
  await openApp(params.get("app") && S.apps.some((a) => a.id === params.get("app")) ? params.get("app") : S.apps[0]?.id,
                params.get("page"));
}

async function loadApps() {
  S.apps = (await api("/apps")).apps;
  const sel = $("#app-select");
  sel.replaceChildren(...S.apps.map((a) => h("option", { value: a.id }, `${a.name} (${a.id})`)));
}

async function openApp(appId, pageId) {
  if (!appId) { status("Aucune appli : créez-en une avec « + Appli »."); return; }
  S.app = appId;
  $("#app-select").value = appId;
  const app = currentApp();
  $("#page-select").replaceChildren(...app.pages.map((p) => h("option", { value: p }, p)));
  await openPage(pageId && app.pages.includes(pageId) ? pageId : app.pages[0]);
  renderTheme();
}

async function openPage(pageId) {
  S.page = pageId;
  $("#page-select").value = pageId;
  S.doc = (await api(`/apps/${S.app}/pages/${pageId}`)).page;
  S.baseDoc = S.doc.base ? (await api(`/apps/${S.app}/pages/${S.doc.base}`)).page : null;
  S.sel = null;
  S.lastError = null;
  S.section = firstSection();
  location.hash = `app=${S.app}&page=${pageId}`;
  $("#open-page").href = `/${S.app}/${pageId === "home" ? "" : pageId}`;
  renderStructure();
  renderInspector();
  reloadPreview(false);
  status("Page chargée.");
}

function firstSection() {
  for (const z of ["main", "sidebar", "header"]) if (S.doc[z]?.length) return { zone: z, si: 0 };
  return null;
}

// ── Catalogue (colonne de gauche) ──────────────────────────────────────
function renderPalette() {
  const q = $("#palette-search").value.trim().toLowerCase();
  const order = ["Structure", "Chiffres", "Listes", "Documents", "Actions"];
  const groups = {};
  for (const b of S.catalogue) {
    const text = `${b.label} ${b.name} ${b.description} ${b.category}`.toLowerCase();
    if (q && !text.includes(q)) continue;
    (groups[b.category] ||= []).push(b);
  }
  const cats = Object.keys(groups).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
  $("#palette").replaceChildren(
    ...cats.flatMap((c) => [
      h("div", { class: "cat" }, c),
      ...groups[c].map((b) =>
        h("button", {
          class: "tile", draggable: "true", title: "Cliquer pour ajouter",
          onclick: () => addBlock(b.name),
          ondragstart: (e) => e.dataTransfer.setData("text/plain", "new:" + b.name),
        }, h("code", {}, b.name), h("b", {}, b.label), h("small", {}, b.description))),
    ]),
    ...(cats.length ? [] : [h("p", { class: "hint" }, "Aucun bloc ne correspond.")]),
  );
}

// ── Structure (colonne du milieu) ──────────────────────────────────────
function renderStructure() {
  const d = S.doc;
  const head = h("div", { class: "page-head" },
    h("input", {
      type: "text", value: d.title || "", placeholder: "Titre de la page", "aria-label": "Titre de la page",
      oninput: (e) => { d.title = e.target.value; schedule(); },
    }),
    d.base ? h("span", { class: "base", title: "Les zones non définies viennent de cette page" }, `base : ${d.base}`) : null);

  const zones = ZONES.map((zone) => {
    const sections = d[zone] || [];
    const inherited = !sections.length && S.baseDoc?.[zone]?.length;
    const box = h("div", { class: "zone", "data-zone": zone },
      h("div", { class: "zone-title" }, ZONE_LABEL[zone]));
    if (inherited) {
      box.append(h("div", { class: "inherited" },
        h("span", {}, `Reprise de « ${d.base} » (${S.baseDoc[zone].length} section${S.baseDoc[zone].length > 1 ? "s" : ""}).`),
        h("button", {
          class: "ghost", title: "Copier la zone dans cette page pour la modifier ici",
          onclick: () => { d[zone] = clone(S.baseDoc[zone]); S.section = { zone, si: 0 }; change(); },
        }, "Personnaliser")));
      return box;
    }
    if (!sections.length) box.append(h("div", { class: "empty-zone" }, d.base ? "Zone vide (rien dans la base non plus)." : "Zone vide."));
    sections.forEach((s, si) => box.append(renderSection(zone, s, si)));
    box.append(h("button", {
      class: "add-section",
      onclick: () => {
        (d[zone] ||= []).push({ section: uniqueSectionName(zone), columns: 1, blocks: [] });
        S.section = { zone, si: d[zone].length - 1 };
        renderStructure();
      },
    }, "+ Section"));
    if (d.base && sections.length && S.baseDoc?.[zone]?.length) {
      box.append(h("div", { class: "inherited" }, h("span", {}, `Remplace la zone de « ${d.base} ».`),
        h("button", {
          class: "ghost", onclick: () => { d[zone] = []; S.sel = null; S.section = firstSection(); change(); renderInspector(); },
        }, "Revenir à la base")));
    }
    return box;
  });
  $("#structure").replaceChildren(head, ...zones);
}

function renderSection(zone, s, si) {
  const list = S.doc[zone];
  const isSel = S.section && S.section.zone === zone && S.section.si === si;
  const cols = s.columns || 1;
  const el = h("div", {
    class: "section" + (isSel ? " sel" : ""),
    onclick: (e) => { if (e.target === el || e.target.classList.contains("grid")) { S.section = { zone, si }; renderStructure(); } },
  },
    h("div", { class: "section-head" },
      h("input", {
        type: "text", value: s.section || "", title: "Nom de la section", "aria-label": "Nom de la section",
        onfocus: () => { S.section = { zone, si }; markSections(); },
        oninput: (e) => { s.section = e.target.value; schedule(); },
      }),
      h("select", {
        title: "Nombre de colonnes",
        onchange: (e) => {
          s.columns = Number(e.target.value);
          s.blocks.forEach((b) => { if ((b.span || 1) > s.columns) b.span = s.columns; });
          change();
        },
      }, ...[1, 2, 3, 4].map((n) => h("option", { value: n, selected: n === cols }, `${n} col.`))),
      h("button", { class: "icon", title: "Monter", disabled: si === 0, onclick: () => moveSection(zone, si, -1) }, "↑"),
      h("button", { class: "icon", title: "Descendre", disabled: si === list.length - 1, onclick: () => moveSection(zone, si, 1) }, "↓"),
      h("button", { class: "icon", title: "Supprimer la section", onclick: () => deleteSection(zone, si) }, "✕")),
    h("div", { class: "grid", style: { "--cols": cols } },
      ...s.blocks.map((b, bi) => renderChip(zone, si, bi, b, cols)),
      ...(s.blocks.length ? [] : [h("div", { class: "empty-zone" }, "Ajoutez un bloc depuis le catalogue.")])));

  el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("drop"); });
  el.addEventListener("dragleave", () => el.classList.remove("drop"));
  el.addEventListener("drop", (e) => { e.preventDefault(); el.classList.remove("drop"); drop(e, zone, si, s.blocks.length); });
  return el;
}

function renderChip(zone, si, bi, b, cols) {
  const spec = S.byName[b.component];
  const isSel = S.sel && S.sel.zone === zone && S.sel.si === si && S.sel.bi === bi;
  const bad = S.lastError && S.lastError.includes(`'${b.id}'`);
  const blocks = S.doc[zone][si].blocks;
  const chip = h("div", {
    class: "chip" + (isSel ? " sel" : "") + (bad ? " bad" : ""), draggable: "true",
    style: { "--span": Math.min(b.span || 1, cols) },
    onclick: () => select(zone, si, bi),
    ondragstart: (e) => { e.stopPropagation(); e.dataTransfer.setData("text/plain", `move:${zone}:${si}:${bi}`); },
  },
    h("span", { class: "name" }, spec ? spec.label : b.component),
    h("span", { class: "id" }, b.id),
    h("span", { class: "tools", onclick: (e) => e.stopPropagation() },
      h("button", { class: "icon", title: "Avant", disabled: bi === 0, onclick: () => moveBlock(zone, si, bi, -1) }, "←"),
      h("button", { class: "icon", title: "Après", disabled: bi === blocks.length - 1, onclick: () => moveBlock(zone, si, bi, 1) }, "→"),
      h("button", { class: "icon", title: "Dupliquer", onclick: () => duplicateBlock(zone, si, bi) }, "⧉"),
      h("button", { class: "icon", title: "Supprimer", onclick: () => deleteBlock(zone, si, bi) }, "✕")));
  chip.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); chip.classList.add("drop"); });
  chip.addEventListener("dragleave", () => chip.classList.remove("drop"));
  chip.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); chip.classList.remove("drop"); drop(e, zone, si, bi); });
  return chip;
}

function markSections() {
  document.querySelectorAll(".section").forEach((el) => el.classList.remove("sel"));
  const zones = [...document.querySelectorAll(".zone")];
  if (!S.section) return;
  const z = zones[ZONES.indexOf(S.section.zone)];
  z?.querySelectorAll(".section")[S.section.si]?.classList.add("sel");
}

// ── Opérations sur la structure ────────────────────────────────────────
function allIds() {
  const ids = new Set();
  for (const z of ZONES) for (const s of S.doc[z] || []) for (const b of s.blocks) ids.add(b.id);
  // Les ids des zones héritées comptent aussi : ils sont sur la même page.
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
  while (names.has(`section-${n}`)) n++;
  return `section-${n}`;
}

// Ajouter un bloc du catalogue : rempli avec son exemple, pour être visible
// tout de suite dans l'aperçu ; il ne reste qu'à changer les textes.
function addBlock(name, target) {
  const spec = S.byName[name];
  const block = { id: uniqueId(name), component: name, props: clone(spec.example || {}) };
  let where = target || S.section;
  if (!where || !S.doc[where.zone]?.[where.si]) {
    if (S.doc.base && !S.doc.main?.length && S.baseDoc?.main?.length) {
      status("La zone Main vient de la page de base : cliquez « Personnaliser » ou choisissez une section.", "bad");
      return;
    }
    S.doc.main ||= [];
    S.doc.main.push({ section: uniqueSectionName("main"), columns: 1, blocks: [] });
    where = { zone: "main", si: S.doc.main.length - 1, bi: undefined };
  }
  const blocks = S.doc[where.zone][where.si].blocks;
  const bi = where.bi === undefined ? blocks.length : where.bi;
  blocks.splice(bi, 0, block);
  S.section = { zone: where.zone, si: where.si };
  S.sel = { zone: where.zone, si: where.si, bi };
  change();
  renderInspector();
  showTab("inspector");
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
  if (fz === zone && Number(fsi) === si && Number(fbi) < bi) at--;  // l'élément retiré décale les suivants
  const to = S.doc[zone][si];
  if ((block.span || 1) > (to.columns || 1)) block.span = to.columns || 1;
  to.blocks.splice(at, 0, block);
  S.sel = { zone, si, bi: at };
  S.section = { zone, si };
  change();
  renderInspector();
}

function moveSection(zone, si, dir) {
  const list = S.doc[zone];
  [list[si], list[si + dir]] = [list[si + dir], list[si]];
  S.section = { zone, si: si + dir };
  S.sel = null;
  change();
  renderInspector();
}

function deleteSection(zone, si) {
  const s = S.doc[zone][si];
  if (s.blocks.length && !confirm(`Supprimer la section « ${s.section} » et ses ${s.blocks.length} bloc(s) ?`)) return;
  S.doc[zone].splice(si, 1);
  S.sel = null;
  S.section = firstSection();
  change();
  renderInspector();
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
  renderInspector();
}

function deleteBlock(zone, si, bi) {
  S.doc[zone][si].blocks.splice(bi, 1);
  S.sel = null;
  change();
  renderInspector();
}

function select(zone, si, bi) {
  S.sel = { zone, si, bi };
  S.section = { zone, si };
  renderStructure();
  renderInspector();
  showTab("inspector");
  focusPreview(selectedBlock()?.id);
}

function selectedBlock() {
  if (!S.sel) return null;
  return S.doc[S.sel.zone]?.[S.sel.si]?.blocks[S.sel.bi] || null;
}

// ── Réglages du bloc sélectionné ───────────────────────────────────────
function renderInspector() {
  const box = $("#tab-inspector");
  const b = selectedBlock();
  if (!b) {
    box.replaceChildren(h("p", { class: "hint" }, "Sélectionnez un bloc dans la structure pour le régler."));
    return;
  }
  const spec = S.byName[b.component] || { label: b.component, props: {}, fields: {} };
  const section = S.doc[S.sel.zone][S.sel.si];
  b.props ||= {};

  const idInput = h("input", {
    type: "text", value: b.id,
    onchange: (e) => {
      const v = e.target.value.trim();
      if (v === b.id) return;
      if (!SAFE.test(v)) { status("Id : lettres minuscules, chiffres, - et _ seulement.", "bad"); e.target.value = b.id; return; }
      if (allIds().has(v)) { status(`L'id « ${v} » est déjà pris sur la page.`, "bad"); e.target.value = b.id; return; }
      b.id = v;
      change();
    },
  });

  const props = Object.entries(spec.props || {}).map(([key, text]) => propField(b, key, rule(text), spec));

  box.replaceChildren(
    h("div", { class: "insp-head" }, h("h3", {}, spec.label), h("p", {}, spec.description || b.component)),
    h("div", { class: "row2" },
      h("div", { class: "field" }, h("label", {}, "Id du bloc"), idInput),
      h("div", { class: "field" }, h("label", {}, "Largeur"),
        h("select", { onchange: (e) => { b.span = Number(e.target.value); change(); } },
          ...Array.from({ length: section.columns || 1 }, (_, i) => i + 1)
            .map((n) => h("option", { value: n, selected: n === (b.span || 1) }, `${n} / ${section.columns || 1} col.`))))),
    h("div", { class: "group" }, ...props),
    styleGroup(b),
    advancedGroup(b),
    h("div", { class: "footer-actions" },
      h("button", { class: "ghost", onclick: () => duplicateBlock(S.sel.zone, S.sel.si, S.sel.bi) }, "Dupliquer"),
      h("button", { class: "danger", onclick: () => deleteBlock(S.sel.zone, S.sel.si, S.sel.bi) }, "Supprimer le bloc")),
  );
}

function fieldLabel(key, r) {
  return h("label", {}, h("span", {}, key, r.required ? h("span", { class: "req" }, " *") : ""), h("small", {}, r.kind === "text" ? "" : r.kind));
}

function propField(b, key, r, spec) {
  // Prop remplie par une source de données (data:) : on l'indique, on ne la saisit pas.
  const sources = currentApp()?.sources || [];
  if (r.kind === "list") return listField(b, key, r, spec, sources);
  if (b.data?.[key]) return sourceNote(b, key);

  const value = b.props[key];
  const set = (v) => {
    if (v === "" || v === undefined) delete b.props[key];
    else b.props[key] = v;
    schedule();
  };
  let input;
  if (r.kind === "page") {
    input = h("select", { onchange: (e) => { set(e.target.value); } },
      h("option", { value: "" }, "—"),
      ...currentApp().pages.map((p) => h("option", { value: p, selected: p === value }, p)));
  } else if (key === "action") {
    input = h("select", { onchange: (e) => set(e.target.value) },
      h("option", { value: "" }, "—"),
      ...S.actions.map((a) => h("option", { value: a, selected: a === value }, a)));
  } else if (r.kind === "number") {
    input = h("input", { type: "number", value: value ?? "", oninput: (e) => set(e.target.value === "" ? "" : Number(e.target.value)) });
  } else {
    input = h("input", { type: "text", value: value ?? "", oninput: (e) => set(e.target.value) });
  }
  return h("div", { class: "field" }, fieldLabel(key, r), input);
}

function sourceNote(b, key) {
  const q = b.data[key];
  const extra = [q.where && "filtre", q.count && "comptage", q.pick && "sélection"].filter(Boolean).join(", ");
  return h("div", { class: "field" }, h("div", { class: "label" }, h("span", {}, key), h("small", {}, "données")),
    h("div", { class: "from-source" }, `Rempli par la source « ${q.from} »${extra ? ` (${extra}, voir Avancé)` : ""}.`));
}

function listField(b, key, r, spec, sources) {
  const fields = spec.fields || {};
  const wrap = h("div", { class: "field" });
  const fromSource = b.data?.[key]?.from || "";

  const mode = h("select", {
    title: "D'où viennent les lignes",
    onchange: (e) => {
      const src = e.target.value;
      if (src) {
        b.data ||= {};
        b.data[key] = { from: src };
        delete b.props[key];
      } else {
        if (b.data) delete b.data[key];
        if (b.data && !Object.keys(b.data).length) delete b.data;
        b.props[key] = clone(S.byName[b.component].example?.[key] || []);
      }
      change();
      renderInspector();
    },
  }, h("option", { value: "" }, "Lignes saisies ici"),
     ...sources.map((s) => h("option", { value: s, selected: s === fromSource }, `Source : ${s}`)));

  wrap.append(h("div", { class: "label" }, h("span", {}, key, r.required ? h("span", { class: "req" }, " *") : ""), h("small", {}, "liste")));
  if (sources.length) wrap.append(h("div", { style: { marginBottom: "6px" } }, mode));
  if (fromSource) { wrap.append(sourceNote(b, key)); return wrap; }

  const rows = (b.props[key] ||= []);
  const box = h("div", { class: "rows" });
  const draw = () => {
    box.replaceChildren(...rows.map((row, i) => rowCard(rows, row, i, fields, draw)),
      h("button", {
        class: "add-section",
        onclick: () => { rows.push(Object.fromEntries(Object.entries(fields).filter(([, t]) => rule(t).required).map(([k]) => [k, ""]))); draw(); schedule(); },
      }, "+ Ligne"));
  };
  draw();
  wrap.append(box);
  return wrap;
}

function rowCard(rows, row, i, fields, redraw) {
  // Champs du contrat, puis ceux déjà présents dans la ligne (ex. des clés libres).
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
  return h("div", { class: "rowcard" },
    h("div", { class: "rowcard-head" }, h("span", {}, `Ligne ${i + 1}`),
      h("span", {},
        h("button", { class: "icon", title: "Monter", disabled: i === 0, onclick: () => { [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]]; redraw(); schedule(); } }, "↑"),
        h("button", { class: "icon", title: "Descendre", disabled: i === rows.length - 1, onclick: () => { [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]]; redraw(); schedule(); } }, "↓"),
        h("button", { class: "icon", title: "Supprimer la ligne", onclick: () => { rows.splice(i, 1); redraw(); schedule(); } }, "✕"))),
    mini);
}

// Style propre au bloc : mêmes jetons que le thème (sans la police).
function styleGroup(b) {
  const style = b.style || {};
  const set = (k, v) => {
    b.style ||= {};
    if (v === "" || v === undefined) delete b.style[k]; else b.style[k] = v;
    if (!Object.keys(b.style).length) delete b.style;
    schedule();
  };
  return h("details", { class: "group", open: !!b.style },
    h("summary", {}, "Style du bloc"),
    h("p", { class: "hint" }, "Vide = style de l'appli."),
    ...["brand", "accent", "surface", "text", "border"].map((k) => colorField(k, style[k], (v) => set(k, v))),
    h("div", { class: "row2" },
      selectField("Arrondi", S.themeLists.radius, style.radius, (v) => set("radius", v)),
      selectField("Densité", S.themeLists.density, style.density, (v) => set("density", v))));
}

function colorField(key, value, set) {
  const code = h("code", {}, value || "par défaut");
  const pick = h("input", {
    type: "color", value: value || "#888888",
    oninput: (e) => { code.textContent = e.target.value; set(e.target.value); },
  });
  return h("div", { class: "field" }, h("label", {}, COLOR_LABEL[key] || key),
    h("div", { class: "color" }, pick, code,
      h("button", { class: "icon", title: "Revenir au défaut", onclick: () => { code.textContent = "par défaut"; set(""); } }, "↺")));
}

function selectField(label, options, value, set) {
  return h("div", { class: "field" }, h("label", {}, label),
    h("select", { onchange: (e) => set(e.target.value) }, h("option", { value: "" }, "par défaut"),
      ...options.map((o) => h("option", { value: o, selected: o === value }, o))));
}

// Avancé : le bloc en YAML, pour ce que les formulaires ne couvrent pas
// (filtres de données where/count/pick, clés rares…).
function advancedGroup(b) {
  const area = h("textarea", { spellcheck: "false" });
  const err = h("p", { class: "error", hidden: true });
  const details = h("details", { class: "group" },
    h("summary", {}, "Avancé (YAML)"),
    h("div", { class: "field" }, area),
    err,
    h("button", {
      class: "primary",
      onclick: async () => {
        try {
          const { value } = await api("/yaml/parse", { method: "POST", body: { text: area.value } });
          const allowed = ["props", "data", "style"];
          const extra = Object.keys(value).filter((k) => !allowed.includes(k));
          if (extra.length) throw new Error(`Clés possibles ici : ${allowed.join(", ")} (pas ${extra.join(", ")}).`);
          for (const k of allowed) { if (value[k]) b[k] = value[k]; else delete b[k]; }
          b.props ||= {};
          err.hidden = true;
          change();
          renderInspector();
        } catch (e) { err.textContent = e.message; err.hidden = false; }
      },
    }, "Appliquer"));
  details.addEventListener("toggle", async () => {
    if (!details.open) return;
    const { text } = await api("/yaml/dump", { method: "POST", body: { props: b.props, ...(b.data && { data: b.data }), ...(b.style && { style: b.style }) } });
    area.value = text;
  });
  return details;
}

// ── Style de l'appli (tenant.yaml) ─────────────────────────────────────
async function renderTheme() {
  const box = $("#tab-theme");
  const { theme } = await api(`/apps/${S.app}/theme`);
  let t = { ...theme };
  let timer;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { await api(`/apps/${S.app}/theme`, { method: "PUT", body: t }); status("Style de l'appli enregistré.", "ok"); reloadPreview(true); }
      catch (e) { status(e.message, "bad"); }
    }, 400);
  };
  const set = (k, v) => { if (v === "" || v === undefined) delete t[k]; else t[k] = v; save(); };
  box.replaceChildren(
    h("p", { class: "hint" }, `Style de « ${currentApp().name} » pour toutes ses pages (tenant.yaml). Vide = style de base du moteur.`),
    ...THEME_COLORS.map((k) => colorField(k, t[k], (v) => set(k, v))),
    selectField("Police", S.themeLists.fonts, t.font, (v) => set("font", v)),
    h("div", { class: "row2" },
      selectField("Arrondi", S.themeLists.radius, t.radius, (v) => set("radius", v)),
      selectField("Densité", S.themeLists.density, t.density, (v) => set("density", v))),
    h("p", { class: "hint" }, "Le studio réécrit tenant.yaml : ses commentaires sont perdus, les sources de données sont gardées."));
}

// ── Enregistrement et aperçu ───────────────────────────────────────────
function change() { renderStructure(); schedule(); }

function schedule() {
  clearTimeout(S.timer);
  status("Modifications en cours…");
  S.timer = setTimeout(save, 500);
}

async function save() {
  if (S.saving) { S.again = true; return; }
  S.saving = true;
  try {
    await api(`/apps/${S.app}/pages/${S.page}`, { method: "PUT", body: S.doc });
    const hadError = S.lastError;
    S.lastError = null;
    if (hadError) renderStructure();
    status("Enregistré ✓", "ok");
    reloadPreview(true);
  } catch (e) {
    S.lastError = e.message;
    renderStructure();
    status("Non enregistré : " + e.message, "bad");
  } finally {
    S.saving = false;
    if (S.again) { S.again = false; save(); }
  }
}

function reloadPreview(keepScroll) {
  const frame = $("#frame");
  let y = 0;
  try { y = keepScroll ? frame.contentWindow.scrollY : 0; } catch { /* page pas encore chargée */ }
  frame.onload = () => {
    try { frame.contentWindow.scrollTo(0, y); } catch {}
    const b = selectedBlock();
    if (b) focusPreview(b.id, false);
  };
  frame.src = `/${S.app}/${S.page}?studio=${Date.now()}`;
}

// Montre le bloc sélectionné dans l'aperçu (même origine : accès direct au DOM).
function focusPreview(id, scroll = true) {
  try {
    const doc = $("#frame").contentDocument;
    doc.querySelectorAll("[data-studio-focus]").forEach((el) => { el.removeAttribute("data-studio-focus"); el.style.outline = ""; });
    const el = id && doc.getElementById("bloc-" + id);
    if (!el) return;
    el.setAttribute("data-studio-focus", "");
    el.style.outline = "2px solid #2f5bea";
    el.style.outlineOffset = "3px";
    if (scroll) el.scrollIntoView({ behavior: "smooth", block: "center" });
  } catch { /* aperçu pas prêt */ }
}

// ── Barre du haut, onglets, création ───────────────────────────────────
function showTab(name) {
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  for (const t of ["palette", "inspector", "theme"]) $("#tab-" + t).hidden = t !== name;
}

function bindChrome() {
  document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
  $("#palette-search").addEventListener("input", renderPalette);
  $("#app-select").addEventListener("change", (e) => openApp(e.target.value));
  $("#page-select").addEventListener("change", (e) => openPage(e.target.value));
  $("#warn-close").addEventListener("click", () => { $("#warn").hidden = true; try { localStorage.setItem("loom-studio-warn", "1"); } catch {} });
  document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-view]").forEach((x) => x.classList.toggle("on", x === b));
    $("#frame-wrap").classList.toggle("mobile", b.dataset.view === "mobile");
  }));

  $("#new-app").addEventListener("click", () => ask("Nouvelle appli client", [
    { name: "name", label: "Nom affiché", placeholder: "Cabinet Martin" },
    { name: "id", label: "Identifiant (adresse /id/)", placeholder: "martin", slug: "name" },
    { name: "brand", label: "Couleur principale", type: "color", value: "#0f5c45" },
  ], async (v) => {
    await api("/apps", { method: "POST", body: v });
    await loadApps();
    await openApp(v.id);
    status(`Appli « ${v.name} » créée.`, "ok");
  }));

  $("#new-page").addEventListener("click", () => {
    const app = currentApp();
    ask("Nouvelle page", [
      { name: "title", label: "Titre", placeholder: "Tableau de bord" },
      { name: "id", label: "Identifiant (adresse)", placeholder: "tableau-de-bord", slug: "title" },
      { name: "base", label: "Reprendre header et sidebar de", type: "select", options: ["", ...app.pages], value: S.page },
    ], async (v) => {
      await api(`/apps/${S.app}/pages`, { method: "POST", body: v });
      await loadApps();
      await openApp(S.app, v.id);
      status(`Page « ${v.id} » créée.`, "ok");
    });
  });
}

const slugify = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function ask(title, fields, onOk) {
  const dialog = $("#dialog");
  $("#dialog-title").textContent = title;
  $("#dialog-error").hidden = true;
  const inputs = {};
  $("#dialog-fields").replaceChildren(...fields.map((f) => {
    const input = f.type === "select"
      ? h("select", {}, ...f.options.map((o) => h("option", { value: o, selected: o === f.value }, o || "— aucune (page vierge)")))
      : h("input", { type: f.type || "text", placeholder: f.placeholder || "", value: f.value || "", required: f.type !== "color" });
    inputs[f.name] = input;
    return h("div", { class: "field" }, h("label", {}, f.label), input);
  }));
  // L'identifiant se remplit tout seul depuis le nom, tant qu'on ne l'a pas touché.
  for (const f of fields.filter((f) => f.slug)) {
    let touched = false;
    inputs[f.name].addEventListener("input", () => (touched = true));
    inputs[f.slug].addEventListener("input", () => { if (!touched) inputs[f.name].value = slugify(inputs[f.slug].value); });
  }
  const form = $("#dialog-form");
  form.onsubmit = async (e) => {
    if (e.submitter?.value !== "ok") return;
    e.preventDefault();
    const values = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value.trim()]));
    try { await onOk(values); dialog.close(); }
    catch (err) { $("#dialog-error").textContent = err.message; $("#dialog-error").hidden = false; }
  };
  dialog.showModal();
  inputs[fields[0].name].focus();
}

init().catch((e) => status("Studio : " + e.message, "bad"));
