/** "AFI Silver" → "AFI", "Suns Cinema" → "Suns", "Alamo Crystal City" → "AlCC": short enough for a calendar cell. */
export function abbrev(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  if (words.length === 1) return words[0].slice(0, 5)
  if (words[0].length <= 4 && words[0] === words[0].toUpperCase()) return words[0]       // AFI, NGA
  if (words.length === 2) return words[0].slice(0, 5)                                     // Suns, Alamo, Avalon
  return words.map(w => w[0].toUpperCase()).join('')                                      // "Alamo Crystal City" → ACC
}
