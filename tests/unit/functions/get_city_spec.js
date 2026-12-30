const { getCity } = require("#server_functions");

describe("Ville des blocs météo (/lieu)", () => {
	const ask = async (query, answer) => {
		fetch = vi.fn(answer);
		const res = { statusCode: 200, json: vi.fn() };
		res.status = vi.fn((code) => Object.assign(res, { statusCode: code }));
		await getCity({ query }, res);
		return { status: res.statusCode, city: res.json.mock.calls[0][0].city, calls: fetch.mock.calls.length };
	};
	const communes = (...names) => async () => ({ ok: true, json: async () => names.map((nom) => ({ nom })) });

	it("en France, donne la commune du service officiel, demandée une seule fois", async () => {
		const village = { lat: "48.1137", lon: "7.2012" };
		expect(await ask(village, communes("Labaroche"))).toEqual({ status: 200, city: "Labaroche", calls: 1 });
		expect(await ask(village, communes("Autre"))).toEqual({ status: 200, city: "Labaroche", calls: 0 });
	});

	it("hors de France, donne la ville la plus proche de la liste locale", async () => {
		expect((await ask({ lat: "50.8503", lon: "4.3517" }, communes())).city).toBe("Bruxelles");
		expect((await ask({ lat: "0", lon: "-30" }, communes())).city).toBeNull();
	});

	it("si le service ne répond pas, ne donne pas de ville voisine et redemande ensuite", async () => {
		const place = { lat: "48.39", lon: "-4.486" };
		expect(await ask(place, async () => { throw new Error("coupure"); })).toEqual({ status: 502, city: null, calls: 1 });
		expect((await ask(place, communes("Brest"))).city).toBe("Brest");
	});

	it("sans position valable, ne demande rien", async () => {
		expect(await ask({}, communes("Paris"))).toEqual({ status: 200, city: null, calls: 0 });
	});
});
