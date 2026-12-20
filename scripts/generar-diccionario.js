import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { LETTERS, normalizeWord } from '../public/rules.js';

const source = new URL('../data/palabras.json', import.meta.url);
const target = new URL('../data/palabras.sqlite', import.meta.url);
const dictionary = JSON.parse(readFileSync(source, 'utf8'));
const collator = new Intl.Collator('es', { sensitivity: 'base' });
const rows = [];

for (const [category, words] of Object.entries(dictionary)) {
  for (const [index, word] of words.entries()) {
    const initial = normalizeWord(word).slice(0, 1).toUpperCase();
    if (!LETTERS.includes(initial) || word.trim() !== word) {
      throw new Error(`Entrada no válida en ${category}: ${word}`);
    }
    if (index && collator.compare(words[index - 1], word) >= 0) {
      throw new Error(`Orden incorrecto o duplicado en ${category}: ${word}`);
    }
    rows.push([category, index + 1, initial, word]);
  }
}

const database = new DatabaseSync(fileURLToPath(target));
try {
  database.exec('BEGIN');
  database.exec(`
    CREATE TABLE IF NOT EXISTS palabras (
      categoria TEXT NOT NULL,
      orden INTEGER NOT NULL,
      inicial TEXT NOT NULL,
      palabra TEXT NOT NULL,
      PRIMARY KEY (categoria, orden),
      UNIQUE (categoria, palabra)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS palabras_por_inicial ON palabras (categoria, inicial, orden);
    DELETE FROM palabras;
  `);
  const insert = database.prepare('INSERT INTO palabras (categoria, orden, inicial, palabra) VALUES (?, ?, ?, ?)');
  for (const row of rows) insert.run(...row);
  database.exec('COMMIT');
} finally {
  database.close();
}

console.log(`${rows.length} palabras guardadas en ${Object.keys(dictionary).length} categorías.`);
