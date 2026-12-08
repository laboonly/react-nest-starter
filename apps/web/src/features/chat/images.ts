export type ChatImage = { name: string; dataUrl: string };

export async function prepareImage(file: File): Promise<ChatImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('仅支持 JPEG、PNG、WebP 图片');
  if (file.size > 10 * 1024 * 1024) throw new Error('原始图片不能超过 10MB');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('图片无法读取，请更换文件'); });
  try {
    if (bitmap.width * bitmap.height > 40000000) throw new Error('图片分辨率过大，请先缩小');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前浏览器无法处理图片');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.75, 0.55, 0.35]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length < 680000) return { name: file.name.slice(0, 200) || '粘贴图片', dataUrl };
    }
    throw new Error('图片压缩后仍过大，请裁剪后重试');
  } finally {
    bitmap.close();
  }
}
