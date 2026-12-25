// Fails if any app code reintroduces a shadow. Token overrides in globals.css are the second line of defence.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const roots = ["src/app", "src/components/ui", "src/components/shell", "src/features"];
const pattern = /(?<![\w-])(drop-)?shadow-(2xs|xs|sm|md|lg|xl|2xl|3xl|inner)\b|(?<![\w-])box-shadow\s*:|boxShadow|drop-shadow\(/;
const bad = [];
const walk = (dir) => {
  let entries;
  try { entries = readdirSync(dir); } catch { return; }
  for (const name of entries) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(tsx?|css)$/.test(name)) {
      readFileSync(path, "utf8").split("\n").forEach((line, i) => { if (pattern.test(line)) bad.push(`${path}:${i + 1}: ${line.trim()}`); });
    }
  }
};
roots.forEach(walk);
if (bad.length) { console.error("Shadows are not allowed:\n" + bad.join("\n")); process.exit(1); }
console.log("Flat UI check passed.");
