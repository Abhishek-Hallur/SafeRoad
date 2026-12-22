const MAX_PREFIX_LENGTH = 48;

function normalize(value) {
  return String(value || '').normalize('NFKC').trim().toLocaleLowerCase('en-IN');
}

function addPrefixes(target, value) {
  const characters = Array.from(value);
  for (let size = 1; size <= Math.min(characters.length, MAX_PREFIX_LENGTH); size += 1) {
    target.add(characters.slice(0, size).join(''));
  }
}

export function createStudentSearchPrefixes({ fullName, studentCode, grade } = {}) {
  const prefixes = new Set();

  for (const value of [fullName, studentCode, grade]) {
    const normalized = normalize(value);
    if (!normalized) continue;

    addPrefixes(prefixes, normalized);
    for (const word of normalized.match(/[\p{L}\p{N}]+/gu) || []) {
      addPrefixes(prefixes, word);
    }

    const compact = normalized.replace(/[^\p{L}\p{N}]/gu, '');
    if (compact !== normalized) addPrefixes(prefixes, compact);
  }

  return [...prefixes];
}

export function studentSearchTerms(value) {
  const normalized = normalize(value);
  if (!normalized) return [];
  const compact = normalized.replace(/[^\p{L}\p{N}]/gu, '');
  const words = normalized.match(/[\p{L}\p{N}]+/gu) || [];
  return [...new Set([normalized, compact, ...words].filter(Boolean))].slice(0, 30);
}
