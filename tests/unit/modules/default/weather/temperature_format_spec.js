const path = require("node:path");
const nunjucks = require("nunjucks");
const WeatherUtils = require("../../../../../modules/default/weather/weatherutils");

const templates = path.join(__dirname, "../../../../../modules/default/weather");
const date = { format: () => "10:00" };

describe("Weather: temperatures written the same way in every type", () => {
	let weather;

	beforeAll(async () => {
		vi.stubGlobal("config", { language: "fr", units: "metric" });
		vi.stubGlobal("WeatherUtils", WeatherUtils);
		vi.stubGlobal("formatTime", () => "10:00");
		vi.stubGlobal("Module", { register: (name, module) => { weather = module; } });
		await import("../../../../../modules/default/weather/weather");
	});

	afterAll(() => vi.unstubAllGlobals());

	/**
	 * Text of the three templates.
	 * @param {object} config The options.
	 * @param {number} temperature In °C.
	 * @returns {string[]} current, hourly, forecast.
	 */
	const draw = (config, temperature) => {
		const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(templates));
		env.addFilter("translate", (key, values) => values?.DEGREE ?? key);
		const module = { ...weather, nunjucksEnvironment: () => env, config: { ...weather.defaults, showPrecipitationAmount: true, showUVIndex: true, ...config } };
		module.addFilters();
		const values = { date, temperature, minTemperature: temperature, maxTemperature: temperature, precipitationAmount: 0.3, uv_index: 0 };
		const current = { ...values, windSpeed: 1, nextSunAction: () => "sunset", cardinalWindDirection: () => "N", feelsLike: () => temperature };
		return Object.entries({ current, hourly: [values], forecast: [values] })
			.map(([type, data]) => env.render(`${type}.njk`, { config: module.config, [type]: data, indoor: {} }).replace(/<!--.*?-->/gs, "").replace(/<[^>]*>/g, " "));
	};

	it.each([
		["rounded", { roundTemp: true }, 12.3, "12°", "0.30 mm"],
		["point", {}, 12.3, "12.3°", "0.30 mm"],
		["comma", { decimalSymbol: "," }, 12.3, "12,3°", "0,30 mm"],
		["rounded after the conversion to °F", { roundTemp: true, tempUnits: "imperial" }, 12.4, "54°", "0.30 mm"],
		["no minus before zero", {}, -0.04, "0.0°", "0.30 mm"],
		["no minus before a rounded zero", { roundTemp: true }, -0.4, "0°", "0.30 mm"]
	])("%s", (name, config, temperature, expected, rain) => {
		for (const text of draw({ units: "metric", tempUnits: "metric", ...config }, temperature)) {
			expect(text.match(/-?[\d.,]+°/g).every((found) => found === expected)).toBe(true);
			expect(text).toContain(rain);
		}
	});
});
