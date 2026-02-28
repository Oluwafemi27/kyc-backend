export function makeKYCDecision(ocr, faceMatch, liveness, options = {}) {
  const { minAge = 18 } = options;
  const flags = [];

  const ocrScore = ocr.confidence ?? 0;
  const docScore = ocr.isExpired ? 0 : ocr.documentType === 'UNKNOWN' ? 70 : 100;
  const livenessScore = liveness.livenessScore ?? (liveness.isLive ? 100 : 0);
  const faceScore = faceMatch.similarity ?? (faceMatch.isMatch ? 90 : 0);

  if (ocr.isExpired) flags.push({
    code: 'EXPIRED',
    severity: 'critical',
    message: 'ID document expired'
  });

  if (!liveness.isLive) flags.push({
    code: 'LIVENESS_FAILED',
    severity: 'critical',
    message: liveness.reason
  });

  if (!faceMatch.isMatch) flags.push({
    code: 'FACE_MISMATCH',
    severity: 'critical',
    message: faceMatch.reason
  });

  let ageScore = 100;
  const age = ocr.parsedAge;

  if (age === null) {
    ageScore = 50;
    flags.push({
      code: 'AGE_UNVERIFIED',
      severity: 'warning',
      message: 'Could not extract date of birth from document'
    });
  } else if (age < minAge) {
    ageScore = 0;
    flags.push({
      code: 'UNDERAGE',
      severity: 'critical',
      message: `User is ${age} years old, minimum is ${minAge}`
    });
  }

  const overallScore = Math.round(
    (ocrScore * 0.20) +
    (docScore * 0.20) +
    (livenessScore * 0.25) +
    (faceScore * 0.25) +
    (ageScore * 0.10)
  );

  const criticals = flags.filter(f => f.severity === 'critical');
  let verdict, verdictMessage;

  if (criticals.length > 0) {
    verdict = 'REJECTED';
    verdictMessage = criticals.map(f => f.message).join('; ');
  } else if (overallScore >= 80) {
    verdict = 'APPROVED';
    verdictMessage = 'KYC verification passed successfully';
  } else if (overallScore >= 60) {
    verdict = 'REVIEW';
    verdictMessage = 'Requires manual review';
  } else {
    verdict = 'REJECTED';
    verdictMessage = 'Overall confidence score too low';
  }

  return {
    verdict,
    overallScore,
    verdictMessage,
    flags,
    details: {
      ocr: {
        score: ocrScore,
        name: ocr.fullName,
        dob: ocr.dateOfBirth,
        docType: ocr.documentType,
        docNumber: ocr.documentNumber,
        expiry: ocr.expiryDate,
        nationality: ocr.nationality,
      },
      document: {
        score: docScore,
        type: ocr.documentType,
        isExpired: ocr.isExpired,
      },
      liveness: {
        score: livenessScore,
        passed: liveness.isLive,
        signals: liveness.signals,
        faceQuality: liveness.faceQuality,
      },
      faceMatch: {
        score: faceScore,
        passed: faceMatch.isMatch,
        similarity: faceMatch.similarity,
        reason: faceMatch.reason,
      },
      age: {
        score: ageScore,
        extractedAge: age,
        verified: age !== null && age >= minAge,
        facialEstimate: liveness.ageRange
          ? `${liveness.ageRange.Low}-${liveness.ageRange.High}`
          : null,
      },
    },
    metadata: {
      processedAt: new Date().toISOString(),
      minAgeRequired: minAge,
      scoreBreakdown: {
        ocr: ocrScore,
        document: docScore,
        liveness: livenessScore,
        faceMatch: faceScore,
        age: ageScore,
      },
    },
  };
}
