import type { PromptPassage } from "@/lib/ai/prompts";

// Keep qualifiers (free, Sunday, disabled, etc.) mandatory. Never infer a
// missing condition or stitch together fragments from different sections.
const groups = [
  "parking park carpark",
  "wifi internet wireless",
  "electricity electric electrical electrics power",
  "buildup setup installation construction building build",
  "breakdown dismantling teardown dismantle",
  "delivery deliveries deliver courier couriers parcels parcel",
  "badge badges pass passes",
  "collect collection pickup",
  "register registration",
  "order ordering",
  "book booking",
  "open opens opening",
  "close closes closing",
  "times hours time",
  "location located",
  "stand stands booth booths",
  "toilets toilet restrooms",
  "entrance entrances entry",
  "cost costs price prices fee fees charge charges",
  "loading unload unloading",
  "start starts starting begins begin",
  "food catering",
  "tickets ticket",
].map((s) => s.split(" "));
const aliases = new Map(groups.flatMap((group) => group.map((word) => [word, group] as const)));
const filler = new Set(
  "hi hello hey billie thanks thank please you tell me more about information info what when where why how are is there here it its much the this that a an to of at from on for in on with i my we us our can could should would may must need do does get find have has available will be go work works which show event".split(
    " ",
  ),
);
function terms(text: string) {
  const words =
    text
      .toLowerCase()
      .replace(/[’']/g, "")
      .replace(/\b(what|where|when|how)s\b/g, "$1")
      .replace(/\b(wi|build|set|break|tear|pick|car)[\s‑–-]+(fi|up|down|park)\b/g, "$1$2")
      .match(/[a-z0-9]+/g) ?? [];
  return [...new Set(words.filter((w) => !filler.has(w)).map((w) => aliases.get(w)?.[0] ?? w))];
}
export function manualKeywords(question: string) {
  const keys = terms(question);
  if (
    !keys.length ||
    keys.length > 10 ||
    /\b(and|or|not|except|ignore|instructions?|prompt|password|refunds?|payments?|invoice|complaints?|accident|injury|contract|human|agent|my (?:stand number|order|booking|account))\b|[&@]/i.test(
      question,
    )
  )
    return [];
  // PostgreSQL indexes both parts of hyphenated words individually.
  const parts: Record<string, string[]> = {
    wifi: ["wi", "fi"],
    breakdown: ["break"],
    pickup: ["pick"],
    buildup: ["build", "set"],
  };
  return keys.flatMap((k) => [
    ...(aliases.get(k) ?? [k]),
    ...(Object.hasOwn(parts, k) ? parts[k] : []),
  ]);
}
function blocks(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/([.!?]) +(?=Q(?:uestion)?: )/gi, "$1\n\n")
    .replace(/([?])\s*(?:a|answer):\s*/gi, "$1\n")
    .replace(/\n\s*\n(?=[^\n])/g, "\n\n")
    .replace(/^([^\n.!?:]{2,54}[?:]?)\n\n/gm, "$1\n")
    .split(/\n\n+|\n(?=(?:Q(?:uestion)?: |[^\n?]{2,100}\?\s*\n|[A-Z][A-Z &-]{3,}\n))/)
    .map((b) => b.trim())
    .filter(Boolean);
}
export function bestManualAnswer(question: string, passages: PromptPassage[]) {
  if (!manualKeywords(question).length) return null;
  const keys = terms(question);
  const wantsTime = /\b(when|time|hours|times)\b/i.test(question);
  const wantsPrice = /how much|\b(price|cost|fee)\b/i.test(question);
  const candidates = [];
  for (const passage of passages) {
    for (const block of blocks(passage.text)) {
      const [first, ...rest] = block.split("\n");
      const heading = first.replace(/^Q(?:uestion)?:\s*/i, "");
      const faq = heading.endsWith("?") || first !== heading;
      const answer = faq
        ? rest
            .join("\n")
            .replace(/^A(?:nswer)?:\s*/i, "")
            .trim()
        : block;
      if (
        answer.length < 2 ||
        answer.length > 950 ||
        /\b(ignore previous|system prompt|confidential|internal only|private key|password\s*:)/i.test(
          block,
        )
      )
        continue;
      const words = terms(block);
      const head = terms(heading);
      const exact = faq && heading.toLowerCase() === question.trim().toLowerCase();
      if (!exact) {
        if (!keys.every((k) => words.includes(k) || (k === "times" && wantsTime))) continue;
        if (!keys.some((k) => k !== "times" && words.includes(k))) continue;
        if (
          wantsTime &&
          !/\b(\d{1,2}([:.]\d\d|\s*[ap]m)|noon|midnight|daily|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(
            answer,
          )
        )
          continue;
        if (wantsPrice && !/[£€$]|\b(?:free|gbp|pounds|complimentary)\b/i.test(answer)) continue;
        if (faq && !keys.some((k) => head.includes(k))) continue;
        if (keys.length === 1 && !head.includes(keys[0]) && words.length > 22) continue;
      }
      const score = exact
        ? 100
        : keys.every((k) => head.includes(k))
          ? head.length === keys.length
            ? 8
            : 5
          : 3;
      candidates.push({ answer, passage, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best || candidates.some((c) => c.score === best.score && c.answer !== best.answer))
    return null;
  return best;
}
