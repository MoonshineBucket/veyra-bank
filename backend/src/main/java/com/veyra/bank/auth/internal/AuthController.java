package com.veyra.bank.auth.internal;

import com.veyra.bank.auth.CustomerCreated;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.authentication.BearerTokenAuthentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
class AuthController {

    private final JdbcClient jdbc;
    private final PasswordEncoder passwords;
    private final Sessions sessions;
    private final ApplicationEventPublisher events;

    @PostMapping("/demo")
    @Transactional
    Token demo() {
        return create(null, null, "Анна");
    }

    @PostMapping("/register")
    @Transactional
    Token register(@Valid @RequestBody Credentials credentials) {
        return create(credentials.login(), passwords.encode(credentials.checkedPassword()), credentials.login());
    }

    private Token create(String username, String hash, String displayName) {
        var id = UUID.randomUUID();
        int count = jdbc.sql("""
                insert into customer (id, username, password_hash, display_name)
                values (:id, :username, :hash, :displayName) on conflict (username) do nothing
                """).param("id", id).param("username", username).param("hash", hash)
                .param("displayName", displayName).update();
        if (count == 0) throw new ResponseStatusException(CONFLICT, "username_taken");
        // Account provisioning completes in this transaction before a token can be returned.
        events.publishEvent(new CustomerCreated(id));
        return new Token(sessions.issue(id));
    }

    @PostMapping("/login")
    Token login(@Valid @RequestBody Credentials credentials) {
        var match = jdbc.sql("select id, password_hash from customer where username = ?")
                .param(credentials.login())
                .query((rs, row) -> new Login(rs.getObject("id", UUID.class), rs.getString("password_hash")))
                .optional();
        String password = credentials.checkedPassword();
        var user = match.orElseGet(() -> new Login(null, passwords.encode(password)));
        if (user.id() == null || !passwords.matches(password, user.hash())) {
            throw new ResponseStatusException(UNAUTHORIZED, "invalid_credentials");
        }
        return new Token(sessions.issue(user.id()));
    }

    @PostMapping("/logout")
    @ResponseStatus(NO_CONTENT)
    void logout(BearerTokenAuthentication auth) {
        sessions.revoke(auth.getToken().getTokenValue());
    }

    record Credentials(@NotBlank @Pattern(regexp = "[A-Za-z][A-Za-z0-9_]{2,23}") String username,
                       @NotBlank @Size(min = 8, max = 72) String password) {
        String login() {
            return username.toLowerCase(Locale.ROOT);
        }

        String checkedPassword() {
            if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
                throw new ResponseStatusException(BAD_REQUEST, "password_too_long");
            }
            return password;
        }
    }

    private record Login(UUID id, String hash) {}
    record Token(String token) {}
}
