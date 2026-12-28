package com.veyra.bank.live;

import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

import java.io.IOException;
import java.security.Principal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Profile("demo")
@RestController
class WalletSocket extends TextWebSocketHandler implements HandshakeInterceptor {

    private record Ticket(UUID owner, Instant expiry) {}

    private final Map<String, Ticket> tickets = new ConcurrentHashMap<>();
    private final Map<WebSocketSession, UUID> subscribers = new ConcurrentHashMap<>();

    @PostMapping("/api/v1/live-ticket")
    Map<String, String> issue(Principal principal) {
        Instant now = Instant.now();
        tickets.values().removeIf(t -> !t.expiry().isAfter(now));
        String value = UUID.randomUUID().toString();
        tickets.put(value, new Ticket(UUID.fromString(principal.getName()), now.plusSeconds(20)));
        return Map.of("ticket", value);
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler handler, Map<String, Object> attributes) {
        String value = UriComponentsBuilder.fromUri(request.getURI()).build().getQueryParams().getFirst("ticket");
        Ticket ticket = value == null ? null : tickets.remove(value);
        if (ticket == null || !ticket.expiry().isAfter(Instant.now())) {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        }
        attributes.put("owner", ticket.owner());
        return true;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler handler, Exception error) {}

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        subscribers.put(session, (UUID) session.getAttributes().get("owner"));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        subscribers.remove(session);
    }

    // Only invalidate the authenticated owner's view. No credentials, balances or details on the socket.
    @TransactionalEventListener
    public void afterCommit(WalletChanged event) {
        subscribers.forEach((session, owner) -> {
            if (!event.owner().equals(owner)) return;
            try {
                synchronized (session) {
                    if (session.isOpen()) session.sendMessage(new TextMessage("wallet.changed"));
                }
            } catch (IOException | IllegalStateException failure) {
                subscribers.remove(session);
                try { session.close(); } catch (IOException ignored) { }
            }
        });
    }
}
