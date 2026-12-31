const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

describe("MMM-Photos : retour des photos après une erreur", () => {
	it("efface l'erreur et relance le diaporama", () => {
		vi.useFakeTimers();
		const { document } = new JSDOM("<body></body>").window;
		let photos;
		const source = fs.readFileSync(path.resolve(__dirname, "../../../../modules/MMM-Photos/MMM-Photos.js"), "utf8");
		const context = { register: (name, module) => { photos = module; } };
		new Function("Module", "Log", "document", "Image", source)(context, { info () {}, warn () {}, error () {} }, document, function () {});
		photos.config = photos.defaults;
		photos.updateDom = () => document.body.replaceChildren(photos.getDom());
		const list = [{ url: "/a" }, { url: "/b" }];
		const layers = () => document.querySelectorAll(".mmm-ncp-layer").length;

		photos.socketNotificationReceived("PHOTOS_UPDATED", list);
		vi.advanceTimersByTime(600);
		expect(layers()).toBe(2);

		photos.socketNotificationReceived("AUTH_ERROR", "Accès refusé");
		expect(document.body.textContent).toBe("Accès refusé");
		expect(photos.rotationTimer).toBeNull();

		photos.socketNotificationReceived("PHOTOS_UPDATED", list);
		vi.advanceTimersByTime(600);
		expect(document.body.textContent).not.toContain("Accès refusé");
		expect(layers()).toBe(2);
		expect(photos.currentIndex).toBeGreaterThanOrEqual(0);
		expect(photos.rotationTimer).not.toBeNull();

		// Au hasard, sans répétition : chaque photo une fois par tour, une photo ajoutée comprise
		photos.photos = ["a", "b", "c", "d"].map((url) => ({ url }));
		photos.seenPhotos = new Set();
		photos.currentIndex = -1;
		const tour = (n) => Array.from({ length: n }, () => photos.photos[photos.currentIndex = photos.getNextIndex()].url);
		expect(tour(4).sort()).toEqual(["a", "b", "c", "d"]);
		const next = tour(2);
		photos.photos = [...photos.photos, { url: "e" }];
		expect([...next, ...tour(3)].sort()).toEqual(["a", "b", "c", "d", "e"]);
		vi.useRealTimers();
	});
});
