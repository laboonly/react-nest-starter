import { z } from 'zod';

export const image = z.object({
  name: z.string().min(1).max(200),
  dataUrl: z.string().max(710000).refine(value => {
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
    if (!match) return false;
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.length > 512 * 1024 || bytes.toString('base64') !== match[2]) return false;
    if (match[1] === 'jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    if (match[1] === 'png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    return bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  }, '图片必须是有效的 JPEG、PNG 或 WebP，且不超过 512KB'),
});
export const chatSchema = z.object({
  codeTools: z.boolean().default(true),
  knowledge: z.boolean().default(true),
  message: z.string().trim().max(8000),
  images: z.array(image).max(2).default([]),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().max(200000),
    images: z.array(image).max(2).default([]),
  }).refine(item => (item.content.length > 0 || item.images.length > 0) && (item.role === 'user' || !item.images.length))).max(20).default([]),
}).refine(body => !!body.message || body.images.length > 0, '请输入消息或添加图片')
  .refine(body => body.images.length + body.history.reduce((sum, item) => sum + item.images.length, 0) <= 4, '单次请求最多携带四张图片（含历史）');
