import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { UploadsService } from './uploads.service';

const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_FILE_SIZE = 10 * 1024 * 1024;

@Controller('uploads')
export class UploadsController {
  constructor(private uploadsService: UploadsService) {}

  @Post('screenshots')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
          cb(new BadRequestException('Only PNG, JPEG, GIF, or WEBP images are allowed'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadScreenshot(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthUser,
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }
    return this.uploadsService.uploadScreenshot(file, user.id);
  }

  @Post('avatars')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_req, file, cb) => {
        if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
          cb(new BadRequestException('Only PNG, JPEG, GIF, or WEBP images are allowed'), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadAvatar(@UploadedFile() file: Express.Multer.File, @CurrentUser() user: AuthUser) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }
    return this.uploadsService.uploadAvatar(file, user.id);
  }

  // No auth guard — an <img src> can't send an Authorization header. Access
  // relies on the id being an unguessable cuid; uploading still requires
  // being logged in (see above). Confirmed acceptable for this internal tool.
  @Get(':id')
  async getUpload(@Param('id') id: string, @Res() res: Response) {
    const attachment = await this.uploadsService.findById(id);
    if (!attachment) {
      throw new NotFoundException('Attachment not found');
    }
    const stream = await this.uploadsService.getObjectStream(attachment.key);
    res.set({
      'Content-Type': attachment.mimeType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
    stream.pipe(res);
  }
}
