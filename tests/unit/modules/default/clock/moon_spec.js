const moment = require("moment-timezone");
const SunCalc = require("suncalc");

describe("Clock: rise and set of the moon", () => {
	let clock;

	beforeAll(async () => {
		vi.stubGlobal("config", { timeFormat: 24 });
		vi.stubGlobal("moment", moment);
		vi.stubGlobal("SunCalc", SunCalc);
		vi.stubGlobal("Module", { register: (name, module) => { clock = module; } });
		await import("../../../../../modules/default/clock/clock");
		clock.config = { lat: 48.86, lon: 2.35 };
	});

	afterAll(() => vi.unstubAllGlobals());

	it("gives the current pass if the moon is up, the next one otherwise", () => {
		let up = 0;
		for (let hour = 0; hour < 24 * 29; hour++) {
			const now = moment.tz("2027-01-01T00:30", "Europe/Paris").add(hour, "hours");
			const { rise, set, visible } = clock.moonPass(now);
			expect(set - rise).toBeGreaterThan(0);
			expect(set - rise).toBeLessThan(20 * 3600 * 1000);
			expect(set > now).toBe(true);
			// At the minute of the rise, the two calculations of SunCalc differ slightly
			if (Math.abs(rise - now) > 600000) expect(rise <= now).toBe(visible);
			if (visible) up++;
		}
		expect(up).toBeGreaterThan(200);
	});
});
