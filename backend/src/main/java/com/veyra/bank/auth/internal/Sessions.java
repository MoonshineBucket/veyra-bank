package com.veyra.bank.auth.internal;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.core.DefaultOAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.core.OAuth2AuthenticatedPrincipal;
import org.springframework.security.oauth2.server.resource.introspection.BadOpaqueTokenException;
import org.springframework.security.oauth2.server.resource.introspection.OpaqueTokenIntrospector;
import org.springframework.stereotype.Service;
import org.springframework.security.core.authority.SimpleGrantedAuthority;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
class Sessions implements OpaqueTokenIntrospector {

    private final JdbcClient jdbc;
    private final SecureRandom random = new SecureRandom();

    String issue(UUID customerId) {
        var bytes = new byte[32];
        random.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        jdbc.sql("""
                insert into login_session (token_hash, customer_id, expires_at)
                values (?, ?, now() + interval '12 hours')
                """).params(digest(token), customerId).update();
        return token;
    }

    @Override
    public OAuth2AuthenticatedPrincipal introspect(String token) {
        var session = jdbc.sql("""
                select customer_id, session_id, is_admin as admin from login_session s
                join customer c on c.id=s.customer_id where token_hash = ? and expires_at > now()
                """).param(digest(token)).query(Login.class).optional()
                .orElseThrow(() -> new BadOpaqueTokenException("Invalid or expired session"));
        String owner = session.customerId().toString();
        return new DefaultOAuth2AuthenticatedPrincipal(owner,
                Map.of("sub", owner, "sid", session.sessionId()), session.admin()
                ? List.of(new SimpleGrantedAuthority("ROLE_ADMIN")) : List.of());
    }

    private record Login(UUID customerId, UUID sessionId, boolean admin) {}

    void revoke(String token) {
        jdbc.sql("delete from login_session where token_hash = ?").param(digest(token)).update();
    }

    private static byte[] digest(String token) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
