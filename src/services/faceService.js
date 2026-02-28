import { RekognitionClient, CompareFacesCommand, DetectFacesCommand, DetectLabelsCommand } from '@aws-sdk/client-rekognition';

let client = null;

function getClient() {
  if (!client) {
    if (!process.env.AWS_ACCESS_KEY_ID) throw new Error('AWS credentials not set in .env');
    client = new RekognitionClient({
      region: process.env.AWS_REGION || 'us-east-1',
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      },
    });
  }
  return client;
}

export async function compareFaces(selfieBuffer, idBuffer) {
  const response = await getClient().send(new CompareFacesCommand({
    SourceImage: { Bytes: selfieBuffer },
    TargetImage: { Bytes: idBuffer },
    SimilarityThreshold: 70,
  }));
  if (!response.FaceMatches?.length) {
    return { isMatch: false, confidence: 0, similarity: 0, reason: 'No matching face found on ID' };
  }
  const best = response.FaceMatches.reduce((a, b) => a.Similarity > b.Similarity ? a : b);
  const threshold = parseFloat(process.env.FACE_MATCH_CONFIDENCE_THRESHOLD) || 85;
  const isMatch = best.Similarity >= threshold;
  return {
    isMatch,
    confidence: best.Similarity,
    similarity: best.Similarity,
    reason: isMatch ? `Face match confirmed (${best.Similarity.toFixed(1)}%)` : `Similarity too low (${best.Similarity.toFixed(1)}% < ${threshold}% required)`,
  };
}

export async function checkLiveness(selfieBuffer) {
  const faceRes = await getClient().send(new DetectFacesCommand({
    Image: { Bytes: selfieBuffer },
    Attributes: ['ALL'],
  }));
  if (!faceRes.FaceDetails?.length) {
    return { isLive: false, confidence: 0, livenessScore: 0, reason: 'No face detected in selfie', signals: {} };
  }
  if (faceRes.FaceDetails.length > 1) {
    return { isLive: false, confidence: 0, livenessScore: 0, reason: 'Multiple faces detected', signals: {} };
  }
  const face = faceRes.FaceDetails[0];
  const labelRes = await getClient().send(new DetectLabelsCommand({
    Image: { Bytes: selfieBuffer },
    MinConfidence: 70,
  }));
  const labels = (labelRes.Labels || []).map(l => l.Name?.toLowerCase());
  const spoofWords = ['monitor','screen','phone','tablet','paper','photo','photograph','poster'];
  const spoofDetected = spoofWords.some(w => labels.includes(w));
  const signals = {
    eyesOpen: face.EyesOpen?.Value && face.EyesOpen.Confidence > 85,
    noSunglasses: !face.Sunglasses?.Value,
    frontFacing: Math.abs(face.Pose?.Yaw || 0) < 30,
    goodLighting: (face.Quality?.Brightness || 0) > 30,
    sharpImage: (face.Quality?.Sharpness || 0) > 40,
    noSpoof: !spoofDetected,
    realFace: (face.Confidence || 0) > 90,
  };
  const passed = Object.values(signals).filter(Boolean).length;
  const livenessScore = (passed / Object.keys(signals).length) * 100;
  const threshold = parseFloat(process.env.LIVENESS_CONFIDENCE_THRESHOLD) || 90;
  const isLive = livenessScore >= threshold && signals.noSpoof && signals.realFace;
  const failures = Object.entries(signals).filter(([, v]) => !v).map(([k]) => k);
  return {
    isLive,
    confidence: livenessScore,
    livenessScore,
    reason: isLive ? 'Liveness check passed' : `Failed: ${failures.join(', ')}`,
    signals,
    faceQuality: { brightness: face.Quality?.Brightness, sharpness: face.Quality?.Sharpness },
    ageRange: face.AgeRange,
  };
}

export async function validateIDFace(idBuffer) {
  const response = await getClient().send(new DetectFacesCommand({
    Image: { Bytes: idBuffer },
    Attributes: ['DEFAULT'],
  }));
  if (!response.FaceDetails?.length) {
    return { hasFace: false, reason: 'No face photo detected on ID document' };
  }
  return { hasFace: true, confidence: response.FaceDetails[0].Confidence };
}
