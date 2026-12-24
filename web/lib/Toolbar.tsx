"use client";
// GitHub's formatting buttons. They only type Markdown into the box, so what you see there is exactly what you sign.
import { createElement as h, useEffect } from "react";
const B: [string, string, string][] = [["md-bold", "Bold", "B"], ["md-italic", "Italic", "I"], ["md-link", "Link", "Link"], ["md-quote", "Quotation", "Quote"], ["md-unordered-list", "List", "List"], ["md-ordered-list", "Numbered list", "1. List"], ["md-code", "Code", "Code"], ["md-image", "Picture, by its web address", "Picture"]];
export default function Toolbar({ for: id }: { for: string }) {
  useEffect(() => { void import("@github/markdown-toolbar-element"); }, []);
  return h("markdown-toolbar", { for: id, class: "bar", "aria-label": "Formatting" }, B.map(([tag, name, face]) => h(tag, { key: tag, "aria-label": name, title: name }, face)));
}
