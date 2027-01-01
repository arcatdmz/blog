import { forwardRef, useImperativeHandle, useRef } from "react";
import { planFootnote } from "./footnotes";
import { useI18n } from "./i18n";

export interface WritingHandle {
  footnote(): void;
  selection(): { start: number; end: number; text: string };
  replace(start: number, end: number, text: string): void;
  focus(start?: number, end?: number): void;
  undo(): void;
}

// setSelectionRange alone does not scroll to a distant definition. Measure
// wrapped lines in a temporary copy without changing the native undo history.
function revealCaret(element: HTMLTextAreaElement, offset: number) {
  if (offset === element.value.length) {
    element.scrollTop = element.scrollHeight;
    return;
  }
  const measure = element.cloneNode(false) as HTMLTextAreaElement;
  measure.style.cssText =
    "position:absolute;visibility:hidden;height:0;min-height:0";
  measure.style.width = element.offsetWidth + "px";
  measure.value = element.value.slice(0, offset);
  element.after(measure);
  element.scrollTop = measure.scrollHeight - element.clientHeight / 2;
  measure.remove();
}

/** The DOM owns the text and native editing history. React never echoes input. */
const WritingArea = forwardRef<
  WritingHandle,
  {
    initial: string;
    disabled: boolean;
    onInput: (value: string) => void;
    onComposition: (active: boolean) => void;
  }
>(function WritingArea(
  { initial, disabled, onInput, onComposition },
  forwardedRef
) {
  const { t } = useI18n();
  const ref = useRef<HTMLTextAreaElement>(null);
  // Native undo selects the whole replaced suffix. Restore the user's
  // original selection instead, so the next keystroke cannot erase that suffix.
  const footnoteUndo = useRef<
    { before: string; at: number; start: number; end: number }[]
  >([]);
  const restoreSelection = (element: HTMLTextAreaElement) => {
    const item = footnoteUndo.current.find(
      item =>
        item.at === element.selectionStart && item.before === element.value
    );
    if (!item) return;
    element.setSelectionRange(item.start, item.end);
    revealCaret(element, item.end);
  };
  const fallbackUndo = useRef<
    { before: string; after: string; start: number }[]
  >([]);
  const undoFallback = () => {
    const textarea = ref.current!;
    const item = fallbackUndo.current.at(-1);
    if (!item || item.after !== textarea.value) return false;
    textarea.value = item.before;
    textarea.setSelectionRange(item.start, item.start);
    restoreSelection(textarea);
    fallbackUndo.current.pop();
    onInput(textarea.value);
    return true;
  };
  useImperativeHandle(forwardedRef, () => ({
    footnote() {
      const element = ref.current!;
      const { start, end } = this.selection();
      const before = element.value;
      const { replacement, caret } = planFootnote(before, start, end);
      if (replacement) {
        footnoteUndo.current.unshift({
          before,
          at: replacement.start,
          start,
          end
        });
        footnoteUndo.current.length = Math.min(footnoteUndo.current.length, 20);
        this.replace(replacement.start, replacement.end, replacement.text);
      }
      this.focus(caret, caret);
      revealCaret(element, caret);
    },
    selection() {
      const element = ref.current!;
      return {
        start: element.selectionStart,
        end: element.selectionEnd,
        text: element.value.slice(element.selectionStart, element.selectionEnd)
      };
    },
    replace(start, end, text) {
      const element = ref.current!;
      const before = element.value;
      element.focus({ preventScroll: true });
      element.setSelectionRange(start, end);
      // insertText is retained here specifically for Safari's native undo stack.
      // setRangeText alone does not consistently create an undo transaction.
      let inserted = false;
      try {
        inserted = document.execCommand("insertText", false, text);
      } catch {
        /* fallback below */
      }
      if (!inserted) {
        element.setRangeText(text, start, end, "end");
        fallbackUndo.current.push({ before, after: element.value, start });
      }
      onInput(element.value);
    },
    focus(start, end) {
      const element = ref.current!;
      element.focus();
      if (start !== undefined) element.setSelectionRange(start, end ?? start);
    },
    undo() {
      ref.current!.focus();
      if (!undoFallback()) document.execCommand("undo");
    }
  }));
  return (
    <textarea
      ref={ref}
      className="writing-area"
      aria-label={t("Markdown body", "Markdown 本文")}
      defaultValue={initial}
      disabled={disabled}
      autoCapitalize="sentences"
      spellCheck
      onInput={event => {
        if (
          (event.nativeEvent as InputEvent).inputType === "historyUndo" &&
          event.currentTarget.selectionEnd === event.currentTarget.value.length
        )
          restoreSelection(event.currentTarget);
        onInput(event.currentTarget.value);
      }}
      onCompositionStart={() => onComposition(true)}
      onCompositionEnd={() => onComposition(false)}
      onKeyDown={event => {
        if (
          (event.metaKey || event.ctrlKey) &&
          event.key.toLowerCase() === "z" &&
          !event.shiftKey &&
          undoFallback()
        )
          event.preventDefault();
      }}
    />
  );
});
export default WritingArea;
