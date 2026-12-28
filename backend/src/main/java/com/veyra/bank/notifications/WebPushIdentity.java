package com.veyra.bank.notifications;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;

@Component
@Profile("demo")
class WebPushIdentity {

    private final ECKey key;
    private final String contact;

    WebPushIdentity(@Value("${veyra.push.keyfile:}") String file,
                    @Value("${veyra.push.contact:mailto:demo@example.com}") String contact) throws Exception {
        this.contact = contact;
        if (file.isBlank()) {
            key = new ECKeyGenerator(Curve.P_256).generate();
        } else {
            Path path = Path.of(file);
            if (!Files.exists(path)) {
                Files.createFile(path, PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
                Files.writeString(path, new ECKeyGenerator(Curve.P_256).generate().toJSONString());
            }
            key = ECKey.parse(Files.readString(path));
        }
    }

    String publicKey() {
        var bytes = ByteBuffer.allocate(65).put((byte) 4)
                .put(key.getX().decode()).put(key.getY().decode()).array();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    String authorization(URI target) throws Exception {
        var claims = new JWTClaimsSet.Builder().subject(contact).audience("https://" + target.getHost())
                .expirationTime(Date.from(Instant.now().plusSeconds(3600))).build();
        var jwt = new SignedJWT(new JWSHeader(JWSAlgorithm.ES256), claims);
        jwt.sign(new ECDSASigner(key));
        return "vapid t=" + jwt.serialize() + ", k=" + publicKey();
    }
}
