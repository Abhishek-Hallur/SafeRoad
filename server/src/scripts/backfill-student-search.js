import { disconnectDb, connectDb } from '../config/db.js';
import { env } from '../config/env.js';
import { Student } from '../models/Student.js';
import { createStudentSearchPrefixes } from '../services/student-search.js';

const CONCURRENCY = 20;

async function backfillStudentSearch() {
  await connectDb(env.MONGO_URI);
  const students = await Student.find({})
    .select('_id fullName studentCode grade')
    .lean();

  for (let offset = 0; offset < students.length; offset += CONCURRENCY) {
    const batch = students.slice(offset, offset + CONCURRENCY);
    await Promise.all(batch.map((student) => Student.findByIdAndUpdate(student._id, {
      $set: { searchPrefixes: createStudentSearchPrefixes(student) }
    })));
  }

  console.info(`Prepared search for ${students.length} student records.`);
}

backfillStudentSearch()
  .catch((error) => {
    console.error('Could not prepare student search:', error.message);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
