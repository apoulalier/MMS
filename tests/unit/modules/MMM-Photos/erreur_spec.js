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
		vi.useRealTimers();
	});
});
