import "server-only";
import { z } from "zod";

// Variáveis de ambiente validadas na subida: se faltar alguma, o sistema
// não inicia, em vez de falhar no meio de uma requisição.

// Os valores de .env.example e docker-compose.yml são públicos: em produção
// não protegem nada.
const SEGREDO_DE_EXEMPLO = "troque-por-um-segredo-longo-e-aleatorio";
const SENHAS_DE_DESENVOLVIMENTO = ["dev_app", "dev_dono"];
const ENDERECOS_LOCAIS = ["localhost", "127.0.0.1", "[::1]"];

// "VARIAVEL=" no .env é o mesmo que não definir.
const vazioComoAusente = (valor: unknown) => (valor === "" ? undefined : valor);

const esquema = z
  .object({
    // Chave do Resend. Sem ela, fora de produção, nenhum e-mail sai.
    RESEND_API_KEY: z.preprocess(vazioComoAusente, z.string().optional()),
    EMAIL_REMETENTE: z.preprocess(
      vazioComoAusente,
      z
        .string()
        .default("Controle de Brigada <nao-responda@controlebrigada.tech>"),
    ),
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
  })
  .superRefine((v, ctx) => {
    if (v.NODE_ENV !== "production") return;
    // Só o nome da variável vai para a mensagem: os valores têm segredo.
    const recusar = (nome: string) =>
      ctx.addIssue({ code: "custom", path: [nome] });

    if (v.BETTER_AUTH_SECRET === SEGREDO_DE_EXEMPLO) {
      recusar("BETTER_AUTH_SECRET");
    }
    // Sem envio de e-mail, ninguém consegue confirmar a conta.
    if (!v.RESEND_API_KEY) recusar("RESEND_API_KEY");

    // Endereço público em localhost é alguém testando o build na própria
    // máquina, com o banco de desenvolvimento. Ninguém de fora chega nele.
    const endereco = URL.parse(v.BETTER_AUTH_URL);
    if (!endereco || ENDERECOS_LOCAIS.includes(endereco.hostname)) return;

    if (endereco.protocol !== "https:") recusar("BETTER_AUTH_URL");
    const senha = URL.parse(v.DATABASE_URL)?.password;
    if (senha && SENHAS_DE_DESENVOLVIMENTO.includes(senha)) {
      recusar("DATABASE_URL");
    }
  });

const lido = esquema.safeParse(process.env);

if (!lido.success) {
  const faltando = lido.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Variáveis de ambiente inválidas ou ausentes: ${faltando}`);
}

export const env = lido.data;
