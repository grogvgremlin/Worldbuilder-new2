// The bibliography: one entry (a source) per work, a book, FAQ, journal or website, with its facts
// (kind, publisher, date, link, tags) and, for a book's own entry, the book it is in the Library
// (its kind, its version, what an FAQ corrects). Filtered by tag ("Empire") and grouped by kind,
// tag or year. Design: spec/pillars/background-and-narrative.md §3 (a source is the work; the
// reference sits on the citing item); owner, 19 Dec (tags to filter by).
//
// Pure.

import type { Item, Package, Source } from "../items/items";

// The book a source is the entry of: the package of the same name it lives in.
export function bookOf(source: Source, items: Item[]): Package | undefined {
  return items.find((i): i is Package => i.kind === "package" && i.key === source.homePackage && i.name === source.name);
}

// What kind of work: the book's kind in the Library (army book, journal, faq …), else the entry's own.
export function kindOf(source: Source, items: Item[]): string {
  return bookOf(source, items)?.bookKind ?? source.sourceKind ?? "No kind given";
}

// The year it was published ("2025" from "2025-06-19"), or nothing.
export function yearOf(source: Source): string | undefined {
  return source.published?.match(/\d{4}/)?.[0];
}

// A line under the entry's name: its date and version ("2025-06-19 · v1.5.1").
export function entryLine(source: Source, items: Item[]): string {
  const version = bookOf(source, items)?.version;
  return [source.published, version ? `v${version}` : undefined].filter(Boolean).join(" · ");
}

// Every tag used in these entries, sorted.
export function tagsIn(sources: Source[]): string[] {
  return [...new Set(sources.flatMap((s) => s.tags ?? []))].sort((a, b) => a.localeCompare(b));
}

// Does the entry carry this tag? (No tag chosen: every entry does.)
export function hasTag(source: Source, tag: string): boolean {
  return tag === "" || (source.tags ?? []).some((t) => t.toLowerCase() === tag.toLowerCase());
}

// A package's publication date, from its own bibliography entry ("2025-06-19", or a year), or nothing.
export function publishedOf(pkg: Package, items: Item[]): string | undefined {
  return items.find((i): i is Source => i.kind === "source" && i.homePackage === pkg.key && i.name === pkg.name)?.published;
}

// Was something published by this date? A year or a month alone (2024, 2025-07) counts as its first day; no date to go by: yes.
export function publishedBy(published: string | undefined, asOf: string | undefined): boolean {
  if (!published || !asOf) return true;
  const start = /^\d{4}$/.test(published) ? `${published}-01-01` : /^\d{4}-\d{2}$/.test(published) ? `${published}-01` : published;
  return start <= asOf;
}

// Entries oldest first (undated last), then by name.
export function byDate(a: Source, b: Source): number {
  const da = a.published ?? "9999";
  const db = b.published ?? "9999";
  return da.localeCompare(db) || a.name.localeCompare(b.name);
}
