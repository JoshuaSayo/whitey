/** Clipboard access can be unavailable in a mobile webview. The caller
 * keeps the outline selected for a manual Copy in that case. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
