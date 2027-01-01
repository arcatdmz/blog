// Article language is independent of the editor's interface language.
export function footnoteOptions(language: string) {
  return {
    footnoteLabel: language === "ja" ? "脚注" : "Footnotes",
    footnoteLabelProperties: { className: ["footnote-title"] },
    footnoteBackLabel: (index: number, occurrence: number) => {
      const number =
        String(index + 1) + (occurrence > 1 ? "-" + occurrence : "");
      return language === "ja"
        ? "脚注 " + number + " の参照元に戻る"
        : "Back to reference " + number;
    }
  };
}
