package com.veyra.bank.notifications;

import com.veyra.bank.live.WalletChanged;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;

@Component
@Profile("demo")
@Slf4j
class PushDelivery {

    private final Devices devices;
    private final WebPushIdentity identity;
    private final ObjectMapper json;
    private final String accessToken;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    PushDelivery(Devices devices, WebPushIdentity identity, ObjectMapper json,
                 @Value("${expo.access.token:}") String accessToken) {
        this.devices = devices;
        this.identity = identity;
        this.json = json;
        this.accessToken = accessToken;
    }

    // Only send a generic signal. The authenticated wallet remains the source of all details.
    HttpRequest request(String endpoint) throws Exception {
        var request = HttpRequest.newBuilder().timeout(Duration.ofSeconds(8));
        if (endpoint.startsWith("https://")) {
            URI uri = URI.create(endpoint);
            return request.uri(uri).header("Authorization", identity.authorization(uri))
                    .header("TTL", "300").POST(HttpRequest.BodyPublishers.noBody()).build();
        }
        if (!accessToken.isBlank()) request.header("Authorization", "Bearer " + accessToken);
        var body = Map.of("to", endpoint, "title", "Veyra", "body", "Новая операция в демобанке",
                "channelId", "wallet", "ttl", 300, "data", Map.of("screen", "inbox"));
        return request.uri(URI.create("https://exp.host/--/api/v2/push/send"))
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(
                        json.writeValueAsString(body))).build();
    }

    @TransactionalEventListener
    void afterCommit(WalletChanged event) {
        if (event.notice() == null) return;
        // Run outside the booking transaction, including all provider I/O.
        Thread.startVirtualThread(() -> {
            try {
                for (var device : devices.active(event.owner())) send(device);
            } catch (RuntimeException failure) {
                log.warn("Push device lookup unavailable");
            }
        });
    }

    private void send(Devices.Device device) {
        try {
            var response = client.send(request(device.endpoint()), HttpResponse.BodyHandlers.ofString());
            int status = response.statusCode();
            if (status == 404 || status == 410 || response.body().contains("DeviceNotRegistered")) {
                devices.retire(device);
            } else if (status >= 300 || response.body().contains("\"status\":\"error\"")) {
                log.warn("Push service rejected notification (HTTP {})", status);
            }
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
        } catch (Exception failure) {
            log.warn("Push delivery unavailable");
        }
    }
}
