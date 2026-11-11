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
      <span>${h(o.text)}</span>
      <span><b>${o.n}</b>${r.offen ? ` <button class="klein" data-act="nimm" data-id="${o.id}">übernehmen</button>` : ''}</span>
    </div>`).join('')}</div>`;
}

function zeichne() {
  const r = S.runde;
  const schritt = S.schritte[S.schritt];
  set('#titel', `🎬 ${h(S.titel)}`);
  set('#leute', `${S.teilnehmer} Handys verbunden`);
  set('#url', h(S.url.replace(/^https?:\/\//, '')));
  set('#urlgross', h(S.url.replace(/^https?:\/\//, '')));
  set('#schritte', S.schritte.map((s, i) => `<button data-act="schritt" data-n="${i}" class="${i === S.schritt ? 'an' : i < S.schritt ? 'alt' : ''}"><span>${i + 1}</span>${h(s.name)}</button>`).join(''));

  const kopf = `<p class="ziel"><b>Schritt ${S.schritt + 1}: ${h(schritt.name)}</b> – ${h(schritt.ziel)}</p>`;
  const e = S.entscheidungen.at(-1);
  const letzte = e ? `<p class="ergebnis">✓ ${h(e.frage)} → <b>${h(e.antwort)}</b></p>` : '';
  const naechster = S.schritte[S.schritt + 1];
  let b;
  if (!r?.offen && laedt) {
    b = `${kopf}${letzte}<h1 class="leise">Claude überlegt die nächste Frage …</h1>`;
  } else if (!r?.offen && vor) {
    b = `${kopf}${letzte}<div class="tipp">${h(vor.hinweis)}</div>
      ${vor.schritt_fertig ? `<div class="fuss" style="margin:0 0 16px">${naechster ? `<button class="haupt" data-act="weiter">Weiter zu Schritt ${S.schritt + 2}: ${h(naechster.name)}</button>` : ''}
        <button data-act="prompts">Claude: Prompts für diesen Schritt</button><span class="leise">oder noch diese Frage klären:</span></div>` : ''}
      <h1>${h(vor.frage)}</h1>
      ${vor.art === 'abstimmung'
        ? `<div class="wahl">${vor.optionen.map((o, i) => `<button data-act="direkt" data-i="${i}" title="Ohne Abstimmung übernehmen">${h(o)}</button>`).join('')}</div>`
        : '<p class="leise" style="margin-top:8px">Die Gruppe tippt freie Vorschläge, Claude bündelt sie danach.</p>'}
      <div class="fuss"><span class="leise">${vor.art === 'abstimmung' ? 'Antwort anklicken übernimmt sie ohne Abstimmung' : ''}</span><span class="platz"></span>
      <button data-act="bearbeiten">Bearbeiten</button><button data-act="vorschlag">Andere Frage</button><button class="haupt" data-act="senden">Auf die Handys schicken</button></div>`;
  } else if (!r?.offen) {
    b = `${kopf}${letzte}${vorFehler ? `<p class="fehler">${h(vorFehler)}</p>` : ''}<h1>Bereit.</h1>
      <div class="fuss">${S.ki ? '<button class="haupt" data-act="vorschlag">Claude: nächste Frage</button>' : '<span class="leise">Ohne Claude-Schlüssel: Fragen unten von Hand stellen.</span>'}</div>`;
  } else if (r.offen && r.art === 'abstimmung') {
    b = `${kopf}<h1>${h(r.frage)}</h1>${balken(r)}
      <div class="fuss"><span class="leise">${r.stimmen} von ${S.teilnehmer} haben abgestimmt</span><span class="platz"></span>
      <button data-act="verwerfen">Verwerfen</button><button class="haupt" data-act="beenden">Beenden – Mehrheit gewinnt</button></div>`;
  } else if (r.offen) {
    b = `${kopf}<h1>${h(r.frage)}</h1>
      <div class="ideen">${r.ideen.map((i) => `<button data-act="idee" data-text="${h(i.text)}" title="Direkt übernehmen">${h(i.text)}</button>`).join('') || '<span class="leise">Noch keine Ideen …</span>'}</div>
      <div class="fuss"><span class="leise">${r.ideen.length} Ideen · anklicken übernimmt eine direkt</span><span class="platz"></span>
      <button data-act="verwerfen">Verwerfen</button><button class="haupt" data-act="buendeln" ${r.ideen.length ? '' : 'disabled'}>Claude: zu Abstimmung bündeln</button></div>`;
  }
  set('#buehne', b);

  set('#bibel', S.entscheidungen.map((e) => `<div class="eintrag"><div><small>${h(S.schritte[e.schritt]?.name)} · ${h(e.frage)}</small>${h(e.antwort)}</div><button class="still klein" data-act="weg" data-id="${e.id}" title="Löschen">✕</button></div>`).join('') || '<span class="leise">Noch nichts entschieden.</span>');

  set('#prompts', [...S.prompts].reverse().map((p) => `<div class="eintrag prompt"><div><span class="marke-w">${h(p.werkzeug)}</span><b>${h(p.titel)}</b><pre>${h(p.prompt)}</pre></div>
    <span><button class="klein" data-act="kopie" data-id="${p.id}">Kopieren</button><br><button class="still klein" data-act="pweg" data-id="${p.id}">✕</button></span></div>`).join(''));
}

async function lade() {
  if (!pin) { $('#pinbox').hidden = false; return; }
  try { S = await api('state'); $('#pinbox').hidden = true; zeichne(); } catch { return; /* PIN-Abfrage oder Netz */ }
  // Claude führt: sobald nichts läuft und kein Vorschlag da ist, die nächste Frage holen
  if (fuehrung && S.ki && !S.runde?.offen && !vor && !laedt && !vorFehler) holeVorschlag('');
}

async function holeVorschlag(wunsch) {
  if (laedt) return;
  laedt = true; vorFehler = ''; vor = null;
  zeichne();
  try { vor = await api('vorschlag', { wunsch }); } catch (e) { vorFehler = e.message === 'PIN' ? '' : e.message; }
  laedt = false;
  zeichne();
}

const verwirf = () => { vor = null; vorFehler = ''; };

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
  // Andere Frage: die aktuelle nicht wiederholen, den gesprochenen oder getippten Wunsch beachten
  vorschlag: () => {
    const teile = [];
    if (vor) teile.push(`Stelle nicht noch einmal die Frage „${vor.frage}“, sondern eine andere.`);
    if ($('#frei').value.trim()) teile.push($('#frei').value.trim());
    $('#frei').value = '';
    holeVorschlag(teile.join(' '));
  },
  senden: async () => { await api('runde', { art: vor.art, frage: vor.frage, optionen: vor.optionen }); verwirf(); },
  direkt: async (el) => { await api('entscheidung', { frage: vor.frage, antwort: vor.optionen[Number(el.dataset.i)] }); verwirf(); },
  bearbeiten: () => { fuelle(vor.frage, vor.optionen, vor.art); $('#werkbank').open = true; $('#frage').focus(); },
  // Eigene Antwort (gesprochen oder getippt) entscheidet die laufende oder vorgeschlagene Frage
  eigen: async () => {
    const text = $('#frei').value.trim();
    if (!text) throw new Error('Erst eine Antwort einsprechen oder eintippen.');
    if (S.runde?.offen) await api('schliessen', { antwort: text });
    else await api('entscheidung', { frage: vor?.frage || 'Festlegung', antwort: text });
    $('#frei').value = '';
    verwirf();
  },
  start: async () => {
    const optionen = [...document.querySelectorAll('#optionen input')].map((f) => f.value);
    await api('runde', { art, frage: $('#frage').value, optionen });
    fuelle(); verwirf();
    $('#werkbank').open = false;
  },
  beenden: () => api('schliessen', {}),
  verwerfen: () => api('schliessen', { verwerfen: true }),
  nimm: (el) => api('schliessen', { gewinner: el.dataset.id }),
  idee: (el) => api('schliessen', { antwort: el.dataset.text }),
  buendeln: (el) => mitClaude(el, async () => {
    const v = await api('buendeln', {});
    const frage = S.runde.frage;
    await api('schliessen', { verwerfen: true });
    vorFehler = '';
    vor = { hinweis: 'Claude hat die Ideen der Gruppe gebündelt. Jetzt darüber abstimmen lassen.', art: 'abstimmung', frage, optionen: v.optionen, schritt_fertig: false };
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
