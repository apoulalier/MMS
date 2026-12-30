/*
 * Extinction de l'écran aux heures choisies dans Config (« Éteindre l'écran la nuit »). Le Raspberry Pi reste allumé.
 *
 * L'horaire vient de config/miroir-etat.json (champ `ecran`, écrit par getconfigmm.sh) : { jours: [lundi, …, dimanche] }
 *   { on: "06:30", off: "23:00" }  allumé entre ces heures ; off <= on : jusqu'à cette heure le lendemain
 *   { on: "06:30", off: null }     reste allumé jusqu'au jour suivant
 *   null                           reste éteint toute la journée
 *
 * Pourquoi « on-digital » : environ 3 s après sa mise en veille, l'écran signale un rebranchement et le bureau (labwc) le
 * rallume. Forcer l'état de la prise HDMI fait ignorer ce signal ; « detect » rend la main au système au rallumage.
 * Un redémarrage du Pi oublie ce réglage : l'écran revient toujours en débranchant puis rebranchant le miroir.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SORTIE = /^[A-Za-z]+(-[A-Za-z])?-\d+$/; // HDMI-A-1
const DEMARRAGE = 15 * 60; // s : après un démarrage du Pi, l'écran reste allumé au moins ce temps
const ESSAIS = 3; // l'écran se rallume malgré tout : on arrête d'insister jusqu'au prochain horaire

const minutes = (heure) => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3));

// Les sept jours, ou null si l'écran doit rester allumé (réglage désactivé ou illisible).
function joursDe (ecran) {
	const jours = ecran && ecran.jours;
	if (!Array.isArray(jours) || jours.length !== 7) return null;
	const valable = (j) => j === null || (j && HEURE.test(j.on) && (j.off === null || HEURE.test(j.off)));
	return jours.every(valable) ? jours : null;
}

// L'écran doit-il être allumé à cette date ? (heure locale du miroir)
function allume (jours, date) {
	const maintenant = date.getHours() * 60 + date.getMinutes();
	const rang = (date.getDay() + 6) % 7; // lundi = 0
	const jour = jours[rang];
	const veille = jours[(rang + 6) % 7];
	if (jour && maintenant >= minutes(jour.on) && (!jour.off || jour.off <= jour.on || maintenant < minutes(jour.off))) return true;
	if (!veille) return false;
	if (!veille.off) return Boolean(jour) && maintenant < minutes(jour.on); // « reste allumé » jusqu'à l'allumage du jour
	return veille.off <= veille.on && maintenant < minutes(veille.off);
}

// Lance une commande ; `entree` est écrite sur son entrée standard. Rend sa sortie, ou lève une erreur.
function lancer (commande, args, { entree, env } = {}) {
	return new Promise((resolve, reject) => {
		const p = execFile(commande, args, { timeout: 10000, env: { ...process.env, ...env } }, (err, sortie) => (err ? reject(err) : resolve(String(sortie))));
		p.stdin.on("error", () => {});
		p.stdin.end(entree);
	});
}

class Ecran {
	constructor (options = {}) {
		this.lancer = lancer;
		this.pause = (ms) => new Promise((r) => setTimeout(r, ms));
		this.uptime = os.uptime;
		this.dossier = process.env.XDG_RUNTIME_DIR || `/run/user/${process.getuid ? process.getuid() : 0}`;
		this.drm = "/sys/class/drm";
		this.synchro = "/run/systemd/timesync/synchronized";
		Object.assign(this, options);
		// Sorties éteintes par ce programme : en mémoire vive, donc gardé si le serveur redémarre, oublié si le Pi redémarre.
		this.marque = path.join(this.dossier, "miroir-ecran-eteint");
		this.essais = 0;
		this.occupe = false;
		this.message = "";
	}

	// Une seule ligne de journal par changement, pas une par vérification.
	dire (texte) {
		if (texte !== this.message) console.log(`[MMM-ConfigSplash] Écran : ${texte}`);
		this.message = texte;
	}

	eteintes () {
		try {
			return fs.readFileSync(this.marque, "utf8").split("\n").filter((s) => SORTIE.test(s));
		} catch {
			return [];
		}
	}

	wlopm (...args) {
		const session = ["wayland-0", "wayland-1"].find((w) => fs.existsSync(path.join(this.dossier, w)));
		if (!session) throw new Error("bureau Wayland absent");
		return this.lancer("wlopm", args, { env: { XDG_RUNTIME_DIR: this.dossier, WAYLAND_DISPLAY: session } });
	}

	// État de la prise HDMI : « on-digital » (toujours branchée) ou « detect » (automatique).
	async prise (sortie, etat) {
		const carte = fs.readdirSync(this.drm).find((c) => (/^card\d+-/).test(c) && c.replace(/^card\d+-/, "") === sortie);
		if (!carte) throw new Error(`prise ${sortie} introuvable`);
		await this.lancer("sudo", ["-n", "/usr/bin/tee", `/sys/class/drm/${carte}/status`], { entree: etat });
	}

	// L'heure est-elle sûre ? Sans pile, le Pi démarre avec une heure ancienne, corrigée par Internet.
	async heureSure () {
		if (this.heureOk || fs.existsSync(this.synchro)) return (this.heureOk = true);
		const sortie = await this.lancer("timedatectl", ["show", "-p", "NTPSynchronized", "--value"]).catch(() => "");
		return (this.heureOk = sortie.trim() === "yes");
	}

	async eteindre () {
		const allumees = (await this.wlopm()).split("\n").map((l) => l.trim().split(/\s+/)).filter(([s, etat]) => etat === "on" && SORTIE.test(s)).map(([s]) => s);
		if (!allumees.length || this.essais > ESSAIS) return;
		if (++this.essais > ESSAIS) {
			this.dire("il se rallume tout seul, il reste allumé jusqu'au prochain horaire");
			return this.rallumer();
		}
		for (const sortie of allumees) await this.prise(sortie, "on-digital"); // refusé : rien n'est éteint
		fs.writeFileSync(this.marque, [...new Set([...this.eteintes(), ...allumees])].join("\n"));
		await this.pause(2000);
		for (const sortie of allumees) await this.wlopm("--off", sortie);
		this.dire("éteint, selon l'horaire choisi dans Config");
	}

	async rallumer () {
		const sorties = this.eteintes();
		if (!sorties.length) return;
		for (const sortie of sorties) await this.wlopm("--on", sortie);
		await this.pause(5000);
		for (const sortie of sorties) await this.prise(sortie, "detect");
		fs.rmSync(this.marque, { force: true });
		if (this.essais <= ESSAIS) this.dire("rallumé");
	}

	// Appelé régulièrement avec les deux fichiers d'état (null : absent ou en cours d'écriture).
	async verifier (miroir, wifi, date = new Date()) {
		if (this.occupe) return;
		this.occupe = true;
		try {
			if (miroir) this.miroir = miroir;
			const { ecran, claimed, configured } = this.miroir || {};
			const jours = claimed === false || configured === false ? null : joursDe(ecran);
			if (!jours || allume(jours, date)) {
				await this.rallumer();
				this.essais = 0;
				return;
			}
			// Déjà éteint : une panne d'Internet pendant la nuit ne rallume pas l'écran. Sinon, il ne s'éteint pas pendant
			// l'installation (Wi-Fi à choisir), juste après un démarrage, ou si l'heure n'est pas sûre.
			if (!this.eteintes().length) {
				const reseau = !wifi || ["connecte", "arret"].includes(wifi.phase);
				if (!reseau || this.uptime() < DEMARRAGE || !(await this.heureSure())) return;
			}
			await this.eteindre();
		} catch (err) {
			this.dire(`commande impossible (${String(err.message).trim().split("\n").pop()})`);
		} finally {
			this.occupe = false;
		}
	}
}

module.exports = { Ecran, allume, joursDe };
