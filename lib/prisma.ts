import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaClient } from '@/lib/generated/prisma/client';

const DEFAULT_POOL_MAX = 2;
const MAX_POOL_MAX = 10;

function configuredPoolMax(): number {
  const parsed = Number(process.env.DB_POOL_MAX);
  if (!Number.isInteger(parsed) || parsed < 1) return DEFAULT_POOL_MAX;
  return Math.min(parsed, MAX_POOL_MAX);
}

function createPrismaResources() {
  let poolErrors = 0;
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    // Keep per-instance concurrency low; total connections are this value times
    // the serverless instance count plus dedicated worker and monitor pools.
    max: configuredPoolMax(),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  pool.on('error', () => {
    poolErrors += 1;
    // Driver errors can contain connection details. Keep logs free of them.
    console.error('Unexpected PostgreSQL pool error.');
  });
  const adapter = new PrismaPg(pool, { disposeExternalPool: true });
  return { prisma: new PrismaClient({ adapter }), pool, getPoolErrors: () => poolErrors };
}

const globalForPrisma = globalThis as unknown as {
  prismaResources?: ReturnType<typeof createPrismaResources>;
};

// Reuse both client and pg pool across dev hot reloads and warm serverless calls.
const resources = globalForPrisma.prismaResources ?? createPrismaResources();
export const prisma = resources.prisma;
export const databasePool = resources.pool;
export const getDatabasePoolMetrics = () => ({
  max: resources.pool.options.max,
  total: resources.pool.totalCount,
  idle: resources.pool.idleCount,
  waiting: resources.pool.waitingCount,
  errors: resources.getPoolErrors(),
});

if (process.env.NODE_ENV !== 'production') globalForPrisma.prismaResources = resources;
