package com.studentos.backend.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Pattern;

@Service
public class FileStorageService {

    private static final Pattern SAFE_UID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{1,128}$");

    private final Path uploadsRoot;

    public FileStorageService(@Value("${studentos.uploads-dir:uploads}") String uploadsDir) throws IOException {
        this.uploadsRoot = Path.of(uploadsDir).toAbsolutePath().normalize();
        Files.createDirectories(this.uploadsRoot);
    }

    public String sanitizeFileName(String name) {
        String base = Path.of(name == null || name.isBlank() ? "document" : name).getFileName().toString();
        String cleaned = base.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (cleaned.length() > 120) {
            cleaned = cleaned.substring(0, 120);
        }
        return cleaned.isEmpty() ? "document" : cleaned;
    }

    public Path resolveUserUploadPath(String userId, String storedFileName) {
        if (userId == null || !SAFE_UID_PATTERN.matcher(userId).matches()) {
            throw new IllegalArgumentException("Invalid user path.");
        }
        Path userDir = uploadsRoot.resolve(userId).normalize();
        if (!userDir.startsWith(uploadsRoot)) {
            throw new IllegalArgumentException("Invalid user directory.");
        }
        String safeName = sanitizeFileName(storedFileName);
        Path resolved = userDir.resolve(safeName).normalize();
        if (!resolved.startsWith(userDir)) {
            throw new IllegalArgumentException("Invalid file path.");
        }
        return resolved;
    }

    public void saveUserFile(String userId, String storedFileName, byte[] data) throws IOException {
        Path dest = resolveUserUploadPath(userId, storedFileName);
        Files.createDirectories(dest.getParent());
        Files.write(dest, data);
    }

    public void deleteUserFile(String userId, String storedFileName) throws IOException {
        Path dest = resolveUserUploadPath(userId, storedFileName);
        Files.deleteIfExists(dest);
    }
}
