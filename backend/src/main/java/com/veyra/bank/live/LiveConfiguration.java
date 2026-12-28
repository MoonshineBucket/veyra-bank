package com.veyra.bank.live;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;

@Profile("demo")
@Configuration(proxyBeanMethods = false)
@EnableWebSocket
@RequiredArgsConstructor
class LiveConfiguration implements WebSocketConfigurer {

    private final WalletSocket socket;

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // The web proxy and native application have different origins. The ticket authenticates the upgrade.
        registry.addHandler(socket, "/wallet-live").addInterceptors(socket).setAllowedOriginPatterns("*");
    }
}
