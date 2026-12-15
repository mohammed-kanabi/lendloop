/** First name for display. Falls back to "Neighbor" for blank names. */
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0];
  return first && first.length > 0 ? first : "Neighbor";
}
