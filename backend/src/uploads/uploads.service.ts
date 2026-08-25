import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { MinioService } from './minio.service';

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

@Injectable()
export class UploadsService {
  constructor(
    private prisma: PrismaService,
    private minioService: MinioService,
  ) {}

  async uploadScreenshot(file: Express.Multer.File, uploadedById: string) {
    return this.upload(file, uploadedById, 'screenshots');
  }

  async uploadAvatar(file: Express.Multer.File, uploadedById: string) {
    return this.upload(file, uploadedById, 'avatars');
  }

  private async upload(file: Express.Multer.File, uploadedById: string, prefix: string) {
    const ext = EXT_BY_MIME[file.mimetype] ?? 'bin';
    const key = `${prefix}/${randomUUID()}.${ext}`;
    await this.minioService.putObject(key, file.buffer, file.mimetype);

    const attachment = await this.prisma.attachment.create({
      data: { key, mimeType: file.mimetype, size: file.size, uploadedById },
    });

    return { id: attachment.id, url: `/uploads/${attachment.id}` };
  }

  findById(id: string) {
    return this.prisma.attachment.findUnique({ where: { id } });
  }

  getObjectStream(key: string) {
    return this.minioService.getObjectStream(key);
  }
}
