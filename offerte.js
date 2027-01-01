// Vetrina Lavoro — offerte di lavoro, dettaglio, candidature e pubblicazione.
// Dati: raccolta Firestore condivisa "annunci" (campo sito: "lavoro"),
// raccolta "candidature" per le candidature e raccolta "cv" per i CV.
// - Le offerte entrano con stato "attesa" e vanno online solo con stato
//   "approvato" (verifica del gestore).
// - Home: ultime 6 offerte approvate in #ultime-offerte.
// - categoria.html: scelta della città e poi elenco offerte, con filtri
//   da parametri URL (categoria, citta, q).
// - offerta.html: dettaglio della singola offerta e modulo di candidatura
//   (solo utenti con email verificata e CV caricato).
// - pubblica.html: modulo di pubblicazione offerte per le aziende
//   (solo utenti con email verificata, casella di autorizzazione obbligatoria).
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, addDoc, doc, getDoc, query, where, limit,
  getDocs, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const SITO = "lavoro";

const cfg = window.FIREBASE_CONFIG || {};
if (cfg.apiKey && cfg.apiKey !== "DA_INSERIRE") {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const db = getFirestore(app);

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  function ordina(lista) {
    return lista.sort((x, y) => (((y.creato || {}).seconds) || 0) - (((x.creato || {}).seconds) || 0));
  }
  // Nome visualizzato dell'azienda (per la chat): si ricava dalla parte
  // iniziale della sua email, senza mai mostrare l'indirizzo in pagina.
  function nomeVenditore(a) {
    const p = String((a && a.email) || "").split("@")[0].replace(/[._-]+/g, " ").trim();
    if (!p) return "Utente";
    return p.charAt(0).toUpperCase() + p.slice(1);
  }
  function dataIt(ts) {
    if (!ts || !ts.seconds) return "";
    try {
      return new Date(ts.seconds * 1000).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
    } catch (e) { return ""; }
  }
  function normCitta(z) {
    return String(z || "").trim().replace(/\s+/g, " ");
  }

  // Scheda di un'offerta negli elenchi (home e pagina categoria).
  // L'intera scheda è un link alla pagina di dettaglio dell'offerta.
  function schedaOfferta(a) {
    const descr = String(a.descrizione || "");
    return '<a class="riquadro scheda-offerta scheda-link" href="offerta.html?id=' +
      encodeURIComponent(a.id) + '">' +
      (a.azienda ? '<p class="azienda">' + esc(a.azienda) + "</p>" : "") +
      "<h3>" + esc(a.titolo) + "</h3>" +
      (a.zona ? '<p class="zona">' + esc(a.zona) + "</p>" : "") +
      (a.contratto ? '<p><span class="etichetta-contratto">' + esc(a.contratto) + "</span></p>" : "") +
      (descr ? '<p class="descrizione">' + esc(descr) + "</p>" : "") +
      '<p style="margin-top:.7rem"><span class="pulsante">Vedi e candidati</span></p></a>';
  }

  async function caricaOfferteApprovate() {
    const q = query(collection(db, "annunci"),
      where("stato", "==", "approvato"), limit(200));
    const snap = await getDocs(q);
    const offerte = [];
    snap.forEach((d) => {
      const a = d.data();
      if (a.sito === SITO) offerte.push(Object.assign({ id: d.id }, a));
    });
    return ordina(offerte);
  }

  // --- Home: ultime offerte approvate ---
  const ultime = document.getElementById("ultime-offerte");
  if (ultime) {
    (async () => {
      try {
        const offerte = await caricaOfferteApprovate();
        if (!offerte.length) {
          ultime.style.display = "none";
          const titolo = document.getElementById("titolo-ultime-offerte");
          if (titolo) titolo.style.display = "none";
          return;
        }
        ultime.innerHTML = '<div class="griglia-categorie">' +
          offerte.slice(0, 6).map(schedaOfferta).join("") + "</div>";
      } catch (e) {
        ultime.style.display = "none";
        const titolo = document.getElementById("titolo-ultime-offerte");
        if (titolo) titolo.style.display = "none";
      }
    })();
  }

  // --- Pagina categoria: scelta città ed elenco offerte ---
  const elCaricamento = document.getElementById("caricamento");
  if (elCaricamento) {
    const elBloccoCitta = document.getElementById("blocco-citta");
    const elBloccoAnnunci = document.getElementById("blocco-annunci");
    const elBloccoVuoto = document.getElementById("blocco-vuoto");
    const elGrigliaCitta = document.getElementById("griglia-citta");
    const elGrigliaAnnunci = document.getElementById("griglia-annunci");
    const elCercaCitta = document.getElementById("cerca-citta");

    const parametri = new URLSearchParams(location.search);
    const categoria = parametri.get("categoria") || "";
    const cittaScelta = parametri.get("citta") || "";
    const parola = (parametri.get("q") || "").trim();

    document.getElementById("titolo-pagina").textContent =
      "Offerte: " + (categoria || "tutte le categorie");
    document.getElementById("crumb-categoria").textContent = categoria || "Categorie";
    if (cittaScelta) {
      document.getElementById("crumb-citta").textContent =
        " › " + (cittaScelta === "italia" ? "Tutta Italia" : cittaScelta);
    }
    document.title = "Offerte " + (categoria || "di lavoro") +
      (cittaScelta ? " a " + (cittaScelta === "italia" ? "Tutta Italia" : cittaScelta) : "") +
      " — Vetrina Lavoro";
    if (parola) {
      const rp = document.getElementById("risultati-per");
      if (rp) {
        rp.textContent = "Risultati per: «" + parola + "»";
        rp.style.display = "block";
      }
    }

    function urlCategoria(extra) {
      const p = new URLSearchParams();
      if (categoria) p.set("categoria", categoria);
      if (parola) p.set("q", parola);
      if (extra) Object.keys(extra).forEach((k) => p.set(k, extra[k]));
      const s = p.toString();
      return "categoria.html" + (s ? "?" + s : "");
    }

    function mostraSceltaCitta(offerte) {
      const mappa = new Map();
      offerte.forEach((a) => {
        const z = normCitta(a.zona);
        if (!z) return;
        const chiave = z.toLowerCase();
        if (!mappa.has(chiave)) mappa.set(chiave, { nome: z, quanti: 0 });
        mappa.get(chiave).quanti += 1;
      });
      const citta = Array.from(mappa.values()).sort((x, y) => x.nome.localeCompare(y.nome, "it"));

      let html = '<a class="riquadro carta-citta tutta-italia" href="#" data-citta="italia">' +
        "<h3>Tutta Italia</h3><p>Offerte in ogni città</p>" +
        '<span class="conteggio">' + offerte.length + "</span></a>";
      citta.forEach((c) => {
        html += '<a class="riquadro carta-citta" href="#" data-citta="' + esc(c.nome) + '">' +
          "<h3>" + esc(c.nome) + "</h3><p>Offerte in questa città</p>" +
          '<span class="conteggio">' + c.quanti + "</span></a>";
      });
      elGrigliaCitta.innerHTML = html;
      elGrigliaCitta.querySelectorAll("[data-citta]").forEach((carta) => {
        carta.addEventListener("click", (ev) => {
          ev.preventDefault();
          location.href = urlCategoria({ citta: carta.getAttribute("data-citta") });
        });
      });

      elCercaCitta.addEventListener("input", () => {
        const testo = elCercaCitta.value.trim().toLowerCase();
        let visibili = 0;
        elGrigliaCitta.querySelectorAll(".carta-citta").forEach((carta) => {
          const nome = (carta.getAttribute("data-citta") || "").toLowerCase();
          const mostra = !testo || nome === "italia" || nome.includes(testo);
          carta.style.display = mostra ? "" : "none";
          if (mostra) visibili += 1;
        });
        document.getElementById("citta-vuote").style.display =
          (visibili <= 1 && testo) ? "block" : "none";
      });

      elBloccoCitta.style.display = "block";
    }

    function mostraOfferte(offerte) {
      const ordinamento = document.getElementById("ordina");
      function disegna() {
        const lista = offerte.slice();
        if (ordinamento.value === "azienda") {
          lista.sort((x, y) => String(x.azienda || "").localeCompare(String(y.azienda || ""), "it"));
        } else {
          ordina(lista);
        }
        elGrigliaAnnunci.innerHTML = lista.map(schedaOfferta).join("");
        document.getElementById("annunci-vuoti").style.display = lista.length ? "none" : "block";
        elGrigliaAnnunci.style.display = lista.length ? "" : "none";
      }
      ordinamento.addEventListener("change", disegna);
      document.getElementById("cambia-citta").addEventListener("click", (ev) => {
        ev.preventDefault();
        location.href = urlCategoria(null);
      });
      const linkItalia = document.getElementById("link-tutta-italia");
      if (linkItalia) linkItalia.addEventListener("click", (ev) => {
        ev.preventDefault();
        location.href = urlCategoria({ citta: "italia" });
      });
      elBloccoAnnunci.style.display = "block";
      disegna();
    }

    (async () => {
      try {
        let offerte = await caricaOfferteApprovate();
        if (categoria) offerte = offerte.filter((a) => a.categoria === categoria);
        if (parola) {
          const p = parola.toLowerCase();
          offerte = offerte.filter((a) =>
            [a.titolo, a.azienda, a.descrizione].join(" ").toLowerCase().includes(p));
        }
        elCaricamento.style.display = "none";
        if (!offerte.length) {
          elBloccoVuoto.style.display = "block";
          return;
        }
        if (!cittaScelta) {
          mostraSceltaCitta(offerte);
        } else if (cittaScelta === "italia") {
          mostraOfferte(offerte);
        } else {
          const cercata = cittaScelta.toLowerCase();
          let filtrate = offerte.filter(
            (a) => normCitta(a.zona).toLowerCase() === cercata);
          if (!filtrate.length) {
            filtrate = offerte.filter(
              (a) => normCitta(a.zona).toLowerCase().includes(cercata));
          }
          mostraOfferte(filtrate);
        }
      } catch (e) {
        elCaricamento.style.display = "none";
        elBloccoVuoto.style.display = "block";
      }
    })();
  }

  // --- Pagina offerta: dettaglio e candidatura ---
  const dettaglio = document.getElementById("dettaglio-offerta");
  if (dettaglio) {
    const idOfferta = new URLSearchParams(location.search).get("id") || "";
    let offerta = null;

    const boxNonLoggato = document.getElementById("cand-non-loggato");
    const boxNonVerificato = document.getElementById("cand-non-verificato");
    const boxNoCv = document.getElementById("cand-no-cv");
    const formCand = document.getElementById("form-candidatura");
    const msgCand = document.getElementById("candidatura-msg");

    function msgCandidatura(testo, ok) {
      if (!msgCand) return;
      msgCand.textContent = testo;
      msgCand.className = "auth-msg " + (ok ? "ok" : "errore");
      msgCand.style.display = "block";
    }

    (async () => {
      try {
        if (!idOfferta) throw new Error("senza-id");
        const snap = await getDoc(doc(db, "annunci", idOfferta));
        if (!snap.exists()) throw new Error("non-trovata");
        const a = snap.data();
        if (a.sito !== SITO || a.stato !== "approvato") throw new Error("non-disponibile");
        offerta = Object.assign({ id: snap.id }, a);
        document.title = esc(a.titolo) + " — " + esc(a.azienda || "Vetrina Lavoro") + " | Vetrina Lavoro";
        const titoloEl = document.getElementById("titolo-offerta");
        if (titoloEl) titoloEl.textContent = a.titolo || "Offerta di lavoro";
        let html = "";
        if (a.azienda) html += '<p class="azienda-dettaglio">' + esc(a.azienda) + "</p>";
        html += '<p class="zona-dettaglio">' +
          [a.zona, a.categoria].filter(Boolean).map(esc).join(" · ") + "</p>";
        if (a.contratto) html += '<p><span class="etichetta-contratto">' + esc(a.contratto) + "</span></p>";
        const data = dataIt(a.creato);
        if (data) html += '<p class="nota">Pubblicata il ' + data + "</p>";
        if (a.descrizione) html += '<h2>Descrizione</h2><p style="white-space:pre-line">' + esc(a.descrizione) + "</p>";
        if (a.requisiti) html += '<h2>Requisiti</h2><p style="white-space:pre-line">' + esc(a.requisiti) + "</p>";
        html += '<div id="chat-vetrina"></div>';
        dettaglio.innerHTML = html;
        // Chat interna (chat.js): passa i dati dell'offerta senza email.
        window.__annuncioPronto = {
          annuncioId: offerta.id,
          titolo: offerta.titolo || "",
          venditoreUid: offerta.uid || "",
          venditoreNome: nomeVenditore(offerta)
        };
        document.dispatchEvent(new CustomEvent("annuncio-pronto", { detail: window.__annuncioPronto }));
      } catch (e) {
        dettaglio.innerHTML = '<div class="segnaposto"><p><strong>Offerta non disponibile.</strong></p>' +
          '<p>Questa offerta potrebbe essere stata chiusa o non è ancora stata approvata. ' +
          '<a href="categoria.html">Guarda le altre offerte</a>.</p></div>';
        const sez = document.getElementById("sezione-candidatura");
        if (sez) sez.style.display = "none";
        return;
      }

      onAuthStateChanged(auth, async (u) => {
        if (boxNonLoggato) boxNonLoggato.style.display = "none";
        if (boxNonVerificato) boxNonVerificato.style.display = "none";
        if (boxNoCv) boxNoCv.style.display = "none";
        if (formCand) formCand.style.display = "none";
        if (!u) {
          if (boxNonLoggato) boxNonLoggato.style.display = "block";
          return;
        }
        if (!u.emailVerified) {
          if (boxNonVerificato) {
            boxNonVerificato.style.display = "block";
            const b = document.getElementById("btn-reinvia-verifica3");
            if (b && !b.dataset.pronto) {
              b.dataset.pronto = "1";
              b.addEventListener("click", async () => {
                try {
                  const { sendEmailVerification } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
                  await sendEmailVerification(auth.currentUser);
                  b.textContent = "Email inviata: controlla la casella";
                } catch (e) { b.textContent = "Invio non riuscito: riprova tra poco"; }
              });
            }
          }
          return;
        }
        try {
          const cvSnap = await getDoc(doc(db, "cv", u.uid));
          if (cvSnap.exists()) {
            if (formCand) formCand.style.display = "block";
          } else {
            if (boxNoCv) boxNoCv.style.display = "block";
          }
        } catch (e) {
          if (boxNoCv) boxNoCv.style.display = "block";
        }
      });

      if (formCand) formCand.addEventListener("submit", async (ev) => {
        ev.preventDefault();
        const u = auth.currentUser;
        if (!u || !u.emailVerified || !offerta) return;
        try {
          await addDoc(collection(db, "candidature"), {
            annuncioId: offerta.id,
            titoloOfferta: offerta.titolo || "",
            aziendaUid: offerta.uid || "",
            candidatoUid: u.uid,
            candidatoEmail: u.email,
            messaggio: document.getElementById("cand-messaggio").value.trim(),
            stato: "inviata",
            creato: serverTimestamp()
          });
          formCand.reset();
          formCand.style.display = "none";
          msgCandidatura("Candidatura inviata! L'azienda ha ricevuto la tua candidatura con il tuo CV e potrà ricontattarti via email.", true);
        } catch (e) {
          msgCandidatura("Invio non riuscito: riprova tra poco.", false);
        }
      });
    })();
  }

  // --- Pubblica un'offerta: modulo riservato alle aziende registrate ---
  const formOfferta = document.getElementById("form-offerta");
  if (formOfferta) {
    const avviso = document.getElementById("avviso-login");
    const avvisoOriginale = avviso ? avviso.innerHTML : "";
    onAuthStateChanged(auth, (u) => {
      if (u && u.emailVerified) {
        formOfferta.style.display = "block";
        if (avviso) avviso.style.display = "none";
      } else if (u) {
        formOfferta.style.display = "none";
        if (avviso) {
          avviso.style.display = "block";
          avviso.innerHTML = "<strong>Email da verificare.</strong> Per pubblicare devi prima verificare il tuo indirizzo: apri l'email di verifica che ti abbiamo inviato e clicca il link, poi ricarica questa pagina. " +
            '<button type="button" id="btn-reinvia-verifica2" class="pulsante">Reinvia email di verifica</button>';
          const b = document.getElementById("btn-reinvia-verifica2");
          if (b) b.addEventListener("click", async () => {
            try {
              const { sendEmailVerification } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
              await sendEmailVerification(auth.currentUser);
              b.textContent = "Email inviata: controlla la casella";
            } catch (e) { b.textContent = "Invio non riuscito: riprova tra poco"; }
          });
        }
      } else {
        formOfferta.style.display = "none";
        if (avviso) { avviso.style.display = "block"; avviso.innerHTML = avvisoOriginale; }
      }
    });

    formOfferta.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const u = auth.currentUser;
      if (!u || !u.emailVerified) return;
      const msg = document.getElementById("offerta-msg");
      const consenso = document.getElementById("pub-cons");
      if (consenso && !consenso.checked) {
        msg.textContent = "Per inviare l'offerta devi spuntare la casella di autorizzazione all'uso della tua email.";
        msg.className = "auth-msg errore";
        msg.style.display = "block";
        return;
      }
      try {
        await addDoc(collection(db, "annunci"), {
          azienda: document.getElementById("an-azienda").value.trim(),
          titolo: document.getElementById("an-titolo").value.trim(),
          categoria: document.getElementById("an-categoria").value,
          zona: document.getElementById("an-zona").value.trim(),
          contratto: document.getElementById("an-contratto").value,
          descrizione: document.getElementById("an-descrizione").value.trim(),
          requisiti: document.getElementById("an-requisiti").value.trim(),
          uid: u.uid,
          email: u.email,
          sito: SITO,
          stato: "attesa",
          foto: [],
          creato: serverTimestamp()
        });
        formOfferta.reset();
        msg.textContent = "Offerta inviata! La verifichiamo e la pubblichiamo al più presto se rispetta le nostre regole.";
        msg.className = "auth-msg ok";
        msg.style.display = "block";
        const banner = document.createElement("div");
        banner.className = "banner-invio";
        banner.textContent = msg.textContent;
        document.body.appendChild(banner);
        setTimeout(() => banner.remove(), 5000);
      } catch (e) {
        msg.textContent = "Invio non riuscito: riprova tra poco.";
        msg.className = "auth-msg errore";
        msg.style.display = "block";
      }
    });
  }
}
