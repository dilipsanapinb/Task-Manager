import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(PrismaService.name);

  constructor() {
    super({
      adapter: new PrismaPg(
        {
          connectionString: process.env.DATABASE_URL,
          // Resilience against dead connections — the failure mode where the
          // machine sleeps or the DB severs an idle socket, the pool keeps
          // handing out the dead client, and every query then fails with
          // "Connection terminated unexpectedly" until a manual restart.
          //
          // keepAlive sends TCP keepalive probes so a dropped connection is
          // noticed instead of looking alive.
          keepAlive: true,
          // Close idle connections proactively so they can't rot in the pool
          // between bursts of activity.
          idleTimeoutMillis: 30_000,
          // Bound how long acquiring a connection can block, so a bad pool
          // fails a request fast (~10s) instead of hanging indefinitely.
          connectionTimeoutMillis: 10_000,
          max: 10,
        },
        {
          // An idle client that dies emits an 'error' on the pool; handle it
          // so it never becomes an unhandled exception. pg evicts the broken
          // client and the next query transparently gets a fresh one.
          onPoolError: (err) =>
            PrismaService.logger.warn(`Postgres pool error (recovering): ${err.message}`),
        },
      ),
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
