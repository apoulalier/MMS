/* MagicMirror
 * Module : MMM-Atmoce
 *
 * Lecture d'une passerelle Atmoce (MC100 / MG100) en Modbus TCP, sans dépendance.
 * LECTURE SEULE : seule la fonction Modbus 0x03 (lecture de registres) est utilisée.
 *
 * Registres repris de deux projets libres (la documentation officielle n'est pas publique) :
 * pacorola/Atmoce_battery_HA et mrmk/autel_ems_micro.
 */
const net = require("node:net");

const EXCEPTIONS = {
  1: "fonction non supportée",
  2: "adresse de registre inconnue",
  3: "valeur invalide",
  4: "erreur interne de la passerelle",
  6: "passerelle occupée"
};

class ModbusClient {
  constructor({ host, port = 502, unit = 1, timeout = 5000 }) {
    Object.assign(this, { host, port, unit, timeout, transaction: 0, pending: null });
  }

  connect() {
    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: this.host, port: this.port });
      this.socket = socket;
      this.buffer = Buffer.alloc(0);
      const timer = setTimeout(() => socket.destroy(new Error("la passerelle ne répond pas")), this.timeout);
      socket.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
      socket.on("data", (chunk) => this.onData(chunk));
      socket.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
        this.fail(err);
      });
      socket.on("close", () => {
        clearTimeout(timer);
        const err = new Error("connexion fermée par la passerelle");
        reject(err);
        this.fail(err);
      });
    });
  }

  get connected() {
    return Boolean(this.socket) && !this.socket.destroyed;
  }

  close() {
    if (this.socket) this.socket.destroy();
  }

  fail(err) {
    const request = this.pending;
    if (!request) return;
    this.pending = null;
    clearTimeout(request.timer);
    request.reject(err);
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    // Une trame = 6 octets d'en-tête + la longueur annoncée aux octets 4-5
    while (this.buffer.length >= 6) {
      const size = 6 + this.buffer.readUInt16BE(4);
      if (this.buffer.length < size) return;
      const frame = this.buffer.subarray(0, size);
      this.buffer = this.buffer.subarray(size);

      const request = this.pending;
      if (!request || frame.length < 9 || frame.readUInt16BE(0) !== request.transaction) continue;
      this.pending = null;
      clearTimeout(request.timer);
      const { address, count } = request;
      if (frame[7] & 0x80) {
        request.reject(new Error(`registre ${address} : ${EXCEPTIONS[frame[8]] || `exception ${frame[8]}`}`));
      } else if (frame[7] !== 3 || frame[8] !== count * 2 || frame.length < 9 + count * 2) {
        request.reject(new Error(`registre ${address} : réponse inattendue`));
      } else {
        request.resolve(frame.subarray(9, 9 + count * 2));
      }
    }
  }

  /** Lit `count` registres de 16 bits. Une seule requête à la fois : toujours attendre (await) la précédente. */
  read(address, count) {
    return new Promise((resolve, reject) => {
      if (!this.connected) {
        reject(new Error("non connecté"));
        return;
      }
      this.transaction = (this.transaction + 1) & 0xffff;
      const request = Buffer.alloc(12);
      request.writeUInt16BE(this.transaction, 0);
      request.writeUInt16BE(6, 4); // longueur de la suite
      request[6] = this.unit;
      request[7] = 3; // lecture de registres
      request.writeUInt16BE(address, 8);
      request.writeUInt16BE(count, 10);
      const timer = setTimeout(() => this.fail(new Error(`registre ${address} : délai dépassé`)), this.timeout);
      this.pending = { transaction: this.transaction, address, count, resolve, reject, timer };
      this.socket.write(request);
    });
  }
}

const BATTERY_STATUS = { 1: "charging", 2: "discharging", 99: "idle" };

/** Valeurs instantanées, en watts (batterie : > 0 décharge, réseau : > 0 soutirage). */
async function readLive(client) {
  // Puissances lues d'un bloc pour rester cohérentes entre elles
  const powers = await client.read(60069, 6);
  const pv = powers.readUInt32BE(0);
  const battery = powers.readInt32BE(4);
  const grid = powers.readInt32BE(8);
  const status = (await client.read(60067, 1)).readUInt16BE(0);
  const soc = (await client.read(60095, 1)).readUInt16BE(0);
  return {
    battery: { soc, power: battery, status: BATTERY_STATUS[status] || null },
    grid,
    pv,
    home: pv + battery + grid // calculé : la passerelle ne donne pas cette valeur
  };
}

const TODAY_REGISTERS = { gridImport: 60188, gridExport: 60182, batteryCharged: 60170, batteryDischarged: 60176, pv: 60164 };

/** Compteurs du jour, en kWh. Un compteur que la passerelle ne connaît pas vaut null. */
async function readToday(client) {
  const today = {};
  for (const [name, address] of Object.entries(TODAY_REGISTERS)) {
    try {
      today[name] = (await client.read(address, 2)).readUInt32BE(0) / 100;
    } catch (err) {
      if (!client.connected) throw err;
      today[name] = null;
    }
  }
  return today;
}

module.exports = { ModbusClient, readLive, readToday };
