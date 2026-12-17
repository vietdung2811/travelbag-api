import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaController } from './media.controller';
import { MediaProcessor } from './media.processor';
import { MediaQueue } from './media.queue';
import { MediaRepository } from './media.repository';
import { MediaService } from './media.service';
import { MediaUpload, MediaUploadSchema } from './media.schema';
import { R2Service } from './r2.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MediaUpload.name, schema: MediaUploadSchema },
    ]),
  ],
  controllers: [MediaController],
  providers: [
    MediaService,
    MediaRepository,
    MediaQueue,
    MediaProcessor,
    R2Service,
  ],
  exports: [MediaService, R2Service],
})
export class MediaModule {}
