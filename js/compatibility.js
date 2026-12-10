// Verifica condivisa della compatibilità pressa / stampo.

function normalizzaNumero(numero) {
  return String(numero ?? "").trim().toUpperCase();
}

function escapeCompatibilityHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function aggiungiControllo(testo, tipo) {
  const simboli = {
    ok: "✓",
    fail: "✕",
    warning: "⚠",
    info: "•"
  };

  return `
    <li class="check-${tipo}">
      ${simboli[tipo]} ${escapeCompatibilityHTML(testo)}
    </li>
  `;
}

function eseguiVerificaCompatibilita(press, mold) {
  const incompatibilita = [];
  const avvisi = [];
  const controlli = [];

  // ROBOT: requisito obbligatorio.
  if (mold.robot === true && press.robot !== true) {
    incompatibilita.push(
      "Lo stampo richiede il robot, ma la pressa non ne è provvista."
    );

    controlli.push(
      aggiungiControllo("Robot: non disponibile sulla pressa", "fail")
    );
  } else {
    controlli.push(
      aggiungiControllo("Robot: compatibile", "ok")
    );
  }

  // CESOIA: requisito obbligatorio.
  if (mold.cesoia === true && press.cesoia !== true) {
    incompatibilita.push(
      "Lo stampo richiede la cesoia, ma la pressa non ne è provvista."
    );

    controlli.push(
      aggiungiControllo("Cesoia: non disponibile sulla pressa", "fail")
    );
  } else {
    controlli.push(
      aggiungiControllo("Cesoia: compatibile", "ok")
    );
  }

  // PRESA IN FISSA: requisito obbligatorio.
  if (mold.presa_fissa === true && press.presa_fissa !== true) {
    incompatibilita.push(
      "Lo stampo richiede la presa in fissa, ma la pressa non la permette."
    );

    controlli.push(
      aggiungiControllo("Presa in fissa: non disponibile", "fail")
    );
  } else {
    controlli.push(
      aggiungiControllo("Presa in fissa: compatibile", "ok")
    );
  }

  const numeroPressa = normalizzaNumero(press.numero);

  // PRESSE VIETATE.
  const presseVietate = Array.isArray(mold.presse_vietate)
    ? mold.presse_vietate
    : [];

  const pressaVietata = presseVietate.some(numero =>
    normalizzaNumero(numero) === numeroPressa
  );

  if (pressaVietata) {
    incompatibilita.push(
      `La pressa ${press.numero} è tra quelle vietate per questo stampo.`
    );

    controlli.push(
      aggiungiControllo(
        `Pressa ${press.numero}: utilizzo vietato per questo stampo`,
        "fail"
      )
    );
  } else {
    controlli.push(
      aggiungiControllo(
        "Presse vietate: nessuna limitazione per questa pressa",
        "ok"
      )
    );
  }

  // PRESSE DEDICATE: avviso, non vincolo.
  const presseDedicate = Array.isArray(mold.presse_dedicate)
    ? mold.presse_dedicate
    : [];

  const pressaDedicata = presseDedicate.some(numero =>
    normalizzaNumero(numero) === numeroPressa
  );

  if (presseDedicate.length > 0 && !pressaDedicata) {
    avvisi.push(
      `La pressa ${press.numero} non è tra quelle dedicate a questo stampo. Le presse normalmente utilizzate sono: ${presseDedicate.join(", ")}.`
    );

    controlli.push(
      aggiungiControllo("Pressa non dedicata: verificare la scelta", "warning")
    );
  } else if (pressaDedicata) {
    controlli.push(
      aggiungiControllo("Pressa selezionata tra quelle dedicate", "ok")
    );
  } else {
    controlli.push(
      aggiungiControllo("Presse dedicate: nessuna indicata", "ok")
    );
  }

  // OLIO: avviso, non incompatibilità.
  if (mold.olio === true && press.olio !== true) {
    avvisi.push(
      "Lo stampo richiede i martinetti ma la pressa non li ha. Verificare se è possibile montare lo stampo su una pressa con martinetti integrati."
    );

    controlli.push(
      aggiungiControllo("Olio: da verificare", "warning")
    );
  } else {
    controlli.push(
      aggiungiControllo("Olio: disponibile o non necessario", "ok")
    );
  }

  // ACQUA: avviso, non incompatibilità.
  if (mold.acqua === true && press.dosatore !== true) {
    avvisi.push(
      "Lo stampo richiede acqua, ma la pressa non dispone di dosatore. Verificare la possibilità di utilizzo."
    );

    controlli.push(
      aggiungiControllo("Acqua / dosatore: da verificare", "warning")
    );
  } else {
    controlli.push(
      aggiungiControllo("Acqua / dosatore: disponibile o non necessario", "ok")
    );
  }

  // MARTINETTI: quantità insufficiente = avviso.
  const martinettiRichiesti = Number(mold.martinetti) || 0;
  const martinettiDisponibili = Number(press.martinetti) || 0;

  if (martinettiRichiesti > martinettiDisponibili) {
    avvisi.push(
      `Lo stampo richiede ${martinettiRichiesti} martinetti, mentre la pressa ne dispone di ${martinettiDisponibili}. Verificare se è possibile il montaggio su una pressa con martinetti integrati.`
    );

    controlli.push(
      aggiungiControllo("Martinetti: quantità da verificare", "warning")
    );
  } else {
    controlli.push(
      aggiungiControllo("Martinetti: quantità sufficiente", "ok")
    );
  }

  // STAMPI GEMELLI: solo avviso.
  const gemelli = Array.isArray(mold.stampi_gemelli)
    ? mold.stampi_gemelli
    : [];

  if (gemelli.length > 0) {
    avvisi.push(
      `Lo stampo ha stampi gemelli (${gemelli.join(", ")}). Verificare se sono già presenti su altre presse.`
    );

    controlli.push(
      aggiungiControllo("Stampi gemelli: controllo necessario", "warning")
    );
  } else {
    controlli.push(
      aggiungiControllo("Stampi gemelli: nessuno indicato", "ok")
    );
  }

  return {
    compatibile: incompatibilita.length === 0,
    incompatibilita,
    avvisi,
    controlli
  };
}

// Rende disponibile la funzione a entrambe le pagine.
window.eseguiVerificaCompatibilita = eseguiVerificaCompatibilita;
window.normalizzaNumero = normalizzaNumero;