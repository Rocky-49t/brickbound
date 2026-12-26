import type { Avatar } from '../content/avatar'
import type { WorldDef } from '../engine/world'
export type Role = 'owner' | 'coowner' | 'builder' | 'visitor'
export interface Me { id: string; username: string; bio: string; avatar: Avatar | null; outfits: { name: string; avatar: Avatar }[]; settings: Record<string, any>; privacy: { dm: string; invite: string; join: string }; coins: number; admin: boolean; owned: string[] }
export interface Card { id: string; name: string; owner: string; tags: string[]; visibility: string; build: string; featured: boolean; thumb_rev: number; plays: number; online: number; created: string; updated: string; stars: number | null; reviews: number; likes: number; favorites: number; liked: boolean; favorited: boolean; role: Role; friends: string[]; remix: { id: string; name: string; owner: string } | null }
/** World settings. Anything left out has a sensible default. */
export interface Rules {
  world?: WorldDef
  mode?: 'creative' | 'survival'; diff?: 0 | 1 | 2 | 3; hunger?: boolean; keepInv?: boolean; graves?: boolean; pvp?: boolean; combat?: 'modern' | 'classic'; horde?: 0 | 1 | 2
  mobs?: boolean; grief?: boolean; fire?: boolean; falls?: boolean; flow?: boolean; physics?: boolean; growth?: number; decay?: boolean; block?: boolean
  map?: boolean; mapPlayers?: boolean
  time?: number | null; daySpeed?: number; weather?: 'clear' | 'rain' | 'snow' | null; spawn?: [number, number, number, number]
  gravity?: number; speed?: number; jump?: number; fly?: boolean; hotbar?: string[]; locked?: boolean
  /** Vehicles may be launched and driven; crashes break them; engines and guns run without fuel and ammunition. */
  vehicles?: boolean; crashdamage?: boolean; freefuel?: boolean
  /** What weapons and turrets may hurt, and how many Area Keepers may be at work. */
  weapons?: 'on' | 'creatures' | 'off'; turrets?: 'on' | 'creatures' | 'off'; /** Nuclear bombs: everything, only the show, or never. Missing means never, as in worlds from before there were any. */ nukes?: 'on' | 'effects' | 'off'; areakeepers?: number
  waypoints?: { name: string; pos: [number, number, number] }[]
}
export interface Game extends Card { description: string; rules: Rules; remixable: boolean; breakdown: number[]; myreview: { stars: number; body: string } | null; played: boolean; remixes: number; players: string[]; members: { username: string; role: string }[] }
export interface Person { username: string; avatar: Avatar | null; online: boolean; last_seen: string; playing: { id: string; name: string } | null; unread?: number; last?: string; at?: string }
export interface Review { username: string; avatar: Avatar | null; stars: number; body: string; created: string; edited: string | null; creator?: boolean }
export interface Msg { id: number; from: string; avatar: Avatar | null; admin: boolean; body: string; at: string; game: { id: string; name: string } | null }
export interface Prefab { id: string; name: string; owner: string; mine: boolean; visibility: string; size: [number, number, number]; thumb: string }

export interface Channel { send(m: unknown): void; close(): void }
export interface Backend {
  /** Restores a saved session; true if someone is signed in. */
  restore(): Promise<boolean>
  signUp(name: string, password: string): Promise<void>
  signIn(name: string, password: string): Promise<void>
  signOut(): Promise<void>
  setPassword(password: string): Promise<void>
  rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<T>
  /** Fire and forget while the page is closing. Bodies must stay under 60 KB. */
  beacon(fn: string, args: Record<string, unknown>): void
  /** Ephemeral pub/sub used for signalling and "something changed" pings. */
  channel(name: string, on: (m: any) => void): Promise<Channel>
}
