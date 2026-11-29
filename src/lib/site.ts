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

export const siteConfig = {
  name: "OpenProjectPlan",
  tagline: "Plan community projects in the open.",
  description:
    "Neighbors draft, improve, and rally support for community infrastructure and business plans — with proposals, reviews, and a full history, like GitHub for civic projects.",

  /** The community this instance is built for. */
  region: {
    name: "Historic Northeast",
    shortName: "the Northeast",
    city: "Kansas City",
    state: "Missouri",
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
