const NodeHelper = require("../../../js/node_helper");

describe("NodeHelper.checkFetchError", () => {
	it("tells a missing Internet connection from other failures", () => {
		const failure = (code) => NodeHelper.checkFetchError(new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code }) }));
		expect(failure("EAI_AGAIN")).toBe("MODULE_ERROR_NO_CONNECTION");
		expect(failure("ENETUNREACH")).toBe("MODULE_ERROR_NO_CONNECTION");
		expect(failure("ECONNRESET")).toBe("MODULE_ERROR_UNSPECIFIED");
		expect(NodeHelper.checkFetchError(new Error("HTTP 401"))).toBe("MODULE_ERROR_UNAUTHORIZED");
	});
});
