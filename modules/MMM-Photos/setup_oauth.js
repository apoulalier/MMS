#!/usr/bin/env node

/**
 * MMM-Photos : autorisation Nextcloud (OAuth2)
 *
 * À lancer une seule fois pour relier le miroir à un compte Nextcloud.
 * Le script démarre un petit serveur web local, ouvre le navigateur sur la page
 * de connexion Nextcloud, reçoit la réponse (callback) et enregistre les jetons
 * dans tokens.json.
 *
 * Utilisation :
 *   node setup_oauth.js \
 *     --nextcloudUrl https://cloud.example.com \
 *     --clientId <client-id> \
 *     --clientSecret <client-secret> \
 *     --username <identifiant-nextcloud>
 */

const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { exec } = require("child_process");
const axios = require("axios");

// HTML-escape to prevent XSS in callback responses
function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Parse command line arguments
function parseArgs() {
  const args = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i].replace(/^--/, "");
    args[key] = argv[i + 1];
  }
  return args;
}

const args = parseArgs();

const NEXTCLOUD_URL = (args.nextcloudUrl || "").replace(/\/+$/, "");
const CLIENT_ID = args.clientId;
const CLIENT_SECRET = args.clientSecret;
const USERNAME = args.username || "";
const CALLBACK_PORT = parseInt(args.port, 10) || 9876;
const CALLBACK_HOST = args.host || "localhost";
const REDIRECT_URI = `http://${CALLBACK_HOST}:${CALLBACK_PORT}/callback`;
const TOKEN_FILE = path.join(__dirname, "tokens.json");

if (!NEXTCLOUD_URL || !CLIENT_ID || !CLIENT_SECRET) {
  console.error("Paramètres manquants !\n");
  console.error("Utilisation :");
  console.error("  node setup_oauth.js \\");
  console.error("    --nextcloudUrl https://cloud.example.com \\");
  console.error("    --clientId <id-client> \\");
  console.error("    --clientSecret <secret-client> \\");
  console.error("    --username <identifiant-nextcloud>  (facultatif, mais conseillé)");
  console.error("    --host 192.168.1.100  (facultatif, par défaut : localhost)");
  console.error("    --port 9876  (facultatif, par défaut : 9876)");
  process.exit(1);
}

// Generate and store state for CSRF protection
const STATE = crypto.randomBytes(16).toString("hex");

// Build authorization URL (Nextcloud built-in OAuth2)
const authUrl = new URL(`${NEXTCLOUD_URL}/index.php/apps/oauth2/authorize`);
authUrl.searchParams.set("response_type", "code");
authUrl.searchParams.set("client_id", CLIENT_ID);
authUrl.searchParams.set("redirect_uri", REDIRECT_URI);
authUrl.searchParams.set("state", STATE);

// Open browser cross-platform
function openBrowser(targetUrl) {
  const platform = process.platform;
  let cmd;
  if (platform === "win32") {
    cmd = `start "" "${targetUrl}"`;
  } else if (platform === "darwin") {
    cmd = `open "${targetUrl}"`;
  } else {
    cmd = `xdg-open "${targetUrl}"`;
  }
  exec(cmd, (err) => {
    if (err) {
      console.log("\nImpossible d'ouvrir le navigateur automatiquement.");
      console.log("Ouvre toi-même cette adresse dans un navigateur :\n");
      console.log(targetUrl);
    }
  });
}

// Exchange authorization code for tokens (Nextcloud OAuth2 token endpoint)
async function exchangeCodeForTokens(code) {
  const tokenUrl = `${NEXTCLOUD_URL}/index.php/apps/oauth2/api/v1/token`;

  const params = new URLSearchParams();
  params.append("grant_type", "authorization_code");
  params.append("code", code);
  params.append("redirect_uri", REDIRECT_URI);
  params.append("client_id", CLIENT_ID);
  params.append("client_secret", CLIENT_SECRET);

  const response = await axios.post(tokenUrl, params.toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    timeout: 30000,
  });

  return response.data;
}

// Save tokens to file
function saveTokens(tokenData) {
  const tokens = {
    access_token: tokenData.access_token,
    refresh_token: tokenData.refresh_token,
    token_type: tokenData.token_type,
    expires_in: tokenData.expires_in || 3600,
    expires_at: Date.now() + (tokenData.expires_in || 3600) * 1000,
    nextcloud_url: NEXTCLOUD_URL,
    username: USERNAME,
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
  };

  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2), "utf8");
  // Restrict file permissions (non-Windows)
  if (process.platform !== "win32") {
    fs.chmodSync(TOKEN_FILE, 0o600);
  }
  return tokens;
}

// Start local HTTP server to receive callback
const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://localhost:${CALLBACK_PORT}`);

  if (parsedUrl.pathname === "/callback") {
    const code = parsedUrl.searchParams.get("code");
    const error = parsedUrl.searchParams.get("error");
    const returnedState = parsedUrl.searchParams.get("state");

    // Validate OAuth2 state parameter (CSRF protection)
    if (!returnedState || returnedState !== STATE) {
      console.error("\nContrôle anti-CSRF (paramètre state) :");
      console.error("  Attendu :  ", STATE);
      console.error("  Reçu :     ", returnedState);
      console.error("  URL complète :", req.url);

      // If Nextcloud doesn't return state, warn but allow (setup is localhost-only)
      if (!returnedState) {
        console.warn("\n[ATTENTION] Nextcloud n'a pas renvoyé le paramètre state.");
        console.warn("  On continue sans ce contrôle (configuration locale uniquement).\n");
      } else {
        res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
        res.end(`
          <html><body style="font-family:sans-serif;text-align:center;padding:50px;">
            <h1 style="color:red;">Erreur de sécurité (CSRF)</h1>
            <p>Le paramètre state OAuth2 ne correspond pas. La demande est refusée.</p>
          </body></html>
        `);
        return;
      }
    }

    if (error) {
      const errorDesc = escapeHtml(parsedUrl.searchParams.get("error_description"));
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`
        <html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h1 style="color:red;">Erreur</h1>
          <p>L'authentification a échoué : ${escapeHtml(error)}</p>
          <p>${errorDesc}</p>
        </body></html>
      `);
      console.error(`\nErreur : ${error} - ${parsedUrl.searchParams.get("error_description")}`);
      server.close();
      process.exit(1);
    }

    if (!code) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`
        <html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h1 style="color:red;">Erreur</h1>
          <p>Aucun code d'autorisation reçu.</p>
        </body></html>
      `);
      return;
    }

    try {
      console.log("\nCode d'autorisation reçu. Échange contre les jetons en cours...");
      const tokenData = await exchangeCodeForTokens(code);
      const saved = saveTokens(tokenData);

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`
        <html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h1 style="color:green;">Connexion réussie !</h1>
          <p>Jetons enregistrés dans <code>tokens.json</code>.</p>
          <p>Tu peux fermer cette fenêtre.</p>
          <p>Le module Photos du miroir peut maintenant utiliser le compte Nextcloud.</p>
        </body></html>
      `);

      console.log("\nJetons enregistrés avec succès !");
      console.log(`  Expiration du jeton d'accès : ${new Date(saved.expires_at).toLocaleString()}`);
      console.log(`  Fichier des jetons : ${TOKEN_FILE}`);
      console.log("\nConfiguration terminée. Redémarre MagicMirror !");

      setTimeout(() => {
        server.close();
        process.exit(0);
      }, 1000);
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`
        <html><body style="font-family:sans-serif;text-align:center;padding:50px;">
          <h1 style="color:red;">Échec de l'échange des jetons</h1>
          <p>${escapeHtml(err.message)}</p>
        </body></html>
      `);
      console.error("\nÉchec de l'échange des jetons :", err.response?.data || err.message);
      server.close();
      process.exit(1);
    }
  } else {
    res.writeHead(404);
    res.end("Page introuvable");
  }
});

server.listen(CALLBACK_PORT, "0.0.0.0", () => {
  console.log("=".repeat(60));
  console.log("  MMM-Photos : autorisation Nextcloud (OAuth2)");
  console.log("=".repeat(60));
  console.log(`\nServeur de retour démarré : http://${CALLBACK_HOST}:${CALLBACK_PORT}`);
  console.log(`URI de redirection : ${REDIRECT_URI}`);
  console.log("\n--- Ouvre cette adresse dans ton navigateur : ---\n");
  console.log(authUrl.toString());
  console.log("\n" + "-".repeat(60) + "\n");

  openBrowser(authUrl.toString());
});
