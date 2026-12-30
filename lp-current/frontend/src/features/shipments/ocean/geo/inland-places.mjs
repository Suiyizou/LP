// Schematic city coordinates for common inland / rail hubs. These points are
// for route display only, not port or rail-station survey data.
const inlandRows = [
  ["USMES", "Minneapolis", 44.978, -93.265, "明尼阿波利斯", "MN|Minnesota"],
  ["CATOR", "Toronto", 43.653, -79.383, "多伦多|多倫多", "ON|Ontario"],
  ["USATL", "Atlanta", 33.749, -84.388, "亚特兰大|亞特蘭大", "GA|Georgia"],
  ["USCHI", "Chicago", 41.8781, -87.6298, "芝加哥", "IL|Illinois"],
  ["USDFW", "Dallas", 32.8998, -97.0403, "达拉斯|達拉斯", "TX|Texas"],
  ["USMEM", "Memphis", 35.1495, -90.049, "孟菲斯", "TN|Tennessee"],
  ["USMKC", "Kansas City", 39.0997, -94.5786, "堪萨斯城|堪薩斯城", "MO|Missouri"],
  ["USCMH", "Columbus", 39.9612, -82.9988, "哥伦布|哥倫布", "OH|Ohio"],
  ["USDET", "Detroit", 42.3314, -83.0458, "底特律", "MI|Michigan"],
  ["USCLT", "Charlotte", 35.2271, -80.8431, "夏洛特", "NC|North Carolina"],
  ["USIND", "Indianapolis", 39.7684, -86.1581, "印第安纳波利斯|印第安納波利斯", "IN|Indiana"],
  ["USSTL", "St. Louis", 38.627, -90.1994, "圣路易斯|聖路易斯", "MO|Missouri"]
];

export const inlandPlaces = inlandRows.map(([id, label, latitude, longitude, aliases, subdivisions]) => ({
  id,
  label,
  latitude,
  longitude,
  countryCode: id.slice(0, 2),
  aliases: aliases?.split("|") ?? [],
  subdivisions: subdivisions?.split("|") ?? [],
  kind: "inland"
}));
