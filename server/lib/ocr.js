import { config } from '../config.js';

// Extracts name/address/flat-number hints from a society verification
// document (utility bill / rent agreement). Uses Google Cloud Vision's REST
// API with a plain API key (no service-account/gRPC SDK) when configured;
// otherwise returns a "manual" result so the doc still goes to committee
// review, just without pre-filled OCR hints (spec §3.2 Method B).
export async function runOcr(buffer, mimeType) {
  if (!config.ocr.googleVisionApiKey) {
    return { provider: 'manual', confidence: null, raw_text: null };
  }

  const res = await fetch(`https://vision.googleapis.com/v1/images:annotate?key=${config.ocr.googleVisionApiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [{
        image: { content: buffer.toString('base64') },
        features: [{ type: 'TEXT_DETECTION' }]
      }]
    })
  });

  if (!res.ok) {
    console.error('[ocr] Vision API error', res.status, await res.text());
    return { provider: 'google_vision', confidence: null, raw_text: null, error: true };
  }

  const json = await res.json();
  const text = json.responses?.[0]?.fullTextAnnotation?.text || '';
  return {
    provider: 'google_vision',
    raw_text: text,
    confidence: text ? 0.7 : null,
    // Naive heuristic extraction; committee always makes the final call (spec §3.2).
    extracted_flat: (text.match(/\b[A-Z]?-?\d{1,4}\b/) || [])[0] || null
  };
}
