package com.studentos.backend.service;

import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

@Service
public class DocumentParserService {

    public record ParsedDocumentPayload(
            String kind,
            String mimeType,
            String extractedText,
            byte[] binaryBytes
    ) {}

    private static final Pattern PARAGRAPH_PATTERN =
            Pattern.compile("<(?:w:p|a:p)(?:\\s[^>]*)?>([\\s\\S]*?)</(?:w:p|a:p)>");
    private static final Pattern TEXT_RUN_PATTERN =
            Pattern.compile("<(?:w:t|a:t)(?:\\s[^>]*)?>([\\s\\S]*?)</(?:w:t|a:t)>");
    private static final Pattern SLIDE_NAME_PATTERN =
            Pattern.compile("^ppt/slides/slide(\\d+)\\.xml$");

    public ParsedDocumentPayload parseUploadedDocument(
            byte[] bytes,
            String originalName,
            String rawMimeType
    ) throws IOException {
        String lower = originalName == null ? "" : originalName.toLowerCase(Locale.ROOT);
        String mimeType = rawMimeType == null ? "" : rawMimeType.toLowerCase(Locale.ROOT);

        if ("application/pdf".equals(mimeType) || lower.endsWith(".pdf")) {
            return new ParsedDocumentPayload("inline_multimodal", "application/pdf", "", bytes);
        }

        if (mimeType.startsWith("image/")
                || lower.endsWith(".png")
                || lower.endsWith(".jpg")
                || lower.endsWith(".jpeg")
                || lower.endsWith(".webp")) {
            String resolved = mimeType.startsWith("image/")
                    ? mimeType
                    : lower.endsWith(".png")
                    ? "image/png"
                    : lower.endsWith(".webp")
                    ? "image/webp"
                    : "image/jpeg";
            return new ParsedDocumentPayload("inline_multimodal", resolved, "", bytes);
        }

        if (lower.endsWith(".docx")
                || "application/vnd.openxmlformats-officedocument.wordprocessingml.document".equals(mimeType)) {
            String docXml = readZipEntryText(bytes, "word/document.xml");
            if (docXml == null) {
                throw new IllegalArgumentException("Could not read text content from this Word (.docx) file.");
            }
            String extracted = extractXmlTextRuns(docXml);
            return new ParsedDocumentPayload("text", "text/plain", truncate(extracted, 95000), null);
        }

        if (lower.endsWith(".pptx")
                || "application/vnd.openxmlformats-officedocument.presentationml.presentation".equals(mimeType)) {
            List<SlideXml> slides = readPptxSlides(bytes);
            if (slides.isEmpty()) {
                throw new IllegalArgumentException("No slides found inside this PowerPoint (.pptx) file.");
            }
            slides.sort(Comparator.comparingInt(SlideXml::slideNumber));
            StringBuilder sb = new StringBuilder();
            for (SlideXml slide : slides) {
                String text = extractXmlTextRuns(slide.xml());
                if (!text.isBlank()) {
                    if (!sb.isEmpty()) {
                        sb.append("\n\n");
                    }
                    sb.append("[Slide ").append(slide.slideNumber()).append("]\n").append(text);
                }
            }
            return new ParsedDocumentPayload("text", "text/plain", truncate(sb.toString(), 95000), null);
        }

        String plainText = new String(bytes, StandardCharsets.UTF_8).replace("\0", "");
        if (plainText.trim().isEmpty()) {
            throw new IllegalArgumentException(
                    "The uploaded file appears empty or uses an unsupported legacy binary format (.doc/.ppt). Please convert to .pdf, .docx, .pptx, .txt, or image."
            );
        }
        return new ParsedDocumentPayload("text", "text/plain", truncate(plainText, 95000), null);
    }

    private record SlideXml(int slideNumber, String xml) {}

    private String readZipEntryText(byte[] zipBytes, String targetEntry) throws IOException {
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                if (targetEntry.equals(entry.getName())) {
                    return readAllString(zis);
                }
            }
        }
        return null;
    }

    private List<SlideXml> readPptxSlides(byte[] zipBytes) throws IOException {
        List<SlideXml> slides = new ArrayList<>();
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                Matcher matcher = SLIDE_NAME_PATTERN.matcher(entry.getName());
                if (matcher.matches()) {
                    int num = Integer.parseInt(matcher.group(1));
                    slides.add(new SlideXml(num, readAllString(zis)));
                }
            }
        }
        return slides;
    }

    private String readAllString(ZipInputStream zis) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = zis.read(buffer)) != -1) {
            baos.write(buffer, 0, read);
        }
        return baos.toString(StandardCharsets.UTF_8);
    }

    private String extractXmlTextRuns(String xml) {
        List<String> paragraphs = new ArrayList<>();
        Matcher pMatcher = PARAGRAPH_PATTERN.matcher(xml);
        while (pMatcher.find()) {
            String block = pMatcher.group(1);
            StringBuilder line = new StringBuilder();
            Matcher tMatcher = TEXT_RUN_PATTERN.matcher(block);
            while (tMatcher.find()) {
                line.append(decodeXmlEntities(tMatcher.group(1)));
            }
            String trimmed = line.toString().trim();
            if (!trimmed.isEmpty()) {
                paragraphs.add(trimmed);
            }
        }
        if (!paragraphs.isEmpty()) {
            return String.join("\n", paragraphs);
        }

        StringBuilder fallback = new StringBuilder();
        Matcher tMatcher = TEXT_RUN_PATTERN.matcher(xml);
        while (tMatcher.find()) {
            if (!fallback.isEmpty()) {
                fallback.append(' ');
            }
            fallback.append(decodeXmlEntities(tMatcher.group(1)));
        }
        return fallback.toString().trim();
    }

    private String decodeXmlEntities(String input) {
        return input
                .replace("&amp;", "&")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&apos;", "'");
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
