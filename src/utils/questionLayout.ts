/**
 * Pure layout helpers for rendering exam questions cleanly.
 */

/**
 * Determines whether a 4-option multiple-choice question should render in a
 * balanced 2x2 grid instead of a single stacked column.
 *
 * Returns true when all 4 options are compact (no embedded images, multi-line
 * LaTeX environments, or long prose sentences).
 */
export function shouldUseTwoColumnMcq(options: readonly string[] | undefined | null): boolean {
  if (!Array.isArray(options) || options.length !== 4) return false;
  return options.every((raw) => {
    const text = String(raw ?? '').trim();
    if (!text) return false;
    if (text.includes('[[img:')) return false;
    if (text.includes('\\begin{') || text.includes('\n')) return false;
    // Strip common LaTeX control words/braces to approximate rendered visual width
    const approx = text
      .replace(/\\(frac|sqrt|left|right|cdot|times|pm|mp|le|ge|ne|infty|pi|alpha|beta|gamma|theta|sin|cos|tan|cot|log|ln|lim|sum|int|vec|overline|text|mathrm|mathbb)\b/g, 'xx')
      .replace(/[${}\\]/g, '')
      .trim();
    return approx.length <= 34 && text.length <= 72;
  });
}
