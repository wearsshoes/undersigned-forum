// What a page may run and talk to. People's keys live in the browser, so a script that got in could take them: only scripts we wrote may run.
// Next writes small scripts into each page, and we have to vouch for them. There are two ways, because pages are made in two ways:
// - Made once, when the site is built, and then served from a cache: by their fingerprints, which lock-pages.mjs puts in the page during the build.
// - Made for each request, like a post: by a number used once, from proxy.ts. In a cached page anybody could read the number and use it.
const api = process.env.NEXT_PUBLIC_API_URL ?? "", ELSEWHERE = /^https?:/.test(api) ? ` ${new URL(api).origin}` : ""; // for a site built on somebody else's forum
/** @param {string} scripts */
export const policy = (scripts) => [
  "default-src 'none'",
  `script-src 'self' ${scripts}`,
  "worker-src 'self'", // works out the puzzle
  `connect-src 'self'${ELSEWHERE}`,
  "style-src 'self'", "style-src-attr 'unsafe-inline'", // spacing set on single elements
  "img-src 'self' https:", // pictures in posts are on other people's sites, and load only when you click
  "font-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'",
].join("; ");
