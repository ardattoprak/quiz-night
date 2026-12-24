import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it } from "vitest";

// Text on the screen goes through say(), or it shows up in one language only.
const SHOWN = new Set(["title", "alt", "placeholder", "aria-label", "label", "hint"]);
const FINE = /^(Quiz Night|EN|TR|JSON|PIN|you@example\.com|select private\.add_host.*|https:\/\/.*)$/;

it("keeps no sentence outside say()", () => {
  const found: string[] = [];
  const files = (readdirSync("src", { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx") && !f.includes("dev/preview"));
  for (const file of files) {
    const source = ts.createSourceFile(file, readFileSync(`src/${file}`, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const check = (text: string) => {
      const t = text.replace(/&\w+;/g, "").trim();
      if (/\p{L}{2}/u.test(t) && !FINE.test(t)) found.push(`${file}: ${t}`);
    };
    const visit = (node: ts.Node) => {
      if (ts.isJsxText(node)) check(node.text);
      if (ts.isJsxAttribute(node) && SHOWN.has(node.name.getText()) && node.initializer && ts.isStringLiteral(node.initializer)) check(node.initializer.text);
      // {open ? "Close" : "Open"} and {`${n} left`}
      if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) literals(node.expression);
      ts.forEachChild(node, visit);
    };
    const literals = (node: ts.Node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) check(node.text);
      else if (ts.isTemplateExpression(node)) [node.head, ...node.templateSpans.map((s) => s.literal)].forEach((part) => check(part.text));
      else if (ts.isConditionalExpression(node)) [node.whenTrue, node.whenFalse].forEach(literals);
      else if (ts.isBinaryExpression(node)) literals(node.right);
      else if (ts.isParenthesizedExpression(node)) literals(node.expression);
    };
    visit(source);
  }
  expect(found).toEqual([]);
});
