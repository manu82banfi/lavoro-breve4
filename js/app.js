const PRESS_URL = "./data/presse.json";

const BIN_URL =
  `https://api.jsonbin.io/v3/b/${window.APP_CONFIG.BIN_ID}/latest`;

const BIN_HEADERS = {
  "X-Access-Key": window.APP_CONFIG.ACCESS_KEY
};

let presses = [];
let molds = [];

const pressSelects = [
  document.getElementById("press-100"),
  document.getElementById("press-200"),
  document.getElementById("press-400")
];

const moldInput = document.getElementById("mold-number");
const form = document.getElementById("check-form");
const resultSection = document.getElementById("result-section");
const resultContent = document.getElementById("result-content");
const dataStatus = document.getElementById("data-status");
const checkButton = document.getElementById("check-button");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function siNo(value) {
  return value === true ? "Sì" : "No";
}

function normalizzaNumero(numero) {
  return window.normalizzaNumero(numero);
}

function determinaCampata(numero) {
  const match = String(numero).match(/\d+/);

  if (!match) return null;

  const valore = Number(match[0]);

  if (valore >= 100 && valore <= 199) return "100";
  if (valore >= 200 && valore <= 399) return "200";
  if (valore >= 400 && valore <= 499) return "400";

  return null;
}

// Quando si seleziona una pressa, azzera gli altri menu.
pressSelects.forEach(select => {
  select.addEventListener("change", () => {
    if (select.value !== "") {
      pressSelects.forEach(otherSelect => {
        if (otherSelect !== select) {
          otherSelect.value = "";
        }
      });
    }
  });
});

function mostraErrore(message) {
  resultSection.classList.remove("hidden");

  resultContent.innerHTML = `
    <div class="message error">${escapeHTML(message)}</div>
  `;
}

async function caricaDati() {
  checkButton.disabled = true;

  try {
    const [pressResponse, moldResponse] = await Promise.all([
      fetch(PRESS_URL, { cache: "no-store" }),
      fetch(BIN_URL, {
        cache: "no-store",
        headers: BIN_HEADERS
      })
    ]);

    if (!pressResponse.ok) {
      throw new Error("Impossibile leggere presse.json.");
    }

    if (!moldResponse.ok) {
      const detail = await moldResponse.text();

      throw new Error(
        `Errore JSONBin (${moldResponse.status}): ${detail}`
      );
    }

    const pressData = await pressResponse.json();
    const moldPayload = await moldResponse.json();
    const moldData = moldPayload.record;

    if (!Array.isArray(pressData) || !Array.isArray(moldData)) {
      throw new Error(
        "La struttura dei dati non è corretta: il BIN deve contenere direttamente un array di stampi."
      );
    }

    presses = pressData;
    molds = moldData;

    if (presses.length === 0) {
      throw new Error("Non sono presenti presse in presse.json.");
    }

    const labels = [
      "Campata 100",
      "Campata 200-300",
      "Campata 400"
    ];

    pressSelects.forEach((select, index) => {
      select.innerHTML = `
        <option value="">${labels[index]}</option>
      `;
    });

    presses.forEach((press, index) => {
      const campata = determinaCampata(press.numero);

      let selectIndex;

      if (campata === "100") selectIndex = 0;
      else if (campata === "200") selectIndex = 1;
      else if (campata === "400") selectIndex = 2;
      else return;

      const option = document.createElement("option");

      option.value = String(index);
      option.textContent = `Pressa ${press.numero}`;

      pressSelects[selectIndex].appendChild(option);
    });

    const presseNonClassificate = presses.filter(
      press => determinaCampata(press.numero) === null
    ).length;

    dataStatus.textContent =
      `Dati caricati: ${presses.length} presse e ${molds.length} stampi.` +
      (presseNonClassificate > 0
        ? ` ${presseNonClassificate} presse non assegnate a una campata.`
        : "");

    checkButton.disabled = false;

    // Gestisce gli eventuali parametri ricevuti dalla pagina ordini.
    const params = new URLSearchParams(window.location.search);
    const pressNumber = params.get("press");
    const moldNumber = params.get("mold");

    if (pressNumber && moldNumber) {
      eseguiVerificaDaParametri(pressNumber, moldNumber);
    } else {
      moldInput.focus();
    }

  } catch (error) {
    console.error(error);

    dataStatus.textContent =
      `Errore nel caricamento: ${error.message}`;

    checkButton.disabled = true;
  }
}

// Seleziona automaticamente pressa e stampo ricevuti nell'URL.
function eseguiVerificaDaParametri(pressNumber, moldNumber) {
  const pressIndex = presses.findIndex(press =>
    normalizzaNumero(press.numero) === normalizzaNumero(pressNumber)
  );

  if (pressIndex === -1) {
    mostraErrore(
      `La pressa ${pressNumber} non è presente nell'archivio.`
    );
    return;
  }

  const press = presses[pressIndex];
  const campata = determinaCampata(press.numero);

  let selectIndex = -1;

  if (campata === "100") selectIndex = 0;
  else if (campata === "200") selectIndex = 1;
  else if (campata === "400") selectIndex = 2;

  if (selectIndex === -1) {
    mostraErrore(
      `La pressa ${pressNumber} non appartiene a una campata riconosciuta.`
    );
    return;
  }

  // Svuota tutti i menu prima di selezionare quello corretto.
  pressSelects.forEach(select => {
    select.value = "";
  });

  pressSelects[selectIndex].value = String(pressIndex);

  moldInput.value = normalizzaNumero(moldNumber);

  // Esegue direttamente la verifica, senza inviare il modulo.
  eseguiVerificaSelezionata(press, moldInput.value);
}

function aggiungiInformazione(label, value) {
  return `
    <div class="info-item">
      <span class="info-label">${escapeHTML(label)}</span>
      <span class="info-value">${escapeHTML(value)}</span>
    </div>
  `;
}

function mostraRisultato(press, mold, result) {
  resultSection.classList.remove("hidden");

  const statusClass = result.compatibile
    ? "status-compatible"
    : "status-incompatible";

  const statusText = result.compatibile
    ? "STAMPO COMPATIBILE"
    : "STAMPO NON COMPATIBILE";

  let html = `
    <div class="result-status ${statusClass}">
      ${statusText}
    </div>
  `;

  if (
    result.incompatibilita.length > 0 ||
    result.avvisi.length > 0
  ) {
    html += `<div class="result-messages">`;

    result.incompatibilita.forEach(message => {
      html += `
        <div class="message error">
          ${escapeHTML(message)}
        </div>
      `;
    });

    result.avvisi.forEach(message => {
      html += `
        <div class="message warning">
          ${escapeHTML(message)}
        </div>
      `;
    });

    html += `</div>`;
  }

  html += `
    <div class="result-block">
      <h3>Controlli di compatibilità</h3>
      <ul class="check-list">
        ${result.controlli.join("")}
      </ul>
    </div>
  `;

  const presseVietate = Array.isArray(mold.presse_vietate)
    ? mold.presse_vietate
    : [];

  const presseDedicate = Array.isArray(mold.presse_dedicate)
    ? mold.presse_dedicate
    : [];

  html += `
    <div class="result-block">
      <h3>Informazioni stampo</h3>

      <div class="info-grid">
        ${aggiungiInformazione("Numero stampo", mold.numero)}
        ${aggiungiInformazione("Versioni macchina", siNo(mold.versioni_macchina))}
        ${aggiungiInformazione("Versioni officina", siNo(mold.versioni_officina))}
        ${aggiungiInformazione("Olio richiesto", siNo(mold.olio))}
        ${aggiungiInformazione("Acqua richiesta", siNo(mold.acqua))}
        ${aggiungiInformazione("Martinetti richiesti", mold.martinetti ?? 0)}
        ${aggiungiInformazione("Presa in fissa", siNo(mold.presa_fissa))}
        ${aggiungiInformazione("Robot richiesto", siNo(mold.robot))}
        ${aggiungiInformazione("Cesoia richiesta", siNo(mold.cesoia))}
        ${aggiungiInformazione(
          "Stampi gemelli",
          mold.stampi_gemelli?.length
            ? mold.stampi_gemelli.join(", ")
            : "Nessuno"
        )}
        ${aggiungiInformazione(
          "Presse vietate",
          presseVietate.length ? presseVietate.join(", ") : "Nessuna"
        )}
        ${aggiungiInformazione(
          "Presse dedicate",
          presseDedicate.length ? presseDedicate.join(", ") : "Nessuna"
        )}
      </div>
    </div>
  `;

  html += `
    <div class="result-block">
      <h3>Informazioni pressa ${escapeHTML(press.numero)}</h3>

      <div class="info-grid">
        ${aggiungiInformazione(
          "Tonnellaggio",
          press.tonnellaggio != null
            ? `${press.tonnellaggio} t`
            : "Non indicato"
        )}
        ${aggiungiInformazione("Robot", siNo(press.robot))}
        ${aggiungiInformazione("Olio", siNo(press.olio))}
        ${aggiungiInformazione("Dosatore", siNo(press.dosatore))}
        ${aggiungiInformazione("Martinetti", press.martinetti ?? 0)}
        ${aggiungiInformazione("Presa in fissa", siNo(press.presa_fissa))}
        ${aggiungiInformazione("Nastrino", siNo(press.nastrino))}
        ${aggiungiInformazione("Cesoia", siNo(press.cesoia))}
        ${aggiungiInformazione(
          "Caratteristiche particolari",
          press.caratteristiche_particolari || "Nessuna"
        )}
      </div>
    </div>
  `;

  resultContent.innerHTML = html;

  resultSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// Esegue la verifica per una pressa e uno stampo già individuati.
function eseguiVerificaSelezionata(press, moldNumber) {
  const mold = molds.find(item =>
    normalizzaNumero(item.numero) === normalizzaNumero(moldNumber)
  );

  if (!mold) {
    mostraErrore(
      `Lo stampo ${moldNumber} non è presente nell’archivio online.`
    );
    return;
  }

  const result = window.eseguiVerificaCompatibilita(press, mold);

  mostraRisultato(press, mold, result);
}

// Verifica quando viene premuto il pulsante.
form.addEventListener("submit", event => {
  event.preventDefault();

  const selectedValues = pressSelects
    .map(select => select.value)
    .filter(value => value !== "");

  if (selectedValues.length === 0) {
    mostraErrore("Seleziona una pressa in una delle tre campate.");
    return;
  }

  if (selectedValues.length > 1) {
    mostraErrore("Seleziona una sola pressa.");
    return;
  }

  const moldNumber = moldInput.value.trim().toUpperCase();

  if (!moldNumber) {
    mostraErrore("Inserisci il numero dello stampo.");
    moldInput.focus();
    return;
  }

  const press = presses[Number(selectedValues[0])];

  eseguiVerificaSelezionata(press, moldNumber);
});

// Avvio dell'applicazione.
caricaDati();

// Registrazione PWA.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js")
      .catch(error => console.error("Service Worker:", error));
  });
}