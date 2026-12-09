// A small formula language for models (owner, 9 Dec: "I need the ability to put my own in so I can
// play with it and have them editable and visible"). Research: spec/research/
// propagation-first-principles.md §5 ("How fast is a formula … an input is a number, a field or a
// formula — never another model").
//
// What it reads: numbers (12, 0.5), names (speed, t), + - * / ^ (× and ÷ too), brackets, and
// functions: min, max, floor, ceil, round, abs, sqrt, exp, ln. Names are plain words (letters, digits
// and _, starting with a letter). Nothing else: no comparisons, no assignments.
// Read once into a tree (`readFormula`), then worked out as often as needed (`workOut`).

export type Formula =
  | { type: "number"; value: number }
  | { type: "name"; name: string }
  | { type: "negative"; of: Formula }
  | { type: "operation"; op: "+" | "-" | "*" | "/" | "^"; left: Formula; right: Formula }
  | { type: "call"; fn: string; args: Formula[] };

export const FUNCTIONS: Record<string, (...xs: number[]) => number> = {
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  abs: (x) => Math.abs(x),
  sqrt: (x) => Math.sqrt(x),
  exp: (x) => Math.exp(x),
  ln: (x) => Math.log(x),
};

type Token = { kind: "number" | "name" | "symbol"; text: string; at: number };

// The text cut into numbers, names and symbols; or the first character it can't read.
function tokens(text: string): { tokens: Token[]; problem?: string } {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const number = text.slice(i).match(/^\d+(\.\d+)?|^\.\d+/);
    if (number) {
      out.push({ kind: "number", text: number[0], at: i });
      i += number[0].length;
      continue;
    }
    const name = text.slice(i).match(/^[A-Za-z][A-Za-z0-9_]*/);
    if (name) {
      out.push({ kind: "name", text: name[0], at: i });
      i += name[0].length;
      continue;
    }
    const symbol = c === "×" ? "*" : c === "÷" ? "/" : c === "−" ? "-" : c;
    if ("+-*/^(),".includes(symbol)) {
      out.push({ kind: "symbol", text: symbol, at: i });
      i++;
      continue;
    }
    return { tokens: out, problem: `can't read "${c}" (character ${i + 1})` };
  }
  return { tokens: out };
}

// Reads a formula: its tree, or what's wrong with it.
export function readFormula(text: string): { formula?: Formula; problem?: string } {
  if (!text.trim()) return { problem: "no formula" };
  const cut = tokens(text);
  if (cut.problem) return { problem: cut.problem };
  const list = cut.tokens;
  let at = 0;
  const peek = () => list[at];
  const take = (symbol: string) => {
    if (peek()?.kind === "symbol" && peek().text === symbol) return (at++, true);
    return false;
  };
  const fail = (why: string): never => {
    throw new Error(why);
  };

  // sum := product (+|- product)*
  const sum = (): Formula => {
    let left = product();
    for (;;) {
      if (take("+")) left = { type: "operation", op: "+", left, right: product() };
      else if (take("-")) left = { type: "operation", op: "-", left, right: product() };
      else return left;
    }
  };
  // product := unary (*|/ unary)*
  const product = (): Formula => {
    let left = unary();
    for (;;) {
      if (take("*")) left = { type: "operation", op: "*", left, right: unary() };
      else if (take("/")) left = { type: "operation", op: "/", left, right: unary() };
      else return left;
    }
  };
  // unary := - unary | power
  const unary = (): Formula => (take("-") ? { type: "negative", of: unary() } : power());
  // power := atom (^ unary)?
  const power = (): Formula => {
    const base = atom();
    return take("^") ? { type: "operation", op: "^", left: base, right: unary() } : base;
  };
  // atom := number | name | name ( args ) | ( sum )
  const atom = (): Formula => {
    const t = peek();
    if (!t) return fail("it ends too soon");
    if (t.kind === "number") return (at++, { type: "number", value: Number(t.text) });
    if (t.kind === "name") {
      at++;
      if (!take("(")) return { type: "name", name: t.text };
      if (!FUNCTIONS[t.text]) fail(`no function called ${t.text} (there are ${Object.keys(FUNCTIONS).join(", ")})`);
      const args: Formula[] = [];
      if (!take(")")) {
        do args.push(sum());
        while (take(","));
        if (!take(")")) fail(`a ")" is missing after ${t.text}'s values`);
      }
      return { type: "call", fn: t.text, args };
    }
    if (take("(")) {
      const inside = sum();
      if (!take(")")) fail(`a ")" is missing`);
      return inside;
    }
    return fail(`didn't expect "${t.text}" (character ${t.at + 1})`);
  };

  try {
    const formula = sum();
    if (at < list.length) return { problem: `didn't expect "${list[at].text}" (character ${list[at].at + 1})` };
    return { formula };
  } catch (e) {
    return { problem: (e as Error).message };
  }
}

// The names a formula reads (not its functions), each once, in the order they appear.
export function namesIn(formula: Formula): string[] {
  const out: string[] = [];
  const visit = (f: Formula) => {
    if (f.type === "name" && !out.includes(f.name)) out.push(f.name);
    if (f.type === "negative") visit(f.of);
    if (f.type === "operation") (visit(f.left), visit(f.right));
    if (f.type === "call") f.args.forEach(visit);
  };
  visit(formula);
  return out;
}

// Works a formula out with the values given; NaN when a name has no value.
export function workOut(formula: Formula, values: Record<string, number>): number {
  switch (formula.type) {
    case "number":
      return formula.value;
    case "name":
      return formula.name in values ? values[formula.name] : NaN;
    case "negative":
      return -workOut(formula.of, values);
    case "call":
      return FUNCTIONS[formula.fn](...formula.args.map((a) => workOut(a, values)));
    case "operation": {
      const [a, b] = [workOut(formula.left, values), workOut(formula.right, values)];
      if (formula.op === "+") return a + b;
      if (formula.op === "-") return a - b;
      if (formula.op === "*") return a * b;
      if (formula.op === "/") return a / b;
      return a ** b;
    }
  }
}

// The formula read back in words, each name followed by its value (§5: "a per-stretch explanation on
// the card": "speed 30 × mud 0.8"). Names without a value are left as they are.
export function readBack(text: string, values: Record<string, number | string>): string {
  const cut = tokens(text);
  if (cut.problem) return text;
  return cut.tokens
    .map((t, n) => {
      const next = cut.tokens[n + 1];
      const isFunction = next?.kind === "symbol" && next.text === "(";
      if (t.kind === "name" && !isFunction && t.text in values) return `${t.text} ${plain(values[t.text])}`;
      if (t.kind === "symbol") return t.text === "*" ? " × " : t.text === "/" ? " ÷ " : t.text === "," ? ", " : "+-^".includes(t.text) ? ` ${t.text} ` : t.text;
      return t.text;
    })
    .join("")
    .replace(/\s+/g, " ")
    .replace(/\( /g, "(")
    .replace(/ \)/g, ")")
    .trim();
}

// A number written plainly: at most two decimals, no trailing zeros.
export function plain(n: number | string): string {
  if (typeof n === "string") return n;
  if (!Number.isFinite(n)) return String(n);
  return String(Math.round(n * 100) / 100);
}
