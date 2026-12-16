import { createHash } from "node:crypto";
import type { PromptPassage } from "./prompts";

// Only these reviewed question/answer blocks may be quoted without a model.
// The 96-bit SHA-256 prefixes cover both heading and answer. Editing a block
// disables its shortcut until the new wording is reviewed. No manual text
// or exhibitor data is stored here.
const entries = new Map<string, string[]>([
  [
    "9a2bc4b57d295e65b807a857",
    [
      "How do I get my exhibitor manual login sent again?",
      "Who can resend my exhibitor manual login?",
      "Who should I contact to have my exhibitor manual login sent again?",
      "I lost my exhibitor manual login. How can I get it sent again?",
      "How do I access the exhibitor manual?",
      "How do I log into the exhibitor manual?",
    ],
  ],
  ["a999afe171de3c00c16fa3f7", ["Is the Ezone separate from the manual?", "What is the Ezone?"]],
  [
    "61c41a63cd568456d14bb91f",
    ["Is there free Wi-Fi?", "Is there Wi-Fi?", "Is there free Wi-Fi at Olympia?"],
  ],
  [
    "59c9e3205dbd834886a2cdc3",
    ["Is there parking?", "Where can I park?", "Is there parking at Olympia?"],
  ],
  ["dcf7a5fcd37bf665652b4bf4", ["How do I book a loading bay?"]],
  ["b8627baef65c3fe289a30d8a", ["Is storage available?"]],
  ["c574d5f1ab42b5db49b64e07", ["What is the delivery address?", "When can I receive deliveries?"]],
  ["1199b7e0f2c037b9047401e9", ["When is power switched off?"]],
  ["c3debfc17fa4b6633e8aa007", ["What is a shell scheme?"]],
  ["46b6a543e74f014e7cee965c", ["What is included in a shell scheme stand?"]],
  ["650dc6a4135d3ee86770e9e8", ["Can I put graphics on my shell scheme?"]],
]);

function normalize(s: string) {
  return s
    .trim()
    .toLowerCase()
    .replace(/wi[-‑ ]?fi\b/g, "wifi")
    .replace(/\s+/g, " ")
    .replace(/\s*[?.!]$/, "");
}

export function manualFaq(show: string, question: string, passages: PromptPassage[]) {
  if (show !== "Ideal Home Show Christmas 2026") return null;
  const wanted = normalize(question);
  for (const passage of passages) {
    if (passage.kind !== "text") continue;
    const blocks = passage.text.replace(/\r\n/g, "\n").split(/\n\n+/);
    for (let i = 0; i < blocks.length; i++) {
      let block = blocks[i].trim();
      // The address is the next paragraph and must be verified together.
      if (block.startsWith("How do we send deliveries?\n"))
        block += "\n\n" + (blocks[i + 1] ?? "").trim();
      const hash = createHash("sha256").update(block).digest("hex").slice(0, 24);
      const aliases = entries.get(hash);
      if (!aliases) continue;
      const [heading, ...answer] = block.split("\n");
      if ([heading, ...aliases].some((s) => normalize(s) === wanted))
        return { passage, answer: answer.join("\n") };
    }
  }
  return null;
}
