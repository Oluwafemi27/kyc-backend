import fetch from 'node-fetch';

const VISION_API_URL = 'https://vision.googleapis.com/v1/images:annotate';

async function extractRawText(imageBuffer) {
  const base64Image = imageBuffer.toString('base64');
  const response = await fetch(
    `${VISION_API_URL}?key=${process.env.GOOGLE_CLOUD_VISION_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [{
          image: { content: base64Image },
          features: [{ type: 'DOCUMENT_TEXT_DETECTION', maxResults: 1 }],
        }],
      }),
    }
  );
  if (!response.ok) throw new Error(`Vision API error: ${response.status}`);
  const data = await response.json();
  const text = data.responses?.[0]?.fullTextAnnotation?.text;
  if (!text) throw new Error('No text detected in document');
  return text;
}

function calculateAge(dateStr) {
  if (!dateStr) return null;
  try {
    let date;
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateStr)) {
      const [dd, mm, yyyy] = dateStr.split('/');
      date = new Date(`${yyyy}-${mm}-${dd}`);
    } else { date = new Date(dateStr); }
    if (isNaN(date)) return null;
    return Math.floor((Date.now() - date.getTime()) / (1000*60*60*24*365.25));
  } catch { return null; }
}

function parseFields(rawText) {
  const result = {
    rawText,
    documentType: 'UNKNOWN',
    fullName: null, firstName: null, lastName: null,
    dateOfBirth: null, expiryDate: null,
    documentNumber: null, nationality: null,
    gender: null, parsedAge: null, isExpired: null,
  };

  const text = rawText.toUpperCase();
  if (text.includes('PASSPORT')) result.documentType = 'PASSPORT';
  else if (text.includes('DRIVER') || text.includes('DRIVING')) result.documentType = 'DRIVERS_LICENSE';
  else if (text.includes('NATIONAL') || text.includes('IDENTITY')) result.documentType = 'NATIONAL_ID';

  const nameMatch = rawText.match(/(?:name|surname)[:\s]+([A-Z][a-zA-Z\s]{2,40})/i);
  if (nameMatch) result.fullName = nameMatch[1].trim();

  const dobMatch = rawText.match(/(?:birth|dob|born)[:\s]+(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4})/i)
    || rawText.match(/\b(\d{2}[\/-]\d{2}[\/-]\d{4})\b/);
  if (dobMatch) {
    result.dateOfBirth = dobMatch[1];
    result.parsedAge = calculateAge(dobMatch[1]);
  }

  const expMatch = rawText.match(/(?:expir|exp|valid until)[:\s]+(\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4})/i);
  if (expMatch) {
    result.expiryDate = expMatch[1];
    try {
      const [dd, mm, yyyy] = expMatch[1].split(/[\/-]/);
      result.isExpired = new Date(`${yyyy}-${mm}-${dd}`) < new Date();
    } catch {}
  }

  const docMatch = rawText.match(/(?:no|number|doc)[.:\s#]+([A-Z0-9]{6,15})/i);
  if (docMatch) result.documentNumber = docMatch[1];

  const natMatch = rawText.match(/(?:nationality|country)[:\s]+([A-Z][a-zA-Z]{2,30})/i);
  if (natMatch) result.nationality = natMatch[1];

  const genderMatch = rawText.match(/(?:sex|gender)[:\s]+(M|F|Male|Female)/i);
  if (genderMatch) result.gender = genderMatch[1].toUpperCase();

  return result;
}

function calcConfidence(fields) {
  let score = 0;
  if (fields.fullName) score += 25;
  if (fields.dateOfBirth) score += 25;
  if (fields.documentNumber) score += 20;
  if (fields.expiryDate) score += 15;
  if (fields.documentType !== 'UNKNOWN') score += 10;
  if (fields.nationality) score += 5;
  return score;
}

export async function extractDocumentData(imageBuffer) {
  const rawText = await extractRawText(imageBuffer);
  const fields = parseFields(rawText);
  return { ...fields, confidence: calcConfidence(fields) };
}
