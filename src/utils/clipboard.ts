/**
 * Copies text to clipboard across both Secure Contexts (HTTPS / localhost)
 * and plain HTTP origins (e.g. direct IP:port access) via textarea fallback.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    const prevSelection = document.getSelection();
    const prevRange =
      prevSelection && prevSelection.rangeCount > 0 ? prevSelection.getRangeAt(0) : null;

    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);

    if (prevSelection && prevRange) {
      prevSelection.removeAllRanges();
      prevSelection.addRange(prevRange);
    }
    return ok;
  } catch {
    return false;
  }
}
