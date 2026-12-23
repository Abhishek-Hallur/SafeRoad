import { Student } from '../models/Student.js';

function prepare(query, { select, populate = [] } = {}) {
  if (select) query = query.select(select);
  for (const relation of populate) query = query.populate(relation.path, relation.select || '');
  return query.lean();
}

export async function listActiveStudentsForAccount(accountId, options = {}) {
  // Keep each Firestore query to a single equality/array-contains filter.
  // Combining the two account links with isActive needs a composite index.
  const [byPrimaryLink, byAdditionalLink] = await Promise.all([
    prepare(Student.find({ parentId: accountId }), options),
    prepare(Student.find({ linkedAccountIds: accountId }), options)
  ]);
  const unique = new Map();
  for (const student of [...byPrimaryLink, ...byAdditionalLink]) {
    if (student.isActive !== false) unique.set(String(student._id), student);
  }
  return [...unique.values()];
}

export async function listActiveStudentsForRoute(routeId, options = {}) {
  return (await prepare(Student.find({ routeId }), options))
    .filter((student) => student.isActive !== false);
}
