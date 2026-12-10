const PRESS_URL = "./data/presse.json";

const MOLDS_URL =
  `https://api.jsonbin.io/v3/b/${window.APP_CONFIG.BIN_ID}/latest`;

const ORDERS_URL =
  `https://api.jsonbin.io/v3/b/${window.APP_CONFIG.ORDERS_BIN_ID}`;

const API_HEADERS = {
  "X-Access-Key": window.APP_CONFIG.ACCESS_KEY
};

let presses = [];
let molds = [];
let orders = [];

let editingOrderId = null;
let pendingOrder = null;
let expandedPresses = new Set();

const orderForm = document.getElementById("order-form");
const pressInput = document.getElementById("order-press");
const numberInput = document.getElementById("order-number");
const moldInput = document.getElementById("order-mold");
const quantityInput = document.getElementById("order-quantity");
const cycleInput = document.getElementById("order-cycle");
const materialInput = document.getElementById("order-material");

const formTitle = document.getElementById("form-title");
const saveButton = document.getElementById("save-order-button");
const cancelEditButton = document.getElementById("cancel-edit-button");

const compatibilityResult =
  document.getElementById("compatibility-result");

const pageStatus = document.getElementById("page-status");
const pressTableBody = document.getElementById("press-table-body");
const pressCounter = document.getElementById("press-counter");

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function normalizzaNumero(numero) {
  return String(numero ?? "").trim().toUpperCase();
}

function numeroPressa(pressa) {
  const match = String(pressa).match(/\d+/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

// Ordina gli ordini secondo la posizione impostata.
function ordiniDellaPressa(numero) {
  return orders
    .filter(order =>
      normalizzaNumero(order.pressa) === normalizzaNumero(numero)
    )
    .sort((a, b) => {
      const posA = Number(a.posizione);
      const posB = Number(b.posizione);

      const hasA = Number.isFinite(posA) && posA > 0;
      const hasB = Number.isFinite(posB) && posB > 0;

      if (hasA && hasB) return posA - posB;
      if (hasA) return -1;
      if (hasB) return 1;

      return 0;
    });
}

function prossimaPosizione(numeroPressa) {
  const posizioni = ordiniDellaPressa(numeroPressa)
    .map(order => Number(order.posizione))
    .filter(value => Number.isFinite(value) && value > 0);

  return posizioni.length ? Math.max(...posizioni) + 1 : 1;
}

function creaId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }

  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Converte quantità / ciclo in ore e minuti.
function calcolaTempo(quantita, ciclo) {
  const q = Number(quantita);
  const c = Number(ciclo);

  if (!Number.isFinite(q) || !Number.isFinite(c) || q <= 0 || c <= 0) {
    return "—";
  }

  const minutiTotali = Math.round((q / c) * 60);

  const ore = Math.floor(minutiTotali / 60);
  const minuti = minutiTotali % 60;

  if (ore === 0) {
    return `${minuti} min`;
  }

  if (minuti === 0) {
    return `${ore} h`;
  }

  return `${ore} h ${minuti} min`;
}

// Recupera il risultato di compatibilità di un ordine.
function statoCompatibilita(order) {
  const press = presses.find(item =>
    normalizzaNumero(item.numero) === normalizzaNumero(order.pressa)
  );

  const mold = molds.find(item =>
    normalizzaNumero(item.numero) === normalizzaNumero(order.stampo)
  );

  if (!press || !mold) {
    return {
      stato: "red",
      descrizione: !mold
        ? "Stampo non presente nell'archivio"
        : "Pressa non presente nell'archivio"
    };
  }

  const result = window.eseguiVerificaCompatibilita(press, mold);

  if (!result.compatibile) {
    return {
      stato: "red",
      descrizione: "Incompatibilità: ordine non compatibile"
    };
  }

  if (result.avvisi.length > 0) {
    return {
      stato: "yellow",
      descrizione: "Compatibile con avvisi da verificare"
    };
  }

  return {
    stato: "green",
    descrizione: "Compatibile"
  };
}

// Link alla verifica completa nella pagina principale.
function creaLinkVerifica(pressa, stampo) {
  const params = new URLSearchParams({
    press: String(pressa),
    mold: String(stampo)
  });

  return `./index.html?${params.toString()}`;
}

function creaBollinoCompatibilita(order) {
  const stato = statoCompatibilita(order);

  return `
    <td class="compatibility-cell">
      <a
        class="compatibility-badge ${stato.stato}"
        href="${escapeHTML(creaLinkVerifica(order.pressa, order.stampo))}"
        target="_blank"
        rel="noopener"
        title="${escapeHTML(stato.descrizione)}"
        aria-label="${escapeHTML(stato.descrizione)}"
      ></a>
    </td>
  `;
}

async function leggiBIN(url) {
  const response = await fetch(url, {
    cache: "no-store",
    headers: API_HEADERS
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Errore JSONBin (${response.status}): ${detail}`);
  }

  const payload = await response.json();

  if (!Array.isArray(payload.record)) {
    throw new Error("Il BIN deve contenere direttamente un array.");
  }

  return payload.record;
}

async function caricaDati() {
  try {
    pageStatus.textContent = "Caricamento presse, stampi e ordini...";

    const [pressResponse, moldData, orderData] = await Promise.all([
      fetch(PRESS_URL, { cache: "no-store" }),
      leggiBIN(MOLDS_URL),
      leggiBIN(`${ORDERS_URL}/latest`)
    ]);

    if (!pressResponse.ok) {
      throw new Error("Impossibile leggere presse.json.");
    }

    const pressData = await pressResponse.json();

    if (!Array.isArray(pressData)) {
      throw new Error("La struttura di presse.json non è corretta.");
    }

    presses = pressData;
    molds = moldData;
    orders = orderData;

    presses.sort((a, b) => numeroPressa(a.numero) - numeroPressa(b.numero));

    popolaMenuPresse();
    mostraPresse();

    pageStatus.textContent =
      `Dati caricati: ${presses.length} presse, ${molds.length} stampi e ${orders.length} ordini.`;

  } catch (error) {
    console.error(error);
    pageStatus.textContent = `Errore nel caricamento: ${error.message}`;

    pressTableBody.innerHTML = `
      <tr>
        <td colspan="8" class="empty-cell">
          Impossibile caricare i dati.
        </td>
      </tr>
    `;
  }
}

function popolaMenuPresse() {
  pressInput.innerHTML = `<option value="">Seleziona pressa</option>`;

  presses.forEach(press => {
    const option = document.createElement("option");
    option.value = String(press.numero);
    option.textContent = `Pressa ${press.numero}`;
    pressInput.appendChild(option);
  });
}

function mostraPresse() {
  pressTableBody.innerHTML = "";

  pressCounter.textContent =
    `${presses.length} presse · ${orders.length} ordini`;

  if (presses.length === 0) {
    pressTableBody.innerHTML = `
      <tr>
        <td colspan="8" class="empty-cell">
          Nessuna pressa presente.
        </td>
      </tr>
    `;
    return;
  }

  presses.forEach(press => {
    const pressOrders = ordiniDellaPressa(press.numero);
    const isExpanded = expandedPresses.has(String(press.numero));

    const firstOrder = pressOrders[0];

    let mainRow = "";

    if (firstOrder) {
      mainRow = `
        <tr class="press-row">
          <td>
            <button
              type="button"
              class="press-number-button"
              data-action="toggle"
              data-press="${escapeHTML(press.numero)}"
            >
              ${isExpanded ? "▼" : "▶"} ${escapeHTML(press.numero)}
            </button>
          </td>

          <td>${escapeHTML(firstOrder.ordine)}</td>
          <td>${escapeHTML(firstOrder.stampo)}</td>
          <td>${escapeHTML(firstOrder.quantita)} pz</td>
          <td>${escapeHTML(firstOrder.ciclo)} pz/h</td>
          <td>${calcolaTempo(firstOrder.quantita, firstOrder.ciclo)}</td>
          <td>${escapeHTML(firstOrder.materiale)}</td>
          <td>${pressOrders.length} ord.</td>
        </tr>
      `;
    } else {
      mainRow = `
        <tr class="press-row">
          <td>
            <button
              type="button"
              class="press-number-button"
              data-action="toggle"
              data-press="${escapeHTML(press.numero)}"
            >
              ${isExpanded ? "▼" : "▶"} ${escapeHTML(press.numero)}
            </button>
          </td>

          <td colspan="6" class="press-empty">
            Nessun ordine programmato
          </td>

          <td>0 ord.</td>
        </tr>
      `;
    }

    pressTableBody.insertAdjacentHTML("beforeend", mainRow);

    if (isExpanded) {
      pressTableBody.insertAdjacentHTML(
        "beforeend",
        creaRigaDettaglio(press, pressOrders)
      );
    }
  });
}

function creaRigaDettaglio(press, pressOrders) {
  let rows = "";

  if (pressOrders.length === 0) {
    rows = `
      <tr>
        <td colspan="9" class="empty-cell">
          Nessun ordine presente su questa pressa.
        </td>
      </tr>
    `;
  } else {
    pressOrders.forEach(order => {
      const posizione = Number(order.posizione);
      const posizioneValida = Number.isFinite(posizione) && posizione > 0;

      const duplicata = posizioneValida &&
        pressOrders.filter(item =>
          Number(item.posizione) === posizione
        ).length > 1;

      rows += `
        <tr>
          <td>
            <input
              class="position-input"
              type="number"
              min="1"
              step="1"
              value="${posizioneValida ? escapeHTML(posizione) : ""}"
              placeholder="-"
              data-action="position"
              data-id="${escapeHTML(order.id)}"
              aria-label="Posizione ordine ${escapeHTML(order.ordine)}"
            >

            ${duplicata
              ? `<span class="order-error">Posizione duplicata</span>`
              : ""}
          </td>

          <td>${escapeHTML(order.ordine)}</td>
          <td>${escapeHTML(order.stampo)}</td>
          <td>${escapeHTML(order.quantita)} pz</td>
          <td>${escapeHTML(order.ciclo)} pz/h</td>
          <td>${calcolaTempo(order.quantita, order.ciclo)}</td>
          <td>${escapeHTML(order.materiale)}</td>

          <td>
            <div class="order-actions">
              <button
                type="button"
                class="small-button"
                data-action="edit"
                data-id="${escapeHTML(order.id)}"
              >
                Modifica
              </button>

              <button
                type="button"
                class="small-button delete-button"
                data-action="delete"
                data-id="${escapeHTML(order.id)}"
              >
                Elimina
              </button>
            </div>
          </td>

          ${creaBollinoCompatibilita(order)}
        </tr>
      `;
    });
  }

  return `
    <tr class="detail-row">
      <td colspan="8">
        <div class="detail-container">

          <h3>Ordini della pressa ${escapeHTML(press.numero)}</h3>

          <div class="table-wrapper">
            <table class="detail-table">
              <thead>
                <tr>
                  <th>Pos.</th>
                  <th>Ordine</th>
                  <th>Stampo</th>
                  <th>Quantità</th>
                  <th>Ciclo</th>
                  <th>Tempo</th>
                  <th>Materiale</th>
                  <th>Azioni</th>
                  <th>Compatibilità</th>
                </tr>
              </thead>

              <tbody>
                ${rows}
              </tbody>
            </table>
          </div>

          <div class="compatibility-legend">
            <span class="legend-item">
              <span class="legend-dot green"></span>
              Compatibile
            </span>

            <span class="legend-item">
              <span class="legend-dot yellow"></span>
              Compatibile con avvisi
            </span>

            <span class="legend-item">
              <span class="legend-dot red"></span>
              Non compatibile
            </span>
          </div>

        </div>
      </td>
    </tr>
  `;
}

function leggiDatiDalForm() {
  return {
    pressa: pressInput.value,
    ordine: numberInput.value.trim().toUpperCase(),
    stampo: moldInput.value.trim().toUpperCase(),
    quantita: Number(quantityInput.value),
    ciclo: Number(cycleInput.value),
    materiale: materialInput.value.trim().toUpperCase()
  };
}

function validaOrdine(order) {
  if (!order.pressa) return "Seleziona una pressa.";
  if (!order.ordine) return "Inserisci il numero ordine.";
  if (!order.stampo) return "Inserisci il numero stampo.";

  if (!Number.isInteger(order.quantita) || order.quantita <= 0) {
    return "Inserisci una quantità valida.";
  }

  if (!Number.isFinite(order.ciclo) || order.ciclo <= 0) {
    return "Inserisci un ciclo di produzione valido.";
  }

  if (!order.materiale) return "Inserisci il codice materiale.";

  return null;
}

function mostraEsitoCompatibilita(pressa, stampo, result) {
  compatibilityResult.classList.remove("hidden");

  let html = "";

  if (!result.compatibile) {
    html += `
      <h3 class="error-text">Ordine non inserito: incompatibilità</h3>
    `;

    result.incompatibilita.forEach(message => {
      html += `<p class="error-text">${escapeHTML(message)}</p>`;
    });

  } else if (result.avvisi.length > 0) {
    html += `
      <h3 class="warning-text">Attenzione: sono presenti avvisi</h3>
    `;

    result.avvisi.forEach(message => {
      html += `<p class="warning-text">${escapeHTML(message)}</p>`;
    });

  } else {
    html += `
      <h3 class="success-text">Compatibilità verificata</h3>
      <p class="success-text">
        Nessuna incompatibilità o avvertenza rilevata.
      </p>
    `;
  }

  if (result.incompatibilita.length > 0 || result.avvisi.length > 0) {
    html += `
      <p>
        <a
          href="${escapeHTML(creaLinkVerifica(pressa, stampo))}"
          target="_blank"
          rel="noopener"
        >
          Apri la verifica completa di questa pressa e di questo stampo
        </a>
      </p>
    `;
  }

  if (result.compatibile && result.avvisi.length > 0) {
    html += `
      <button
        type="button"
        id="confirm-order-button"
        class="confirm-button"
      >
        CONFERMA INSERIMENTO ORDINE
      </button>
    `;
  }

  compatibilityResult.innerHTML = html;
}

function preparaSalvataggio(order) {
  const error = validaOrdine(order);

  if (error) {
    compatibilityResult.classList.remove("hidden");
    compatibilityResult.innerHTML = `
      <p class="error-text">${escapeHTML(error)}</p>
    `;
    return;
  }

  const press = presses.find(item =>
    normalizzaNumero(item.numero) === normalizzaNumero(order.pressa)
  );

  const mold = molds.find(item =>
    normalizzaNumero(item.numero) === normalizzaNumero(order.stampo)
  );

  if (!press) {
    mostraErroreCompatibilita("La pressa selezionata non esiste nell'archivio.");
    return;
  }

  if (!mold) {
    mostraErroreCompatibilita(
      `Lo stampo ${order.stampo} non è presente nell'archivio stampi.`
    );
    return;
  }

  const result = window.eseguiVerificaCompatibilita(press, mold);

  mostraEsitoCompatibilita(press.numero, mold.numero, result);

  if (!result.compatibile) {
    pendingOrder = null;
    return;
  }

  pendingOrder = order;

  if (result.avvisi.length === 0) {
    salvaOrdineConfermato();
  }
}

function mostraErroreCompatibilita(message) {
  compatibilityResult.classList.remove("hidden");

  compatibilityResult.innerHTML = `
    <h3 class="error-text">Impossibile procedere</h3>
    <p class="error-text">${escapeHTML(message)}</p>
  `;

  pendingOrder = null;
}

async function aggiornaOrdiniRemoti(mutator) {
  const latestOrders = await leggiBIN(`${ORDERS_URL}/latest`);
  const updatedOrders = mutator([...latestOrders]);

  const response = await fetch(ORDERS_URL, {
    method: "PUT",
    headers: {
      ...API_HEADERS,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(updatedOrders)
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Errore salvataggio JSONBin (${response.status}): ${detail}`);
  }

  orders = updatedOrders;
  mostraPresse();

  pageStatus.textContent =
    `Archivio aggiornato: ${orders.length} ordini.`;
}

async function salvaOrdineConfermato() {
  if (!pendingOrder) return;

  saveButton.disabled = true;
  pageStatus.textContent = "Salvataggio ordine...";

  try {
    const orderToSave = { ...pendingOrder };

    await aggiornaOrdiniRemoti(currentOrders => {
      const existingIndex = currentOrders.findIndex(
        item => item.id === orderToSave.id
      );

      if (existingIndex >= 0) {
        currentOrders[existingIndex] = orderToSave;
      } else {
        currentOrders.push(orderToSave);
      }

      return currentOrders;
    });

    // Non espande automaticamente la pressa.
    // Mantiene esattamente lo stato di apertura scelto dall'utente.
    resetForm();
    mostraPresse();

    compatibilityResult.classList.add("hidden");
    pendingOrder = null;

    pageStatus.textContent = "Ordine salvato correttamente.";

  } catch (error) {
    console.error(error);
    pageStatus.textContent = `Errore durante il salvataggio: ${error.message}`;
  } finally {
    saveButton.disabled = false;
  }
}

orderForm.addEventListener("submit", event => {
  event.preventDefault();

  const formData = leggiDatiDalForm();

  let posizione = null;
  let id = creaId();

  if (editingOrderId) {
    const existing = orders.find(item => item.id === editingOrderId);

    if (existing) {
      id = existing.id;

      const stessaPressa =
        normalizzaNumero(existing.pressa) === normalizzaNumero(formData.pressa);

      posizione = stessaPressa
        ? existing.posizione ?? null
        : prossimaPosizione(formData.pressa);
    }
  } else {
    posizione = prossimaPosizione(formData.pressa);
  }

  const order = {
    id,
    ...formData,
    posizione
  };

  preparaSalvataggio(order);
});

compatibilityResult.addEventListener("click", event => {
  if (event.target.id === "confirm-order-button") {
    salvaOrdineConfermato();
  }
});

cancelEditButton.addEventListener("click", () => {
  resetForm();
});

function resetForm() {
  orderForm.reset();

  editingOrderId = null;
  pendingOrder = null;

  formTitle.textContent = "Inserimento nuovo ordine";
  saveButton.textContent = "INSERISCI ORDINE";

  cancelEditButton.classList.add("hidden");
  compatibilityResult.classList.add("hidden");
}

function modificaOrdine(id) {
  const order = orders.find(item => item.id === id);
  if (!order) return;

  editingOrderId = id;

  pressInput.value = String(order.pressa);
  numberInput.value = order.ordine;
  moldInput.value = order.stampo;
  quantityInput.value = order.quantita;
  cycleInput.value = order.ciclo;
  materialInput.value = order.materiale;

  formTitle.textContent = `Modifica ordine ${order.ordine}`;
  saveButton.textContent = "SALVA MODIFICHE";

  cancelEditButton.classList.remove("hidden");
  compatibilityResult.classList.add("hidden");

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

async function eliminaOrdine(id) {
  const order = orders.find(item => item.id === id);
  if (!order) return;

  const conferma = confirm(
    `Vuoi eliminare l'ordine ${order.ordine} dalla pressa ${order.pressa}?`
  );

  if (!conferma) return;

  pageStatus.textContent = "Eliminazione ordine...";

  try {
    await aggiornaOrdiniRemoti(currentOrders =>
      currentOrders.filter(item => item.id !== id)
    );

    pageStatus.textContent = "Ordine eliminato.";

    if (editingOrderId === id) {
      resetForm();
    }

  } catch (error) {
    console.error(error);
    pageStatus.textContent = `Errore durante l'eliminazione: ${error.message}`;
  }
}

async function modificaPosizione(id, value) {
  const order = orders.find(item => item.id === id);
  if (!order) return;

  const posizione = value === "" ? null : Number(value);

  if (
    posizione !== null &&
    (!Number.isInteger(posizione) || posizione < 1)
  ) {
    pageStatus.textContent =
      "La posizione deve essere un numero intero maggiore di zero.";

    mostraPresse();
    return;
  }

  if (posizione !== null) {
    const duplicata = orders.some(item =>
      item.id !== id &&
      normalizzaNumero(item.pressa) === normalizzaNumero(order.pressa) &&
      Number(item.posizione) === posizione
    );

    if (duplicata) {
      pageStatus.textContent =
        `Attenzione: la posizione ${posizione} è già utilizzata sulla pressa ${order.pressa}.`;

      mostraPresse();
      return;
    }
  }

  pageStatus.textContent = "Aggiornamento posizione...";

  try {
    await aggiornaOrdiniRemoti(currentOrders => {
      const target = currentOrders.find(item => item.id === id);

      if (target) {
        target.posizione = posizione;
      }

      return currentOrders;
    });

    pageStatus.textContent = "Posizione aggiornata.";

  } catch (error) {
    console.error(error);
    pageStatus.textContent =
      `Errore aggiornamento posizione: ${error.message}`;
  }
}

pressTableBody.addEventListener("click", event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const action = button.dataset.action;

  if (action === "toggle") {
    const press = button.dataset.press;

    if (expandedPresses.has(String(press))) {
      expandedPresses.delete(String(press));
    } else {
      expandedPresses.add(String(press));
    }

    mostraPresse();
  }

  if (action === "edit") {
    modificaOrdine(button.dataset.id);
  }

  if (action === "delete") {
    eliminaOrdine(button.dataset.id);
  }
});

pressTableBody.addEventListener("change", event => {
  const input = event.target.closest('input[data-action="position"]');
  if (!input) return;

  modificaPosizione(input.dataset.id, input.value);
});

// Avvio.
caricaDati();