{
const $ = s => document.querySelector(s), API = window.VILLAGE_API, DEMO = !API;
const e = t => String(t ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const lire = (k, d) => { try { return JSON.parse(localStorage.getItem("village-" + k)) ?? d } catch { return d } };
const garder = (k, v) => { try { localStorage.setItem("village-" + k, JSON.stringify(v)) } catch {} };
let D = null, P = {}, code = lire("code", ""), moi = lire("moi", ""), cles = lire("cles", {}), cat = "Toutes", mot = "", vue = "accueil";
let photosOffre = [], photosSoiree = [], photosActu = [];
const membre = id => D.membres.find(m => m.id === id);

// ---------- Échanges avec Google ----------
class Refus extends Error {}
async function google(action, plus = {}) {
  const r = await fetch(API, { method: "POST", body: JSON.stringify({ action, code, ...plus }) });
  const j = await r.json();
  if (!j.ok) throw j.erreur === "code" || j.erreur === "attendre" ? new Refus(j.erreur) : new Error(j.erreur);
  return j.resultat;
}
/** Reporte tout de suite dans l'app ce qui vient d'être enregistré, sans attendre une relecture complète. */
const reporter = {
  presence: ({ date, qui, oui }) => { const r = D.rencontres.find(x => x.date === date); r.reponses = [...r.reponses.filter(x => x.id !== qui), { id: qui, nom: membre(qui).nom, oui }] },
  offre: (o, cle) => { D.offres.unshift({ ...o, n: cle.slice(0, 8) }) },
  retirerOffre: ({ cle }) => { D.offres = D.offres.filter(o => o.n !== cle.slice(0, 8)) },
  actu: (a, cle) => { (D.actus ??= []).unshift({ ...a, date: iso(new Date()), n: cle.slice(0, 8) }) },
  retirerActu: ({ cle }) => { D.actus = D.actus.filter(a => a.n !== cle.slice(0, 8)) },
  photo: ({ pour, album, donnees }, id) => { if (id !== donnees) { images.set(id, Promise.resolve(donnees)); ranger(id, donnees) } if (pour === "soiree") D.photos.unshift({ id, album }) }
};
/** Dans l'aperçu, rien n'est envoyé : tout reste dans la page. */
async function envoyer(action, plus) {
  const r = !DEMO ? await google(action, plus) : action === "photo" ? plus.donnees : crypto.randomUUID();
  reporter[action](plus, r); tour++; if (!DEMO) garder("tout", D);
  return r;
}

// ---------- Images : chargées une par une quand elles arrivent à l'écran ----------
const images = new Map(), files = Array(4).fill(Promise.resolve()); let suivante = 0;
/** Les photos déjà vues restent sur le téléphone : elles ne sont téléchargées qu'une fois. */
const reserve = () => caches.open("village-images"), adresse = id => "image/" + encodeURIComponent(id);
const ranger = (id, donnees) => reserve().then(c => c.put(adresse(id), new Response(donnees))).catch(() => {});
async function chercher(id) {
  const garde = await reserve().then(c => c.match(adresse(id))).catch(() => null);
  if (garde) return garde.text();
  const f = suivante++ % files.length, p = files[f].catch(() => {}).then(() => google("image", { id }));
  files[f] = p; const donnees = await p; ranger(id, donnees); return donnees;
}
/** Efface du téléphone les photos retirées de l'app. */
async function trier() { const c = await reserve(), ids = new Set([...D.photos.map(p => p.id), ...[...D.offres, ...(D.actus || [])].flatMap(x => x.photos || [])].map(id => new URL(adresse(id), location.href).href));
  for (const r of await c.keys()) if (!ids.has(r.url)) await c.delete(r) }
function charger(id) {
  if (/^(img\/|data:)/.test(id)) return Promise.resolve(id);
  if (!images.has(id)) { const p = chercher(id); images.set(id, p); p.catch(() => images.delete(id)) }
  return images.get(id);
}
const guetteur = new IntersectionObserver(l => l.forEach(async x => { if (!x.isIntersecting) return; const i = x.target; guetteur.unobserve(i);
  try { i.src = await charger(i.dataset.src); i.removeAttribute("data-src") } catch { i.alt = "Photo indisponible" } }), { rootMargin: "300px" });
const RIEN = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const photo = (id, alt = "") => /^(img\/|data:)/.test(id) ? `<img src="${e(id)}" alt="${e(alt)}">` : `<img src="${RIEN}" data-src="${e(id)}" alt="${e(alt)}">`;
const portrait = (m, alt = "") => `<img src="${P[m.id] || RIEN}" alt="${e(alt)}" title="${e(m.nom)}">`;
/** Réduit une photo de téléphone avant l'envoi. */
async function reduire(fichier) {
  const url = URL.createObjectURL(fichier), i = new Image();
  try { i.src = url; await i.decode() } finally { URL.revokeObjectURL(url) }
  const k = Math.min(1, 1280 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas");
  c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", .78);
}

// ---------- Dates ----------
const jour = d => { const [a, m, j] = d.split("-").map(Number); return new Date(a, m - 1, j) };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const long = (d, o = { weekday: "long", day: "numeric", month: "long" }) => jour(d).toLocaleDateString("fr-FR", o);
const maj = t => t.charAt(0).toUpperCase() + t.slice(1);
const album = d => d ? `Soirée du ${long(d, { day: "numeric", month: "long", year: "numeric" })}` : "Autres photos";
function deuxiemesMardis(apres, n) { const r = [], d = apres < iso(new Date()) ? new Date() : jour(apres); let a = d.getFullYear(), m = d.getMonth();
  while (r.length < n) { const p = new Date(a, m, 1), x = new Date(a, m, 1 + (9 - p.getDay()) % 7 + 7); if (iso(x) > apres && iso(x) >= iso(new Date())) r.push(iso(x)); m++ } return r }
const prochaines = () => D.rencontres.filter(r => r.date >= iso(new Date())).sort((a, b) => a.date.localeCompare(b.date));
const passees = () => D.rencontres.filter(r => r.date < iso(new Date())).sort((a, b) => b.date.localeCompare(a.date));

// ---------- Nouveautés : ce que cette personne n'a pas encore vu sur cet appareil ----------
const contenu = () => ({ actus: (D.actus || []).map(a => a.n), membres: D.membres.map(m => m.id), agenda: D.rencontres.flatMap(r => r.recap ? [r.date, r.date + " récap"] : [r.date]),
  sondages: (D.sondages || []).map(s => s.lien), offres: D.offres.map(o => o.n), photos: D.photos.map(p => p.id.slice(-40)) });
let vus = null; const frais = new Set();
const pasVus = k => vus?.[k] ? contenu()[k].filter(x => !vus[k].includes(x)) : [];
/** À la première visite, tout est considéré comme déjà vu. Dans l'aperçu, le sondage reste signalé pour montrer l'effet. */
function preparerVus() { const c = contenu(); vus = lire("vus", null) || (DEMO ? { ...c, sondages: [] } : c); for (const k in c) { vus[k] ??= c[k]; pasVus(k).forEach(x => frais.add(x)) } garder("vus", vus) }
function marquerVu(k) { if (!vus?.[k]) return; pasVus(k).forEach(x => frais.add(x)); vus[k] = contenu()[k]; garder("vus", vus) }
const neuf = x => frais.has(x) ? `<span class="neuf">Nouveau</span>` : "";
const phrases = { actus:["nouvelle actualité","nouvelles actualités"], membres:["nouvelle membre","nouvelles membres"], agenda:["nouveauté dans l'agenda","nouveautés dans l'agenda"], sondages:["nouveau sondage","nouveaux sondages"], offres:["nouvelle offre","nouvelles offres"], photos:["nouvelle photo","nouvelles photos"] };
function quoiDeNeuf() { const l = Object.keys(phrases).map(k => [k, pasVus(k).length]).filter(x => x[1]);
  return l.length ? `<section class="quoi"><h2>Quoi de neuf ?</h2><div class="ligne">${l.map(([k, n]) => `<a class="bouton" href="#${k}">${n} ${phrases[k][n > 1 ? 1 : 0]}</a>`).join("")}</div></section>` : "" }

// ---------- Installation et notifications ----------
const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installee = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const possible = () => !DEMO && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
let inviter = null, abonnee = false, cle = null;
addEventListener("beforeinstallprompt", ev => { ev.preventDefault(); inviter = ev; if (D) cloche() });
function blocNotifs() {
  if (abonnee) return `<section class="rdv notifs"><h2>Notifications activées</h2><p>Tu es prévenue dès qu'il y a du nouveau au Village.</p><div class="ligne"><button data-notif="non">Les couper</button></div></section>`;
  const guide = `<ol><li>Ouvre cette page dans Safari et touche <b>Partager</b> (le carré avec une flèche, parfois derrière les trois points).</li><li>Choisis <b>Sur l'écran d'accueil</b>, puis <b>Ajouter</b>.</li><li>Ouvre l'app avec sa nouvelle icône, tape le code, touche la cloche en haut à droite, puis <b>Activer les notifications</b>.</li></ol>`;
  const refuse = possible() && Notification.permission === "denied", pret = DEMO || possible() && !(iphone && !installee);
  return `<section class="rdv notifs"><h2>Sois prévenue des nouveautés</h2><p>Nouvelle membre, offre, actu, sondage ou rencontre : ton téléphone te le dit.</p>
  ${refuse ? `<p>Les notifications sont bloquées. Autorise-les pour Le Village dans les réglages de ton téléphone, puis reviens ici.</p>` : pret ? `<div class="ligne"><button class="or" data-notif="oui">Activer les notifications</button>${inviter ? `<button data-installer>Installer l'app</button>` : ""}</div>` : ""}
  ${DEMO ? `<details class="qui-repond"><summary>Sur iPhone, comment faire ?</summary><div class="recap">${guide}</div></details>` : iphone && !installee ? guide : !pret && !refuse ? `<p>Ce navigateur ne gère pas les notifications. Ouvre l'app avec Chrome ou Safari.</p>` : ""}</section>` }
/** Vérifie si ce téléphone est inscrit, et prépare la clé pour répondre tout de suite à l'appui sur le bouton. */
async function preparerNotifs() { if (!possible() || iphone && !installee) return;
  navigator.clearAppBadge?.().catch(() => {});
  const s = await navigator.serviceWorker.register("sw.js"), [abo, k] = await Promise.all([s.pushManager.getSubscription(), lire("cle", null) || google("clePush")]);
  cle = k; garder("cle", k); abonnee = !!abo && Notification.permission === "granted" && lire("notif", false); cloche();
  if (abonnee) google("reinscrire", { abo: abo.endpoint }).catch(() => {}) }
async function activerNotifs(oui) {
  if (oui && await Notification.requestPermission() !== "granted") { cloche(); return dire("Les notifications ne sont pas autorisées.") }
  await navigator.serviceWorker.register("sw.js"); // échoue tout de suite s'il y a un problème, au lieu d'attendre sans fin
  const s = await navigator.serviceWorker.ready, abo = await s.pushManager.getSubscription();
  if (oui) { cle ??= await google("clePush"); const a = abo || await s.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle }); await google("abonner", { abo: a.endpoint }) }
  else if (abo) { await google("desabonner", { abo: abo.endpoint }); await abo.unsubscribe() }
  abonnee = oui; garder("notif", oui); cloche(); dire(oui ? "C'est fait. Une première notification arrive." : "Les notifications sont coupées.") }
if (possible()) navigator.serviceWorker.addEventListener("message", async ev => { if (!Object.hasOwn(vues, ev.data?.page) || !D) return; location.hash = ev.data.page; rafraichir() });

/** La cloche en haut à droite : son compteur, et le contenu de sa fenêtre si elle est ouverte. */
function cloche() { const n = Object.keys(phrases).reduce((t, k) => t + pasVus(k).length, 0);
  $("#cloche span").textContent = n ? (n > 9 ? "9+" : n) : ""; $("#cloche").setAttribute("aria-label", n ? `Notifications, ${n} à découvrir` : "Notifications");
  if ($("#dlgNotifs").open) remplirNotifs() }
const remplirNotifs = () => $("#notifs").innerHTML = (quoiDeNeuf() || `<section class="quoi"><h2>Quoi de neuf ?</h2><p>Tu as tout vu, tu es à jour.</p></section>`) + blocNotifs();

// ---------- Morceaux de page ----------
const icones = { accueil:"M3 12 12 4l9 8M6 10v10h12V10", membres:"M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.200.8 3.500 2.700 3.500 5.500", agenda:"M4 6h16v14H4zM4 10.500h16M8 3v4M16 3v4", offres:"M3 12V4h8l10 10-8 8zM7.500 8.500h.01", sondages:"M5 20v-7M12 20V4M19 20v-11", photos:"M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" };
const noms = { accueil:"Accueil", membres:"Membres", agenda:"Agenda", sondages:"Sondages", offres:"Offres", photos:"Photos" };
const choix = () => `<option value="">Choisir mon nom</option>` + [...D.membres].sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map(m => `<option value="${e(m.id)}"${m.id === moi ? " selected" : ""}>${e(m.nom)}</option>`).join("");
/** Portrait sur lequel on appuie pour ouvrir la fiche. */
const visage = m => `<button class="visage" data-fiche="${e(m.id)}" aria-label="Voir la fiche de ${e(m.nom)}">${portrait(m)}</button>`;
const nb = (n, s) => n + " " + s + (n > 1 ? "s" : "");
const visages = l => `<div class="visages">${l.map(r => membre(r.id) ? visage(membre(r.id)) : `<span class="lettre" role="img" aria-label="${e(r.nom)}" title="${e(r.nom)}">${e(r.nom.charAt(0).toUpperCase())}</span>`).join("")}</div>`;
const datebloc = d => `<div class="jour">${jour(d).getDate()}<small>${long(d, { month: "long" })}</small></div>`;

/** Combien de membres ont répondu, avec une barre. */
function atteinte(ids, autres = 0) { const n = new Set(ids).size, t = D.membres.length;
  return `<div class="atteinte"><p><strong>${n}/${t}</strong> membres ont répondu${autres ? `, et ${autres > 1 ? autres + " autres personnes" : "1 autre personne"}` : ""}</p><div class="barre"><i style="width:${t ? n / t * 100 : 0}%"></i></div></div>` }
const manquantes = ids => D.membres.filter(m => !ids.includes(m.id)).map(m => ({ id: m.id }));
const groupe = (titre, l) => l.length ? `<div><p class="doux">${titre} (${l.length})</p>${visages(l)}</div>` : "";
/** Seule la première question à choix du formulaire est montrée. */
function sondage(s) { const total = s.reponses.length + s.autres, r = moi && s.reponses.includes(moi);
  return `<article class="rdv"><h2>${e(s.titre)}</h2>${neuf(s.lien)}${atteinte(s.reponses, s.autres)}
  ${s.ouvert && /^https:/.test(s.lien) ? `<div class="ligne"><a class="bouton ${r ? "" : "or"}" href="${e(/^https:/.test(s.page) ? s.page : s.lien)}" target="_blank" rel="noopener">${r ? "Ouvrir le sondage" : "Répondre au sondage"}</a></div>` : `<p class="doux">Ce sondage est terminé.</p>`}
  ${s.questions.slice(0, 1).map(q => { const l = [...q.choix].sort((a, b) => b.nb - a.nb), haut = l[0]?.nb;
    return `<section class="question"><h3>${e(q.titre)}</h3>${q.plusieurs ? `<p class="doux">Plusieurs choix possibles</p>` : ""}<ul>${l.map(c => `<li class="${c.nb && c.nb === haut ? "tete1" : ""}"><p><span>${e(c.texte)}${c.ajout ? ` <em>(idée ajoutée)</em>` : ""}</span><b>${c.nb}</b></p><div class="barre"><i style="width:${total ? c.nb / total * 100 : 0}%"></i></div></li>`).join("")}</ul></section>` }).join("")}
  <details class="qui-repond"><summary>Qui a répondu, qui manque</summary><div class="recap">${groupe("Ont répondu", s.reponses.map(id => ({ id })))}${groupe("Pas encore répondu", manquantes(s.reponses))}</div></details></article>` }
function rdv() {
  const p = prochaines()[0];
  if (!p) return `<div class="rdv"><h2>La date arrive bientôt</h2><p>Prochain 2e mardi du mois : ${long(deuxiemesMardis("", 1)[0])}.</p></div>`;
  const oui = p.reponses.filter(r => r.oui), non = p.reponses.filter(r => !r.oui), r = p.reponses.find(x => x.id && x.id === moi);
  return `<div class="rdv"><div class="date">${datebloc(p.date)}<div><h2>${e(p.titre)}</h2><p>${e(p.avec)}</p></div></div>
  <p>${maj(long(p.date))}${p.horaires ? ", " + e(p.horaires) : ""}<br><span class="doux">${p.lieu ? carteLieu(p.lieu) : "Lieu communiqué bientôt"}</span></p>
  ${p.form ? `<div class="champ"><label for="moi">Tu viens ? Dis-nous qui tu es</label><select id="moi">${choix()}</select></div>
  <div class="ligne"><button data-rep="oui" data-date="${p.date}" aria-pressed="${!!r && r.oui}">Je viens</button><button data-rep="non" data-date="${p.date}" aria-pressed="${!!r && !r.oui}">Pas cette fois</button></div>
  ${atteinte(p.reponses.map(x => x.id).filter(Boolean), p.reponses.filter(x => !x.id).length)}
  <div class="ligne bilan"><p><b>${oui.length}</b> ${oui.length > 1 ? "viennent" : "vient"}</p><p><b>${non.length}</b> ${non.length > 1 ? "ne viennent pas" : "ne vient pas"}</p></div>
  ${groupe("Elles viennent", oui)}
  <details class="qui-repond"><summary>Voir qui manque</summary><div class="recap">${groupe("Ne viennent pas", non)}${groupe("Pas encore répondu", manquantes(p.reponses.map(x => x.id)))}</div></details>` : ""}</div>`;
}
function passe(p, ouvert) { const ph = D.photos.find(x => x.album === p.date), oui = p.reponses.filter(r => r.oui && membre(r.id)); // seulement les membres
  return `<details${ouvert ? " open" : ""}><summary>${datebloc(p.date)}<div><h3>${e(p.titre)}</h3><p class="doux">${e(p.lieu)}</p></div></summary>
  <div class="recap">${ph ? photo(ph.id, album(p.date)) : ""}${p.lieu ? `<p>Lieu : ${carteLieu(p.lieu)}</p>` : ""}<p>${liens(p.recap || "Le récap arrive bientôt.")}</p>${p.points.length ? `<ul>${p.points.map(x => `<li>${liens(x)}</li>`).join("")}</ul>` : ""}${oui.length ? `<p class="doux">Elles avaient répondu présentes :</p>${visages(oui)}` : ""}</div></details>` }
const bande = l => l.length ? `<div class="bande${l.length > 1 ? " plusieurs" : ""}">${l.map((p, i) => `<button data-grande="${e(p)}" aria-label="Agrandir la photo ${i + 1}">${photo(p)}</button>`).join("")}</div>` : "";
function carte(o) { const m = membre(o.qui);
  return `<article class="offre">${bande(o.photos || [])}${neuf(o.n)}<h3>${e(o.titre)}</h3><p>${liens(o.texte)}</p>${o.fin ? `<p>Jusqu'au ${long(o.fin, { day: "numeric", month: "long" })}</p>` : ""}
  ${m ? `<button class="qui2" data-fiche="${e(m.id)}">${portrait(m)}${e(m.nom)}</button><div class="ligne"><button data-fiche="${e(m.id)}">La contacter</button>${cles[o.n] ? `<button data-retirer="${e(o.n)}" data-action="retirerOffre">Retirer mon offre</button>` : ""}</div>` : `<p>${e(o.nom || "Ceci est un exemple.")}</p>`}</article>` }
function actualite(a) { const m = membre(a.qui), b = membre(a.avec), qui = m ? m.nom : a.nom;
  return `<article class="actu">${bande(a.photos || [])}${neuf(a.n)}${b ? `<p class="surtitre">Rencontre en duo</p>` : ""}<h3>${e(a.titre)}</h3><p class="recit">${liens(a.texte)}</p>
  <div class="auteures">${m || b ? visages([m, b].filter(Boolean)) : ""}<p>${b ? `${e(qui)} et ${e(b.nom)}` : e(qui || "Ceci est un exemple.")}${a.date ? `<br><span class="doux">${long(a.date, { day: "numeric", month: "long", year: "numeric" })}</span>` : ""}</p></div>
  ${cles[a.n] ? `<div class="ligne"><button data-retirer="${e(a.n)}" data-action="retirerActu">Retirer ma publication</button></div>` : ""}</article>` }
const actualites = n => (D.actus || []).slice(0, n).map(actualite).join("") || (DEMO ? actualite({ titre: "Le titre de ton actualité", texte: "Raconte ta rencontre en duo : comment vous vous êtes trouvées, ce que vous avez partagé, ce que vous allez faire ensemble." }) : "<p>Aucune actualité pour l'instant. Raconte ta dernière rencontre !</p>");
const listeMembres = () => { const q = mot.toLowerCase(), l = D.membres.filter(m => (cat === "Toutes" || (cat === "Nouvelles" ? m.nouvelle : m.cat === cat)) && (m.nom + m.activite + m.bio + m.cat).toLowerCase().includes(q));
  return l.length ? l.map(m => `<button class="membre" data-fiche="${e(m.id)}"><span class="ph">${portrait(m)}${m.nouvelle ? `<span class="neuve">Nouvelle</span>` : ""}</span><h3>${e(m.nom)}</h3><p>${e(m.activite)}</p></button>`).join("") : `<p>Personne ne correspond. Essaie un autre mot.</p>` };

const vues = {
  accueil: () => { const p = passees()[0];
    return `<div class="souvenir">${D.photos.length ? photo(D.photos[0].id, "Le groupe lors d'une soirée") : ""}<h1>Entreprendre seule ? Plus jamais.</h1><p>Le réseau des femmes entrepreneures d'Ardèche</p></div>${quoiDeNeuf()}
    <section><div class="tete"><h2>Prochaine rencontre</h2></div>${rdv()}</section>
    <section><div class="tete"><h2>Les actus du Village</h2><p class="doux">Rencontres en duo, projets communs : ce qui naît entre nous.</p></div><div class="actus">${actualites(2)}</div><div class="ligne" style="margin-top:18px"><button class="or" data-raconter>Publier une actu</button><a class="bouton" href="#actus">Toutes les actus</a></div></section>
    <section><div class="tete"><h2>Les membres du Village</h2></div><div class="fresque">${D.membres.map(visage).join("")}<a class="toutes" href="#membres">Voir tout</a></div><div class="ligne" style="margin-top:18px"><a class="bouton or" href="#membres">Voir les membres</a><a class="bouton" href="#offres">Voir les offres</a></div></section>
    ${p ? `<section><div class="tete"><h2>Tu as raté la dernière soirée ?</h2></div>${passe(p)}</section>` : ""}` },
  actus: () => `<div class="tete"><h1>Les actus du Village</h1><p class="doux">Rencontres en duo, projets communs : ce qui naît entre nous.</p></div><button class="or" data-raconter>Publier une actu</button><div class="actus" style="margin-top:22px">${actualites()}</div>`,
  membres: () => `<div class="tete"><h1>Les membres</h1></div><label for="cherche">Chercher un nom, un métier</label><input id="cherche" type="search" value="${e(mot)}">
    <div class="filtres">${["Toutes", "Nouvelles", ...new Set(D.membres.map(m => m.cat).filter(Boolean))].map(c => `<button data-cat="${e(c)}" aria-pressed="${c === cat}">${e(c)}</button>`).join("")}</div><div class="membres" id="liste">${listeMembres()}</div>`,
  agenda: () => { const p = prochaines(), prevues = p.slice(1).map(r => `${long(r.date)} (${e(r.titre)})`), suite = prevues.length ? prevues : deuxiemesMardis(p[0]?.date || "", 2).map(d => long(d));
    return `<div class="tete"><h1>L'agenda</h1><p class="doux">Chaque 2e mardi du mois, de 18h à 20h30</p></div>${rdv()}<p class="note">Ensuite : ${suite.join(", puis ")}</p>
    <section><div class="tete"><h2>Les récaps des soirées</h2><p class="doux">Pour celles qui n'ont pas pu venir</p></div>${passees().map((x, i) => passe(x, !i)).join("")}</section>` },
  sondages: () => `<div class="tete"><h1>Les sondages</h1><p class="doux">Ton avis compte pour préparer la suite.</p></div><h2 class="intertitre">Qui vient à la prochaine rencontre ?</h2>${rdv()}
    <section><h2 class="intertitre">Vos avis</h2><div class="sondages">${(D.sondages || []).map(sondage).join("") || "<p>Aucun sondage en ce moment.</p>"}</div></section>`,
  offres: () => `<div class="tete"><h1>Les offres du moment</h1><p class="doux">Une promo, une nouveauté, une place qui se libère : fais-le savoir au Village.</p></div><button class="or" id="nouvelle">Proposer mon offre</button>
    <div class="offres">${D.offres.map(carte).join("") || (DEMO ? carte({ titre: "Le titre de ton offre", texte: "Deux ou trois phrases pour expliquer ce que tu proposes, à qui, et comment en profiter." }) : "<p>Aucune offre pour l'instant. Lance-toi !</p>")}</div>`,
  photos: () => `<div class="tete"><h1>Nos photos</h1></div><button class="or" id="ajout">Ajouter des photos</button>
    ${[...new Set(D.photos.map(p => p.album))].sort().reverse().map(a => `<section><h2>${album(a)}</h2><div class="photos">${D.photos.filter(p => p.album === a).map(p => `<button data-grande="${e(p.id)}" aria-label="Agrandir la photo">${photo(p.id)}</button>`).join("")}</div></section>`).join("") || `<p class="note">L'album est vide pour l'instant.</p>`}`
};
function afficher() { marquerVu(vue); $("#vue").innerHTML = vues[vue]();
  document.querySelectorAll("#vue img[data-src]").forEach(i => guetteur.observe(i));
  $("#onglets").innerHTML = Object.keys(noms).map(k => { const n = pasVus(k === "accueil" ? "actus" : k).length; return `<a href="#${k}"${k === vue || k === "accueil" && vue === "actus" ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icones[k]}"/></svg>${noms[k]}${n ? `<span class="pastille" aria-label="${n} à découvrir">${n > 9 ? "9+" : n}</span>` : ""}</a>` }).join(""); cloche() }
function aller() { if (!D) return; const h = location.hash.slice(1); vue = Object.hasOwn(vues, h) ? h : "accueil"; afficher(); scrollTo(0, 0) }
const carteLieu = l => `<a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(l)}" target="_blank" rel="noopener">${e(l)}</a>`;
/** Rend cliquables les mails, numéros et adresses de site écrits dans un texte. */
const liens = t => e(t).replace(/([\w.+-]+@[\w-]+\.[\w.-]*\w)|((?:https?:\/\/|www\.)[^\s<]*[\w\/])|(\b0[1-9](?:[ .]?\d{2}){4}\b)/g, (x, mail, site, tel) =>
  mail ? `<a href="mailto:${mail}">${mail}</a>` : site ? `<a href="${site.startsWith("http") ? site : "https://" + site}" target="_blank" rel="noopener">${site}</a>` : `<a href="tel:${tel.replace(/\D/g, "")}">${tel}</a>`);
function fiche(m) { const site = /^[\w.\-\/]+$/.test(m.site) ? m.site : "", ig = /^[\w.]+$/.test(m.insta) ? m.insta : "", tel = m.tel.replace(/[^\d+]/g, ""), mail = /^[^\s@"<>]+@[^\s@"<>]+$/.test(m.mail) ? m.mail : "";
  const l = [tel && ["Appeler", "tel:" + tel, m.tel], /^(0|\+33)[67]/.test(tel) && ["Envoyer un SMS", "sms:" + tel, m.tel], mail && ["Écrire un mail", "mailto:" + mail, mail], site && ["Voir le site", "https://" + site, site], ig && ["Instagram", `https://www.instagram.com/${ig}/`, "@" + ig], ...(m.reseaux || []).filter(r => /^https:\/\//.test(r.url)).map(r => [r.nom, r.url, r.texte === r.nom || r.texte === r.url ? "Ouvrir" : r.texte])].filter(Boolean);
  $("#fiche").innerHTML = `${portrait(m)}<h2>${e(m.nom)}</h2><p class="doux">${e(m.activite)}</p><p>${liens(m.bio)}</p><ul class="contacts">${l.map(([a, h, t]) => `<li><a href="${e(h)}"${h.startsWith("https") ? ' target="_blank" rel="noopener"' : ""}><b>${a}</b><span>${e(t)}</span></a></li>`).join("")}</ul><button class="or" data-fermer>Fermer</button>`;
  $("#fiche").showModal() }
let minuteur; function dire(t) { const m = $("#message"); (document.querySelector("dialog[open] form, dialog[open]") || document.body).append(m); m.textContent = t; clearTimeout(minuteur); minuteur = setTimeout(() => m.textContent = "", 5000) }
const vignettes = (l, ou) => $(ou).innerHTML = l.map((p, i) => `<button type="button" data-enlever="${i}" data-ou="${ou}" aria-label="Enlever la photo ${i + 1}"><img src="${p}" alt=""><span aria-hidden="true">×</span></button>`).join("");
const RATE = "Ça n'a pas marché. Vérifie ta connexion et réessaie.";
/** Bloque le bouton pendant l'envoi, puis montre le résultat. */
async function pendant(b, faire) { const t = b.textContent; b.disabled = true; b.textContent = "Envoi en cours";
  try { await faire(); return true } catch (err) { if (err.message === "code") { $("dialog[open]")?.close(); oublierTout(); entree("Le code a changé. Demande le nouveau à Sophia.") } else dire(err.message === "attendre" ? "Réessaie dans 10 minutes." : RATE); return false } finally { b.disabled = false; b.textContent = t } }

// ---------- Entrée avec le code ----------
function entree(erreur = "") { D = null; document.body.classList.add("ferme");
  $("#vue").innerHTML = `<form class="acces" id="fCode"><h1>Bienvenue au Village</h1><p>Cette application est réservée aux membres.</p><label for="code">Code d'accès</label><input id="code" autocomplete="off" autocapitalize="none" spellcheck="false" required><p role="alert">${e(erreur)}</p><button class="or">Entrer</button>${DEMO ? `<p class="note">Aperçu : tape le mot que tu veux pour entrer.</p>` : ""}</form>` }
async function ouvrir() {
  if (!code) return entree();
  // Le contenu de la dernière visite s'affiche tout de suite, puis se met à jour.
  const garde = !DEMO && code === lire("code", "") && lire("tout", null);
  if (garde) { D = garde; P = lire("portraits", {}); entrer(); preparerNotifs().catch(() => {}); await rafraichir(true); return lirePortraits().catch(() => {}) }
  if (!$("#fCode")) $("#vue").innerHTML = `<p class="note" style="text-align:center">Ouverture du Village</p>`;
  try {
    if (DEMO) { D = structuredClone(window.DONNEES); D.membres.forEach(m => P[m.id] = `img/${m.id}.jpg`) }
    else { P = lire("portraits", {}); D = await google("tout"); garder("tout", D) }
    garder("code", code); entrer();
    preparerNotifs().catch(() => {});
    if (!DEMO) await lirePortraits();
  } catch (err) {
    if (D) return;
    if (err instanceof Refus) { oublierTout(); entree(err.message === "attendre" ? "Trop d'essais. Réessaie dans 10 minutes." : "Ce code ne fonctionne pas.") }
    else entree(RATE);
  }
}
function entrer() { document.body.classList.remove("ferme"); if (!membre(moi)) moi = ""; preparerVus(); aller() }
/** Quand le code n'est plus bon, rien du Village ne reste sur le téléphone. */
function oublierTout() { code = ""; D = null; P = {}; images.clear(); ["code", "tout", "portraits", "portraitsLe"].forEach(k => { try { localStorage.removeItem("village-" + k) } catch {} }); self.caches?.delete("village-images").catch(() => {}) }
/** Redessine la page sans la faire bouger, et sans couper une saisie en cours. */
function redessiner() { const a = document.activeElement;
  if (vue === "membres" && $("#liste")) { $("#liste").innerHTML = listeMembres(); return cloche() }
  if ($("#vue").contains(a) && a.matches("input,select")) return cloche();
  const y = scrollY; afficher(); scrollTo(0, y) }
let tour = 0;
/** Relit tout chez Google en arrière-plan. Une réponse dépassée par un envoi plus récent est ignorée. */
async function rafraichir(prevenirSiRate) { if (DEMO) return; const t = ++tour; document.body.classList.add("maj");
  try { const n = await google("tout"); if (t !== tour || !D) return;
    const change = JSON.stringify(n) !== JSON.stringify(D); D = n; garder("tout", D); preparerVus(); if (change) redessiner(); else cloche(); trier().catch(() => {}) }
  catch (err) { if (err.message === "code") { $("dialog[open]")?.close(); oublierTout(); entree("Le code a changé. Demande le nouveau à Sophia.") } else if (prevenirSiRate && D) dire("Pas de connexion : voici les dernières infos enregistrées.") }
  finally { if (t === tour) document.body.classList.remove("maj") } }
/** Les portraits changent rarement : relus une fois par jour, ou quand une membre arrive. */
async function lirePortraits() { if (!D) return; const qui = D.membres.map(m => m.id).join(), le = lire("portraitsLe", {});
  if (Object.keys(P).length && le.qui === qui && Date.now() - le.t < 864e5) return;
  const p = await google("portraits"); if (!D) return; P = p; garder("portraits", P); garder("portraitsLe", { qui, t: Date.now() }); redessiner() }
/** Montre le résultat d'un envoi aussitôt, puis vérifie chez Google sans faire attendre. */
const montrer = () => { redessiner(); rafraichir() };

// ---------- Actions ----------
document.addEventListener("click", async ev => { const t = ev.target.closest("button");
  if (ev.target.tagName === "DIALOG") return ev.target.close();
  if (!t) return;
  const d = t.dataset;
  if (d.fiche) fiche(membre(d.fiche));
  else if ("fermer" in d) t.closest("dialog").close();
  else if (d.cat) { cat = d.cat; const x = $(".filtres").scrollLeft; afficher(); $(".filtres").scrollLeft = x }
  else if (d.rep) { if (!moi) { dire("Choisis d'abord ton nom."); return $("#moi").focus() }
    const y = scrollY; if (await pendant(t, async () => { await envoyer("presence", { date: d.date, qui: moi, oui: d.rep === "oui" }) })) { montrer(); scrollTo(0, y); dire(d.rep === "oui" ? "C'est noté, à bientôt !" : "C'est noté. Tu auras le récap ici.") } }
  else if (d.retirer) { if (d.sur) await pendant(t, async () => { await envoyer(d.action, { cle: cles[d.retirer] }); delete cles[d.retirer]; garder("cles", cles); montrer() }); else { d.sur = 1; t.textContent = "Confirmer le retrait" } }
  else if (d.grande) { $("#grande").innerHTML = photo(d.grande, "Photo agrandie") + `<button class="or" data-fermer>Fermer</button>`; $("#grande").showModal(); const i = $("#grande img"); if (i.dataset.src) guetteur.observe(i) }
  else if (d.enlever) { const l = { "#oApercu": photosOffre, "#aApercu": photosActu, "#pApercu": photosSoiree }[d.ou]; l.splice(+d.enlever, 1); vignettes(l, d.ou) }
  else if (t.id === "nouvelle") { $("#oQui").innerHTML = choix(); $("#oFin").min = iso(new Date()); $("#dlgOffre").showModal() }
  else if (d.notif) { if (DEMO) return dire("Dans l'aperçu, rien n'est envoyé. Le bouton marchera dans la vraie app."); const y = scrollY; await pendant(t, () => activerNotifs(d.notif === "oui")); scrollTo(0, y) }
  else if ("installer" in d) { await inviter?.prompt(); inviter = null; cloche() }
  else if (t.id === "cloche") { $("#dlgNotifs").showModal(); remplirNotifs() }
  else if ("raconter" in d) { $("#aQui").innerHTML = choix(); $("#aAvec").innerHTML = choix().replace("Choisir mon nom", "Personne en particulier").replace(" selected", ""); $("#dlgActu").showModal() }
  else if (t.id === "ajout") { $("#pQui").innerHTML = choix(); $("#pAlbum").innerHTML = [...passees(), ...prochaines()].map(r => `<option value="${r.date}">${album(r.date)}</option>`).join("") + `<option value="">Autre</option>`; $("#dlgPhotos").showModal() }
});
document.addEventListener("input", ev => { if (ev.target.id === "cherche") { mot = ev.target.value; $("#liste").innerHTML = listeMembres() } });
async function choisir(champ, liste, ou, max) { const f = [...champ.files]; champ.value = "";
  for (const x of f) { if (liste.length >= max) { dire(`${max} photos maximum.`); break } try { liste.push(await reduire(x)) } catch { dire("Une photo n'a pas pu être lue.") } } vignettes(liste, ou) }
document.addEventListener("change", ev => { const t = ev.target;
  if (t.id === "moi") { moi = t.value; garder("moi", moi); const y = scrollY; afficher(); scrollTo(0, y); $("#moi").focus({ preventScroll: true }) }
  if (t.id === "oPhotos") choisir(t, photosOffre, "#oApercu", 5);
  if (t.id === "aPhotos") choisir(t, photosActu, "#aApercu", 5);
  if (t.id === "pFichiers") choisir(t, photosSoiree, "#pApercu", 20) });
document.addEventListener("submit", async ev => { ev.preventDefault(); const f = ev.target, b = f.querySelector(".or");
  if (f.id === "fCode") { code = $("#code").value.trim(); b.disabled = true; await ouvrir() }
  if (f.id === "fOffre") { moi = $("#oQui").value; garder("moi", moi);
    if (await pendant(b, async () => { const photos = await Promise.all(photosOffre.map(p => envoyer("photo", { pour: "offre", qui: moi, donnees: p })));
      const cle = await envoyer("offre", { qui: moi, titre: $("#oTitre").value.trim(), texte: $("#oTexte").value.trim(), fin: $("#oFin").value, photos });
      cles[cle.slice(0, 8)] = cle; garder("cles", cles) })) { f.reset(); photosOffre = []; vignettes([], "#oApercu"); $("#dlgOffre").close(); montrer(); dire("Ton offre est en ligne dans l'app.") } }
  if (f.id === "fActu") { moi = $("#aQui").value; garder("moi", moi); const avec = $("#aAvec").value; if (avec === moi) return dire("Choisis une autre membre que toi.");
    if (await pendant(b, async () => { const photos = await Promise.all(photosActu.map(p => envoyer("photo", { pour: "actu", qui: moi, donnees: p })));
      const cle = await envoyer("actu", { qui: moi, avec, titre: $("#aTitre").value.trim(), texte: $("#aTexte").value.trim(), photos });
      cles[cle.slice(0, 8)] = cle; garder("cles", cles) })) { f.reset(); photosActu = []; vignettes([], "#aApercu"); $("#dlgActu").close(); montrer(); location.hash = "actus"; dire("Ton actu est en ligne dans l'app.") } }
  if (f.id === "fPhotos") { if (!photosSoiree.length) return dire("Choisis au moins une photo."); moi = $("#pQui").value; garder("moi", moi); const a = $("#pAlbum").value;
    if (await pendant(b, async () => { while (photosSoiree.length) { await envoyer("photo", { pour: "soiree", album: a, qui: moi, donnees: photosSoiree[0] }); photosSoiree.shift(); vignettes(photosSoiree, "#pApercu") } })) { $("#dlgPhotos").close(); montrer(); dire("Merci pour les photos !") } } });
if (DEMO) document.addEventListener("click", ev => { const a = ev.target.closest('a[href^="tel:"],a[href^="mailto:"],a[href^="sms:"]'); if (!a) return;
  dire("Si rien ne s'ouvre, c'est l'aperçu qui bloque. Dans la vraie app, ça s'ouvre directement.") });
addEventListener("keydown", e => { if (e.key === "Tab") document.documentElement.classList.add("clavier") });
addEventListener("pointerdown", () => document.documentElement.classList.remove("clavier"));
addEventListener("hashchange", () => { $("#dlgNotifs").close(); aller() });
ouvrir();

// Garde une offre en cours de saisie si la page se met à jour pendant l'aperçu.
const champs = ["oQui", "oTitre", "oTexte", "oFin"], hot = window.claude?.hot;
hot?.snapshot?.(() => ({ ouvert: $("#dlgOffre").open, v: champs.map(i => $("#" + i).value) }));
hot?.ready?.(s => { if (s?.ouvert && D) { $("#oQui").innerHTML = choix(); champs.forEach((i, n) => $("#" + i).value = s.v[n]); $("#dlgOffre").showModal() } });
}
