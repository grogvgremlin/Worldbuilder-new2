// A small formula language for models (owner, 9 Dec: "I need the ability to put my own in so I can
// play with it and have them editable and visible"). Research: spec/research/
// propagation-first-principles.md §5 ("How fast is a formula … an input is a number, a field or a
// formula — never another model").
//
// What it reads: numbers (12, 0.5), names (speed, t), + - * / ^ (× and ÷ too), brackets, and
// functions: min, max, floor, ceil, round, abs, sqrt, exp, ln, mod. Names are plain words (letters, digits
// and _, starting with a letter).
// Conditions (owner, 15 Dec: "Also add conditions to the models - if/or/and >< etc."; build log "15 Dec:
// the traveller's models, and models on features", point 6): if(condition, then, else), else left off
// being 0; comparisons < > <= >= = != (≤ ≥ ≠ and == too); and, or, not. Comparisons are read before not,
// then and, then or. A comparison on its own is 1 or 0, so speed * (weariness < 5) works. Numbers only.
// What something is (owner, 20 Dec: "Name who then is, with here"): `traveller is Dwarf`, `transport is
// Cart`, `here is Town`, true when that one has that name or is that kind (or a flavour of it); a name with
// spaces in quotes (`traveller is "Mountain dwarf"`); `is not` too. The answer is given with the values, by
// `isKey` (what-it-is.ts works them out). And `mod(a, b)`, the remainder: `mod(t, 1) >= 0.25` (dawn).
// Read once into a tree (`readFormula`), then worked out as often as needed (`workOut`); read back in
// words on the cards (`formulaWords`: "0 if weariness is over 8, else speed").

export type Formula =
  | { type: "number"; value: number }
  | { type: "name"; name: string }
  | { type: "negative"; of: Formula }
  | { type: "operation"; op: "+" | "-" | "*" | "/" | "^"; left: Formula; right: Formula }
  | { type: "call"; fn: string; args: Formula[] }
  | { type: "compare"; op: Comparison; left: Formula; right: Formula }
  | { type: "logic"; op: "and" | "or"; left: Formula; right: Formula }
  | { type: "not"; of: Formula }
  | { type: "if"; condition: Formula; then: Formula; else?: Formula }
  | { type: "is"; who: Who; what: string; not?: boolean };

export type Who = "traveller" | "transport" | "here";
export const WHO: Who[] = ["traveller", "transport", "here"];

// The name an answer to "who is what" goes by among the values: "transport is cart" (any case).
export function isKey(who: Who, what: string): string {
  return `${who} is ${what.trim().toLowerCase()}`;
}

type Comparison = "<" | ">" | "<=" | ">=" | "=" | "!=";
const COMPARISONS: Comparison[] = ["<=", ">=", "!=", "<", ">", "="];
const KEYWORDS = ["and", "or", "not"];

const FUNCTIONS: Record<string, (...xs: number[]) => number> = {
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  abs: (x) => Math.abs(x),
  sqrt: (x) => Math.sqrt(x),
  exp: (x) => Math.exp(x),
  ln: (x) => Math.log(x),
  mod: (a, b) => a - b * Math.floor(a / b),
};

type Token = { kind: "number" | "name" | "symbol" | "quoted"; text: string; at: number };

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
    // Words in quotes: a name with spaces, after is.
    const quoted = text.slice(i).match(/^"([^"]*)"|^“([^”]*)”|^'([^']*)'|^‘([^’]*)’/);
    if (quoted) {
      out.push({ kind: "quoted", text: (quoted[1] ?? quoted[2] ?? quoted[3] ?? quoted[4]).trim(), at: i });
      i += quoted[0].length;
      continue;
    }
    // Two-character comparisons first (<=, >=, !=, == read as =), then the one-character signs.
    const two = text.slice(i, i + 2);
    if (["<=", ">=", "!=", "=="].includes(two)) {
      out.push({ kind: "symbol", text: two === "==" ? "=" : two, at: i });
      i += 2;
      continue;
    }
    const symbol = c === "×" ? "*" : c === "÷" ? "/" : c === "−" ? "-" : c === "≤" ? "<=" : c === "≥" ? ">=" : c === "≠" ? "!=" : c;
    if ("+-*/^(),<>=".includes(symbol) || ["<=", ">=", "!="].includes(symbol)) {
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
  const word = (w: string) => {
    if (peek()?.kind === "name" && peek().text === w) return (at++, true);
    return false;
  };

  // either := both (or both)*
  const either = (): Formula => {
    let left = both();
    while (word("or")) left = { type: "logic", op: "or", left, right: both() };
    return left;
  };
  // both := negated (and negated)*
  const both = (): Formula => {
    let left = negated();
    while (word("and")) left = { type: "logic", op: "and", left, right: negated() };
    return left;
  };
  // negated := not negated | comparison
  const negated = (): Formula => (word("not") ? { type: "not", of: negated() } : comparison());
  // comparison := who is [not] what | sum (< > <= >= = != sum)?, one at a time
  const comparison = (): Formula => {
    const who = peek();
    const next = list[at + 1];
    if (who?.kind === "name" && WHO.includes(who.text as Who) && next?.kind === "name" && next.text === "is") {
      at += 2;
      const not = word("not");
      const what = peek();
      if (!what || (what.kind !== "name" && what.kind !== "quoted") || !what.text) fail(`after "${who.text} is", what it might be: ${who.text} is Dwarf, or "Mountain dwarf" in quotes`);
      at++;
      const more = peek();
      if (more?.kind === "name" && !KEYWORDS.includes(more.text)) fail(`a name with spaces goes in quotes: ${who.text} is "${what!.text} ${more.text}"`);
      return { type: "is", who: who.text as Who, what: what!.text, ...(not ? { not: true } : {}) };
    }
    const left = sum();
    const op = COMPARISONS.find((c) => take(c));
    if (!op) return left;
    const out: Formula = { type: "compare", op, left, right: sum() };
    if (COMPARISONS.some((c) => peek()?.kind === "symbol" && peek().text === c)) fail("one comparison at a time: join them with and (a > 1 and a < 5)");
    return out;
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
      if (KEYWORDS.includes(t.text)) fail(t.at + 1 >= text.length ? "it ends too soon" : `didn't expect "${t.text}" (character ${t.at + 1})`);
      at++;
      if (!take("(")) return { type: "name", name: t.text };
      if (t.text === "if") {
        const args: Formula[] = [];
        if (!take(")")) {
          do args.push(either());
          while (take(","));
          if (!take(")")) fail(`a ")" is missing after if's values`);
        }
        if (args.length < 2 || args.length > 3) fail("if takes a condition, a value if so and (if you like) one if not: if(weariness > 8, 0, speed)");
        return { type: "if", condition: args[0], then: args[1], ...(args[2] ? { else: args[2] } : {}) };
      }
      if (!FUNCTIONS[t.text]) fail(`no function called ${t.text} (there are ${Object.keys(FUNCTIONS).join(", ")})`);
      const args: Formula[] = [];
      if (!take(")")) {
        do args.push(either());
        while (take(","));
        if (!take(")")) fail(`a ")" is missing after ${t.text}'s values`);
      }
      return { type: "call", fn: t.text, args };
    }
    if (t.kind === "quoted") fail(`words in quotes go after is: traveller is "${t.text}"`);
    if (take("(")) {
      const inside = either();
      if (!take(")")) fail(`a ")" is missing`);
      return inside;
    }
    return fail(`didn't expect "${t.text}" (character ${t.at + 1})`);
  };

  try {
    const formula = either();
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
    if (f.type === "compare" || f.type === "logic") (visit(f.left), visit(f.right));
    if (f.type === "not") visit(f.of);
    if (f.type === "if") [f.condition, f.then, ...(f.else ? [f.else] : [])].forEach(visit);
  };
  visit(formula);
  return out;
}

// The "who is what" questions a formula asks, each once, by `isKey`.
export function questionsIn(formula: Formula): { who: Who; what: string; key: string }[] {
  const out: { who: Who; what: string; key: string }[] = [];
  const visit = (f: Formula) => {
    if (f.type === "is" && !out.some((q) => q.key === isKey(f.who, f.what))) out.push({ who: f.who, what: f.what, key: isKey(f.who, f.what) });
    for (const g of partsOf(f)) visit(g);
  };
  visit(formula);
  return out;
}

// The formulas directly inside one.
function partsOf(f: Formula): Formula[] {
  if (f.type === "negative" || f.type === "not") return [f.of];
  if (f.type === "operation" || f.type === "compare" || f.type === "logic") return [f.left, f.right];
  if (f.type === "call") return f.args;
  if (f.type === "if") return [f.condition, f.then, ...(f.else ? [f.else] : [])];
  return [];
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
    // A condition is 1 (so) or 0 (not); one that can't be known (a name with no value) is NaN.
    case "compare": {
      const [a, b] = [workOut(formula.left, values), workOut(formula.right, values)];
      if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
      return Number(compare(formula.op, a, b));
    }
    case "logic": {
      const [a, b] = [workOut(formula.left, values), workOut(formula.right, values)];
      if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
      return Number(formula.op === "and" ? a !== 0 && b !== 0 : a !== 0 || b !== 0);
    }
    case "not": {
      const a = workOut(formula.of, values);
      return Number.isNaN(a) ? NaN : Number(a === 0);
    }
    case "if": {
      const c = workOut(formula.condition, values);
      if (Number.isNaN(c)) return NaN;
      return c !== 0 ? workOut(formula.then, values) : formula.else ? workOut(formula.else, values) : 0;
    }
    case "is": {
      const key = isKey(formula.who, formula.what);
      if (!(key in values)) return NaN;
      return Number((values[key] !== 0) !== !!formula.not);
    }
  }
}

function compare(op: Comparison, a: number, b: number): boolean {
  if (op === "<") return a < b;
  if (op === ">") return a > b;
  if (op === "<=") return a <= b;
  if (op === ">=") return a >= b;
  if (op === "=") return a === b;
  return a !== b;
}

// --- In words (owner, 15 Dec: "Read back in words on the cards") -----------------------------------------

// Whether a formula has a condition in it (if, a comparison, and, or, not): then it's read back in words.
export function hasConditions(text: string | undefined): boolean {
  const read = text?.trim() ? readFormula(text) : {};
  if (!read.formula) return false;
  let found = false;
  const visit = (f: Formula) => {
    if (f.type === "compare" || f.type === "logic" || f.type === "not" || f.type === "if" || f.type === "is") found = true;
    if (f.type === "negative") visit(f.of);
    if (f.type === "operation") (visit(f.left), visit(f.right));
    if (f.type === "call") f.args.forEach(visit);
  };
  visit(read.formula);
  return found;
}

const COMPARE_WORDS: Record<Comparison, string> = { "<": "is under", ">": "is over", "<=": "is at most", ">=": "is at least", "=": "is", "!=": "isn't" };
const OP_SIGNS = { "+": "+", "-": "−", "*": "×", "/": "÷", "^": "^" };
// How tightly each part holds (higher holds tighter); a looser part inside a tighter one is bracketed.
const OP_RANK = { "+": 5, "-": 5, "*": 6, "/": 6, "^": 8 };

// A formula in words: "0 if weariness is over 8, else speed"; a comparison inside a sum, "(1 if weariness is
// under 5, else 0)". With `values`, each name is followed by its value ("weariness 9"). Unreadable: as typed.
// `proper`: whether a name is an item's (Bob), said without "a" ("the traveller is Bob", "… is a Dwarf").
export type WordsOptions = { proper?: (name: string) => boolean };

export function formulaWords(text: string, values: Record<string, number | string> = {}, options: WordsOptions = {}): string {
  const read = readFormula(text);
  return read.formula ? words(read.formula, values, 0, options) : text;
}

const WHO_WORDS: Record<Who, string> = { traveller: "the traveller", transport: "the transport", here: "here" };

function words(f: Formula, values: Record<string, number | string>, within = 0, options: WordsOptions = {}): string {
  const inner = (g: Formula, at: number) => words(g, values, at, options);
  const bracket = (s: string, mine: number) => (mine < within ? `(${s})` : s);
  switch (f.type) {
    case "number":
      return plain(f.value);
    case "name":
      return f.name in values ? `${f.name} ${plain(values[f.name])}` : f.name;
    case "negative":
      return bracket(`−${inner(f.of, 8)}`, 7);
    case "call":
      return `${f.fn}(${f.args.map((a) => inner(a, 0)).join(", ")})`;
    case "operation": {
      const mine = OP_RANK[f.op];
      // The right of − ÷ and the left of ^ hold one tighter (a − (b − c), (a ^ b) ^ c).
      const left = inner(f.left, f.op === "^" ? mine + 1 : mine);
      const right = inner(f.right, f.op === "-" || f.op === "/" ? mine + 1 : mine);
      return bracket(`${left} ${OP_SIGNS[f.op]} ${right}`, mine);
    }
    case "compare": {
      const said = `${inner(f.left, 5)} ${COMPARE_WORDS[f.op]} ${inner(f.right, 5)}`;
      // Inside a sum or a product it's a number: said as one.
      return within >= 5 ? `(1 if ${said}, else 0)` : bracket(said, 4);
    }
    case "logic": {
      const mine = f.op === "or" ? 1 : 2;
      const join = f.op === "or" && (f.left.type === "logic" && f.left.op === "and") ? ", or " : ` ${f.op} `;
      const said = `${inner(f.left, mine)}${join}${inner(f.right, mine + 1)}`;
      return within >= 5 ? `(1 if ${said}, else 0)` : bracket(said, mine);
    }
    case "not": {
      // not (the transport is a Cart): the transport isn't a Cart.
      if (f.of.type === "is") return inner({ ...f.of, not: !f.of.not }, within);
      const of = f.of.type === "compare" || f.of.type === "logic" ? `(${inner(f.of, 0)})` : inner(f.of, 3);
      const said = `not ${of}`;
      return within >= 5 ? `(1 if ${said}, else 0)` : bracket(said, 3);
    }
    case "if": {
      const said = `${inner(f.then, 1)} if ${inner(f.condition, 0)}, else ${f.else ? inner(f.else, 1) : "0"}`;
      return within > 0 ? `(${said})` : said;
    }
    case "is": {
      const article = options.proper?.(f.what) ? "" : /^[aeiou]/i.test(f.what) ? "an " : "a ";
      const key = isKey(f.who, f.what);
      const answer = key in values ? (Number(values[key]) !== 0 ? " (yes)" : " (no)") : "";
      const said = `${WHO_WORDS[f.who]} ${f.not ? "isn't" : "is"} ${article}${f.what}${answer}`;
      return within >= 5 ? `(1 if ${said}, else 0)` : bracket(said, 4);
    }
  }
}

// The formula read back in words, each name followed by its value (§5: "a per-stretch explanation on
// the card": "speed 30 × mud 0.8"). Names without a value are left as they are.
// With a condition in it: in words, with the values ("0 if weariness 9 is over 8, else speed 30").
export function readBack(text: string, values: Record<string, number | string>, options: WordsOptions = {}): string {
  if (hasConditions(text)) return formulaWords(text, values, options);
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
