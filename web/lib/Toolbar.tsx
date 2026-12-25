"use client";
// GitHub's formatting buttons. One Tab stop, with the arrow keys to move along it. They only type Markdown into the box, so what you see there is exactly what you sign.
import { createElement as h, useEffect } from "react";
const B: [string, string, string][] = [["md-bold", "Bold", "Bold"], ["md-italic", "Italic", "Italic"], ["md-link", "Link", "Link"], ["md-quote", "Quote", "Quote"], ["md-unordered-list", "List", "List"], ["md-ordered-list", "Numbered list", "Numbered"], ["md-code", "Code", "Code"], ["md-image", "Picture, by its web address", "Picture"]];
export default function Toolbar({ for: id }: { for: string }) {
  useEffect(() => { void import("@github/markdown-toolbar-element"); }, []);
  return h("markdown-toolbar", { for: id, class: "bar", "aria-label": "Formatting" }, B.map(([tag, name, face]) => h(tag, { key: tag, role: "button", "aria-label": name, title: name }, face)));
}
