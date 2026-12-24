/** What a figure can be told to do. The first eight are the outer ring of the wheel. */
export const EMOTES_LIST = ['wave', 'dance', 'cheer', 'point', 'sit', 'bow', 'clap', 'spin', 'salute', 'shrug', 'laugh', 'flex', 'flip', 'lie'] as const
/** These last until the player moves, and lower the eyes: how far, for a body 1.8 high. */
export const RESTING: Partial<Record<string, number>> = { sit: 0.5, lie: 1.3 }
