// Parse the export in the host's browser. Only confirmed names and roster references leave it.
function readRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  const csv = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') {
      if (quoted && csv[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ",") {
      row.push(value.trim());
      value = "";
    } else if (!quoted && (c === "\n" || c === "\r")) {
      if (c === "\r" && csv[i + 1] === "\n") i++;
      row.push(value.trim());
      rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (quoted)
    throw new Error(
      "The CSV has an unfinished quoted field. Export the guest list again.",
    );
  row.push(value.trim());
  rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

export function guestNameKey(name: string) {
  return name.trim().normalize("NFKC").toLowerCase().replace(/\s+/g, " ");
}

export function readGoingGuests(csv: string, goingOnly = false) {
  const [header = [], ...rows] = readRows(csv);
  const headers = header.map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const column = (...names: string[]) =>
    headers.findIndex((h) => names.includes(h));
  const full = column("name", "guestname", "fullname", "displayname");
  const first = column("firstname"),
    last = column("lastname");
  const status = column(
    "status",
    "rsvp",
    "rsvpstatus",
    "rsvpresponse",
    "attendancestatus",
    "response",
  );
  if (full < 0 && first < 0)
    throw new Error("Choose a Partiful CSV with a Name or First Name column.");
  if (status < 0 && !goingOnly) return { needsConfirmation: true as const };
  const occurrences = new Map<string, number>();
  const guests: { name: string; rosterKey: string }[] = [];
  for (const row of rows) {
    if (
      status >= 0 &&
      !["going", "yes", "attending"].includes(row[status]?.toLowerCase())
    )
      continue;
    const name =
      full >= 0 ? row[full] : [row[first], row[last]].filter(Boolean).join(" ");
    if (!name) continue;
    if (name.length > 60)
      throw new Error(
        "A guest name exceeds 60 characters. Shorten it in the CSV and import again.",
      );
    const key = guestNameKey(name);
    const occurrence = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, occurrence);
    guests.push({ name, rosterKey: "csv/" + key + "/" + occurrence });
  }
  if (!guests.length)
    throw new Error(
      "This export has no Going guests. Choose Going when exporting from Partiful.",
    );
  if (guests.length > 250)
    throw new Error("This table holds up to 250 guests.");
  return { needsConfirmation: false as const, guests };
}
