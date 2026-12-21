// Wie beide rollen heeft, ziet in ouder-modus geen oppas-onderdelen en andersom.
import { describe, expect, test } from "vitest";
import { tourSlides } from "@/components/Tour";
import type { Me } from "@/lib/types";

const me = (over: Partial<Me> = {}) => ({
  first_name: "Fatima", age: 38, is_parent: true, is_sitter: true, children: [], guardians: [],
  settings: { wijk: "Bouvy Wijk" }, ...over,
}) as unknown as Me;
const keys = (m: Me, mode?: "ouder" | "oppas") => tourSlides(m, mode).map((s) => s.key);

describe("rondleiding volgt de modus", () => {
  test("ouder-modus: geen oppas-slides", () => {
    const k = keys(me(), "ouder");
    expect(k).toContain("vragen");
    expect(k).not.toContain("rooster");
  });
  test("oppas-modus: geen ouder-slides en geen bijdrage-tekst", () => {
    const s = tourSlides(me(), "oppas");
    expect(s.map((x) => x.key)).toContain("rooster");
    expect(s.map((x) => x.key)).not.toContain("vragen");
    expect(s.find((x) => x.key === "privacy")!.text).not.toMatch(/euro/);
  });
  test("één rol: altijd de slides van die rol", () => {
    expect(keys(me({ is_parent: false }), "ouder")).toContain("rooster");
    expect(keys(me({ is_sitter: false }), "oppas")).toContain("vragen");
  });
  test("tiener van 16 zonder ouder krijgt geen slide 'je ouder kijkt mee'", () => {
    expect(keys(me({ age: 16, is_parent: false }))).not.toContain("tiener");
    expect(keys(me({ age: 14, is_parent: false }))).toContain("tiener");
  });
});
