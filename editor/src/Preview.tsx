import { useEffect, useRef, useState } from "react";
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import remarkCodeTitles from "remark-flexible-code-titles";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeHighlight from "rehype-highlight";
import rehypeStringify from "rehype-stringify";
import DOMPurify from "dompurify";
import articleStyles from "../../css/style.css?inline";
import highlightStyles from "highlight.js/styles/github-dark-dimmed.css?inline";
import previewStyles from "./preview.css?inline";
import { findFigures, parseFigure, type FigureRange } from "./figures";
import { mediaPath } from "../shared/model";
import { footnoteOptions } from "../../shared/footnotes";
import { useI18n } from "./i18n";

const processor = (language: string, clobberPrefix: string) =>
  remark()
    .use(remarkCodeTitles)
    .use(remarkGfm)
    .use(remarkRehype, {
      allowDangerousHtml: true,
      clobberPrefix,
      ...footnoteOptions(language)
    })
    .use(rehypeRaw)
    .use(rehypeSlug)
    .use(rehypeAutolinkHeadings)
    .use(rehypeHighlight)
    .use(rehypeStringify);

export async function previewHtml(
  body: string,
  resolveImage: (path: string) => string,
  embedLabel = "Embedded content — available on the published blog",
  language = "default"
) {
  // A fresh prefix distinguishes generated links from lookalike raw HTML.
  const prefix = "preview-" + crypto.randomUUID() + "-";
  const html = String(await processor(language, prefix).process(body));
  // Parse in a detached document, replace active embeds BEFORE sanitizing.
  const document = new DOMParser().parseFromString(html, "text/html");
  for (const embed of document.querySelectorAll(
    "iframe,script,object,embed,video,audio"
  )) {
    const placeholder = document.createElement("p");
    placeholder.textContent = embedLabel;
    placeholder.className = "embed-placeholder";
    embed.replaceWith(placeholder);
  }
  const figures = findFigures(body);
  [...document.querySelectorAll("figure")].forEach((element, i) => {
    // IDs from the source are never used to decide which source range to edit.
    element.setAttribute("data-editor-figure", String(i));
  });
  // Source IDs remain forbidden. Carry only the renderer's targets across
  // sanitization, including distinct IDs for repeated calls to the same note.
  for (const target of document.querySelectorAll("li[id], a[id]")) {
    if (target.id.startsWith(prefix))
      target.setAttribute("data-preview-target", target.id);
  }
  const safe = DOMPurify.sanitize(document.body.innerHTML, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      "style",
      "form",
      "input",
      "button",
      "textarea",
      "select",
      "iframe",
      "object",
      "embed",
      "svg",
      "math"
    ],
    FORBID_ATTR: [
      "style",
      "srcdoc",
      "srcset",
      "name",
      "id",
      "slot",
      "is",
      "autofocus"
    ],
    ADD_URI_SAFE_ATTR: []
  });
  document.body.innerHTML = safe;
  for (const target of document.querySelectorAll("[data-preview-target]")) {
    const id = target.getAttribute("data-preview-target")!;
    target.removeAttribute("data-preview-target");
    if (id.startsWith(prefix)) target.id = id;
  }
  for (const link of document.querySelectorAll("a[href]")) {
    if (!link.getAttribute("href")!.startsWith("#" + prefix)) {
      link.removeAttribute("href");
    } else if (link.hasAttribute("data-footnote-ref")) {
      link.removeAttribute("aria-describedby");
      link.setAttribute(
        "aria-label",
        (language === "ja" ? "脚注 " : "Footnote ") + link.textContent
      );
    }
  }
  // Resolve trusted, application-owned URLs only AFTER sanitizing source HTML.
  // This permits local blob previews without allowing arbitrary blob: links.
  for (const image of document.querySelectorAll("img")) {
    const path = mediaPath(image.getAttribute("src") || "");
    if (path) image.setAttribute("src", resolveImage(path));
    image.removeAttribute("srcset");
    image.loading = "lazy";
  }
  return { html: document.body.innerHTML, figures };
}

export default function Preview({
  body,
  language,
  resolveImage,
  onFigure
}: {
  body: string;
  language: string;
  resolveImage: (path: string) => string;
  onFigure: (range: FigureRange) => void;
}) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    const root =
      host.current!.shadowRoot || host.current!.attachShadow({ mode: "open" });
    root.replaceChildren();
    setError("");
    previewHtml(
      body,
      resolveImage,
      t(
        "Embedded content — available on the published blog",
        "埋め込みコンテンツ — 公開ブログで表示されます"
      ),
      language
    )
      .then(({ html, figures }) => {
        if (cancelled) return;
        const style = document.createElement("style");
        style.textContent = `${articleStyles}\n${highlightStyles}\n${previewStyles}`;
        const article = document.createElement("article");
        article.className = "post-item";
        article.innerHTML = html;
        article.querySelectorAll("figure").forEach((figure, i) => {
          const range = figures[i];
          if (!range) return;
          const button = document.createElement("button");
          button.type = "button";
          button.className = "figure-edit";
          button.textContent = parseFigure(range.source)
            ? t("Edit image layout", "画像レイアウトを編集")
            : t("Edit figure in source", "ソースで図を編集");
          button.addEventListener("click", () => onFigure(range));
          const actions = document.createElement("div");
          actions.className = "figure-actions";
          actions.append(button);
          figure.append(actions);
        });
        article.addEventListener("click", event => {
          const link = (event.target as Element).closest("a");
          if (!link) return;
          event.preventDefault();
          const href = link.getAttribute("href");
          if (
            !href ||
            !link.matches("[data-footnote-ref], [data-footnote-backref]")
          )
            return;
          const target = root.getElementById(href.slice(1));
          if (!target) return;
          if (target.tagName === "LI") target.tabIndex = -1;
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: "center" });
        });
        root.append(style, article);
      })
      .catch(error => setError(error.message));
    return () => {
      cancelled = true;
    };
  }, [body, language, resolveImage, onFigure, t]);
  return (
    <section className="preview">
      <p className="hint">
        {t(
          "Article preview · only footnote links are active; embeds load only on the published blog.",
          "記事プレビュー · 脚注リンクのみ有効です。埋め込みコンテンツは公開ブログで表示されます。"
        )}
      </p>
      {error && <p role="alert">{error}</p>}
      <div ref={host} />
    </section>
  );
}
