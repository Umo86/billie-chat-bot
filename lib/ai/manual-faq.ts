import { IHS_SHOW } from "@/lib/chat/ihs-guide";
import { createHash } from "node:crypto";
import type { PromptPassage } from "./prompts";

// A topic requires every reviewed paragraph in the same ready source. Keep
// prices with their dates and charges, and hall hours with their restrictions.
// No manual text, email addresses or contact records are stored in the code.
const topics: [string[], string[]][] = [
  [
    ["dcf7a5fcd37bf665652b4bf4"],
    [
      "How do I book a loading bay",
      "loading bays",
      "loading bay booking",
      "book a loading bay",
      "how do i book a vehicle slot",
      "what is voyage control",
      "how do i book voyage control",
      "when do loading bay bookings open",
      "when can i book a loading bay",
      "where is my loading bay booking code",
      "do i need to book a loading bay",
      "how do i access the loading bays",
      "do i need to book my vehicle",
      "can i leave my van in the loading bay",
    ],
  ],
  [
    ["59c9e3205dbd834886a2cdc3"],
    [
      "is there parking",
      "where can i park",
      "parking",
      "car parking",
      "how do i book parking",
      "can i park at the venue",
      "where do i book car parking",
      "how do i book a parking space",
      "can i park",
      "do i need to book parking",
      "can i book parking in advance",
      "is there parking on site",
    ],
  ],
  [
    ["9122b625e132963cd0cea8cf", "05af48495f4fccb4941b1730"],
    [
      "what is the delivery address",
      "when can i receive deliveries",
      "delivery address",
      "deliveries",
      "delivery times",
      "where do i send deliveries",
      "where should i send my delivery",
      "what address do i use for deliveries",
      "can i send a parcel to my stand",
      "who signs for deliveries",
      "can i receive deliveries during the show",
      "how do i send a delivery",
      "when can deliveries be made",
      "can i get deliveries in the evening",
      "how should i label my delivery",
    ],
  ],
  [
    ["c2c1f9137f6cfd1fd90403d8"],
    [
      "who can help me unload",
      "lifting",
      "forklift",
      "can i use my own forklift",
      "how do i book lifting",
      "can i use a moffett",
      "is there help with unloading",
      "who is the lifting contractor",
      "how do i book a forklift",
      "can i get help unloading my van",
    ],
  ],
  [
    ["b8627baef65c3fe289a30d8a"],
    [
      "is storage available",
      "can i book storage",
      "how do i arrange storage",
      "is storage free",
      "who do i contact about storage",
      "is there storage",
      "can i have storage on my stand",
    ],
  ],
  [
    ["3e5721ddfc967c388877afc9"],
    [
      "how do i order electrics",
      "electrics",
      "who supplies electrics",
      "how do i order electricity",
      "how do i order power for my stand",
      "how can i order lighting",
      "who do i contact about electrics",
      "how do i order sockets",
      "do island stands need their own mains supply",
      "how do i contact creative live",
    ],
  ],
  [
    ["648a6ac6172a5228d63c79e5"],
    [
      "when is the early bird deadline for electrics",
      "electrics deadline",
      "when do i need to order electrics",
      "what is the deadline for ordering electrics",
      "when is the electrics deadline",
      "when does the venue surcharge start",
    ],
  ],
  [
    ["648a6ac6172a5228d63c79e5", "5d7bf1a5019d657f7ccd5552", "90dbcbcb3666772b2cc05efb"],
    [
      "how much do electrics cost",
      "electrics prices",
      "how much is a socket",
      "how much does electricity cost",
      "how much are spotlights",
      "what are the electrical prices",
      "how much is lighting",
      "how much do sockets cost",
    ],
  ],
  [
    ["90dbcbcb3666772b2cc05efb"],
    [
      "what are the electrical testing charges",
      "electrical testing",
      "is electrical testing compulsory",
      "how much is electrical testing",
    ],
  ],
  [
    ["1199b7e0f2c037b9047401e9"],
    [
      "when is power switched off",
      "when does power go off",
      "is power available overnight",
      "can i get 24 hour power",
      "how do i order 24 hour power",
      "overnight power",
      "24 hour power",
      "when is the electricity switched off",
      "how do i keep my fridge on overnight",
    ],
  ],
  [
    ["8abf987ef17798ee583da1b7"],
    [
      "how much power do i need",
      "what size socket do i need",
      "how much electricity do i need",
      "what can i run on a 500w socket",
      "what power do i need for a fridge",
      "what power do i need for a kettle",
    ],
  ],
  [
    ["9a2bc4b57d295e65b807a857"],
    [
      "how do i get my exhibitor manual login sent again",
      "who can resend my exhibitor manual login",
      "who should i contact to have my exhibitor manual login sent again",
      "i lost my exhibitor manual login. how can i get it sent again",
      "how do i access the exhibitor manual",
      "how do i log into the exhibitor manual",
      "manual login",
      "exhibitor manual login",
      "where is the exhibitor manual",
      "i lost my manual login",
      "i can't log into the exhibitor manual",
      "how do i access the manual",
      "how do i get my manual login",
    ],
  ],
  [
    ["a999afe171de3c00c16fa3f7"],
    [
      "is the ezone separate from the manual",
      "what is the ezone",
      "ezone",
      "ezone login",
      "who sends the ezone login",
      "how do i update my website listing",
      "what is the marketing portal",
      "how do i access the ezone",
    ],
  ],
  [
    ["98cdf30dbd862565d135d519"],
    [
      "stand catering",
      "catering",
      "how do i order catering",
      "can i bring my own food",
      "can i serve tea or coffee",
      "can i serve coffee on my stand",
      "can i bring my own drinks",
      "who supplies stand catering",
      "how do i arrange hospitality",
    ],
  ],
  [
    ["4c9f0e17b90cac6713335c8c"],
    [
      "can i cook on my stand",
      "can i use gas",
      "can i use lpg",
      "can i use charcoal",
      "what are the cooking rules",
      "can i use piped gas",
    ],
  ],
  [
    ["af4e6a54c358940733eecc16"],
    [
      "what documents do food exhibitors need",
      "food sampling",
      "what paperwork do i need for food sampling",
      "where do i submit food safety documents",
      "do i need allergen information",
      "food safety form",
    ],
  ],
  [
    ["25e8a12cf562772ff660a18c"],
    [
      "alcohol licence",
      "can i sell alcohol",
      "can i sample alcohol",
      "do i need an alcohol licence",
      "how do i submit my alcohol licence",
      "alcohol declaration form",
    ],
  ],
  [
    ["5e029be58a75452cd053c54f"],
    [
      "how do i contact eventcreate",
      "who do i contact",
      "what is the exhibitor contact email",
      "how do i contact the event team",
      "exhibitor contact",
      "contact details",
    ],
  ],
  [
    ["d0d286e3b360eb77586a9be5"],
    [
      "official contractors",
      "who are the official contractors",
      "contractor contacts",
      "who supplies furniture",
      "who supplies flooring",
      "who supplies carpet",
      "who do i contact for cleaning",
      "who supplies av",
      "who handles freight",
      "who supplies water and waste connections",
      "how do i contact the official contractors",
    ],
  ],
  [
    ["c3debfc17fa4b6633e8aa007"],
    [
      "what is a shell scheme",
      "shell scheme",
      "who builds shell scheme stands",
      "can i drill into shell scheme walls",
      "can i hang products on the walls",
      "how do i hang products on my stand",
      "what is the shell scheme specification",
    ],
  ],
  [
    ["46b6a543e74f014e7cee965c"],
    [
      "what is included in a shell scheme stand",
      "what is included in shell scheme",
      "what does shell scheme include",
      "is carpet included in shell scheme",
      "how do i change my carpet colour",
      "how do i order my nameboard",
      "nameboard",
      "can i remove my fascia",
      "what happens if i forget my nameboard form",
    ],
  ],
  [
    ["7679bb18ed45f35af0df57a5"],
    ["how do i order extras", "contract extras", "who do i contact about extras"],
  ],
  [
    ["650dc6a4135d3ee86770e9e8"],
    [
      "can i put graphics on my shell scheme",
      "how do i attach graphics",
      "who supplies graphics",
      "how do i order graphics",
      "can i use velcro",
      "shell scheme graphics",
    ],
  ],
  [
    ["9b005ff3824b02e0f3d8fd1a", "5f4d97c3a03a2029b2291151", "59c75b5a77f818dcbf81ebc5"],
    [
      "build up",
      "build up times",
      "when can i start building",
      "when can i build my stand",
      "when is build up",
      "what are the build up times",
      "when can i set up",
      "when can i set up my stand",
      "shell scheme build up",
      "space only build up",
      "when can shell scheme exhibitors get in",
      "when can i build my shell scheme stand",
      "market stall build up",
      "what time can i get in for build up",
      "can i work late",
      "can i get extra build up hours",
      "how do i request extra hours",
    ],
  ],
  [
    ["9b005ff3824b02e0f3d8fd1a", "e711fe8bf75c05c09b05ba4e"],
    [
      "opening times",
      "opening hours",
      "show dates",
      "show opening hours",
      "when is the show",
      "where is the show",
      "what are the show dates",
      "what time does the show open",
      "when does the show close",
      "what time does the show close",
      "when does the show open",
      "what are the opening times",
      "what are the show opening times",
      "what are the opening hours",
      "what time do the halls open",
      "when can exhibitors get in",
      "what time does the show open on sunday",
      "what time does the show close on thursday",
    ],
  ],
  [
    ["9b005ff3824b02e0f3d8fd1a", "0e6abe09ef217a3803f41f64"],
    [
      "when can i restock",
      "restocking",
      "restocking times",
      "can i restock in the evening",
      "what time can i restock my stand",
      "what time must trolleys be removed",
      "can i restock after the show closes",
    ],
  ],
  [
    ["9b005ff3824b02e0f3d8fd1a", "af1f95a989548f7041a919c4", "59c75b5a77f818dcbf81ebc5"],
    [
      "breakdown",
      "breakdown times",
      "when is breakdown",
      "what are the breakdown times",
      "when can i dismantle my stand",
      "when can i break down my stand",
      "when can i pack up",
      "when does breakdown start",
      "shell scheme breakdown",
      "space only breakdown",
      "can i dismantle my shell scheme on monday",
    ],
  ],
  [
    ["b41bc970a1383a8a36b912ab"],
    [
      "space only",
      "what is a space only stand",
      "what do i need to submit for a space only stand",
      "when are stand plans due",
      "what is the stand plan deadline",
      "how do i submit my stand plans",
      "what documents do i need for space only",
      "space only stand plans",
      "how do i get build approval",
    ],
  ],
  [
    ["6bb30b926f331ed3bf86aa21"],
    [
      "how high can my stand be",
      "what is the maximum stand height",
      "stand height restrictions",
      "how tall can my stand be",
      "stand height",
      "what is the height limit",
    ],
  ],
  [
    ["60d0949cabb95e6732c395a9"],
    ["what if my stand has a column", "can i attach anything to a column", "columns on stands"],
  ],
  [
    ["f4b3e4fd51b1fe82fa964c76"],
    ["rigging", "is rigging allowed", "can i rig above my stand", "how do i request rigging"],
  ],
  [
    ["28f5d367ea378c8fc20c112f", "b1aeb83e34cfe8bac8ed2d1e"],
    [
      "special treatments",
      "do i need a special treatments licence",
      "what documents do i need for special treatments",
      "who do i contact about special treatments",
    ],
  ],
  [
    ["2935a03ceb7514205b819fc9"],
    [
      "can i have a car on my stand",
      "can i have a trailer on my stand",
      "can i display a vehicle",
      "can i put a vehicle on the balcony",
      "vehicles on stands",
    ],
  ],
  [
    ["61c41a63cd568456d14bb91f"],
    [
      "is there free wifi",
      "is there wifi",
      "is there free wifi at olympia",
      "wifi",
      "internet",
      "how do i order internet",
      "can i use free wifi for card payments",
      "who supplies the internet",
      "is wifi free",
      "how do i get wifi",
      "do i need a dedicated internet connection",
      "is there mobile signal",
      "can i use wifi for my card machine",
    ],
  ],
];

function normalize(s: string) {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[’‘]/g, "'")
    .replace(/[-‑–]/g, " ")
    .replace(/\bwi\s*fi\b/g, "wifi")
    .replace(/\be\s+zone\b/g, "ezone")
    .replace(/\bbuild\s*up\b/g, "build up")
    .replace(/\bbreak\s+down times\b/g, "breakdown times")
    .replace(/\bwhat's\b/g, "what is")
    .replace(/\bwhen's\b/g, "when is")
    .replace(/\bwhere's\b/g, "where is")
    .replace(/\bwe\b/g, "i")
    .replace(/\bour\b/g, "my")
    .replace(/\s+/g, " ")
    .replace(/^(?:hi|hello|hey)(?: billie)?[,! ]+/, "")
    .replace(/^(?:(?:can|could|would) you (?:please )?tell me |please )/, "")
    .replace(/[?!.]+$/, "")
    .trim()
    .replace(/,? (?:please|thanks|thank you)$/, "")
    .replace(/[?!.]+$/, "")
    .replace(/ (?:at olympia(?: london)?|at the venue|for ideal home show christmas 2026)$/, "")
    .trim();
}

const aliases = new Map<string, string[]>();
for (const [ids, questions] of topics) {
  for (const q of questions) aliases.set(normalize(q), ids);
}

export function manualFaq(show: string, question: string, passages: PromptPassage[]) {
  if (show !== IHS_SHOW) return null;
  const wanted = normalize(question);
  if (!wanted) return null;
  for (const passage of passages) {
    if (passage.kind !== "text") continue;
    const blocks = new Map<string, string>();
    for (const paragraph of passage.text.replace(/\r\n/g, "\n").split(/\n\n+/)) {
      const block = paragraph.trim();
      blocks.set(createHash("sha256").update(block).digest("hex").slice(0, 24), block);
    }
    const ids =
      aliases.get(wanted) ??
      topics.find(([keys]) =>
        keys.some((k) => {
          const heading = blocks.get(k)?.split("\n")[0];
          return heading?.endsWith("?") && normalize(heading) === wanted;
        }),
      )?.[0];
    if (!ids || !ids.every((id) => blocks.has(id))) continue;
    const answer = ids
      .map((id) => {
        const text = blocks.get(id)!;
        const [heading, ...lines] = text.split("\n");
        // Keep contextual labels like "Build-up" and don't start a reply
        // to a differently phrased question with an ambiguous "Yes".
        return heading.endsWith("?") ? lines.join("\n").replace(/^Yes\. /, "") : text;
      })
      .join("\n\n");
    return { passage, answer };
  }
  return null;
}
