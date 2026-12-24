import type { Session } from '../net/session'
import type { Works } from './works'

/** Machines that do something: they make things, pump, drill and wind. */
export class Shop {
  constructor(private s: Session, private works: Works) {}
  load() {}
  value(_k: number, _key: string, _v: number) {}
  moved(_to: Map<number, number>) {}
  step(_dt: number) { void this.s; void this.works }
}
