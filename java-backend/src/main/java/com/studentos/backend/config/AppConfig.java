package com.studentos.backend.config;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.genai.Client;
import com.google.genai.types.HttpOptions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Map;

@Configuration
public class AppConfig implements WebMvcConfigurer {

    @Value("${studentos.cors-allowed-origins:http://localhost:3000,http://localhost:5173}")
    private String allowedOrigins;

    @Value("${studentos.firebase-config-path:../firebase-applet-config.json}")
    private String firebaseConfigPath;

    @Value("${studentos.firebase-project-id:}")
    private String firebaseProjectIdOverride;

    @Value("${studentos.gemini-api-key:}")
    private String geminiApiKey;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        String[] origins = Arrays.stream(allowedOrigins.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toArray(String[]::new);

        registry.addMapping("/api/**")
                .allowedOrigins(origins)
                .allowedMethods("GET", "POST", "DELETE", "OPTIONS")
                .allowedHeaders("Authorization", "Content-Type");
    }

    @Bean
    public String firebaseProjectId(ObjectMapper objectMapper) {
        if (firebaseProjectIdOverride != null && !firebaseProjectIdOverride.isBlank()) {
            return firebaseProjectIdOverride.trim();
        }
        try {
            Path path = Path.of(firebaseConfigPath).toAbsolutePath().normalize();
            if (Files.exists(path)) {
                JsonNode root = objectMapper.readTree(Files.readString(path));
                String projectId = root.path("projectId").asText("");
                if (!projectId.isBlank()) {
                    return projectId;
                }
            }
        } catch (Exception ignored) {
            // Fall through to empty string if config file is unavailable
        }
        return "";
    }

    @Bean
    public Client geminiClient() {
        String key = geminiApiKey != null && !geminiApiKey.isBlank()
                ? geminiApiKey.trim()
                : System.getenv("GEMINI_API_KEY");

        HttpOptions httpOptions = HttpOptions.builder()
                .headers(Map.of("User-Agent", "aistudio-build"))
                .build();

        Client.Builder builder = Client.builder().httpOptions(httpOptions);
        if (key != null && !key.isBlank()) {
            builder.apiKey(key);
        }
        return builder.build();
    }
}
