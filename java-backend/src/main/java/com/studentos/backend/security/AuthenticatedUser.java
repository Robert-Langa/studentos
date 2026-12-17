package com.studentos.backend.security;

public record AuthenticatedUser(
        String uid,
        String email,
        boolean emailVerified
) {}
