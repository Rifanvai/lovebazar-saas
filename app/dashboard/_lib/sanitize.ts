/**
 * sanitizeHtml — client-side HTML sanitizer for store "Custom HTML" sections.
 *
 * Runs in client components only (uses DOMParser). It never executes
 * anything: the input is parsed as inert HTML and only a safe subset is
 * returned as a string, for the storefront to render with
 * dangerouslySetInnerHTML.
 *
 * POLICY
 * - Tags removed ENTIRELY (with their contents): script, iframe, object,
 *   embed, form, link, meta, style, title, base, audio, video.
 * - HTML comments are removed.
 * - Any other tag NOT on the allowlist below is UNWRAPPED (its children
 *   are kept, the tag itself is dropped).
 * - ALL on* event-handler attributes (onclick, onerror, onload, …) are
 *   removed, style attributes are removed, and srcset is removed.
 * - href / src / xlink:href are kept ONLY when the value (trimmed,
 *   lowercased, entities already decoded by the parser — so "&#" tricks
 *   such as java&#115;cript: arrive decoded and fail the check) starts
 *   with http://, https://, /, #, mailto: or tel:. Anything else
 *   (javascript:, data:text/html, vbscript:, …) loses the attribute.
 * - Allowed tags: a, p, div, span, h1–h6, ul, ol, li, strong, em, b, i,
 *   u, br, hr, img, table, thead, tbody, tr, td, th, blockquote.
 * - Allowed attributes are minimal: class everywhere; href/title on <a>;
 *   src/alt/title/width/height on <img>; colspan/rowspan on <td>/<th>.
 */
export function sanitizeHtml(html: string): string {
  if (typeof window === "undefined" || !html || html.trim() === "") return "";

  const ALLOWED_TAGS = new Set([
    "a", "p", "div", "span",
    "h1", "h2", "h3", "h4", "h5", "h6",
    "ul", "ol", "li",
    "strong", "em", "b", "i", "u",
    "br", "hr",
    "img",
    "table", "thead", "tbody", "tr", "td", "th",
    "blockquote",
  ]);

  // Removed entirely, contents included — never unwrapped.
  const REMOVE_TAGS = new Set([
    "script", "iframe", "object", "embed", "form",
    "link", "meta", "style", "title", "base",
    "audio", "video",
  ]);

  const doc = new DOMParser().parseFromString(html, "text/html");
  const body = doc.body;

  // 1. Drop HTML comments.
  const commentWalker = doc.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
  const comments: Comment[] = [];
  let commentNode = commentWalker.nextNode();
  while (commentNode) {
    comments.push(commentNode as Comment);
    commentNode = commentWalker.nextNode();
  }
  for (const c of comments) c.remove();

  // 2. Walk every element (snapshot list, processed deepest-first so
  //    removals/unwraps never disturb a not-yet-processed element).
  const elements = Array.from(body.querySelectorAll("*")).reverse();
  for (const el of elements) {
    const tag = el.tagName.toLowerCase();

    if (REMOVE_TAGS.has(tag)) {
      el.remove();
      continue;
    }

    if (!ALLOWED_TAGS.has(tag)) {
      // Unwrap: keep the children, drop the tag.
      el.replaceWith(...Array.from(el.childNodes));
      continue;
    }

    // 3. Clean attributes on allowed tags.
    const allowedAttrs =
      tag === "a"
        ? new Set(["href", "title"])
        : tag === "img"
          ? new Set(["src", "alt", "title", "width", "height"])
          : tag === "td" || tag === "th"
            ? new Set(["colspan", "rowspan"])
            : new Set<string>();
    for (let i = el.attributes.length - 1; i >= 0; i--) {
      const attr = el.attributes[i];
      const name = attr.name.toLowerCase();
      if (
        name.startsWith("on") || // any event handler: onclick, onerror, …
        name === "style" ||
        name === "srcset" ||
        (name !== "class" && !allowedAttrs.has(name))
      ) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (name === "href" || name === "src" || name === "xlink:href") {
        if (!isSafeUrl(attr.value)) el.removeAttribute(attr.name);
      }
    }
  }

  return body.innerHTML;
}

/** A URL is safe only with an explicit safe scheme / relative form.
 * DOMParser decodes entities in attribute values before we see them,
 * so "&#" tricks (java&#115;cript:) arrive decoded and fail this check. */
function isSafeUrl(value: string): boolean {
  const v = value.trim().toLowerCase();
  return (
    v.startsWith("http://") ||
    v.startsWith("https://") ||
    v.startsWith("/") ||
    v.startsWith("#") ||
    v.startsWith("mailto:") ||
    v.startsWith("tel:")
  );
}
