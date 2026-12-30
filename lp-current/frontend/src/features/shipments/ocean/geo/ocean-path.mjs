// Schematic fairways only. These drawing vertices are never exposed as calls,
// directions for navigation, or measurements of the ship's position.
const links = new Map();
const gateways = new Map();
function junction(x, y, ports = "") {
  const node = [x, y];
  links.set(node, new Map());
  for (const code of ports.split(" ").filter(Boolean)) gateways.set(code, node);
  return node;
}
function lane(...points) {
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index];
    if (!links.has(a)) links.set(a, new Map());
    if (!links.has(b)) links.set(b, new Map());
    const dx = Math.abs(b[0] - a[0]);
    const length = Math.hypot(Math.min(dx, 360 - dx) * Math.cos((a[1] + b[1]) * Math.PI / 360), b[1] - a[1]);
    links.get(a).set(b, length);
    links.get(b).set(a, length);
  }
}
const east = junction(124, 30, "CNSHA CNNGB CNTAC CNNTG");
const south = junction(116, 20, "CNYTN CNSHK CNGZG HKHKG VNHPH PHMNL");
const japan = junction(141, 31, "JPTYO JPYOK JPOSA JPUKB JPNGO");
const busan = junction(129, 33.5, "KRPUS");
const singapore = junction(104.5, 1.3, "SGSIN MYTPP THLCH THBKK IDJKT IDSUB");
const pacific = junction(-149, 39);
const central = junction(-146, 29);
const panama = junction(-79.9, 9.4, "PACTB PAMIT COCTG");
const caribbean = junction(-78, 16, "CUMZO DOMAN");
const florida = junction(-79.4, 26, "USMIA");
const atlantic = junction(-74, 33, "USCHS USSAV USORF");
const europe = junction(-6, 49, "FRLEH GBSOU");
const gibraltar = junction(-5.5, 36, "ESALG ESCAR");
const indian = junction(74, 5, "LKCMB INBOM INNSA");
const arabia = junction(58, 15, "INMUN PKKHI AEJEA OMSLL");
const cape = junction(19, -36, "ZACPT");
const brazil = junction(-39, -24, "BRSSZ BRPNG ARBUE");
const oz = junction(154, -29, "AUSYD AUBNE AUMEL NZAKL NZTRG");
lane(junction(122, 36, "CNQIN CNTXG CNDLC CNLYG KRINC"), east, busan, [131, 30], japan);
lane(east, [132, 29], japan, [163, 39], [-178, 42], pacific,
  junction(-129, 39, "USOAK USLAX USLGB"), junction(-128, 48, "USSEA USTIW CAVAN"));
lane(east, junction(121, 25, "CNXMN CNFOC TWTXG TWKEL"), south, [109, 10], singapore);
lane(south, junction(122, 20, "TWKHH"), [134, 25], japan);
lane(japan, [162, 35], [-177, 35], central, [-121, 19], junction(-106, 13, "MXZLO"),
  [-90, 6], [-82, 5.8], [-79.5, 8.6], panama, caribbean, [-74, 19], [-73, 23], atlantic,
  junction(-69, 40, "USNYC CAHAL CAMTR"), [-40, 50], europe,
  [1.6, 51], junction(4, 53, "NLRTM BEANR DEHAM DEBRV GBFXT"));
lane(central, pacific);
lane(caribbean, [-85, 21], junction(-90, 24, "MXATM MXVER USHOU"), [-83, 23.6], florida, atlantic);
lane(caribbean, [-62, 15], [-48, 5], [-33, -6], brazil, [-12, -32], cape);
lane(panama, [-79.5, 8.6], [-82, 5.8], junction(-82, -12, "PECLL PECHY COBUN"), junction(-75, -33, "CLSAI CLVAP"));

lane(singapore, [103.5, 1], junction(99, 6, "MYPKG MYPEN"), [94, 6], junction(82, 5, "INMAA BDCGP"),
  indian, arabia, [44, 12.5], [38, 21], junction(32.55, 30, "EGSUZ"), junction(32.4, 32, "EGPSD"),
  junction(23, 34, "GRPIR"), junction(14, 36, "ITGIT"), [11, 37.6],
  junction(6, 38.5, "ESVLC ESBCN FRMRS ITGOA"), gibraltar, [-10, 37], europe);
lane(indian, [52, -15], junction(34, -34, "ZADUR KEMBA"), cape, [4, -23], junction(-1, 0, "NGLOS TGLFW"), [-19, 9], [-17, 30], gibraltar);
lane(south, [124, 18], [135, 2], [154, -9], oz, [178, -15], central);
lane(indian, junction(109, -26, "AUFRE"));
const peru = gateways.get("PECLL");
lane(central, [-111, -6], peru);

// Find a short connected sketch through the gateways, independent of time.
function corridor(a, b) {
  const start = gateways.get(a.code), end = gateways.get(b.code);
  if (!start || !end || start === end || Math.hypot(a.longitude - b.longitude, a.latitude - b.latitude) < 7) return [];
  const distances = new Map([[start, 0]]);
  const previous = new Map();
  const remaining = new Set(links.keys());
  while (remaining.size) {
    let next, best = Infinity;
    for (const node of remaining) {
      if (distances.get(node) < best) { best = distances.get(node); next = node; }
    }
    if (!next) return [];
    if (next === end) break;
    remaining.delete(next);
    for (const [other, length] of links.get(next)) {
      if (best + length < (distances.get(other) ?? Infinity)) {
        distances.set(other, best + length);
        previous.set(other, next);
      }
    }
  }
  const result = [];
  for (let node = end; node; node = previous.get(node)) result.unshift(node);
  return result;
}

export function chartSegments(segments) {
  let longitude;
  return segments.map(({from, to, mode}) => {
    const knots = (mode ?? "sea") === "sea" && from.code && to.code ? corridor(from, to) : [];
    const project = ([lon, lat]) => {
      if (longitude != null) lon += 360 * Math.round((longitude - lon) / 360);
      longitude = lon;
      return [lon, -lat];
    };
    const point = port => Number.isFinite(port.longitude) && Number.isFinite(port.latitude)
      ? project([port.longitude, port.latitude]) : null;
    const start = point(from);
    const via = knots.map(project);
    const finish = point(to);
    return { start, finish, points: start && finish ? [start, ...via, finish] : [] };
  });
}
