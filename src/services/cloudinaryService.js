import { v2 as cloudinary } from 'cloudinary';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'dqdrdmcoo',
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

async function uploadBuffer(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder || 'kyc/misc',
        resource_type: options.resourceType || 'auto',
        tags: ['kyc', options.sessionId].filter(Boolean),
        overwrite: true,
        unique_filename: true,
        ...(options.publicId && { public_id: options.publicId }),
      },
      (err, result) => err ? reject(err) : resolve(result)
    );
    stream.end(buffer);
  });
}

export async function uploadIDDocument(buffer, sessionId) {
  const r = await uploadBuffer(buffer, {
    folder: 'kyc/id-documents',
    publicId: `id_${sessionId}`,
    resourceType: 'image',
    sessionId,
  });
  return {
    url: r.secure_url,
    publicId: r.public_id,
    format: r.format,
    bytes: r.bytes,
  };
}

export async function uploadSelfie(buffer, sessionId) {
  const r = await uploadBuffer(buffer, {
    folder: 'kyc/selfies',
    publicId: `selfie_${sessionId}`,
    resourceType: 'image',
    sessionId,
  });
  return {
    url: r.secure_url,
    publicId: r.public_id,
    format: r.format,
    bytes: r.bytes,
  };
}

export async function uploadVideo(buffer, sessionId) {
  const r = await uploadBuffer(buffer, {
    folder: 'kyc/videos',
    publicId: `video_${sessionId}`,
    resourceType: 'video',
    sessionId,
  });
  return {
    url: r.secure_url,
    publicId: r.public_id,
    format: r.format,
    bytes: r.bytes,
  };
}

export async function deleteFile(publicId, resourceType = 'image') {
  const r = await cloudinary.uploader.destroy(publicId, {
    resource_type: resourceType,
  });
  return r.result === 'ok';
}

export function getSignedUrl(publicId, expiresInSeconds = 3600) {
  return cloudinary.url(publicId, {
    secure: true,
    sign_url: true,
    expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
  });
}

export async function getUsageStats() {
  const u = await cloudinary.api.usage();
  return {
    credits: {
      used: u.credits?.usage,
      limit: u.credits?.limit,
    },
    storage: {
      usedMB: ((u.storage?.usage || 0) / 1024 / 1024).toFixed(2),
    },
    bandwidth: {
      usedBytes: u.bandwidth?.usage,
    },
  };
}
