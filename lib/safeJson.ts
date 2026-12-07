export async function safeReadJson<T = Record<string, unknown>>(
  res: Response,
): Promise<T> {
  const rawText = await res.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!res.ok) {
      throw new Error(`Server error (${res.status}). Please try again.`);
    }
    return {} as T;
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const isHtml =
      trimmed.startsWith("<") ||
      trimmed.includes("<!DOCTYPE") ||
      trimmed.includes("<html") ||
      trimmed.includes("<head");

    if (isHtml) {
      throw new Error(
        `Backend service initializing or unavailable (${res.status}). Please refresh or check connection.`,
      );
    }

    const cleanSnippet = trimmed.replace(/\s+/g, " ").slice(0, 120);
    throw new Error(
      res.ok
        ? `Invalid response from server (${res.status})`
        : `Server error (${res.status}): ${cleanSnippet}`,
    );
  }
}
