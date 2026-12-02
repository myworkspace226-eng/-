export interface CompressedImageResult {
  fileName: string;
  dataUrl: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  sizeBytes: number;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.8;

export async function compressImageToJpeg(file: File): Promise<CompressedImageResult> {
  if (!file.type.startsWith('image/')) {
    throw new Error(`الملف "${file.name}" ليس صورة مدعومة. يرجى اختيار صورة (JPG أو PNG أو WebP).`);
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error(`تعذر قراءة الصورة "${file.name}". قد يكون الملف تالفًا.`));
      image.src = objectUrl;
    });

    let targetWidth = img.naturalWidth || img.width;
    let targetHeight = img.naturalHeight || img.height;

    if (targetWidth <= 0 || targetHeight <= 0) {
      throw new Error(`أبعاد الصورة "${file.name}" غير صالحة.`);
    }

    if (targetWidth > MAX_DIMENSION || targetHeight > MAX_DIMENSION) {
      if (targetWidth >= targetHeight) {
        targetHeight = Math.round((targetHeight * MAX_DIMENSION) / targetWidth);
        targetWidth = MAX_DIMENSION;
      } else {
        targetWidth = Math.round((targetWidth * MAX_DIMENSION) / targetHeight);
        targetHeight = MAX_DIMENSION;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('تعذر تهيئة أداة ضغط الصور في المتصفح.');
    }

    // Fill white background before JPEG encoding (for PNGs with transparency)
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (!result) {
            reject(new Error(`فشل ضغط الصورة "${file.name}".`));
            return;
          }
          resolve(result);
        },
        'image/jpeg',
        JPEG_QUALITY
      );
    });

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('تعذر تحويل الصورة المضغوطة.'));
      reader.readAsDataURL(blob);
    });

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'document';

    return {
      fileName: `${baseName}.jpg`,
      dataUrl,
      mimeType: 'image/jpeg',
      width: targetWidth,
      height: targetHeight,
      sizeBytes: blob.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
