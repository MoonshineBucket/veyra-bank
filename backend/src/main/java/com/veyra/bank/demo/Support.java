package com.veyra.bank.demo;

import com.veyra.bank.auth.Customers;
import com.veyra.bank.live.WalletChanged;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@RestController
@Profile("demo")
@RequestMapping("/api/v1/support")
@RequiredArgsConstructor
class Support {
    private final JdbcClient jdbc;
    private final Customers customers;
    private final ApplicationEventPublisher events;

    record Message(long id, String sender, String body, OffsetDateTime createdAt) {}
    record Question(@NotBlank @Size(max = 600) String text) {}

    @GetMapping
    List<Message> history(Principal user) {
        return thread(UUID.fromString(user.getName()));
    }

    List<Message> thread(UUID owner) {
        return jdbc.sql("""
                select * from (select id, sender, body, created_at from support_message
                where owner_id=? order by id desc limit 100) recent order by id
                """).param(owner).query(Message.class).list();
    }

    void append(UUID owner, String sender, String text) {
        jdbc.sql("insert into support_message(owner_id,sender,body) values (?,?,?)")
                .params(owner, sender, text.strip()).update();
    }

    @PostMapping
    @Transactional
    List<Message> ask(Principal user, @Valid @RequestBody Question question) {
        var owner = UUID.fromString(user.getName());
        customers.lockForRequest(owner);
        append(owner, "CUSTOMER", question.text());
        append(owner, "BOT", answer(question.text().toLowerCase(Locale.ROOT)));
        events.publishEvent(new WalletChanged(owner));
        return thread(owner);
    }

    private static String answer(String text) {
        if (text.contains("оператор")) return "Обращение доступно оператору демобанка. Ответ появится в этом чате.";
        if (text.contains("кеш") || text.contains("кэш") || text.contains("балл"))
            return "В разделе «Кешбэк» выберите категории месяца. Перед оплатой картой вы увидите сумму баллов.";
        if (text.contains("телефон") || text.contains("номер"))
            return "Получателю нужно привязать демономер в профиле. Затем выберите «Перевести» → «По номеру телефона». Сверьте логин перед подтверждением.";
        if (text.contains("подпис"))
            return "В разделе «Подписки» можно поставить списания на паузу или отменить их. За день до оплаты придёт напоминание.";
        if (text.contains("карт") || text.contains("лимит"))
            return "Нажмите на карту, чтобы заморозить её или изменить лимит. При блокировке банком напишите оператору.";
        return "Могу подсказать по картам, подпискам, кешбэку и переводам по телефону. Вопрос сохранён и доступен оператору демобанка.";
    }
}
