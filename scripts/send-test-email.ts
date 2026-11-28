// Spike 3. Uso: npm run email:test -- pessoa@exemplo.com
import { sendEmail } from "../src/server/email/provider.ts";

const to = process.argv[2];
if (!to) {
  console.error("Informe o destinatário: npm run email:test -- pessoa@exemplo.com");
  process.exit(1);
}

const result = await sendEmail({
  to,
  subject: "[TESTE] Envio pelo MillionSend",
  html: "<p>Se este e-mail chegou na <strong>caixa de entrada</strong>, o spike passou.</p>",
  text: "Se este e-mail chegou na caixa de entrada, o spike passou.",
});
console.log("Enviado:", result.id);
