const http = require("node:http");
const CalendarFetcher = require("../../../../../modules/default/calendar/calendarfetcher");

describe("Calendar failures", () => {
	describe("retries", () => {
		const HOUR = 60 * 60 * 1000;
		let server, status, fetcher;

		beforeAll(async () => {
			server = http.createServer((req, res) => {
				if (status === 0) return req.socket.destroy();
				res.writeHead(status);
				res.end("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR");
			});
			await new Promise((resolve) => server.listen(0, resolve));
		});
		afterAll(() => server.close());

		const minutes = async (times) => {
			const delays = [];
			fetcher.scheduleNextFetch = (delay) => delays.push(delay / 60000);
			for (let i = 0; i < times; i++) await fetcher.fetchCalendar();
			return delays;
		};

		beforeEach(() => {
			fetcher = new CalendarFetcher(`http://localhost:${server.address().port}`, HOUR, [], 10, 365, null, false, false);
		});

		it("tries again soon after a network failure, then at the usual pace", async () => {
			status = 0;
			expect(await minutes(7)).toEqual([1, 2, 5, 10, 20, 30, 60]);
			status = 200;
			expect(await minutes(1)).toEqual([60]);
			status = 0;
			expect(await minutes(1)).toEqual([1]);
		});

		it("backs off when the server keeps failing", async () => {
			status = 503;
			expect(await minutes(8)).toEqual([1, 2, 5, 10, 20, 30, 120, 240]);
		});

		it("does not hurry for a wrong address", async () => {
			status = 404;
			expect(await minutes(2)).toEqual([120, 120]);
		});
	});

	describe("display", () => {
		let calendar;

		beforeAll(() => {
			global.Module = { register: (name, definition) => (calendar = definition) };
			require("../../../../../modules/default/calendar/calendar");
		});

		it("keeps the error until every failed calendar answers", () => {
			const module = Object.create(calendar);
			Object.assign(module, {
				identifier: "id",
				name: "calendar",
				config: { calendars: [{ url: "a" }, { url: "b" }] },
				calendarData: {},
				calendarDisplayer: {},
				failedCalendars: new Set(),
				error: null,
				translate: (key) => key,
				updateDom: () => {}
			});
			const receive = (notification, url) => module.socketNotificationReceived(notification, { id: "id", url, events: [], checksum: 1, error_type: "X" });
			receive("CALENDAR_ERROR", "b");
			expect(module.error).toBe("MODULE_CONFIG_ERROR");
			receive("CALENDAR_EVENTS", "a");
			expect(module.error).toBe("MODULE_CONFIG_ERROR");
			receive("CALENDAR_EVENTS", "b");
			expect(module.error).toBeNull();
		});
	});
});
