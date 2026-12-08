import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { KnowledgeController, KnowledgeLocalGuard } from './knowledge/knowledge.controller';
import { KnowledgeService } from './knowledge/knowledge.service';
import { ChatService } from './chat.service';
import { ChatHistoryController, ChatHistoryService } from './chat-history.controller';
import { ChatRetrievalService } from './knowledge/chat-retrieval.service';

@Module({
  imports: [PrismaModule],
  controllers: [AppController, KnowledgeController, ChatHistoryController],
  providers: [AppService, KnowledgeService, KnowledgeLocalGuard, ChatService, ChatHistoryService, ChatRetrievalService],
})
export class AppModule {}
