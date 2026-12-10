const API_URL = `https://api.jsonbin.io/v3/b/${window.APP_CONFIG.BIN_ID}`;

const API_HEADERS = {
  "X-Access-Key": window.APP_CONFIG.ACCESS_KEY
};

let molds = [];
let editingOriginalNumber = null;

const form = document.getElementById("mold-form");
const list = document.getElementById("mold-list");
const searchInput = document.getElementById("search-mold");
const statusText = document.getElementById("connection-status");
const countText = document.getElementById("mold-count");
const message = document.getElementById("form-message");
const saveButton = document.getElementById("save-button");
const deleteButton = document.getElementById("delete-button");
const numberInput = document.getElementById("numero");

const oilCheckbox = document.getElementById("olio");
const martinettiSelect = document.getElementById("martinetti");
const martinettiContainer = document.getElementById("martinetti-container");

// Normalizza i valori testuali.
function norm(value) {
  return String(value ?? "").trim().toUpperCase();
}

// Trasforma i campi con più valori in array.
function splitList(value) {
  return [...new Set(
    String(value ?? "")
      .split(/[,;\n]+/)
      .map(item => item.trim())
      .filter(Boolean)
  )];
}

function setMessage(text, type = "") {
  message.textContent = text;
  message.className = `form-message ${type}`;
}

function getArrayFromPayload(payload) {
  if (!Array.isArray(payload.record)) {
    throw new Error(
      "Il contenuto del BIN non è un array di stampi. Controlla il record su JSONBin."
    );
  }

  return payload.record;
}

// Legge sempre l'ultima versione dell'archivio.
async function readLatestMolds() {
  const response = await fetch(`${API_URL}/latest`, {
    method: "GET",
    cache: "no-store",
    headers: API_HEADERS
  });

  if (!response.ok) {
    const detail = await response.text();

    throw new Error(
      `Lettura JSONBin non riuscita (${response.status}): ${detail}`
    );
  }

  return getArrayFromPayload(await response.json());
}

// Salva su JSONBin. Non utilizza il Versioning, non disponibile nel piano Free.
async function writeMolds(updatedMolds) {
  const response = await fetch(API_URL, {
    method: "PUT",
    headers: {
      ...API_HEADERS,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(updatedMolds)
  });

  if (!response.ok) {
    const detail = await response.text();

    throw new Error(
      `Salvataggio JSONBin non riuscito (${response.status}): ${detail}`
    );
  }

  return getArrayFromPayload(await response.json());
}

// Prima di ogni modifica rilegge l'archivio online.
async function updateRemote(mutator) {
  const latest = await readLatestMolds();
  const updated = mutator([...latest]);

  molds = await writeMolds(updated);

  renderList();
  updateCount();
}

function updateCount() {
  countText.textContent = `${molds.length} stampi in archivio`;
}

// Mostra o nasconde il menu martinetti in base alla selezione Olio.
function updateMartinettiVisibility() {
  const oilRequired = oilCheckbox.checked;

  martinettiContainer.hidden = !oilRequired;

  // Senza olio i martinetti non sono richiesti.
  if (!oilRequired) {
    martinettiSelect.value = "0";
  }
}

// Visualizza l'elenco degli stampi.
function renderList() {
  const query = norm(searchInput.value);

  const filtered = molds
    .filter(mold => norm(mold.numero).includes(query))
    .sort((a, b) =>
      norm(a.numero).localeCompare(norm(b.numero), "it")
    );

  if (!filtered.length) {
    list.innerHTML = `
      <p class="empty">
        ${molds.length
          ? "Nessuno stampo trovato."
          : "Archivio vuoto. Inserisci il primo stampo."
        }
      </p>
    `;

    return;
  }

  list.innerHTML = filtered.map(mold => {
    const active =
      editingOriginalNumber !== null &&
      norm(mold.numero) === norm(editingOriginalNumber);

    return `
      <button
        type="button"
        class="mold-item ${active ? "active" : ""}"
        data-number="${encodeURIComponent(mold.numero)}"
      >
        <strong>${escapeHTML(mold.numero)}</strong>
        <small>
          ${mold.presse_vietate?.length || 0} vietate ·
          ${mold.presse_dedicate?.length || 0} dedicate
        </small>
      </button>
    `;
  }).join("");

  list.querySelectorAll(".mold-item").forEach(button => {
    button.addEventListener("click", () => {
      const number = decodeURIComponent(button.dataset.number);

      const mold = molds.find(
        item => norm(item.numero) === norm(number)
      );

      if (mold) {
        loadIntoForm(mold);

        // Dopo aver scelto uno stampo, richiude l'archivio.
        document.querySelector(".archive-panel").open = false;
      }
    });
  });
}

// Protegge i numeri visualizzati nell'HTML.
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// Pulisce il modulo e prepara un nuovo inserimento.
function resetForm() {
  form.reset();

  editingOriginalNumber = null;

  // Robot selezionato automaticamente per i nuovi stampi.
  document.getElementById("robot").checked = true;

  // Martinetti a zero come valore iniziale.
  martinettiSelect.value = "0";

  // Nasconde il menu perché Olio non è selezionato.
  updateMartinettiVisibility();

  document.getElementById("form-title").textContent = "Nuovo stampo";
  document.getElementById("edit-indicator").textContent = "NUOVO";

  saveButton.textContent = "Salva stampo";
  deleteButton.disabled = true;

  setMessage("");
  renderList();
}

// Carica uno stampo esistente nel modulo.
function loadIntoForm(mold) {
  editingOriginalNumber = mold.numero;

  numberInput.value = norm(mold.numero);

  [
    "versioni_macchina",
    "versioni_officina",
    "robot",
    "cesoia",
    "olio",
    "acqua",
    "presa_fissa"
  ].forEach(key => {
    document.getElementById(key).checked = mold[key] === true;
  });

  // Se lo stampo non richiede olio, i martinetti sono zero.
  // Se richiede olio, recupera il valore salvato.
  martinettiSelect.value = oilCheckbox.checked
    ? String(mold.martinetti ?? 0)
    : "0";

  updateMartinettiVisibility();

  document.getElementById("stampi_gemelli").value =
    (mold.stampi_gemelli || []).join(", ");

  document.getElementById("presse_vietate").value =
    (mold.presse_vietate || []).join(", ");

  document.getElementById("presse_dedicate").value =
    (mold.presse_dedicate || []).join(", ");

  document.getElementById("form-title").textContent =
    `Modifica ${mold.numero}`;

  document.getElementById("edit-indicator").textContent = "MODIFICA";

  saveButton.textContent = "Salva modifiche";
  deleteButton.disabled = false;

  setMessage("");
  renderList();

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

// Legge i valori del modulo.
function readForm() {
  const numero = norm(numberInput.value);

  return {
    numero,

    versioni_macchina:
      document.getElementById("versioni_macchina").checked,

    versioni_officina:
      document.getElementById("versioni_officina").checked,

    robot:
      document.getElementById("robot").checked,

    cesoia:
      document.getElementById("cesoia").checked,

    olio:
      oilCheckbox.checked,

    acqua:
      document.getElementById("acqua").checked,

    // Se Olio non è selezionato, salva sempre zero.
    martinetti: oilCheckbox.checked
      ? Number(martinettiSelect.value)
      : 0,

    presa_fissa:
      document.getElementById("presa_fissa").checked,

    stampi_gemelli:
      splitList(document.getElementById("stampi_gemelli").value)
        .map(item => item.toUpperCase()),

    presse_vietate:
      splitList(document.getElementById("presse_vietate").value),

    presse_dedicate:
      splitList(document.getElementById("presse_dedicate").value)
  };
}

// Trasforma immediatamente in maiuscolo ciò che viene digitato o incollato.
numberInput.addEventListener("input", () => {
  const start = numberInput.selectionStart;
  const end = numberInput.selectionEnd;

  const upper = numberInput.value.toUpperCase();

  if (numberInput.value !== upper) {
    numberInput.value = upper;
    numberInput.setSelectionRange(start, end);
  }
});

// Quando cambia la selezione Olio, aggiorna il menu martinetti.
oilCheckbox.addEventListener("change", updateMartinettiVisibility);

// SALVATAGGIO NUOVO STAMPO O MODIFICA.
form.addEventListener("submit", async event => {
  event.preventDefault();

  const mold = readForm();

  if (!mold.numero) {
    setMessage("Inserisci il numero dello stampo.", "error");
    numberInput.focus();
    return;
  }

  saveButton.disabled = true;
  deleteButton.disabled = true;

  setMessage("Salvataggio in corso...");

  try {
    await updateRemote(latest => {
      const oldIndex = editingOriginalNumber === null
        ? -1
        : latest.findIndex(item =>
            norm(item.numero) === norm(editingOriginalNumber)
          );

      const duplicateIndex = latest.findIndex(item =>
        norm(item.numero) === norm(mold.numero)
      );

      if (
        duplicateIndex !== -1 &&
        duplicateIndex !== oldIndex
      ) {
        throw new Error(
          `Esiste già uno stampo con numero ${mold.numero}.`
        );
      }

      if (oldIndex === -1) {
        latest.push(mold);
      } else {
        latest[oldIndex] = mold;
      }

      return latest;
    });

    // Dopo il salvataggio pulisce completamente il modulo.
    resetForm();

    setMessage(
      "Stampo salvato correttamente su JSONBin. Puoi inserire il successivo.",
      "success"
    );

    statusText.textContent =
      "Collegato a JSONBin · archivio aggiornato";

    numberInput.focus();

  } catch (error) {
    console.error(error);
    setMessage(error.message, "error");

  } finally {
    saveButton.disabled = false;
    deleteButton.disabled = editingOriginalNumber === null;
  }
});

// ELIMINAZIONE STAMPO.
deleteButton.addEventListener("click", async () => {
  if (editingOriginalNumber === null) return;

  const numberToDelete = editingOriginalNumber;

  if (!confirm(
    `Vuoi eliminare definitivamente lo stampo ${numberToDelete} dall'archivio?`
  )) {
    return;
  }

  deleteButton.disabled = true;
  saveButton.disabled = true;

  setMessage("Eliminazione in corso...");

  try {
    await updateRemote(latest =>
      latest.filter(
        item => norm(item.numero) !== norm(numberToDelete)
      )
    );

    resetForm();

    setMessage(
      `Stampo ${numberToDelete} eliminato.`,
      "success"
    );

    statusText.textContent =
      "Collegato a JSONBin · archivio aggiornato";

  } catch (error) {
    console.error(error);
    setMessage(error.message, "error");

  } finally {
    saveButton.disabled = false;
    deleteButton.disabled = editingOriginalNumber === null;
  }
});

// PULSANTE NUOVO STAMPO.
document.getElementById("new-button").addEventListener("click", () => {
  resetForm();
  numberInput.focus();

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
});

// PULSANTE ANNULLA / NUOVO.
document.getElementById("cancel-button").addEventListener("click", () => {
  resetForm();
  numberInput.focus();
});

// RICERCA STAMPO.
searchInput.addEventListener("input", renderList);

// ESPORTAZIONE JSON.
document.getElementById("export-button").addEventListener("click", () => {
  const blob = new Blob(
    [JSON.stringify(molds, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "stampi-backup.json";
  link.click();

  URL.revokeObjectURL(url);
});

// IMPORTAZIONE JSON.
document.getElementById("import-file").addEventListener("change", async event => {
  const file = event.target.files?.[0];

  if (!file) return;

  try {
    const imported = JSON.parse(await file.text());

    if (!Array.isArray(imported)) {
      throw new Error(
        "Il file deve contenere un array JSON di stampi."
      );
    }

    const seen = new Set();

    for (const mold of imported) {
      if (!mold.numero) {
        throw new Error(
          "Un elemento importato non ha il campo numero."
        );
      }

      // Normalizza i numeri stampo importati.
      mold.numero = norm(mold.numero);

      if (Array.isArray(mold.stampi_gemelli)) {
        mold.stampi_gemelli =
          mold.stampi_gemelli.map(item => norm(item));
      }

      const key = norm(mold.numero);

      if (seen.has(key)) {
        throw new Error(
          `Numero stampo duplicato nel file: ${mold.numero}`
        );
      }

      seen.add(key);
    }

    if (!confirm(
      `Stai per sostituire l'intero archivio con ${imported.length} stampi. Continuare?`
    )) {
      event.target.value = "";
      return;
    }

    setMessage("Importazione in corso...");

    await updateRemote(() => imported);

    resetForm();

    setMessage(
      `Importati ${molds.length} stampi correttamente.`,
      "success"
    );

    statusText.textContent =
      "Collegato a JSONBin · archivio aggiornato";

  } catch (error) {
    setMessage(error.message, "error");

  } finally {
    event.target.value = "";
  }
});

// CARICAMENTO INIZIALE.
async function init() {
  // Imposta subito lo stato iniziale del menu martinetti.
  resetForm();

  try {
    molds = await readLatestMolds();

    statusText.textContent =
      "Collegato a JSONBin · archivio caricato";

    renderList();
    updateCount();

  } catch (error) {
    console.error(error);

    statusText.textContent =
      `Errore di collegamento: ${error.message}`;

    list.innerHTML = `
      <p class="empty">
        Impossibile caricare l'archivio.
        Controlla BIN ID, Access Key e permessi Read.
      </p>
    `;
  }
}

init();