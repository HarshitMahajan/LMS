import { describe, expect, it } from "vitest";
import { scoreText, speakFraction, speakMath } from "./speak-math";

describe("spoken math", () => {
  it("names fractions in words", () => {
    const said = [["3", "4"], ["1", "2"], ["3", "2"], ["1", "3"], ["2", "5"], ["7", "12"], ["5", "21"], ["1", "20"], ["9", "100"], ["24", "36"], ["1", "9"], ["1", "8"]].map(([a, b]) => speakFraction(a, b));
    expect(said).toEqual([
      "three fourths", "one half", "three halves", "one third", "two fifths", "seven twelfths", "five twenty-firsts", "one twentieth", "nine hundredths",
      "twenty-four thirty-sixths", "one ninth", "one eighth",
    ]);
  });
  it("falls back to over for odd cases", () => {
    expect([speakFraction("3", "1"), speakFraction("0", "4"), speakFraction("5", "360")]).toEqual(["3 over 1", "0 over 4", "5 over 360"]);
  });
  it("reads notation inside sentences", () => {
    expect(speakMath("Which is greater, 3/4 or 5/7?")).toBe("Which is greater, three fourths or five sevenths?");
    expect(speakMath("Pour 2 3/4 cups")).toBe("Pour 2 and three fourths cups");
    expect(speakMath("The ratio is 3:5 or 2 : 4 : 6.")).toBe("The ratio is 3 to 5 or 2 to 4 to 6.");
    expect(speakMath("Use 1.5 and 12 cups")).toBe("Use 1.5 and 12 cups");
    expect(speakMath("1/2 + 1/3")).toBe("one half + one third");
  });
  it("reads scores as counts", () => {
    expect(scoreText("4/5")).toBe("4 of 5");
  });
});
