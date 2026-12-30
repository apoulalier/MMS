// =============================================================================
//  wifi-portal.js : page de configuration Wi-Fi du miroir (portail captif).
//
//  Lancé par wifi-setup.sh pendant que le point d'accès « Cadre-<PI_ID> » est
//  ouvert. Ne touche pas au réseau : il écrit seulement le choix du client dans
//  $DEPOT/request.json, que wifi-setup.sh lit pour se connecter.
//  Aucune dépendance npm.
//
//  Variables : RUN (lu seulement), DEPOT (écrit), AP_IP, SSID_AP, RUN_AS (utilisateur après ouverture du port
//  80, vide pour ne pas changer), PORT (80 par défaut, pour tester ailleurs).
// =============================================================================
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const RUN = process.env.RUN || '/run/miroir-wifi';
const DEPOT = process.env.DEPOT || path.join(RUN, 'portail');
const AP_IP = process.env.AP_IP || '10.42.0.1';
const SSID_AP = process.env.SSID_AP || 'Cadre';
const RUN_AS = process.env.RUN_AS ?? 'mm';
const PORT = parseInt(process.env.PORT || '80', 10);
const AUTRE = '__autre__';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function lire(fichier) {
  try { return fs.readFileSync(path.join(RUN, fichier), 'utf8'); } catch { return ''; }
}

// nmcli -t : champs séparés par « : » ; dans les valeurs, « : » et « \ » sont précédés de « \ ».
function champs(ligne) {
  const out = [];
  let cur = '';
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '\\' && i + 1 < ligne.length) cur += ligne[++i];
    else if (c === ':') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

// Réseaux vus par wifi-setup.sh avant l'ouverture du point d'accès, du plus fort au plus faible.
function reseaux() {
  const parSsid = new Map();
  for (const ligne of lire('networks.txt').split('\n')) {
    if (!ligne) continue;
    const [ssid, signal, secu] = champs(ligne);
    if (!ssid || ssid === SSID_AP) continue;
    const n = { ssid, signal: parseInt(signal, 10) || 0, ouvert: !secu || secu === '--' };
    const avant = parSsid.get(ssid);
    if (!avant || n.signal > avant.signal) parSsid.set(ssid, n);
  }
  return [...parSsid.values()].sort((a, b) => b.signal - a.signal);
}

const barres = (s) => (s >= 70 ? '▂▄▆█' : s >= 50 ? '▂▄▆' : s >= 30 ? '▂▄' : '▂');

function page(titre, contenu) {
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titre)}</title>
<style>
  body { font-family: system-ui, sans-serif; background: #111; color: #f4efe6; margin: 0; padding: 1.2rem; }
  main { max-width: 28rem; margin: auto; }
  h1 { font-size: 1.35rem; font-weight: 600; margin: .4rem 0 1.2rem; }
  h2 { font-size: 1rem; font-weight: 600; color: #d4b06a; margin: 1.6rem 0 .6rem; }
  .reseaux { border: 0; margin: 0; padding: 0; }
  .reseau { display: flex; align-items: center; gap: .7rem; padding: .85rem .9rem; margin: .4rem 0;
    background: #1e1e1e; border: 1px solid #2c2c2c; border-radius: .6rem; cursor: pointer; }
  .reseau input { accent-color: #d4b06a; width: 1.15rem; height: 1.15rem; margin: 0; }
  .reseau .nom { flex: 1; overflow-wrap: anywhere; }
  .reseau:has(input:checked), #r-autre:checked + .reseau { border-color: #d4b06a; background: #2a2418; }
  .sig { color: #d4b06a; font-size: .85rem; letter-spacing: -.05em; white-space: nowrap; }
  .ouvert { color: #aaa; font-size: .85rem; }
  .autre { color: #ccc; }
  .autre-nom { display: none; margin: .2rem 0 .6rem; }
  #r-autre:checked ~ .autre-nom { display: block; }
  input[type=text], input[type=password] { width: 100%; box-sizing: border-box; padding: .8rem;
    font-size: 1rem; border-radius: .5rem; border: 1px solid #555; background: #000; color: #f4efe6; }
  .afficher { display: inline-flex; align-items: center; gap: .4rem; margin-top: .5rem; color: #aaa; font-size: .9rem; }
  button { width: 100%; padding: 1rem; margin-top: 1.6rem; font-size: 1.05rem; font-weight: 600; border: 0;
    border-radius: .6rem; background: #d4b06a; color: #111; }
  .erreur { background: #4a1f1a; border: 1px solid #8a3b30; padding: .8rem; border-radius: .6rem; }
  .petit { color: #aaa; font-size: .9rem; line-height: 1.4; }
  .cache { display: none; }
</style></head>
<body><main>${contenu}</main></body></html>`;
}

function pageFormulaire() {
  const statut = lire('status.txt').trim();
  const echec = statut.startsWith('echec:') ? statut.slice(6) : '';
  const liste = reseaux().map((n, i) => `
      <label class="reseau"><input type="radio" name="ssid" value="${esc(n.ssid)}" data-ouvert="${n.ouvert ? 1 : 0}"${i === 0 ? ' checked' : ''}>
        <span class="nom">${esc(n.ssid)}${n.ouvert ? ' <span class="ouvert">· sans mot de passe</span>' : ''}</span>
        <span class="sig" aria-hidden="true">${barres(n.signal)}</span></label>`).join('');
  return page('Wi-Fi du cadre', `
    <h1>Connecter le cadre à votre Wi-Fi</h1>
    ${echec ? `<p class="erreur">La connexion à «&nbsp;${esc(echec)}&nbsp;» a échoué. Vérifiez le mot de passe et réessayez.</p>` : ''}
    <form method="post" action="/connect">
      <h2>1. Votre réseau</h2>
      <fieldset class="reseaux">
        ${liste || '<p class="petit">Aucun réseau trouvé autour du cadre.</p>'}
        <input type="radio" name="ssid" value="${AUTRE}" id="r-autre" class="cache"${liste ? '' : ' checked'}>
        <label class="reseau autre" for="r-autre"><span class="nom">Mon réseau n'est pas dans la liste</span></label>
        <div class="autre-nom">
          <input type="text" name="autre" placeholder="Nom exact de votre réseau Wi-Fi" maxlength="32" autocapitalize="off" autocorrect="off" spellcheck="false">
          <p class="petit">Même si votre box masque ce nom. Respectez les majuscules.</p>
        </div>
      </fieldset>

      <div id="bloc-mdp">
        <h2>2. Mot de passe du Wi-Fi</h2>
        <input type="password" id="mdp" name="password" placeholder="Mot de passe" maxlength="64" autocomplete="off">
        <label class="afficher"><input type="checkbox" id="voir"> Afficher le mot de passe</label>
        <p class="petit">Relisez-le avant de valider : majuscules et espaces comptent.</p>
      </div>

      <button type="submit">Connecter le cadre</button>
    </form>
    <p class="petit">Pendant la connexion, votre téléphone quitte le Wi&#8209;Fi «&nbsp;${esc(SSID_AP)}&nbsp;». S'il le retrouve ensuite, c'est que la connexion a échoué : rejoignez-le à nouveau pour réessayer.</p>
    <script>
      // Afficher le mot de passe ; le masquer pour un réseau sans mot de passe.
      var mdp = document.getElementById('mdp');
      document.getElementById('voir').onchange = function () { mdp.type = this.checked ? 'text' : 'password'; };
      function majMdp() {
        var choix = document.querySelector('input[name=ssid]:checked');
        var ouvert = choix && choix.dataset.ouvert === '1';
        document.getElementById('bloc-mdp').style.display = ouvert ? 'none' : '';
        if (ouvert) mdp.value = '';
        if (choix && choix.id === 'r-autre') document.querySelector('input[name=autre]').focus();
      }
      document.querySelectorAll('input[name=ssid]').forEach(function (r) { r.onchange = majMdp; });
      majMdp();
    </script>`);
}

function pageEnCours(ssid) {
  return page('Connexion en cours', `
    <h1>Connexion à « ${esc(ssid)} »…</h1>
    <p>Le cadre se connecte à votre Wi-Fi. Votre téléphone va quitter le réseau « ${esc(SSID_AP)} ».</p>
    <p class="petit">Si « ${esc(SSID_AP)} » réapparaît d'ici une minute, la connexion a échoué :
      reconnectez-vous-y pour réessayer.</p>`);
}

function erreur(res, message) {
  res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page('Erreur', `<h1>Oups</h1><p class="erreur">${esc(message)}</p><p><a href="/" style="color:#8cf">Revenir</a></p>`));
}

// Corps d'un formulaire POST, 4 Ko au plus.
function corps(req, suite) {
  let data = '';
  req.setEncoding('utf8');
  req.on('data', (d) => {
    data += d;
    if (data.length > 4096) { req.destroy(); data = null; }
  });
  req.on('end', () => { if (data !== null) suite(new URLSearchParams(data)); });
}

// saisi : nom tapé à la main, donc réseau peut-être masqué (wifi-setup.sh le cherche alors par son nom).
function enregistrer(ssid, password, saisi) {
  const tmp = path.join(DEPOT, 'request.json.part');
  fs.writeFileSync(tmp, JSON.stringify({ ssid, password, saisi }), { mode: 0o600 });
  fs.renameSync(tmp, path.join(DEPOT, 'request.json'));
}

const serveur = http.createServer((req, res) => {
  try { fs.writeFileSync(path.join(DEPOT, 'activite'), String(Date.now())); } catch { /* sans importance */ }

  // Portail captif : toute adresse autre que la nôtre est renvoyée vers la page.
  const hote = (req.headers.host || '').replace(/:\d+$/, '');
  if (PORT === 80 && hote !== AP_IP) {
    res.writeHead(302, { Location: `http://${AP_IP}/` });
    return res.end();
  }

  if (req.method === 'POST' && req.url === '/connect') {
    return corps(req, (p) => {
      const choix = p.get('ssid') || '';
      const ssid = (choix === AUTRE ? p.get('autre') || '' : choix).trim();
      const password = p.get('password') || '';
      const octets = Buffer.byteLength(ssid);
      if (octets < 1 || octets > 32 || /[\x00-\x1f]/.test(ssid)) {
        return erreur(res, choix === AUTRE ? 'Indiquez le nom exact de votre réseau Wi-Fi.' : 'Nom de réseau invalide.');
      }
      // Réseau protégé et champ vide : le dire tout de suite, sans attendre l'échec de la connexion.
      if (!password && reseaux().some((n) => n.ssid === ssid && !n.ouvert)) {
        return erreur(res, `Indiquez le mot de passe de « ${ssid} ».`);
      }
      if (password && (password.length < 8 || password.length > 64 || /[\x00-\x1f]/.test(password))) {
        return erreur(res, 'Le mot de passe Wi-Fi doit faire de 8 à 64 caractères.');
      }
      try {
        enregistrer(ssid, password, choix === AUTRE);
      } catch (e) {
        console.error('wifi-portal : écriture impossible :', e.message);
        return erreur(res, 'Le cadre n\'a pas pu enregistrer votre choix.');
      }
      console.log(`wifi-portal : réseau choisi « ${ssid} »`);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(pageEnCours(ssid));
    });
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(pageFormulaire());
});

serveur.listen(PORT, AP_IP, () => {
  // Le port 80 demande root : une fois ouvert, on redevient un simple utilisateur.
  if (RUN_AS && process.getuid && process.getuid() === 0) {
    process.initgroups(RUN_AS, RUN_AS);
    process.setgid(RUN_AS);
    process.setuid(RUN_AS);
  }
  console.log(`wifi-portal : http://${AP_IP}${PORT === 80 ? '' : ':' + PORT}/ (utilisateur ${require('os').userInfo().username})`);
});
