// Outils pour jouer un parcours à la main dans voir.html (console) : import('./parcours.js')
const w = window, dodo = (t) => new Promise((r) => setTimeout(r, t)), cd = () => document.getElementById('cadre').contentDocument, fen = () => [...cd().querySelectorAll('dialog[open]')].pop();
const bouton = async (t, r = cd(), ms = 700) => { const b = [...r.querySelectorAll('button')].find((x) => x.checkVisibility() && x.textContent.replace(/\s+/g, ' ').trim().includes(t)); if (!b) return `ABSENT ${t}`; b.click(); await dodo(ms); return `ok ${t}`; };
const mettre = (o, r = fen()) => { const non = []; for (const [k, v] of Object.entries(o)) { const x = r.querySelector(`[name="${k}"]`); if (!x) { non.push(k); continue; } if (x.type === 'checkbox') x.checked = v; else x.value = v; for (const g of ['input', 'change']) x.dispatchEvent(new Event(g, { bubbles: true })); } return non; };
const envoi = async () => { fen().querySelector('form').requestSubmit(); await dodo(800); }, vue = () => [...cd().querySelectorAll('#pages > section')].find((x) => !x.hidden)?.innerText;
Object.assign(w, { dodo, cd, fen, bouton, mettre, envoi, vue });
