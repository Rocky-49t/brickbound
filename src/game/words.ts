const WORDS = /\b(fuck\w*|shit\w*|bitch\w*|cunt\w*|dick(head)?s?|ass(hole)?s?|bastard\w*|damn|crap|piss\w*|slut\w*|whore\w*)\b/gi
/** Swaps swear words for the same number of # signs. */
export const censor = (t: string) => t.replace(WORDS, (w) => '#'.repeat(w.length))
