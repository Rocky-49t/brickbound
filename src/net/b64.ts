export const b64 = (d: Uint8Array) => { let s = ''; for (let i = 0; i < d.length; i += 32768) s += String.fromCharCode(...d.subarray(i, i + 32768)); return btoa(s) }
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
