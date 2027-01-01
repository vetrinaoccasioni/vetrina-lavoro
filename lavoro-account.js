// Vetrina Lavoro — area personale: CV, candidature, offerte e candidature ricevute.
// File separato da auth.js (che gestisce accesso e registrazione):
// questo modulo si occupa solo delle sezioni visibili da utente loggato
// nella pagina account.html.
// - Il CV sta nel documento "cv"/<uid>: prima si prova Firebase Storage
//   (percorso "cv/<uid>/cv.pdf"); se non riesce, il file viene salvato
//   come data-URL dentro il documento.
// - "Le mie candidature": raccolta "candidature" con candidatoUid = uid.
// - "Le mie offerte": raccolta "annunci" con uid = uid e sito = "lavoro".
// - "Candidature ricevute": raccolta "candidature" con aziendaUid = uid.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, setDoc, query, where,
  getDocs, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const SITO = "lavoro";
const MAX_CV = 600 * 1024;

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
  function ordinaAgg(lista) {
    return lista.sort((x, y) => (((y.aggiornato || {}).seconds) || 0) - (((x.aggiornato || {}).seconds) || 0));
  }
  function dataOraIt(ts) {
    if (!ts || !ts.seconds) return "";
    try {
      return new Date(ts.seconds * 1000).toLocaleString("it-IT", {
        day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
      });
    } catch (e) { return ""; }
  }

  const elCvInfo = document.getElementById("cv-info");
  const elFormCv = document.getElementById("form-cv");
  const elCvMsg = document.getElementById("cv-msg");
  const elMieCandidature = document.getElementById("mie-candidature");
  const elMieOfferte = document.getElementById("mie-offerte");
  const elRicevute = document.getElementById("candidature-ricevute");

  function msgCv(testo, ok) {
    if (!elCvMsg) return;
    elCvMsg.textContent = testo;
    elCvMsg.className = "auth-msg " + (ok ? "ok" : "errore");
    elCvMsg.style.display = "block";
  }

  async function mostraCv(uid) {
    if (!elCvInfo) return;
    try {
      const snap = await getDoc(doc(db, "cv", uid));
      if (!snap.exists()) {
        elCvInfo.innerHTML = "<p>Non hai ancora caricato il tuo CV. Caricalo qui sotto in formato PDF: " +
          "lo potrai inviare alle aziende con un clic quando ti candidi a un'offerta.</p>";
        return;
      }
      const cv = snap.data();
      const link = cv.url || cv.dati || "";
      const quando = dataOraIt(cv.aggiornato);
      elCvInfo.innerHTML = "<p>Il tuo CV: <strong>" + esc(cv.nomeFile || "cv.pdf") + "</strong>" +
        (quando ? " (caricato il " + esc(quando) + ")" : "") + "</p>" +
        (link ? '<p><a class="pulsante" href="' + esc(link) + '" target="_blank" rel="noopener">Apri / Scarica il CV</a></p>' : "");
    } catch (e) {
      elCvInfo.innerHTML = "<p>Impossibile caricare le informazioni sul CV al momento.</p>";
    }
  }

  async function caricaCandidature(uid) {
    if (!elMieCandidature) return;
    try {
      const q = query(collection(db, "candidature"), where("candidatoUid", "==", uid));
      const snap = await getDocs(q);
      const lista = [];
      snap.forEach((d) => lista.push(d.data()));
      ordina(lista);
      if (!lista.length) {
        elMieCandidature.innerHTML = "<p>Non hai ancora inviato candidature. <a href=\"categoria.html\">Sfoglia le offerte</a> e candidati con il tuo CV.</p>";
        return;
      }
      let html = "<ul class='elenco'>";
      lista.forEach((c) => {
        const quando = c.creato && c.creato.seconds
          ? new Date(c.creato.seconds * 1000).toLocaleDateString("it-IT") : "";
        html += "<li><strong>" + esc(c.titoloOfferta || "Offerta") + "</strong>" +
          (quando ? " — inviata il " + esc(quando) : "") +
          " — stato: " + esc(c.stato || "inviata") + "</li>";
      });
      elMieCandidature.innerHTML = html + "</ul>";
    } catch (e) {
      elMieCandidature.innerHTML = "<p>Impossibile caricare le tue candidature al momento.</p>";
    }
  }

  async function caricaOfferte(uid) {
    if (!elMieOfferte) return;
    try {
      const q = query(collection(db, "annunci"), where("uid", "==", uid));
      const snap = await getDocs(q);
      const lista = [];
      snap.forEach((d) => {
        const a = d.data();
        if (a.sito === SITO) lista.push(Object.assign({ id: d.id }, a));
      });
      ordina(lista);
      if (!lista.length) {
        elMieOfferte.innerHTML = "<p>Non hai ancora pubblicato offerte su Vetrina Lavoro. <a href=\"pubblica.html\">Pubblica la prima</a>.</p>";
        return;
      }
      let html = "<ul class='elenco'>";
      lista.forEach((a) => {
        const stato = a.stato === "approvato" ? "Pubblicata"
          : a.stato === "attesa" ? "In attesa di approvazione" : a.stato;
        const titolo = a.stato === "approvato" && a.id
          ? '<a href="offerta.html?id=' + encodeURIComponent(a.id) + '"><strong>' + esc(a.titolo) + "</strong></a>"
          : "<strong>" + esc(a.titolo) + "</strong>";
        html += "<li>" + titolo + " (" + esc(a.categoria) +
          ") — " + esc(stato) + "</li>";
      });
      elMieOfferte.innerHTML = html + "</ul>";
    } catch (e) {
      elMieOfferte.innerHTML = "<p>Impossibile caricare le tue offerte al momento.</p>";
    }
  }

  async function caricaRicevute(uid) {
    if (!elRicevute) return;
    try {
      const q = query(collection(db, "candidature"), where("aziendaUid", "==", uid));
      const snap = await getDocs(q);
      const lista = [];
      snap.forEach((d) => lista.push(d.data()));
      ordina(lista);
      if (!lista.length) {
        elRicevute.innerHTML = "<p>Nessuna candidatura ricevuta per le tue offerte, per ora.</p>";
        return;
      }
      let html = "";
      lista.forEach((c, i) => {
        const quando = c.creato && c.creato.seconds
          ? new Date(c.creato.seconds * 1000).toLocaleDateString("it-IT") : "";
        html += '<div class="auth-box" style="margin-bottom:1rem">' +
          "<p><strong>" + esc(c.titoloOfferta || "Offerta") + "</strong>" +
          (quando ? " — ricevuta il " + esc(quando) : "") + "</p>" +
          "<p>Candidato: " + esc(c.candidatoEmail || "") + "</p>" +
          (c.messaggio ? '<p style="white-space:pre-line">' + esc(c.messaggio) + "</p>" : "") +
          '<p><a href="#" class="vedi-cv" data-uid="' + esc(c.candidatoUid || "") +
          '" data-idx="' + i + '">Vedi il CV</a></p></div>';
      });
      elRicevute.innerHTML = html;
      elRicevute.querySelectorAll(".vedi-cv").forEach((link) => {
        link.addEventListener("click", async (ev) => {
          ev.preventDefault();
          const candidatoUid = link.getAttribute("data-uid");
          if (!candidatoUid) { link.textContent = "CV non caricato"; return; }
          link.textContent = "Caricamento del CV…";
          try {
            const snapCv = await getDoc(doc(db, "cv", candidatoUid));
            if (!snapCv.exists()) { link.textContent = "CV non caricato"; return; }
            const cv = snapCv.data();
            if (cv.url) {
              window.open(cv.url, "_blank", "noopener");
              link.textContent = "Vedi il CV";
            } else if (cv.dati) {
              const blob = await (await fetch(cv.dati)).blob();
              window.open(URL.createObjectURL(blob), "_blank", "noopener");
              link.textContent = "Vedi il CV";
            } else {
              link.textContent = "CV non caricato";
            }
          } catch (e) {
            link.textContent = "CV non disponibile";
          }
        });
      });
    } catch (e) {
      elRicevute.innerHTML = "<p>Impossibile caricare le candidature ricevute al momento.</p>";
    }
  }

  if (elFormCv) {
    elFormCv.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const u = auth.currentUser;
      if (!u) return;
      const input = document.getElementById("cv-file");
      const file = input && input.files ? input.files[0] : null;
      if (!file) { msgCv("Scegli prima il file PDF del tuo CV.", false); return; }
      const nomeOk = /\.pdf$/i.test(file.name);
      if (file.type !== "application/pdf" && !nomeOk) {
        msgCv("Il CV deve essere un file PDF.", false);
        return;
      }
      if (file.size > MAX_CV) {
        msgCv("Il file è troppo grande: il CV in PDF deve pesare al massimo 600 KB.", false);
        return;
      }
      msgCv("Caricamento del CV in corso…", true);
      let url = "";
      let dati = "";
      try {
        const { getStorage, ref, uploadBytes, getDownloadURL } =
          await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js");
        const storage = getStorage(app);
        const percorso = ref(storage, "cv/" + u.uid + "/cv.pdf");
        await uploadBytes(percorso, file);
        url = await getDownloadURL(percorso);
      } catch (e) {
        try {
          dati = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = reject;
            r.readAsDataURL(file);
          });
        } catch (e2) {
          msgCv("Caricamento non riuscito: riprova tra poco.", false);
          return;
        }
      }
      try {
        await setDoc(doc(db, "cv", u.uid), {
          email: u.email,
          url: url,
          dati: dati,
          nomeFile: file.name,
          aggiornato: serverTimestamp()
        });
        msgCv("CV caricato! Ora puoi candidarti alle offerte con un clic.", true);
        elFormCv.reset();
        mostraCv(u.uid);
      } catch (e) {
        msgCv("Salvataggio non riuscito: riprova tra poco.", false);
      }
    });
  }

  onAuthStateChanged(auth, (u) => {
    if (!u) {
      if (elCvInfo) elCvInfo.innerHTML = "";
      if (elMieCandidature) elMieCandidature.innerHTML = "";
      if (elMieOfferte) elMieOfferte.innerHTML = "";
      if (elRicevute) elRicevute.innerHTML = "";
      return;
    }
    mostraCv(u.uid);
    caricaCandidature(u.uid);
    caricaOfferte(u.uid);
    caricaRicevute(u.uid);
  });
}
