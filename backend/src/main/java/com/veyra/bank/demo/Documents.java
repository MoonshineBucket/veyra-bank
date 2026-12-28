package com.veyra.bank.demo;

import com.veyra.bank.account.Account;
import com.veyra.bank.account.WalletAccounts;
import com.veyra.bank.ledger.Ledger;
import com.veyra.bank.ledger.Statement;
import lombok.RequiredArgsConstructor;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.springframework.context.annotation.Profile;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

import static org.springframework.http.HttpStatus.NOT_FOUND;

@Profile("demo")
@RestController
@RequiredArgsConstructor
class Documents {

    private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm").withZone(ZoneOffset.UTC);
    private final WalletAccounts accounts;
    private final Ledger ledger;

    @GetMapping({"/api/v1/accounts/{accountId}/statement", "/api/v1/accounts/{accountId}/receipts/{receipt}"})
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    ResponseEntity<byte[]> export(Principal user, @PathVariable UUID accountId,
                                 @PathVariable(required = false) UUID receipt) throws IOException {
        var account = accounts.forOwner(UUID.fromString(user.getName())).stream()
                .filter(a -> a.id().equals(accountId)).findFirst()
                .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "account_not_found"));
        var statement = ledger.statementFor(accountId, null);
        var entries = statement.entries().stream().filter(e -> receipt == null || receipt.equals(e.id())).toList();
        if (receipt != null && entries.isEmpty()) throw new ResponseStatusException(NOT_FOUND, "operation_not_found");
        try (var pdf = new PDDocument(); var output = new ByteArrayOutputStream();
             var fontData = getClass().getResourceAsStream("/fonts/DejaVuSans.ttf")) {
            var font = PDType0Font.load(pdf, fontData);
            var pages = Math.max(1, (entries.size() + 16) / 17);
            for (int page = 0; page < pages; page++) {
                var sheet = new PDPage(PDRectangle.A4);
                pdf.addPage(sheet);
                try (var content = new PDPageContentStream(pdf, sheet)) {
                    var canvas = new Canvas(content, font);
                    canvas.header(account, receipt == null ? "Выписка по счёту" : "Чек по операции");
                    if (receipt != null) canvas.receipt(entries.getFirst(), account.currency());
                    else {
                        canvas.line("Текущий баланс", money(statement.balance()) + " " + account.currency(), 674);
                        canvas.text("Дата и время (UTC)", 42, 627, 10);
                        canvas.text("Операция", 179, 627, 10);
                        canvas.text("Сумма", 364, 627, 10);
                        canvas.text("Баллы", 498, 627, 10);
                        for (int i = page * 17; i < Math.min(entries.size(), (page + 1) * 17); i++)
                            canvas.row(entries.get(i), 600 - (i % 17) * 32);
                        if (entries.isEmpty()) canvas.text("Операций пока нет", 42, 591, 12);
                    }
                    canvas.text("Учебный документ. Все средства виртуальные.", 42, 40, 10);
                    canvas.text((page + 1) + " / " + pages, 505, 40, 10);
                }
            }
            pdf.save(output);
            return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
                    .header("Content-Disposition", receipt == null ? "attachment; filename=statement.pdf"
                            : "attachment; filename=receipt.pdf").body(output.toByteArray());
        }
    }

    private static String money(BigDecimal amount) {
        return amount.toPlainString().replace('.', ',');
    }

    private record Canvas(PDPageContentStream content, PDType0Font font) {
        void text(String text, int x, int y, int size) throws IOException {
            content.beginText();
            content.setFont(font, size);
            content.newLineAtOffset(x, y);
            content.showText(text);
            content.endText();
        }

        void header(Account account, String title) throws IOException {
            content.setNonStrokingColor(0.35f, 0.19f, 0.8f);
            text("Veyra   /   ДЕМО", 42, 781, 17);
            content.setNonStrokingColor(0.10f, 0.10f, 0.19f);
            text(title, 42, 738, 25);
            text(account.name() + "   ·   " + account.currency(), 42, 711, 12);
        }

        void line(String label, String value, int y) throws IOException {
            text(label, 42, y, 11);
            text(value, 224, y, 13);
        }

        void receipt(Statement.Entry entry, String currency) throws IOException {
            line("Операция", entry.description(), 648);
            line("Дата и время (UTC)", DATE.format(entry.bookedAt()), 605);
            line("Статус", "Выполнено", 562);
            line("Сумма", money(entry.amount()) + " " + currency, 519);
            if (entry.cashback() != null)
                line("Кешбэк, баллы", "+" + money(entry.cashback()) + " (" + entry.rate() + "%)", 476);
            line("ID операции", entry.id().toString(), 410);
        }

        void row(Statement.Entry entry, int y) throws IOException {
            text(DATE.format(entry.bookedAt()), 42, y, 10);
            text(entry.description(), 179, y, 10);
            text(money(entry.amount()), 364, y, 10);
            if (entry.cashback() != null) text("+" + money(entry.cashback()), 498, y, 10);
        }
    }
}
