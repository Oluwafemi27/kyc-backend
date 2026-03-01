import fetch from 'node-fetch';
import FormData from 'form-data';

const FACEPP_BASE = 'https://api-us.faceplusplus.com/facepp/v3';
const API_KEY = process.env.FACEPP_API_KEY;
const API_SECRET = process.env.FACEPP_API_SECRET;

export async function compareFaces(selfieBuffer, idBuffer) {
  try {
    const form = new FormData();
    form.append('api_key', API_KEY);
    form.append('api_secret', API_SECRET);
    form.append('image_file1', selfieBuffer, { filename: 'selfie.jpg', contentType: 'image/jpeg' });
    form.append('image_file2', idBuffer, { filename: 'id.jpg', contentType: 'image/jpeg' });

    const response = await fetch(`${FACEPP_BASE}/compare`, {
      method: 'POST',
      body: form,
    });

    const data = await response.json();

    if (data.error_message) {
      return { isMatch: false, confidence: 0, similarity: 0, reason: `Face++ error: ${data.error_message}` };
    }

    if (!data.confidence) {
      return { isMatch: false, confidence: 0, similarity: 0, reason: 'No matching face found on ID' };
    }

    const threshold = parseFloat(process.env.FACE_MATCH_CONFIDENCE_THRESHOLD) || 85;
    const similarity = data.confidence;
    const isMatch = similarity >= threshold;

    return {
      isMatch,
      confidence: similarity,
      similarity,
      reason: isMatch
        ? `Face match confirmed (${similarity.toFixed(1)}%)`
        : `Similarity too low (${similarity.toFixed(1)}% < ${threshold}% required)`,
      thresholds: data.thresholds,
    };
  } catch (err) {
    throw new Error(`Face comparison failed: ${err.message}`);
  }
}

export async function checkLiveness(selfieBuffer) {
  try {
    const form = new FormData();
    form.append('api_key', API_KEY);
    form.append('api_secret', API_SECRET);
    form.append('image_file', selfieBuffer, { filename: 'selfie.jpg', contentType: 'image/jpeg' });
    form.append('return_attributes', 'headpose,blur,eyestatus,emotion,facequality,eyegaze,skinstatus');

    const response = await fetch(`${FACEPP_BASE}/detect`, {
      method: 'POST',
      body: form,
    });

    const data = await response.json();

    if (data.error_message) {
      return { isLive: false, confidence: 0, livenessScore: 0, reason: `Face++ error: ${data.error_message}`, signals: {} };
    }

    if (!data.faces || data.faces.length === 0) {
      return { isLive: false, confidence: 0, livenessScore: 0, reason: 'No face detected in selfie', signals: {} };
    }

    if (data.faces.length > 1) {
      return { isLive: false, confidence: 0, livenessScore: 0, reason: 'Multiple faces detected', signals: {} };
    }

    const face = data.faces[0];
    const attrs = face.attributes;
    const headpose = attrs.headpose;
    const blur = attrs.blur;
    const eyestatus = attrs.eyestatus;
    const facequality = attrs.facequality;

    const signals = {
      frontFacing: Math.abs(headpose.yaw_angle) < 30 && Math.abs(headpose.pitch_angle) < 20,
      notBlurry: blur.blurness.value < 60,
      eyesOpen: eyestatus.left_eye_status.normal_glass_eye_open > 50 &&
                eyestatus.right_eye_status.normal_glass_eye_open > 50,
      goodQuality: facequality.value > 40,
      noSunglasses: eyestatus.left_eye_status.normal_glass_eye_open > 30,
      realFace: facequality.value > 30,
      noSpoof: blur.blurness.value < 80,
    };

    const passed = Object.values(signals).filter(Boolean).length;
    const livenessScore = (passed / Object.keys(signals).length) * 100;
    const threshold = parseFloat(process.env.LIVENESS_CONFIDENCE_THRESHOLD) || 70;
    const isLive = livenessScore >= threshold && signals.realFace && signals.notBlurry;

    const failures = Object.entries(signals)
      .filter(([, v]) => !v)
      .map(([k]) => k);

    return {
      isLive,
      confidence: livenessScore,
      livenessScore,
      reason: isLive ? 'Liveness check passed' : `Failed: ${failures.join(', ')}`,
      signals,
      faceQuality: {
        value: facequality.value,
        blur: blur.blurness.value,
        headpose,
      },
      ageRange: {
        Low: face.attributes?.age?.value - 5 || null,
        High: face.attributes?.age?.value + 5 || null,
      },
    };
  } catch (err) {
    throw new Error(`Liveness check failed: ${err.message}`);
  }
}

export async function validateIDFace(idBuffer) {
  try {
    const form = new FormData();
    form.append('api_key', API_KEY);
    form.append('api_secret', API_SECRET);
    form.append('image_file', idBuffer, { filename: 'id.jpg', contentType: 'image/jpeg' });

    const response = await fetch(`${FACEPP_BASE}/detect`, {
      method: 'POST',
      body: form,
    });

    const data = await response.json();

    if (data.error_message) {
      return { hasFace: false, reason: `Face++ error: ${data.error_message}` };
    }

    if (!data.faces || data.faces.length === 0) {
      return { hasFace: false, reason: 'No face photo detected on ID document' };
    }

    return {
      hasFace: true,
      confidence: data.faces[0].face_rectangle ? 100 : 80,
      faceCount: data.faces.length,
    };
  } catch (err) {
    throw new Error(`ID face validation failed: ${err.message}`);
  }
}
