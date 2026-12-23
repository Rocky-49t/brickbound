import { expect, test } from 'vitest'
import { MISSING, saysMissing } from '../../src/backend/missing'

test('a database that lacks a function is recognised in every wording', () => {
  // As the live service answers, as Postgres itself does, and as the site passes it on.
  expect(saysMissing('Could not find the function public.bb_enter(p_game, p_peer) in the schema cache')).toBe(true)
  expect(saysMissing('function public.bb_enter(p_game => unknown, p_peer => unknown) does not exist')).toBe(true)
  expect(saysMissing(MISSING)).toBe(true)
  for (const m of ['That game no longer exists', 'This game is private', 'You are banned from this game']) expect(saysMissing(m)).toBe(false)
})
