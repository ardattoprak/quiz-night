// Writes the two language versions of the site: docs/index.html (Turkish) and
// docs/en/index.html (English). In site/index.html every sentence stands as
// ⟦Turkish¦English⟧. Run `npm run site` after a change.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const at = (path) => new URL(path, import.meta.url);
const source = readFileSync(at("./index.html"), "utf8");
const page = (n) => {
  const html = source.replace(/⟦([^⟦⟧¦]*)¦([^⟦⟧¦]*)⟧/g, (_, ...both) => both[n]);
  if (/[⟦⟧¦]/.test(html)) throw new Error("A ⟦Turkish¦English⟧ pair is not closed.");
  return html;
};

mkdirSync(at("../docs/en"), { recursive: true });
writeFileSync(at("../docs/index.html"), page(0));
writeFileSync(at("../docs/en/index.html"), page(1));
writeFileSync(at("../docs/.nojekyll"), "");

// `npm run site -- --serve` also shows it at http://localhost:3200.
if (process.argv.includes("--serve")) {
  const { createServer } = await import("node:http");
  const TYPES = { html: "text/html; charset=utf-8", webp: "image/webp", jpg: "image/jpeg", png: "image/png" };
  createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname.replace(/\/$/, "/index.html");
    try {
      const body = readFileSync(at(`../docs${path}`));
      res.writeHead(200, { "content-type": TYPES[path.split(".").pop()] ?? "application/octet-stream" }).end(body);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }).listen(3200, "127.0.0.1", () => console.log("http://localhost:3200"));
}
