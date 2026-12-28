package com.veyra.bank.notifications;

import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequiredArgsConstructor
public class Inbox {

    private final JdbcClient jdbc;
    private final ApplicationEventPublisher events;

    public record Notice(UUID id, String title, String amount, String currency, OffsetDateTime createdAt, boolean seen) {}

    public List<Notice> latest(UUID owner) {
        return jdbc.sql("""
                select id, title, amount::text as amount, currency, created_at, seen from wallet_notice
                where owner_id = ? order by created_at desc limit 50
                """).param(owner).query(Notice.class).list();
    }

    @EventListener
    void recordNotice(WalletChanged event) {
        if (event.notice() == null) return;
        jdbc.sql("""
                insert into wallet_notice (owner_id, title, amount, currency)
                values (:owner, :title, :amount, :currency)
                """).param("owner", event.owner()).param("title", event.notice())
                .param("amount", event.amount()).param("currency", event.currency()).update();
    }

    record Read(@NotEmpty @Size(max = 50) List<UUID> ids) {}

    @PutMapping("/api/v1/notifications/read")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void mark(Principal user, @Valid @RequestBody Read request) {
        var owner = UUID.fromString(user.getName());
        int count = jdbc.sql("""
                update wallet_notice set seen = true where owner_id = :owner and id in (:ids) and not seen
                """).param("owner", owner).param("ids", request.ids()).update();
        if (count > 0) events.publishEvent(new WalletChanged(owner));
    }
}
