import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

const parseArg = (flag) => {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : null;
};

const streamToBuffer = async (body) => {
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
};

const loadArchive = async () => {
  const localFile = parseArg('--file');
  if (localFile) {
    const buffer = await readFile(resolve(localFile));
    let expectedSha = null;
    try {
      const manifestRaw = await readFile(
        `${resolve(localFile)}.manifest.json`,
        'utf8',
      );
      expectedSha = JSON.parse(manifestRaw).sha256 ?? null;
    } catch {
      expectedSha = null;
    }
    return { buffer, expectedSha, source: resolve(localFile) };
  }

  const endpoint = process.env.R2_ENDPOINT?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'Provide --file <path> or configure R2_ENDPOINT/R2_BUCKET/R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY',
    );
  }

  const client = new S3Client({
    region: process.env.R2_REGION?.trim() || 'us-east-1',
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  let key = parseArg('--key');
  let expectedSha = null;

  if (!key || process.argv.includes('--latest')) {
    const manifestObj = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: 'backups/mongo/latest.json',
      }),
    );
    const manifest = JSON.parse(
      (await streamToBuffer(manifestObj.Body)).toString('utf8'),
    );
    key = manifest.key;
    expectedSha = manifest.sha256 ?? null;
  }

  const archiveObj = await client.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  const buffer = await streamToBuffer(archiveObj.Body);
  return { buffer, expectedSha, source: `s3://${bucket}/${key}` };
};

const main = async () => {
  const startedAt = Date.now();
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is required');
  }

  const targetDb = parseArg('--target-db');
  if (!targetDb) {
    throw new Error(
      '--target-db <databaseName> is required (use a separate DB for restore drills)',
    );
  }

  const { buffer, expectedSha, source } = await loadArchive();
  const actualSha = createHash('sha256').update(buffer).digest('hex');

  if (expectedSha && actualSha !== expectedSha) {
    throw new Error(
      `Backup checksum mismatch: expected ${expectedSha}, got ${actualSha}`,
    );
  }

  const parsed = EJSON.parse(gunzipSync(buffer).toString('utf8'), {
    relaxed: false,
  });

  if (
    parsed.database === targetDb &&
    !process.argv.includes('--confirm-overwrite')
  ) {
    throw new Error(
      `Refusing to overwrite source database "${targetDb}" without --confirm-overwrite`,
    );
  }

  await mongoose.connect(uri, { dbName: targetDb });

  try {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection handle unavailable');
    }

    const verifiedCounts = {};
    for (const [name, docs] of Object.entries(parsed.collections)) {
      const collection = db.collection(name);
      await collection.deleteMany({});
      if (Array.isArray(docs) && docs.length > 0) {
        await collection.insertMany(docs, { ordered: false });
      }
      const restoredCount = await collection.countDocuments({});
      const expectedCount = parsed.counts?.[name] ?? docs.length;
      if (restoredCount !== expectedCount) {
        throw new Error(
          `Restore verification failed for ${name}: expected ${expectedCount}, got ${restoredCount}`,
        );
      }
      verifiedCounts[name] = restoredCount;
    }

    const rtoMs = Date.now() - startedAt;
    console.log(
      JSON.stringify({
        status: 'restored_and_verified',
        source,
        sourceDatabase: parsed.database,
        targetDatabase: targetDb,
        sha256: actualSha,
        collectionsRestored: Object.keys(verifiedCounts).length,
        verifiedCounts,
        rtoMs,
      }),
    );
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
