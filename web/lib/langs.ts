/** Languages to choose from when writing. The forum takes any standard tag; these are the ones most people will want, by their English names. */
export const LANGS: [string, string][] = [["ar", "Arabic"], ["bn", "Bengali"], ["zh-Hans", "Chinese (simplified)"], ["zh-Hant", "Chinese (traditional)"], ["cs", "Czech"], ["da", "Danish"], ["nl", "Dutch"], ["en", "English"], ["fi", "Finnish"], ["fr", "French"], ["de", "German"], ["el", "Greek"], ["he", "Hebrew"], ["hi", "Hindi"], ["hu", "Hungarian"], ["id", "Indonesian"], ["it", "Italian"], ["ja", "Japanese"], ["ko", "Korean"], ["la", "Latin"], ["no", "Norwegian"], ["fa", "Persian"], ["pl", "Polish"], ["pt", "Portuguese"], ["ro", "Romanian"], ["ru", "Russian"], ["es", "Spanish"], ["sw", "Swahili"], ["sv", "Swedish"], ["tr", "Turkish"], ["uk", "Ukrainian"], ["ur", "Urdu"], ["vi", "Vietnamese"]];

const RIGHT = /^(ar|arc|ckb|dv|fa|he|ks|nqo|ps|sd|syr|ug|ur|yi)$/, SCRIPTS = /^(Adlm|Arab|Aran|Hebr|Mand|Nkoo|Rohg|Syrc|Thaa)$/;
/** Which way a language is written. A script in the tag settles it, and otherwise the language does: ur is Arabic letters, ur-Latn isn't. */
export const rtl = (lang?: string) => { const [l = "", s = ""] = (lang ?? "").split("-"); return s.length === 4 ? SCRIPTS.test(s) : RIGHT.test(l); };
/** For whatever holds an author's words: what language they're in and which way they run. */
export const tongue = (lang?: string): { lang?: string; dir?: "rtl" | "ltr" } => (lang ? { lang, dir: rtl(lang) ? "rtl" : "ltr" } : {});
/** For the site's own English, where it sits among an author's words. */
export const OURS = { lang: "en", dir: "ltr" } as const;
