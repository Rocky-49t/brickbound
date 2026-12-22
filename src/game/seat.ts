/**
 * The two-player test shows the same game twice, each in its own frame. Seat 1 is the admin's own
 * player. Seat 2 is a pretend one that only ever joins: it never runs the room, saves or earns.
 */
const q = new URLSearchParams(location.search)
export const seat = +(q.get('seat') ?? 0)
/** The role the pretend player has. Empty for everyone else. */
export const guest = seat === 2 ? q.get('as') || 'builder' : ''
/** Tells the page around the frames that this player left. */
export const seatLeft = () => parent.postMessage({ bb: 'left', seat }, location.origin)
