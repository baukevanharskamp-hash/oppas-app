import { describe, expect, test } from "vitest";
import { googleUrl, outlookUrl, toIcs } from "@/lib/domain/calendar";
import { slotInstants } from "@/lib/domain/time";

describe("afspraak in je agenda", () => {
  const { start, end } = slotInstants("2027-01-08", "19:00", "23:30");
  const e = { uid: "abc-123", title: "Oppassen bij Joost", start, end, location: "Kerkstraat 4, Muiden", description: "2 kinderen (3, 5 jaar)\nVia de app" };

  test("ics in UTC, met tekens netjes ontsnapt", () => {
    const ics = toIcs(e, new Date("2027-01-01T10:00:00Z"));
    expect(ics).toContain("DTSTART:20270108T180000Z"); // 19:00 in de winter = 18:00 UTC
    expect(ics).toContain("DTEND:20270108T223000Z");
    expect(ics).toContain("LOCATION:Kerkstraat 4\\, Muiden");
    expect(ics).toContain("DESCRIPTION:2 kinderen (3\\, 5 jaar)\\nVia de app");
    expect(ics).toContain("UID:abc-123@oppasmuiden.nl");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });

  test("tot na middernacht eindigt de volgende dag", () => {
    const n = slotInstants("2027-01-08", "21:00", "01:00");
    expect(toIcs({ ...e, ...n })).toContain("DTEND:20270109T000000Z");
  });

  test("links voor Google en Outlook", () => {
    const g = new URL(googleUrl(e));
    expect(g.searchParams.get("dates")).toBe("20270108T180000Z/20270108T223000Z");
    expect(g.searchParams.get("location")).toBe("Kerkstraat 4, Muiden");
    const o = new URL(outlookUrl(e));
    expect(o.hostname).toBe("outlook.live.com");
    expect(o.searchParams.get("startdt")).toBe("2027-01-08T18:00:00.000Z");
  });
});
