package com.studentos.backend.security;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.Signature;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Component
public class FirebaseTokenVerifier {

    private static final String CERTS_URL =
            "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
    private static final Pattern UID_PATTERN = Pattern.compile("^[a-zA-Z0-9_-]{1,128}$");
    private static final Pattern MAX_AGE_PATTERN = Pattern.compile("max-age=(\\d+)");

    private final String firebaseProjectId;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    private volatile Map<String, String> cachedCerts = new ConcurrentHashMap<>();
    private volatile long certsExpiresAtMillis = 0L;

    public FirebaseTokenVerifier(String firebaseProjectId, ObjectMapper objectMapper) {
        this.firebaseProjectId = firebaseProjectId;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public AuthenticatedUser verifyIdToken(String idToken) throws Exception {
        if (firebaseProjectId == null || firebaseProjectId.isBlank()) {
            throw new IllegalStateException("Firebase project configuration missing on server.");
        }

        String[] parts = idToken.split("\\.");
        if (parts.length != 3) {
            throw new IllegalArgumentException("Invalid token format.");
        }

        String headerJson = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8);
        String payloadJson = new String(Base64.getUrlDecoder().decode(parts[1]), StandardCharsets.UTF_8);

        JsonNode header = objectMapper.readTree(headerJson);
        JsonNode payload = objectMapper.readTree(payloadJson);

        String alg = header.path("alg").asText("");
        String kid = header.path("kid").asText("");
        if (!"RS256".equals(alg) || kid.isBlank()) {
            throw new IllegalArgumentException("Invalid token algorithm or key ID.");
        }

        Map<String, String> certs = getFirebasePublicCerts();
        String pem = certs.get(kid);
        if (pem == null || pem.isBlank()) {
            throw new IllegalArgumentException("Unknown token signing key.");
        }

        CertificateFactory cf = CertificateFactory.getInstance("X.509");
        X509Certificate cert = (X509Certificate) cf.generateCertificate(
                new ByteArrayInputStream(pem.getBytes(StandardCharsets.UTF_8))
        );

        Signature sig = Signature.getInstance("SHA256withRSA");
        sig.initVerify(cert.getPublicKey());
        sig.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));

        byte[] signatureBytes = Base64.getUrlDecoder().decode(parts[2]);
        if (!sig.verify(signatureBytes)) {
            throw new IllegalArgumentException("Invalid token signature.");
        }

        long nowSeconds = Instant.now().getEpochSecond();
        long exp = payload.path("exp").asLong(0);
        if (exp <= nowSeconds) {
            throw new IllegalArgumentException("Token expired.");
        }

        String aud = payload.path("aud").asText("");
        if (!firebaseProjectId.equals(aud)) {
            throw new IllegalArgumentException("Invalid token audience.");
        }

        String iss = payload.path("iss").asText("");
        if (!("https://securetoken.google.com/" + firebaseProjectId).equals(iss)) {
            throw new IllegalArgumentException("Invalid token issuer.");
        }

        String sub = payload.path("sub").asText("");
        if (!UID_PATTERN.matcher(sub).matches()) {
            throw new IllegalArgumentException("Invalid user subject.");
        }

        return new AuthenticatedUser(
                sub,
                payload.path("email").asText(""),
                payload.path("email_verified").asBoolean(false)
        );
    }

    private synchronized Map<String, String> getFirebasePublicCerts() throws Exception {
        long now = System.currentTimeMillis();
        if (now < certsExpiresAtMillis && !cachedCerts.isEmpty()) {
            return cachedCerts;
        }

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(CERTS_URL))
                .timeout(Duration.ofSeconds(10))
                .GET()
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Failed to fetch Firebase public keys: " + response.statusCode());
        }

        long maxAgeSeconds = 3600L;
        String cacheControl = response.headers().firstValue("cache-control").orElse("");
        Matcher matcher = MAX_AGE_PATTERN.matcher(cacheControl);
        if (matcher.find()) {
            maxAgeSeconds = Long.parseLong(matcher.group(1));
        }

        Map<String, String> parsed = objectMapper.readValue(response.body(), new TypeReference<>() {});
        cachedCerts = new ConcurrentHashMap<>(parsed);
        certsExpiresAtMillis = now + (maxAgeSeconds * 1000L);
        return cachedCerts;
    }
}
