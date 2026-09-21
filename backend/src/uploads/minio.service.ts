import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'minio';

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private readonly client: Client;
  private readonly bucket: string;

  constructor(private config: ConfigService) {
    this.bucket = this.config.get<string>('MINIO_BUCKET') ?? 'teampulse-screenshots';
    this.client = new Client({
      endPoint: this.config.get<string>('MINIO_ENDPOINT') ?? 'localhost',
      port: Number(this.config.get<string>('MINIO_PORT')) || 9000,
      useSSL: this.config.get<string>('MINIO_USE_SSL') === 'true',
      accessKey: this.config.get<string>('MINIO_ACCESS_KEY') ?? '',
      secretKey: this.config.get<string>('MINIO_SECRET_KEY') ?? '',
    });
  }

  /**
   * Idempotent — creates the bucket on first boot, no-op after that.
   *
   * MinIO is only needed for screenshot uploads, so a connectivity problem
   * here must NEVER crash the whole API on boot (which would take down tasks,
   * dashboards, everything). We swallow and log any error; the bucket check is
   * retried lazily on the first upload via ensureBucket(). A raw "socket hang
   * up" from the minio client can otherwise surface as an unhandled error and
   * kill the process, so every call is guarded.
   */
  async onModuleInit() {
    await this.ensureBucket();
  }

  private bucketReady = false;

  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket);
        this.logger.log(`Created MinIO bucket "${this.bucket}"`);
      }
      this.bucketReady = true;
    } catch (err) {
      this.logger.warn(
        `MinIO not reachable at boot (${(err as Error).message}). Uploads will retry lazily.`,
      );
    }
  }

  async putObject(key: string, buffer: Buffer, mimeType: string): Promise<void> {
    // Retry the one-time bucket bootstrap in case MinIO was down at app boot.
    await this.ensureBucket();
    await this.client.putObject(this.bucket, key, buffer, buffer.length, {
      'Content-Type': mimeType,
    });
  }

  getObjectStream(key: string) {
    return this.client.getObject(this.bucket, key);
  }
}
