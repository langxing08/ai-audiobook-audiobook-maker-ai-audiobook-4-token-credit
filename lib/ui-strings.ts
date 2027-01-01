// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  skipToContent: "Skip to content",
  menu: "Menu",

  // Audiobook Maker tool
  toolLabel: "Audiobook maker",
  fileLabel: "Your book file",
  fileFormats: "EPUB, PDF or TXT — up to about 20 MB",
  chooseFile: "Choose file",
  noFile: "No file chosen",
  textLabel: "…or paste your text here",
  textPlaceholder: "Paste a chapter or your whole draft…",
  voiceLabel: "Voice",
  voiceHeart: "Heart (warm, female)",
  voiceBella: "Bella (bright, female)",
  voiceMichael: "Michael (steady, male)",
  voiceGeorge: "George (deep, British male)",
  previewVoice: "Preview the voice",
  previewClipLabel: "Voice preview of your book",
  build: "Build the audiobook",
  buildNotReady: "Add a file or paste your text first",
  stop: "Stop",
  startOver: "Start over",
  keepTabOpen: "Keep this tab open while it renders.",
  statusLoadingModel: "Loading the voice model…",
  statusParsing: "Reading your book and splitting chapters…",
  statusPreviewing: "Generating a short voice preview…",
  statusRendering: "Rendering chapter {current} of {total} — {percent}%",
  statusDone: "Audiobook ready — {summary}, {duration} of audio.",
  statusStopped: "Stopped early. The chapters rendered so far are yours below.",
  stoppedNote: "You stopped early — the chapters listed above are still playable and downloadable.",
  chaptersCount: "{count} chapters",
  oneChapter: "1 chapter",
  resultLabel: "Your audiobook",
  listenPreview: "Listen to a preview",
  selectChapter: "Select chapter",
  downloadMp3: "Download MP3",
  downloadZip: "Download chapter ZIP",
  downloadChapter: "Download chapter",
  playerLabel: "Audiobook preview player",
  duration: "{duration} of audio",
  playLabel: "Play",
  pauseLabel: "Pause",
  playAria: "Play the audiobook",
  pauseAria: "Pause the audiobook",
  seekAria: "Seek within the audiobook",
  previewPause: "Pause the preview",
  outputEmpty: "Your chapters, preview and downloads appear here.",
  statusFound: "Found {count} in your book — rendering the audio now.",
  moreOptions: "More options",
  speedLabel: "Speed",
  speedHint: "1.0 is the narrator's natural pace.",
  progressAria: "Rendering progress",
  renderingBadge: "Rendering…",
  removeFile: "Remove file",
  fileWins: "A file takes precedence over pasted text.",
  engineNote: "First build downloads the voice engine (about 90 MB) from this site and caches it for next time.",
  privacyLine: "Everything runs in your browser — your book never leaves this device.",
  errorNoText: "This PDF has no readable text layer (it may be a scan). Try a text-based PDF or paste the text.",
  errorEncrypted: "This PDF is password-protected. Remove the password, then try again.",
  retry: "Try again",
  errorUnsupported: "This file doesn't look like a book we can read. Try EPUB, PDF or plain text.",
  errorEmpty: "Add a file or paste some text first.",
  errorTooLarge: "That file is over the browser tool's 20 MB limit. Trim it, or see the cloud plans for longer books.",
  errorTooLong: "This book is over the browser tool's 300,000 characters. The cloud plans take longer books.",
  errorEngine: "The voice engine could not load. It fetches the open model from the network, so check your connection and try again.",
  errorRender: "Something went wrong while rendering. Your text and chapters are still here — press Build the audiobook again.",
  trySample: "Load the sample text",
  sampleCaption: "Sample render made by this tool — demo text written for this site (CC0).",
  pricingSamplePlay: "Play a sample render",
  pricingSampleAgain: "Play the sample again",
  pricingSampleReady: "Sample ready — {duration}, rendered in your browser.",
  pricingSampleError: "The sample could not render — the voice engine fetches the open model from the network. Check your connection and try again.",
  pricingSampleNote: "Rendered on this page by the same engine the tool uses. The demo text is written for this site and released under CC0; the first play downloads the voice model (about 90 MB) and caches it.",
  pricingSampleAria: "Sample render made by the tool",
  feedbackAsk: "Did this run work for you?",
  feedbackLink: "Send feedback",

  // paid lane
  cloudTeaser: "Want one chaptered M4B file, or a premium voice?",
  cloudUnavailable: "Cloud rendering is not connected yet. The free browser lane still works fully.",
  cloudSignedOut: "Cloud rendering needs an account — sign in to use your credits.",

  // contact form
  contactName: "Your name (optional)",
  contactMessage: "What do you need?",
  contactEmail: "Your email, for the reply",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactOk: "Message stored. The owner reads this inbox and replies by email.",
  contactFail: "That did not go through. Try again in a moment.",
  contactRateLimited: "Too many messages from this browser right now — try again later.",
  contactStatus: "Status",

  // footer note
  footerNote: "Audiobook Maker is an independent site run by its owner. The free lane runs in your browser and never uploads your manuscript; cloud minutes send your input to our server. Conversions are provided as a tool, not as narration or publishing advice.",
  shipsiteCredit: "Built with ShipSite",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
