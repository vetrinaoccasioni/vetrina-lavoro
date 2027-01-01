// Chat interna di Vetrina Lavoro (Firestore, raccolta "conversazioni").
// Riservata agli iscritti (utenti registrati e loggati): venditore e
// acquirente si scrivono dentro il sito vedendo SOLO il nome visualizzato
// dell'altro. Email e numeri di telefono non vengono mai salvati nei
// documenti di chat né mostrati nelle pagine.
// - Pagina annuncio.html: pannello chat sotto il dettaglio (contenitore
//   #chat-vetrina, dati passati da annunci.js con l'evento "annuncio-pronto").
// - Pagina account.html: sezione "Messaggi" (#miei-messaggi) con l'elenco
//   delle conversazioni dell'utente.
// Modello dati:
//   conversazioni/{annuncioId}_{acquirenteUid}
//     annuncioId, annuncioTitolo, sito, venditoreUid, acquirenteUid,
//     venditoreNome, acquirenteNome, ultimoMessaggio,
//     nonLettiVenditore, nonLettiAcquirente, creato, aggiornato
//   conversazioni/{id}/messaggi/{idMsg}
//     mittenteUid, testo, creato, letto
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, setDoc, addDoc, updateDoc,
  query, where, getDocs, serverTimestamp, increment
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const SITO = "lavoro";
const NOME_VETRINA = "Vetrina Lavoro";
const ETICHETTA_BOTTONE = "Contatta l'azienda";
const PAGINA_DETTAGLIO = "offerta.html";

const cfg = window.FIREBASE_CONFIG || {};
if (cfg.apiKey && cfg.apiKey !== "DA_INSERIRE") {
  const app = initializeApp(cfg, "chat-vetrina");
  const auth = getAuth(app);
  const db = getFirestore(app);

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  function nomeDaEmail(email) {
    const p = String(email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
    if (!p) return "Utente";
    return p.charAt(0).toUpperCase() + p.slice(1);
  }
  function nomeUtente(u) {
    if (!u) return "Utente";
    if (u.displayName) return u.displayName;
    return nomeDaEmail(u.email);
  }
  function dataOra(ts) {
    if (!ts || !ts.seconds) return "";
    try {
      return new Date(ts.seconds * 1000).toLocaleString("it-IT", {
        day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
      });
    } catch (e) { return ""; }
  }
  const TESTO_PRIVACY = "Vi scrivete tramite " + NOME_VETRINA + ": l'altra persona vede solo il tuo nome visualizzato, non la tua email né il tuo numero di telefono. Se vuoi condividere i tuoi contatti, puoi scriverli tu nel messaggio.";

  // ---------- Pagina dettaglio: pannello chat ----------
  // Il contenitore #chat-vetrina NON e' nell'HTML statico della pagina di
  // dettaglio: lo crea annunci.js/offerte.js dentro il dettaglio, quando
  // l'annuncio e' stato caricato da Firestore. Perciò qui NON si cerca il
  // contenitore all'avvio (a quel momento non esiste ancora e si perderebbe
  // tutto, ascoltatore dell'evento compreso): l'ascoltatore di
  // "annuncio-pronto" si registra sempre e il contenitore si recupera solo
  // al momento dell'avvio; se non e' ancora nel DOM, lo si aspetta.
  let annuncio = window.__annuncioPronto || null;
  let avviata = false;
  let boxChat = null;
  let osservatoreChat = null;

  document.addEventListener("annuncio-pronto", (e) => {
    if (e && e.detail) annuncio = e.detail;
    avviaDettaglio();
  });
  // Se i dati dell'annuncio erano già pronti prima dell'avvio di chat.js
  // (es. risposta Firestore servita dalla cache), si parte subito da
  // window.__annuncioPronto, senza aspettare l'evento.
  if (annuncio) avviaDettaglio();

  function contenitoreChat() {
    return document.getElementById("chat-vetrina");
  }

  function avviaDettaglio() {
    if (avviata || !annuncio) return;
    boxChat = contenitoreChat();
    if (!boxChat) {
      // Contenitore non ancora nel DOM: annunci.js/offerte.js lo inserisce
      // col dettaglio subito prima di annunciare i dati; lo aspettiamo.
      if (!osservatoreChat) {
        osservatoreChat = new MutationObserver(() => {
          if (contenitoreChat()) {
            osservatoreChat.disconnect();
            osservatoreChat = null;
            avviaDettaglio();
          }
        });
        osservatoreChat.observe(document.documentElement, { childList: true, subtree: true });
      }
      return;
    }
    avviata = true;
    onAuthStateChanged(auth, (u) => {
      if (!u) {
        boxChat.innerHTML = '<div class="chat-box">' +
          '<a class="pulsante" href="account.html">' + esc(ETICHETTA_BOTTONE) + "</a>" +
          '<p class="chat-nota">La chat della vetrina è riservata agli iscritti: ' +
          '<a href="account.html">accedi o registrati gratis</a> per scrivere a chi ha pubblicato ' +
          "questo annuncio, senza mostrare la tua email o il tuo numero.</p></div>";
        return;
      }
      const convParam = new URLSearchParams(location.search).get("conv") || "";
      if (u.uid === annuncio.venditoreUid && !convParam) {
        boxChat.innerHTML = '<div class="chat-box"><p class="chat-nota">Questo annuncio è tuo: ' +
          "le conversazioni degli acquirenti le trovi nella sezione <strong>Messaggi</strong> " +
          'del <a href="account.html">tuo account</a>.</p></div>';
        return;
      }
      apriConversazione(u, convParam);
    });
  }

  async function apriConversazione(u, convParam) {
    boxChat.innerHTML = '<div class="chat-box"><p>Caricamento della chat…</p></div>';
    let convId = convParam || (annuncio.annuncioId + "_" + u.uid);
    let conv = null;
    try {
      const snap = await getDoc(doc(db, "conversazioni", convId));
      if (snap.exists()) conv = Object.assign({ id: snap.id }, snap.data());
    } catch (e) { /* conversazione non leggibile: si mostra l'avvio */ }
    if (conv && u.uid !== conv.venditoreUid && u.uid !== conv.acquirenteUid) {
      boxChat.innerHTML = '<div class="chat-box"><p class="chat-nota">Conversazione non disponibile.</p></div>';
      return;
    }
    if (!conv && convParam) {
      boxChat.innerHTML = '<div class="chat-box"><p class="chat-nota">Conversazione non trovata. ' +
        'Torna ai <a href="account.html">tuoi messaggi</a>.</p></div>';
      return;
    }
    const sonoVenditore = conv ? (u.uid === conv.venditoreUid) : false;
    const altroNome = conv
      ? (sonoVenditore ? conv.acquirenteNome : conv.venditoreNome)
      : (annuncio.venditoreNome || "Utente");
    disegnaPannello(u, convId, conv, altroNome);
    await caricaMessaggi(u, convId, conv);
  }

  function disegnaPannello(u, convId, conv, altroNome) {
    boxChat.innerHTML = '<div class="chat-box chat-panel">' +
      '<p class="chat-head">Chat con <strong>' + esc(altroNome) + "</strong>" +
      (annuncio.titolo ? ' · <span class="chat-annuncio">' + esc(annuncio.titolo) + "</span>" : "") + "</p>" +
      '<p class="chat-privacy">' + esc(TESTO_PRIVACY) + "</p>" +
      '<div id="chat-messaggi" class="chat-messaggi"><p>Caricamento…</p></div>' +
      '<form id="chat-form" class="chat-form">' +
      '<label for="chat-testo">Il tuo messaggio</label>' +
      '<textarea id="chat-testo" rows="3" required maxlength="2000" placeholder="Scrivi qui…"></textarea>' +
      '<button type="submit" class="pulsante">Invia</button></form>' +
      '<p id="chat-esito" class="chat-esito" style="display:none"></p></div>';
    const form = document.getElementById("chat-form");
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const area = document.getElementById("chat-testo");
      const testo = area.value.trim();
      if (!testo) return;
      const esito = document.getElementById("chat-esito");
      try {
        await inviaMessaggio(u, convId, conv, testo);
        if (!conv) {
          const snap = await getDoc(doc(db, "conversazioni", convId));
          if (snap.exists()) conv = Object.assign({ id: snap.id }, snap.data());
        }
        area.value = "";
        if (esito) esito.style.display = "none";
        await caricaMessaggi(u, convId, conv);
      } catch (e) {
        if (esito) {
          esito.textContent = "Invio non riuscito: riprova tra poco.";
          esito.style.display = "block";
        }
      }
    });
  }

  async function inviaMessaggio(u, convId, conv, testo) {
    const rif = doc(db, "conversazioni", convId);
    if (!conv) {
      await setDoc(rif, {
        annuncioId: annuncio.annuncioId,
        annuncioTitolo: annuncio.titolo || "",
        sito: SITO,
        venditoreUid: annuncio.venditoreUid,
        acquirenteUid: u.uid,
        venditoreNome: annuncio.venditoreNome || "Utente",
        acquirenteNome: nomeUtente(u),
        ultimoMessaggio: "",
        nonLettiVenditore: 0,
        nonLettiAcquirente: 0,
        creato: serverTimestamp(),
        aggiornato: serverTimestamp()
      });
    }
    await addDoc(collection(db, "conversazioni", convId, "messaggi"), {
      mittenteUid: u.uid,
      testo: testo,
      creato: serverTimestamp(),
      letto: false
    });
    const sonoVenditore = conv
      ? (u.uid === conv.venditoreUid)
      : (u.uid === annuncio.venditoreUid);
    const aggiornamento = {
      ultimoMessaggio: testo.slice(0, 140),
      aggiornato: serverTimestamp()
    };
    aggiornamento[sonoVenditore ? "nonLettiAcquirente" : "nonLettiVenditore"] = increment(1);
    await updateDoc(rif, aggiornamento);
  }

  async function caricaMessaggi(u, convId, conv) {
    const el = document.getElementById("chat-messaggi");
    if (!el) return;
    let messaggi = [];
    try {
      const snap = await getDocs(collection(db, "conversazioni", convId, "messaggi"));
      snap.forEach((d) => messaggi.push(Object.assign({ id: d.id, rif: d.ref }, d.data())));
    } catch (e) { /* nessun messaggio ancora */ }
    messaggi.sort((x, y) => (((x.creato || {}).seconds) || 0) - (((y.creato || {}).seconds) || 0));
    if (!messaggi.length) {
      el.innerHTML = '<p class="chat-vuota">Nessun messaggio ancora: scrivi tu il primo.</p>';
    } else {
      el.innerHTML = messaggi.map((m) => {
        const mio = m.mittenteUid === u.uid;
        return '<div class="chat-msg ' + (mio ? "mio" : "altro") + '"><p>' + esc(m.testo) + "</p>" +
          (m.creato ? '<span class="chat-quando">' + esc(dataOra(m.creato)) + "</span>" : "") + "</div>";
      }).join("");
      el.scrollTop = el.scrollHeight;
    }
    // Segna come letti i messaggi dell'altra parte e azzera il contatore.
    if (conv) {
      const daLeggere = messaggi.filter((m) => !m.letto && m.mittenteUid !== u.uid);
      if (daLeggere.length) {
        try {
          await Promise.all(daLeggere.map((m) => updateDoc(m.rif, { letto: true })));
          const campo = u.uid === conv.venditoreUid ? "nonLettiVenditore" : "nonLettiAcquirente";
          const agg = {};
          agg[campo] = 0;
          await updateDoc(doc(db, "conversazioni", convId), agg);
          conv[campo] = 0;
        } catch (e) { /* lettura non segnata: si riproverà alla prossima apertura */ }
      }
    }
  }

  // ---------- Pagina account: elenco conversazioni ----------
  const elMessaggi = document.getElementById("miei-messaggi");
  if (elMessaggi) {
    onAuthStateChanged(auth, async (u) => {
      if (!u) { elMessaggi.innerHTML = ""; return; }
      try {
        const viste = new Map();
        for (const campo of ["venditoreUid", "acquirenteUid"]) {
          const snap = await getDocs(query(collection(db, "conversazioni"), where(campo, "==", u.uid)));
          snap.forEach((d) => {
            const c = d.data();
            if (c.sito === SITO) viste.set(d.id, Object.assign({ id: d.id }, c));
          });
        }
        const lista = Array.from(viste.values());
        lista.sort((x, y) => (((y.aggiornato || {}).seconds) || 0) - (((x.aggiornato || {}).seconds) || 0));
        if (!lista.length) {
          elMessaggi.innerHTML = "<p>Non hai ancora conversazioni. Quando scrivi a un venditore (o un acquirente ti scrive per un tuo annuncio), la conversazione compare qui.</p>";
          return;
        }
        elMessaggi.innerHTML = '<div class="chat-conv-list">' + lista.map((c) => {
          const sonoVenditore = u.uid === c.venditoreUid;
          const altroNome = sonoVenditore ? c.acquirenteNome : c.venditoreNome;
          const nonLetti = sonoVenditore ? (c.nonLettiVenditore || 0) : (c.nonLettiAcquirente || 0);
          const href = PAGINA_DETTAGLIO + "?id=" + encodeURIComponent(c.annuncioId) +
            "&conv=" + encodeURIComponent(c.id);
          return '<a class="chat-conv" href="' + href + '">' +
            '<span class="chat-conv-titolo">' + esc(c.annuncioTitolo || "Annuncio") + "</span>" +
            '<span class="chat-conv-con">con ' + esc(altroNome || "Utente") + "</span>" +
            (c.ultimoMessaggio ? '<span class="chat-conv-anteprima">' + esc(c.ultimoMessaggio) + "</span>" : "") +
            '<span class="chat-conv-data">' + esc(dataOra(c.aggiornato)) + "</span>" +
            (nonLetti > 0 ? '<span class="chat-badge">' + nonLetti + " non lett" + (nonLetti === 1 ? "o" : "i") + "</span>" : "") +
            "</a>";
        }).join("") + "</div>";
      } catch (e) {
        elMessaggi.innerHTML = "<p>Impossibile caricare le tue conversazioni al momento.</p>";
      }
    });
  }
}
