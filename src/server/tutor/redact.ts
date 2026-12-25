/** Removes obvious personal data before any text leaves for a model provider. Best effort: it is a second line behind the page's own warning. */

const NAME = "[A-Za-z][\\w'’-]*(?:\\s+[A-Z][\\w'’-]*){0,3}";
const RULES: [RegExp, string][] = [
  [/[\w.+-]+\s*(?:@|\(at\)|\[at\])\s*[\w-]+(?:\s*(?:\.|\(dot\)|\[dot\])\s*[\w-]+)+/gi, "[email]"],
  [/\b(?:https?:\/\/|www\.)\S+/gi, "[link]"],
  [/\b\d{3}-\d{2}-\d{4}\b/g, "[number]"],
  [/(?<![\d/])(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?![\d/])/g, "[phone]"],
  [/(?<![\d/])\d{3}[-.]\d{4}(?![\d/])/g, "[phone]"],
  [/\b\d{1,5}\s+(?:[A-Za-z]+\s+){1,3}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|boulevard|blvd|way|place|pl)\b\.?/gi, "[address]"],
  [new RegExp(`\\b([Mm]y (?:(?:full|first|last|real|middle|nick) ?)?name(?: is|'s|’s|s)|[Nn]ame'?s|[Mm]e llamo|I am called|[Cc]all me|[Tt]hey call me)\\s+(?!not\\b)${NAME}`, "g"), "$1 [name]"],
  [/\b(I'm|I am|Im|This is)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z'’-]+)+/g, "$1 [name]"],
  [/(^|\s)@[\w.]{3,}/g, "$1[username]"],
  [/\b(my (?:user ?name|gamertag|snap(?:chat)?|insta(?:gram)?|discord|tiktok|roblox|password)(?: name)?(?: is|:)?)\s+\S+/gi, "$1 [username]"],
  [/\b(I go to|I attend|my school is|at)\s+(?:[A-Z][\w'’.-]*\s+){1,4}(?:[Ss]chool|[Aa]cademy|Elementary|Middle|High)\b/g, "$1 [school]"],
];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `known` holds strings the server already knows identify the learner, such as their name and school. They never leave the server. */
export function redact(text: string, known: string[] = []): string {
  let out = text.normalize("NFKC");
  for (const value of known) {
    const whole = value.trim();
    if (whole.length < 2) continue;
    out = out.replace(new RegExp(`(?<!\\w)${escape(whole)}(?!\\w)`, "gi"), "[name]");
  }
  // Single parts of a name are matched with their capital, so a learner called Will can still write "will".
  for (const part of known.flatMap((value) => value.split(/\s+/)).filter((p) => p.length > 2 && !/^(school|middle|high|elementary|academy|the)$/i.test(p))) {
    out = out.replace(new RegExp(`(?<!\\w)${escape(part[0].toUpperCase() + part.slice(1))}(?!\\w)`, "g"), "[name]");
  }
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement);
  return out;
}
