import { expect, test, type Page } from "@playwright/test";

async function openPost(page: Page, language: string, body: string) {
  const path = "src/" + language + "/2024-01-01-notes.md";
  const sha = "b".repeat(40);
  const content = "---\ntitle: Notes\ndate: '2024-01-01'\n---\n" + body;
  await page.route("**/api/**", route =>
    route.fulfill({
      json:
        new URL(route.request().url()).pathname === "/api/index"
          ? { head: sha, posts: [{ path, sha }], media: [] }
          : { path, sha, content }
    })
  );
  await page.goto("/?post=" + encodeURIComponent(path));
  const editor = page.getByRole("textbox", { name: "Markdown body" });
  await expect(editor).toHaveValue(body);
  return editor;
}

test("Footnote keeps selected text and inserts a pair in one undo in Zen mode", async ({
  page
}) => {
  const original = "Text here\n\n[^1]: Existing";
  const editor = await openPost(page, "default", original);
  await page.getByRole("button", { name: "Zen mode", exact: true }).click();
  await editor.focus();
  await editor.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(0, 4));
  const add = page.getByRole("button", { name: "Footnote" });
  await editor.dispatchEvent("compositionstart");
  await add.click();
  await expect(editor).toHaveValue(original);
  await editor.dispatchEvent("compositionend");
  await add.click();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue("Text[^2] here\n\n[^1]: Existing\n\n[^2]: ");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor).toHaveValue(original);
  await expect(editor).toHaveJSProperty("selectionStart", 0);
  await expect(editor).toHaveJSProperty("selectionEnd", 4);
  await editor.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(4, 4));
  await add.click();
  await page.keyboard.press("Control+z");
  await expect(editor).toHaveValue(original);
  await expect(editor).toHaveJSProperty("selectionStart", 4);
  await expect(editor).toHaveJSProperty("selectionEnd", 4);
  await page.getByRole("tab", { name: "Preview" }).click();
  await add.click();
  await page.keyboard.insertText("New note");
  await expect(editor).toHaveValue(
    "Text[^2] here\n\n[^1]: Existing\n\n[^2]: New note"
  );
  await page.getByRole("tab", { name: "Preview" }).click();
  await expect(page.locator(".footnotes h2")).toHaveText("Footnotes");
  await expect(page.locator(".footnotes li")).toContainText("New note");
});

test("preview jumps only between generated notes and their own references", async ({
  page
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  const body =
    "## Heading\n\nA[^出典] B[^出典] [external](https://example.com)\n\n" +
    '<a id="bad" data-footnote-ref href="#user-content-fn-1" onclick="alert(1)">fake</a>\n\n' +
    "Long text.\n\n".repeat(90) +
    "[^出典]: 本文の補足";
  await openPost(page, "ja", body);
  await page.getByRole("button", { name: "日本語", exact: true }).click();
  const textarea = page.locator("textarea.writing-area");
  await textarea.focus();
  await textarea.evaluate((e: HTMLTextAreaElement) =>
    e.setSelectionRange(15, 15)
  );
  await page.getByRole("button", { name: "脚注", exact: true }).click();
  await expect(textarea).toHaveValue(body);
  await expect(textarea).toHaveJSProperty("selectionStart", body.length);
  await expect
    .poll(() =>
      textarea.evaluate(
        (e: HTMLTextAreaElement) =>
          e.scrollHeight - e.scrollTop - e.clientHeight
      )
    )
    .toBeLessThan(12);
  await page.getByRole("tab", { name: "プレビュー" }).click();
  const article = page.locator(".preview article");
  await expect(article.locator(".footnotes h2")).toHaveText("脚注");
  await expect(
    article.locator("#bad, [onclick], [data-preview-target]")
  ).toHaveCount(0);
  await expect(article.locator("a[href]")).toHaveCount(4);
  await expect(article.getByText("fake")).not.toHaveAttribute("href");
  await expect(article.getByText("external")).not.toHaveAttribute("href");
  const url = page.url();
  const ref = article.locator("a[data-footnote-ref][href]").nth(1);
  const note = article.locator(".footnotes li");
  await ref.click();
  await expect(note).toBeFocused();
  await expect(note).toBeInViewport();
  await article.getByRole("link", { name: "脚注 1-2 の参照元に戻る" }).click();
  await expect(ref).toBeFocused();
  await expect(ref).toBeInViewport();
  await expect(page).toHaveURL(url);
});
