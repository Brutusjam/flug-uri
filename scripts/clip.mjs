import { existsSync } from 'node:fs';

/** Liegt diese Aufnahme in public/ton? */
export default (name) => existsSync(new URL(`../public/ton/${name}.mp3`, import.meta.url));
