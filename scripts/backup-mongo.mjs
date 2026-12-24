import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import mongoose from 'mongoose';

const { EJSON } = mongoose.mongo.BSON;

const parseArg = (flag) => {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : null;
};

const timestampTag = (date) =>
  date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(0, 15);

const createS3Client = () => {
  const endpoint = process.env.R2_ENDPOINT?.trim();
  const bucket = process.env.R2_BUCKET?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }

  return {
    bucket,
    client: new S3Client({
      region: process.env.R2_REGION?.trim() || 'us-east-1',
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
};

const pruneOldBackups = async (s3, retentionDays) => {
  const cutoff = Date.now() - retentionDays * 86_400_000;
  const listed = await s3.client.send(
    new ListObjectsV2Command({
      Bucket: s3.bucket,
      Prefix: 'backups/mongo/travelbag-',
    }),
  );

  const stale = (listed.Contents ?? [])
    .filter(
      (item) =>
        item.Key &&
        item.LastModified &&
        item.LastModified.getTime() < cutoff,
    )
    .map((item) => ({ Key: item.Key }));

  if (stale.length === 0) {
    return 0;
  }

  await s3.client.send(
    new DeleteObjectsCommand({
      Bucket: s3.bucket,
      Delete: { Objects: stale },
    }),
  );
  return stale.length;
};

const main = async () => {
  const startedAt = Date.now();
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is required');
  }

  const dbName = process.env.MONGODB_DB?.trim() || undefined;
  const outPath = parseArg('--out');
  const skipS3 = process.argv.includes('--local-only');
  const retentionDays = Math.max(
    1,
    Number(process.env.BACKUP_RETENTION_DAYS ?? 14),
  );

  await mongoose.connect(uri, { dbName });

  try {
    const db = mongoose.connection.db;
    if (!db) {
      throw new Error('MongoDB connection handle unavailable');
    }

    const collectionInfos = await db.listCollections().toArray();
    const collectionNames = collectionInfos
      .map((entry) => entry.name)
      .filter((name) => !name.startsWith('system.'))
      .sort();

    const collections = {};
    const counts = {};

    for (const name of collectionNames) {
      const docs = await db.collection(name).find({}).toArray();
      collections[name] = docs;
      counts[name] = docs.length;
    }

    const createdAt = new Date();
    const payload = {
      format: 'travelbag-ejson-v1',
      database: db.databaseName,
      createdAt: createdAt.toISOString(),
      counts,
      collections,
    };

    const serialized = EJSON.stringify(payload, { relaxed: false });
    const compressed = gzipSync(Buffer.from(serialized, 'utf8'), { level: 9 });
    const sha256 = createHash('sha256').update(compressed).digest('hex');
    const fileName = `travelbag-${timestampTag(createdAt)}.ejson.gz`;

    const manifest = {
      fileName,
      key: `backups/mongo/${fileName}`,
      database: db.databaseName,
      createdAt: createdAt.toISOString(),
      bytes: compressed.length,
      sha256,
      counts,
      durationMs: Date.now() - startedAt,
    };

    if (outPath) {
      const target = resolve(outPath);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, compressed);
      await writeFile(
        `${target}.manifest.json`,
        JSON.stringify(manifest, null, 2),
      );
      console.log(`Local backup written: ${target} (${compressed.length} bytes)`);
    }

    const s3 = skipS3 ? null : createS3Client();
    if (s3) {
      await s3.client.send(
        new PutObjectCommand({
          Bucket: s3.bucket,
          Key: manifest.key,
          Body: compressed,
          ContentType: 'application/gzip',
          Metadata: { sha256, database: db.databaseName },
        }),
      );
      await s3.client.send(
        new PutObjectCommand({
          Bucket: s3.bucket,
          Key: 'backups/mongo/latest.json',
          Body: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
          ContentType: 'application/json',
        }),
      );
      const pruned = await pruneOldBackups(s3, retentionDays);
      console.log(
        `Uploaded S3 backup: s3://${s3.bucket}/${manifest.key} (pruned ${pruned} expired backup(s))`,
      );
    } else if (!outPath) {
      const fallback = resolve('backups', fileName);
      await mkdir(dirname(fallback), { recursive: true });
      await writeFile(fallback, compressed);
      await writeFile(
        `${fallback}.manifest.json`,
        JSON.stringify(manifest, null, 2),
      );
      console.log(`S3 not configured; wrote local backup to ${fallback}`);
    }

    console.log(JSON.stringify(manifest));
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
