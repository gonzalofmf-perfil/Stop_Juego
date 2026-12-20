export const LETTERS = [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'];
export const DEFAULT_CATEGORIES = ['Nombre', 'Animal', 'País o ciudad', 'Comida', 'Cosa'];
export const SPIN_MS = 3800;

export function normalizeWord(word) {
  return word.trim().toLocaleLowerCase('es')
    .replace(/ñ/g, '\u0001').normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\u0001/g, 'ñ').replace(/\s+/gu, ' ');
}

export function startsWithLetter(word, letter) {
  return normalizeWord(word).startsWith(normalizeWord(letter));
}

function isPluralOf(plural, singular) {
  if (singular.length < 2) return false;
  const last = singular.at(-1);
  if (last === 'z') return plural === singular.slice(0, -1) + 'ces';
  return ('aeiou'.includes(last) && plural === singular + 's') ||
    (!'aeo'.includes(last) && plural === singular + 'es');
}

export function scoreCategory(rows) {
  const words = rows.map(row => row.valid ? normalizeWord(row.word) : '');
  return rows.map((row, index) => {
    const word = words[index];
    const duplicate = word && words.some((other, otherIndex) =>
      otherIndex !== index && other &&
      (word === other || isPluralOf(word, other) || isPluralOf(other, word))
    );
    return { ...row, points: word ? (duplicate ? 5 : 10) : 0 };
  });
}
