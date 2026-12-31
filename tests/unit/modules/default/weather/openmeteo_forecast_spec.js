const moment = require("moment");

describe("Open-Meteo : prévisions", () => {
	let provider;

	beforeEach(async () => {
		vi.resetModules();
		vi.stubGlobal("moment", moment);
		vi.stubGlobal("WeatherObject", class {});
		vi.stubGlobal("WeatherProvider", { register: (name, openmeteo) => { provider = Object.create(openmeteo); } });
		await import("../../../../../modules/default/weather/providers/openmeteo");
		provider.config = { type: "forecast", lat: 48.11, lon: 7.2, maxNumberOfDays: 8 };
	});

	afterEach(() => vi.unstubAllGlobals());

	it("donne la probabilité de pluie du jour, pas la part d'heures pluvieuses", () => {
		const [day] = provider.generateWeatherObjectsFromForecast({ daily: [{ precipitation_probability_max: 90, precipitation_hours: 6 }] });
		expect(day.precipitationProbability).toBe(90);
		expect(provider.getQueryParameters()).toContain("precipitation_probability_max");
	});

	it("prend l'heure et le jour du lieu, pas ceux du cadre", () => {
		const now = moment().startOf("hour").add(20, "minutes");
		const at = (n, unit) => moment(now).startOf("hour").add(n, unit);
		vi.stubGlobal("WeatherObject", class { isDayTime () { return true; } });
		const weather = provider.generateWeatherDayFromCurrentWeather({
			current_weather: { time: now, temperature: 3, weathercode: 0 },
			hourly: [-2, -1, 0, 1, 2].map((n) => ({ time: at(n, "hours"), uv_index: n })),
			daily: [-26, -2, 22].map((n) => ({ time: at(n, "hours"), temperature_2m_max: n }))
		});
		expect([weather.uv_index, weather.maxTemperature]).toEqual([0, -2]);
		provider.config.type = "current";
		const params = new URLSearchParams(provider.getQueryParameters());
		expect(moment(params.get("end_date")).diff(moment(params.get("start_date")), "days")).toBe(2);
	});

	it("demande un jour de plus que les 8 affichés, pour pouvoir commencer à demain", () => {
		const params = new URLSearchParams(provider.getQueryParameters());
		expect(moment(params.get("end_date")).diff(moment(params.get("start_date")), "days")).toBe(8);
	});
});
