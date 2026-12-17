package com.studentos.backend.controller;

import com.studentos.backend.model.ApiDtos.DocumentAnalysisResponse;
import com.studentos.backend.security.AuthenticatedUser;
import com.studentos.backend.security.FirebaseAuthFilter;
import com.studentos.backend.service.DocumentParserService;
import com.studentos.backend.service.FileStorageService;
import com.studentos.backend.service.GeminiAiService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/documents")
public class DocumentController {

    private final FileStorageService storageService;
    private final DocumentParserService parserService;
    private final GeminiAiService aiService;

    public DocumentController(
            FileStorageService storageService,
            DocumentParserService parserService,
            GeminiAiService aiService
    ) {
        this.storageService = storageService;
        this.parserService = parserService;
        this.aiService = aiService;
    }

    @PostMapping(value = "/analyze", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<?> analyzeDocument(
            HttpServletRequest request,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "courseName", defaultValue = "Course") String courseName,
            @RequestParam(value = "courseCode", defaultValue = "") String courseCode,
            @RequestParam(value = "docCategory", defaultValue = "other") String docCategory
    ) throws Exception {
        AuthenticatedUser user = (AuthenticatedUser) request.getAttribute(FirebaseAuthFilter.USER_ATTRIBUTE);
        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("error", "Unauthorized"));
        }
        if (file == null || file.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "No file uploaded."));
        }

        String originalName = file.getOriginalFilename() == null ? "document" : file.getOriginalFilename();
        String documentId = "doc_" + UUID.randomUUID().toString().replace("-", "").substring(0, 20);
        String safeOriginal = storageService.sanitizeFileName(originalName);
        String storedFileName = documentId + "_" + safeOriginal;

        byte[] fileBytes = file.getBytes();
        storageService.saveUserFile(user.uid(), storedFileName, fileBytes);

        String contentType = file.getContentType() == null ? "application/octet-stream" : file.getContentType();
        var parsed = parserService.parseUploadedDocument(fileBytes, originalName, contentType);
        var analysis = aiService.analyzeAcademicDocument(
                originalName,
                truncate(courseName, 180),
                truncate(courseCode, 40),
                truncate(docCategory, 40),
                parsed
        );

        return ResponseEntity.ok(new DocumentAnalysisResponse(
                documentId,
                user.uid() + "/" + storedFileName,
                originalName,
                contentType,
                file.getSize(),
                analysis.extractedTextExcerpt(),
                analysis.summary(),
                analysis.keyConcepts(),
                analysis.extractedDeadlines(),
                analysis.gradingBreakdown(),
                analysis.requirements(),
                analysis.missingOrUnclear()
        ));
    }

    @GetMapping("/file/{userId}/{fileName}")
    public ResponseEntity<?> downloadFile(
            HttpServletRequest request,
            @PathVariable String userId,
            @PathVariable String fileName
    ) {
        AuthenticatedUser user = (AuthenticatedUser) request.getAttribute(FirebaseAuthFilter.USER_ATTRIBUTE);
        if (user == null || !user.uid().equals(userId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Access denied to this document."));
        }
        Path filePath = storageService.resolveUserUploadPath(userId, fileName);
        if (!Files.exists(filePath)) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Document file not found on server."));
        }
        Resource resource = new FileSystemResource(filePath);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filePath.getFileName() + "\"")
                .body(resource);
    }

    @DeleteMapping("/file/{userId}/{fileName}")
    public ResponseEntity<?> deleteFile(
            HttpServletRequest request,
            @PathVariable String userId,
            @PathVariable String fileName
    ) throws Exception {
        AuthenticatedUser user = (AuthenticatedUser) request.getAttribute(FirebaseAuthFilter.USER_ATTRIBUTE);
        if (user == null || !user.uid().equals(userId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Access denied."));
        }
        storageService.deleteUserFile(userId, fileName);
        return ResponseEntity.ok(Map.of("deleted", true));
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max);
    }
}
