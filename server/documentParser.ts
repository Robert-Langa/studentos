import JSZip from 'jszip';

export interface ParsedDocumentPayload {
  kind: 'inline_multimodal' | 'text';
  mimeType: string;
  extractedText: string;
  base64Data?: string;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractXmlTextRuns(xml: string): string {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<w:p[\s>][\s\S]*?<\/w:p>|<a:p[\s>][\s\S]*?<\/a:p>/g);
  if (pMatches && pMatches.length > 0) {
    for (const p of pMatches) {
      const texts = Array.from(p.matchAll(/<(?:w:t|a:t)[^>]*>([\s\S]*?)<\/(?:w:t|a:t)>/g))
        .map((m) => decodeXmlEntities(m[1]))
        .join('');
      if (texts.trim()) {
        paragraphs.push(texts.trim());
      }
    }
    return paragraphs.join('\n');
  }

  return Array.from(xml.matchAll(/<(?:w:t|a:t)[^>]*>([\s\S]*?)<\/(?:w:t|a:t)>/g))
    .map((m) => decodeXmlEntities(m[1]))
    .join(' ')
    .trim();
}

export async function parseUploadedDocument(
  buffer: Buffer,
  originalName: string,
  mimeType: string
): Promise<ParsedDocumentPayload> {
  const lower = originalName.toLowerCase();

  if (mimeType === 'application/pdf' || lower.endsWith('.pdf')) {
    return {
      kind: 'inline_multimodal',
      mimeType: 'application/pdf',
      extractedText: '',
      base64Data: buffer.toString('base64'),
    };
  }

  if (
    mimeType.startsWith('image/') ||
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp')
  ) {
    const resolvedMime = mimeType.startsWith('image/')
      ? mimeType
      : lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
      ? 'image/webp'
      : 'image/jpeg';

    return {
      kind: 'inline_multimodal',
      mimeType: resolvedMime,
      extractedText: '',
      base64Data: buffer.toString('base64'),
    };
  }

  if (
    lower.endsWith('.docx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = await zip.file('word/document.xml')?.async('string');
    if (!docXml) {
      throw new Error('Could not read text content from this Word (.docx) file.');
    }
    const text = extractXmlTextRuns(docXml);
    return {
      kind: 'text',
      mimeType: 'text/plain',
      extractedText: text.slice(0, 95000),
    };
  }

  if (
    lower.endsWith('.pptx') ||
    mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ) {
    const zip = await JSZip.loadAsync(buffer);
    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => {
        const numA = Number(a.match(/slide(\d+)\.xml/)?.[1] || 0);
        const numB = Number(b.match(/slide(\d+)\.xml/)?.[1] || 0);
        return numA - numB;
      });

    if (slideFiles.length === 0) {
      throw new Error('No slides found inside this PowerPoint (.pptx) file.');
    }

    const slideBlocks: string[] = [];
    for (const slidePath of slideFiles) {
      const slideNum = slidePath.match(/slide(\d+)\.xml/)?.[1] || '?';
      const xml = await zip.file(slidePath)?.async('string');
      if (xml) {
        const text = extractXmlTextRuns(xml);
        if (text) {
          slideBlocks.push(`[Slide ${slideNum}]\n${text}`);
        }
      }
    }

    return {
      kind: 'text',
      mimeType: 'text/plain',
      extractedText: slideBlocks.join('\n\n').slice(0, 95000),
    };
  }

  // Plain text, markdown, CSV, code, JSON, etc.
  const textContent = buffer.toString('utf8').replace(/\0/g, '');
  if (!textContent.trim()) {
    throw new Error('The uploaded file appears empty or uses an unsupported legacy binary format (.doc/.ppt). Please convert to .pdf, .docx, .pptx, .txt, or image.');
  }

  return {
    kind: 'text',
    mimeType: 'text/plain',
    extractedText: textContent.slice(0, 95000),
  };
}
