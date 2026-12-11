// Finds every interface string that goes through the translator, so the Spanish catalog
// (src/lib/i18n/messages/es.ts) can be checked for gaps. Used by tests/i18n.test.ts and by
// `npm run i18n:check` (scripts/i18n-check.ts), which prints strings that still need a translation.
//
// What counts as interface text:
//   t("…"), tn(n, "…", "…"), rich("…"), and the same as methods (translator.t)
//   done("…") in Server Actions, titleMetadata(params, "…") in pages, and msg("…") in src/lib/site.ts
//   new DomainError(code, "…") messages and Zod validation messages in src/server and src/lib
//   values of *_LABELS and *_HINTS objects, and file-type `label`s in src/lib/files.ts
// Both branches of `cond ? "a" : "b"` (and `x ?? "a"`) are collected.

import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

export type MessageKey = { text: string; file: string; line: number };

const TRANSLATOR_CALLS: Record<string, number[]> = { t: [0], tn: [1, 2], rich: [0], done: [0], titleMetadata: [1], msg: [0] };
const ZOD_MESSAGE_METHODS = new Set(["min", "max", "email", "url", "refine", "regex", "length", "int", "positive", "nonnegative", "gte", "lte", "gt", "lt", "nonempty", "addIssue"]);

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "node_modules" || name.startsWith(".")) continue;
      walkFiles(full, out);
    } else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

/** String literals an expression can evaluate to (through ?:, ??, ||, parentheses, and `as`). */
function literalStrings(node: ts.Expression): ts.StringLiteralLike[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return literalStrings(node.expression);
  if (ts.isConditionalExpression(node)) return [...literalStrings(node.whenTrue), ...literalStrings(node.whenFalse)];
  if (
    ts.isBinaryExpression(node) &&
    (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken || node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
  ) {
    return [...literalStrings(node.left), ...literalStrings(node.right)];
  }
  return [];
}

function calleeName(expression: ts.Expression): string | null {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return null;
}

/** "Enter your name" yes; "text" or "https://" no. */
const looksLikeSentence = (text: string) => /^[A-Z¿¡“"]/.test(text) && /[\s.!?…]/.test(text);

export function collectMessageKeys(srcDir: string): MessageKey[] {
  const keys: MessageKey[] = [];
  for (const file of walkFiles(srcDir)) {
    const relative = path.relative(path.dirname(srcDir), file);
    // The catalogs themselves and the agent-facing MCP server (English, for AI apps) are skipped.
    if (relative.includes(`i18n${path.sep}messages${path.sep}`) || relative.includes(`server${path.sep}mcp${path.sep}`)) continue;
    const source = ts.createSourceFile(
      file,
      readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    // Zod validation messages are shown to people (through DomainError), so they count too.
    const hasSchemas = relative.includes(`src${path.sep}server${path.sep}`) || relative.includes(`src${path.sep}lib${path.sep}`);
    const isFileTypes = relative.endsWith(path.join("lib", "files.ts"));
    const add = (literal: ts.StringLiteralLike) => {
      const { line } = source.getLineAndCharacterOfPosition(literal.getStart(source));
      keys.push({ text: literal.text, file: relative, line: line + 1 });
    };

    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const name = calleeName(node.expression);
        if (name && Object.hasOwn(TRANSLATOR_CALLS, name)) {
          for (const index of TRANSLATOR_CALLS[name]) {
            const arg = node.arguments[index];
            if (arg) literalStrings(arg).forEach(add);
          }
        }
        if (hasSchemas && name && ZOD_MESSAGE_METHODS.has(name) && ts.isPropertyAccessExpression(node.expression)) {
          for (const arg of node.arguments) {
            for (const literal of literalStrings(arg)) if (looksLikeSentence(literal.text)) add(literal);
            if (ts.isObjectLiteralExpression(arg)) {
              for (const property of arg.properties) {
                if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && ["message", "error"].includes(property.name.text)) {
                  literalStrings(property.initializer).forEach(add);
                }
              }
            }
          }
        }
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "DomainError" && node.arguments?.[1]) {
        literalStrings(node.arguments[1]).forEach(add);
      }
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && /_(LABELS|HINTS)$/.test(node.name.text) && node.initializer) {
        let init: ts.Expression = node.initializer;
        while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init)) init = init.expression;
        if (ts.isObjectLiteralExpression(init)) {
          for (const property of init.properties) if (ts.isPropertyAssignment(property)) literalStrings(property.initializer).forEach(add);
        }
      }
      if (isFileTypes && ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === "label") {
        literalStrings(node.initializer).forEach(add);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return keys;
}

/** `{name}` placeholders and `<b>` tags, which a translation has to keep. */
export function markers(text: string): string[] {
  return [...(text.match(/\{\w+\}/g) ?? []), ...(text.match(/<\/?\w+>/g) ?? [])].sort();
}
