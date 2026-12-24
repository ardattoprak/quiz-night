import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import { TR } from "@/core/tr";
import { translateTo } from "@/core/i18n";
import { AVATARS, STICKERS, TEAM_PRESETS } from "@/core/theme";

/** Every sentence the code shows: say("…"), translate("…"), and the labels kept in lists. */
function sentences(): Map<string, string> {
  const found = new Map<string, string>();
  const visit = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) {
        if (name !== "dev") visit(path);
        continue;
      }
      if (!/\.tsx?$/.test(name)) continue;
      const src = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true);
      const add = (n: ts.Node) => {
        if (ts.isStringLiteralLike(n)) found.set(n.text, path);
        else if (ts.isConditionalExpression(n)) [n.whenTrue, n.whenFalse].forEach(add);
      };
      (function walk(n: ts.Node) {
        if (ts.isCallExpression(n) && /^(say|translate|out\.push)$/.test(n.expression.getText()) && n.arguments[0]) add(n.arguments[0]);
        if (ts.isPropertyAssignment(n) && /^(label|message)$/.test(n.name.getText())) add(n.initializer);
        if (ts.isVariableDeclaration(n) && /^(MESSAGES|\w+_LABEL)$/.test(n.name.getText()) && n.initializer && ts.isObjectLiteralExpression(n.initializer)) {
          n.initializer.properties.forEach((p) => ts.isPropertyAssignment(p) && add(p.initializer));
        }
        ts.forEachChild(n, walk);
      })(src);
    }
  };
  visit("src");
  [...AVATARS, ...STICKERS].forEach((x) => found.set(x.label, "theme.ts"));
  TEAM_PRESETS.forEach((x) => found.set(x.name, "theme.ts"));
  return found;
}

/** The same in both languages. */
const SAME = new Set(["Video", "Koala", "Panda", "A", "B", "C", "D"]);

it("has Turkish for every sentence", () => {
  const missing = [...sentences()].filter(([text]) => !(text in TR) && !SAME.has(text)).map(([text, path]) => `${path}: ${text}`);
  expect(missing).toEqual([]);
});

it("has no Turkish without a sentence", () => {
  const used = sentences();
  expect(Object.keys(TR).filter((text) => !used.has(text))).toEqual([]);
});

it("keeps the same blanks in both languages", () => {
  const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  expect(Object.entries(TR).filter(([en, tr]) => blanks(en) !== blanks(tr))).toEqual([]);
});

it("fills in the blanks", () => {
  expect(translateTo("en", "{n} seconds", { n: 5 })).toBe("5 seconds");
  expect(translateTo("tr", "{n} seconds", { n: 5 })).toBe("5 saniye");
  expect(translateTo("tr", "Something new")).toBe("Something new");
});
