package com.veyra.bank.notifications;

import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;

class PushDeliveryTest {

    @Test
    void createsEmptyWebPushAndGenericExpoRequestsWithoutContactingProviders() throws Exception {
        var identity = new WebPushIdentity("", "mailto:demo@example.com");
        var delivery = new PushDelivery(null, identity, new ObjectMapper(), "");
        var web = delivery.request("https://web.push.apple.com/test");
        assertThat(web.bodyPublisher().orElseThrow().contentLength()).isZero();
        String header = web.headers().firstValue("Authorization").orElseThrow();
        assertThat(header).startsWith("vapid t=").endsWith(", k=" + identity.publicKey());
        var token = SignedJWT.parse(header.substring(8, header.indexOf(',')));
        assertThat(token.getJWTClaimsSet().getAudience()).containsExactly("https://web.push.apple.com");
        assertThat(Base64.getUrlDecoder().decode(identity.publicKey())).hasSize(65);
        var expo = delivery.request("ExpoPushToken[test-device-only]");
        assertThat(expo.uri().toString()).isEqualTo("https://exp.host/--/api/v2/push/send");
        assertThat(expo.bodyPublisher().orElseThrow().contentLength()).isPositive();
    }
}
