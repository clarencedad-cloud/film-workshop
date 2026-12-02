const $ = (s) => document.querySelector(s);
const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Zufällige Kennung je Handy, damit jede Person genau eine Stimme hat. Kein Name, keine Anmeldung.
let id = '';
try { id = localStorage.fwid || ''; } catch { /* privater Modus */ }
if (!id) {
  id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.fwid = id; } catch { /* dann gilt die Kennung nur bis zum Neuladen */ }
}

let S = null;
let alt = '';
let hinweis = '';

function zeichne() {
  const r = S.runde;
  $('#titel').textContent = S.titel;
  $('#schritt').textContent = `Schritt ${S.schritt + 1}/${S.schritte} · ${S.schrittName}`;
  const links = (S.erklaer ?? []).map((e) => `<a href="${e.href}">${h(e.titel)} →</a>`).join('');
  if ($('#erklaer').dataset.html !== links) { $('#erklaer').dataset.html = links; $('#erklaer').innerHTML = links ? `<span class="leise">Erklärt:</span> ${links}` : ''; }

  let html;
  if (r?.offen && r.art === 'abstimmung') {
    html = `<h1>${h(r.frage)}</h1>
      <div class="wahl">${r.optionen.map((o) => `<button data-opt="${o.id}" class="${r.meine === o.id ? 'an' : ''}">${h(o.text)}${o.schwer ? '<small class="warn">⚠ aufwendig, im Workshop kaum zu schaffen</small>' : ''}</button>`).join('')}</div>
      <p class="leise" style="margin-top:12px">${r.meine ? 'Stimme gezählt. Du kannst noch wechseln, bis die Regie schließt.' : 'Tippe auf deine Wahl.'}</p>`;
  } else if (r?.offen) {
    const voll = r.meineIdeen.length >= 3;
    html = `<h1>${h(r.frage)}</h1>
      ${voll ? '<p class="leise">Danke, das waren deine drei Ideen.</p>' : `<form id="idee"><input name="text" maxlength="120" placeholder="Deine Idee …" autocomplete="off" required><button class="haupt">Abschicken</button></form><p class="leise">Bitte keine echten Personen, Promis oder bekannten Figuren. Die KI-Generatoren lehnen sie ab.</p>`}
      ${hinweis ? `<p class="fehler">${h(hinweis)}</p>` : ''}
      ${r.meineIdeen.length ? `<ul class="liste">${r.meineIdeen.map((t) => `<li>${h(t)}</li>`).join('')}</ul>` : ''}`;
  } else {
    const ergebnis = r && !r.offen && r.antwort ? (() => {
      const max = Math.max(1, ...r.optionen.map((o) => o.n));
      return `<div class="karte"><p class="leise">${h(r.frage)}</p><h1>✓ ${h(r.antwort)}</h1>
        ${r.optionen.length ? `<div class="balken">${r.optionen.map((o) => `<div class="zeile ${r.gewinner === o.id ? 'sieger' : ''}"><i style="width:${(o.n / max) * 100}%"></i><span>${h(o.text)}</span><b>${o.n}</b></div>`).join('')}</div>` : ''}</div>`;
    })() : '';
    const bibel = S.entscheidungen.length
      ? `<div><p class="leise">Unser Film bisher</p><ul class="liste">${[...S.entscheidungen].reverse().map((e) => `<li><small>${h(e.frage)}</small>${h(e.antwort)}</li>`).join('')}</ul></div>`
      : '';
    html = `${ergebnis}<p class="leise">${ergebnis ? 'Gleich kommt die nächste Frage.' : 'Du bist dabei. Gleich kommt die erste Frage.'}</p>${bibel}`;
  }
  if (html !== alt) { alt = html; $('#main').innerHTML = html; }
}

async function lade() {
  try {
    const res = await fetch(`/api/state?c=${id}&t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) { S = await res.json(); zeichne(); }
  } catch { /* Netz kurz weg – nächster Versuch folgt */ }
}

async function sende(pfad, body) {
  const res = await fetch(pfad, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ c: id, ...body }) });
  hinweis = res.ok ? '' : (await res.json().catch(() => ({}))).message || 'Das hat nicht geklappt.';
  await lade();
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-opt]');
  if (!b) return;
  S.runde.meine = b.dataset.opt; // sofort zeigen, Server bestätigt gleich
  zeichne();
  sende('/api/vote', { option: b.dataset.opt });
});

document.addEventListener('submit', (ev) => {
  if (ev.target.id !== 'idee') return;
  ev.preventDefault();
  sende('/api/idea', { text: new FormData(ev.target).get('text') });
});

lade();
setInterval(lade, 1500);
