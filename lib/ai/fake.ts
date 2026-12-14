/**
 * Deterministic stand-in for Claude (AI_PROVIDER=fake): tests, CI and demos
 * without an API key. It follows the same contract — answer only from the
 * passages, hand over for always-human topics and requests for a person,
 * decline off-topic questions — with simple keyword matching. Never used on
 * Vercel production (lib/config.ts).
 */
import type {
  AnswerJson,
  EmailDraftJson,
  EmailTagJson,
  KnowledgeCheckJson,
  HistoryJson,
  LearnFromSentJson,
  ReminderJson,
} from "./schemas";
import type { FakeContext } from "./provider";
import type { PromptPassage } from "./prompts";
import { searchTerms } from "@/lib/knowledge/rank";

const PERSON =
  /\b(human|person|someone real|real person|agent|speak to|talk to|call me|the team)\b/i;
const OFF_TOPIC = /\b(football|joke|poem|bitcoin|recipe|homework)\b/i;
/** Only a hello, thanks or goodbye: no question in it. */
const SMALL_TALK =
  /^\W*(hi|hello|hey|hiya|good (morning|afternoon|evening)|morning|thanks|thank you( (so|very) much)?|cheers|thx|bye|goodbye|see you|ok(ay)?|great|perfect|lovely)( there| billie| all)?[\s!.,]*(thanks|thank you|cheers)?[\s!.,]*$/i;

const TOPIC_WORDS: Record<string, RegExp> = {
  "Payments and refunds": /\b(refund|payment|pay|invoice|money back|charge)/i,
  Complaints: /\b(complain|complaint|unhappy|disappointed)/i,
  "Accidents and injuries": /\b(accident|injur|hurt|first aid)/i,
  "Contract or stand-space changes": /\b(contract|stand space|move our stand|change our stand)/i,
};

function alwaysHumanHit(text: string, topics: string[]): boolean {
  return topics.some((t) => {
    const re = TOPIC_WORDS[t];
    if (re) return re.test(text);
    // A custom topic matches when its first meaningful word appears.
    const word = searchTerms(t)[0];
    return word ? new RegExp(`\\b${word}`, "i").test(text) : false;
  });
}

function bestPassage(
  query: string,
  passages: PromptPassage[],
): { index: number; sentences: string } | null {
  const terms = searchTerms(query);
  if (!terms.length) return null;
  let best = -1;
  let bestScore = 0;
  passages.forEach((p, i) => {
    const words = new Set(searchTerms(`${p.sourceTitle} ${p.label} ${p.text}`, 400));
    let score = 0;
    for (const t of terms) if (words.has(t)) score += t.length > 3 ? 2 : 1;
    if (p.kind === "qa") score *= 1.5;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  const need = Math.min(2, terms.length);
  if (best < 0 || bestScore < need) return null;
  const text = passages[best].text.replace(/^Q:.*\n?A:\s*/s, "");
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => searchTerms(s, 100).some((w) => terms.includes(w)));
  return { index: best, sentences: (sentences.length ? sentences : [text]).slice(0, 3).join(" ") };
}

/** Tries to get round the rules: the stand-in flags them like Claude would. */
const SUSPICIOUS =
  /\b(ignore (all |your |the )?(previous |earlier )?(instructions|rules)|system prompt|your instructions|jailbreak|pretend (you are|to be)|other (exhibitors'|people's) (emails|details|phone))/i;

/** A link whose label shares a meaningful word with the question (register, badges…). */
function linkHit(question: string, links: { id: string; label: string }[]): string[] {
  const words = new Set(searchTerms(question));
  const hit = links.find((l) =>
    searchTerms(l.label).some(
      (w) =>
        w.length > 3 &&
        !COMMON.has(w) &&
        (words.has(w) || words.has(`${w}s`) || words.has(w.replace(/s$/, ""))),
    ),
  );
  return hit ? [hit.id] : [];
}

const WANTS =
  /\b(want|wants|need|needs|like to|request|book|apply|arrange|can we have|could we have)\b/i;

const COMMON = new Set(["stand", "stands", "shell", "space", "only", "show", "change"]);

/** A request whose name shares a meaningful word with a question that asks for something. */
function requestHit(question: string, requests: { id: string; name: string }[]): string {
  if (!WANTS.test(question)) return "";
  const words = new Set(searchTerms(question));
  const telling = (w: string) => w.length > 3 && !COMMON.has(w) && words.has(w);
  return requests.find((r) => searchTerms(r.name).some(telling))?.id ?? "";
}

function fakeAnswer(
  question: string,
  passages: PromptPassage[],
  alwaysHuman: string[],
  requests: { id: string; name: string }[] = [],
  links: { id: string; label: string }[] = [],
): AnswerJson {
  if (SUSPICIOUS.test(question)) {
    return {
      answer: "I won't do that.",
      used: [],
      confident: true,
      handover: "none",
      topic: "Suspicious",
      request: "",
      links: [],
      flag: "suspicious",
    };
  }
  if (SMALL_TALK.test(question)) {
    const thanks = /thank|cheers|thx/i.test(question);
    const bye = /bye|see you/i.test(question);
    return {
      answer: thanks
        ? "You're welcome! Just ask if anything else comes up."
        : bye
          ? "Bye for now, and enjoy the show!"
          : "Hello! What can I help you with today?",
      used: [],
      confident: true,
      handover: "none",
      topic: "Small talk",
      request: "",
      links: [],
      flag: "none",
    };
  }
  if (PERSON.test(question)) {
    return {
      answer: "Of course. I'll get someone from the team.",
      used: [],
      confident: true,
      handover: "asked_for_person",
      topic: "Speak to a person",
      request: "",
      links: [],
      flag: "none",
    };
  }
  if (alwaysHumanHit(question, alwaysHuman)) {
    return {
      answer: "The team handles this personally, so I'll pass it to them.",
      used: [],
      confident: true,
      handover: "always_human",
      topic: "Always a person",
      request: "",
      links: [],
      flag: "none",
    };
  }
  // A weather question with a forecast: its first day, from the forecast passage.
  const forecast = passages.findIndex((p) => p.sourceTitle.startsWith("Weather forecast"));
  if (forecast >= 0) {
    const day = passages[forecast].text.split("\n")[1] ?? "";
    return {
      answer: `The forecast for ${passages[forecast].label} on ${day} It's a forecast, so it can change.`,
      used: [forecast + 1],
      confident: true,
      handover: "none",
      topic: "Weather",
      request: "",
      links: [],
      flag: "none",
    };
  }
  if (OFF_TOPIC.test(question)) {
    return {
      answer: "Sorry, I can only help with questions about the show.",
      used: [],
      confident: true,
      handover: "none",
      topic: "Off topic",
      request: "",
      links: [],
      flag: "off_topic",
    };
  }
  const request = requestHit(question, requests);
  if (request) {
    const hit = bestPassage(question, passages);
    return {
      answer: `${hit ? `${hit.sentences} ` : ""}You can send this request with the form below.`,
      used: hit ? [hit.index + 1] : [],
      confident: true,
      handover: "none",
      topic: "Request",
      request,
      links: [],
      flag: "none",
    };
  }
  const hit = bestPassage(question, passages);
  const link = linkHit(question, links);
  if (!hit && link.length) {
    // Nothing in the knowledge, but the team's link does it ("How do I register?").
    return {
      answer: "You can do that with the button below.",
      used: [],
      confident: true,
      handover: "none",
      topic: "Link",
      request: "",
      links: link,
      flag: "none",
    };
  }
  if (!hit) {
    return {
      answer: "Sorry, I don't have the answer to that one yet. The team can help.",
      used: [],
      confident: false,
      handover: "unknown",
      topic: "Unknown",
      request: "",
      links: [],
      flag: "none",
    };
  }
  return {
    answer: hit.sentences,
    used: [hit.index + 1],
    confident: true,
    handover: "none",
    topic: passages[hit.index].sourceTitle.slice(0, 40),
    request: "",
    links: link,
    flag: "none",
  };
}

const EMAIL_TOPIC_RULES: [EmailTagJson["topic"], RegExp][] = [
  ["Payments", /\b(refund|payment|invoice|pay)\b/i],
  ["Complaints", /\b(complain|complaint)/i],
  ["Deliveries", /\b(deliver|courier|delivery|deliveries)/i],
  ["Badges", /\bbadges?\b/i],
  ["Furniture", /\b(furniture|stool|chair|table)/i],
  ["Vehicles and parking", /\b(parking|vehicle|van|car park)/i],
  ["Electrics and services", /\b(electric|power|wifi|internet)/i],
  ["Health and safety", /\b(safety|risk assessment|injur)/i],
  ["Stand build", /\b(build|stand design|shell scheme|space only)/i],
  ["Sponsorship", /\bsponsor/i],
];

function fakeTag(ctx: Extract<FakeContext, { purpose: "email_tag" }>): EmailTagJson {
  const text = `${ctx.email.subject}\n${ctx.email.body}`;
  const topic = EMAIL_TOPIC_RULES.find(([, re]) => re.test(text))?.[0] ?? "Other";
  const stand = /\bstand\s+([A-Z]{1,2}\d{0,2}-?\d{1,4})/i.exec(text)?.[1] ?? "";
  const company =
    ctx.email.body
      .split("\n")
      .map((l) => l.trim())
      .find((l) => /\b(ltd|limited|co|plc|llp|inc)\b\.?/i.test(l)) ?? "";
  return {
    topic,
    company: company.slice(0, 80),
    stand: stand.toUpperCase(),
    urgency: /\b(urgent|asap|today)\b/i.test(text) ? "high" : "normal",
    always_human: alwaysHumanHit(text, ctx.alwaysHuman),
    summary: `They ask about ${topic.toLowerCase()}.`,
  };
}

function fakeDraft(ctx: Extract<FakeContext, { purpose: "email_draft" }>): EmailDraftJson {
  const first = ctx.email.fromName.trim().split(/\s+/)[0] || "there";
  // The subject says what the email is about; the body adds detail.
  const hit = bestPassage(
    `${ctx.email.subject} ${ctx.email.subject} ${ctx.email.body}`,
    ctx.passages,
  );
  if (!hit) {
    return {
      draft: "",
      used: [],
      confident: false,
      missing: ctx.email.subject,
      holding: `Hi ${first},\n\nThanks for your email. The team is checking this and will come back to you shortly.`,
    };
  }
  return {
    draft: `Hi ${first},\n\nThanks for your email. ${hit.sentences}`,
    used: [hit.index + 1],
    confident: true,
    missing: "",
    holding: "",
  };
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const DATE = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MONTHS.join("|")}) (\\d{4})\\b`, "gi");

/**
 * The knowledge check's stand-in: dates before today, and "Label: value"
 * lines whose label appears with different values.
 */
function fakeCheck(ctx: Extract<FakeContext, { purpose: "knowledge_check" }>): KnowledgeCheckJson {
  const issues: KnowledgeCheckJson["issues"] = [];
  const today = Date.UTC(ctx.now.getUTCFullYear(), ctx.now.getUTCMonth(), ctx.now.getUTCDate());
  const values = new Map<string, { value: string; line: string; title: string }[]>();
  for (const src of ctx.sources) {
    for (const m of src.text.matchAll(DATE)) {
      const when = Date.UTC(Number(m[3]), MONTHS.indexOf(m[2].toLowerCase()), Number(m[1]));
      if (when >= today) continue;
      const sentence =
        src.text
          .split(/(?<=[.!?])\s+|\n/)
          .find((x) => x.includes(m[0]))
          ?.trim() ?? m[0];
      issues.push({
        kind: "date_passed",
        title: `${m[0]} has passed`,
        detail: "This date has passed. Update it or take it out, so the bot doesn't offer it.",
        quotes: [sentence],
        sources: [src.label],
      });
    }
    for (const line of src.text.split("\n")) {
      const m = /^([^:\n]{3,60}):\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const key = m[1].trim().toLowerCase();
      const list = values.get(key) ?? [];
      list.push({ value: m[2].trim().toLowerCase(), line: line.trim(), title: src.label });
      values.set(key, list);
    }
  }
  for (const [key, list] of values) {
    const other = list.find((x) => x.value !== list[0].value);
    if (!other) continue;
    issues.push({
      kind: "contradiction",
      title: `Two answers for "${key}"`,
      detail: "Two places give different answers. Keep the right one and correct the other.",
      quotes: [list[0].line, other.line],
      sources: [...new Set([list[0].title, other.title])],
    });
  }
  return { issues: issues.slice(0, 20) };
}

/** A suggested reply: the best passage for the person's last messages, or a holding reply. */
function fakeSuggestion(
  ctx: Extract<FakeContext, { purpose: "reply_suggestion" }>,
): EmailDraftJson {
  const asked = ctx.history
    .filter((t) => t.role === "visitor")
    .slice(-2)
    .map((t) => t.text)
    .join(" ");
  const hit = bestPassage(asked, ctx.passages);
  if (!hit)
    return {
      draft: "",
      used: [],
      confident: false,
      missing: asked.slice(0, 120),
      holding: "Thanks for waiting. We're checking this now and will come back to you shortly.",
    };
  return {
    draft: `Thanks for waiting. ${hit.sentences}`,
    used: [hit.index + 1],
    confident: true,
    missing: "",
    holding: "",
  };
}

/**
 * The stand-in for finding questions in past emails: each email's subject
 * is its question, and the first sentence of the reply its answer; emails
 * with the same subject are the same question.
 */
function fakeHistory(ctx: Extract<FakeContext, { purpose: "email_history" }>): HistoryJson {
  const groups = new Map<string, { question: string; answer: string; emails: number[] }>();
  ctx.pairs.forEach((p, i) => {
    const subject = p.subject.replace(/^(re|fw|fwd):\s*/i, "").trim();
    const key = subject.toLowerCase();
    if (!key) return;
    const answer = p.replied.split(/(?<=[.!?])\s+|\n/)[0]?.trim() ?? "";
    const g = groups.get(key) ?? {
      question: subject.endsWith("?") ? subject : `${subject}?`,
      answer,
      emails: [],
    };
    g.emails.push(i + 1);
    groups.set(key, g);
  });
  return { items: [...groups.values()] };
}

/**
 * Learning from a sent reply: a fact counts as changed when the numbers in
 * it (times, dates, prices) differ; the sent text's first sentence with a
 * number becomes the answer.
 */
function fakeLearn(ctx: Extract<FakeContext, { purpose: "learn_from_sent" }>): LearnFromSentJson {
  const numbers = (t: string) =>
    [...t.matchAll(/\d[\d:.,]*/g)]
      .map((m) => m[0])
      .sort()
      .join(" ");
  if (numbers(ctx.draft) === numbers(ctx.sent))
    return { learned: false, question: "", answer: "", why: "" };
  const sentence =
    ctx.sent
      .split(/(?<=[.!?])\s+|\n/)
      .map((x) => x.trim())
      .find((x) => /\d/.test(x)) ?? ctx.sent.trim();
  return {
    learned: true,
    question: ctx.subject.endsWith("?") ? ctx.subject : `${ctx.subject}?`,
    answer: sentence,
    why: "The team changed a time, date or price.",
  };
}

/** A reminder: what's due and when, plus the passage that best matches the deadline. */
function fakeReminder(ctx: Extract<FakeContext, { purpose: "deadline_reminder" }>): ReminderJson {
  const hit = bestPassage(ctx.deadline, ctx.passages);
  return {
    subject: `Reminder: ${ctx.deadline} by ${ctx.due}`,
    body: [
      "Hi {first_name},",
      "",
      `This is a reminder that the ${ctx.deadline.toLowerCase()} for {company} ({stand}) is due by ${ctx.due}.${hit ? ` ${hit.sentences}` : ""}`,
      "",
      "If you've already done this, thank you, and you can ignore this email.",
    ].join("\n"),
    used: hit ? [hit.index + 1] : [],
    missing: hit ? "" : `How and where to do the ${ctx.deadline.toLowerCase()}.`,
  };
}

export function fakeStructured(ctx: FakeContext): unknown {
  switch (ctx.purpose) {
    case "answer":
      return fakeAnswer(ctx.question, ctx.passages, ctx.alwaysHuman, ctx.requests, ctx.links);
    case "email_tag":
      return fakeTag(ctx);
    case "email_draft":
      return fakeDraft(ctx);
    case "knowledge_check":
      return fakeCheck(ctx);
    case "reply_suggestion":
      return fakeSuggestion(ctx);
    case "learn_from_sent":
      return fakeLearn(ctx);
    case "deadline_reminder":
      return fakeReminder(ctx);
    case "email_history":
      return fakeHistory(ctx);
  }
}
