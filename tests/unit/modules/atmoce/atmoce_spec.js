const net = require("node:net");
const { ModbusClient, readLive, readToday } = require("../../../../modules/MMM-Atmoce/atmoce");

// Batterie 73 %, en charge à 1150 W ; solaire 3200 W ; injection 1000 W. Compteur solaire du jour (60164) absent.
const REGISTERS = {
	60067: 1,
	60069: 0,
	60070: 3200,
	60071: 0xffff,
	60072: 0xfb82,
	60073: 0xffff,
	60074: 0xfc18,
	60095: 73,
	60188: 0,
	60189: 412,
	60182: 0,
	60183: 905,
	60170: 0,
	60171: 633,
	60176: 0,
	60177: 250
};

/**
 * Fausse passerelle : répond en deux morceaux, comme le réseau peut le faire.
 * @param {object} registers valeurs par adresse ; une adresse absente donne l'exception 2
 * @returns {Promise<net.Server>} le serveur, sur un port libre
 */
function fakeGateway (registers) {
	const server = net.createServer((socket) => {
		socket.on("error", () => {});
		socket.on("data", (request) => {
			const address = request.readUInt16BE(8);
			const values = Array.from({ length: request.readUInt16BE(10) }, (_, i) => registers[address + i]);
			const body = values.includes(undefined)
				? Buffer.from([request[6], 0x83, 2])
				: Buffer.concat([Buffer.from([request[6], 3, values.length * 2]), ...values.map((v) => Buffer.from([v >> 8, v & 0xff]))]);
			const header = Buffer.alloc(6);
			request.copy(header, 0, 0, 4);
			header.writeUInt16BE(body.length, 4);
			const frame = Buffer.concat([header, body]);
			socket.write(frame.subarray(0, 5));
			setTimeout(() => socket.write(frame.subarray(5)), 5);
		});
	});
	return new Promise((resolve) => {
		server.listen(0, "127.0.0.1", () => resolve(server));
	});
}

describe("MMM-Atmoce : lecture de la passerelle", () => {
	let server, client;

	beforeEach(async () => {
		server = await fakeGateway(REGISTERS);
		client = new ModbusClient({ host: "127.0.0.1", port: server.address().port, timeout: 500 });
		await client.connect();
	});

	afterEach(() => {
		client.close();
		server.close();
	});

	it("lit les valeurs instantanées, avec leur signe, et calcule la maison", async () => {
		expect(await readLive(client)).toEqual({
			battery: { soc: 73, power: -1150, status: "charging" },
			grid: -1000,
			pv: 3200,
			home: 1050
		});
	});

	it("lit les compteurs du jour ; un compteur inconnu vaut null", async () => {
		expect(await readToday(client)).toEqual({ gridImport: 4.12, gridExport: 9.05, batteryCharged: 6.33, batteryDischarged: 2.5, pv: null });
	});

	it("garde la même connexion d'une lecture à l'autre", async () => {
		const socket = client.socket;
		await readLive(client);
		await readLive(client);
		expect(client.socket).toBe(socket);
		expect(client.connected).toBe(true);
	});

	it("signale une passerelle qui coupe la connexion", async () => {
		const closed = new Promise((resolve) => {
			client.socket.once("close", resolve);
		});
		client.socket.destroy();
		await closed;
		await expect(readLive(client)).rejects.toThrow("non connecté");
	});
});

test("MMM-Atmoce : adresse sans passerelle, erreur et pas de blocage", async () => {
	const free = await fakeGateway({});
	const port = free.address().port;
	await new Promise((resolve) => {
		free.close(resolve);
	});
	await expect(new ModbusClient({ host: "127.0.0.1", port, timeout: 500 }).connect()).rejects.toThrow();
});
