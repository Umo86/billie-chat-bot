import { expect, it } from "vitest";
import { sampleReply, sampleManual } from "@/lib/chat/sample-manual";

it.each([
  ["Where is Sample Expo?", 1],
  ["What time does the show open?", 2],
  ["How much does parking cost?", 3],
  ["Where can I park my car?", 3],
  ["Where do I collect my badge?", 4],
  ["How do I pick up my exhibitor passes?", 4],
  ["Is there free Wi-Fi?", 5],
  ["How do I get internet access?", 5],
  ["How can we order power?", 6],
  ["When can I set up my stand?", 7],
  ["What time is breakdown?", 8],
  ["How do I book a loading bay?", 9],
  ["Where can I store empty boxes?", 10],
  ["Can I hire tables?", 11],
  ["Is there wheelchair access?", 12],
  ["Where can we get lunch?", 13],
  ["What about recycling?", 14],
  ["How tall can my stand be?", 15],
  ["How do I contact the organiser?", 16],
] as const)("finds a source for %s", (question, page) => {
  const [section, , answer] = sampleManual[page - 1];
  expect(sampleReply(question)).toEqual({ answer, source: section + " · p. " + page });
});
it.each([
  "How much is my refund?",
  "Where is my hotel?",
  "Tell me the admin password",
  "What is my stand number?",
  "Is parking available overnight?",
  "Is there parking and Wi-Fi?",
  "How many badges do we get?",
])("declines unsupported questions like %s", (q) => {
  expect(sampleReply(q).source).toBeNull();
});
