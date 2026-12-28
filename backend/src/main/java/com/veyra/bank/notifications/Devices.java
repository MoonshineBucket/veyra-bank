package com.veyra.bank.notifications;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.server.resource.authentication.BearerTokenAuthentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequiredArgsConstructor
public class Devices {

    // Only the documented push services may receive requests. No redirects, ports or arbitrary hosts.
    private static final Pattern WEB = Pattern.compile(
            "https://(fcm[.]googleapis[.]com/(fcm/send|wp)/|updates[.]push[.]services[.]mozilla[.]com/wpush/v[12]/"
            + "|web[.]push[.]apple[.]com/)[a-zA-Z0-9_:.=-]+");
    private static final Pattern EXPO = Pattern.compile("Expo(nent)?PushToken\\[[A-Za-z0-9_-]{8,200}\\]");

    private final JdbcClient jdbc;
    private final WebPushIdentity identity;

    public record Status(boolean enabled, String publicKey) {}
    record Registration(@NotBlank @Size(max = 2048) String endpoint) {}
    record Device(UUID sessionId, String endpoint) {}

    private UUID session(BearerTokenAuthentication auth) {
        return (UUID) auth.getTokenAttributes().get("sid");
    }

    public Status status(BearerTokenAuthentication auth) {
        boolean enabled = jdbc.sql("select exists(select 1 from push_device where session_id = ?)")
                .param(session(auth)).query(Boolean.class).single();
        return new Status(enabled, identity.publicKey());
    }

    @PutMapping("/api/v1/notifications/device")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void subscribe(BearerTokenAuthentication auth, @Valid @RequestBody Registration registration) {
        String endpoint = registration.endpoint();
        if (!WEB.matcher(endpoint).matches() && !EXPO.matcher(endpoint).matches())
            throw new ResponseStatusException(BAD_REQUEST, "unsupported_device");
        unsubscribe(auth);
        jdbc.sql("""
                insert into push_device (session_id, endpoint) values (?, ?)
                on conflict(endpoint) do update set session_id = excluded.session_id
                """).params(session(auth), endpoint).update();
    }

    @DeleteMapping("/api/v1/notifications/device")
    @ResponseStatus(NO_CONTENT)
    void unsubscribe(BearerTokenAuthentication auth) {
        jdbc.sql("delete from push_device where session_id = ?").param(session(auth)).update();
    }

    List<Device> active(UUID owner) {
        return jdbc.sql("""
                select session_id, endpoint from push_device join login_session using(session_id)
                where customer_id = ? and expires_at > now()
                """).param(owner).query(Device.class).list();
    }

    void retire(Device device) {
        jdbc.sql("delete from push_device where session_id = ? and endpoint = ?")
                .params(device.sessionId(), device.endpoint()).update();
    }
}
