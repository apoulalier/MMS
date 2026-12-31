/*
 * Ville et pays d'une photo d'après ses coordonnées GPS, sans aucun appel réseau : les coordonnées d'une photo de famille
 * ne quittent pas le miroir. Sert aussi au nom de la ville des blocs météo (getCity, js/server_functions.js).
 *
 * villes.tsv.gz : 130 000 villes de plus de 1 000 habitants (GeoNames, licence CC BY 4.0, https://www.geonames.org ;
 * tirées du paquet npm all-the-cities 3.1.0, sans les quartiers). Une ligne « #FR » par pays, puis « nom, latitude,
 * longitude » séparés par des tabulations. Hors de France, 1 400 villes ont leur nom français (Londres, Séville) : noms
 * GeoNames tirés du paquet npm i18n-cities 1.4.0.
 */
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const FILE = path.join(__dirname, "villes.tsv.gz");
const MAX_KM = 50; // au-delà (mer, désert), aucune ville ne décrit le lieu
const KEEP_MS = 60 * 1000; // la liste ne reste en mémoire que pendant une synchronisation

let list = null;
let timer = null;
const known = new Map(); // lieux déjà cherchés : la liste n'est pas relue à chaque synchronisation

function loadList () {
  clearTimeout(timer);
  timer = setTimeout(() => { list = null; }, KEEP_MS);
  timer.unref();
  if (list) return list;
  const names = [];
  const countries = [];
  const coords = [];
  let country = "";
  for (const line of zlib.gunzipSync(fs.readFileSync(FILE)).toString("utf8").split("\n")) {
    if (line.startsWith("#")) {
      country = line.slice(1);
    } else if (line) {
      const [name, lat, lon] = line.split("\t");
      names.push(name);
      countries.push(country);
      coords.push(Number(lat), Number(lon));
    }
  }
  list = { names, countries, coords: Float32Array.from(coords) };
  return list;
}

/**
 * Ville la plus proche : { name: « Londres | Royaume-Uni », city: « Londres », flag: « gb » }, ou null (trop loin de
 * toute ville, coordonnées invalides).
 */
function placeOf (latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const key = `${latitude},${longitude}`;
  if (!known.has(key)) known.set(key, search(latitude, longitude));
  return known.get(key);
}

function search (latitude, longitude) {
  const { names, countries, coords } = loadList();
  // Distance à plat autour du point : suffisant à cette échelle. Un degré de latitude = 111 km.
  const shrink = Math.cos((latitude * Math.PI) / 180);
  let best = -1;
  let bestSquare = (MAX_KM / 111) ** 2;
  for (let i = 0; i < names.length; i++) {
    const dLat = coords[2 * i] - latitude;
    let dLon = Math.abs(coords[2 * i + 1] - longitude);
    if (dLon > 180) dLon = 360 - dLon;
    dLon *= shrink;
    const square = dLat * dLat + dLon * dLon;
    if (square < bestSquare) {
      bestSquare = square;
      best = i;
    }
  }
  if (best < 0) return null;
  const country = new Intl.DisplayNames(["fr"], { type: "region" }).of(countries[best]);
  return { name: `${names[best]} | ${country}`, city: names[best], flag: countries[best].toLowerCase() };
}

module.exports = { placeOf };
