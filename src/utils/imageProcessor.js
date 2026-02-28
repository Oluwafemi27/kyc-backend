import Jimp from 'jimp';

export async function preprocessIDImage(buffer) {
  const image = await Jimp.read(buffer);
  image.resize(1920, Jimp.AUTO).quality(85).normalize();
  return await image.getBufferAsync(Jimp.MIME_JPEG);
}

export async function preprocessSelfieImage(buffer) {
  const image = await Jimp.read(buffer);
  image.resize(1920, Jimp.AUTO).quality(85);
  return await image.getBufferAsync(Jimp.MIME_JPEG);
}

export async function getImageMetadata(buffer) {
  const image = await Jimp.read(buffer);
  return {
    width: image.getWidth(),
    height: image.getHeight(),
    size: buffer.length,
  };
}

export async function validateImage(buffer, type = 'generic') {
  try {
    const image = await Jimp.read(buffer);
    const width = image.getWidth();
    const height = image.getHeight();
    const min = type === 'id' ? 400 : 200;

    if (width < min || height < min) {
      return {
        valid: false,
        reason: `Image too small (${width}x${height}). Minimum ${min}px required.`,
      };
    }

    const maxMB = parseFloat(process.env.MAX_FILE_SIZE_MB) || 10;
    if (buffer.length > maxMB * 1024 * 1024) {
      return {
        valid: false,
        reason: `File too large. Maximum is ${maxMB}MB.`,
      };
    }

    return { valid: true, metadata: { width, height, size: buffer.length } };

  } catch {
    return {
      valid: false,
      reason: 'Could not read image file. Make sure it is a valid image.',
    };
  }
}
