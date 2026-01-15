import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ChatUploadController } from './controllers/chat-upload.controller';
import { PersonaChatController } from './controllers/persona-chat.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
  ],
  controllers: [AppController, ChatUploadController, PersonaChatController],
  providers: [AppService],
})
export class AppModule {}
