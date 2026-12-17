import { bestManualAnswer } from "@/lib/knowledge/manual";

// Fictional content only. The demo runs entirely in the browser, with no bot ID or session.
export const sampleManual = [
  [
    "Venue",
    "venue address location directions get there travel train station",
    "The Sample Expo takes place at Riverside Exhibition Centre, 10 Harbour Lane, in Hall A. Riverside station is a five-minute walk from the main entrance.",
  ],
  [
    "Opening hours",
    "opening hours dates open close start end visitors public days",
    "The show opens to visitors on Friday and Saturday from 10am to 5pm. Exhibitors can enter from 8am on both days.",
  ],
  [
    "Parking",
    "parking car vehicle cars cost free open close",
    "Use the East car park beside Gate 2. Parking costs £12 per vehicle per day. The gates open at 6am and close at 10pm.",
  ],
  [
    "Registration",
    "where do I collect my badge registration exhibitor badges register print pickup",
    "Register your team in the exhibitor portal. Pick up your exhibitor badge at the registration desk inside the North Entrance. Bring your confirmation email. The desk opens at 7am on Thursday, Friday and Saturday.",
  ],
  [
    "Wi-Fi",
    "wifi free network connection connect access",
    "Select ExpoGuest and accept the terms to connect. Wi-Fi is free throughout Hall A. No password is needed.",
  ],
  [
    "Electricity",
    "order electricity sockets stand book supply deadline",
    "Order power sockets for your stand in the exhibitor portal at least 14 days before the show. Include a floor plan marking each socket location.",
  ],
  [
    "Build-up",
    "when can I set up my stand start access open build move in",
    "The hall opens for build-up on Thursday from 8am to 6pm. Please finish setting up your stand by 6pm.",
  ],
  [
    "Breakdown",
    "breakdown pack up take down stand leave start move out",
    "Breakdown starts at 5:30pm on Saturday after visitors have left. Clear your stand by 9pm that evening.",
  ],
  [
    "Deliveries",
    "how do I book a loading bay deliveries access bays address send goods slot",
    "Send deliveries to Gate 3 at Riverside Exhibition Centre on Thursday between 8am and 5pm. Choose a 30-minute delivery slot in the exhibitor portal. Give the booking reference to your driver before they arrive.",
  ],
  [
    "Storage",
    "store storage boxes packaging empty crates",
    "Take empty boxes and crates to the storage desk beside Gate 3. Label each item with your company name and stand number. Collect everything during breakdown.",
  ],
  [
    "Furniture",
    "order furniture hire chairs tables rent deadline",
    "Hire tables and chairs through the furniture section of the exhibitor portal. Place your order at least seven days before the show.",
  ],
  [
    "Accessibility",
    "accessibility accessible disabled wheelchair step free access lifts",
    "The South Entrance has step-free access to Hall A. Accessible toilets and a lift are next to the information desk.",
  ],
  [
    "Catering",
    "food catering drinks lunch coffee cafe eat",
    "The café on the west side of Hall A serves drinks, snacks and lunch from 8am to 5pm on Friday and Saturday.",
  ],
  [
    "Cleaning",
    "cleaning rubbish recycling bins waste stand",
    "Place small bags of stand waste in the recycling and general waste bins by the west exit. Book stand cleaning through the exhibitor portal before build-up.",
  ],
  [
    "Stand limits",
    "stand height limit maximum tall walls display",
    "Standard shell scheme stands have a maximum display height of 2.4 metres. Ask the organiser for approval before installing anything taller.",
  ],
  [
    "Organiser’s office",
    "organiser office contact support help team organisers organizer",
    "Visit the organiser’s office beside the Hall A information desk. It opens at 8am on Thursday, Friday and Saturday.",
  ],
] as const;

const sections = sampleManual.map(([section, keywords, body], i) => ({
  sourceId: "sample",
  sourceTitle: "Sample Expo exhibitor manual",
  kind: "qa" as const,
  label: section + " · p. " + (i + 1),
  text: "Q: " + section + " " + keywords + "?\nA: " + body,
}));

export function sampleReply(input: string) {
  const question = input
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\b(?:please|billie)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/^(hi|hello|hey|thanks|thank you|help)?[!?. ]*$/.test(question))
    return {
      answer:
        "I can help with Sample Expo. Ask me about parking, Wi-Fi, badges or stand setup, or browse the sample manual.",
      source: null,
    };
  const normalized = question
    .replace(/\bsample expo\b/g, "show")
    .replace(
      /\b(?:what time|when|what day|what date) (?:does|is) (?:the )?(?:event|show|expo)(?: (?:start|open|end|close))?\b/g,
      "opening hours",
    )
    .replace(
      /\b(?:what|when) (?:are|is) (?:the )?(?:show|event) (?:times|hours|dates)\b/g,
      "opening hours",
    )
    .replace(/\b(?:wi[ -]?fi|internet) (?:network|access) password\b/g, "wifi")
    .replace(/\b(?:can i|do i|can we|do we) (?:buy|purchase)\b/g, "order")
    .replace(/\b(?:loading|unloading) bays?\b/g, "loading bay")
    .replace(/\b(?:the )?car parks?\b/g, "parking")
    .replace(
      /\b(?:how tall|how high) (?:can|may) (?:my|our|the) (?:stand|booth) be\b/g,
      "stand height",
    )
    .replace(/\bhow many (?:exhibitor )?badges\b/g, "badge allocation")
    .replace(
      /\b(?:how do i get to|where is|where is the|wheres) (?:the )?(?:event|show|expo)\b/g,
      "venue",
    )
    .replace(/\b(?:is there|do you have|does the show have)\b/g, " ")
    .replace(
      /\b(?:wifi|wi-fi|wi fi) password\b|\bpassword for (?:the )?(?:wifi|wi-fi|wi fi)\b/g,
      "wifi",
    )
    .replace(/\b(?:tear|take|pack) down\b/g, "breakdown")
    .replace(/\b(?:the )?expo\b/g, "show")
    .replace(/\b(?:an? )?(?:exhibitor|exhibitors)\b/g, " ")
    .replace(/\bcar parking\b/g, "parking")
    .replace(
      /^(?:what are |what is |when are )?(?:the )?(?:opening|open) (?:times|hours)[?.! ]*$/,
      "public hours",
    )
    .replace(/\b(?:opening|open) (?:times|hours)\b/g, "opening")
    .replace(/\b(?:can|do) (?:we|i) bring (?:my|a) car\b/g, "parking")
    .replace(/\bhow much (?:is|does) (?:it )?(?:cost )?(?:to )?/g, "cost ");
  const match = bestManualAnswer(normalized, sections);
  return match
    ? { answer: match.answer, source: match.passage.label }
    : {
        answer:
          "I couldn’t find a clear answer in the sample manual. Try one topic at a time, or browse the manual for the topics I can cover.",
        source: null,
      };
}
