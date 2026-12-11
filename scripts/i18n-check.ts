// Lists interface strings that have no Spanish translation yet:
//   npm run i18n:check            missing strings, with where they're used
//   npm run i18n:check -- --unused   also catalog entries no code uses anymore
import path from "node:path";
import { es } from "../src/lib/i18n/messages/es";
import { collectMessageKeys, markers } from "./i18n-keys";

const keys = collectMessageKeys(path.join(process.cwd(), "src"));
const seen = new Set<string>();
const missing = keys.filter((key) => !(key.text in es) && !seen.has(key.text) && seen.add(key.text));
for (const key of missing) console.log(`${key.file}:${key.line}\t${JSON.stringify(key.text)}`);

const mismatched = Object.entries(es).filter(([english, spanish]) => markers(english).join() !== markers(spanish).join());
for (const [english] of mismatched) console.log(`placeholders differ\t${JSON.stringify(english)}`);

const used = new Set(keys.map((key) => key.text));
const unused = Object.keys(es).filter((text) => !used.has(text));
if (process.argv.includes("--unused")) for (const text of unused) console.log(`unused\t${JSON.stringify(text)}`);

console.error(`${used.size} strings: ${missing.length} missing, ${mismatched.length} with different placeholders, ${unused.length} unused`);
process.exitCode = missing.length > 0 || mismatched.length > 0 ? 1 : 0;
