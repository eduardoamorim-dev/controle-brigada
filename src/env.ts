import "server-only";
import path from "node:path";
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

function dentroDe(pasta: string, alvo: string) {
  const caminho = path.relative(path.resolve(pasta), path.resolve(alvo));
  // Só ".." sozinho ou seguido da barra sai da pasta: "..fotos" é um nome.
  const fora =
    caminho === ".." ||
    caminho.startsWith(`..${path.sep}`) ||
    path.isAbsolute(caminho);
  return !fora;
}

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
    // Pasta das fotos das rondas enquanto o R2 não está ligado.
    FOTOS_PASTA: z.preprocess(vazioComoAusente, z.string().optional()),
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
  })
  .superRefine((v, ctx) => {
    // Só o nome da variável vai para a mensagem: os valores têm segredo.
    const recusar = (nome: string) =>
      ctx.addIssue({ code: "custom", path: [nome] });

    // `public` é servida a qualquer um, sem conferir quem pede.
    if (v.FOTOS_PASTA && dentroDe("public", v.FOTOS_PASTA)) {
      recusar("FOTOS_PASTA");
    }
    if (v.NODE_ENV !== "production") return;
    // Dentro do projeto, a foto some na próxima publicação.
    if (
      v.FOTOS_PASTA &&
      (!path.isAbsolute(v.FOTOS_PASTA) || dentroDe(".", v.FOTOS_PASTA))
    ) {
      recusar("FOTOS_PASTA");
    }

    if (v.BETTER_AUTH_SECRET === SEGREDO_DE_EXEMPLO) {
      recusar("BETTER_AUTH_SECRET");
    }
    // Sem envio de e-mail, ninguém consegue confirmar a conta.
    if (!v.RESEND_API_KEY) recusar("RESEND_API_KEY");

    // Endereço público em localhost é alguém testando o build na própria
    // máquina, com o banco de desenvolvimento. Ninguém de fora chega nele.
    const endereco = URL.parse(v.BETTER_AUTH_URL);
    if (!endereco || ENDERECOS_LOCAIS.includes(endereco.hostname)) return;

    if (!v.FOTOS_PASTA) recusar("FOTOS_PASTA");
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
