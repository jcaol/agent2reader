/** The texts of the interface, read out of the source: for i18n-catalogue.test.ts and dev/e2e-i18n.mjs. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export interface Call {
  /** src/ui/HomeView.tsx:12 */
  at: string;
  fn: "t" | "tn" | "tx";
  /** The key in the dictionaries: the English text, of `tn` the plural. */
  en: string;
  /** `tn` only: the English for one. */
  one?: string;
}

const SRC = join(import.meta.dirname, "../src");

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "lang" ? [] : sources(join(dir, e.name))) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []);

/** Names, code and examples: the same in every language. */
const SAME = /^(?:agent2reader(?: v)?|Website|Anthropic(?: \(Claude\))?|claude-…|sk-ant-…|https?:\/\/\S+)$/;
const SAID = new Set(["title", "placeholder", "aria-label", "alt", "label", "hint"]);

/** Texts in the views that are written there directly, so that no other language would have them. */
export function bareTexts(): string[] {
  const found: string[] = [];
  for (const file of sources(SRC).filter((f) => f.endsWith("x"))) {
    const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const say = (node: ts.Node, text: string) => {
      const words = text.replace(/\s+/g, " ").trim();
      if (/\p{L}{2}/u.test(words) && !SAME.test(words)) found.push(`${file.slice(SRC.length - 3)}:${tree.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${words.slice(0, 60)}`);
    };
    /** What an expression shows when it is a plain text, or picks one of several. */
    const shown = (node: ts.Expression | undefined): void => {
      if (!node) return;
      if (ts.isStringLiteralLike(node)) say(node, node.text);
      else if (ts.isTemplateExpression(node)) say(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" "));
      else if (ts.isConditionalExpression(node)) (shown(node.whenTrue), shown(node.whenFalse));
      else if (ts.isParenthesizedExpression(node)) shown(node.expression);
      else if (ts.isBinaryExpression(node)) {
        const by = node.operatorToken.kind;
        if ([ts.SyntaxKind.PlusToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(by)) (shown(node.left), shown(node.right));
        else if (by === ts.SyntaxKind.AmpersandAmpersandToken) shown(node.right);
      } else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(shown);
      // ["a", "b"].map(...)
      else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) shown(node.expression.expression);
    };
    const visit = (node: ts.Node): void => {
      if (ts.isJsxText(node)) say(node, node.text);
      else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) shown(node.expression);
      else if (ts.isJsxAttribute(node) && SAID.has(node.name.getText())) node.initializer && ts.isJsxExpression(node.initializer) ? shown(node.initializer.expression) : node.initializer && shown(node.initializer as ts.StringLiteral);
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  return found;
}

/** Every t(), tn() and tx() in the source. `wrong`: those that cannot be read, because a text is not a plain string. */
export function calls(): { calls: Call[]; wrong: string[] } {
  const found: Call[] = [];
  const wrong: string[] = [];
  for (const file of sources(SRC)) {
    const name = file.slice(SRC.length - 3);
    const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ["t", "tn", "tx"].includes(node.expression.text)) {
        const fn = node.expression.text as Call["fn"];
        const at = `${name}:${tree.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
        const texts = (fn === "tn" ? node.arguments.slice(1, 3) : node.arguments.slice(0, 1)).map((a) => (ts.isStringLiteral(a) ? a.text : null));
        if (texts.length !== (fn === "tn" ? 2 : 1) || texts.includes(null)) wrong.push(`${at} ${node.getText().slice(0, 80)}`);
        else if (fn === "tn") found.push({ at, fn, one: texts[0]!, en: texts[1]! });
        else found.push({ at, fn, en: texts[0]! });
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
  }
  return { calls: found, wrong };
}
