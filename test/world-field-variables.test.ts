// Variables on fields (owner, 13 Dec): a field's name, and optionally the variables a model reads it as
// ("weariness,tiredness"); a model input reading either picks it up; a name alone is still read; the
// variables join the names formulae offer.
import { describe, expect, it } from "vitest";
import type { Item, Journey, Link } from "../src/items/items";
import { linkKindsIn, newFeature, newWorld, thingKindsIn } from "../src/world/world";
import { join } from "../src/world/links";
import { activateFeature, setFeatureValue } from "../src/world/features";
import { fieldsReadAs, fieldVariablesIn } from "../src/world/field-variables";
import { inputValue } from "../src/world/journey-inputs";
import { addReadyMadeModels, modelsIn } from "../src/world/models";
import { namesToHand, variableNames } from "../src/world/model-lines";

const W = "mine";
function world() {
  const start = newWorld([], "Mine", "starter");
  const place = thingKindsIn(start, W)[0].key;
  let items: Item[] = [...start, ...["a", "b"].map((n) => ({ key: `${W}.thing.${n}`, kind: "thing" as const, world: W, name: n, kinds: [place], fields: [] }))];
  const kind = linkKindsIn(items, W).find((k) => k.name === "adjacent to")!.key;
  const made = join(items, W, `${W}.thing.a`, kind, `${W}.thing.b`);
  items = addReadyMadeModels(made.items, W);
  const climb = newFeature(items, W, "Hill", "feature", { on: ["connectors"], fields: [{ name: "Steep climb", variables: ["slowing", "drag"] }, { name: "view" }] });
  items = activateFeature([...items, climb], made.link!, climb.key).items;
  items = setFeatureValue(items, made.link!, climb.key, "Steep climb", "fix(3)"); // a fix makes the value (owner, 15 Dec)
  items = setFeatureValue(items, made.link!, climb.key, "view", "2");
  const link = items.find((i) => i.key === made.link) as Link;
  const journey: Journey = { places: [`${W}.thing.a`, `${W}.thing.b`], links: [made.link!] };
  return { items, link, journey };
}

describe("variables on fields", () => {
  it("a model input reads a field by any of its variables, or by its name", () => {
    const { items, link, journey } = world();
    expect(inputValue(items, journey, link, "from to", { name: "drag" })).toMatchObject({ value: 3, from: "connector", field: "Steep climb" });
    expect(inputValue(items, journey, link, "from to", { name: "view" })).toMatchObject({ value: 2 }); // name only: still read
    expect(inputValue(items, journey, link, "from to", { name: "nothing" })).toBeUndefined();
  });

  it("the world's variables, each once, with the fields that carry them", () => {
    const { items } = world();
    expect(fieldVariablesIn(items, W).map((v) => v.name)).toEqual(["slowing", "drag"]);
    expect(fieldsReadAs(items, W, ["SLOWING"])).toEqual(["SLOWING", "Steep climb"]);
  });

  it("they join the names formulae offer, and the field's own autocomplete", () => {
    const { items } = world();
    const model = modelsIn(items, W)[0];
    expect(namesToHand(items, W, model).find((n) => n.name === "drag")).toMatchObject({ group: "Fields feed" });
    expect(variableNames(items, W).map((v) => v.label)).toContain("slowing");
    expect(variableNames(items, W).map((v) => v.label)).toContain("cap"); // the world's settings
  });
});
