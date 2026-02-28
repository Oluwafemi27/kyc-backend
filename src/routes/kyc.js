import express from 'express';
import multer from 'multer';
import { v4 as uuidv4 } from 'uuid';
import { extractDocumentData } from '../services/ocrService.js';
import { compareFaces, checkLiveness, validateIDFace } from '../services/faceService.js';
import { preprocessIDImage, preprocessSelfieImage, validateImage } from '../utils/imageProcessor.js';
import { makeKYCDecision } from '../services/kycDecisionEngine.js';
import { requireApiKey } from '../middleware/auth.js';
import { uploadIDDocument, uploadSelfie, getSignedUrl } from '../services/cloudinaryService.js';

export const kycRouter = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 2 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg','image/png','image/webp','image/heic','image/heif'];
    allowed.includes(file.mimetype) ? cb(null, true) : cb(new Error(`Invalid type: ${file.mimetype}`));
  },
});

const sessions = new Map();
kycRouter.post('/verify', requireApiKey,
  upload.fields([{ name: 'idDocument', maxCount: 1 }, { name: 'selfie', maxCount: 1 }]),
  async (req, res, next) => {
    const sessionId = uuidv4();
    const startTime = Date.now();
    try {
      const idFile = req.files?.idDocument?.[0];
      const selfieFile = req.files?.selfie?.[0];
      if (!idFile) return res.status(400).json({ error: 'idDocument required', sessionId });
      if (!selfieFile) return res.status(400).json({ error: 'selfie required', sessionId });

      const minAge = parseInt(req.body?.minAge) || 18;
      const [idVal, selfieVal] = await Promise.all([
        validateImage(idFile.buffer, 'id'),
        validateImage(selfieFile.buffer, 'selfie'),
      ]);
      if (!idVal.valid) return res.status(400).json({ error: idVal.reason, sessionId });
      if (!selfieVal.valid) return res.status(400).json({ error: selfieVal.reason, sessionId });

      const [idBuffer, selfieBuffer] = await Promise.all([
        preprocessIDImage(idFile.buffer),
        preprocessSelfieImage(selfieFile.buffer),
      ]);

      let storage = { idDocument: null, selfie: null };
      try {
        const [idUp, selfieUp] = await Promise.all([
          uploadIDDocument(idBuffer, sessionId),
          uploadSelfie(selfieBuffer, sessionId),
        ]);
        storage = {
          idDocument: { publicId: idUp.publicId, url: getSignedUrl(idUp.publicId), sizeKB: Math.round(idUp.bytes/1024) },
          selfie: { publicId: selfieUp.publicId, url: getSignedUrl(selfieUp.publicId), sizeKB: Math.round(selfieUp.bytes/1024) },
        };
      } catch (e) { console.error('[Cloudinary]', e.message); }

      const [ocr, liveness, idFace] = await Promise.all([
        extractDocumentData(idBuffer),
        checkLiveness(selfieBuffer),
        validateIDFace(idBuffer),
      ]);

      if (!idFace.hasFace) return res.status(422).json({ sessionId, error: idFace.reason });

      const faceMatch = await compareFaces(selfieBuffer, idBuffer);
      const decision = makeKYCDecision(ocr, faceMatch, liveness, { minAge });
      const result = { sessionId, ...decision, storage, processingTimeMs: Date.now()-startTime };

      sessions.set(sessionId, result);
      setTimeout(() => sessions.delete(sessionId), 60*60*1000);

      const code = decision.verdict==='APPROVED' ? 200 : decision.verdict==='REVIEW' ? 202 : 422;
      return res.status(code).json(result);
    } catch (err) { next(err); }
  }
);

kycRouter.get('/status/:sessionId', requireApiKey, (req, res) => {
  const s = sessions.get(req.params.sessionId);
  if (!s) return res.status(404).json({ error: 'Session not found or expired' });
  res.json(s);
});

kycRouter.post('/ocr-only', requireApiKey,
  upload.fields([{ name: 'idDocument', maxCount: 1 }]),
  async (req, res, next) => {
    try {
      const idFile = req.files?.idDocument?.[0];
      if (!idFile) return res.status(400).json({ error: 'idDocument required' });
      const val = await validateImage(idFile.buffer, 'id');
      if (!val.valid) return res.status(400).json({ error: val.reason });
      const idBuffer = await preprocessIDImage(idFile.buffer);
      const ocr = await extractDocumentData(idBuffer);
      return res.json({ sessionId: uuidv4(), ...ocr, processedAt: new Date().toISOString() });
    } catch (err) { next(err); }
  }
);
