import { Body, Controller, Get, Post, Res, ServiceUnavailableException } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { AppService } from './app.service';
import { ZodValidationPipe } from './common/pipes/zod-validation.pipe';
import { ChatService, ModelMessage } from './chat.service';
import { ChatRetrievalService, knowledgePrompt } from './knowledge/chat-retrieval.service';
import { chatSchema } from './chat.schema';
import { ProjectCodeTools } from './project-code-tools';

const echoSchema = z.object({
  message: z.string().trim().min(1).max(200),
});

type EchoInput = z.infer<typeof echoSchema>;

type ChatInput = z.infer<typeof chatSchema>;

@Controller()
export class AppController {
  constructor(private readonly appService: AppService, private readonly chatService: ChatService,
    private readonly retrieval: ChatRetrievalService) {}

  @Get('health')
  health() {
    return this.appService.health();
  }

  @Post('echo')
  echo(
    @Body(new ZodValidationPipe(echoSchema))
    body: EchoInput,
  ) {
    return {
      message: body.message,
    };
  }

  @Post('chat/stream')
  async chatStream(
    @Body(new ZodValidationPipe(chatSchema))
    body: ChatInput,
    @Res() response: Response,
  ) {
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('聊天接口暂仅用于本地开发，公开部署前需接入认证与额度控制');
    }
    const hasImages = body.images.length > 0 || body.history.some(item => item.images.length > 0);
    const config = this.chatService.configuration(hasImages);
    const controller = new AbortController();
    const close = () => controller.abort();
    response.on('close', close);
    const timeout = setTimeout(() => controller.abort(), 120000);
    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.flushHeaders();

    try {
      response.write(`data: ${JSON.stringify({ type: 'start', message: body.message })}\n\n`);
      const modelMessages: ModelMessage[] = [...body.history, { role: 'user' as const, content: body.message, images: body.images }].map(item => ({
        role: item.role,
        content: item.images.length ? [
          { type: 'text' as const, text: item.content || '请描述这些图片。' },
          ...item.images.map(image => ({ type: 'image_url' as const, image_url: { url: image.dataUrl } })),
        ] : item.content,
      }));
      if (body.knowledge) {
        const previous = body.history.filter(item => item.role === 'user').slice(-2).map(item => item.content).join('\n');
        let result;
        try { result = await this.retrieval.retrieve(body.message, previous, controller.signal); }
        catch { throw new Error('知识库检索失败，本次未调用模型；请重试或关闭知识库'); }
        response.write(`data: ${JSON.stringify({ type: 'sources', ...result })}\n\n`);
        modelMessages.unshift({ role: 'system', content: knowledgePrompt(result) });
      }
      for await (const content of this.chatService.stream(config, modelMessages, controller.signal,
        body.codeTools ? new ProjectCodeTools() : undefined,
        (name, status) => {
          if (!response.destroyed) response.write(`data: ${JSON.stringify({ type: 'tool', name, status })}\n\n`);
        })) {
        if (response.destroyed) break;
        response.write(`data: ${JSON.stringify({ type: 'token', content })}\n\n`);
      }
      if (!response.destroyed) response.write('data: [DONE]\n\n');
    } catch (error) {
      if (!response.destroyed) {
        const message = controller.signal.aborted ? '模型请求超时，请重试' :
          error instanceof Error && /^(模型|输出额度|知识库检索失败)/.test(error.message) ? error.message : '模型连接或响应解析失败，请检查配置后重试';
        response.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`);
      }
    } finally {
      clearTimeout(timeout);
      controller.abort();
      response.off('close', close);
      response.end();
    }
  }
}
