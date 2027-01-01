const path = require("node:path");
const nunjucks = require("nunjucks");

describe("Forecast template", () => {
	it("shows the same days each time it is drawn, without today", () => {
		const env = new nunjucks.Environment(new nunjucks.FileSystemLoader(path.join(__dirname, "../../../../../modules/default/weather")));
		for (const filter of ["translate", "unit", "roundValue", "decimalSymbol"]) env.addFilter(filter, (value) => value);
		env.addFilter("calcNumSteps", (days) => days.length);
		const forecast = ["mon", "tue", "wed"].map((day) => ({ date: { format: () => day } }));
		const draw = () => env.render("forecast.njk", { config: { ignoreToday: true }, forecast }).match(/mon|tue|wed/g);
		expect(draw()).toEqual(["tue", "wed"]);
		expect(draw()).toEqual(["tue", "wed"]);
	});
});
