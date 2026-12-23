/** What changed in each version, newest first. Shown on the Changelog page. */
export interface Release { name: string; date: string; intro: string; parts: [string, string[]][] }
export const VERSION = 'Alpha v0.1.1'
export const CHANGELOG: Release[] = [
  { name: 'Brickbound Alpha v0.1.1', date: '', intro: '', parts: [] },
]
