import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { guestDate } from "../src/guestDay.js";

// Keep each practice group separate, even when two workshops run on the same day.
const [campus = "pajulahti", ...extra] = process.argv.slice(2);
if (extra.length || !["pajulahti", "kisakallio"].includes(campus))
  throw new Error("Usage: npm run pilot:roster -- [pajulahti|kisakallio]");
const day = guestDate();
const group = randomBytes(4).toString("hex");
const event = "HARJ-" + group.toUpperCase();
const rows = [
  "Sähköposti;Saapumispäivä;Lähtöpäivä;Tapahtumakoodi",
  `aino.${group}@example.invalid;${day};${day};${event}-A`,
  `eeli.${group}@example.invalid;${day};${day};${event}-B`,
];
await mkdir("tmp", { recursive: true });
const file = join("tmp", `${campus}-${day}-${group}.csv`);
await writeFile(file, "\uFEFF" + rows.join("\r\n") + "\r\n", { flag: "wx" });
console.log(file);
