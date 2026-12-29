let config = {
	address: "0.0.0.0",
	ipWhitelist: [],
	timeFormat: 12,

	modules: [
		{
			module: "newsfeed",
			position: "bottom_bar",
			config: {
				feeds: [
					{
						title: "Horoscope",
						url: "http://localhost:8080/tests/mocks/newsfeed_horoscope.xml"
					}
				],
				descriptionLines: 2,
				updateInterval: 1000,
				animationSpeed: 0,
				showDescription: true
			}
		}
	]
};

/*************** DO NOT EDIT THE LINE BELOW ***************/
if (typeof module !== "undefined") {
	module.exports = config;
}
