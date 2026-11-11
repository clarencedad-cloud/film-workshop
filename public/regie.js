const $ = (s) => document.querySelector(s);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let pin = localStorage.fwpin || '';
let S = null;
let art = 'abstimmung';
const alt = {};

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
  let b;
  if (!r) {
    b = `${kopf}<h1>Bereit.</h1><p class="leise" style="margin-top:8px">QR-Code scannen lassen, dann unten die erste Frage von Claude holen.</p>`;
  } else if (r.offen && r.art === 'abstimmung') {
    b = `${kopf}<h1>${h(r.frage)}</h1>${balken(r)}
      <div class="fuss"><span class="leise">${r.stimmen} von ${S.teilnehmer} haben abgestimmt</span><span class="platz"></span>
      <button data-act="verwerfen">Verwerfen</button><button class="haupt" data-act="beenden">Beenden – Mehrheit gewinnt</button></div>`;
  } else if (r.offen) {
    b = `${kopf}<h1>${h(r.frage)}</h1>
      <div class="ideen">${r.ideen.map((i) => `<button data-act="idee" data-text="${h(i.text)}" title="Direkt übernehmen">${h(i.text)}</button>`).join('') || '<span class="leise">Noch keine Ideen …</span>'}</div>
      <div class="fuss"><span class="leise">${r.ideen.length} Ideen · anklicken übernimmt eine direkt</span><span class="platz"></span>
      <button data-act="verwerfen">Verwerfen</button><button class="haupt" data-act="buendeln" ${r.ideen.length ? '' : 'disabled'}>Claude: zu Abstimmung bündeln</button></div>`;
  } else {
    b = `${kopf}<p class="leise">${h(r.frage)}</p><h1>${r.antwort ? `✓ ${h(r.antwort)}` : 'Verworfen'}</h1>${r.art === 'abstimmung' ? balken(r) : ''}`;
  }
  set('#buehne', b);

  set('#bibel', S.entscheidungen.map((e) => `<div class="eintrag"><div><small>${h(S.schritte[e.schritt]?.name)} · ${h(e.frage)}</small>${h(e.antwort)}</div><button class="still klein" data-act="weg" data-id="${e.id}" title="Löschen">✕</button></div>`).join('') || '<span class="leise">Noch nichts entschieden.</span>');

  set('#prompts', [...S.prompts].reverse().map((p) => `<div class="eintrag prompt"><div><span class="marke-w">${h(p.werkzeug)}</span><b>${h(p.titel)}</b><pre>${h(p.prompt)}</pre></div>
    <span><button class="klein" data-act="kopie" data-id="${p.id}">Kopieren</button><br><button class="still klein" data-act="pweg" data-id="${p.id}">✕</button></span></div>`).join(''));
}

async function lade() {
  if (!pin) { $('#pinbox').hidden = false; return; }
  try { S = await api('state'); $('#pinbox').hidden = true; zeichne(); } catch { /* PIN-Abfrage oder Netz */ }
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
  schritt: (el) => api('schritt', { schritt: Number(el.dataset.n) }),
  qr: () => { $('#qrgross').hidden = false; },
  qrzu: () => { $('#qrgross').hidden = true; },
  reset: async () => { if (confirm('Wirklich alles löschen und einen neuen Film beginnen?')) { await api('reset', {}); fuelle(); $('#tipp').textContent = ''; } },
  art: (el) => setzeArt(el.dataset.art),
  vorschlag: (el) => mitClaude(el, async () => {
    const v = await api('vorschlag', { wunsch: $('#wunsch').value });
    $('#tipp').textContent = v.hinweis + (v.schritt_fertig ? ' → Dieser Schritt ist rund, ihr könnt zum nächsten gehen.' : '');
    fuelle(v.frage, v.optionen, v.art);
    $('#wunsch').value = '';
  }),
  start: async () => {
    const optionen = [...document.querySelectorAll('#optionen input')].map((f) => f.value);
    await api('runde', { art, frage: $('#frage').value, optionen });
    fuelle();
  },
  beenden: () => api('schliessen', {}),
  verwerfen: () => api('schliessen', { verwerfen: true }),
  nimm: (el) => api('schliessen', { gewinner: el.dataset.id }),
  idee: (el) => api('schliessen', { antwort: el.dataset.text }),
  buendeln: (el) => mitClaude(el, async () => {
    const v = await api('buendeln', {});
    fuelle(S.runde.frage, v.optionen, 'abstimmung');
    $('#tipp').textContent = 'Claude hat die Ideen gebündelt. Antworten prüfen und auf die Handys schicken.';
  }),
  manuell: async () => {
    await api('entscheidung', { frage: $('#mfrage').value, antwort: $('#mantwort').value });
    $('#mfrage').value = ''; $('#mantwort').value = '';
  },
  weg: (el) => api('loeschen', { id: el.dataset.id }),
  pweg: (el) => api('loeschen', { id: el.dataset.id, liste: 'prompts' }),
  prompts: (el) => mitClaude(el, () => api('prompts', { wunsch: $('#wunsch').value })),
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

lade();
setInterval(lade, 1000);
