import { useEffect } from "react";

/**
 * Outlines the blocks that cannot be saved. The editor owns their elements, so
 * they are styled from outside, through a style sheet object: the site's
 * Content-Security-Policy blocks inline <style> elements.
 */
export default function useBlockOutlines(ids) {
  const key = ids.join(" "); // ids are letters, digits and hyphens (lib/validateBlocks.js)
  useEffect(() => {
    if (key === "") return undefined;
    const selector = key.split(" ").map((id) => `.doc-page [data-block-id="${CSS.escape(id)}"]`).join(", ");
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`${selector} { outline: 2px solid var(--error); outline-offset: 4px; border-radius: 4px; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
    };
  }, [key]);
}
