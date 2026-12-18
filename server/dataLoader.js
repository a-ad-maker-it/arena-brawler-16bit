import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sharedDir = path.resolve(__dirname, '../shared');

function readJson(filename) {
  return JSON.parse(fs.readFileSync(path.join(sharedDir, filename), 'utf8'));
}

export const CHARACTERS = readJson('characters.json');
export const ITEMS = readJson('items.json');
export const ARENAS = readJson('arenas.json');

export function getCharacterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

export function getArenaById(id) {
  return ARENAS.find((a) => a.id === id) || ARENAS[0];
}

export function getItemById(id) {
  return ITEMS.find((i) => i.id === id) || ITEMS[0];
}
