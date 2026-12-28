package com.veyra.bank.transfer;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import com.veyra.bank.transfer.TransferController.Request;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

import static org.springframework.http.HttpStatus.*;

@Profile("demo")
@RestController
@RequiredArgsConstructor
public class Templates {

    private final JdbcClient jdbc;
    private final Customers customers;
    private final TransferService transfers;
    private final ApplicationEventPublisher events;

    public record Saved(UUID id, String title, String kind, UUID accountId, UUID destinationId,
                        String username, String amount) {}

    public List<Saved> list(UUID owner) {
        return jdbc.sql("""
                select id, title, kind, account_id, destination_id, username, amount::text as amount
                from transfer_template where owner_id = ? order by created_at desc
                """).param(owner).query(Saved.class).list();
    }

    record Draft(@NotBlank @Size(max = 40) String title, @Valid @NotNull Request order) {}

    @PutMapping("/api/v1/templates/{id}")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void save(Principal user, @PathVariable UUID id, @RequestBody @Valid Draft draft) {
        UUID owner = UUID.fromString(user.getName());
        customers.lockForRequest(owner);
        Request order = draft.order();
        var amount = transfers.validateTemplate(owner, order);
        String title = draft.title().strip();
        var existing = list(owner);
        if (existing.size() >= 20 && existing.stream().noneMatch(t -> t.id().equals(id))) {
            throw new ResponseStatusException(CONFLICT, "too_many_templates");
        }
        if (existing.stream().anyMatch(t -> !t.id().equals(id) && t.title().equalsIgnoreCase(title))) {
            throw new ResponseStatusException(CONFLICT, "duplicate_template");
        }
        var written = jdbc.sql("""
                insert into transfer_template (id, owner_id, title, kind, account_id, destination_id, username, amount)
                values (:id, :owner, :title, :kind, :source, :target, :login, :amount)
                on conflict (id) do update set title=excluded.title, kind=excluded.kind, account_id=excluded.account_id,
                    destination_id=excluded.destination_id, username=excluded.username, amount=excluded.amount
                where transfer_template.owner_id = excluded.owner_id
                """).param("id", id).param("owner", owner).param("title", title).param("kind", order.kind().name())
                .param("source", order.accountId()).param("target", order.destinationId())
                .param("login", order.username() == null ? null : order.username().toLowerCase(Locale.ROOT))
                .param("amount", amount).update();
        if (written == 0) throw new ResponseStatusException(NOT_FOUND, "template_not_found");
        events.publishEvent(new WalletChanged(owner));
    }

    @DeleteMapping("/api/v1/templates/{id}")
    @ResponseStatus(NO_CONTENT)
    @Transactional
    void delete(Principal user, @PathVariable UUID id) {
        UUID owner = UUID.fromString(user.getName());
        if (jdbc.sql("delete from transfer_template where owner_id = ? and id = ?").params(owner, id).update() == 0)
            throw new ResponseStatusException(NOT_FOUND, "template_not_found");
        events.publishEvent(new WalletChanged(owner));
    }
}
