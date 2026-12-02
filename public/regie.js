const $ = (s) => document.querySelector(s);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pin = localStorage.fwpin || '';
let S = null;
let art = 'abstimmung';
const alt = {};

// Geführter Ablauf: Claudes Vorschlag für die nächste Frage steht auf der Bühne
let vor = null;
let laedt = false;
let vorFehler = '';
let fuehrung = localStorage.fwfuehrung !== '0';

// Nur neu zeichnen, wenn sich etwas geändert hat – sonst springen Auswahl und Scrollposition
function set(sel, html) {
  if (alt[sel] !== html) { alt[sel] = html; $(sel).innerHTML = html; }
}

async function api(pfad, body) {
  const res = await fetch(`/api/regie/${pfad}${body ? '' : `?t=${Date.now()}`}`, {
    cache: 'no-store',
    method: body ? 'POST' : 'GET',
    headers: { 'x-regie-pin': pin, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 429) {
    $('#pinbox').hidden = false;
    $('#pinfehler').textContent = data.message || '';
    pin = ''; // erst nach neuer Eingabe wieder anfragen, sonst sperrt die Fehlversuchs-Bremse
    throw new Error('PIN');
  }
  if (!res.ok) throw new Error(data.message || `Fehler ${res.status}`);
  return data;
}

function balken(r) {
  const max = Math.max(1, ...r.optionen.map((o) => o.n));
  return `<div class="balken">${r.optionen.map((o) => `
    <div class="zeile ${r.gewinner === o.id ? 'sieger' : ''}">
      <i style="width:${(o.n / max) * 100}%"></i>
      <span>${h(o.text)}${o.schwer ? ` <em class="warn" title="${h(o.schwer)}">⚠ aufwendig</em>` : ''}</span>
      <span><b>${o.n}</b>${r.offen ? ` <button class="klein" data-act="nimm" data-id="${o.id}">übernehmen</button>` : ''}</span>
    </div>`).join('')}</div>`;
}

function zeichne() {
  const r = S.runde;
  const schritt = S.schritte[S.schritt];
  set('#titel', h(S.titel));
  set('#leute', `${S.teilnehmer} Handys verbunden`);
  set('#url', h(S.url.replace(/^https?:\/\//, '')));
  set('#urlgross', h(S.url.replace(/^https?:\/\//, '')));
  set('#schritte', S.schritte.map((s, i) => `<button data-act="schritt" data-n="${i}" class="${i === S.schritt ? 'an' : i < S.schritt ? 'alt' : ''}"><span>${i + 1}</span>${h(s.name)}<small>${s.soll}</small></button>`).join(''));

  const st = S.stand;
  const jetzt = uhr();
  const kopf = `<p class="ziel"><b>Schritt ${S.schritt + 1}: ${h(schritt.name)}</b> – ${h(schritt.ziel)}</p>
    ${schritt.erklaer?.length ? `<p class="erklaer"><span>Erklärt:</span>${schritt.erklaer.map((e) => `<a href="${e.href}" target="_blank">${h(e.titel)} →</a>`).join('')}</p>` : ''}
    <p class="stand"><span>${st.fertig ? `Alle ${st.gesamt} Entscheidungen getroffen ✓` : `Entscheidung ${Math.min(st.gefuellt + 1, st.gesamt)} von ${st.gesamt}`}</span>
    <span class="${jetzt > schritt.soll ? 'ueber' : ''}">Soll-Ende ${schritt.soll} · jetzt ${jetzt}</span></p>`;
  const e = S.entscheidungen.at(-1);
  const letzte = e ? `<p class="ergebnis">✓ ${h(e.frage)} → <b>${h(e.antwort.split('\n')[0])}${e.antwort.includes('\n') ? ' …' : ''}</b></p>` : '';
  const naechster = S.schritte[S.schritt + 1];
  const promptKnopf = '<button data-act="prompts">Claude: Prompts für diesen Schritt</button>';
  // Der Schritt ist abgeschlossen, sobald alle Pflicht-Entscheidungen stehen
  const fertig = st.fertig ? `<div class="fuss" style="margin:0 0 16px">${naechster ? `<button class="haupt" data-act="weiter">Weiter zu Schritt ${S.schritt + 2}: ${h(naechster.name)}</button>` : ''}
    ${promptKnopf}${st.naechster ? '<span class="leise">oder noch klären:</span>' : ''}</div>` : '';
  let b;
  if (!r?.offen && laedt) {
    b = `${kopf}${letzte}<h1 class="leise">Claude überlegt …</h1>`;
  } else if (!r?.offen && vor) {
    const marke = `<p class="leise slot">${h(vor.titel || '')}${vor.pflicht === false ? ' (optional)' : ''}${vor.art === 'leiter' ? ' · entscheidet der Workshopleiter' : ''}</p>`;
    const kopfteil = `${kopf}${letzte}${vor.hinweis ? `<div class="tipp">${h(vor.hinweis)}</div>` : ''}${fertig}${marke}`;
    if (vor.entwurf) {
      b = `${kopfteil}<ol class="zeilen">${vor.zeilen.map((z) => `<li>${h(z.replace(/^Shot \d+\s*[–-]\s*/, ''))}</li>`).join('')}</ol>
        <div class="fuss"><span class="leise">Korrektur unten einsprechen, dann „Neu schreiben“</span><span class="platz"></span>
        <button data-act="vorschlag">Neu schreiben</button><button class="haupt" data-act="uebernehmen">Übernehmen</button></div>`;
    } else {
      const wahl = vor.art === 'ideen'
        ? '<p class="leise" style="margin-top:8px">Die Gruppe tippt eigene Vorschläge, Claude bündelt sie danach. Kommt nichts, liefert Claude auf Knopfdruck Vorschläge.</p>'
        : `<div class="wahl">${vor.optionen.map((o, i) => `<button data-act="direkt" data-i="${i}" title="Ohne Abstimmung übernehmen">${h(o)}${vor.schwer?.[o] ? ' <em class="warn">⚠ aufwendig</em>' : ''}</button>`).join('')}</div>
          ${Object.entries(vor.schwer ?? {}).map(([o, grund]) => `<p class="warnung"><b>⚠ ${h(o)}:</b> ${h(grund)}</p>`).join('')}`;
      b = `${kopfteil}<h1>${h(vor.frage)}</h1>${wahl}
        <div class="fuss"><span class="leise">${vor.art === 'abstimmung' ? 'Antwort anklicken übernimmt sie ohne Abstimmung' : vor.art === 'leiter' ? 'Antwort anklicken oder unten einsprechen' : ''}</span><span class="platz"></span>
        ${vor.neuerPrompt ? `<button data-act="korrektur">Claude: neuer Prompt für Shot ${vor.neuerPrompt.shot}</button>` : vor.prompts ? promptKnopf : ''}
        ${vor.pflicht === false ? '<button data-act="ueberspringen">Überspringen</button>' : ''}
        ${vor.art === 'leiter' ? '' : '<button data-act="bearbeiten">Bearbeiten</button>'}
        ${vor.fest ? '' : vor.art === 'ideen' ? '<button data-act="hilfe">Claude: Vorschläge</button><button data-act="vorschlag">Andere Frage</button>' : '<button data-act="vorschlag">Andere Antworten</button>'}
        ${vor.art === 'leiter' ? '' : '<button class="haupt" data-act="senden">Auf die Handys schicken</button>'}</div>`;
    }
  } else if (!r?.offen && !st.naechster) {
    b = `${kopf}${letzte}<h1>Schritt ${S.schritt + 1} ist vollständig.</h1>
      <div class="tipp" style="margin-top:14px">Jetzt die Prompts für diesen Schritt erzeugen und die Bilder oder Clips generieren. Danach weiter.</div>${fertig}`;
  } else if (!r?.offen) {
    b = `${kopf}${letzte}${vorFehler ? `<p class="fehler">${h(vorFehler)}</p>` : ''}${fertig}<h1>Bereit.</h1>
      <div class="fuss"><button class="haupt" data-act="vorschlag">Nächste Frage</button></div>`;
  } else if (r.offen && r.art === 'abstimmung') {
    b = `${kopf}<h1>${h(r.frage)}</h1>${balken(r)}
      ${r.optionen.filter((o) => o.schwer).map((o) => `<p class="warnung"><b>⚠ ${h(o.text)}:</b> ${h(o.schwer)}</p>`).join('')}
      <div class="fuss"><span class="leise">${r.stimmen} von ${S.teilnehmer} haben abgestimmt</span><span class="platz"></span>
      <button data-act="verwerfen">Verwerfen</button><button class="haupt" data-act="beenden">Beenden – Mehrheit gewinnt</button></div>`;
  } else if (r.offen) {
    b = `${kopf}<h1>${h(r.frage)}</h1>
      <div class="ideen">${r.ideen.map((i) => `<button data-act="idee" data-text="${h(i.text)}" title="Direkt übernehmen">${h(i.text)}</button>`).join('') || '<span class="leise">Noch keine Ideen …</span>'}</div>
      <p class="warnung"><b>⚠ Keine echten Personen, Promis oder bekannten Figuren:</b> Die Generatoren lehnen sie ab, das kostet viele Fehlversuche. Solche Ideen nicht übernehmen.</p>
      <div class="fuss"><span class="leise">${r.ideen.length} Ideen · anklicken übernimmt eine direkt</span><span class="platz"></span>
      <button data-act="verwerfen">Verwerfen</button>${r.slot ? '<button data-act="hilfe">Claude: Vorschläge</button>' : ''}<button class="haupt" data-act="buendeln" ${r.ideen.length ? '' : 'disabled'}>Claude: zu Abstimmung bündeln</button></div>`;
  }
  set('#buehne', b);

  set('#bibel', S.entscheidungen.map((e) => `<div class="eintrag"><div><small>${h(S.schritte[e.schritt]?.name)} · ${h(e.frage)}</small>${h(e.antwort)}</div><button class="still klein" data-act="weg" data-id="${e.id}" title="Löschen">✕</button></div>`).join('') || '<span class="leise">Noch nichts entschieden.</span>');

  set('#prompts', [...S.prompts].reverse().map((p) => `<div class="eintrag prompt"><div><span class="marke-w">${h(p.werkzeug)}</span><b>${h(p.titel)}</b><pre>${h(p.prompt)}</pre></div>
    <span><button class="klein" data-act="kopie" data-id="${p.id}">Kopieren</button><br><button class="still klein" data-act="pweg" data-id="${p.id}">✕</button></span></div>`).join(''));
}

async function lade() {
  if (!pin) { $('#pinbox').hidden = false; return; }
  try { S = await api('state'); $('#pinbox').hidden = true; } catch { return; /* PIN-Abfrage oder Netz */ }
  // Ein Vorschlag gilt nur für den Slot, der gerade an der Reihe ist
  if (vor && !vor.frei && vor.slot !== S.stand.naechster?.id) vor = null;
  zeichne();
  // Geführter Ablauf: sobald nichts läuft und kein Vorschlag da ist, die nächste Frage holen
  if (fuehrung && S.stand.naechster && !S.runde?.offen && !vor && !laedt && !vorFehler) holeVorschlag('');
}

async function holeVorschlag(wunsch, vorher = [], hilfe = false) {
  if (laedt) return;
  laedt = true; vorFehler = ''; vor = null;
  zeichne();
  try { vor = await api('vorschlag', { wunsch, alt: vorher, hilfe }); } catch (e) { vorFehler = e.message === 'PIN' ? '' : e.message; }
  laedt = false;
  zeichne();
}

const verwirf = () => { vor = null; vorFehler = ''; };
const uhr = () => new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
let werkSlot = null; // Slot einer Frage, die über „Bearbeiten“ in die Werkbank gewandert ist

// ---------- Einsprechen ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;

function mikrofone() {
  for (const feld of document.querySelectorAll('.regie input:not([type])')) {
    const huelle = document.createElement('span');
    huelle.className = 'feld';
    feld.replaceWith(huelle);
    huelle.append(feld);
    if (SR) huelle.insertAdjacentHTML('beforeend', '<button type="button" class="mik" data-act="mik" title="Einsprechen – noch einmal klicken beendet">🎤</button>');
  }
}

function sprich(knopf) {
  const lief = rec;
  if (lief) { rec = null; lief.stop(); if (lief.knopf === knopf) return; }
  const feld = knopf.previousElementSibling;
  const basis = feld.value.trim() ? `${feld.value.trim()} ` : '';
  const r = new SR();
  r.lang = 'de-DE'; r.interimResults = true; r.knopf = knopf;
  r.onresult = (ev) => { feld.value = basis + [...ev.results].map((x) => x[0].transcript).join(''); };
  r.onerror = (ev) => {
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') $('#meldung').textContent = 'Bitte das Mikrofon im Browser für diese Seite erlauben.';
  };
  r.onend = () => { knopf.classList.remove('an'); if (rec === r) rec = null; };
  rec = r;
  knopf.classList.add('an');
  r.start();
}

function setzeArt(a) {
  art = a;
  for (const b of document.querySelectorAll('#art button')) b.classList.toggle('an', b.dataset.art === a);
  $('#optionen').style.display = a === 'ideen' ? 'none' : '';
  $('#artinfo').textContent = a === 'ideen' ? 'Die Gruppe tippt freie Vorschläge, Claude bündelt sie danach.' : '';
}

function fuelle(frage, optionen, a) {
  $('#frage').value = frage || '';
  const felder = document.querySelectorAll('#optionen input');
  felder.forEach((f, i) => { f.value = optionen?.[i] || ''; });
  setzeArt(a || 'abstimmung');
}

// Knopf sperren, solange Claude arbeitet
async function mitClaude(knopf, fn) {
  const text = knopf.textContent;
  knopf.disabled = true; knopf.textContent = 'Claude denkt …';
  $('#meldung').textContent = '';
  try { await fn(); } catch (e) { if (e.message !== 'PIN') $('#meldung').textContent = e.message; }
  knopf.disabled = false; knopf.textContent = text;
}

const aktionen = {
  titel: async () => { const t = prompt('Arbeitstitel des Films', S.titel); if (t) await api('titel', { titel: t }); },
  schritt: async (el) => { await api('schritt', { schritt: Number(el.dataset.n) }); verwirf(); },
  weiter: async () => { await api('schritt', { schritt: S.schritt + 1 }); verwirf(); },
  qr: () => { $('#qrgross').hidden = false; },
  qrzu: () => { $('#qrgross').hidden = true; },
  reset: async () => { if (confirm('Wirklich alles löschen und einen neuen Film beginnen?')) { await api('reset', {}); fuelle(); verwirf(); } },
  art: (el) => setzeArt(el.dataset.art),
  mik: (el) => sprich(el),
  // Neu formulieren: derselbe Slot, andere Antworten; ein gesprochener Wunsch wird beachtet
  vorschlag: () => {
    const vorher = vor?.zeilen ?? vor?.optionen ?? [];
    const wunsch = $('#frei').value.trim();
    $('#frei').value = '';
    holeVorschlag(wunsch, vorher, Boolean(vor?.hilfe));
  },
  // Die Gruppe hat keine Idee: Claude liefert Antworten zur Abstimmung für denselben Slot
  hilfe: async () => {
    const wunsch = $('#frei').value.trim();
    $('#frei').value = '';
    if (S.runde?.offen) { laedt = true; try { await api('schliessen', { verwerfen: true }); } finally { laedt = false; } }
    holeVorschlag(wunsch, [], true);
  },
  senden: async () => { await api('runde', { art: vor.art, frage: vor.frage, optionen: vor.optionen, slot: vor.slot }); verwirf(); },
  direkt: async (el) => { await api('entscheidung', { frage: vor.frage, antwort: vor.optionen[Number(el.dataset.i)], slot: vor.slot }); verwirf(); },
  uebernehmen: async () => { await api('entscheidung', { frage: vor.titel, zeilen: vor.zeilen, slot: vor.slot }); verwirf(); },
  ueberspringen: async () => { await api('ueberspringen', { slot: vor.slot }); verwirf(); },
  korrektur: (el) => mitClaude(el, () => api('prompts', { korrektur: vor.neuerPrompt })),
  bearbeiten: () => { werkSlot = vor.slot; fuelle(vor.frage, vor.optionen, vor.art); $('#werkbank').open = true; $('#frage').focus(); },
  // Eigene Antwort (gesprochen oder getippt) entscheidet die laufende oder vorgeschlagene Frage
  eigen: async () => {
    const text = $('#frei').value.trim();
    if (!text) throw new Error('Erst eine Antwort einsprechen oder eintippen.');
    if (S.runde?.offen) await api('schliessen', { antwort: text });
    else await api('entscheidung', { frage: vor?.frage || vor?.titel || 'Festlegung', antwort: text, slot: vor?.slot });
    $('#frei').value = '';
    verwirf();
  },
  start: async () => {
    const optionen = [...document.querySelectorAll('#optionen input')].map((f) => f.value);
    await api('runde', { art, frage: $('#frage').value, optionen, slot: werkSlot === S.stand.naechster?.id ? werkSlot : undefined });
    werkSlot = null;
    fuelle(); verwirf();
    $('#werkbank').open = false;
  },
  beenden: () => api('schliessen', {}),
  verwerfen: () => api('schliessen', { verwerfen: true }),
  nimm: (el) => api('schliessen', { gewinner: el.dataset.id }),
  idee: (el) => api('schliessen', { antwort: el.dataset.text }),
  buendeln: (el) => mitClaude(el, async () => {
    const v = await api('buendeln', {});
    const { frage, slot } = S.runde;
    const n = S.stand.naechster;
    await api('schliessen', { verwerfen: true });
    vorFehler = '';
    vor = { hinweis: `Claude hat die Ideen der Gruppe gebündelt. Jetzt darüber abstimmen lassen.${v.aussortiert ? ` Aussortiert: ${v.aussortiert}` : ''}`, art: 'abstimmung', frage, optionen: v.optionen,
      slot, frei: !slot, titel: slot && slot === n?.id ? n.titel : '', pflicht: slot && slot === n?.id ? n.pflicht : true };
  }),
  manuell: async () => {
    await api('entscheidung', { frage: $('#mfrage').value, antwort: $('#mantwort').value });
    $('#mfrage').value = ''; $('#mantwort').value = '';
  },
  weg: (el) => api('loeschen', { id: el.dataset.id }),
  pweg: (el) => api('loeschen', { id: el.dataset.id, liste: 'prompts' }),
  prompts: (el) => mitClaude(el, async () => { await api('prompts', { wunsch: $('#frei').value }); $('#frei').value = ''; }),
  kopie: async (el) => {
    await navigator.clipboard.writeText(S.prompts.find((p) => p.id === el.dataset.id).prompt);
    el.textContent = 'Kopiert ✓'; setTimeout(() => { el.textContent = 'Kopieren'; }, 1500);
  },
  bibelkopie: async (el) => {
    const text = `${S.titel}\n\n${S.entscheidungen.map((e) => `[${S.schritte[e.schritt]?.name}] ${e.frage}\n→ ${e.antwort}`).join('\n\n')}`;
    await navigator.clipboard.writeText(text);
    el.textContent = 'kopiert ✓'; setTimeout(() => { el.textContent = 'kopieren'; }, 1500);
  },
};

document.addEventListener('click', async (ev) => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  try {
    await aktionen[el.dataset.act]?.(el);
    $('#meldung').textContent = '';
  } catch (e) { if (e.message !== 'PIN') $('#meldung').textContent = e.message; }
  lade();
});

$('#pinform').addEventListener('submit', (ev) => {
  ev.preventDefault();
  pin = $('#pin').value.trim();
  localStorage.fwpin = pin;
  $('#pin').value = '';
  lade();
});

mikrofone();
$('#fuehrung').checked = fuehrung;
$('#fuehrung').addEventListener('change', (ev) => {
  fuehrung = ev.target.checked;
  localStorage.fwfuehrung = fuehrung ? '1' : '0';
  lade();
});
if (!SR) $('#frei').placeholder = 'Eigene Antwort oder Wunsch an Claude (Einsprechen geht in Chrome und Edge)';

lade();
setInterval(lade, 1000);
