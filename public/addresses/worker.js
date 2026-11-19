// Street indexes use U.S. Census TIGER ranges, DataSF addresses and GeoNames postal names.
async function loadFile(url) {
  const response = await fetch(url);
  if (!response.ok || !response.body)
    throw new Error("Could not load address suggestions.");
  return response.body.pipeThrough(new DecompressionStream("gzip"));
}
const streetTypes = {
  street: "st",
  avenue: "ave",
  boulevard: "blvd",
  road: "rd",
  drive: "dr",
  lane: "ln",
  place: "pl",
  court: "ct",
  terrace: "ter",
  circle: "cir",
  parkway: "pkwy",
  square: "sq",
  way: "way",
};
function searchKey(text) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((word) => streetTypes[word] || word.replace(/^0+(\d)/, "$1"))
    .join(" ");
}
let addressIndex;
function loadAddressIndex() {
  if (!addressIndex) {
    addressIndex = (async () => {
      const stream = await loadFile("/addresses/sf.gz");
      const [streets, landmarks] = await new Response(stream).json();
      return {
        streets: streets.map(([name, zip, deltas, suffixes]) => {
          let number = 0;
          return {
            name,
            zip,
            words: searchKey(name).split(" "),
            numbers: deltas
              .map((delta) => String((number += delta)))
              .concat(suffixes),
          };
        }),
        landmarks: landmarks.map(([name, address, zip]) => ({
          name,
          address,
          zip,
          key: searchKey(name + " " + address),
        })),
      };
    })().catch(() => null);
  }
  return addressIndex;
}
function sfSuggestions(raw, index) {
  const query = searchKey(raw);
  const found = [],
    seen = new Set();
  function add(title, detail, value, streetAddress = value) {
    const key = searchKey(streetAddress);
    if (!seen.has(key) && !seen.has(searchKey(value)) && found.length < 6) {
      seen.add(key);
      seen.add(searchKey(value));
      found.push({ title, detail, value });
    }
  }
  if (!query || !index || query.length < 2) return found;
  const local = query
    .replace(/\bsan francisco\b|\bsf\b|\bcalifornia\b|\bca\b/g, " ")
    .trim();
  let tokens = local.split(/\s+/).filter(Boolean);
  const zip = /^\d{5}$/.test(tokens[tokens.length - 1]) ? tokens.pop() : "";
  if (!tokens.length && !zip) return found;
  function cityRow(name, address, postal) {
    const city = "San Francisco, CA" + (postal ? " " + postal : "");
    const fullAddress = address + ", " + city;
    add(
      name || address,
      name ? address + " · " + city : city,
      (name ? name + ", " : "") + fullAddress,
      fullAddress,
    );
  }
  const matchWords = (words, terms) =>
    terms.every((t) => words.some((w) => w.startsWith(t)));
  for (const place of index.landmarks) {
    if ((!zip || zip === place.zip) && matchWords(place.key.split(" "), tokens))
      cityRow(place.name, place.address, place.zip);
    if (found.length === 6) return found;
  }
  const house = /^\d+[a-z]?$/.test(tokens[0]) ? tokens.shift() : "";
  const streets = index.streets.filter(
    (street) =>
      (!zip || street.zip === zip) && matchWords(street.words, tokens),
  );
  for (const exact of house ? [true, false] : [false]) {
    for (const street of streets) {
      for (const number of street.numbers) {
        const normalized = number.toLowerCase();
        if (
          house &&
          (exact ? normalized !== house : !normalized.startsWith(house))
        )
          continue;
        cityRow("", number + " " + street.name, street.zip);
        if (found.length === 6) return found;
      }
    }
  }
  return found;
}
const directions = {
  north: "n",
  south: "s",
  east: "e",
  west: "w",
  northeast: "ne",
  northwest: "nw",
  southeast: "se",
  southwest: "sw",
};
function streetKey(name) {
  return searchKey(name)
    .split(" ")
    .map((word) => directions[word] || word)
    .join(" ");
}
function coreStreet(key) {
  return key.replace(/^(?:n|s|e|w|ne|nw|se|sw)\s+/, "");
}
let californiaIndex;
async function readCaliforniaIndex() {
  const stream = await loadFile("/addresses/california.gz");
  const lines = (await new Response(stream).text()).split("\n");
  const localities = JSON.parse(lines[0]).map(([zip, city, bay]) => ({
    zip,
    city,
    key: searchKey(city),
    bay,
  }));
  const cityNames = new Set(localities.map((place) => place.key));
  const buckets = new Map();
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i],
      separator = line.indexOf("|");
    if (separator < 1) continue;
    const name = line.slice(0, separator),
      key = streetKey(name),
      core = coreStreet(key);
    const prefix = core.slice(0, 2);
    if (!buckets.has(prefix)) buckets.set(prefix, []);
    buckets
      .get(prefix)
      .push({ name, key, core, areas: line.slice(separator + 1) });
  }
  return { localities, cityNames, buckets };
}
function splitLocation(raw, index) {
  let value = raw.trim();
  const zipMatch = value.match(/(?:^|[\s,])(\d{5})(?:-\d{4})?\s*$/);
  if (zipMatch) value = value.slice(0, zipMatch.index).trim();
  value = value
    .replace(/(?:,?\s+)(?:ca|california)\s*$/i, "")
    .replace(/,\s*$/, "")
    .trim();
  const unitMatch = value.match(
    /(?:,\s*|\s+)((?:(?:apartment|apt\.?|unit|suite|ste\.?)\s*#?\s*|#\s*)[\w-]+)(?=\s*,|\s*$)/i,
  );
  const unit = unitMatch ? unitMatch[1].trim() : "";
  if (unitMatch)
    value =
      value.slice(0, unitMatch.index) +
      value.slice(unitMatch.index + unitMatch[0].length);
  const comma = value.lastIndexOf(",");
  let street = comma < 0 ? value : value.slice(0, comma).trim();
  let city = comma < 0 ? "" : searchKey(value.slice(comma + 1));
  if (comma < 0) {
    const words = value.split(/\s+/);
    for (
      let start = Math.max(1, words.length - 5);
      start < words.length;
      start++
    ) {
      const suffix = searchKey(words.slice(start).join(" "));
      if (index.cityNames.has(suffix) || suffix === "sf") {
        street = words.slice(0, start).join(" ");
        city = suffix;
        break;
      }
    }
  }
  if (city === "sf") city = "san francisco";
  const numbered = street.match(/^(\d+(?:-\d+|[a-z])?(?:\s+1\/2)?)\s+(.+)$/i);
  return {
    street,
    house: numbered ? numbered[1] : "",
    term: streetKey(numbered ? numbered[2] : street),
    city,
    unit,
    zip: zipMatch ? zipMatch[1] : "",
  };
}
function inStreetRange(encoded, number) {
  let last = 0;
  const parts = encoded.split(".");
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const from = last + parseInt(parts[i], 36);
    last = from + parseInt(parts[i + 1], 36);
    if (number < from) return false;
    if (number <= last) return true;
  }
  return false;
}
function californiaMatches(parts, index) {
  const { house, term, city, zip, unit, street } = parts;
  const core = coreStreet(term);
  const scored = [],
    cityFallback = [];
  const hasExactCity = index.cityNames.has(city);
  const matchesCity = (place) =>
    (!zip || place.zip === zip) &&
    (!city || (hasExactCity ? place.key === city : place.key.startsWith(city)));
  const number = house ? parseInt(house, 10) : null;
  for (const road of index.buckets.get(core.slice(0, 2)) || []) {
    if (!road.key.startsWith(term) && !road.core.startsWith(term)) continue;
    const exactName =
      road.core === core ||
      road.core.slice(0, road.core.lastIndexOf(" ")) === core;
    for (const encoded of road.areas.split(",")) {
      const split = encoded.indexOf(":");
      const place = index.localities[parseInt(encoded.slice(0, split), 36)];
      if (
        !matchesCity(place) ||
        (house && !inStreetRange(encoded.slice(split + 1), number))
      )
        continue;
      const title =
        (house ? house + " " : "") + road.name + (unit ? ", " + unit : "");
      const locale = place.city + ", CA " + place.zip;
      scored.push({
        title,
        detail: locale,
        value: title + ", " + locale,
        rank:
          (exactName ? 10 : 0) +
          (place.bay ? 2 : 0) +
          (road.key.startsWith(term) ? 1 : 0),
      });
    }
  }
  scored.sort(
    (a, b) =>
      b.rank - a.rank ||
      a.title.length - b.title.length ||
      a.detail.localeCompare(b.detail),
  );
  if (!scored.length && (city || zip)) {
    const seen = new Set();
    for (const place of index.localities) {
      if (!matchesCity(place) || seen.has(place.city)) continue;
      seen.add(place.city);
      const title = street + (unit ? ", " + unit : "");
      const locale = place.city + ", CA" + (zip ? " " + zip : "");
      if (title)
        cityFallback.push({
          title,
          detail: locale + " · City match",
          value: title + ", " + locale,
        });
      if (cityFallback.length === 6) break;
    }
  }
  return { streets: scored.slice(0, 12), cities: cityFallback };
}
async function addressSuggestions(raw) {
  const query = searchKey(raw);
  if (query.length < 2) return [];
  californiaIndex ||= readCaliforniaIndex().catch(() => null);
  const [sf, state] = await Promise.all([loadAddressIndex(), californiaIndex]);
  if (!state) return sfSuggestions(raw, sf);
  const parts = splitLocation(raw, state);
  const matches = californiaMatches(parts, state);
  const inSF =
    (!parts.city || "san francisco".startsWith(parts.city)) &&
    (!parts.zip ||
      state.localities.some(
        (place) => place.zip === parts.zip && place.key === "san francisco",
      ));
  const sanFrancisco = inSF
    ? sfSuggestions(parts.street + (parts.zip ? " " + parts.zip : ""), sf)
    : [];
  if (parts.unit) {
    for (const item of sanFrancisco) {
      item.value = item.value.replace(
        ", San Francisco, CA",
        ", " + parts.unit + ", San Francisco, CA",
      );
      item.detail += " · " + parts.unit;
    }
  }
  const ranked =
    parts.city || parts.zip
      ? [...sanFrancisco, ...matches.streets]
      : [
          ...sanFrancisco.slice(0, 2),
          ...matches.streets,
          ...sanFrancisco.slice(2),
        ];
  const seen = new Set();
  return [...ranked, ...(!ranked.length ? matches.cities : [])]
    .filter((result) => {
      const key = searchKey(result.value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 6);
}

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({
      id: data.id,
      rows: await addressSuggestions(data.query),
    });
  } catch {
    self.postMessage({ id: data.id, rows: [] });
  }
};
