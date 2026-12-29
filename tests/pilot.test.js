import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { guestDate } from "../src/guestDay.js";
import { readStays } from "../surveyModel.js";

test("Each training roster imports two distinct fictional stays for the current Helsinki day", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "pilot-roster-"));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const script = join(import.meta.dirname, "../scripts/pilot-roster.js");
  const days = new Set([guestDate()]);
  const emails = new Set();
  const codes = new Set();
  for (const campus of [undefined, "pajulahti", "kisakallio"]) {
    const file = execFileSync(process.execPath, campus ? [script, campus] : [script], {
      cwd,
      encoding: "utf8",
    }).trim();
    days.add(guestDate());
    assert.match(
      file,
      /^tmp[\\/](pajulahti|kisakallio)-\d{4}-\d{2}-\d{2}-[a-f0-9]{8}\.csv$/,
    );
    assert.ok(file.includes((campus || "pajulahti") + "-"));
    const { rows } = readStays(readFileSync(join(cwd, file), "utf8"));
    assert.equal(rows.length, 2);
    assert.ok(rows.every((r) => !("name" in r)));
    for (const [i, row] of rows.entries()) {
      assert.ok(days.has(row.checkIn));
      assert.equal(row.checkOut, row.checkIn);
      assert.match(row.email, /^(aino|eeli)\.[a-f0-9]{8}@example\.invalid$/);
      assert.match(row.code, /^HARJ-[0-9A-F]{8}-[AB]$/);
      assert.ok(row.code.endsWith(i ? "-B" : "-A"));
      emails.add(row.email);
      codes.add(row.code);
    }
  }
  for (const args of [["../other"], ["kisakallio", "pajulahti"]])
    assert.throws(() => execFileSync(process.execPath, [script, ...args], { cwd, stdio: "pipe" }));
  assert.equal(emails.size, 6);
  assert.equal(codes.size, 6);
  assert.equal(readdirSync(join(cwd, "tmp")).length, 3);
});
