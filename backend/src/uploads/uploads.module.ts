import { Module } from '@nestjs/common';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';
import { MinioService } from './minio.service';

@Module({
  controllers: [UploadsController],
  providers: [UploadsService, MinioService],
})
export class UploadsModule {}
