package com.studentos.backend.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Map;

@Component
public class FirebaseAuthFilter extends OncePerRequestFilter {

    public static final String USER_ATTRIBUTE = "studentos.authenticatedUser";

    private final FirebaseTokenVerifier tokenVerifier;
    private final ObjectMapper objectMapper;

    public FirebaseAuthFilter(FirebaseTokenVerifier tokenVerifier, ObjectMapper objectMapper) {
        this.tokenVerifier = tokenVerifier;
        this.objectMapper = objectMapper;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return "OPTIONS".equalsIgnoreCase(request.getMethod())
                || "/api/health".equals(path)
                || !path.startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");
        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Authentication required. Please sign in.");
            return;
        }

        String token = authHeader.substring("Bearer ".length()).trim();
        if (token.isEmpty()) {
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, "Missing authentication token.");
            return;
        }

        try {
            AuthenticatedUser user = tokenVerifier.verifyIdToken(token);
            if (!user.emailVerified()) {
                writeError(response, HttpServletResponse.SC_FORBIDDEN, "Please verify your email address before continuing.");
                return;
            }
            request.setAttribute(USER_ATTRIBUTE, user);
            filterChain.doFilter(request, response);
        } catch (Exception ex) {
            String msg = ex.getMessage() != null ? ex.getMessage() : "Authentication failed.";
            writeError(response, HttpServletResponse.SC_UNAUTHORIZED, msg);
        }
    }

    private void writeError(HttpServletResponse response, int status, String message) throws IOException {
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getWriter(), Map.of("error", message));
    }
}
