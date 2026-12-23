/** Shown when the database lacks a function this site calls: its setup script is older than the site, or was never run. */
export const MISSING = 'The database needs an update. Run the newest supabase/setup.sql in the Supabase SQL editor.'
/** Does this message, in the words of Supabase or of plain Postgres, say that a function is missing? */
export const saysMissing = (m: string) => m === MISSING || /schema cache|could not find the function|function \S+\(.*\) does not exist/i.test(m)
