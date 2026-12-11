// Product name, copy, and the community the app serves live here, so the app
// can be renamed or pointed at another neighborhood in one place.

export type Greeting = {
  text: string;
  /** The language's own name for itself. */
  label: string;
  /** BCP 47 tag, so screen readers pronounce the greeting correctly. */
  lang: string;
  dir?: "ltr" | "rtl";
};

/**
 * Marks text here for translation: pages show it through `t()`, and `npm run i18n:check`
 * finds it, so the Spanish goes in src/lib/i18n/messages/es.ts like any other text.
 */
const msg = (text: string) => text;

export const siteConfig = {
  name: "OpenProjectPlan",
  tagline: msg("Plan community projects in the open."),
  description: msg(
    "Neighbors draft, improve, and rally support for community infrastructure and business plans — with proposals, reviews, and a full history, like GitHub for civic projects.",
  ),

  /** The community this instance is built for. */
  region: {
    name: msg("Historic Northeast"),
    shortName: msg("the Northeast"),
    city: "Kansas City",
    state: "Missouri",
    /** Dates and times on the site are shown in the community's time zone, wherever the server runs. */
    timeZone: "America/Chicago",
    /** Suggested in the project form and offered as quick filters on the home page. */
    neighborhoods: [
      "Pendleton Heights",
      "Scarritt Renaissance",
      "Indian Mound",
      "Lykins",
      "Sheffield",
      "Independence Plaza",
    ],
  },

  /** "Welcome" in languages spoken by families in the Northeast, shown on the home page signpost. */
  greetings: [
    { text: "Welcome", label: "English", lang: "en" },
    { text: "Bienvenidos", label: "Español", lang: "es" },
    { text: "Soo dhawoow", label: "Soomaali", lang: "so" },
    { text: "Karibu", label: "Kiswahili", lang: "sw" },
    { text: "أهلاً وسهلاً", label: "العربية", lang: "ar", dir: "rtl" },
    { text: "Chào mừng", label: "Tiếng Việt", lang: "vi" },
    { text: "ကြိုဆိုပါတယ်", label: "မြန်မာ", lang: "my" },
    { text: "Murakaza neza", label: "Kinyarwanda", lang: "rw" },
  ] satisfies Greeting[] as Greeting[],
};
