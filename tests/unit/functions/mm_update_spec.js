const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const SCRIPT = path.resolve(__dirname, "../../../mm-update.sh");
const tools = ["jq", "git", "flock"].every((tool) => spawnSync(tool, ["--version"]).status === 0);

/**
 * mm-update.sh sur un faux miroir : v1.0.0 et v1.1.0, dont l'installation crée le fichier « dep » (les dépendances).
 * MagicMirror répond si ce fichier est là. systemctl, sudo, curl et sleep sont remplacés.
 */
describe.skipIf(!tools)("mm-update.sh : mise à jour interrompue", () => {
	let root;
	let mirror;

	const git = (cwd, ...args) => {
		const result = spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...args], { cwd, encoding: "utf8" });
		if (result.status !== 0) throw new Error(result.stderr);
		return result.stdout.trim();
	};
	const stateFile = () => path.join(mirror, "config", "mm-update-etat.json");
	const state = () => JSON.parse(fs.readFileSync(stateFile(), "utf8"));
	const version = () => fs.readFileSync(path.join(mirror, "VERSION"), "utf8").trim();
	const installed = () => fs.existsSync(path.join(mirror, "dep")) && fs.readFileSync(path.join(mirror, "dep"), "utf8").trim();

	const run = (env = {}) => spawnSync("bash", [SCRIPT, "v1.1.0", "3"], {
		encoding: "utf8",
		env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, MM_DIR: mirror, MM_UPDATE_LOCK: path.join(root, "lock"), MM_PORT: "8080", MM_HEALTH_TIMEOUT: "1", ...env }
	});

	/**
	 * Miroir débranché pendant l'installation de v1.1.0 : dépôt déjà changé, dépendances effacées.
	 * @param {object} extra champs du compte rendu
	 */
	const interrupt = (extra = {}) => {
		const from = `1.0.0 (${git(mirror, "rev-parse", "--short", "HEAD")})`;
		git(mirror, "checkout", "-q", "v1.1.0");
		fs.writeFileSync(path.join(mirror, "VERSION"), "");
		fs.writeFileSync(path.join(mirror, ".git", "index.lock"), "");
		fs.writeFileSync(stateFile(), JSON.stringify({ status: "en_cours", target: "v1.1.0", from, requestId: 3, ...extra }));
	};

	beforeEach(() => {
		root = fs.mkdtempSync(path.join(os.tmpdir(), "mm-update-"));
		const origin = path.join(root, "origin");
		mirror = path.join(root, "mirror");
		const bin = path.join(root, "bin");
		fs.mkdirSync(origin);
		fs.mkdirSync(bin);
		for (const [name, body] of Object.entries({
			systemctl: "exit 0",
			sudo: "exit 0",
			sleep: "exec /bin/sleep 0.2",
			curl: "case \"$*\" in *localhost*) [ -f dep ] ;; *) [ -z \"${OFFLINE:-}\" ] ;; esac"
		})) fs.writeFileSync(path.join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });

		git(origin, "init", "-q", "-b", "main");
		fs.writeFileSync(path.join(origin, ".gitignore"), "/config/*\n/dep\n");
		fs.writeFileSync(path.join(origin, "mm-install.sh"), "#!/bin/bash\n[ \"$(cat VERSION)\" != \"${BROKEN:-}\" ] && cat VERSION > dep\n", { mode: 0o755 });
		for (const v of ["1.0.0", "1.1.0"]) {
			fs.writeFileSync(path.join(origin, "VERSION"), `${v}\n`);
			git(origin, "add", "-A");
			git(origin, "commit", "-qm", v);
			git(origin, "tag", `v${v}`);
		}
		git(root, "clone", "-q", origin, mirror);
		git(mirror, "checkout", "-q", "v1.0.0");
		fs.mkdirSync(path.join(mirror, "config"));
	});
	afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

	it("installe la version demandée, puis ne refait rien", () => {
		expect(run().status).toBe(0);
		expect([state().status, version(), installed()]).toEqual(["ok", "1.1.0", "1.1.0"]);
		run();
		expect(state().message).toBe("Déjà en version v1.1.0");
	});

	it("reprend l'installation alors que le dépôt est déjà sur la version demandée", () => {
		interrupt();
		expect(run().status).toBe(0);
		expect([state().status, version(), installed()]).toEqual(["ok", "1.1.0", "1.1.0"]);
		expect(state().from).toMatch(/^1\.0\.0 /);
	});

	it("revient à la version d'avant si la reprise échoue", () => {
		interrupt();
		expect(run({ BROKEN: "1.1.0" }).status).toBe(1);
		expect([state().status, version(), installed()]).toEqual(["rollback", "1.0.0", "1.0.0"]);
	});

	it("termine un retour interrompu, et abandonne après 3 interruptions", () => {
		for (const extra of [{ rollback: true, tries: 1 }, { tries: 3 }]) {
			git(mirror, "checkout", "-qf", "v1.0.0");
			fs.rmSync(path.join(mirror, "dep"), { force: true });
			interrupt(extra);
			expect(run().status).toBe(1);
			expect([state().status, version(), installed()]).toEqual(["rollback", "1.0.0", "1.0.0"]);
		}
	});

	it("sans Internet, reste à reprendre", () => {
		interrupt();
		expect(run({ OFFLINE: "1" }).status).toBe(4);
		expect(state().status).toBe("en_cours");
		expect(run().status).toBe(0);
		expect([state().status, installed()]).toEqual(["ok", "1.1.0"]);
	});
});
