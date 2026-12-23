import { createHash } from 'node:crypto';
import { Filter } from 'firebase-admin/firestore';
import { getFirebaseFirestore } from './firebase-admin.js';

const ARRAY_FIELDS = new Set(['linkedAccountIds', 'searchPrefixes']);

function plain(value) {
  if (value == null) return value;
  if (value._bsontype === 'ObjectId') return value.toString();
  if (Array.isArray(value)) return value.map(plain);
  if (value instanceof Date) return value;
  if (typeof value === 'object' && typeof value.toDate === 'function') return value.toDate();
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, plain(item)]));
  }
  return value;
}

function pathValues(value, path) {
  const [head, ...tail] = path.split('.');
  if (Array.isArray(value)) return value.flatMap((item) => pathValues(item, path));
  if (value == null || !Object.hasOwn(value, head)) return [undefined];
  const current = value[head];
  return tail.length ? pathValues(current, tail.join('.')) : Array.isArray(current) ? current : [current];
}

function same(a, b) {
  if (a?._bsontype === 'ObjectId') a = a.toString();
  if (b?._bsontype === 'ObjectId') b = b.toString();
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b || (a != null && b != null && String(a) === String(b));
}

function valueMatches(values, expected, arrayField = false) {
  if (expected instanceof RegExp) return values.some((value) => typeof value === 'string' && expected.test(value));
  if (expected && typeof expected === 'object' && !(expected instanceof Date) && expected._bsontype !== 'ObjectId') {
    return Object.entries(expected).every(([operator, operand]) => {
      switch (operator) {
        case '$in': return values.some((value) => (Array.isArray(value) ? value : [value]).some((item) => operand.some((candidate) => same(item, candidate))));
        case '$nin': return values.every((value) => !operand.some((candidate) => same(value, candidate)));
        case '$ne': return values.every((value) => !same(value, operand));
        case '$exists': return operand ? values.some((value) => value !== undefined) : values.every((value) => value === undefined);
        case '$gt': return values.some((value) => value > operand);
        case '$gte': return values.some((value) => value >= operand);
        case '$lt': return values.some((value) => value < operand);
        case '$lte': return values.some((value) => value <= operand);
        case '$regex': {
          const regex = new RegExp(operand, expected.$options || '');
          return values.some((value) => typeof value === 'string' && regex.test(value));
        }
        case '$options': return true;
        default: return false;
      }
    });
  }
  return values.some((value) => {
    if (Array.isArray(value)) return value.some((item) => same(item, expected));
    return same(value, expected) || (arrayField && Array.isArray(expected) && same(value, expected));
  });
}

function matches(document, filter = {}) {
  return Object.entries(filter).every(([field, expected]) => {
    if (field === '$or') return expected.some((part) => matches(document, part));
    if (field === '$and') return expected.every((part) => matches(document, part));
    return valueMatches(pathValues(document, field), expected, ARRAY_FIELDS.has(field));
  });
}

function hasImpossibleFilter(filter = {}) {
  if (!filter || typeof filter !== 'object') return false;
  if (Array.isArray(filter.$and) && filter.$and.some(hasImpossibleFilter)) return true;
  if (Array.isArray(filter.$or) && filter.$or.length > 0 && filter.$or.every(hasImpossibleFilter)) return true;
  return Object.entries(filter).some(([field, expected]) => {
    if (field === '$or' || field === '$and') return false;
    return (
      expected &&
      typeof expected === 'object' &&
      !(expected instanceof Date) &&
      expected._bsontype !== 'ObjectId' &&
      Array.isArray(expected.$in) &&
      expected.$in.length === 0
    );
  });
}

function firestoreFilter(filter) {
  const parts = [];
  for (const [field, expected] of Object.entries(filter)) {
    if (field === '$or' || field === '$and') {
      if (!Array.isArray(expected) || !expected.length) return null;
      const nested = expected.map(firestoreFilter);
      if (nested.some((part) => !part)) return null;
      parts.push(field === '$or' ? Filter.or(...nested) : Filter.and(...nested));
      continue;
    }
    if (expected instanceof RegExp || field.includes('studentCheckins.')) return null;
    if (expected && typeof expected === 'object' && !(expected instanceof Date) && expected._bsontype !== 'ObjectId') {
      const operators = Object.entries(expected);
      const operatorParts = [];
      for (const [operator, value] of operators) {
        if (operator === '$exists') {
          if (!value) return null;
          operatorParts.push(Filter.where(field, '!=', null));
        } else {
          const opMap = {
            $in: ARRAY_FIELDS.has(field) ? 'array-contains-any' : 'in',
            $nin: 'not-in',
            $ne: '!=',
            $gt: '>',
            $gte: '>=',
            $lt: '<',
            $lte: '<='
          };
          if (!opMap[operator]) {
            if (operator === '$options') continue;
            if (operator === '$regex') return null;
            return null;
          }
          if (operator === '$in' && (!Array.isArray(value) || value.length === 0 || value.length > 30)) return null;
          if (operator === '$nin' && (!Array.isArray(value) || value.length === 0 || value.length > 10)) return null;
          const queryValue = Array.isArray(value) ? value.map(plain) : plain(value);
          operatorParts.push(Filter.where(field, opMap[operator], queryValue));
        }
      }
      if (!operatorParts.length) continue;
      parts.push(operatorParts.length === 1 ? operatorParts[0] : Filter.and(...operatorParts));
      continue;
    }
    if (Array.isArray(expected)) return null;
    parts.push(Filter.where(field, ARRAY_FIELDS.has(field) ? 'array-contains' : '==', plain(expected)));
  }
  if (!parts.length) return null;
  return parts.length === 1 ? parts[0] : Filter.and(...parts);
}

function updateObject(document, update) {
  const next = structuredClone(document);
  const setPath = (path, value) => {
    const keys = path.split('.');
    let target = next;
    while (keys.length > 1) {
      const key = keys.shift();
      target[key] ??= {};
      target = target[key];
    }
    target[keys[0]] = plain(value);
  };
  const removePath = (path) => {
    const keys = path.split('.');
    let target = next;
    while (keys.length > 1) {
      target = target?.[keys.shift()];
      if (!target) return;
    }
    delete target[keys[0]];
  };

  if (!Object.keys(update || {}).some((key) => key.startsWith('$'))) {
    for (const [key, value] of Object.entries(update || {})) setPath(key, value);
    return next;
  }
  for (const [operator, values] of Object.entries(update || {})) {
    if (operator === '$set') Object.entries(values).forEach(([key, value]) => setPath(key, value));
    else if (operator === '$unset') Object.keys(values).forEach(removePath);
    else if (operator === '$addToSet') {
      for (const [key, value] of Object.entries(values)) {
        const items = getPath(next, key) || [];
        const additions = value?.$each || [value];
        for (const item of additions) if (!items.some((existing) => same(existing, item))) items.push(plain(item));
        setPath(key, items);
      }
    } else if (operator === '$pull') {
      for (const [key, value] of Object.entries(values)) {
        const items = getPath(next, key) || [];
        setPath(key, items.filter((item) => value && typeof value === 'object' ? !matches(item, value) : !same(item, value)));
      }
    } else if (operator === '$inc') {
      for (const [key, amount] of Object.entries(values)) setPath(key, Number(getPath(next, key) || 0) + Number(amount));
    } else {
      throw new Error(`Firestore data store does not support update operator ${operator}`);
    }
  }
  return next;
}

function getPath(value, path) {
  return path.split('.').reduce((current, key) => current?.[key], value);
}

export function uniqueReservationId(collectionName, field, value) {
  const canonicalValue = field === 'email' ? String(value).toLowerCase() : String(value);
  return createHash('sha256').update(`${collectionName}:${field}:${canonicalValue}`).digest('hex');
}

function duplicateError(field, value) {
  const error = new Error(`${field} already exists`);
  error.code = 11000;
  error.keyPattern = { [field]: 1 };
  error.keyValue = { [field]: value };
  return error;
}

function project(document, selector, hiddenFields = []) {
  const included = new Set();
  const excluded = new Set(hiddenFields);
  for (const token of String(selector || '').split(/\s+/).filter(Boolean)) {
    if (token.startsWith('+')) excluded.delete(token.slice(1));
    else if (token.startsWith('-')) excluded.add(token.slice(1));
    else included.add(token);
  }
  let result = document;
  if (included.size) {
    result = { _id: document._id };
    for (const field of included) {
      const value = getPath(document, field);
      if (value !== undefined) result[field] = value;
    }
  }
  result = { ...result };
  for (const field of excluded) delete result[field];
  return result;
}

function compareDocuments(a, b, order) {
  for (const [field, direction] of Object.entries(order)) {
    const left = getPath(a, field);
    const right = getPath(b, field);
    if (left === right) continue;
    if (left == null) return direction === -1 ? 1 : -1;
    if (right == null) return direction === -1 ? -1 : 1;
    return (left > right ? 1 : -1) * direction;
  }
  return 0;
}

class FirestoreQuery {
  constructor(model, filter, single = false) {
    this.model = model;
    this.filter = filter || {};
    this.single = single;
    this.selector = '';
    this.populates = [];
    this.order = {};
    this.offset = 0;
    this.max = 0;
    this.asLean = false;
  }

  select(selector) { this.selector = selector || ''; return this; }
  populate(field, select = '') { this.populates.push({ field, select }); return this; }
  sort(order) { this.order = order || {}; return this; }
  skip(count) { this.offset = Math.max(0, Number(count) || 0); return this; }
  limit(count) { this.max = Math.max(0, Number(count) || 0); return this; }
  lean() { this.asLean = true; return this; }

  async exec() {
    if (hasImpossibleFilter(this.filter)) {
      return this.single ? null : [];
    }
    const collection = this.model.collection();
    // Primary keys are also Firestore document IDs. This includes the account
    // check on every authenticated request. Never bypass additional filters.
    const id = this.filter._id;
    if (this.single && !this.offset && Object.keys(this.filter).length === 1 &&
        typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)) {
      const doc = await collection.doc(id).get();
      if (!doc.exists) return null;
      return this.formatResults([{ _id: doc.id, ...plain(doc.data()) }]);
    }
    const constraint = firestoreFilter(this.filter);
    const canApplyFilterOnServer = constraint != null || Object.keys(this.filter).length === 0;
    const orderEntries = Object.entries(this.order);
    let query = constraint ? collection.where(constraint) : collection;
    // Combining where() with orderBy() can require Firestore composite indexes.
    // Keep the Firestore filter and sort its matches before taking the requested page.
    const nativeOrder = canApplyFilterOnServer &&
      (constraint == null || orderEntries.length === 0) &&
      orderEntries.every(([field]) => !field.includes('.'));
    if (nativeOrder) {
      for (const [field, direction] of orderEntries) {
        query = query.orderBy(field, direction === -1 ? 'desc' : 'asc');
      }
    }
    if (nativeOrder && this.offset) query = query.offset(this.offset);
    const effectiveMax = this.single ? 1 : this.max;
    if (nativeOrder && effectiveMax) query = query.limit(effectiveMax);

    let snapshot;
    try {
      snapshot = await query.get();
    } catch (error) {
      error.message = `Firestore query failed for ${this.model.collectionName}: ${error.message}`;
      throw error;
    }
    let records = snapshot.docs.map((doc) => ({ _id: doc.id, ...plain(doc.data()) })).filter((doc) => matches(doc, this.filter));
    if (!nativeOrder) {
      if (Object.keys(this.order).length) records.sort((a, b) => compareDocuments(a, b, this.order));
      records = records.slice(this.offset, effectiveMax ? this.offset + effectiveMax : undefined);
    }
    if (this.single) records = records.slice(0, 1);
    return this.formatResults(records);
  }

  async formatResults(records) {
    if (this.populates.length) records = await Promise.all(records.map((record) => this.model.populate(record, this.populates)));
    records = records.map((record) => project(record, this.selector, this.model.hiddenFields));
    if (this.asLean) return this.single ? records[0] || null : records;
    const documents = records.map((record) => this.model.hydrate(record));
    return this.single ? documents[0] || null : documents;
  }

  then(resolve, reject) { return this.exec().then(resolve, reject); }
  catch(reject) { return this.exec().catch(reject); }
  finally(callback) { return this.exec().finally(callback); }
}

class FirestoreMutationQuery {
  constructor(model, execute) {
    this.model = model;
    this.executeMutation = execute;
    this.populates = [];
    this.selector = '';
    this.asLean = false;
  }
  populate(field, select = '') { this.populates.push({ field, select }); return this; }
  select(selector) { this.selector = selector || ''; return this; }
  lean() { this.asLean = true; return this; }
  async exec() {
    let result = await this.executeMutation();
    if (!result) return null;
    if (this.populates.length) result = await this.model.populate(result, this.populates);
    result = project(result, this.selector, this.model.hiddenFields);
    return this.asLean ? result : this.model.hydrate(result);
  }
  then(resolve, reject) { return this.exec().then(resolve, reject); }
  catch(reject) { return this.exec().catch(reject); }
  finally(callback) { return this.exec().finally(callback); }
}

export function createFirestoreModel(mongooseModel, collectionName, relations = {}) {
  const firestore = () => getFirebaseFirestore();
  const hiddenFields = Object.entries(mongooseModel.schema.paths)
    .filter(([, schemaPath]) => schemaPath.options?.select === false)
    .map(([name]) => name);
  const uniqueFields = mongooseModel.schema.indexes()
    .filter(([, options]) => options.unique)
    .flatMap(([keys]) => Object.keys(keys));
  const reservationCollection = () => firestore().collection('_saferoadUniqueKeys');
  const reservationsFor = (data) => uniqueFields.flatMap((field) => {
    const value = getPath(data, field);
    return value == null || value === '' ? [] : [{ field, value, ref: reservationCollection().doc(uniqueReservationId(collectionName, field, value)) }];
  });

  const model = {
    collectionName,
    hiddenFields,
    collection() { return firestore().collection(collectionName); },

    async serializeDocument(document) {
      const source = typeof document.toObject === 'function' ? document.toObject({ depopulate: true }) : document;
      return plain(source);
    },

    async hydrateRecord(data) {
      const record = mongooseModel.hydrate(data);
      record.save = async () => {
        record.updatedAt = new Date();
        await model.collection().doc(String(record._id)).set(await model.serializeDocument(record));
        return record;
      };
      return record;
    },

    hydrate(data) {
      const record = mongooseModel.hydrate(data);
      record.save = async () => {
        record.updatedAt = new Date();
        await model.collection().doc(String(record._id)).set(await model.serializeDocument(record));
        return record;
      };
      return record;
    },

    async populate(document, requested) {
      const result = structuredClone(document);
      for (const { field, select } of requested) {
        const relation = relations[field];
        if (!relation) continue;
        const fields = select.split(/\s+/).filter(Boolean);
        const load = async (id) => {
          if (!id) return null;
          const snap = await firestore().collection(relation.collection).doc(String(id)).get();
          if (!snap.exists) return null;
          const value = { _id: snap.id, ...plain(snap.data()) };
          return project(value, fields.join(' '));
        };
        if (relation.arrayField) {
          const array = getPath(result, relation.arrayField) || [];
          for (const item of array) item[relation.field] = await load(item[relation.field]);
        } else {
          result[field] = await load(result[field]);
        }
      }
      return result;
    },

    find(filter = {}) { return new FirestoreQuery(model, filter); },
    findOne(filter = {}) { return new FirestoreQuery(model, filter, true); },
    findById(id) {
      const normalized = id && typeof id === 'object' && id._id != null ? id._id : id;
      return new FirestoreQuery(model, { _id: String(normalized) }, true);
    },

    async exists(filter = {}) {
      const doc = await new FirestoreQuery(model, filter, true).select('_id').lean();
      return doc ? { _id: doc._id } : null;
    },

    async create(input) {
      const document = new mongooseModel(input);
      const now = new Date();
      if (mongooseModel.schema.options.timestamps) {
        document.createdAt ??= now;
        document.updatedAt = now;
      }
      await document.validate();
      const data = await model.serializeDocument(document);
      const docRef = model.collection().doc(String(document._id));
      const reservations = reservationsFor(data);
      await firestore().runTransaction(async (transaction) => {
        const existing = await Promise.all(reservations.map(({ ref }) => transaction.get(ref)));
        const duplicate = existing.findIndex((snapshot) => snapshot.exists);
        if (duplicate >= 0) throw duplicateError(reservations[duplicate].field, reservations[duplicate].value);
        transaction.create(docRef, data);
        for (const { ref, field, value } of reservations) transaction.create(ref, { collection: collectionName, field, value: plain(value), recordId: String(document._id) });
      });
      return model.hydrate(data);
    },

    async insertMany(inputs) {
      const created = [];
      for (const input of inputs) created.push(await model.create(input));
      return created;
    },

    async countDocuments(filter = {}) {
      if (hasImpossibleFilter(filter)) return 0;
      const constraint = firestoreFilter(filter);
      if (constraint || !Object.keys(filter).length) {
        const collection = model.collection();
        const snapshot = await (constraint ? collection.where(constraint) : collection).count().get();
        return snapshot.data().count;
      }
      const snapshot = await model.collection().get();
      return snapshot.docs.reduce((count, doc) => count + (matches({ _id: doc.id, ...plain(doc.data()) }, filter) ? 1 : 0), 0);
    },

    async deleteMany(filter = {}) {
      const query = new FirestoreQuery(model, filter);
      const docs = await query.lean();
      for (let index = 0; index < docs.length; index += 100) {
        const batch = firestore().batch();
        for (const document of docs.slice(index, index + 100)) {
          batch.delete(model.collection().doc(String(document._id)));
          for (const { ref } of reservationsFor(document)) batch.delete(ref);
        }
        await batch.commit();
      }
      return { deletedCount: docs.length };
    },

    async updateMany(filter, update) {
      const docs = await new FirestoreQuery(model, filter).lean();
      for (const document of docs) await model.updateOne({ _id: document._id }, update);
      return { matchedCount: docs.length, modifiedCount: docs.length };
    },

    async updateOne(filter, update) {
      const current = await new FirestoreQuery(model, filter, true).lean();
      if (!current) return { matchedCount: 0, modifiedCount: 0 };
      await model.findOneAndUpdate({ _id: current._id }, update, { returnDocument: 'after' });
      return { matchedCount: 1, modifiedCount: 1 };
    },

    findByIdAndUpdate(id, update, options = {}) {
      const normalized = id && typeof id === 'object' && id._id != null ? id._id : id;
      return model.findOneAndUpdate({ _id: String(normalized) }, update, options);
    },

    findOneAndUpdate(filter, update, options = {}) {
      return new FirestoreMutationQuery(model, async () => {
        const before = await new FirestoreQuery(model, filter, true).lean();
        if (!before) return null;
        const docRef = model.collection().doc(String(before._id));
        return firestore().runTransaction(async (transaction) => {
          const latestSnapshot = await transaction.get(docRef);
          if (!latestSnapshot.exists) return null;
          const latest = { _id: latestSnapshot.id, ...plain(latestSnapshot.data()) };
          if (!matches(latest, filter)) return null;
          const after = updateObject(latest, update);
          after.updatedAt = new Date();
          const previousReservations = reservationsFor(latest);
          const nextReservations = reservationsFor(after);
          const previousIds = new Set(previousReservations.map(({ ref }) => ref.id));
          const nextIds = new Set(nextReservations.map(({ ref }) => ref.id));
          const changedNext = nextReservations.filter(({ ref }) => !previousIds.has(ref.id));
          const changedPrevious = previousReservations.filter(({ ref }) => !nextIds.has(ref.id));
          const existing = await Promise.all(changedNext.map(({ ref }) => transaction.get(ref)));
          const duplicate = existing.findIndex((snapshot) => snapshot.exists && snapshot.data().recordId !== String(before._id));
          if (duplicate >= 0) throw duplicateError(changedNext[duplicate].field, changedNext[duplicate].value);
          transaction.set(docRef, after);
          for (const { ref } of changedPrevious) transaction.delete(ref);
          for (const { ref, field, value } of changedNext) transaction.set(ref, { collection: collectionName, field, value: plain(value), recordId: String(before._id) });
          return options.returnDocument === 'after' || options.new === true ? after : latest;
        });
      });
    },

    findByIdAndDelete(id) {
      const normalized = String(id && typeof id === 'object' && id._id != null ? id._id : id);
      return new FirestoreMutationQuery(model, async () => {
        const doc = await model.findById(normalized).lean();
        if (!doc) return null;
        const batch = firestore().batch();
        batch.delete(model.collection().doc(normalized));
        for (const { ref } of reservationsFor(doc)) batch.delete(ref);
        await batch.commit();
        return doc;
      });
    },

    async aggregate(pipeline = []) {
      let records = await new FirestoreQuery(model, {}).lean();
      for (const stage of pipeline) {
        if (stage.$match) records = records.filter((record) => matches(record, stage.$match));
        else if (stage.$group) {
          const groups = new Map();
          for (const record of records) {
            const keyExpr = stage.$group._id;
            const key = typeof keyExpr === 'string' && keyExpr.startsWith('$') ? getPath(record, keyExpr.slice(1)) : keyExpr;
            const item = groups.get(String(key)) || { _id: key };
            for (const [field, expression] of Object.entries(stage.$group)) {
              if (field !== '_id' && expression.$sum !== undefined) item[field] = (item[field] || 0) + (typeof expression.$sum === 'string' ? Number(getPath(record, expression.$sum.slice(1)) || 0) : expression.$sum);
            }
            groups.set(String(key), item);
          }
          records = [...groups.values()];
        } else {
          throw new Error('Firestore adapter supports only $match and $group aggregate stages');
        }
      }
      return records;
    }
  };

  return model;
}
