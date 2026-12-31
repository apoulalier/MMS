describe("Open-Meteo : commune dans le titre", () => {
	let openmeteo;

	const weatherModule = (answer) => {
		const provider = Object.create(openmeteo);
		provider.config = { lat: 48.11, lon: 7.2 };
		provider.delegate = { config: { appendLocationNameToHeader: true }, updateDom: vi.fn() };
		provider.fetchData = answer;
		return provider;
	};

	beforeEach(async () => {
		vi.useFakeTimers();
		vi.resetModules();
		vi.stubGlobal("WeatherProvider", { register: (name, provider) => { openmeteo = provider; } });
		await import("../../../../../modules/default/weather/providers/openmeteo");
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	it("redemande après un échec et redessine tous les blocs, sans attendre la météo suivante", async () => {
		const answer = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockResolvedValue({ city: "Labaroche" });
		const blocks = [weatherModule(answer), weatherModule(answer)];
		blocks.forEach((block) => block.fetchLocation());
		await vi.advanceTimersByTimeAsync(29000);
		expect(blocks[0].delegate.updateDom).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2000);
		blocks.forEach((block) => block.fetchLocation());
		await vi.advanceTimersByTimeAsync(3600000);
		expect(answer).toHaveBeenCalledTimes(3);
		for (const block of blocks) {
			expect(block.fetchedLocation()).toBe("Labaroche");
			expect(block.delegate.updateDom).toHaveBeenCalledTimes(1);
		}
	});

	it("ne redemande pas quand aucune ville n'est proche", async () => {
		const answer = vi.fn().mockResolvedValue({ city: null });
		const block = weatherModule(answer);
		block.fetchLocation();
		await vi.advanceTimersByTimeAsync(3600000);
		expect(answer).toHaveBeenCalledTimes(1);
		expect(block.fetchedLocation()).toBe("");
	});
});
