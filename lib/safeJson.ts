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
    const cleanSnippet = trimmed.replace(/\s+/g, " ").slice(0, 140);
    throw new Error(
      res.ok
        ? `Invalid response from server (${res.status})`
        : `Server unavailable (${res.status}): ${cleanSnippet}`,
    );
  }
}
